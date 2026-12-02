import "dotenv/config"
import { TZDate } from "@date-fns/tz"
import { addDays, addMinutes } from "date-fns"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
const session = vi.hoisted(() => ({
  user: null as { id: string; role: "ADMIN" | "CLIENT" } | null,
}))
vi.mock("@/lib/session", () => ({
  getCurrentUser: async () => session.user,
  requireAdmin: async () => {
    if (session.user?.role !== "ADMIN") throw new Error("Sem acesso")
    return session.user
  },
}))

import { prisma } from "../../src/lib/prisma"
import { bookAppointment, slotsForDay } from "../../src/features/booking/core"
import { changeAppointmentStatus } from "../../src/features/agenda/status"
import { assignPackage, listClientPackages } from "../../src/features/packages/core"
import { getPublicService } from "../../src/features/public/queries"
import {
  bookPackageSessionAction,
  packageSlotsAction,
  savePackageTemplateAction,
} from "../../src/features/packages/actions"

describe.skipIf(!process.env.DATABASE_URL)("pacotes: persistência, consumo e acesso", () => {
  let ownerId: string,
    clientId: string,
    otherId: string,
    businessId: string,
    serviceId: string,
    templateId: string,
    packageId: string
  let sessions: { id: string; position: number }[]
  const tz = "America/Sao_Paulo"
  const date = new TZDate(addDays(new Date(), 80), tz)
  const start = new TZDate(date.getFullYear(), date.getMonth(), date.getDate(), 9, 0, 0, tz)
  const next = addDays(start, 1)
  beforeAll(async () => {
    const owner = await prisma.user.create({
      data: { name: "Profissional teste pacotes", role: "ADMIN" },
    })
    ownerId = owner.id
    clientId = (
      await prisma.user.create({
        data: { name: "Cliente pacotes", role: "CLIENT", passwordHash: "test-only" },
      })
    ).id
    otherId = (
      await prisma.user.create({
        data: { name: "Outra cliente pacotes", role: "CLIENT", passwordHash: "test-only" },
      })
    ).id
    businessId = (
      await prisma.business.create({
        data: {
          ownerId,
          name: "Studio teste pacotes",
          slug: `packages-${ownerId}`,
          codePrefix: `PKG${ownerId}`,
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
    ).id
    serviceId = (
      await prisma.service.create({
        data: { businessId, title: "Esmaltação", durationMin: 30, bufferMin: 15, priceCents: 9000 },
      })
    ).id
    session.user = { id: ownerId, role: "ADMIN" }
    expect(
      await savePackageTemplateAction(null, {
        title: "4 esmaltações",
        priceCents: 10001,
        items: [{ serviceId, quantity: 4 }],
      }),
    ).toHaveProperty("success")
    templateId = (await prisma.packageTemplate.findFirstOrThrow({ where: { businessId } })).id
    packageId = (await assignPackage(businessId, clientId, templateId)).id
    sessions = await prisma.packageSession.findMany({
      where: { packageId },
      orderBy: { position: "asc" },
    })
  })
  afterAll(async () => {
    if (businessId) {
      await prisma.appointment.deleteMany({ where: { businessId } })
      await prisma.clientPackage.deleteMany({ where: { businessId } })
      await prisma.packageTemplate.deleteMany({ where: { businessId } })
      await prisma.service.deleteMany({ where: { businessId } })
      await prisma.business.delete({ where: { id: businessId } })
    }
    await prisma.user.deleteMany({
      where: { id: { in: [ownerId, clientId, otherId].filter(Boolean) } },
    })
  })
  it("preserva condições contratadas após editar o modelo e o serviço", async () => {
    expect(
      await savePackageTemplateAction(templateId, {
        title: "Novo modelo",
        priceCents: 20000,
        items: [{ serviceId, quantity: 2 }],
      }),
    ).toHaveProperty("success")
    await prisma.service.update({
      where: { id: serviceId },
      data: { durationMin: 90, bufferMin: 30, priceCents: 12000, visible: false },
    })
    const p = (await listClientPackages(businessId, clientId))[0]
    expect(p.title).toBe("4 esmaltações")
    expect(p.sessions).toHaveLength(4)
    const values = await prisma.packageSession.findMany({ where: { packageId } })
    expect(values.reduce((n, s) => n + s.priceCents, 0)).toBe(10001)
    expect(values.every((s) => s.durationMin === 30 && s.bufferMin === 15)).toBe(true)
    expect(await getPublicService(businessId, serviceId)).toBeNull()
    expect(await getPublicService(businessId, serviceId, templateId)).toMatchObject({
      id: serviceId,
    })
    expect(await getPublicService(businessId, serviceId, "outro-pacote")).toBeNull()
  })
  it("bloqueia acesso de outra cliente e acesso sem sessão", async () => {
    for (const user of [null, { id: otherId, role: "CLIENT" as const }]) {
      session.user = user
      expect(await packageSlotsAction(sessions[0].id, "2027-02-01")).toHaveProperty("error")
      expect(await bookPackageSessionAction(sessions[0].id, start.toISOString())).toHaveProperty(
        "error",
      )
    }
  })
  it("reserva a mesma sessão uma única vez sob concorrência, mesmo em datas diferentes", async () => {
    const results = await Promise.allSettled(
      [start, next].map((startsAt) =>
        bookAppointment({
          businessId,
          clientId,
          serviceId,
          packageSessionId: sessions[0].id,
          startsAt,
          status: "CONFIRMED",
          origin: "ADMIN",
        }),
      ),
    )
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1)
    const a = await prisma.appointment.findFirstOrThrow({
      where: { packageSessionId: sessions[0].id },
    })
    expect(a.priceCents).toBe(2501)
    expect(a.serviceEndsAt.getTime() - a.startsAt.getTime()).toBe(30 * 60000)
    expect(a.endsAt.getTime() - a.serviceEndsAt.getTime()).toBe(15 * 60000)
  })
  it("agenda e remarca sessões individualmente sem mudar preço, vínculo ou outras sessões", async () => {
    session.user = { id: clientId, role: "CLIENT" }
    expect(
      await bookPackageSessionAction(sessions[1].id, addDays(start, 2).toISOString()),
    ).toHaveProperty("success")
    const a = await prisma.appointment.findFirstOrThrow({
      where: { packageSessionId: sessions[0].id },
    })
    const other = await prisma.appointment.findFirstOrThrow({
      where: { packageSessionId: sessions[1].id },
    })
    const moved = await bookAppointment({
      businessId,
      clientId,
      serviceId,
      rescheduleId: a.id,
      startsAt: addDays(start, 3),
      origin: a.origin,
      status: a.status,
    })
    expect(moved.id).toBe(a.id)
    expect(moved.packageSessionId).toBe(sessions[0].id)
    expect(moved.priceCents).toBe(2501)
    expect(
      (await prisma.appointment.findUniqueOrThrow({ where: { id: other.id } })).startsAt,
    ).toEqual(other.startsAt)
    const ymd = new TZDate(addDays(start, 4), tz).toISOString().slice(0, 10)
    const slots = await slotsForDay(businessId, serviceId, ymd, { ignoreAppointmentId: moved.id })
    expect(slots[0].serviceEndsAt.getTime() - slots[0].startsAt.getTime()).toBe(30 * 60000)
    const wrongService = await prisma.service.create({
      data: { businessId, title: "Outro", durationMin: 30, priceCents: 4000 },
    })
    await expect(
      bookAppointment({
        businessId,
        clientId,
        serviceId: wrongService.id,
        rescheduleId: a.id,
        startsAt: addDays(start, 5),
        origin: a.origin,
        status: a.status,
      }),
    ).rejects.toThrow("não pode ser trocado")
  })
  it("cancelamento libera a sessão, preserva histórico e impede reabrir o atendimento antigo", async () => {
    const a = await prisma.appointment.findFirstOrThrow({
      where: { packageSessionId: sessions[0].id },
    })
    await changeAppointmentStatus(businessId, a.id, "CANCELLED")
    session.user = { id: clientId, role: "CLIENT" }
    expect(
      await bookPackageSessionAction(sessions[0].id, addDays(start, 6).toISOString()),
    ).toHaveProperty("success")
    await expect(changeAppointmentStatus(businessId, a.id, "CONFIRMED")).rejects.toThrow(
      "outro agendamento",
    )
    const p = (await listClientPackages(businessId, clientId))[0]
    expect(p.sessions[0].appointments).toHaveLength(2)
    expect(p.sessions[0].appointments.some((x) => x.status === "CANCELLED")).toBe(true)
  })
  it("contrata e agenda pelo fluxo comum e reverte a contratação se o horário estiver ocupado", async () => {
    const startsAt = addDays(start, 20)
    const input = {
      businessId,
      clientId,
      serviceId,
      packageTemplateId: templateId,
      startsAt,
      origin: "CLIENT" as const,
      status: "CONFIRMED" as const,
    }
    const before = await prisma.clientPackage.count({ where: { businessId } })
    const appointment = await bookAppointment(input)
    expect(appointment.packageSessionId).toBeTruthy()
    const purchasedSession = await prisma.packageSession.findUniqueOrThrow({
      where: { id: appointment.packageSessionId! },
      include: { package: { include: { sessions: true } } },
    })
    expect(purchasedSession.package.sessions).toHaveLength(2)
    expect(purchasedSession.package.priceCents).toBe(20000)
    expect(purchasedSession.durationMin).toBe(90)
    await expect(bookAppointment(input)).rejects.toThrow("ocupado")
    expect(await prisma.clientPackage.count({ where: { businessId } })).toBe(before + 1)
    await prisma.appointment.delete({ where: { id: appointment.id } })
    await prisma.clientPackage.delete({ where: { id: purchasedSession.packageId } })
  })
  it("falta libera a sessão e conclusão consome uma única sessão", async () => {
    const a = await prisma.appointment.findFirstOrThrow({
      where: { packageSessionId: sessions[1].id },
    })
    await changeAppointmentStatus(businessId, a.id, "NO_SHOW")
    const b = await bookAppointment({
      businessId,
      clientId,
      serviceId,
      packageSessionId: sessions[1].id,
      startsAt: addMinutes(addDays(start, 7), 60),
      origin: "ADMIN",
      status: "CONFIRMED",
    })
    await changeAppointmentStatus(businessId, b.id, "DONE")
    await expect(
      bookAppointment({
        businessId,
        clientId,
        serviceId,
        packageSessionId: sessions[1].id,
        startsAt: addDays(start, 8),
        origin: "ADMIN",
        status: "CONFIRMED",
      }),
    ).rejects.toThrow("já está agendada")
    const p = (await listClientPackages(businessId, clientId))[0]
    expect(p.sessions.filter((s) => s.appointments.some((a) => a.status === "DONE"))).toHaveLength(
      1,
    )
    expect(p.sessions[2].appointments).toHaveLength(0)
  })
})
