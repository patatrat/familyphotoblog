import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { emailsTo, emailTo, expectPhotoShown, photoFile, signedInAs } from "../helpers"

test.describe("as an admin", () => {
  test.use(signedInAs("admin"))

  test("create an event, add photos, publish it, then delete it", async ({ page, browser }) => {
    const title = `Christmas ${Date.now()}`
    page.on("dialog", (dialog) => dialog.accept())

    await page.goto("/events/new")
    await page.getByLabel("Title").fill(title)
    await page.getByLabel("Date").fill("2026-12-25")
    await page.getByRole("button", { name: "Create event" }).click()
    await expect(page.getByRole("heading", { name: "Edit draft" })).toBeVisible()
    const eventPath = new URL(page.url()).pathname.replace("/edit", "")

    const red = await photoFile("red.jpg", "#c04040")
    const upload = page.locator('input[type="file"]')
    await upload.setInputFiles([red, await photoFile("blue.jpg", "#4040c0")])
    const tiles = page.locator("[data-reorder-index]")
    await expect(tiles).toHaveCount(2)
    await expectPhotoShown(page, "[data-reorder-index] img")
    await upload.setInputFiles([red])
    await expect(page.getByText("1 already uploaded, skipped.")).toBeVisible()
    await expect(tiles).toHaveCount(2)

    const member = await browser.newPage(signedInAs("member"))
    const notFound = member.getByText("This page could not be found.")
    await member.goto(eventPath)
    await expect(notFound).toBeVisible()

    await page.getByRole("button", { name: "Publish", exact: true }).click()
    await expect(page.getByText("Published")).toBeVisible()
    await emailTo("member@example.com", title)

    // Publishing again after a fix doesn't tell everyone twice
    await page.getByRole("button", { name: "Unpublish" }).click()
    await expect(page.getByRole("heading", { name: "Edit draft" })).toBeVisible()
    await page.getByRole("button", { name: "Publish", exact: true }).click()
    await expect(page.getByText("Published")).toBeVisible()
    await page.waitForTimeout(1000) // long enough for a second email to have arrived
    expect(await emailsTo("member@example.com", title)).toHaveLength(1)

    // Someone who was invited but hasn't joined isn't told at all
    expect(await emailsTo("invited@example.com", "")).toEqual([])
    const invited = await browser.newPage(signedInAs("invited"))
    await invited.goto("/")
    await invited.getByRole("button", { name: "Notifications" }).click()
    await expect(invited.getByText("No notifications yet")).toBeVisible()
    await invited.close()

    await member.goto("/")
    await member.getByRole("link", { name: title }).click()
    await expect(member.getByRole("heading", { name: title })).toBeVisible()
    await member.getByRole("button", { name: "Photo 1" }).click()
    await expect(member.getByText("Photo by Alex Admin")).toBeVisible()
    await expectPhotoShown(member, ".fixed img")

    await page.getByRole("button", { name: "Delete event" }).click()
    await expect(page).toHaveURL("/")
    await member.goto(eventPath)
    await expect(notFound).toBeVisible()
    await member.close()
  })
})

