import { test, expect, type Page } from "@playwright/test"
import { expectPhotoShown, signedInAs } from "../helpers"

type Point = { x: number; y: number }

/** Move one or two fingers in straight lines. Playwright itself can only tap. */
async function gesture(page: Page, fingers: { from: Point; to: Point }[], holdMs = 0) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: Point[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints })
  const at = (progress: number) =>
    fingers.map(({ from, to }, id) => ({
      id,
      x: from.x + (to.x - from.x) * progress,
      y: from.y + (to.y - from.y) * progress,
    }))

  await send("touchStart", at(0))
  await page.waitForTimeout(holdMs)
  for (let step = 1; step <= 10; step++) {
    await send("touchMove", at(step / 10))
    await page.waitForTimeout(16)
  }
  await send("touchEnd", [])
  await cdp.detach()
}

const pinch = (page: Page, fromGap: number, toGap: number, centre: Point) =>
  gesture(page, [-1, 1].map((side) => ({
    from: { x: centre.x + (side * fromGap) / 2, y: centre.y },
    to: { x: centre.x + (side * toGap) / 2, y: centre.y },
  })))

test.use(signedInAs("admin"))

test("pages fit the screen, and the menu works", async ({ page }) => {
  for (const path of ["/events/viewing", "/events/viewing/edit", "/admin", "/admin/settings", "/admin/invite", "/account", "/help", "/events/new", "/events", "/"]) {
    await page.goto(path)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0)
  }
  await page.getByRole("button", { name: "Menu" }).tap()
  await page.getByRole("link", { name: "Archive" }).tap()
  await expect(page.getByRole("heading", { name: "All events" })).toBeVisible()
})

test("swiping changes photo", async ({ page }) => {
  await page.goto("/events/viewing")
  await page.getByRole("button", { name: "Beach day 2" }).tap()
  await expect(page.getByText("2 / 6")).toBeVisible()
  await gesture(page, [{ from: { x: 300, y: 400 }, to: { x: 80, y: 410 } }])
  await expect(page.getByText("3 / 6")).toBeVisible()
})

test("pinching zooms the photo, not the page", async ({ page }) => {
  await page.goto("/events/viewing")
  await page.getByRole("button", { name: "Beach day 2" }).tap()
  await expectPhotoShown(page, ".fixed img")
  const width = async () => (await page.locator(".fixed img").boundingBox())!.width
  const normal = await width()

  await pinch(page, 80, 200, { x: 200, y: 380 })
  expect(await width()).toBeGreaterThan(normal * 2)
  expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1)
  await expectPhotoShown(page, ".fixed img")

  // While zoomed, a swipe moves around the photo instead of changing it
  await gesture(page, [{ from: { x: 300, y: 400 }, to: { x: 80, y: 410 } }])
  await expect(page.getByText("2 / 6")).toBeVisible()

  await pinch(page, 300, 60, { x: 200, y: 380 })
  expect(await width()).toBe(normal)
})

for (const { how, holdMs, spot } of [
  { how: "holding a photo", holdMs: 500, spot: { x: 70, y: 90 } },
  { how: "dragging the handle", holdMs: 0, spot: { x: 24, y: 24 } },
]) {
  test(`${how} reorders photos`, async ({ page }) => {
    const tiles = page.locator("[data-reorder-index]")
    const captions = () =>
      tiles.locator("input").evaluateAll((inputs) => inputs.map((i) => (i as HTMLInputElement).value))

    await page.goto("/events/reordering/edit")
    await page.waitForLoadState("networkidle") // gestures do nothing until the page is ready
    await expect(tiles).toHaveCount(6)
    const before = await captions()
    // Leave the first four photos clear of the screen edges, where dragging scrolls the page
    await tiles.first().evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 150))
    const from = (await tiles.nth(0).boundingBox())!
    const to = (await tiles.nth(3).boundingBox())!
    const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.ok())
    await gesture(page, [{
      from: { x: from.x + spot.x, y: from.y + spot.y },
      to: { x: to.x + 80, y: to.y + 80 },
    }], holdMs)

    const after = [...before.slice(1, 4), before[0], ...before.slice(4)]
    await expect.poll(captions).toEqual(after)
    await saved
    await page.reload()
    await expect.poll(captions).toEqual(after)
  })
}

test("a quick swipe over the photos scrolls the page", async ({ page }) => {
  await page.goto("/events/reordering/edit")
  await page.waitForLoadState("networkidle")
  const tile = page.locator("[data-reorder-index]").nth(2)
  await tile.scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => window.scrollY)
  const { x, y } = (await tile.boundingBox())!
  await gesture(page, [{ from: { x: x + 70, y: y + 70 }, to: { x: x + 70, y: y - 130 } }])
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before)
})
