import { expect, test } from "@playwright/test"
import { loginAdmin, TestDb, workdayAhead } from "./helpers"

const db = new TestDb()
test.afterAll(() => db.close())

test("admin agenda pacote para nova cliente sem conta e depois encontra a cliente na busca", async ({
  page,
}, testInfo) => {
  const stamp = Date.now()
  const title = `Pacote admin ${stamp}`
  const name = `Nova cliente admin ${stamp}`
  const whatsapp = `119${String(stamp).slice(-8)}`
  const service = await db.serviceByTitle("Esmaltação em gel")
  expect(service).not.toBeNull()
  await db.one(
    `WITH template AS (
    INSERT INTO "PackageTemplate" (id,"businessId",title,"priceCents",active,"createdAt")
    SELECT $1,"businessId",$2,12001,true,now() FROM "Service" WHERE id=$3 RETURNING id
  ) INSERT INTO "PackageTemplateItem" (id,"templateId","serviceId",quantity,"order")
    SELECT $1 || '-item',id,$3,2,0 FROM template RETURNING id`,
    [`admin-template-${stamp}`, title, service!.id],
  )
  await loginAdmin(page)
  await page.goto(`/admin/agenda/novo?servico=${service!.id}&data=${workdayAhead(60)}`)
  await page.getByRole("tab", { name: "Nova cliente", exact: true }).click()
  await page.getByLabel("Nome", { exact: true }).fill(name)
  await page.getByLabel("WhatsApp", { exact: true }).fill(whatsapp)
  for (const width of [320, 390, 768, 1062, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole("button", { name: "Trocar", exact: true }).click()
    await expect(page.getByRole("list", { name: "Atendimentos disponíveis" })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: testInfo.outputPath(`admin-new-booking-${width}.png`),
      fullPage: true,
    })
    if (width < 1024) await page.getByRole("button", { name: "Fechar", exact: true }).click()
    else await page.getByRole("button", { name: "Trocar", exact: true }).click()
  }
  await page.getByRole("button", { name: "Trocar", exact: true }).click()
  await page.getByRole("tab", { name: "Pacotes", exact: true }).click()
  await page.getByLabel("Buscar serviço ou pacote").fill(title)
  await page
    .getByRole("list", { name: "Atendimentos disponíveis" })
    .getByRole("button")
    .filter({ hasText: title })
    .click()
  await expect(page).toHaveURL(/pacote=admin-template-/)
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue(name)
  await expect(page.getByLabel("WhatsApp", { exact: true })).toHaveValue(/\(11\)/)
  await page
    .getByRole("region", { name: "Horários disponíveis" })
    .getByRole("button", { name: /^\d{2}:\d{2}$/ })
    .first()
    .click()
  await page.getByRole("button", { name: "Confirmar agendamento", exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/agenda\?visao=dia.*agendamento=/)
  const result = await db.one<{
    id: string
    name: string
    passwordHash: string | null
    count: number
    price: number
  }>(
    `SELECT u.id,u.name,u."passwordHash",count(s.id)::int AS count,p."priceCents" AS price
    FROM "User" u JOIN "ClientPackage" p ON p."clientId"=u.id JOIN "PackageSession" s ON s."packageId"=p.id
    WHERE u.whatsapp=$1 AND p.title=$2 GROUP BY u.id,p.id`,
    [whatsapp, title],
  )
  expect(result).toMatchObject({ name, passwordHash: null, count: 2, price: 12001 })
  await page.goto(`/admin/agenda/novo?servico=${service!.id}&data=${workdayAhead(64)}`)
  await page.getByLabel("Buscar cliente", { exact: true }).fill(name)
  await page
    .getByRole("region", { name: "Cliente do agendamento" })
    .getByRole("button")
    .filter({ hasText: name })
    .click()
  const times = page
    .getByRole("region", { name: "Horários disponíveis" })
    .getByRole("button", { name: /^\d{2}:\d{2}$/ })
  await times.first().click()
  const day = Number(workdayAhead(64).slice(-2))
  await page.getByRole("link", { name: `Dia ${day}`, exact: true }).click()
  await expect(
    page.getByRole("button", { name: "Confirmar agendamento", exact: true }),
  ).toBeDisabled()
  await times.first().click()
  await page.getByRole("button", { name: "Confirmar agendamento", exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/agenda\?visao=dia.*agendamento=/)
  expect(
    await db.count('SELECT count(*) FROM "Appointment" WHERE "clientId"=$1 AND origin=$2', [
      result!.id,
      "ADMIN",
    ]),
  ).toBe(2)
})
