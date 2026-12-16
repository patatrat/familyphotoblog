import nodemailer from "nodemailer"

const smtpOptions = {
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT),
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
}

const transport = nodemailer.createTransport(smtpOptions)

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://photos.radomski.co.nz"

export async function sendNewEventEmails(
  event: { id: string; title: string; description: string | null; date: Date },
  recipients: { email: string; name: string }[]
): Promise<void> {
  if (recipients.length === 0) return

  const eventUrl = `${APP_URL}/events/${event.id}`
  const dateStr = event.date.toLocaleDateString("en-NZ", {
    year: "numeric",
    month: "long",
    day: "numeric",
  })

  // Reuse a few connections rather than opening one per recipient. Pooled per call,
  // since idle pooled sockets go stale when a serverless function is frozen.
  const pool = nodemailer.createTransport({ ...smtpOptions, pool: true, maxConnections: 3 })

  const results = await Promise.allSettled(
    recipients.map((r) =>
      pool.sendMail({
        from: process.env.EMAIL_FROM,
        to: r.email,
        subject: `New family photos: ${event.title}`,
        text: [
          `Hi ${r.name},`,
          ``,
          `New photos have been added to the family album: ${event.title} (${dateStr}).`,
          event.description ? event.description : null,
          ``,
          `View them here: ${eventUrl}`,
          ``,
          `You're receiving this because you have new event notifications turned on.`,
          `To unsubscribe, visit your account settings: ${APP_URL}/account`,
        ]
          .filter((line) => line !== null)
          .join("\n"),
        html: `
<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; color: #18181b; max-width: 480px; margin: 0 auto; padding: 24px;">
  <h2 style="font-size: 18px; margin-bottom: 4px;">${escHtml(event.title)}</h2>
  <p style="color: #71717a; font-size: 14px; margin-top: 0;">${escHtml(dateStr)}</p>
  ${event.description ? `<p style="font-size: 15px;">${escHtml(event.description)}</p>` : ""}
  <p style="margin-top: 24px;">
    <a href="${eventUrl}" style="background: #18181b; color: #fff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 600;">
      View photos →
    </a>
  </p>
  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 32px 0;" />
  <p style="font-size: 12px; color: #a1a1aa;">
    You're receiving this because you have new event notifications turned on.<br>
    <a href="${APP_URL}/account" style="color: #71717a;">Manage notification settings</a>
  </p>
</body>
</html>`,
      })
    )
  )
  pool.close()

  for (const result of results) {
    if (result.status === "rejected") {
      console.error("[email] Failed to send new event notification:", result.reason)
    }
  }
}

/** Returns the addresses that couldn't be sent to. */
export async function sendInviteEmails(
  recipients: { email: string; name: string; link: string }[],
  message: string,
  daysValid: number
): Promise<string[]> {
  const pool = nodemailer.createTransport({ ...smtpOptions, pool: true, maxConnections: 3 })
  const paragraphs = message.split(/\n\s*\n/).map((p) => escHtml(p.trim()).replace(/\n/g, "<br>"))

  const results = await Promise.allSettled(
    recipients.map((r) =>
      pool.sendMail({
        from: process.env.EMAIL_FROM,
        to: r.email,
        subject: "You're invited to Radomski Photos",
        text: [
          `Hi ${r.name},`,
          message,
          `See the photos: ${r.link}`,
          `This link is just for you, and works once within ${daysValid} days. After that, go to ${APP_URL} and enter this email address to log in.`,
          `How it all works, including putting it on your phone: ${APP_URL}/help`,
        ].join("\n\n"),
        html: `
<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; color: #18181b; max-width: 480px; margin: 0 auto; padding: 24px;">
  <p style="font-size: 15px;">Hi ${escHtml(r.name)},</p>
  ${paragraphs.map((p) => `<p style="font-size: 15px;">${p}</p>`).join("\n  ")}
  <p style="margin: 28px 0;">
    <a href="${escHtml(r.link)}" style="background: #18181b; color: #fff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 600;">
      See the photos →
    </a>
  </p>
  <p style="font-size: 14px; color: #52525b;">
    This button is just for you, and works once within ${daysValid} days. After that, go to
    <a href="${APP_URL}" style="color: #52525b;">${APP_URL.replace(/^https?:\/\//, "")}</a>
    and enter this email address to log in.
  </p>
  <p style="font-size: 14px;">
    <a href="${APP_URL}/help" style="color: #52525b;">How it all works, including putting it on your phone</a>
  </p>
</body>
</html>`,
      })
    )
  )
  pool.close()

  return results.flatMap((result, i) => {
    if (result.status === "fulfilled") return []
    console.error("[email] Failed to send invite:", result.reason)
    return [recipients[i].email]
  })
}

