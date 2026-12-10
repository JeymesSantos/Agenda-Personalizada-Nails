import "dotenv/config"
import { TZDate } from "@date-fns/tz"
import { addDays } from "date-fns"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
const session = vi.hoisted(() => ({ user: null as { id: string; role: string } | null }))
vi.mock("@/lib/session", () => ({
  requireAdmin: async () => {
    if (session.user?.role !== "ADMIN") throw new Error("Sem acesso")
    return session.user
  },
}))
import { prisma } from "../../src/lib/prisma"
import { createAppointmentAction } from "../../src/features/agenda/actions"

describe.skipIf(!process.env.DATABASE_URL)(
  "nova tela de agendamento admin: vínculos no servidor",
  () => {
    let ownerId: string,
      otherOwnerId: string,
      businessId: string,
      otherBusinessId: string,
      serviceId: string,
      otherServiceId: string,
      templateId: string,
      clientId: string,
      otherClientId: string,
      sessionId: string
    let newClientId: string | undefined
    const stamp = Date.now()
    const whatsapp = `119${String(stamp).slice(-8)}`
    const date = new TZDate(addDays(new Date(), 90), "America/Sao_Paulo")
    const start = new TZDate(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      9,
      0,
      0,
      "America/Sao_Paulo",
    )
    function form(values: Record<string, string>) {
      const fd = new FormData()
      Object.entries({ serviceId, startsAt: start.toISOString(), ...values }).forEach(([k, v]) =>
        fd.set(k, k === "startsAt" ? new Date(v).toISOString() : v),
      )
      return fd
    }
    beforeAll(async () => {
      ownerId = (await prisma.user.create({ data: { name: "Admin agenda", role: "ADMIN" } })).id
      otherOwnerId = (
        await prisma.user.create({ data: { name: "Outro admin agenda", role: "ADMIN" } })
      ).id
      for (const owner of [ownerId, otherOwnerId]) {
        const b = await prisma.business.create({
          data: {
            ownerId: owner,
            name: "Studio agenda",
            slug: `admin-booking-${owner}`,
            codePrefix: `ADM${owner}`,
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
        const s = await prisma.service.create({
          data: {
            businessId: b.id,
            title: "Serviço agenda",
            durationMin: 30,
            bufferMin: 10,
            priceCents: 9000,
          },
        })
        if (owner === ownerId) {
          businessId = b.id
          serviceId = s.id
        } else {
          otherBusinessId = b.id
          otherServiceId = s.id
        }
      }
      clientId = (
        await prisma.user.create({
          data: {
            name: "Cliente existente",
            role: "CLIENT",
            whatsapp,
            passwordHash: "test-only-preserved",
          },
        })
      ).id
      otherClientId = (
        await prisma.user.create({ data: { name: "Outra cliente", role: "CLIENT" } })
      ).id
      templateId = (
        await prisma.packageTemplate.create({
          data: {
            businessId,
            title: "Pacote admin",
            priceCents: 12001,
            items: { create: { serviceId, quantity: 2, order: 0 } },
          },
        })
      ).id
      const p = await prisma.clientPackage.create({
        data: {
          businessId,
          clientId,
          title: "Condições contratadas",
          priceCents: 12001,
          sessions: {
            create: {
              serviceId,
              serviceTitle: "Serviço contratado",
              durationMin: 20,
              bufferMin: 5,
              priceCents: 6001,
              position: 1,
            },
          },
        },
        include: { sessions: true },
      })
      sessionId = p.sessions[0].id
      session.user = { id: ownerId, role: "ADMIN" }
    })
    afterAll(async () => {
      for (const id of [businessId, otherBusinessId].filter(Boolean)) {
        await prisma.appointment.deleteMany({ where: { businessId: id } })
        await prisma.clientPackage.deleteMany({ where: { businessId: id } })
        await prisma.packageTemplate.deleteMany({ where: { businessId: id } })
        await prisma.service.deleteMany({ where: { businessId: id } })
        await prisma.business.delete({ where: { id } })
      }
      await prisma.user.deleteMany({
        where: {
          id: {
            in: [ownerId, otherOwnerId, clientId, otherClientId, newClientId].filter(
              (id): id is string => Boolean(id),
            ),
          },
        },
      })
    })
    it("recusa serviço de outro studio antes de cadastrar uma nova cliente", async () => {
      const untouched = `118${String(stamp).slice(-8)}`
      expect(
        await createAppointmentAction(
          form({ serviceId: otherServiceId, clientName: "Não criar", clientWhatsapp: untouched }),
        ),
      ).toHaveProperty("error")
      expect(await prisma.user.findUnique({ where: { whatsapp: untouched } })).toBeNull()
    })
    it("recusa sessão com cliente trocada e acesso de outra profissional", async () => {
      expect(
        await createAppointmentAction(
          form({ clientId: otherClientId, packageSessionId: sessionId }),
        ),
      ).toHaveProperty("error")
      session.user = { id: otherOwnerId, role: "ADMIN" }
      expect(
        await createAppointmentAction(form({ clientId, packageSessionId: sessionId })),
      ).toHaveProperty("error")
      session.user = { id: ownerId, role: "ADMIN" }
      expect(await prisma.appointment.count({ where: { packageSessionId: sessionId } })).toBe(0)
    })
    it("agenda sessão com duração e preço contratados e impede duplicação", async () => {
      expect(
        await createAppointmentAction(form({ clientId, packageSessionId: sessionId })),
      ).toHaveProperty("success")
      const a = await prisma.appointment.findFirstOrThrow({
        where: { packageSessionId: sessionId },
      })
      expect(a.priceCents).toBe(6001)
      expect(a.serviceEndsAt.getTime() - a.startsAt.getTime()).toBe(20 * 60000)
      expect(a.endsAt.getTime() - a.serviceEndsAt.getTime()).toBe(5 * 60000)
      expect(
        await createAppointmentAction(
          form({
            clientId,
            packageSessionId: sessionId,
            startsAt: addDays(start, 1).toISOString(),
          }),
        ),
      ).toHaveProperty("error")
    })
    it("contrata pacote para nova cliente sem senha e preserva contas existentes pelo WhatsApp", async () => {
      const fresh = `117${String(stamp).slice(-8)}`
      expect(
        await createAppointmentAction(
          form({
            clientName: "Nova sem conta",
            clientWhatsapp: fresh,
            packageTemplateId: templateId,
            startsAt: addDays(start, 2).toISOString(),
          }),
        ),
      ).toHaveProperty("success")
      const c = await prisma.user.findUniqueOrThrow({ where: { whatsapp: fresh } })
      newClientId = c.id
      expect(c.passwordHash).toBeNull()
      const p = await prisma.clientPackage.findFirstOrThrow({
        where: { clientId: c.id },
        include: { sessions: true },
      })
      expect(p.sessions).toHaveLength(2)
      expect(p.sessions.reduce((n, s) => n + s.priceCents, 0)).toBe(12001)
      expect(
        await createAppointmentAction(
          form({
            clientName: "Nome não deve sobrescrever",
            clientWhatsapp: whatsapp,
            startsAt: addDays(start, 3).toISOString(),
          }),
        ),
      ).toHaveProperty("success")
      expect(await prisma.user.findUniqueOrThrow({ where: { id: clientId } })).toMatchObject({
        name: "Cliente existente",
        passwordHash: "test-only-preserved",
      })
    })
  },
)
