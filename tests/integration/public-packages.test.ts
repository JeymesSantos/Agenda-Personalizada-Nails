import "dotenv/config"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))

import { prisma } from "../../src/lib/prisma"
import { getPublicPackage, listPublicPackages } from "../../src/features/packages/queries"

describe.skipIf(!process.env.DATABASE_URL)("catálogo público de pacotes", () => {
  let ownerId: string, businessId: string, serviceId: string, templateId: string
  beforeAll(async () => {
    const owner = await prisma.user.create({
      data: { name: "Studio público de pacotes", role: "ADMIN" },
    })
    ownerId = owner.id
    const business = await prisma.business.create({
      data: {
        ownerId,
        name: "Pacotes públicos",
        slug: `public-${ownerId}`,
        codePrefix: `P${ownerId}`,
      },
    })
    businessId = business.id
    const service = await prisma.service.create({
      data: {
        businessId: business.id,
        title: "Esmaltação pública",
        durationMin: 45,
        bufferMin: 10,
        priceCents: 7000,
      },
    })
    serviceId = service.id
    const template = await prisma.packageTemplate.create({
      data: {
        businessId: business.id,
        title: "Duas sessões",
        priceCents: 10001,
        items: { create: { serviceId, quantity: 2, order: 0 } },
      },
    })
    templateId = template.id
  })
  afterAll(async () => {
    if (businessId) {
      await prisma.packageTemplate.deleteMany({ where: { businessId } })
      await prisma.service.deleteMany({ where: { businessId } })
      await prisma.business.deleteMany({ where: { id: businessId } })
    }
    if (ownerId) await prisma.user.delete({ where: { id: ownerId } })
  })
  it("publica somente pacotes ativos com sessões e respeita o studio", async () => {
    await prisma.packageTemplate.createMany({
      data: [
        { businessId, title: "Vazio", priceCents: 100 },
        { businessId, title: "Arquivado", priceCents: 100, active: false },
      ],
    })
    const items = await listPublicPackages(businessId)
    expect(items.map((item) => item.id)).toEqual([templateId])
    expect(items[0]).toMatchObject({
      priceCents: 10001,
      sessionCount: 2,
      description: "2 × Esmaltação pública",
    })
    expect(await getPublicPackage("outro-studio", templateId)).toBeNull()
  })
  it("usa as fotos e o enquadramento próprios do pacote no catálogo", async () => {
    await prisma.packageTemplate.update({
      where: { id: templateId },
      data: {
        photoUrls: ["/hero/hero-1.jpg"],
        photoFocus: { "/hero/hero-1.jpg": { x: 20, y: 70 } },
      },
    })
    expect(await getPublicPackage(businessId, templateId)).toMatchObject({
      photoUrl: "/hero/hero-1.jpg",
      photoPosition: "20% 70%",
    })
  })
  it("recusa pacote arquivado após a consulta do catálogo e ids inválidos", async () => {
    await prisma.packageTemplate.update({ where: { id: templateId }, data: { active: false } })
    expect(await getPublicPackage(businessId, templateId)).toBeNull()
    expect(await getPublicPackage(businessId, "")).toBeNull()
  })
})