test.describe("as a member", () => {
  test.use(signedInAs("member"))

  test("browse photos with the keyboard", async ({ page }) => {
    await page.goto("/events")
    await page.getByRole("link", { name: "Beach day" }).click()
    await page.getByRole("button", { name: "Beach day 1" }).click()
    await expect(page.getByText("1 / 6")).toBeVisible()
    await expectPhotoShown(page, ".fixed img")
    await page.keyboard.press("ArrowRight")
    await expect(page.getByText("2 / 6")).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(page.getByText("2 / 6")).toBeHidden()
  })

  test("download a photo as a JPEG", async ({ page }) => {
    await page.goto("/events/viewing")
    await page.getByRole("button", { name: "Beach day 2" }).click()
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download photo" }).click(),
    ])
    expect(download.suggestedFilename()).toBe("Beach day 2025, photo 2.jpg")
    expect(await sharp(await download.path()).metadata()).toMatchObject({ format: "jpeg", width: 1200, height: 900 })
  })

  test("a comment and reaction are saved, and an admin can delete the comment", async ({ page, browser }) => {
    const comment = `Lovely photo ${Date.now()}`
    const heart = page.getByRole("button", { name: "❤️" })
    await page.goto("/events/viewing#photo-viewing-3")
    const box = page.getByPlaceholder("Add a comment…")
    await box.pressSequentially("@")
    await expect(page.getByRole("button", { name: "Alex Admin" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Una Unjoined" })).toBeHidden()
    await box.fill(comment)
    await page.getByRole("button", { name: "Post" }).click()
    const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.ok())
    await heart.click()
    await saved
    await page.reload()
    await expect(page.getByText(comment)).toBeVisible()
    await expect(heart).toHaveText("❤️1")
    await heart.click() // leave it as it was, in case of a retry

    const admin = await browser.newPage(signedInAs("admin"))
    admin.on("dialog", (dialog) => dialog.accept())
    await admin.goto("/events/viewing#photo-viewing-3")
    const row = admin.locator(".group", { hasText: comment })
    await row.getByRole("button", { name: "Delete comment" }).click()
    await expect(admin.getByText(comment)).toBeHidden()
    await admin.close()
    await expect(async () => {
      await page.reload()
      await expect(page.getByPlaceholder("Add a comment…")).toBeVisible()
      await expect(page.getByText(comment)).toBeHidden({ timeout: 500 })
    }).toPass()
  })

  test("a submitted event waits for approval", async ({ page, browser }) => {
    const title = `Picnic ${Date.now()}`
    await page.goto("/events/new")
    await page.getByLabel("Title").fill(title)
    await page.getByLabel("Date").fill("2026-11-01")
    await page.getByRole("button", { name: "Submit for review" }).click()
    await expect(page).toHaveURL("/?submitted=event")

    const admin = await browser.newPage(signedInAs("admin"))
    admin.on("dialog", (dialog) => dialog.accept())
    await admin.goto("/admin")
    const request = admin.getByRole("row", { name: title })
    await request.getByRole("button", { name: "Approve" }).click()
    await expect(request).toBeHidden()
    await emailTo("member@example.com", `Thanks for adding "${title}". It's been approved`)

    // Its creator can still find it while it waits to be published
    const card = page.getByRole("link", { name: title })
    await page.goto("/")
    await expect(card).toContainText("Approved, not published yet")
    await card.click()
    await expect(page.getByText("Your event has been approved.")).toBeVisible()

    await admin.goto("/")
    await admin.getByRole("link", { name: title }).click()
    await admin.getByRole("button", { name: "Publish", exact: true }).click()
    await expect(admin.getByText("Published")).toBeVisible()
    await page.goto("/")
    await expect(card).toBeVisible()
    await expect(card).not.toContainText("Approved")

    // Taking it down hides it from them too
    await admin.getByRole("button", { name: "Unpublish" }).click()
    await expect(admin.getByRole("heading", { name: "Edit draft" })).toBeVisible()
    await page.goto("/")
    await expect(page.getByRole("link", { name: "Beach day" })).toBeVisible()
    await expect(card).toBeHidden()
    await admin.close()
  })

  test("a rejected event is deleted, and its creator is told", async ({ page, browser }) => {
    const title = `Quiz night ${Date.now()}`
    await page.goto("/events/new")
    await page.getByLabel("Title").fill(title)
    await page.getByLabel("Date").fill("2026-11-02")
    await page.getByRole("button", { name: "Submit for review" }).click()
    await expect(page).toHaveURL("/?submitted=event")

    const admin = await browser.newPage(signedInAs("admin"))
    admin.on("dialog", (dialog) => dialog.accept())
    await admin.goto("/admin")
    await admin.getByRole("row", { name: title }).getByRole("button", { name: "Reject" }).click()
    await expect(admin.getByRole("row", { name: title })).toBeHidden()
    expect(await emailTo("member@example.com", `"${title}". It wasn't added`)).toContain("ask Alex Admin")
    await admin.close()
  })

  test("submitted photos are reviewed together, with one email per decision", async ({ page, browser }) => {
    const emailsBefore = (await emailsTo("member@example.com", "Garden party")).length
    const colours = ["#205080", "#805020", "#208050"].map((c) => c.slice(0, 5) + String(Date.now()).slice(-2))
    await page.goto("/events/reviewing")
    const files = await Promise.all(colours.map((colour, i) => photoFile(`${i}.jpg`, colour)))
    // Files chosen before the page is ready are ignored, so try until it takes them
    await expect(async () => {
      await page.locator('input[type="file"]').setInputFiles(files)
      await expect(page.getByText(/submitted/i)).toBeVisible({ timeout: 2000 })
    }).toPass()

    const admin = await browser.newPage(signedInAs("admin"))
    admin.on("dialog", (dialog) => dialog.accept())
    const batch = admin.getByRole("group", { name: "Mia Member, Garden party" })
    await expect(async () => {
      await admin.goto("/admin")
      await expect(batch.getByRole("checkbox")).toHaveCount(3, { timeout: 500 })
    }).toPass()
    await batch.getByRole("checkbox", { name: "Photo 2" }).uncheck()
    await batch.getByRole("button", { name: "Approve 2 photos" }).click()
    await expect(batch.getByRole("checkbox")).toHaveCount(1)
    await emailTo("member@example.com", 'Your 2 photos were added to "Garden party"')

    await batch.getByRole("checkbox").check()
    await batch.getByRole("button", { name: "Reject 1 photo" }).click()
    await expect(batch).toBeHidden()
    await emailTo("member@example.com", `Your photo for "Garden party" wasn't added`)
    expect(await emailsTo("member@example.com", "Garden party")).toHaveLength(emailsBefore + 2)

    await page.reload()
    await expect(page.getByRole("button", { name: /^Photo \d+$/ })).toHaveCount(2)
    await admin.close()
  })
})
