import "dotenv/config"
import { TZDate } from "@date-fns/tz"
import { addDays } from "date-fns"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))

import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "../../src/generated/prisma/client"

/*
 * Integração com o Postgres local: um agendamento gera lembretes de
 * WhatsApp da cliente, o cron cancela e-mails antigos e o cancelamento
 * cancela os pendentes.
 */
const hasDb = Boolean(process.env.DATABASE_URL)

describe.skipIf(!hasDb)("lembretes", () => {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  })
  let businessId: string
  let ownerId: string
  let serviceId: string
  let clientId: string
  let appointmentId: string

  beforeAll(async () => {
    const owner = await prisma.user.create({ data: { name: "Admin lembretes", role: "ADMIN" } })
    ownerId = owner.id
    const business = await prisma.business.create({
      data: {
        ownerId,
        name: "Studio teste lembretes",
        slug: `reminders-${ownerId}`,
        codePrefix: `REM${ownerId}`,
        timezone: "America/Sao_Paulo",
        workingHours: {
          create: Array.from({ length: 7 }, (_, weekday) => ({
            weekday,
            enabled: true,
            startMin: 540,
            endMin: 1140,
          })),
        },
      },
    })
    businessId = business.id
    const service = await prisma.service.create({
      data: {
        businessId,
        title: "Serviço teste",
        durationMin: 60,
        bufferMin: 15,
        priceCents: 5000,
      },
    })
    serviceId = service.id
    const stamp = Date.now()
    const client = await prisma.user.create({
      data: {
        name: "Teste Lembrete",
        email: `lembrete-${stamp}@example.com`,
        whatsapp: `57${stamp}`.slice(0, 13),
        role: "CLIENT",
      },
    })
    clientId = client.id
  })

  afterAll(async () => {
    if (businessId) await prisma.business.delete({ where: { id: businessId } })
    await prisma.user.deleteMany({ where: { id: { in: [clientId, ownerId].filter(Boolean) } } })
    await prisma.$disconnect()
  })

  beforeEach(async () => {
    const { bookAppointment } = await import("../../src/features/booking/core")
    const day = new TZDate(addDays(new Date(), 20), "America/Sao_Paulo")
    const startsAt = new TZDate(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      9,
      0,
      0,
      "America/Sao_Paulo",
    )
    const a = await bookAppointment({
      businessId,
      clientId,
      serviceId,
      startsAt,
      origin: "ADMIN",
      status: "CONFIRMED",
    })
    appointmentId = a.id
  })

  afterEach(async () => {
    await prisma.appointment.deleteMany({ where: { businessId } })
  })

  it("agendar cria confirmação + 24 h + 2 h somente no WhatsApp", async () => {
    const reminders = await prisma.reminder.findMany({ where: { appointmentId } })
    expect(reminders).toHaveLength(3)
    expect(reminders.filter((r) => r.channel === "EMAIL")).toHaveLength(0)
    expect(reminders.every((r) => r.status === "SCHEDULED")).toBe(true)
  })

  it("o cron cancela e-mails antigos sem enviar e preserva WhatsApp manual", async () => {
    const { dispatchDueReminders } = await import("../../src/features/reminders/core")
    await prisma.reminder.createMany({
      data: [
        {
          appointmentId,
          channel: "EMAIL",
          kind: "CONFIRMATION",
          sendAt: new Date(),
          status: "SCHEDULED",
        },
        {
          appointmentId,
          channel: "EMAIL",
          kind: "BEFORE_24H",
          sendAt: addDays(new Date(), 10),
          status: "FAILED",
        },
      ],
    })
    const result = await dispatchDueReminders()
    expect(result.sent).toBe(0)
    expect(result.failed).toBe(0)
    expect(result.skipped).toBeGreaterThanOrEqual(2)
    const email = await prisma.reminder.findMany({ where: { appointmentId, channel: "EMAIL" } })
    expect(email.every((r) => r.status === "CANCELLED")).toBe(true)
    const wa = await prisma.reminder.findMany({ where: { appointmentId, channel: "WHATSAPP" } })
    expect(wa).toHaveLength(3)
    expect(wa.every((r) => r.status === "SCHEDULED")).toBe(true)
  })

  it("cancelar o agendamento cancela os pendentes e preserva os enviados", async () => {
    const { cancelReminders } = await import("../../src/features/reminders/core")
    const sent = await prisma.reminder.findFirstOrThrow({
      where: { appointmentId, channel: "WHATSAPP" },
    })
    await prisma.reminder.update({
      where: { id: sent.id },
      data: { status: "SENT", sentAt: new Date() },
    })
    await prisma.reminder.createMany({
      data: ["CONFIRMATION", "BEFORE_24H"].map((kind) => ({
        appointmentId,
        channel: "EMAIL" as const,
        kind: kind as "CONFIRMATION" | "BEFORE_24H",
        sendAt: new Date(),
      })),
    })
    await prisma.appointment.update({ where: { id: appointmentId }, data: { status: "CANCELLED" } })
    await cancelReminders(appointmentId)
    const reminders = await prisma.reminder.findMany({ where: { appointmentId } })
    expect(reminders.filter((r) => r.status === "SENT")).toHaveLength(1)
    expect(reminders.filter((r) => r.status === "CANCELLED")).toHaveLength(4)
  })
})
