"use client"

import { useMemo, useState } from "react"
import { SearchIcon } from "lucide-react"

import { Chip, ChipGroup } from "@/components/ui/chip"
import { EmptyState } from "@/components/ui/empty-state"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ServiceCard, type ServiceCardData } from "@/features/services/components/service-card"
import { PackageCard, type PackageCardData } from "@/features/packages/components/package-card"

export type CatalogService = ServiceCardData & {
  id: string
  categoryId: string | null
  categoryName: string | null
}

/* Catálogo (M3 / "Ver todos os serviços"): busca, chips por categoria e cards com Agendar. */
export function ServiceCatalog({
  services,
  packages = [],
  ctaLabel = "Agendar",
}: {
  services: CatalogService[]
  packages?: PackageCardData[]
  ctaLabel?: string
}) {
  const [query, setQuery] = useState("")
  const [categoryId, setCategoryId] = useState<string | null>(null)

  const categories = useMemo(() => {
    const map = new Map<string, string>()
    for (const s of services)
      if (s.categoryId && s.categoryName) map.set(s.categoryId, s.categoryName)
    return [...map.entries()].map(([id, name]) => ({ id, name }))
  }, [services])

  const filtered = services.filter((s) => {
    if (categoryId && s.categoryId !== categoryId) return false
    const q = query.trim().toLowerCase()
    if (!q) return true
    return (
      s.title.toLowerCase().includes(q) ||
      (s.description ?? "").toLowerCase().includes(q) ||
      (s.categoryName ?? "").toLowerCase().includes(q)
    )
  })
  const filteredPackages = packages.filter((item) => {
    if (categoryId && categoryId !== "__packages__") return false
    const q = query.trim().toLowerCase()
    return !q || `${item.title} ${item.description} pacote`.toLowerCase().includes(q)
  })

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-col gap-2 lg:max-w-xl">
        <Label htmlFor="busca">Buscar</Label>
        <Input
          id="busca"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Alongamento, manutenção, nail art…"
          startIcon={<SearchIcon />}
        />
      </div>
      {categories.length > 0 || packages.length > 0 ? (
        <ChipGroup>
          <Chip active={categoryId === null} onClick={() => setCategoryId(null)}>
            Todos
          </Chip>
          {packages.length > 0 && (
            <Chip
              active={categoryId === "__packages__"}
              onClick={() => setCategoryId(categoryId === "__packages__" ? null : "__packages__")}
            >
              Pacotes
            </Chip>
          )}
          {categories.map((c) => (
            <Chip
              key={c.id}
              active={categoryId === c.id}
              onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}
            >
              {c.name}
            </Chip>
          ))}
        </ChipGroup>
      ) : null}
      {filtered.length === 0 && filteredPackages.length === 0 ? (
        <EmptyState
          title="Nenhum serviço encontrado"
          description="Tente outra palavra ou categoria."
        />
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 min-[90rem]:grid-cols-4 min-[120rem]:grid-cols-5">
          {filtered.map((s) => (
            <ServiceCard
              key={s.id}
              service={s}
              href={`/agendar/${s.id}/horario`}
              ctaLabel={ctaLabel}
            />
          ))}
          {filteredPackages.map((item) => (
            <PackageCard key={`package-${item.id}`} package={item} />
          ))}
        </div>
      )}
    </div>
  )
}
