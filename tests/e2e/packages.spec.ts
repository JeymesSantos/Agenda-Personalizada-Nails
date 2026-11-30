import { expect, test } from "@playwright/test"
import bcrypt from "bcryptjs"
import { loginAdmin, TestDb, workdayAhead } from "./helpers"

const db = new TestDb()
test.afterAll(() => db.close())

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
  await page.getByRole("link", { name: "Pacotes", exact: true }).click()
  await page.getByLabel("Nome do pacote").fill(title)
  await page.getByLabel("Valor total (R$)").fill("120,01")
  await page.getByLabel("Esmaltação em gel", { exact: true }).fill("4")
  await page.getByRole("button", { name: "Salvar pacote" }).click()
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible()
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
  await page.getByLabel("Adicionar pacote", { exact: true }).selectOption(template!.id)
  await page.getByRole("button", { name: "Adicionar à cliente" }).click()
  const packages = page.getByRole("region", { name: "Pacotes da cliente" })
  const card = packages
    .locator('[data-slot="card"]')
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) })
  await expect(card.getByText("0/4 concluídas", { exact: false })).toBeVisible()
  const dates = [workdayAhead(60), workdayAhead(64)]
  for (let i = 0; i < 2; i++) {
    await card.getByRole("button", { name: `Agendar sessão ${i + 1}/4`, exact: true }).click()
    await page.getByLabel("Data da sessão").fill(dates[i])
    await page.getByRole("button", { name: "Consultar horários" }).click()
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^\d{2}:\d{2}$/ })
      .first()
      .click()
    await page.getByRole("button", { name: "Confirmar sessão", exact: true }).click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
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
