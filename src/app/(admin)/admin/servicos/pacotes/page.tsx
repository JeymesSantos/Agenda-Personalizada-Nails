import Link from "next/link"
import { PageHeader } from "@/components/layout/page-header"
import { Button } from "@/components/ui/button"
import { TemplateManager } from "@/features/packages/components/template-manager"
import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/session"

export const metadata = { title: "Pacotes de serviços" }

export default async function PacotesPage() {
  const user = await requireAdmin()
  const business = await prisma.business.findUniqueOrThrow({
    where: { ownerId: user.id },
    select: { id: true },
  })
  const [templates, services] = await Promise.all([
    prisma.packageTemplate.findMany({
      where: { businessId: business.id },
      include: { items: { orderBy: { order: "asc" } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.service.findMany({
      where: { businessId: business.id },
      select: { id: true, title: true },
      orderBy: { order: "asc" },
    }),
  ])
  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-5 py-6 lg:px-10 lg:py-8">
      <PageHeader
        title="Pacotes de serviços"
        variant="heading"
        description="Combine serviços e quantidades. Adicione o pacote pelo perfil da cliente."
        actions={
          <Button asChild variant="secondary">
            <Link href="/admin/servicos">Voltar aos serviços</Link>
          </Button>
        }
      />
      <TemplateManager
        templates={templates.map((t) => ({
          id: t.id,
          title: t.title,
          active: t.active,
          priceCents: t.priceCents,
          items: t.items.map((i) => ({ serviceId: i.serviceId, quantity: i.quantity })),
        }))}
        services={services}
      />
    </main>
  )
}
