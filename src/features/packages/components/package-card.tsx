import { ServiceCard } from "@/features/services/components/service-card"
import { formatCentsExact } from "@/lib/money"

export type PackageCardData = {
  id: string
  title: string
  priceCents: number
  sessionCount: number
  description: string
  photoUrl: string | null
  photoPosition?: string
  firstServiceId: string
}

export function PackageCard({ package: item }: { package: PackageCardData }) {
  return (
    <ServiceCard
      service={{
        ...item,
        durationMin: 0,
        priceLabel: formatCentsExact(item.priceCents),
        durationLabel: `${item.sessionCount} ${item.sessionCount === 1 ? "sessão" : "sessões"} · Datas independentes`,
      }}
      href={`/agendar/${item.firstServiceId}/horario?pacote=${item.id}`}
      ctaLabel="Agendar"
    />
  )
}
