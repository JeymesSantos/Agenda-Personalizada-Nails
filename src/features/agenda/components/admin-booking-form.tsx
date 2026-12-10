"use client"

import Image from "next/image"
import Link from "next/link"
import { useEffect, useState, useTransition, type ReactNode } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  SearchIcon,
  SparklesIcon,
  UserPlusIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PhoneInput } from "@/components/ui/phone-input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { SlotButton } from "@/components/ui/slot-button"
import { InfoBox } from "@/components/ui/info-box"
import { SummaryRow } from "@/components/ui/summary-list"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetBody,
} from "@/components/ui/sheet"
import type { PublicSlot } from "@/features/booking/components/slot-selector"
import { fmtDuration } from "@/lib/dates"
import { formatCentsExact } from "@/lib/money"
import { formatPhoneInput } from "@/lib/phone"
import { DESKTOP_QUERY, useMediaQuery } from "@/lib/use-media-query"
import { createAppointmentAction, searchClientsAction } from "../actions"
import type { BookingOption, ClientHit } from "../booking-types"

type SessionContext = {
  id: string
  packageId: string
  title: string
  position: number
  count: number
}

export function AdminBookingForm({
  options,
  selectedOption: item,
  initialClient,
  session,
  day,
  dayLabel,
  slots,
  calendar,
}: {
  options: BookingOption[]
  selectedOption: BookingOption | null
  initialClient: ClientHit | null
  session: SessionContext | null
  day: string | null
  dayLabel: string
  slots: PublicSlot[]
  calendar: ReactNode
}) {
  const router = useRouter()
  const params = useSearchParams()
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const [clientMode, setClientMode] = useState("existing")
  const [client, setClient] = useState(initialClient)
  const [query, setQuery] = useState("")
  const [hits, setHits] = useState<ClientHit[]>([])
  const [clientName, setClientName] = useState("")
  const [clientWhatsapp, setClientWhatsapp] = useState("")
  const [searching, startSearch] = useTransition()
  const [pending, startSubmit] = useTransition()
  const [navigating, startNavigation] = useTransition()
  const [selection, setSelection] = useState<{ context: string; iso: string } | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [filter, setFilter] = useState("services")
  const [serviceQuery, setServiceQuery] = useState("")
  const [error, setError] = useState("")
  const context = `${item?.key}:${day}`
  const chosen = selection?.context === context ? slots.find((s) => s.iso === selection.iso) : null
  const busy = pending || navigating

  useEffect(() => {
    if (session || clientMode !== "existing" || client || query.trim().length < 2) return
    let active = true
    const timer = setTimeout(() => {
      startSearch(async () => {
        const result = await searchClientsAction(query)
        if (active) setHits(result)
      })
    }, 250)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, clientMode, client, session])

  function selectService(option: BookingOption) {
    setSelection(null)
    setPickerOpen(false)
    setError("")
    const query = new URLSearchParams()
    query.set(option.templateId ? "pacote" : "servico", option.templateId ?? option.serviceId)
    if (clientMode === "existing" && client) query.set("cliente", client.id)
    if (day) query.set("data", day)
    else if (params.get("mes")) query.set("mes", params.get("mes")!)
    startNavigation(() => router.replace(`/admin/agenda/novo?${query}`, { scroll: false }))
  }

  function submit(fd: FormData) {
    if (!item || !chosen || busy) return
    if (clientMode === "existing" && !client) {
      setError("Escolha a cliente.")
      return
    }
    fd.set("serviceId", item.serviceId)
    fd.set("startsAt", chosen.iso)
    fd.set("clientId", clientMode === "existing" ? (client?.id ?? "") : "")
    fd.set("clientName", clientMode === "new" ? clientName : "")
    fd.set("clientWhatsapp", clientMode === "new" ? clientWhatsapp : "")
    if (session) fd.set("packageSessionId", session.id)
    if (item.templateId) fd.set("packageTemplateId", item.templateId)
    setError("")
    startSubmit(async () => {
      const result = await createAppointmentAction(fd)
      if (result.error) {
        setError(result.error)
        setSelection(null)
        router.refresh()
        return
      }
      toast.success(session ? "Sessão agendada." : result.success)
      router.push(
        session
          ? `/admin/clientes/${client!.id}#pacote-${session.packageId}`
          : `/admin/agenda?visao=dia&data=${day}&agendamento=${result.id}`,
      )
    })
  }

  const picker = (
    <div className="flex min-w-0 flex-col gap-3">
      <Input
        aria-label="Buscar serviço ou pacote"
        placeholder="Buscar serviço ou pacote"
        startIcon={<SearchIcon />}
        value={serviceQuery}
        onChange={(e) => setServiceQuery(e.target.value)}
      />
      <Tabs value={filter} onValueChange={setFilter}>
        <TabsList className="w-full">
          <TabsTrigger value="services">Serviços</TabsTrigger>
          <TabsTrigger value="packages">Pacotes</TabsTrigger>
        </TabsList>
      </Tabs>
      <ul
        className="flex max-h-[min(400px,50dvh)] min-w-0 flex-col gap-2 overflow-y-auto"
        aria-label="Atendimentos disponíveis"
      >
        {options
          .filter(
            (o) =>
              Boolean(o.templateId) === (filter === "packages") &&
              `${o.title} ${o.description}`
                .toLocaleLowerCase("pt-BR")
                .includes(serviceQuery.toLocaleLowerCase("pt-BR")),
          )
          .map((o) => (
            <li key={o.key}>
              <button
                type="button"
                disabled={busy}
                aria-pressed={item?.key === o.key}
                onClick={() => selectService(o)}
                className="border-subtle bg-surface hover:border-magenta-500 focus-visible:ring-ring flex w-full min-w-0 items-start gap-3 rounded-sm border p-3 text-left outline-none focus-visible:ring-2 disabled:opacity-50"
              >
                <span className="bg-gradient-photo relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-sm text-pink-300">
                  {o.photoUrl ? (
                    <Image
                      src={o.photoUrl}
                      alt=""
                      fill
                      sizes="40px"
                      className="object-cover"
                      style={{ objectPosition: o.photoPosition }}
                    />
                  ) : (
                    <SparklesIcon className="size-5" />
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="type-body-medium break-words">
                    {o.title} {o.templateId && <Badge variant="magenta">Pacote</Badge>}
                  </span>
                  <span className="type-body text-secondary-txt break-words">
                    {o.templateId
                      ? o.description
                      : `${fmtDuration(o.durationMin)}${o.description ? ` · ${o.description}` : ""}`}
                  </span>
                  <span className="type-body-medium text-pink-300">
                    {formatCentsExact(o.priceCents)}
                  </span>
                </span>
                {item?.key === o.key && (
                  <CheckIcon className="size-4 shrink-0 text-pink-300" aria-label="Selecionado" />
                )}
              </button>
            </li>
          ))}
        {!options.some(
          (o) =>
            Boolean(o.templateId) === (filter === "packages") &&
            `${o.title} ${o.description}`
              .toLocaleLowerCase("pt-BR")
              .includes(serviceQuery.toLocaleLowerCase("pt-BR")),
        ) && <li className="type-body text-secondary-txt p-3">Nenhum atendimento encontrado.</li>}
      </ul>
    </div>
  )

  return (
    <form action={submit} className="flex min-w-0 flex-col gap-6">
      <section
        aria-label="Cliente do agendamento"
        className="bg-surface border-subtle flex min-w-0 flex-col gap-4 rounded-md border p-4 sm:p-5"
      >
        <h2 className="type-caption text-secondary-txt">Cliente</h2>
        {!session && (
          <Tabs
            value={clientMode}
            onValueChange={(value) => {
              setClientMode(value)
              setError("")
            }}
          >
            <TabsList className="w-full sm:max-w-md">
              <TabsTrigger
                value="existing"
                className="min-w-0 px-2 text-[13px] sm:px-5 sm:text-sm [&_svg]:hidden sm:[&_svg]:block"
              >
                <SearchIcon />
                Cliente cadastrada
              </TabsTrigger>
              <TabsTrigger
                value="new"
                className="min-w-0 px-2 text-[13px] sm:px-5 sm:text-sm [&_svg]:hidden sm:[&_svg]:block"
              >
                <UserPlusIcon />
                Nova cliente
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}
        {clientMode === "existing" ? (
          client ? (
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="bg-surface-2 type-body-medium flex size-11 shrink-0 items-center justify-center rounded-full text-pink-300"
                aria-hidden="true"
              >
                {client.name
                  .split(" ")
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((n) => n[0])
                  .join("")}
              </span>
              <div className="min-w-0 flex-1">
                <p className="type-body-medium break-words">{client.name}</p>
                <p className="type-body text-secondary-txt break-words">
                  {client.whatsapp ? formatPhoneInput(client.whatsapp) : "Sem WhatsApp"} ·{" "}
                  {client.registered ? "com cadastro" : "sem cadastro"}
                </p>
              </div>
              {!session && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={() => {
                    setClient(null)
                    setQuery("")
                    setHits([])
                  }}
                >
                  Trocar cliente
                </Button>
              )}
            </div>
          ) : (
            <div className="flex max-w-xl min-w-0 flex-col gap-2">
              <Label htmlFor="booking-client-search">Buscar cliente</Label>
              <Input
                id="booking-client-search"
                placeholder="Buscar por nome ou WhatsApp"
                startIcon={<SearchIcon />}
                autoComplete="off"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setHits([])
                }}
              />
              {query.trim().length >= 2 && (
                <ul className="bg-surface-2 max-h-48 overflow-y-auto rounded-sm" aria-live="polite">
                  {searching ? (
                    <li className="type-body p-3">Buscando…</li>
                  ) : hits.length ? (
                    hits.map((h) => (
                      <li key={h.id}>
                        <button
                          type="button"
                          className="hover:bg-elevated focus-visible:ring-ring flex w-full flex-wrap justify-between gap-2 rounded-sm p-3 text-left outline-none focus-visible:ring-2"
                          onClick={() => {
                            setClient(h)
                            setHits([])
                            setError("")
                          }}
                        >
                          <span className="type-body-medium break-words">{h.name}</span>
                          <span className="type-body text-secondary-txt">
                            {h.whatsapp ? formatPhoneInput(h.whatsapp) : "Sem WhatsApp"}
                          </span>
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="type-body text-secondary-txt p-3">
                      Nenhuma cliente encontrada.
                    </li>
                  )}
                </ul>
              )}
            </div>
          )
        ) : (
          <div className="flex flex-col gap-3">
            <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-2">
                <Label htmlFor="booking-client-name">Nome</Label>
                <Input
                  id="booking-client-name"
                  autoComplete="name"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  required
                  minLength={2}
                />
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <Label htmlFor="booking-client-whatsapp">WhatsApp</Label>
                <PhoneInput
                  id="booking-client-whatsapp"
                  value={clientWhatsapp}
                  onChange={(e) => setClientWhatsapp(e.target.value)}
                  required
                />
              </div>
            </div>
            <p className="type-body text-secondary-txt">Agende sem criar uma conta.</p>
          </div>
        )}
      </section>
      <h2 className="type-h2">Escolha o dia e o horário</h2>
      <div
        className="grid min-w-0 items-start gap-5 md:grid-cols-2 xl:grid-cols-[minmax(312px,1fr)_minmax(0,1fr)_minmax(0,1fr)]"
        aria-busy={busy}
      >
        <div
          className="min-w-0"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a")) setSelection(null)
          }}
        >
          {calendar}
        </div>
        <section
          aria-label="Horários disponíveis"
          className="bg-surface border-subtle flex min-w-0 flex-col gap-5 rounded-md border p-4 sm:p-5"
        >
          <h3 className="type-h3">{dayLabel}</h3>
          {!item ? (
            <p className="type-body text-secondary-txt">
              Escolha um serviço ou pacote no resumo para consultar os horários.
            </p>
          ) : slots.length ? (
            (["Manhã", "Tarde", "Noite"] as const).map((period) => {
              const list = slots.filter((s) => s.period === period)
              return list.length ? (
                <div key={period} className="flex min-w-0 flex-col gap-2.5">
                  <p className="type-caption text-secondary-txt">{period}</p>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
                    {list.map((s) => (
                      <SlotButton
                        key={s.iso}
                        disabled={busy}
                        selected={chosen?.iso === s.iso}
                        onClick={() => setSelection({ context, iso: s.iso })}
                      >
                        {s.label}
                      </SlotButton>
                    ))}
                  </div>
                </div>
              ) : null
            })
          ) : (
            <p className="type-body text-secondary-txt">
              Nenhum horário livre neste dia. Escolha outro dia no calendário.
            </p>
          )}
          {item && (
            <InfoBox tone="info">
              Horários calculados para {fmtDuration(item.durationMin)} de serviço. Atualizados em
              tempo real.
            </InfoBox>
          )}
        </section>
        <aside
          aria-label="Resumo do agendamento"
          className="bg-surface border-subtle flex min-w-0 flex-col gap-4 rounded-md border p-4 sm:p-5 md:col-span-2 xl:col-span-1"
        >
          <h3 className="type-caption text-secondary-txt">Resumo</h3>
          <div className="flex min-w-0 items-center gap-3">
            <span className="bg-gradient-photo flex size-12 shrink-0 items-center justify-center rounded-sm text-pink-100">
              <SparklesIcon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="type-body-medium break-words">
                {item?.title ?? "Escolha um atendimento"}
              </p>
              {item && (
                <p className="type-body text-secondary-txt">{fmtDuration(item.durationMin)}</p>
              )}
            </div>
            {!session && (
              <Button
                type="button"
                variant="link"
                size="sm"
                disabled={busy}
                aria-expanded={pickerOpen}
                aria-controls={desktop ? "admin-booking-picker" : undefined}
                onClick={() => {
                  setPickerOpen(!pickerOpen)
                  setFilter(item?.templateId ? "packages" : "services")
                  setServiceQuery("")
                }}
              >
                {item ? "Trocar" : "Escolher"}
                <ChevronDownIcon className="size-4" />
              </Button>
            )}
          </div>
          {!session && desktop && pickerOpen && (
            <section
              id="admin-booking-picker"
              aria-label="Escolher atendimento"
              className="border-subtle bg-surface-2 min-w-0 rounded-sm border p-3"
            >
              {picker}
            </section>
          )}
          {session && (
            <div className="flex flex-col items-start gap-2">
              <Badge variant="magenta">
                Sessão {session.position} de {session.count}
              </Badge>
              <p className="type-body text-secondary-txt break-words">{session.title}</p>
            </div>
          )}
          {item?.templateId && (
            <div className="type-body text-secondary-txt flex flex-col gap-2">
              <Badge variant="magenta">Novo pacote</Badge>
              <p className="break-words">{item.description}</p>
              <p>Primeira sessão: {item.serviceTitle}.</p>
            </div>
          )}
          <dl className="border-subtle flex flex-col gap-3 border-t pt-4">
            <SummaryRow icon={<CalendarIcon />} label="Data">
              {dayLabel}
            </SummaryRow>
            <SummaryRow icon={<ClockIcon />} label="Horário">
              {chosen ? `${chosen.label} – ${chosen.endLabel}` : "—"}
            </SummaryRow>
          </dl>
          <div className="border-subtle flex flex-wrap items-center justify-between gap-2 border-t pt-4">
            <span className="type-body-medium">{session ? "Valor do pacote" : "Total"}</span>
            <span className="type-h2 text-pink-300">
              {item ? formatCentsExact(item.priceCents) : "—"}
            </span>
          </div>
          {session && <p className="type-body text-secondary-txt">Sessão do pacote contratado.</p>}
          <details className="type-body text-secondary-txt">
            <summary className="focus-visible:ring-ring cursor-pointer rounded-sm py-1 text-pink-300 outline-none focus-visible:ring-2">
              Adicionar observação
            </summary>
            <div className="mt-3 flex flex-col gap-2">
              <Label htmlFor="booking-note">Observação (opcional)</Label>
              <Textarea
                id="booking-note"
                name="note"
                maxLength={300}
                placeholder="Formato, cor, alergias…"
              />
            </div>
          </details>
          {error && (
            <p role="alert" className="type-body text-error">
              {error}
            </p>
          )}
          <Button
            type="submit"
            className="h-auto min-h-12 w-full px-3 py-3 whitespace-normal"
            disabled={
              busy ||
              !chosen ||
              (clientMode === "existing"
                ? !client
                : clientName.trim().length < 2 || clientWhatsapp.replace(/\D/g, "").length < 10)
            }
          >
            {pending ? "Agendando…" : session ? "Confirmar sessão" : "Confirmar agendamento"}
          </Button>
          <Button asChild variant="secondary">
            <Link href={session ? `/admin/clientes/${initialClient!.id}` : "/admin/agenda"}>
              Cancelar
            </Link>
          </Button>
          {!session && <p className="type-body text-secondary-txt">Pagamento no local.</p>}
        </aside>
      </div>
      <Sheet open={!desktop && pickerOpen} onOpenChange={setPickerOpen}>
        <SheetContent side="bottom" showCloseButton>
          <SheetHeader>
            <SheetTitle>Escolher atendimento</SheetTitle>
            <SheetDescription>
              Selecione um serviço ou pacote para consultar os horários.
            </SheetDescription>
          </SheetHeader>
          <SheetBody className="pb-6">{!desktop && picker}</SheetBody>
        </SheetContent>
      </Sheet>
    </form>
  )
}
