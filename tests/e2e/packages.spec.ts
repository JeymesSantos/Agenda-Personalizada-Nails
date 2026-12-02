import { expect, test } from "@playwright/test"
import bcrypt from "bcryptjs"
import { loginAdmin, TestDb, workdayAhead } from "./helpers"

const db = new TestDb()
test.afterAll(() => db.close())

test("cliente encontra o pacote no início, contrata pelo catálogo e agenda suas sessões", async ({
  page,
}, testInfo) => {
  const id = `public-package-${Date.now()}`
  const title = `Pacote para contratar ${Date.now()}`
  const service = await db.serviceByTitle("Esmaltação em gel")
  expect(service).not.toBeNull()
  await db.one(
    `WITH template AS (
       INSERT INTO "PackageTemplate" (id, "businessId", title, "priceCents", active, "createdAt")
       SELECT $1, "businessId", $2, 12001, true, now() FROM "Service" WHERE id = $3 RETURNING id
     ), item AS (
       INSERT INTO "PackageTemplateItem" (id, "templateId", "serviceId", quantity, "order")
       SELECT $1 || '-item', id, $3, 2, 0 FROM template RETURNING id
     ) SELECT id FROM template`,
    [id, title, service!.id],
  )
  await page.goto("/")
  const homePackages = page.getByRole("region", { name: "Pacotes de serviços", exact: true })
  await expect(homePackages.getByRole("heading", { name: title, exact: true })).toBeVisible()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await homePackages.screenshot({ path: testInfo.outputPath(`home-packages-${width}.png`) })
  }
  await page.goto("/servicos")
  await page.getByRole("button", { name: "Pacotes", exact: true }).click()
  await page.getByLabel("Buscar", { exact: true }).fill(title)
  const card = page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) })
  await expect(card).toBeVisible()
  await expect(card.getByText("R$ 120,01", { exact: true })).toBeVisible()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await page.screenshot({
      path: testInfo.outputPath(`public-catalog-${width}.png`),
      fullPage: true,
    })
  }
  await page.goto("/agendar")
  await page.getByLabel("Buscar", { exact: true }).fill(title)
  await page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) })
    .getByRole("link", { name: "Agendar", exact: true })
    .click()
  await expect(page).toHaveURL(new RegExp("/agendar/" + service!.id + "/horario.*pacote=" + id))
  await page.goto("/agendar/" + service!.id + "/horario?pacote=" + id + "&data=" + workdayAhead(90))
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await page.screenshot({
      path: testInfo.outputPath(`package-calendar-${width}.png`),
      fullPage: true,
    })
  }
  await page
    .getByRole("button", { name: /^\d{2}:\d{2}$/ })
    .first()
    .click()
  await page.getByRole("link", { name: "Continuar", exact: true }).filter({ visible: true }).click()
  await page.getByRole("tab", { name: "Entrar / criar conta" }).click()
  await page.getByRole("link", { name: "Criar conta", exact: true }).click()
  const whatsapp = "119" + String(Date.now()).slice(-8)
  await page.getByLabel("Nome", { exact: true }).fill("Cliente do catálogo")
  await page.getByLabel("WhatsApp", { exact: true }).fill(whatsapp)
  await page.getByLabel("Senha", { exact: true }).fill("catalog-package-test")
  await page.getByLabel("Confirmar senha", { exact: true }).fill("catalog-package-test")
  await page.getByRole("button", { name: "Criar conta", exact: true }).click()
  await expect(page).toHaveURL(/\/dados.*pacote=/)
  await page.getByRole("button", { name: "Confirmar agendamento", exact: true }).click()
  await expect(page).toHaveURL(/\/agendamento\//)
  await page.goto("/meus-horarios")
  const contracted = page
    .getByRole("region", { name: "Pacotes da cliente" })
    .locator('[data-slot="card"]')
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) })
  await expect(contracted.getByText("0/2 concluídas", { exact: false })).toBeVisible()
  await contracted.getByRole("link", { name: "Agendar sessão 2 de 2", exact: true }).click()
  await expect(page).toHaveURL(/\/horario\?sessao=/)
  const sessionUrl = new URL(page.url())
  sessionUrl.searchParams.set("data", workdayAhead(93))
  await page.goto(sessionUrl.toString())
  await page
    .getByRole("button", { name: /^\d{2}:\d{2}$/ })
    .first()
    .click()
  await page.getByRole("link", { name: "Continuar", exact: true }).filter({ visible: true }).click()
  await page.getByRole("button", { name: "Confirmar agendamento", exact: true }).click()
  await expect(page).toHaveURL(/\/agendamento\//)
  const result = await db.one<{
    clientId: string
    count: number
    dates: number
    priceCents: number
  }>(
    `SELECT p."clientId", p."priceCents", count(a.id)::int AS count, count(DISTINCT a."startsAt"::date)::int AS dates
     FROM "ClientPackage" p JOIN "User" u ON u.id = p."clientId"
     JOIN "PackageSession" s ON s."packageId" = p.id JOIN "Appointment" a ON a."packageSessionId" = s.id
     WHERE p.title = $1 AND u.whatsapp = $2 GROUP BY p.id`,
    [title, whatsapp],
  )
  expect(result).toMatchObject({ count: 2, dates: 2, priceCents: 12001 })
})

