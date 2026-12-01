"use client"

import Link from "next/link"
import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { SlotButton } from "@/components/ui/slot-button"
import { StatusBadge } from "@/components/ui/status-badge"
import { fmt } from "@/lib/dates"
import { formatCentsExact } from "@/lib/money"
import { occupyingSession } from "../rules"
import { assignPackageAction, bookPackageSessionAction, packageSlotsAction } from "../actions"

type Session = {
  id: string
  serviceId: string
  position: number
  serviceTitle: string
  appointments: {
    id: string
    startsAt: Date
    status: "PENDING" | "CONFIRMED" | "DONE" | "CANCELLED" | "NO_SHOW"
  }[]
}
type Package = { id: string; title: string; priceCents: number; sessions: Session[] }

export function ClientPackages({
  packages,
  timezone,
  adminClientId,
  templates = [],
}: {
  packages: Package[]
  timezone: string
  adminClientId?: string
  templates?: { id: string; title: string; priceCents: number }[]
}) {
  const [pending, startTransition] = useTransition()
  const [selected, setSelected] = useState<Session | null>(null)
  const [day, setDay] = useState("")
  const [slots, setSlots] = useState<{ iso: string; label: string }[] | null>(null)
  const [slot, setSlot] = useState("")
  return (
    <section aria-label="Pacotes da cliente" className="flex min-w-0 flex-col gap-4">
      <h2 className="type-h3">{adminClientId ? "Pacotes da cliente" : "Meus pacotes"}</h2>
      {adminClientId && (
        <form
          action={(fd) =>
            startTransition(async () => {
              const r = await assignPackageAction(adminClientId, String(fd.get("template")))
              if (r.error) toast.error(r.error)
              else toast.success(r.success)
            })
          }
          className="flex min-w-0 flex-col gap-3"
        >
          <Label htmlFor="client-package">Adicionar pacote</Label>
          <select
            id="client-package"
            name="template"
            required
            disabled={pending || !templates.length}
            className="bg-surface-2 border-strong type-body h-11 w-full min-w-0 rounded-sm border px-3"
          >
            <option value="">Escolha um pacote</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} · {formatCentsExact(t.priceCents)}
              </option>
            ))}
          </select>
          <Button type="submit" disabled={pending || !templates.length}>
            Adicionar à cliente
          </Button>
          <Link className="type-body text-pink-300 hover:underline" href="/admin/servicos/pacotes">
            Gerenciar modelos de pacotes
          </Link>
        </form>
      )}
      {!packages.length && (
        <p className="type-body text-secondary-txt">Nenhum pacote contratado.</p>
      )}
      {packages.map((p) => {
        const done = p.sessions.filter((s) =>
          s.appointments.some((a) => a.status === "DONE"),
        ).length
        return (
          <Card key={p.id} id={`pacote-${p.id}`} className="scroll-mt-24">
            <CardHeader>
              <CardTitle role="heading" aria-level={3} className="break-words">
                {p.title}
              </CardTitle>
              <p className="type-body text-pink-300">
                {done}/{p.sessions.length} concluídas · {formatCentsExact(p.priceCents)}
              </p>
            </CardHeader>
            <CardContent>
              <ol className="flex flex-col gap-3">
                {p.sessions.map((s) => {
                  const a = s.appointments.find((a) => occupyingSession(a.status))
                  const href = a
                    ? adminClientId
                      ? `/admin/agenda?agendamento=${a.id}&visao=dia&data=${fmt(a.startsAt, "yyyy-MM-dd", timezone)}`
                      : `/meus-horarios/${a.id}/remarcar`
                    : ""
                  return (
                    <li
                      key={s.id}
                      className="bg-surface-2 flex min-w-0 flex-col gap-2 rounded-sm p-3"
                    >
                      <p className="type-body-medium break-words">
                        Sessão {s.position}/{p.sessions.length} · {s.serviceTitle}
                      </p>
                      {a ? (
                        <>
                          <p className="type-body">
                            {fmt(a.startsAt, "dd/MM/yyyy 'às' HH:mm", timezone)}
                          </p>
                          <StatusBadge status={a.status} />
                          {(adminClientId ||
                            a.status === "PENDING" ||
                            a.status === "CONFIRMED") && (
                            <Button asChild variant="secondary" size="sm">
                              <Link href={href}>
                                {adminClientId ? "Ver agendamento" : "Remarcar sessão"}
                              </Link>
                            </Button>
                          )}
                        </>
                      ) : (
                        <>
                          <p className="type-body text-secondary-txt">
                            {s.appointments.length
                              ? "Disponível para agendar novamente"
                              : "Ainda sem data"}
                          </p>
                          {!adminClientId ? (
                            <Button asChild size="sm" variant="secondary">
                              <Link href={`/agendar/${s.serviceId}/horario?sessao=${s.id}`}>
                                Agendar sessão {s.position}/{p.sessions.length}
                              </Link>
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={pending}
                              onClick={() => {
                                setSelected(s)
                                setDay("")
                                setSlots(null)
                                setSlot("")
                              }}
                            >
                              Agendar sessão {s.position}/{p.sessions.length}
                            </Button>
                          )}
                        </>
                      )}
                      {s.appointments
                        .filter((old) => !occupyingSession(old.status))
                        .map((old) => (
                          <p key={old.id} className="type-body text-secondary-txt">
                            {old.status === "CANCELLED" ? "Cancelada" : "Falta"} ·{" "}
                            {fmt(old.startsAt, "dd/MM/yyyy HH:mm", timezone)}
                          </p>
                        ))}
                    </li>
                  )
                })}
              </ol>
            </CardContent>
          </Card>
        )
      })}
      <p className="type-body text-secondary-txt">
        Cada sessão tem sua própria data. Remarcações mantêm a sessão; cancelamentos e faltas não
        consomem o pacote.
      </p>
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open && !pending) setSelected(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Agendar sessão {selected?.position}</DialogTitle>
            <DialogDescription>
              {selected?.serviceTitle}. Escolha uma data e consulte os horários disponíveis.
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex min-w-0 flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              setSlot("")
              startTransition(async () => {
                const r = await packageSlotsAction(selected!.id, day)
                if (r.error) toast.error(r.error)
                else setSlots(r.slots ?? [])
              })
            }}
          >
            <Label htmlFor="session-day">Data da sessão</Label>
            <Input
              id="session-day"
              type="date"
              value={day}
              min={fmt(new Date(), "yyyy-MM-dd", timezone)}
              required
              disabled={pending}
              onChange={(e) => {
                setDay(e.target.value)
                setSlots(null)
                setSlot("")
              }}
            />
            <Button type="submit" variant="secondary" disabled={pending || !day}>
              {pending ? "Consultando…" : "Consultar horários"}
            </Button>
          </form>
          {slots && (
            <div className="flex flex-wrap gap-2" aria-label="Horários disponíveis">
              {slots.length ? (
                slots.map((s) => (
                  <SlotButton
                    key={s.iso}
                    selected={slot === s.iso}
                    disabled={pending}
                    onClick={() => setSlot(s.iso)}
                  >
                    {s.label}
                  </SlotButton>
                ))
              ) : (
                <p className="type-body">Nenhum horário livre. Escolha outra data.</p>
              )}
            </div>
          )}
          <Button
            disabled={pending || !slot}
            onClick={() =>
              startTransition(async () => {
                const r = await bookPackageSessionAction(selected!.id, slot)
                if (r.error) {
                  toast.error(r.error)
                  setSlot("")
                  setSlots(null)
                } else {
                  toast.success(r.success)
                  setSelected(null)
                }
              })
            }
          >
            {pending ? "Aguarde…" : "Confirmar sessão"}
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  )
}
