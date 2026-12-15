import { test, expect } from "@playwright/test"
import { emailTo, signedInAs, signedOut } from "../helpers"

test.describe("as a member", () => {
  test.use(signedInAs("member"))

  test("the admin page is off limits", async ({ page }) => {
    await page.goto("/admin")
    await expect(page).not.toHaveURL(/\/admin/)
    await expect(page.getByRole("link", { name: "Admin", exact: true })).toBeHidden()
  })
})

test.describe("as an admin", () => {
  test.use(signedInAs("admin"))

  test("revoking someone signs them out", async ({ page, browser }) => {
    const leaver = await browser.newPage(signedInAs("leaver"))
    await leaver.goto("/")
    await expect(leaver.getByRole("link", { name: "Beach day" })).toBeVisible()

    page.on("dialog", (dialog) => dialog.accept())
    await page.goto("/admin")
    const row = page.locator("div.grid", { hasText: "leaver@example.com" })
    await row.getByRole("button", { name: "Revoke" }).click()
    await expect(row.getByText("Pending")).toBeVisible()

    await leaver.goto("/")
    await expect(leaver).toHaveURL(/\/login/)
    await leaver.close()
  })

  test("invite people, who can then join in one tap", async ({ page, browser }) => {
    const email = `ivy-${Date.now()}@example.com`
    page.on("dialog", (dialog) => dialog.accept())
    await page.goto("/admin")
    await page.getByRole("link", { name: "Invite people" }).click()
    const people = page.getByLabel("People")
    const send = page.getByRole("button", { name: "Send invites" })

    await people.fill(`Ivy Invited, ${email}\nNo Address`)
    await send.click()
    await expect(page.getByText('"No Address" needs an email address.')).toBeVisible()

    await page.getByLabel("Message").fill("Come & see <our> photos")
    await people.fill(`Ivy Invited, ${email}\nMia Member, member@example.com`)
    await send.click()
    await expect(page.getByText("member@example.com has already joined.")).toBeVisible()
    await expect(page.getByRole("listitem").filter({ hasText: email })).toBeVisible()
    await expect(people).toHaveValue("")

    const invite = await emailTo(email, "Hi Ivy Invited")
    expect(invite).toContain("Come &amp; see &lt;our&gt; photos")
    const link = invite.match(/See the photos: (\S+)/)![1]
    const row = page.locator("div.grid", { hasText: email })
    await page.goto("/admin")
    await expect(row.getByText("Not joined")).toBeVisible()

    const ivy = await browser.newPage(signedOut)
    await ivy.goto(link)
    await expect(ivy.getByRole("link", { name: "Beach day" })).toBeVisible()
    await ivy.close()
    await page.reload()
    await expect(row.getByText("Approved")).toBeVisible()

    const someoneElse = await browser.newPage(signedOut)
    await someoneElse.goto(link)
    await someoneElse.goto("/")
    await expect(someoneElse).toHaveURL(/\/login/)
    await someoneElse.close()
  })

  test("a reported photo is hidden until an admin restores it", async ({ page, browser }) => {
    const member = await browser.newPage(signedInAs("member"))
    const photo = member.getByRole("button", { name: "School concert 2" })
    await member.goto("/events/reporting")
    await photo.click()
    await member.getByRole("button", { name: "Report photo" }).last().click()
    await member.getByPlaceholder("Reason (optional)").fill("Please take this down")
    await member.getByRole("button", { name: "Report", exact: true }).click()
    await expect(member.getByPlaceholder("Reason (optional)")).toBeHidden()
    await member.reload()
    await expect(member.getByRole("button", { name: "School concert 1" })).toBeVisible()
    await expect(photo).toBeHidden()

    await page.goto("/admin")
    await expect(page.getByText("Please take this down")).toBeVisible()
    await page.getByRole("button", { name: "Restore" }).click()
    await expect(page.getByText("Please take this down")).toBeHidden()

    await member.reload()
    await expect(photo).toBeVisible()
    await member.close()
  })
})
