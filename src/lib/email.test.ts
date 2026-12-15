// @vitest-environment node
import { createServer, type Server } from "node:net"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

// Minimal SMTP server that records recipients and connection counts
let server: Server
let connections = 0
const delivered: string[] = []

beforeAll(async () => {
  server = createServer((socket) => {
    connections++
    let buffer = ""
    let inData = false
    let recipient = ""
    socket.write("220 test\r\n")
    socket.on("error", () => {})
    socket.on("data", (chunk) => {
      buffer += chunk
      let end
      while ((end = buffer.indexOf("\r\n")) !== -1) {
        const line = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        if (inData) {
          if (line === ".") {
            inData = false
            delivered.push(recipient)
            socket.write("250 ok\r\n")
          }
        } else if (/^DATA/i.test(line)) {
          inData = true
          socket.write("354 go\r\n")
        } else if (/^RCPT/i.test(line)) {
          recipient = line.match(/<(.+)>/)![1]
          const rejected = recipient.startsWith("bad")
          socket.write(rejected ? "550 no such user\r\n" : "250 ok\r\n")
        } else if (/^EHLO/i.test(line)) {
          socket.write("250-test\r\n250 AUTH PLAIN\r\n")
        } else if (/^AUTH/i.test(line)) {
          socket.write("235 ok\r\n")
        } else {
          socket.write("250 ok\r\n")
        }
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  vi.stubEnv("SMTP_HOST", "127.0.0.1")
  vi.stubEnv("SMTP_PORT", String((server.address() as AddressInfo).port))
  vi.stubEnv("SMTP_USER", "user")
  vi.stubEnv("SMTP_PASS", "pass")
  vi.stubEnv("EMAIL_FROM", "from@example.com")
})

afterAll(() => {
  vi.unstubAllEnvs()
  server.close()
})

it("emails everyone over at most 3 connections, even when one address is rejected", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {})
  const { sendNewEventEmails } = await import("./email")
  const good = Array.from({ length: 40 }, (_, i) => `user${i}@example.com`)

  await sendNewEventEmails(
    { id: "e1", title: "Christmas", description: null, date: new Date("2026-12-25") },
    [...good, "bad@example.com"].map((email) => ({ email, name: "Someone" }))
  )

  expect(delivered.sort()).toEqual(good.sort())
  expect(errors).toHaveBeenCalledTimes(1)
  expect(connections).toBeLessThanOrEqual(4) // 3, plus a possible reconnect after the rejection
})
