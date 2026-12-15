import { test, expect, type Page } from "@playwright/test"
import { emailTo, loginLink, signedInAs } from "../helpers"
import { PASSPHRASE } from "../ports.mjs"

async function daysLoggedIn(page: Page) {
  const cookie = (await page.context().cookies()).find((c) => c.name === "authjs.session-token")
  return ((cookie?.expires ?? 0) - Date.now() / 1000) / (24 * 60 * 60)
}

for (const path of ["/", "/events", "/events/viewing", "/admin"]) {
  test(`${path} needs a login`, async ({ page }) => {
    await page.goto(path)
    await expect(page).toHaveURL(/\/login/)
  })
}

test("joining: passphrase, email link, admin approval, then access", async ({ page, browser }) => {
  const id = Date.now()
  const name = `Nova Newcomer ${id}`
  const email = `nova-${id}@example.com`

  await page.goto("/signup")
  const signUp = async (passphrase: string) => {
    await page.getByLabel("Your name").fill(name)
    await page.getByLabel("Email address").fill(email)
    await page.getByLabel("Family passphrase").fill(passphrase)
    await page.getByRole("button", { name: "Create account" }).click()
  }
  await signUp("wrong")
  await expect(page.getByText("Incorrect family passphrase.")).toBeVisible()
  await signUp(PASSPHRASE)
  await expect(page).toHaveURL("/verify")

  await page.goto(await loginLink(email))
  await expect(page.getByRole("heading", { name: "Account pending approval" })).toBeVisible()
  await page.goto("/events/viewing")
  await expect(page).toHaveURL(/\/pending/)

  const admin = await browser.newPage(signedInAs("admin"))
  await admin.goto("/admin")
  const request = admin.getByRole("row", { name })
  await request.getByRole("button", { name: "Approve" }).click()
  await expect(request).toBeHidden()
  await admin.close()
  await emailTo(email, "Your account has been approved")

  await page.goto("/events/viewing")
  await expect(page.getByRole("heading", { name: "Beach day" })).toBeVisible()
})

test("logging in by email link, then signing out", async ({ page }) => {
  await page.goto("/login")
  await page.getByLabel("Email address").fill("member@example.com")
  await page.getByRole("button", { name: "Send magic link" }).click()
  await expect(page).toHaveURL("/verify")

  const link = await loginLink("member@example.com")
  await page.goto(link)
  await expect(page.getByRole("link", { name: "Beach day" })).toBeVisible()
  expect(await daysLoggedIn(page)).toBeGreaterThan(360)

  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.goto("/")
  await expect(page).toHaveURL(/\/login/)

  // Each link works once
  await page.goto(link)
  await page.goto("/")
  await expect(page).toHaveURL(/\/login/)
})

test("logging in with the code from the email", async ({ page }) => {
  await page.goto("/login")
  await page.getByLabel("Email address").fill("member@example.com")
  await page.getByRole("button", { name: "Send magic link" }).click()
  await expect(page).toHaveURL("/verify")
  const code = (await emailTo("member@example.com", "enter this code")).match(/enter this code: (\d{6})/)![1]

  const enter = async (value: string) => {
    await expect(page.getByLabel("6-digit code")).toHaveValue("") // clears after each try
    await page.getByLabel("6-digit code").fill(value) // submits itself
  }
  await enter(code === "111111" ? "222222" : "111111")
  await expect(page.getByText("That code is wrong or has expired.")).toBeVisible()
  await enter(code)
  await expect(page.getByRole("link", { name: "Beach day" })).toBeVisible()
  expect(await daysLoggedIn(page)).toBeGreaterThan(360)
})

test("guessing the code is cut off after five tries", async ({ page }) => {
  await page.goto("/login")
  await page.getByLabel("Email address").fill("admin@example.com")
  await page.getByRole("button", { name: "Send magic link" }).click()
  await expect(page).toHaveURL("/verify")
  const code = (await emailTo("admin@example.com", "enter this code")).match(/enter this code: (\d{6})/)![1]

  const error = page.locator("form p")
  const enter = async (value: string) => {
    const answered = page.waitForResponse((r) => r.request().method() === "POST")
    await expect(page.getByLabel("6-digit code")).toHaveValue("") // clears after each try
    await page.getByLabel("6-digit code").fill(value)
    await answered
  }
  for (let i = 0; i < 5; i++) {
    await enter(String((Number(code) + i + 1) % 1_000_000).padStart(6, "0"))
    await expect(error).toContainText("wrong or has expired")
  }
  // Even the right code is refused now
  await enter(code)
  await expect(error).toContainText("Too many tries")
})

test("a visit renews the login for another year", async ({ browser }) => {
  // Starts with a session that has a day left
  const page = await browser.newPage(signedInAs("member"))
  await page.goto("/")
  await expect(page.getByRole("link", { name: "Beach day" })).toBeVisible()
  expect(await daysLoggedIn(page)).toBeGreaterThan(360)
  await page.close()
})

test("an unknown email address can't log in", async ({ page }) => {
  await page.goto("/login")
  await page.getByLabel("Email address").fill("stranger@example.com")
  await page.getByRole("button", { name: "Send magic link" }).click()
  await expect(page.getByText(/No account found/)).toBeVisible()
})
