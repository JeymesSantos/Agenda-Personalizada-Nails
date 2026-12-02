import Link from "next/link"
import { notFound } from "next/navigation"
import { ChevronLeftIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/layout/page-header"
import { AdminBookingForm } from "@/features/agenda/components/admin-booking-form"
import type { BookingOption } from "@/features/agenda/booking-types"
import { dayKey } from "@/features/agenda/queries"
import { MonthCalendar } from "@/features/booking/components/month-calendar"
import { monthAvailability, parseYmd, slotsForDay } from "@/features/booking/core"
import { listPublicPackages } from "@/features/packages/queries"
import { fmtLongDate, fmtTime } from "@/lib/dates"
import { photoPosition } from "@/lib/media-focus"
import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/session"

export const metadata = { title: "Novo agendamento" }

export default async function NovoAgendamentoPage({
  searchParams,
}: PageProps<"/admin/agenda/novo">) {
  const user = await requireAdmin()
  const business = await prisma.business.findUniqueOrThrow({
    where: { ownerId: user.id },
    select: { id: true, timezone: true },
  })
  const sp = await searchParams
  const sessionId = typeof sp.sessao === "string" ? sp.sessao : undefined
  const session = sessionId
    ? await prisma.packageSession.findFirst({
        where: {
          id: sessionId,
          package: { businessId: business.id },
          appointments: { none: { status: { in: ["PENDING", "CONFIRMED", "DONE"] } } },
        },
        select: {
          id: true,
          serviceId: true,
          serviceTitle: true,
          durationMin: true,
          bufferMin: true,
          package: {
            select: {
              id: true,
              title: true,
              priceCents: true,
              client: { select: { id: true, name: true, whatsapp: true, passwordHash: true } },
              sessions: { orderBy: { position: "asc" }, select: { id: true, serviceId: true } },
            },
          },
        },
      })
    : null
  if (
    sessionId &&
    (!session ||
      sp.pacote ||
      sp.servico ||
      (sp.cliente && sp.cliente !== session.package.client.id))
  )
    notFound()
  const [services, templates] = session
    ? [[], []]
    : await Promise.all([
        prisma.service.findMany({
          where: { businessId: business.id },
          orderBy: { order: "asc" },
          select: {
            id: true,
            title: true,
            durationMin: true,
            bufferMin: true,
            priceCents: true,
            visible: true,
            photoUrls: true,
            photoFocus: true,
          },
        }),
        listPublicPackages(business.id),
      ])
  const options: BookingOption[] = [
    ...services.map((s) => ({
      key: `servico-${s.id}`,
      serviceId: s.id,
      title: s.title,
      serviceTitle: s.title,
      durationMin: s.durationMin,
      bufferMin: s.bufferMin,
      priceCents: s.priceCents,
      description: s.visible ? "" : "Serviço oculto no catálogo público",
      photoUrl: s.photoUrls[0] ?? null,
      photoPosition: photoPosition(s.photoFocus, s.photoUrls[0]),
    })),
    ...templates.map((t) => {
      const first = services.find((s) => s.id === t.firstServiceId)!
      return {
        key: `pacote-${t.id}`,
        templateId: t.id,
        serviceId: first.id,
        title: t.title,
        serviceTitle: first.title,
        durationMin: first.durationMin,
        bufferMin: first.bufferMin,
        priceCents: t.priceCents,
        description: t.items.map((i) => `${i.quantity} × ${i.title}`).join(" · "),
        photoUrl: t.photoUrl,
        photoPosition: t.photoPosition,
      }
    }),
  ]
  const selectedOption = session
    ? {
        key: `sessao-${session.id}`,
        serviceId: session.serviceId,
        title: session.serviceTitle,
        serviceTitle: session.serviceTitle,
        durationMin: session.durationMin,
        bufferMin: session.bufferMin,
        priceCents: session.package.priceCents,
        photoUrl: null,
        description: session.package.title,
      }
    : sp.pacote
      ? options.find((o) => o.templateId === sp.pacote)
      : sp.servico
        ? options.find((o) => !o.templateId && o.serviceId === sp.servico)
        : (options.find(
            (o) => !o.templateId && services.find((s) => s.id === o.serviceId)?.visible,
          ) ?? options[0])
  if ((sp.pacote || sp.servico) && !selectedOption) notFound()
  const initialClient =
    session?.package.client ??
    (typeof sp.cliente === "string"
      ? await prisma.user.findFirst({
          where: { id: sp.cliente, role: "CLIENT" },
          select: { id: true, name: true, whatsapp: true, passwordHash: true },
        })
      : null)
  if (sp.cliente && !initialClient) notFound()
  const now = new Date()
  const today = dayKey(now, business.timezone)
  const requestedDay =
    typeof sp.data === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(sp.data) &&
    parseYmd(sp.data, business.timezone) &&
    sp.data >= today
      ? sp.data
      : null
  const requestedMonth =
    typeof sp.mes === "string" &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) &&
    sp.mes >= today.slice(0, 7)
      ? sp.mes
      : null
  let ym = requestedDay?.slice(0, 7) ?? requestedMonth ?? today.slice(0, 7)
  let [year, month] = ym.split("-").map(Number)
  let availability = selectedOption
    ? await monthAvailability(business.id, selectedOption.serviceId, year, month - 1, {
        now,
        serviceTiming: session ?? undefined,
      })
    : {}
  let day =
    requestedDay ??
    Object.keys(availability)
      .sort()
      .find((d) => d >= today && availability[d] === "available") ??
    null
  if (selectedOption && !day && !requestedMonth && !requestedDay) {
    month += 1
    if (month === 13) {
      year += 1
      month = 1
    }
    ym = `${year}-${String(month).padStart(2, "0")}`
    availability = await monthAvailability(business.id, selectedOption.serviceId, year, month - 1, {
      now,
      serviceTiming: session ?? undefined,
    })
    day =
      Object.keys(availability)
        .sort()
        .find((d) => d >= today && availability[d] === "available") ?? null
  }
  const slots =
    selectedOption && day
      ? (
          await slotsForDay(business.id, selectedOption.serviceId, day, {
            now,
            serviceTiming: session ?? undefined,
          })
        ).map((s) => ({
          iso: s.startsAt.toISOString(),
          label: fmtTime(s.startsAt, business.timezone),
          endLabel: fmtTime(s.serviceEndsAt, business.timezone),
          period:
            s.startMin < 720
              ? ("Manhã" as const)
              : s.startMin < 1080
                ? ("Tarde" as const)
                : ("Noite" as const),
        }))
      : []
  const href = (key: "data" | "mes", value: string) => {
    const query = new URLSearchParams()
    if (session) query.set("sessao", session.id)
    else if (selectedOption?.templateId) query.set("pacote", selectedOption.templateId)
    else if (selectedOption) query.set("servico", selectedOption.serviceId)
    if (initialClient && !session) query.set("cliente", initialClient.id)
    query.set(key, value)
    return `/admin/agenda/novo?${query}`
  }
  const related = session?.package.sessions.filter((s) => s.serviceId === session.serviceId)
  return (
    <main className="mx-auto flex w-full max-w-[1280px] min-w-0 flex-col gap-6 px-4 py-6 sm:px-6 lg:py-8">
      <PageHeader
        title="Novo agendamento"
        eyebrow="Agenda"
        variant="heading"
        description="Escolha a cliente, o serviço e o horário."
        leading={
          <Button asChild variant="soft" size="icon-sm" aria-label="Voltar para a agenda">
            <Link href="/admin/agenda">
              <ChevronLeftIcon />
            </Link>
          </Button>
        }
      />
      <AdminBookingForm
        options={options}
        selectedOption={selectedOption ?? null}
        initialClient={
          initialClient
            ? {
                id: initialClient.id,
                name: initialClient.name,
                whatsapp: initialClient.whatsapp,
                registered: Boolean(initialClient.passwordHash),
              }
            : null
        }
        session={
          session
            ? {
                id: session.id,
                packageId: session.package.id,
                title: session.package.title,
                position: related!.findIndex((s) => s.id === session.id) + 1,
                count: related!.length,
              }
            : null
        }
        day={day}
        dayLabel={
          day ? fmtLongDate(parseYmd(day, business.timezone)!, business.timezone) : "Escolha um dia"
        }
        slots={slots}
        calendar={
          <MonthCalendar
            year={year}
            monthIndex={month - 1}
            availability={availability}
            selectedYmd={day}
            todayYmd={today}
            minYm={today.slice(0, 7)}
            hrefForDay={(d) => href("data", d)}
            hrefForMonth={(m) => href("mes", m)}
          />
        }
      />
    </main>
  )
}
