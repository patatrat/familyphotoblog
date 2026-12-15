import { requireApproved } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { Nav } from "@/components/nav"

export const metadata = { title: "Help" }

export default async function HelpPage() {
  const session = await requireApproved()
  const { userEventsEnabled, userPhotosEnabled } = await getSettings()

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <Nav session={session} />

      <main className="max-w-lg mx-auto px-4 py-10 space-y-8">
        <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">Help</h1>

        <Section title="Looking at photos">
          <li>Tap an event, then tap a photo to open it. Swipe to see the next one.</li>
          <li>Pinch or double tap to zoom in.</li>
          <li>
            Tap the arrow at the top to save a photo. On an iPhone, choose <b>Save Image</b> to
            put it in Photos.
          </li>
        </Section>

        <Section title="Comments and reactions">
          <li>Tap an emoji under a photo to react, and tap it again to undo.</li>
          <li>
            Tap 💬 to read or add comments. Type <b>@</b> and choose a name to mention someone,
            and they&apos;ll get an email.
          </li>
        </Section>

        {(userPhotosEnabled || userEventsEnabled) && (
          <Section title="Adding your own photos">
            {userPhotosEnabled && (
              <li>Open an event and scroll to the bottom to add photos to it.</li>
            )}
            {userEventsEnabled && (
              <li>For something new, choose <b>New event</b> in the menu.</li>
            )}
            <li>Everyone can see them once they&apos;ve been approved. We&apos;ll email you either way.</li>
          </Section>
        )}

        <Section title="If you don't want a photo shown">
          <li>
            Open it and tap <b>Report</b>. It&apos;s hidden from everyone straight away, and then
            we&apos;ll either remove it or put it back.
          </li>
        </Section>

        <Section title="Put it on your phone or computer">
          <li>
            <b>iPhone or iPad:</b> open this site in Safari. Tap <b>Share</b> (it may be inside
            the <b>•••</b> button), then <b>Add to Home Screen</b>, then <b>Add</b>. You may need
            to tap <b>View More</b> to find it.
          </li>
          <li>
            <b>Android:</b> open this site in Chrome. Tap <b>⋮</b>, then <b>Add to Home screen</b>{" "}
            or <b>Install app</b>.
          </li>
          <li>
            <b>Computer:</b> in Chrome or Edge, click the install button at the right of the
            address bar. In Safari on a Mac, choose <b>File</b>, then <b>Add to Dock</b>.
          </li>
          <li>
            If the app asks you to log in, enter your email address, then type in the 6-digit code
            we send you. The link in that email opens your browser instead of the app.
          </li>
        </Section>

        <Section title="Logging in and emails">
          <li>There&apos;s no password. We email you a link and a code each time you log in.</li>
          <li>You stay logged in unless you sign out or don&apos;t visit for a year.</li>
          <li>
            To stop emails about new events or mentions, choose <b>Account</b> in the menu.
          </li>
        </Section>
      </main>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-semibold text-zinc-900 dark:text-zinc-50 mb-2">{title}</h2>
      <ul className="list-disc pl-5 space-y-2 text-zinc-600 dark:text-zinc-300 [&_b]:font-semibold [&_b]:text-zinc-900 dark:[&_b]:text-zinc-50">
        {children}
      </ul>
    </section>
  )
}
