export const platforms = [
  { key: "wechat", label: "微信", short: "微" },
  { key: "douyin", label: "抖音", short: "抖" },
  { key: "kuaishou", label: "快手", short: "快" },
  { key: "xiaohongshu", label: "小红书", short: "红" },
  { key: "taobao", label: "淘宝", short: "淘" },
] as const

export type Platform = typeof platforms[number]["key"]
export const publicationStages = {
  unknown: "待核实",
  pending: "待发布",
  published: "已发布",
  skipped: "不适用",
} as const
export const materialStages = { preparing: "制作中", ready: "素材就绪", archived: "已归档" } as const

export const DEFAULT_PUBLISH_INTERVAL = 3
export const MIN_PUBLISH_INTERVAL = 1
export const MAX_PUBLISH_INTERVAL = 60
export const ALL_PLATFORM_KEYS: Platform[] = platforms.map(({ key }) => key)

export type Publication = { status: keyof typeof publicationStages; date: string | null }
export type Publications = Record<Platform, Publication>
export type Phone = {
  id: string
  account: string
  positioning: string
  phoneNumber: string
  intervalDays: number | null
}
export type Series = { id: string; phoneId: string; name: string; path: string }
export type Settings = { defaultIntervalDays: number; defaultPlatforms: Platform[] }
export type Draft = {
  phoneId: string
  seriesId: string | null
  folderName: string
  product: string
  model: string
  generatedDate: string | null
  folderPath: string
  materialStage: keyof typeof materialStages
  remarks: string
  publications: Publications
}
export type Note = Draft & { id: string; createdAt: string; updatedAt: string; revision: number }
export type Workspace = { phones: Phone[]; series: Series[]; notes: Note[]; settings: Settings }
export type Backup = Omit<Workspace, "settings"> & {
  settings?: Settings
  format: "xinpo-content-ops"
  version: 1
  exportedAt: string
}

export function newPublications(
  status: Publication["status"] = "pending",
  enabledPlatforms?: Platform[],
): Publications {
  const enabled = enabledPlatforms && enabledPlatforms.length > 0 ? new Set(enabledPlatforms) : null
  return Object.fromEntries(platforms.map(({ key }) => [
    key,
    { status: enabled && !enabled.has(key) ? "skipped" : status, date: null },
  ])) as Publications
}

/** 从文件夹名称（如 12-09-大黑牛床）提取生成日期与产品名称 */
export function parseFolderMetadata(folderName: string, today = dayKey()): { generatedDate: string | null; product: string } {
  const trimmed = folderName.trim()
  const parts = trimmed.match(/^(\d{1,2})-(\d{1,2})[-\s_]*(.+)$/)
  if (!parts) return { generatedDate: null, product: "" }
  const month = parts[1].padStart(2, "0")
  const day = parts[2].padStart(2, "0")
  const currentYear = today.slice(0, 4)
  let candidate = `${currentYear}-${month}-${day}`
  if (candidate > today) candidate = `${Number(currentYear) - 1}-${month}-${day}`
  return {
    generatedDate: validDate(candidate) ? candidate : null,
    product: parts[3].trim(),
  }
}

/** 获取北京时间（Asia/Shanghai）的 YYYY-MM-DD 日期字符串 */
export function dayKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date)
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value).join("-")
}

export function shiftDay(date: string, days: number): string {
  const value = new Date(date + "T00:00:00Z")
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

/** 计算两个 YYYY-MM-DD 日期之间的天数差（to - from） */
export function diffDays(from: string, to: string): number {
  const start = Date.parse(from + "T00:00:00Z")
  const end = Date.parse(to + "T00:00:00Z")
  return Math.round((end - start) / 86_400_000)
}

export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + "T00:00:00Z")
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

export const cycleLabels = {
  unrecorded: "尚未发布",
  waiting: "间隔中",
  due: "今日可发",
  overdue: "已超期",
} as const
export type CycleStatus = keyof typeof cycleLabels
export type ReadinessStatus = "ready" | "preparing" | "empty"

export type Cycle = {
  phoneId: string
  intervalDays: number
  customInterval: boolean
  last: string | null
  lastNote: Note | null
  nextDate: string | null
  daysUntil: number | null
  status: CycleStatus
  readyNotes: Note[]
  preparingCount: number
  nextNote: Note | null
  readiness: ReadinessStatus
}

/** 判断笔记是否至少在一个平台已发布 */
export function isPublished(note: Pick<Note, "publications">): boolean {
  return Object.values(note.publications).some(({ status }) => status === "published")
}

/** 获取笔记已发布的平台标签列表 */
export function publishedPlatforms(note: Pick<Note, "publications">): string[] {
  return platforms.filter(({ key }) => note.publications[key].status === "published").map(({ label }) => label)
}

