import { notFound } from "next/navigation"
import { PageHeader } from "@/components/layout/page-header"
import { ServiceForm } from "@/features/services/components/service-form"
import { savePackageFormAction } from "@/features/packages/actions"
import { readPhotoFocus } from "@/lib/media-focus"
import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/session"

export default async function EditarPacotePage({
  params,
}: PageProps<"/admin/servicos/pacotes/[id]">) {
  const user = await requireAdmin()
  const { id } = await params
  const business = await prisma.business.findUniqueOrThrow({
    where: { ownerId: user.id },
    select: { id: true },
  })
  const [template, services] = await Promise.all([
    prisma.packageTemplate.findFirst({
      where: { id, businessId: business.id },
      include: { items: { orderBy: { order: "asc" } } },
    }),
    prisma.service.findMany({
      where: { businessId: business.id },
      select: { id: true, title: true },
      orderBy: { order: "asc" },
    }),
  ])
  if (!template) notFound()
  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-5 py-6 lg:px-10 lg:py-8">
      <PageHeader title="Editar pacote" variant="heading" />
      <ServiceForm
        action={savePackageFormAction.bind(null, id)}
        categories={[]}
        typicalOpenMinutes={0}
        packageServices={services}
        packageTemplate={{
          id,
          items: template.items.map((item) => ({
            serviceId: item.serviceId,
            quantity: item.quantity,
          })),
        }}
        initial={{
          title: template.title,
          description: template.description,
          priceCents: template.priceCents,
          photoUrls: template.photoUrls,
          photoFocus: readPhotoFocus(template.photoFocus),
        }}
      />
    </main>
  )
}
