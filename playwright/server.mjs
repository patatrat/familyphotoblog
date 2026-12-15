// Builds and runs the site for the browser tests, with throwaway stand-ins for everything
// outside it: Postgres (PGlite, in memory), Vercel Blob and the mail server. Playwright
// starts this itself. It never reads the real connection settings, so it can't reach live data.
import { spawn, spawnSync } from "node:child_process"
import http from "node:http"
import net from "node:net"
import { PGlite } from "@electric-sql/pglite"
import { PGLiteSocketServer } from "@electric-sql/pglite-socket"
import { WebSocketServer } from "ws"
import {
  APP_PORT, APP_URL, DB_PORT, DB_PROXY_PORT, PASSPHRASE, SERVICES_PORT, SERVICES_URL, SMTP_PORT,
} from "./ports.mjs"
import { seed } from "./seed.mjs"

const DATABASE_URL = `postgresql://postgres:postgres@localhost:${DB_PORT}/postgres?sslmode=disable`

// Every setting the site reads is set here, as these win over anything in .env.local
const env = {
  ...process.env,
  DATABASE_URL,
  DATABASE_DIRECT_URL: DATABASE_URL,
  E2E_DATABASE_PROXY: `localhost:${DB_PROXY_PORT}/`,
  BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_e2e_notasecret",
  VERCEL_BLOB_API_URL: SERVICES_URL,
  AUTH_SECRET: "e2e-not-a-secret",
  AUTH_TRUST_HOST: "true",
  AUTH_URL: APP_URL,
  SMTP_HOST: "localhost",
  SMTP_PORT: String(SMTP_PORT),
  SMTP_USER: "e2e",
  SMTP_PASS: "e2e",
  EMAIL_FROM: "noreply@example.com",
  NEXT_PUBLIC_APP_URL: APP_URL,
  SIGNUP_PASSPHRASE: PASSPHRASE,
  NEXT_TELEMETRY_DISABLED: "1",
}

/** Run a local command line tool to completion. */
function run(...args) {
  const { status } = spawnSync("npx", ["--no-install", ...args], { env, stdio: "inherit" })
  if (status !== 0) process.exit(status ?? 1)
}

// --- Photo store: the parts of the Vercel Blob API that the site uses
const files = new Map() // url → { type, body }

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks)
}

const emails = [] // { to, text }

http.createServer(async (req, res) => {
  const url = new URL(req.url, SERVICES_URL)
  const json = (data) => {
    res.setHeader("content-type", "application/json")
    res.end(JSON.stringify(data))
  }

  if (url.pathname === "/emails") return json(emails)

  if (req.method === "PUT") {
    const pathname = url.searchParams.get("pathname")
    const type = req.headers["x-content-type"] ?? "application/octet-stream"
    const fileUrl = `${SERVICES_URL}/${pathname}`
    files.set(fileUrl, { type, body: await readBody(req) })
    return json({ url: fileUrl, downloadUrl: fileUrl, pathname, contentType: type, contentDisposition: "inline", etag: "e2e" })
  }
  if (req.method === "POST" && url.pathname === "/delete") {
    for (const fileUrl of JSON.parse(await readBody(req)).urls) files.delete(fileUrl)
    return json(null)
  }

  const file = files.get(SERVICES_URL + url.pathname)
  res.statusCode = file ? 200 : 404
  if (file) res.setHeader("content-type", file.type)
  res.end(file?.body)
}).listen(SERVICES_PORT)

// --- Mail server: accepts everything and keeps it for the tests to read
const decodeQuotedPrintable = (text) =>
  text
    .replace(/=\r\n/g, "")
    .replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))

net.createServer((socket) => {
  let buffer = ""
  let inMessage = false
  let to = []
  const reply = (line) => socket.write(`${line}\r\n`)
  reply("220 e2e")
  socket.on("error", () => {})
  socket.on("data", (data) => {
    buffer += data
    for (;;) {
      const end = inMessage ? "\r\n.\r\n" : "\r\n"
      const at = buffer.indexOf(end)
      if (at === -1) return
      const chunk = buffer.slice(0, at)
      buffer = buffer.slice(at + end.length)

      if (inMessage) {
        for (const address of to) emails.push({ to: address, text: decodeQuotedPrintable(chunk) })
        inMessage = false
        to = []
        reply("250 OK")
      } else if (/^EHLO/i.test(chunk)) {
        reply("250-e2e\r\n250 AUTH PLAIN")
      } else if (/^AUTH/i.test(chunk)) {
        reply("235 OK")
      } else if (/^DATA/i.test(chunk)) {
        inMessage = true
        reply("354 Go ahead")
      } else if (/^QUIT/i.test(chunk)) {
        socket.end("221 Bye\r\n")
      } else {
        const recipient = chunk.match(/^RCPT TO:<(.+?)>/i)
        if (recipient) to.push(recipient[1])
        reply("250 OK")
      }
    }
  })
}).listen(SMTP_PORT)

// --- Database, plus the WebSocket bridge that the Neon driver connects through
const pg = await PGlite.create()
await new PGLiteSocketServer({ db: pg, port: DB_PORT, host: "localhost", maxConnections: 50 }).start()

new WebSocketServer({ port: DB_PROXY_PORT }).on("connection", (ws) => {
  const db = net.connect(DB_PORT, "localhost")
  ws.on("message", (data) => db.write(data))
  ws.on("close", () => db.destroy())
  db.on("data", (data) => ws.send(data))
  db.on("close", () => ws.close())
  db.on("error", () => ws.close())
})

// The helpers above live in this process, so migrations can't run synchronously
await new Promise((resolve) => {
  spawn("npx", ["--no-install", "prisma", "migrate", "deploy"], { env, stdio: "inherit" })
    .on("exit", (code) => (code === 0 ? resolve() : process.exit(code ?? 1)))
})
await seed(pg, files)

run("next", "build")
const site = spawn("npx", ["--no-install", "next", "start", "-p", String(APP_PORT)], { env, stdio: "inherit" })
site.on("exit", (code) => process.exit(code ?? 1))
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => { site.kill(); process.exit() })
}
