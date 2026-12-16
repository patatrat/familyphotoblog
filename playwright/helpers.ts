import { expect, type Page } from "@playwright/test"
import sharp from "sharp"
import { APP_URL, SERVICES_URL } from "./ports.mjs"

/** Start already logged in. Use as `test.use(signedInAs("admin"))`. */
export function signedInAs(user: "admin" | "member" | "leaver" | "invited") {
  return {
    storageState: {
      cookies: [
        {
          name: "authjs.session-token",
          value: user,
          domain: new URL(APP_URL).hostname,
          path: "/",
          expires: -1,
          httpOnly: true,
          secure: false,
          sameSite: "Lax" as const,
        },
      ],
      origins: [],
    },
  }
}

/** For browser.newPage(), which otherwise starts with the same login as the test. */
export const signedOut = { storageState: { cookies: [], origins: [] } }

/** Emails sent to this address so far, oldest first. */
export async function emailsTo(address: string, containing: string): Promise<string[]> {
  const emails: { to: string; text: string }[] = await (await fetch(`${SERVICES_URL}/emails`)).json()
  return emails.filter((e) => e.to === address && e.text.includes(containing)).map((e) => e.text)
}

/** Wait for an email to arrive and return its contents. */
export async function emailTo(address: string, containing: string): Promise<string> {
  let found: string | undefined
  await expect
    .poll(async () => {
      found = (await emailsTo(address, containing)).at(-1)
      return !!found
    }, { message: `email to ${address} containing "${containing}"` })
    .toBe(true)
  return found!
}

/** The sign-in link from the latest login email sent to this address. */
export async function loginLink(address: string): Promise<string> {
  const email = await emailTo(address, "Sign in to Family Photos")
  return email.match(/http\S+\/api\/auth\/callback\S+/)![0]
}

/** A photo to upload. A different colour makes a different photo. */
export async function photoFile(name: string, background: string) {
  const buffer = await sharp({ create: { width: 1600, height: 1200, channels: 3, background } })
    .jpeg()
    .toBuffer()
  return { name, mimeType: "image/jpeg", buffer }
}

/** Check that the image has really downloaded and is visible, not just present on the page. */
export async function expectPhotoShown(page: Page, selector: string) {
  const image = page.locator(selector).first()
  await expect(image).toHaveJSProperty("complete", true)
  await expect(image).not.toHaveJSProperty("naturalWidth", 0)
  await expect(image).toHaveCSS("opacity", "1")
}
