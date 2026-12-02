import "server-only"

import { prisma } from "@/lib/prisma"
import { getCurrentUser } from "@/lib/session"

export async function getClientPackageSession(businessId: string, id: string) {
  const user = await getCurrentUser()
  if (user?.role !== "CLIENT") return null
  return prisma.packageSession.findFirst({
    where: {
      id,
      package: { businessId, clientId: user.id },
      appointments: { none: { status: { in: ["PENDING", "CONFIRMED", "DONE"] } } },
    },
    include: { service: { include: { category: true } }, package: { select: { title: true } } },
  })
}

/**
 * Agendamento pelo código do comprovante. Acesso permitido quando o token de
 * gerenciamento confere (?t=) ou quando a cliente logada é a dona.
 */
export async function getAppointmentByCode(code: string, token: string | null) {
  const a = await prisma.appointment.findUnique({
    where: { code },
    include: {
      service: true,
      client: true,
      business: true,
      notices: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  })
  if (!a) return null
  if (token && token === a.manageToken) return a
  const user = await getCurrentUser()
  if (user?.role === "CLIENT" && user.id === a.clientId) return a
  return null
}
