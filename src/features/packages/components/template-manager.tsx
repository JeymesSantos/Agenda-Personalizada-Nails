"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatCentsExact, parseCents } from "@/lib/money"
import { savePackageTemplateAction, togglePackageTemplateAction } from "../actions"

type Template = {
  id: string
  title: string
  priceCents: number
  active: boolean
  items: { serviceId: string; quantity: number }[]
}

export function TemplateManager({
  templates,
  services,
}: {
  templates: Template[]
  services: { id: string; title: string }[]
}) {
  const [editing, setEditing] = useState<Template | null>(null)
  const [version, setVersion] = useState(0)
  const [pending, startTransition] = useTransition()
  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            {editing ? "Editar pacote" : "Novo pacote"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            key={`${editing?.id ?? "new"}-${version}`}
            action={(fd) =>
              startTransition(async () => {
                const priceCents = parseCents(String(fd.get("price")))
                if (priceCents === null) {
                  toast.error("Informe um valor válido.")
                  return
                }
                const result = await savePackageTemplateAction(editing?.id ?? null, {
                  title: fd.get("title"),
                  priceCents,
                  items: services
                    .map((s) => ({ serviceId: s.id, quantity: Number(fd.get(`quantity-${s.id}`)) }))
                    .filter((i) => i.quantity !== 0),
                })
                if (result.error) toast.error(result.error)
                else {
                  toast.success(result.success)
                  setEditing(null)
                  setVersion((n) => n + 1)
                }
              })
            }
          >
            <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
              <div className="space-y-2">
                <Label htmlFor="package-title">Nome do pacote</Label>
                <Input
                  id="package-title"
                  name="title"
                  required
                  minLength={2}
                  maxLength={100}
                  defaultValue={editing?.title}
                  placeholder="4 esmaltações"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="package-price">Valor total (R$)</Label>
                <Input
                  id="package-price"
                  name="price"
                  inputMode="decimal"
                  required
                  defaultValue={
                    editing ? formatCentsExact(editing.priceCents).replace("R$ ", "") : ""
                  }
                />
              </div>
              <p className="type-body text-secondary-txt">
                Informe a quantidade de cada serviço. Deixe 0 nos serviços que não fazem parte do
                pacote.
              </p>
              {services.map((s) => (
                <div key={s.id} className="flex min-w-0 items-center gap-3">
                  <Label className="min-w-0 flex-1 break-words" htmlFor={`quantity-${s.id}`}>
                    {s.title}
                  </Label>
                  <Input
                    className="w-20 shrink-0"
                    id={`quantity-${s.id}`}
                    name={`quantity-${s.id}`}
                    type="number"
                    min={0}
                    max={50}
                    defaultValue={editing?.items.find((i) => i.serviceId === s.id)?.quantity ?? 0}
                  />
                </div>
              ))}
              <p className="type-body text-secondary-txt">
                O valor é dividido entre as sessões e contabilizado conforme cada atendimento é
                concluído. Alterações não mudam os pacotes já contratados.
              </p>
              <Button type="submit" disabled={!services.length}>
                {pending ? "Salvando…" : "Salvar pacote"}
              </Button>
              {editing && (
                <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                  Cancelar edição
                </Button>
              )}
            </fieldset>
          </form>
        </CardContent>
      </Card>
      <section aria-label="Pacotes cadastrados" className="flex min-w-0 flex-col gap-4">
        {!templates.length && (
          <p className="type-body text-secondary-txt">Nenhum pacote cadastrado.</p>
        )}
        {templates.map((t) => (
          <Card key={t.id}>
            <CardHeader>
              <CardTitle role="heading" aria-level={2} className="break-words">
                {t.title}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="type-body">
                {t.items.reduce((n, i) => n + i.quantity, 0)} sessões ·{" "}
                {formatCentsExact(t.priceCents)} · {t.active ? "Ativo" : "Arquivado"}
              </p>
              <ul className="type-body text-secondary-txt">
                {t.items.map((i) => (
                  <li key={i.serviceId}>
                    {i.quantity} × {services.find((s) => s.id === i.serviceId)?.title}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" disabled={pending} onClick={() => setEditing(t)}>
                  Editar
                </Button>
                <Button
                  variant="ghost"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await togglePackageTemplateAction(t.id, !t.active)
                      if (r.error) toast.error(r.error)
                      else toast.success(r.success)
                    })
                  }
                >
                  {t.active ? "Arquivar" : "Ativar"}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  )
}