/** 按先进先出规则为下一条待发布笔记排序：未发布过的优先，其次按生成日期升序 */
function sortNextCandidates(a: Note, b: Note): number {
  const aPublished = isPublished(a) ? 1 : 0
  const bPublished = isPublished(b) ? 1 : 0
  if (aPublished !== bPublished) return aPublished - bPublished
  const aDate = a.generatedDate ?? "9999-99-99"
  const bDate = b.generatedDate ?? "9999-99-99"
  if (aDate !== bDate) return aDate.localeCompare(bDate)
  return a.createdAt.localeCompare(b.createdAt)
}

/** 生成距离下次发布天数的清晰中文文案 */
export function countdownLabel(cycle: Pick<Cycle, "status" | "daysUntil">): string {
  if (cycle.status === "unrecorded" || cycle.daysUntil === null) return "尚未发布"
  if (cycle.daysUntil > 0) return `还有 ${cycle.daysUntil} 天`
  if (cycle.daysUntil === 0) return "今日可发"
  return `已超期 ${Math.abs(cycle.daysUntil)} 天`
}

/** 计算每台手机的上次发布、倒计时天数与下次素材就绪状态 */
export function publishCycles(
  phones: Pick<Phone, "id" | "intervalDays">[],
  notes: Note[],
  today: string,
  defaultIntervalDays = DEFAULT_PUBLISH_INTERVAL,
): Cycle[] {
  const lastByPhone = new Map<string, { date: string; note: Note }>()
  const readyByPhone = new Map<string, Note[]>()
  const preparingByPhone = new Map<string, Note[]>()

  for (const note of notes) {
    // 统计该手机最近一次实际发布记录（日期最新；同日取最近更新的笔记）
    let noteLatest: string | null = null
    for (const publication of Object.values(note.publications)) {
      const { status, date } = publication
      if (status === "published" && date && date <= today && (!noteLatest || date > noteLatest)) {
        noteLatest = date
      }
    }
    if (noteLatest) {
      const current = lastByPhone.get(note.phoneId)
      const newer = !current
        || noteLatest > current.date
        || (noteLatest === current.date && note.updatedAt > current.note.updatedAt)
      if (newer) lastByPhone.set(note.phoneId, { date: noteLatest, note })
    }

    // 统计该手机待发布素材的就绪情况
    if (isPending(note)) {
      if (note.materialStage === "ready") {
        const list = readyByPhone.get(note.phoneId) ?? []
        list.push(note)
        readyByPhone.set(note.phoneId, list)
      } else if (note.materialStage === "preparing") {
        const list = preparingByPhone.get(note.phoneId) ?? []
        list.push(note)
        preparingByPhone.set(note.phoneId, list)
      }
    }
  }

  return phones.map(({ id, intervalDays: phoneInterval }) => {
    const customInterval = typeof phoneInterval === "number" && Number.isInteger(phoneInterval) && phoneInterval >= MIN_PUBLISH_INTERVAL
    const intervalDays = customInterval ? phoneInterval : defaultIntervalDays
    const latest = lastByPhone.get(id)
    const readyNotes = (readyByPhone.get(id) ?? []).sort(sortNextCandidates)
    const preparingNotes = (preparingByPhone.get(id) ?? []).sort(sortNextCandidates)
    const readiness: ReadinessStatus = readyNotes.length > 0 ? "ready" : preparingNotes.length > 0 ? "preparing" : "empty"
    const nextNote = readyNotes[0] ?? preparingNotes[0] ?? null

    if (!latest) {
      return {
        phoneId: id,
        intervalDays,
        customInterval,
        last: null,
        lastNote: null,
        nextDate: null,
        daysUntil: null,
        status: "unrecorded",
        readyNotes,
        preparingCount: preparingNotes.length,
        nextNote,
        readiness,
      }
    }

    const nextDate = shiftDay(latest.date, intervalDays)
    const daysUntil = diffDays(today, nextDate)
    const status: CycleStatus = daysUntil > 0 ? "waiting" : daysUntil === 0 ? "due" : "overdue"

    return {
      phoneId: id,
      intervalDays,
      customInterval,
      last: latest.date,
      lastNote: latest.note,
      nextDate,
      daysUntil,
      status,
      readyNotes,
      preparingCount: preparingNotes.length,
      nextNote,
      readiness,
    }
  })
}

export function folderPath(note: Pick<Note, "folderPath" | "folderName" | "seriesId">, series: Series[]) {
  if (note.folderPath) return note.folderPath
  const parent = series.find(item => item.id === note.seriesId)?.path
  if (!parent) return ""
  const separator = parent.includes("\\") || /^[A-Za-z]:/.test(parent) ? "\\" : "/"
  return parent.replace(/[\\/]+$/, "") + separator + note.folderName
}

export function lastRelease(note: Pick<Note, "publications">): string | null {
  return Object.values(note.publications).flatMap(({ status, date }) => status === "published" && date ? [date] : []).sort().at(-1) ?? null
}

export function isPending(note: Note) {
  return note.materialStage !== "archived" && Object.values(note.publications).some(({ status }) => status === "pending" || status === "unknown")
}
