import "server-only"

import { prisma } from "@/lib/prisma"
import { BookingError } from "@/features/booking/core"
import { sessionPrices } from "./rules"

export async function assignPackage(businessId: string, clientId: string, templateId: string) {
  return prisma.$transaction(async (tx) => {
    const client = await tx.user.findFirst({
      where: {
        id: clientId,
        role: "CLIENT",
        OR: [
          { passwordHash: { not: null } },
          { appointments: { some: { businessId } } },
          { packages: { some: { businessId } } },
        ],
      },
      select: { id: true },
    })
    if (!client) throw new BookingError("Cliente não encontrada.", "NOT_FOUND")
    const template = await tx.packageTemplate.findFirst({
      where: { id: templateId, businessId, active: true },
      include: { items: { orderBy: { order: "asc" }, include: { service: true } } },
    })
    if (!template || !template.items.length)
      throw new BookingError("Pacote indisponível.", "NOT_FOUND")
    const services = template.items.flatMap((item) =>
      Array.from({ length: item.quantity }, () => item.service),
    )
    const prices = sessionPrices(template.priceCents, services.length)
    return tx.clientPackage.create({
      data: {
        businessId,
        clientId,
        title: template.title,
        priceCents: template.priceCents,
        sessions: {
          create: services.map((s, i) => ({
            serviceId: s.id,
            serviceTitle: s.title,
            durationMin: s.durationMin,
            bufferMin: s.bufferMin,
            priceCents: prices[i],
            position: i + 1,
          })),
        },
      },
    })
  })
}

/** Chamado somente após autorizar a cliente ou a profissional. */
export async function listClientPackages(businessId: string, clientId: string) {
  return prisma.clientPackage.findMany({
    where: { businessId, clientId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      priceCents: true,
      sessions: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          serviceId: true,
          position: true,
          serviceTitle: true,
          appointments: {
            orderBy: { createdAt: "desc" },
            select: { id: true, startsAt: true, status: true },
          },
        },
      },
    },
  })
}
