import { expect, test } from "@playwright/test"
import bcrypt from "bcryptjs"
import { randomUUID } from "node:crypto"

import { TestDb } from "./helpers"

const db = new TestDb()
test.afterAll(() => db.close())

test("Meus horários alterna um destaque, redistribui conteúdo e preserva o acesso por token", async ({
  page,
}, testInfo) => {
  const id = `my-appointments-${randomUUID()}`
  const whatsapp = `119${String(Date.now()).slice(-8)}`
  const packageTitle = `Pacote de cuidados ${"personalizados".repeat(4)}`
  const serviceTitle = "Esmaltação em gel com acabamento e decoração personalizados"
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "install", { value: async () => {} }),
  )
  try {
    await db.one(
      `insert into "User" (id, name, role, "createdAt", "updatedAt")
       values ($1, 'Profissional de teste', 'ADMIN', now(), now())`,
      [`${id}-owner`],
    )
    await db.one(
      `insert into "User" (id, name, whatsapp, "passwordHash", role, "createdAt", "updatedAt")
       values ($1, 'Cliente de teste com nome longo', $2, $3, 'CLIENT', now(), now())`,
      [id, whatsapp, await bcrypt.hash("responsive-test-123", 10)],
    )
    // Studio próprio: as mudanças de estado não alteram os dados usados pelas outras jornadas.
    await db.one(
      `insert into "Business" (id, "ownerId", name, slug, "createdAt", "updatedAt")
       values ($1, $2, 'Letícia Fagundes', $1, '2000-01-01', now())`,
      [id, `${id}-owner`],
    )
    await db.one(
      `insert into "Service" (id, "businessId", title, "durationMin", "priceCents", "updatedAt")
       values ($1, $1, $2, 60, 9900, now())`,
      [id, serviceTitle],
    )
    await db.one(
      `insert into "ClientPackage" (id, "businessId", "clientId", title, "priceCents")
       values ($1, $1, $1, $2, 29700)`,
      [id, packageTitle],
    )
    await db.one(
      `insert into "PackageSession" (id, "packageId", "serviceId", "serviceTitle", "durationMin", "bufferMin", "priceCents", position)
       select $1 || '-session-' || n, $1, $1, $2, 60, 15, 9900, n from generate_series(1, 3) n`,
      [id, serviceTitle],
    )
    await db.one(
      `insert into "Appointment" (id, "businessId", "clientId", "serviceId", code,
          "startsAt", "serviceEndsAt", "endsAt", status, "priceCents", "manageToken", "packageSessionId", "updatedAt")
       select $1 || '-appointment-' || n, $1, $1, $1, $1 || '-code-' || n,
          start, start + interval '1 hour', start + interval '75 minutes',
          case when n = 3 then 'DONE'::"AppointmentStatus" else 'CONFIRMED'::"AppointmentStatus" end,
          9900, $1 || '-token-' || n,
          case when n = 1 then $1 || '-session-1' when n = 3 then $1 || '-session-2' else null end, now()
       from (values (1, now() + interval '5 days'), (2, now() + interval '1 hour'),
          (3, now() - interval '5 days')) times(n, start)`,
      [id],
    )
    await db.one(
      `insert into "Photo" (id, "businessId", "serviceId", url, caption, "wantThis", "featuredOnBio", "order")
       select $1 || '-photo-' || n, $1, case when n = 5 then null else $1 end,
          '/placeholders/nail-' || ((n - 1) % 6 + 1) || '.svg', 'Inspiração ' || n, n <> 6, n <= 6, n
       from generate_series(1, 8) n`,
      [id],
    )

    await page.goto("/entrar")
    await page.getByLabel("WhatsApp").fill(whatsapp)
    await page.getByLabel("Senha", { exact: true }).fill("responsive-test-123")
    await page.getByRole("button", { name: "Entrar", exact: true }).click()
    await expect(page).toHaveURL(/\/meus-horarios$/)
    const appointments = page.getByRole("region", { name: "Meus agendamentos", exact: true })
    const packages = page.getByRole("region", { name: "Pacotes da cliente", exact: true })
    const portfolio = page.getByRole("region", { name: "Você também vai amar", exact: true })
    await expect(appointments.locator("article")).toHaveCount(2)
    await expect(packages.getByRole("heading", { name: packageTitle })).toBeVisible()
    await expect(
      packages.getByRole("link", { name: "Agendar sessão 3 de 3", exact: true }),
    ).toHaveAttribute("href", `/agendar/${id}/horario?sessao=${id}-session-3`)
    await expect(portfolio.getByRole("link", { name: /^Ver trabalho:/ })).toHaveCount(1)
    await expect(portfolio.getByText("1 de 6", { exact: true })).toBeVisible()
    await expect(portfolio.getByRole("link", { name: "Quero esse", exact: true })).toHaveCount(1)
    await expect(
      portfolio.getByRole("link", { name: "Ver trabalho: Inspiração 1", exact: true }),
    ).toHaveAttribute("href", `/portfolio?foto=${id}-photo-1#foto`)

    for (const width of [320, 390, 768, 1062, 1440, 1920]) {
      await page.setViewportSize({ width, height: 1000 })
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true)
      const a = await appointments.boundingBox()
      const p = await packages.boundingBox()
      const f = await portfolio.boundingBox()
      expect(a && p && f).toBeTruthy()
      if (width >= 1024) {
        expect(p!.x).toBeGreaterThan(a!.x + a!.width)
        expect(f!.x).toBeGreaterThan(p!.x + p!.width)
        expect(Math.abs(f!.width - (width - 80) * 0.3)).toBeLessThan(2)
        const installCard = page.getByRole("region", { name: "Instalar aplicativo" })
        const install = await installCard.boundingBox()
        expect(install).not.toBeNull()
        expect(Math.abs(install!.width - (width - 80) * 0.65)).toBeLessThan(2)
        expect(Math.abs(install!.x - p!.x)).toBeLessThan(2)
        expect(install!.height).toBeLessThan(100)
        const installButton = await installCard
          .getByRole("button", { name: "Instalar", exact: true })
          .boundingBox()
        const appIcon = await installCard.locator("img").boundingBox()
        expect(installButton && appIcon).toBeTruthy()
        expect(
          Math.abs(installButton!.y + installButton!.height / 2 - appIcon!.y - appIcon!.height / 2),
        ).toBeLessThan(2)
      } else if (width < 768) {
        expect(p!.y).toBeGreaterThanOrEqual(a!.y + a!.height)
        expect(f!.y).toBeGreaterThanOrEqual(p!.y + p!.height)
      }
      await page.screenshot({
        path: testInfo.outputPath(`meus-horarios-${width}.png`),
        fullPage: true,
      })
    }

    await portfolio.getByRole("button", { name: "Próximo destaque", exact: true }).click()
    await expect(portfolio.getByRole("link", { name: /^Ver trabalho:/ })).toHaveAttribute(
      "href",
      `/portfolio?foto=${id}-photo-2#foto`,
    )
    await portfolio.getByRole("button", { name: "Destaque anterior", exact: true }).click()
    await portfolio.getByRole("button", { name: "Destaque anterior", exact: true }).click()
    await expect(portfolio.getByText("6 de 6", { exact: true })).toBeVisible()
    await expect(portfolio.getByRole("link", { name: "Quero esse", exact: true })).toHaveCount(0)
    await portfolio.getByRole("button", { name: "Destaque anterior", exact: true }).click()
    await expect(portfolio.getByText("5 de 6", { exact: true })).toBeVisible()
    await expect(portfolio.getByRole("link", { name: "Quero esse", exact: true })).toHaveCount(0)
    await portfolio.getByRole("button", { name: "Próximo destaque", exact: true }).click()
    await portfolio.getByRole("button", { name: "Próximo destaque", exact: true }).click()

    await page.clock.install()
    await page.clock.fastForward(12_000)
    await expect(portfolio.getByText("1 de 6", { exact: true })).toBeVisible()
    await page.emulateMedia({ reducedMotion: "no-preference" })
    await portfolio.getByRole("button", { name: "Ativar alternância automática" }).click()
    await page.getByRole("heading", { name: "Meus horários", exact: true }).click()
    await page.clock.fastForward(6_100)
    await expect(portfolio.getByText("2 de 6", { exact: true })).toBeVisible()
    await portfolio.hover()
    await page.clock.fastForward(12_000)
    await expect(portfolio.getByText("2 de 6", { exact: true })).toBeVisible()
    await portfolio.getByRole("button", { name: "Pausar destaques" }).click()
    await page.getByRole("heading", { name: "Meus horários", exact: true }).click()
    await page.clock.fastForward(12_000)
    await expect(portfolio.getByText("2 de 6", { exact: true })).toBeVisible()
    await page.emulateMedia({ reducedMotion: "reduce" })

    await appointments.getByRole("tab", { name: "Anteriores", exact: true }).click()
    await expect(appointments.locator("article")).toHaveCount(1)
    await expect(appointments.getByRole("button", { name: "Cancelar", exact: true })).toHaveCount(0)

    // O token continua limitado mesmo quando há sessão da mesma cliente no navegador.
    await page.goto(`/meus-horarios?t=${id}-token-2`)
    await expect(appointments.locator("article")).toHaveCount(1)
    await expect(packages).toHaveCount(0)
    await expect(appointments.getByText(packageTitle, { exact: false })).toHaveCount(0)
    await appointments.getByRole("button", { name: "Cancelar", exact: true }).click()
    await expect(
      page.getByRole("button", { name: "Confirmar cancelamento", exact: true }),
    ).toBeDisabled()
    await page.getByRole("button", { name: "Voltar", exact: true }).click()
    await expect(portfolio.getByRole("link", { name: /^Ver trabalho:/ })).toHaveCount(1)

    await db.one('delete from "Appointment" where "businessId" = $1', [id])
    await db.one('delete from "ClientPackage" where "businessId" = $1', [id])
    await page.goto("/meus-horarios")
    await expect(appointments.getByText("Nenhum horário agendado", { exact: true })).toBeVisible()
    await expect(packages).toHaveCount(0)
    await expect(appointments.getByText("Nenhum pacote contratado.", { exact: true })).toBeVisible()
    const withoutPackages = await portfolio.boundingBox()
    const expandedAppointments = await appointments.boundingBox()
    expect(expandedAppointments!.width).toBeGreaterThan(1200)
    expect(Math.abs(withoutPackages!.width - (1920 - 80) * 0.3)).toBeLessThan(2)
    await page.screenshot({
      path: testInfo.outputPath("meus-horarios-sem-pacotes.png"),
      fullPage: true,
    })

    await db.one('delete from "Photo" where "businessId" = $1 and id <> $2', [id, `${id}-photo-1`])
    await page.reload()
    await expect(portfolio.getByRole("button", { name: "Próximo destaque" })).toHaveCount(0)
    await expect(portfolio.getByRole("link", { name: /^Ver trabalho:/ })).toHaveCount(1)

    await db.one('delete from "Photo" where "businessId" = $1', [id])
    await page.reload()
    await expect(portfolio).toHaveCount(0)
    await expect(
      appointments.getByRole("link", { name: "Agendar horário", exact: true }),
    ).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath("meus-horarios-vazio.png"), fullPage: true })
  } finally {
    await db.one('delete from "Appointment" where "businessId" = $1', [id])
    await db.one('delete from "ClientPackage" where "businessId" = $1', [id])
    await db.one('delete from "Business" where id = $1', [id])
    await db.one('delete from "User" where id in ($1, $2)', [id, `${id}-owner`])
  }
})
