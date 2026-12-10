import { expect, test, type Locator } from "@playwright/test"

async function expectColumns(cards: Locator, columns: number) {
  const boxes = await cards.evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect()
      return { x: box.x, y: box.y, width: box.width }
    }),
  )
  expect(boxes.length).toBeGreaterThanOrEqual(columns)
  const firstRow = boxes.filter((box) => Math.abs(box.y - boxes[0].y) < 2)
  expect(firstRow).toHaveLength(columns)
  for (let i = 1; i < firstRow.length; i++) {
    expect(firstRow[i].x).toBeGreaterThan(firstRow[i - 1].x + firstRow[i - 1].width)
  }
}

test("Início e catálogo ampliam a composição preservando busca e agendamento", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  const cards = page
    .locator("main article:visible")
    .filter({ has: page.locator('a[href$="/horario"]') })

  for (const width of [1062, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.goto("/")
    const mosaic = page.locator('[aria-label="Destaques do portfólio"]')
    await expect(mosaic).toBeVisible()
    await expect(mosaic.locator("img")).toHaveCount(6)
    await expectColumns(cards, width >= 1920 ? 5 : width >= 1440 ? 4 : 3)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await page.screenshot({ path: testInfo.outputPath(`inicio-${width}.png`), fullPage: true })
  }

  let expectedLinks: string[] = []
  for (const route of ["/servicos", "/agendar"]) {
    for (const [width, columns] of [
      [320, 1],
      [390, 1],
      [768, 2],
      [1062, 3],
      [1440, 4],
      [1920, 5],
    ]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.goto(route)
      await expect(cards.first()).toBeVisible()
      await expectColumns(cards, columns)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true)
      const links = await cards
        .locator('a[href$="/horario"]')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")!))
      if (!expectedLinks.length) expectedLinks = links
      expect(links).toEqual(expectedLinks)
      await page.screenshot({
        path: testInfo.outputPath(`${route.slice(1)}-${width}.png`),
        fullPage: true,
      })
    }

    const firstTitle = await cards.first().getByRole("heading", { level: 3 }).innerText()
    const search = page.getByLabel("Buscar", { exact: true })
    await search.fill("nenhum serviço com este nome 98765")
    await expect(page.getByText("Nenhum serviço encontrado", { exact: true })).toBeVisible()
    await expect(cards).toHaveCount(0)
    await search.fill(firstTitle)
    await expect(cards).toHaveCount(1)
    await expect(cards.first().getByRole("link", { name: "Agendar", exact: true })).toHaveAttribute(
      "href",
      expectedLinks[0],
    )
    await search.fill("")
    await page.getByRole("button", { name: "Todos", exact: true }).click()
    await expect(cards).toHaveCount(expectedLinks.length)
  }
})
