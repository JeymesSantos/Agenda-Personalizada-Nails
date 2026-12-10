import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { cn } from "cn"

import { PageHeader } from "@/components/layout/page-header"
import { InstallCard } from "@/components/pwa/install-ui"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty-state"
import { InfoBox } from "@/components/ui/info-box"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SignOutButton } from "@/features/auth/components/sign-out-button"
import { MyAppointmentCard } from "@/features/client-area/components/appointment-card"
import { PortfolioPreview } from "@/features/client-area/components/portfolio-preview"
import { canChange, getMyAppointments, resolveClientAccess } from "@/features/client-area/queries"
import { getPublicBusinessOrThrow, listPublicHighlights } from "@/features/public/queries"
import { ClientPackages } from "@/features/packages/components/client-packages"
import { listClientPackages } from "@/features/packages/core"

export const metadata: Metadata = { title: "Meus horários" }

/* Meus horários (M7): próximos e anteriores; acesso por conta ou por link com token. */
export default async function MeusHorariosPage({ searchParams }: PageProps<"/meus-horarios">) {
  const sp = await searchParams
  const token = typeof sp.t === "string" ? sp.t : null
  const access = await resolveClientAccess(token)
  if (!access) redirect("/entrar?next=%2Fmeus-horarios")
  const now = new Date()
  const [{ client, upcoming, past }, business] = await Promise.all([
    getMyAppointments(access, now),
    getPublicBusinessOrThrow(),
  ])
  const firstName = client.name.split(" ")[0]
  const tz = business.timezone
  const [packages, photos] = await Promise.all([
    access.kind === "member"
      ? listClientPackages(business.id, access.clientId)
      : Promise.resolve([]),
    listPublicHighlights(business.id),
  ])
  const hasPackages = packages.length > 0
  const whatsappUrl = business.whatsapp ? `https://wa.me/55${business.whatsapp}` : null

  return (
    <main className="mx-auto flex w-full max-w-[1920px] flex-col gap-8 px-5 pt-8 pb-10 lg:px-10 lg:pt-12">
      <div className="flex min-w-0 flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        {/* no desktop o "Sair" fica no cabeçalho público; aqui só no celular */}
        <PageHeader
          className="min-w-0 flex-1"
          eyebrow={`Olá, ${firstName}`}
          title="Meus horários"
          actions={
            access.kind === "member" ? (
              <div className="lg:hidden">
                <SignOutButton role="CLIENT" />
              </div>
            ) : undefined
          }
        />

        <InstallCard layout="banner" className="min-w-0 lg:w-[65%]" />
      </div>

      <div
        className={cn(
          "grid min-w-0 items-start gap-6",
          (hasPackages || photos.length > 0) && "md:grid-cols-2",
          hasPackages && photos.length > 0 && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_30%]",
          !hasPackages && photos.length > 0 && "lg:grid-cols-[minmax(0,1fr)_30%]",
          !hasPackages && photos.length === 0 && "max-w-[760px]",
        )}
      >
        <section aria-labelledby="my-appointments-title" className="flex min-w-0 flex-col gap-4">
          <h2 id="my-appointments-title" className="type-h2">
            Meus agendamentos
          </h2>

          <Tabs defaultValue="proximos" className="min-w-0">
            <TabsList className="w-full">
              <TabsTrigger value="proximos">Próximos ({upcoming.length})</TabsTrigger>
              <TabsTrigger value="anteriores">Anteriores</TabsTrigger>
            </TabsList>
            <TabsContent value="proximos" className="flex flex-col gap-4">
              {upcoming.length === 0 ? (
                <EmptyState
                  title="Nenhum horário agendado"
                  description="Quando você agendar, seus próximos horários aparecem aqui."
                  action={
                    <Button asChild size="sm">
                      <Link href="/agendar">Agendar horário</Link>
                    </Button>
                  }
                />
              ) : (
                upcoming.map((a) => (
                  <MyAppointmentCard
                    key={a.id}
                    id={a.id}
                    code={a.code}
                    serviceTitle={a.packageSession?.serviceTitle ?? a.service.title}
                    packageLabel={
                      a.packageSession
                        ? `${a.packageSession.package.title} · Sessão ${a.packageSession.position}/${a.packageSession.package._count.sessions}`
                        : undefined
                    }
                    packageSession={Boolean(a.packageSessionId)}
                    notices={a.notices}
                    startsAt={a.startsAt}
                    serviceEndsAt={a.serviceEndsAt}
                    status={a.status}
                    timezone={tz}
                    token={token}
                    editable
                    changeAllowed={canChange(a.startsAt, a.business.cancelMinHours, now)}
                  />
                ))
              )}
            </TabsContent>
            <TabsContent value="anteriores" className="flex flex-col gap-4">
              {past.length === 0 ? (
                <EmptyState title="Nenhum atendimento anterior" />
              ) : (
                past.map((a) => (
                  <MyAppointmentCard
                    key={a.id}
                    id={a.id}
                    code={a.code}
                    serviceTitle={a.packageSession?.serviceTitle ?? a.service.title}
                    packageLabel={
                      a.packageSession
                        ? `${a.packageSession.package.title} · Sessão ${a.packageSession.position}/${a.packageSession.package._count.sessions}`
                        : undefined
                    }
                    notices={a.notices}
                    startsAt={a.startsAt}
                    serviceEndsAt={a.serviceEndsAt}
                    status={a.status}
                    timezone={tz}
                    token={token}
                    editable={false}
                    changeAllowed={false}
                  />
                ))
              )}
            </TabsContent>
          </Tabs>

          <InfoBox tone="info">
            Alterações gratuitas até {business.cancelMinHours} h antes do horário. Depois disso,{" "}
            {whatsappUrl ? (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="text-pink-300 hover:underline"
              >
                fale com a {business.name.split(" ")[0]} no WhatsApp
              </a>
            ) : (
              `fale com a ${business.name.split(" ")[0]} no WhatsApp`
            )}
            .
          </InfoBox>

          {access.kind === "token" && !client.passwordHash ? (
            <div className="bg-surface border-subtle flex flex-col gap-3 rounded-md border p-4">
              <p className="type-body-medium">Guarde o link deste agendamento</p>
              <p className="type-body text-secondary-txt">
                Este link permite consultar, remarcar ou cancelar somente este agendamento. Para
                ajuda com seu cadastro, fale com o studio.
              </p>
            </div>
          ) : null}
          {access.kind === "member" && !hasPackages ? (
            <p className="type-body text-secondary-txt">Nenhum pacote contratado.</p>
          ) : null}
        </section>

        {hasPackages ? <ClientPackages packages={packages} timezone={tz} /> : null}

        {photos.length > 0 ? (
          <PortfolioPreview
            photos={photos}
            className={cn("min-w-0", hasPackages && "md:col-span-2 lg:col-span-1")}
          />
        ) : null}
      </div>
    </main>
  )
}
