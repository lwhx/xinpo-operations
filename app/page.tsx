import { env } from "cloudflare:workers"
import { initialize } from "../lib/workspace-db"
import Dashboard from "./dashboard"

export const dynamic = "force-dynamic"

export default async function Page() {
  try {
    await initialize((env as unknown as { DB: D1Database }).DB)
  } catch (error) {
    console.error("Workspace initialization failed", error instanceof Error ? error.message : String(error))
  }
  return <Dashboard />
}