export async function sendApprovedEmail(recipient: { email: string; name: string }): Promise<void> {
  try {
    await transport.sendMail({
      from: process.env.EMAIL_FROM,
      to: recipient.email,
      subject: "You can now see the family photos",
      text: [
        `Hi ${recipient.name},`,
        ``,
        `Your account has been approved, so you can now see the family photos:`,
        ``,
        APP_URL,
        ``,
        `If you're asked to log in, enter this email address and we'll send you a link. There's no password.`,
        ``,
        `How it all works, including putting it on your phone: ${APP_URL}/help`,
      ].join("\n"),
      html: `
<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; color: #18181b; max-width: 480px; margin: 0 auto; padding: 24px;">
  <p style="font-size: 15px;">Hi ${escHtml(recipient.name)},</p>
  <p style="font-size: 15px;">Your account has been approved, so you can now see the family photos.</p>
  <p style="margin-top: 24px;">
    <a href="${APP_URL}" style="background: #18181b; color: #fff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 600;">
      See the photos →
    </a>
  </p>
  <p style="font-size: 14px; color: #52525b; margin-top: 24px;">
    If you're asked to log in, enter this email address and we'll send you a link. There's no password.
  </p>
  <p style="font-size: 14px;">
    <a href="${APP_URL}/help" style="color: #52525b;">How it all works, including putting it on your phone</a>
  </p>
</body>
</html>`,
    })
  } catch (err) {
    console.error("[email] Failed to send approval email:", err)
  }
}

/** Tell someone whether the event or photos they submitted were accepted. */
export async function sendDecisionEmail(
  recipient: { email: string; name: string },
  {
    approved,
    event,
    photoCount,
    adminName,
  }: {
    approved: boolean
    event: { id: string; title: string }
    photoCount?: number // left out when it's the event itself that was decided
    adminName: string
  }
): Promise<void> {
  const title = `"${event.title}"`
  const photos = photoCount === 1 ? "photo" : `${photoCount} photos`
  const were = photoCount === 1 ? "was" : "were"
  const ask = `If you'd like to know why, ask ${adminName}.`

  let subject: string
  let message: string
  if (photoCount === undefined) {
    subject = approved ? `Your event ${title} was approved` : `Your event ${title} wasn't added`
    message = approved
      ? `Thanks for adding ${title}. It's been approved, and everyone will be able to see it once it's published.`
      : `Thanks for suggesting ${title}. It wasn't added to the site this time. ${ask}`
  } else {
    subject = approved ? `Your ${photos} ${were} added to ${title}` : `Your ${photos} ${were}n't added to ${title}`
    message = approved
      ? `Thanks for sharing. Your ${photos} ${were} added to ${title}, where everyone can see ${photoCount === 1 ? "it" : "them"}.`
      : `Thanks for sharing. Your ${photos} for ${title} ${were}n't added this time. ${ask}`
  }
  // A rejected event is gone, so there's nothing to link to
  const url = approved || photoCount !== undefined ? `${APP_URL}/events/${event.id}` : null

  try {
    await transport.sendMail({
      from: process.env.EMAIL_FROM,
      to: recipient.email,
      subject,
      text: [`Hi ${recipient.name},`, message, url && `See the event: ${url}`].filter(Boolean).join("\n\n"),
      html: `
<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; color: #18181b; max-width: 480px; margin: 0 auto; padding: 24px;">
  <p style="font-size: 15px;">Hi ${escHtml(recipient.name)},</p>
  <p style="font-size: 15px;">${escHtml(message)}</p>
  ${url ? `<p style="margin-top: 24px;">
    <a href="${url}" style="background: #18181b; color: #fff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 600;">
      See the event →
    </a>
  </p>` : ""}
</body>
</html>`,
    })
  } catch (err) {
    console.error("[email] Failed to send decision email:", err)
  }
}

export async function sendMentionEmail(
  recipient: { email: string; name: string },
  actor: { name: string },
  context: { photoId: string; eventId: string; eventTitle: string; commentPreview: string }
): Promise<void> {
  const photoUrl = `${APP_URL}/events/${context.eventId}#photo-${context.photoId}`
  try {
    await transport.sendMail({
      from: process.env.EMAIL_FROM,
      to: recipient.email,
      subject: `${actor.name} mentioned you in a comment`,
      text: [
        `Hi ${recipient.name},`,
        ``,
        `${actor.name} mentioned you in a comment on "${context.eventTitle}":`,
        ``,
        `"${context.commentPreview}"`,
        ``,
        `View it here: ${photoUrl}`,
        ``,
        `To turn off mention emails, visit: ${APP_URL}/account`,
      ].join("\n"),
      html: `
<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; color: #18181b; max-width: 480px; margin: 0 auto; padding: 24px;">
  <p style="font-size: 15px;"><strong>${escHtml(actor.name)}</strong> mentioned you in a comment on <strong>${escHtml(context.eventTitle)}</strong>:</p>
  <blockquote style="border-left: 3px solid #e4e4e7; margin: 16px 0; padding: 8px 16px; color: #52525b; font-size: 14px;">
    ${escHtml(context.commentPreview)}
  </blockquote>
  <p style="margin-top: 24px;">
    <a href="${photoUrl}" style="background: #18181b; color: #fff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 600;">
      View comment →
    </a>
  </p>
  <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 32px 0;" />
  <p style="font-size: 12px; color: #a1a1aa;">
    <a href="${APP_URL}/account" style="color: #71717a;">Turn off mention emails</a>
  </p>
</body>
</html>`,
    })
  } catch (err) {
    console.error("[email] Failed to send mention notification:", err)
  }
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}
