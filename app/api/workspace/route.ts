import { env } from "cloudflare:workers"
import { ApiError, initialize, mutate, object, readWorkspace } from "../../../lib/workspace-db"

export const dynamic = "force-dynamic"
type Bindings = { DB: D1Database; LOCAL_PREVIEW?: string }
const bindings = env as unknown as Bindings
const headers = { "Cache-Control": "private, no-store" }

function respond(body: unknown, status = 200) {
  return Response.json(body, { status, headers })
}

function authorized(request: Request) {
  return Boolean(request.headers.get("oai-authenticated-user-id")) || bindings.LOCAL_PREVIEW === "true"
}

function failure(error: unknown) {
  if (error instanceof ApiError) return respond({ error: error.message }, error.status)
  console.error("Workspace operation failed", error instanceof Error ? error.message : String(error))
  return respond({ error: "云端数据库暂时无法访问，请稍后重试。" }, 500)
}

export async function GET(request: Request) {
  if (!authorized(request)) return respond({ error: "请先登录 ChatGPT。" }, 401)
  try {
    await initialize(bindings.DB)
    return respond(await readWorkspace(bindings.DB))
  } catch (error) {
    return failure(error)
  }
}

export async function POST(request: Request) {
  if (!authorized(request)) return respond({ error: "请先登录 ChatGPT。" }, 401)
  if (request.headers.get("sec-fetch-site") === "cross-site") return respond({ error: "请从站点内提交。" }, 403)
  if (!request.headers.get("content-type")?.startsWith("application/json")) return respond({ error: "请提交 JSON 数据。" }, 415)
  if (Number(request.headers.get("content-length")) > 8_000_000) return respond({ error: "文件过大，单次支持 8 MB。" }, 413)
  try {
    const text = await request.text()
    if (new TextEncoder().encode(text).length > 8_000_000) return respond({ error: "文件过大，单次支持 8 MB。" }, 413)
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      throw new ApiError("无法读取 JSON 数据。")
    }
    const payload = object(data)
    await initialize(bindings.DB)
    const result = await mutate(bindings.DB, payload)
    return respond(result)
  } catch (error) {
    return failure(error)
  }
}
