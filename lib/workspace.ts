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

export type Publication = { status: keyof typeof publicationStages; date: string | null }
export type Publications = Record<Platform, Publication>
export type Phone = { id: string; account: string; positioning: string; phoneNumber: string }
export type Series = { id: string; phoneId: string; name: string; path: string }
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
export type Workspace = { phones: Phone[]; series: Series[]; notes: Note[] }
export type Backup = Workspace & { format: "xinpo-content-ops"; version: 1; exportedAt: string }

export function newPublications(status: Publication["status"] = "pending"): Publications {
  return Object.fromEntries(platforms.map(({ key }) => [key, { status, date: null }])) as Publications
}

export function dayKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date)
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value).join("-")
}

export function shiftDay(date: string, days: number): string {
  const value = new Date(date + "T00:00:00Z")
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + "T00:00:00Z")
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

export const cycleLabels = {
  unrecorded: "无发布日期",
  waiting: "间隔中",
  due: "可发布",
  overdue: "已超期",
} as const
export type CycleStatus = keyof typeof cycleLabels
export type Cycle = { phoneId: string; last: string | null; start: string | null; end: string | null; status: CycleStatus }

export function publishCycles(phones: Pick<Phone, "id">[], notes: Pick<Note, "phoneId" | "publications">[], today: string): Cycle[] {
  const lastByPhone = new Map<string, string>()
  for (const note of notes) {
    for (const publication of Object.values(note.publications)) {
      const { status, date } = publication
      if (status === "published" && date && date <= today && date > (lastByPhone.get(note.phoneId) ?? "")) {
        lastByPhone.set(note.phoneId, date)
      }
    }
  }
  return phones.map(({ id }) => {
    const last = lastByPhone.get(id)
    if (!last) return { phoneId: id, last: null, start: null, end: null, status: "unrecorded" }
    const start = shiftDay(last, 3)
    const end = shiftDay(last, 4)
    const status = today < start ? "waiting" : today <= end ? "due" : "overdue"
    return { phoneId: id, last, start, end, status }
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
