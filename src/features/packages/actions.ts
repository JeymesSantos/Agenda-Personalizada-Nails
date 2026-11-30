"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { BookingError, bookAppointment, slotsForDay } from "@/features/booking/core"
import { prisma } from "@/lib/prisma"
import { requireAdmin, getCurrentUser } from "@/lib/session"
import { fmtTime } from "@/lib/dates"
import { assignPackage } from "./core"
import { packageSchema } from "./rules"

const resourceId = z.string().min(1).max(128)

async function ownerBusiness() {
  const user = await requireAdmin()
  return prisma.business.findUniqueOrThrow({ where: { ownerId: user.id }, select: { id: true } })
}

function refreshPackages(clientId?: string) {
  revalidatePath("/admin/servicos/pacotes")
  revalidatePath("/admin/clientes", "layout")
  if (clientId) revalidatePath(`/admin/clientes/${clientId}`)
  revalidatePath("/meus-horarios")
  revalidatePath("/admin/agenda")
  revalidatePath("/admin")
}

export async function savePackageTemplateAction(id: string | null, input: unknown) {
  const business = await ownerBusiness()
  if (!resourceId.nullable().safeParse(id).success) return { error: "Pacote inválido." }
  const parsed = packageSchema.safeParse(input)
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Confira os dados do pacote." }
  const v = parsed.data
  const count = await prisma.service.count({
    where: { businessId: business.id, id: { in: v.items.map((i) => i.serviceId) } },
  })
  if (count !== v.items.length) return { error: "Escolha serviços deste studio." }
  const data = {
    title: v.title,
    priceCents: v.priceCents,
    items: { create: v.items.map((i, order) => ({ ...i, order })) },
  }
  if (id) {
    const template = await prisma.packageTemplate.findFirst({
      where: { id, businessId: business.id },
      select: { id: true },
    })
    if (!template) return { error: "Pacote não encontrado." }
    await prisma.packageTemplate.update({
      where: { id },
      data: { ...data, items: { deleteMany: {}, ...data.items } },
    })
  } else await prisma.packageTemplate.create({ data: { businessId: business.id, ...data } })
  refreshPackages()
  return { success: "Pacote salvo. Os pacotes já contratados foram preservados." }
}

export async function togglePackageTemplateAction(id: string, active: boolean) {
  const business = await ownerBusiness()
  if (!z.object({ id: resourceId, active: z.boolean() }).safeParse({ id, active }).success)
    return { error: "Situação inválida." }
  await prisma.packageTemplate.updateMany({
    where: { id, businessId: business.id },
    data: { active },
  })
  refreshPackages()
  return {
    success: active
      ? "Pacote ativado."
      : "Pacote arquivado. As sessões contratadas continuam disponíveis.",
  }
}

export async function assignPackageAction(clientId: string, templateId: string) {
  const business = await ownerBusiness()
  if (
    !z.object({ clientId: resourceId, templateId: resourceId }).safeParse({ clientId, templateId })
      .success
  )
    return { error: "Escolha uma cliente e um pacote válidos." }
  try {
    await assignPackage(business.id, clientId, templateId)
  } catch (error) {
    if (error instanceof BookingError) return { error: error.message }
    throw error
  }
  refreshPackages(clientId)
  return { success: "Pacote adicionado à cliente." }
}

async function authorizedSession(id: string) {
  const user = await getCurrentUser()
  if (!user || !resourceId.safeParse(id).success) return null
  return prisma.packageSession.findFirst({
    where: {
      id,
      package: user.role === "ADMIN" ? { business: { ownerId: user.id } } : { clientId: user.id },
    },
    include: { package: { include: { business: { select: { timezone: true } } } } },
  })
}

export async function packageSlotsAction(id: string, ymd: string) {
  const session = await authorizedSession(id)
  if (!session) return { error: "Sessão não encontrada." }
  if (!z.iso.date().safeParse(ymd).success) return { error: "Escolha uma data válida." }
  try {
    const slots = await slotsForDay(session.package.businessId, session.serviceId, ymd, {
      serviceTiming: session,
    })
    return {
      slots: slots.map((s) => ({
        iso: s.startsAt.toISOString(),
        label: fmtTime(s.startsAt, session.package.business.timezone),
      })),
    }
  } catch (error) {
    if (error instanceof BookingError) return { error: error.message }
    throw error
  }
}

export async function bookPackageSessionAction(id: string, startsAt: string) {
  const session = await authorizedSession(id)
  if (!session) return { error: "Sessão não encontrada." }
  if (
    !z.iso.datetime({ offset: true }).safeParse(startsAt).success ||
    new Date(startsAt) <= new Date()
  )
    return { error: "Escolha um horário futuro válido." }
  const user = await getCurrentUser()
  try {
    await bookAppointment({
      businessId: session.package.businessId,
      clientId: session.package.clientId,
      serviceId: session.serviceId,
      packageSessionId: session.id,
      startsAt: new Date(startsAt),
      origin: user!.role === "ADMIN" ? "ADMIN" : "CLIENT",
      status: user!.role === "ADMIN" ? "CONFIRMED" : "PENDING",
    })
  } catch (error) {
    if (error instanceof BookingError) return { error: error.message }
    throw error
  }
  refreshPackages(session.package.clientId)
  return { success: "Sessão agendada." }
}
