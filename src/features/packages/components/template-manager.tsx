"use client"

import Link from "next/link"
import Image from "next/image"
import { useTransition } from "react"
import { ChevronDownIcon, ChevronUpIcon, PencilIcon, SparklesIcon } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { formatCentsExact } from "@/lib/money"
import { movePackageTemplateAction, togglePackageTemplateAction } from "../actions"

type Template = {
  id: string
  title: string
  priceCents: number
  active: boolean
  photoUrl: string | null
  photoPosition: string
  items: { serviceId: string; quantity: number }[]
}
export function TemplateManager({
  templates,
  services,
}: {
  templates: Template[]
  services: { id: string; title: string }[]
}) {
  const [pending, startTransition] = useTransition()
  return (
    <section aria-label="Pacotes cadastrados" className="min-w-0">
      {!templates.length && (
        <p className="type-body text-secondary-txt">Nenhum pacote cadastrado.</p>
      )}
      <ul className="flex min-w-0 flex-col gap-3">
        {templates.map((t, index) => (
          <li
            key={t.id}
            className="bg-surface border-subtle grid min-w-0 grid-cols-[64px_minmax(0,1fr)] items-center gap-4 rounded-md border p-4 data-[hidden=true]:opacity-70 sm:flex"
            data-hidden={!t.active}
          >
            <div className="bg-surface-2 relative size-16 shrink-0 overflow-hidden rounded-sm">
              {t.photoUrl ? (
                <Image
                  src={t.photoUrl}
                  alt=""
                  fill
                  sizes="64px"
                  className="object-cover"
                  style={{ objectPosition: t.photoPosition }}
                />
              ) : (
                <SparklesIcon
                  className="absolute inset-0 m-auto size-6 text-pink-300/70"
                  aria-hidden
                />
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="type-h3 min-w-0 break-words">
                  <Link href={`/admin/servicos/pacotes/${t.id}`} className="hover:underline">
                    Pacote: {t.title}
                  </Link>
                </h2>
                <Badge variant="magenta">Pacote</Badge>
                {!t.active && <Badge variant="warning">Oculto</Badge>}
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <ul className="type-body text-secondary-txt min-w-0">
                  {t.items.map((item) => (
                    <li key={item.serviceId} className="break-words">
                      {item.quantity} ×{" "}
                      {services.find((service) => service.id === item.serviceId)?.title}
                    </li>
                  ))}
                </ul>
                <p className="type-body-l font-semibold text-pink-300">
                  {formatCentsExact(t.priceCents)}
                </p>
              </div>
            </div>
            <div className="col-span-2 flex items-center justify-end gap-1 sm:shrink-0">
              <Switch
                aria-label={`Pacote ${t.title} visível para clientes`}
                checked={t.active}
                disabled={pending}
                onCheckedChange={(active) =>
                  startTransition(async () => {
                    const result = await togglePackageTemplateAction(t.id, active)
                    if (result.error) toast.error(result.error)
                    else toast.success(result.success)
                  })
                }
              />
              <div className="flex flex-col">
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Mover pacote ${t.title} para cima`}
                  disabled={index === 0 || pending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await movePackageTemplateAction(t.id, "up")
                      if (result.error) toast.error(result.error)
                    })
                  }
                >
                  <ChevronUpIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Mover pacote ${t.title} para baixo`}
                  disabled={index === templates.length - 1 || pending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await movePackageTemplateAction(t.id, "down")
                      if (result.error) toast.error(result.error)
                    })
                  }
                >
                  <ChevronDownIcon />
                </Button>
              </div>
              <Button asChild variant="soft" size="icon-sm" aria-label={`Editar pacote ${t.title}`}>
                <Link href={`/admin/servicos/pacotes/${t.id}`}>
                  <PencilIcon />
                </Link>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
