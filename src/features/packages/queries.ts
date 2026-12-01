import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { photoPosition } from "@/lib/media-focus"
import { prisma } from "@/lib/prisma"

const publicPackageSelect = {
  id: true,
  title: true,
  description: true,
  photoUrls: true,
  photoFocus: true,
  priceCents: true,
  items: {
    orderBy: { order: "asc" },
    select: {
      quantity: true,
      service: {
        select: { id: true, title: true, durationMin: true, photoUrls: true, photoFocus: true },
      },
    },
  },
} satisfies Prisma.PackageTemplateSelect

function publicPackage(
  template: Prisma.PackageTemplateGetPayload<{ select: typeof publicPackageSelect }>,
) {
  const photo = template.items.find((item) => item.service.photoUrls.length)?.service
  return {
    id: template.id,
    title: template.title,
    priceCents: template.priceCents,
    sessionCount: template.items.reduce((total, item) => total + item.quantity, 0),
    description:
      template.description ||
      template.items.map((item) => `${item.quantity} × ${item.service.title}`).join(" · "),
    photoUrl: template.photoUrls[0] ?? photo?.photoUrls[0] ?? null,
    photoPosition: template.photoUrls.length
      ? photoPosition(template.photoFocus, template.photoUrls[0])
      : photo
        ? photoPosition(photo.photoFocus, photo.photoUrls[0])
        : undefined,
    firstServiceId: template.items[0].service.id,
    items: template.items.map((item) => ({
      serviceId: item.service.id,
      title: item.service.title,
      durationMin: item.service.durationMin,
      quantity: item.quantity,
    })),
  }
}

export async function listPublicPackages(businessId: string) {
  const templates = await prisma.packageTemplate.findMany({
    where: { businessId, active: true, items: { some: {} } },
    select: publicPackageSelect,
    orderBy: [{ order: "asc" }, { createdAt: "desc" }, { id: "asc" }],
  })
  return templates.map(publicPackage)
}

export async function getPublicPackage(businessId: string, id: string) {
  const template = await prisma.packageTemplate.findFirst({
    where: { id, businessId, active: true, items: { some: {} } },
    select: publicPackageSelect,
  })
  return template ? publicPackage(template) : null
}
