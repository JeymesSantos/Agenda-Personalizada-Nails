"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PortfolioMedia } from "@/features/portfolio/components/portfolio-media"
import { useMediaQuery } from "@/lib/use-media-query"

type Highlight = {
  id: string
  url: string
  caption: string | null
  wantThis: boolean
  service: { id: string; title: string; visible: boolean } | null
}

export function PortfolioPreview({
  photos,
  className,
}: {
  photos: Highlight[]
  className?: string
}) {
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)", true)
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const rotates = photos.length > 1 && !reducedMotion && !paused && !hovered && !focused

  useEffect(() => {
    if (!rotates) return
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible")
        setIndex((current) => (current + 1) % photos.length)
    }, 6_000)
    return () => window.clearInterval(timer)
  }, [rotates, photos.length])

  const activeIndex = index % photos.length
  const photo = photos[activeIndex]
  if (!photo) return null
  const title = photo.caption ?? photo.service?.title ?? "Inspiração do studio"
  const step = (offset: number) => {
    setPaused(true)
    setIndex((current) => (current + offset + photos.length) % photos.length)
  }

  return (
    <section
      aria-labelledby="portfolio-preview-title"
      className={className}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
      }}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <h2 id="portfolio-preview-title" className="type-h2">
          Você também vai amar
        </h2>
        <div className="bg-surface border-subtle relative isolate h-[400px] overflow-hidden rounded-md border lg:h-[504px]">
          <PortfolioMedia
            key={photo.id}
            src={photo.url}
            alt={title}
            sizes="(min-width: 1024px) 30vw, 100vw"
            className="object-cover"
          />
          <Link
            href={`/portfolio?foto=${photo.id}#foto`}
            className="absolute inset-0 flex flex-col justify-end gap-1 bg-gradient-to-t from-black/90 via-black/20 to-transparent p-4 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-pink-300"
            aria-label={`Ver trabalho: ${title}`}
          >
            <h3 className="type-body-medium break-words text-white">{title}</h3>
            <span className="type-caption text-pink-300">Ver detalhes</span>
          </Link>
          {photo.wantThis && photo.service?.visible ? (
            <Button
              asChild
              size="xs"
              variant="secondary"
              className="bg-base/80 absolute top-4 left-4"
            >
              <Link href={`/agendar/${photo.service.id}/horario`}>
                <CalendarIcon /> Quero esse
              </Link>
            </Button>
          ) : null}
        </div>
        {photos.length > 1 ? (
          <div
            className="flex flex-wrap items-center justify-between gap-2"
            aria-label="Navegação dos destaques"
          >
            <span className="type-body text-secondary-txt">
              {activeIndex + 1} de {photos.length}
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="icon-sm"
                aria-label="Destaque anterior"
                onClick={() => step(-1)}
              >
                <ChevronLeftIcon />
              </Button>
              {!reducedMotion ? (
                <Button
                  variant="secondary"
                  size="icon-sm"
                  aria-label={paused ? "Ativar alternância automática" : "Pausar destaques"}
                  onClick={() => setPaused((value) => !value)}
                >
                  {paused ? <PlayIcon /> : <PauseIcon />}
                </Button>
              ) : null}
              <Button
                variant="secondary"
                size="icon-sm"
                aria-label="Próximo destaque"
                onClick={() => step(1)}
              >
                <ChevronRightIcon />
              </Button>
            </div>
          </div>
        ) : null}
        <Link href="/portfolio" className="type-body-medium w-fit text-pink-300 hover:underline">
          Ver portfólio completo
        </Link>
      </div>
    </section>
  )
}
