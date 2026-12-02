"use client"

import Link from "next/link"
import { CalendarDays } from "lucide-react"
import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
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
        const scheduled = p.sessions.filter((s) =>
          s.appointments.some((a) => a.status === "PENDING" || a.status === "CONFIRMED"),
        ).length
        const remaining = p.sessions.length - done - scheduled
        const services = Array.from(new Set(p.sessions.map((s) => s.serviceId))).map((id) =>
          p.sessions.filter((s) => s.serviceId === id),
        )
        return (
          <Card key={p.id} id={`pacote-${p.id}`} className="scroll-mt-24">
            <CardHeader className="gap-3">
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <CardTitle role="heading" aria-level={3} className="min-w-0 break-words">
                  {p.title}
                </CardTitle>
                <p className="type-h3 text-pink-300">{formatCentsExact(p.priceCents)}</p>
              </div>
              <div className="type-body text-secondary-txt flex flex-wrap items-center gap-2">
                <Badge variant={done === p.sessions.length ? "info" : "warning"}>
                  {done === p.sessions.length ? "Concluído" : "Em andamento"}
                </Badge>
                <span>
                  {p.sessions.length} {p.sessions.length === 1 ? "sessão" : "sessões"} ·{" "}
                  {services.length} {services.length === 1 ? "serviço" : "serviços"}
                </span>
              </div>
            </CardHeader>
            <CardContent className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="type-body text-secondary-txt">
                  <strong className="text-foreground text-3xl font-semibold">{done}</strong>
                  <span className="ml-1">/{p.sessions.length} concluídas</span>
                </p>
                <p className="type-body text-secondary-txt">
                  {scheduled} {scheduled === 1 ? "agendada" : "agendadas"} · {remaining} a agendar
                </p>
              </div>
              <div className="flex gap-1" aria-hidden="true">
                {p.sessions.map((s) => {
                  const a = s.appointments.find((a) => occupyingSession(a.status))
                  return (
                    <span
                      key={s.id}
                      className={`h-2 min-w-0 flex-1 rounded-full ${a?.status === "DONE" ? "bg-info" : a ? "bg-success" : "bg-elevated"}`}
                    />
                  )
                })}
              </div>
              <div className="type-body text-secondary-txt flex flex-wrap gap-x-4 gap-y-1">
                <span className="flex items-center gap-1.5">
                  <span className="bg-info size-2 rounded-full" />
                  Concluída
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="bg-success size-2 rounded-full" />
                  Agendada
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="bg-elevated border-strong size-2 rounded-full border" />A agendar
                </span>
              </div>
              <div className="grid min-w-0 gap-3">
                {services.map((sessions) => {
                  const serviceDone = sessions.filter((s) =>
                    s.appointments.some((a) => a.status === "DONE"),
                  ).length
                  const next = sessions.find(
                    (s) => !s.appointments.some((a) => occupyingSession(a.status)),
                  )
                  const booked = sessions.filter((s) =>
                    s.appointments.some((a) => occupyingSession(a.status)),
                  )
                  return (
                    <section
                      key={sessions[0].serviceId}
                      aria-label={sessions[0].serviceTitle}
                      className="bg-surface-2 flex min-w-0 flex-col gap-3 rounded-lg p-4"
                    >
                      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h4 className="type-h3 min-w-0 break-words">{sessions[0].serviceTitle}</h4>
                        <p className="type-body text-secondary-txt">
                          {serviceDone} de {sessions.length} concluídas
                        </p>
                      </div>
                      <div className="flex gap-1" aria-hidden="true">
                        {sessions.map((s) => {
                          const a = s.appointments.find((a) => occupyingSession(a.status))
                          return (
                            <span
                              key={s.id}
                              className={`h-1.5 min-w-0 flex-1 rounded-full ${a?.status === "DONE" ? "bg-info" : a ? "bg-success" : "bg-elevated"}`}
                            />
                          )
                        })}
                      </div>
                      {!booked.length && (
                        <p className="type-body text-secondary-txt">Nenhuma sessão agendada</p>
                      )}
                      <ol className="flex min-w-0 flex-col gap-2">
                        {booked.map((s) => {
                          const a = s.appointments.find((a) => occupyingSession(a.status))
                          const href = a
                            ? adminClientId
                              ? `/admin/agenda?agendamento=${a.id}&visao=dia&data=${fmt(a.startsAt, "yyyy-MM-dd", timezone)}`
                              : `/meus-horarios/${a.id}/remarcar`
                            : ""
                          return (
                            <li
                              key={s.id}
                              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
                            >
                              {a ? (
                                <>
                                  <p className="type-body text-secondary-txt flex items-center gap-2">
                                    <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
                                    <span className="sr-only">
                                      Sessão {s.position}/{p.sessions.length}:{" "}
                                    </span>
                                    {fmt(a.startsAt, "dd/MM/yyyy 'às' HH:mm", timezone)}
                                  </p>
                                  <StatusBadge status={a.status} />
                                  {(adminClientId ||
                                    a.status === "PENDING" ||
                                    a.status === "CONFIRMED") && (
                                    <Button asChild variant="link" size="sm" className="ml-auto">
                                      <Link href={href}>
                                        {adminClientId ? "Ver agendamento" : "Remarcar sessão"}
                                      </Link>
                                    </Button>
                                  )}
                                </>
                              ) : null}
                            </li>
                          )
                        })}
                      </ol>
                      {next && (
                        <Button
                          asChild={!adminClientId}
                          variant={booked.length ? "secondary" : "primary"}
                          className="h-auto min-h-12 w-full px-3 py-3 whitespace-normal"
                          disabled={pending}
                          onClick={
                            adminClientId
                              ? () => {
                                  setSelected(next)
                                  setDay("")
                                  setSlots(null)
                                  setSlot("")
                                }
                              : undefined
                          }
                        >
                          {adminClientId ? (
                            `Agendar sessão ${sessions.indexOf(next) + 1} de ${sessions.length}`
                          ) : (
                            <Link href={`/agendar/${next.serviceId}/horario?sessao=${next.id}`}>
                              Agendar sessão {sessions.indexOf(next) + 1} de {sessions.length}
                            </Link>
                          )}
                        </Button>
                      )}
                      <details className="type-body text-secondary-txt">
                        <summary className="focus-visible:ring-ring cursor-pointer rounded-sm py-1 text-pink-300 outline-none focus-visible:ring-2">
                          Ver todas as sessões e histórico
                        </summary>
                        <ol className="mt-2 flex flex-col gap-3">
                          {sessions.map((s, index) => (
                            <li
                              key={s.id}
                              className="border-subtle flex min-w-0 flex-col gap-2 border-t pt-3"
                            >
                              <p>
                                Sessão {index + 1} de {sessions.length}
                              </p>
                              {!s.appointments.some((a) => occupyingSession(a.status)) && (
                                <Button
                                  asChild={!adminClientId}
                                  variant="secondary"
                                  size="sm"
                                  className="w-full whitespace-normal"
                                  disabled={pending}
                                  onClick={
                                    adminClientId
                                      ? () => {
                                          setSelected(s)
                                          setDay("")
                                          setSlots(null)
                                          setSlot("")
                                        }
                                      : undefined
                                  }
                                >
                                  {adminClientId ? (
                                    `Agendar sessão ${s.position}/${p.sessions.length}`
                                  ) : (
                                    <Link href={`/agendar/${s.serviceId}/horario?sessao=${s.id}`}>
                                      Agendar sessão {s.position}/{p.sessions.length}
                                    </Link>
                                  )}
                                </Button>
                              )}
                              {s.appointments.length ? (
                                s.appointments.map((a) => (
                                  <div key={a.id} className="flex flex-wrap items-center gap-2">
                                    <span>
                                      {fmt(a.startsAt, "dd/MM/yyyy 'às' HH:mm", timezone)}
                                    </span>
                                    <StatusBadge status={a.status} />
                                  </div>
                                ))
                              ) : (
                                <p>Ainda sem data</p>
                              )}
                            </li>
                          ))}
                        </ol>
                      </details>
                    </section>
                  )
                })}
              </div>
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
