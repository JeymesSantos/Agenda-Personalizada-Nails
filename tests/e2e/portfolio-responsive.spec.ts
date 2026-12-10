import { expect, test } from "@playwright/test"

test("portfólio mantém ordem, filtros e agendamento nas diferentes larguras", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  const gallery = page.getByRole("list", { name: "Trabalhos do portfólio" })
  const works = gallery.getByRole("link")
  const detail = page.getByRole("region", { name: "Trabalho selecionado" })
  let expectedLinks: string[] = []

  for (const [width, columns] of [
    [320, 1],
    [390, 1],
    [768, 3],
    [1062, 3],
    [1440, 4],
    [1920, 4],
  ]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.goto("/portfolio")
    await expect(works.first()).toBeVisible()
    const links = await works.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("href")!),
    )
    if (!expectedLinks.length) expectedLinks = links
    expect(links).toEqual(expectedLinks)
    const firstRow = await works.evaluateAll((nodes) => {
      const boxes = nodes.map((node) => node.getBoundingClientRect())
      return boxes
        .filter((box) => Math.abs(box.y - boxes[0].y) < 2)
        .map((box) => ({ x: box.x, width: box.width }))
    })
    expect(firstRow).toHaveLength(columns)
    for (let i = 1; i < firstRow.length; i++) {
      expect(firstRow[i].x).toBeGreaterThan(firstRow[i - 1].x + firstRow[i - 1].width)
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await page.screenshot({ path: testInfo.outputPath(`portfolio-${width}.png`) })

    await works.first().click()
    await expect(detail).toBeVisible()
    await expect(page.getByRole("region", { name: "Inspiração em destaque" })).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Mais inspirações", exact: true })).toBeVisible()
    await expect(detail.getByRole("link", { name: /Quero esse|Agendar horário/ })).toHaveAttribute(
      "href",
      /^\/agendar/,
    )
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await page.screenshot({ path: testInfo.outputPath(`detalhe-${width}.png`) })
    await detail.getByRole("link", { name: "Fechar", exact: true }).click()
    await expect(detail).toHaveCount(0)
    expect(
      await works.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")!)),
    ).toEqual(expectedLinks)
  }

  const albums = page.getByRole("navigation", { name: "Álbuns do portfólio" })
  const album = albums.getByRole("link").nth(1)
  const albumHref = (await album.getAttribute("href"))!
  await album.click()
  await expect(page).toHaveURL(new RegExp(albumHref.replace("?", "\\?")))
  await works.first().click()
  await expect(detail).toBeVisible()
  await expect(detail.getByRole("link", { name: "Fechar", exact: true })).toHaveAttribute(
    "href",
    albumHref,
  )
  await detail.getByRole("link", { name: "Fechar", exact: true }).click()
  await expect(page).not.toHaveURL(/foto=/)
  await albums.getByRole("link", { name: "Todos", exact: true }).click()
  await expect(works).toHaveCount(expectedLinks.length)

  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto("/portfolio?album=album-sem-trabalhos")
  await expect(page.getByText("Nenhum trabalho por aqui ainda", { exact: true })).toBeVisible()
  await expect(gallery).toHaveCount(0)
  await page.getByRole("link", { name: "Ver serviços", exact: true }).click()
  await expect(page).toHaveURL(/\/servicos$/)
})
