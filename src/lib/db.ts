import { PrismaClient } from "@/generated/prisma/client"
import { PrismaNeon } from "@prisma/adapter-neon"
import { neonConfig } from "@neondatabase/serverless"
import ws from "ws"

// Required for Neon WebSocket connections in Node.js (not needed on edge)
neonConfig.webSocketConstructor = ws

// Browser tests only (playwright/server.mjs): reach a plain local Postgres through a
// WebSocket bridge, since this driver otherwise only talks to Neon
if (process.env.E2E_DATABASE_PROXY) {
  neonConfig.wsProxy = process.env.E2E_DATABASE_PROXY
  neonConfig.useSecureWebSocket = false
  neonConfig.pipelineConnect = false
}

function createPrismaClient() {
  const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! })
  return new PrismaClient({ adapter })
}

type PrismaInstance = ReturnType<typeof createPrismaClient>

const globalForPrisma = globalThis as unknown as { prisma?: PrismaInstance }

export const db = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db