test("pacote com datas independentes, progresso compartilhado e acesso restrito", async ({
  page,
  browser,
}, testInfo) => {
  const title = `Pacote esmaltações ${Date.now()}`
  const service = await db.serviceByTitle("Esmaltação em gel")
  const client = await db.one<{ id: string; whatsapp: string }>(
    `insert into "User" (id, name, whatsapp, "passwordHash", role, "createdAt", "updatedAt") values ($1, $2, $3, $4, 'CLIENT', now(), now()) returning id, whatsapp`,
    [
      `packages-${Date.now()}`,
      "Cliente de pacotes",
      `119${String(Date.now()).slice(-8)}`,
      await bcrypt.hash("packages-test-123", 10),
    ],
  )
  expect(service).not.toBeNull()
  expect(client).not.toBeNull()
  await loginAdmin(page)
  await page.goto("/admin/servicos")
  await page.getByRole("link", { name: "Novo serviço", exact: true }).click()
  await page.getByRole("button", { name: "Pacote", exact: true }).click()
  await page.getByLabel("Nome do pacote").fill(title)
  await page.getByLabel("Valor", { exact: true }).fill("120,01")
  await page.getByLabel("Esmaltação em gel", { exact: true }).fill("4")
  await page.locator('input[type="file"]').setInputFiles("public/hero/hero-1.jpg")
  await expect(page.getByRole("button", { name: "Remover foto" })).toBeVisible()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await page.screenshot({
      path: testInfo.outputPath(`package-form-${width}.png`),
      fullPage: true,
    })
  }
  await page.getByRole("button", { name: "Salvar pacote" }).filter({ visible: true }).click()
  await expect(page.getByRole("heading", { name: `Pacote: ${title}`, exact: true })).toBeVisible()
  const packageRows = page.getByRole("region", { name: "Pacotes cadastrados" })
  const packageRow = packageRows
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: `Pacote: ${title}`, exact: true }) })
  await expect(packageRow.getByText("4 × Esmaltação em gel", { exact: true })).toBeVisible()
  await expect(packageRow.getByText("R$ 120,01", { exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "Novo serviço ou pacote", exact: true })).toHaveCount(
    0,
  )
  await packageRow.getByRole("switch").click()
  await expect(packageRow.getByRole("switch")).not.toBeChecked()
  await packageRow.getByRole("switch").click()
  await expect(packageRow.getByRole("switch")).toBeChecked()
  await packageRow
    .getByRole("button", { name: `Mover pacote ${title} para baixo`, exact: true })
    .click()
  await expect(
    packageRow.getByRole("button", { name: `Mover pacote ${title} para cima`, exact: true }),
  ).toBeEnabled()
  await page.reload()
  await expect(
    packageRow.getByRole("button", { name: `Mover pacote ${title} para cima`, exact: true }),
  ).toBeEnabled()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await page.screenshot({
      path: testInfo.outputPath(`package-templates-${width}.png`),
      fullPage: true,
    })
  }
  await page.goto(`/admin/clientes/${client!.id}`)
  const template = await db.one<{ id: string }>(
    'select id from "PackageTemplate" where title = $1',
    [title],
  )
  const photos = await db.one<{ photoUrls: string[] }>(
    'select "photoUrls" from "PackageTemplate" where id = $1',
    [template!.id],
  )
  expect(photos!.photoUrls).toHaveLength(1)
  await page.goto(`/admin/servicos/pacotes/${template!.id}`)
  await expect(page.getByRole("button", { name: "Remover foto" })).toBeVisible()
  await expect(page.getByLabel("Nome do pacote")).toHaveValue(title)
  await page.getByRole("button", { name: "Salvar pacote" }).filter({ visible: true }).click()
  await expect(page).toHaveURL("/admin/servicos")
  await page.goto(`/admin/clientes/${client!.id}`)
  await expect(page.getByLabel("Adicionar pacote", { exact: true })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Adicionar à cliente" })).toHaveCount(0)
  const dates = [workdayAhead(60), workdayAhead(64)]
  const checkoutContext = await browser.newContext()
  try {
    const checkout = await checkoutContext.newPage()
    await checkout.goto("/entrar")
    await checkout.getByLabel("WhatsApp").fill(client!.whatsapp)
    await checkout.getByLabel("Senha", { exact: true }).fill("packages-test-123")
    await checkout.getByRole("button", { name: "Entrar", exact: true }).click()
    await expect(checkout).toHaveURL(/\/meus-horarios$/)
    await checkout.goto(`/agendar/${service!.id}/horario?pacote=${template!.id}&data=${dates[0]}`)
    await checkout
      .getByRole("button", { name: /^\d{2}:\d{2}$/ })
      .first()
      .click()
    await checkout
      .getByRole("link", { name: "Continuar", exact: true })
      .filter({ visible: true })
      .click()
    await checkout.getByRole("button", { name: "Confirmar agendamento", exact: true }).click()
    await expect(checkout).toHaveURL(/\/agendamento\//)
  } finally {
    await checkoutContext.close()
  }
  await page.reload()
  const packages = page.getByRole("region", { name: "Pacotes da cliente" })
  const card = packages
    .locator('[data-slot="card"]')
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) })
  await expect(card.getByText("0/4 concluídas", { exact: false })).toBeVisible()
  await card.getByRole("link", { name: "Agendar sessão 2 de 4", exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/agenda\/novo\?sessao=/)
  const sessionUrl = new URL(page.url())
  sessionUrl.searchParams.set("data", dates[1])
  await page.goto(sessionUrl.toString())
  await expect(page.getByRole("region", { name: "Cliente do agendamento" })).toContainText(
    "Cliente de pacotes",
  )
  await expect(page.getByRole("tab", { name: "Nova cliente" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Trocar", exact: true })).toHaveCount(0)
  await page
    .getByRole("region", { name: "Horários disponíveis" })
    .getByRole("button", { name: /^\d{2}:\d{2}$/ })
    .first()
    .click()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await page.screenshot({
      path: testInfo.outputPath(`admin-session-booking-${width}.png`),
      fullPage: true,
    })
  }
  await page.getByRole("button", { name: "Confirmar sessão", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/clientes/${client!.id}#pacote-`))
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await packages.screenshot({ path: testInfo.outputPath(`admin-client-packages-${width}.png`) })
  }
  const rows = await db.one<{ id: string; secondId: string; secondStart: Date }>(
    `select a.id, b.id as "secondId", b."startsAt" as "secondStart" from "ClientPackage" p
     join "PackageSession" s on s."packageId" = p.id and s.position = 1 join "Appointment" a on a."packageSessionId" = s.id
     join "PackageSession" t on t."packageId" = p.id and t.position = 2 join "Appointment" b on b."packageSessionId" = t.id where p.title = $1`,
    [title],
  )
  expect(rows).not.toBeNull()
  const clientContext = await browser.newContext()
  try {
    const cp = await clientContext.newPage()
    await cp.goto("/entrar")
    await cp.getByLabel("WhatsApp").fill(client!.whatsapp)
    await cp.getByLabel("Senha", { exact: true }).fill("packages-test-123")
    await cp.getByRole("button", { name: "Entrar", exact: true }).click()
    await expect(cp).toHaveURL(/\/meus-horarios$/)
    const clientPackages = cp.getByRole("region", { name: "Pacotes da cliente" })
    const clientCard = clientPackages
      .locator('[data-slot="card"]')
      .filter({ has: cp.getByRole("heading", { name: title, exact: true }) })
    await expect(clientCard.getByText("0/4 concluídas", { exact: false })).toBeVisible()
    for (const width of [320, 390, 768, 1440]) {
      await cp.setViewportSize({ width, height: 900 })
      expect(
        await cp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true)
      await cp.screenshot({
        path: testInfo.outputPath(`client-packages-${width}.png`),
        fullPage: true,
      })
    }
    await clientCard.getByRole("link", { name: "Remarcar sessão" }).first().click()
    const ymd = workdayAhead(68)
    await cp.goto(`/meus-horarios/${rows!.id}/remarcar?data=${ymd}`)
    await cp
      .getByRole("button", { name: /^\d{2}:\d{2}$/ })
      .first()
      .click()
    await cp.getByRole("button", { name: "Confirmar remarcação" }).click()
    await expect(cp).toHaveURL(/\/meus-horarios$/)
    expect(
      (await db.one<{ startsAt: Date }>('select "startsAt" from "Appointment" where id = $1', [
        rows!.secondId,
      ]))!.startsAt,
    ).toEqual(rows!.secondStart)
    const singleLink = await db.one<{ manageToken: string }>(
      'select "manageToken" from "Appointment" where id = $1',
      [rows!.id],
    )
    const tokenPage = await browser.newPage()
    try {
      await tokenPage.goto(`/meus-horarios?t=${singleLink!.manageToken}`)
      await expect(
        tokenPage.getByRole("heading", { name: "Meus pacotes", exact: true }),
      ).toHaveCount(0)
      await expect(tokenPage.locator("article")).toHaveCount(1)
    } finally {
      await tokenPage.close()
    }
    await page.goto(`/admin/agenda?visao=dia&data=${ymd}&agendamento=${rows!.id}`)
    await page.getByRole("button", { name: "Marcar como concluído" }).click()
    await expect(page.getByText("Atendimento concluído.", { exact: true })).toBeVisible()
    await cp.reload()
    await expect(clientCard.getByText("1/4 concluídas", { exact: false })).toBeVisible()
    await page.goto(`/admin/clientes/${client!.id}`)
    await expect(card.getByText("1/4 concluídas", { exact: false })).toBeVisible()
  } finally {
    await clientContext.close()
  }
})
