import { initialNotes, initialPhones, initialSeries } from "./initial-data"
import {
  dayKey, materialStages, platforms, publicationStages, validDate,
  type Draft, type Note, type Phone, type Publications, type Series, type Workspace,
} from "./workspace"

export class ApiError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
  }
}

type Json = Record<string, unknown>
type NoteRow = Omit<Note, "publications"> & { publications: string }

const columns = `id, phone_id, series_id, folder_name, product, model, generated_date,
  folder_path, material_stage, remarks, publications, created_at, updated_at`
const dataColumns = `id, phone_id AS phoneId, series_id AS seriesId, folder_name AS folderName,
  product, model, generated_date AS generatedDate, folder_path AS folderPath,
  material_stage AS materialStage, remarks, publications, created_at AS createdAt,
  updated_at AS updatedAt, revision`
const placeholders = "?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?"

function noteFields(note: Draft) {
  return [
    note.phoneId, note.seriesId, note.folderName, note.product, note.model, note.generatedDate,
    note.folderPath, note.materialStage, note.remarks, JSON.stringify(note.publications),
  ]
}

let initialized: Promise<void> | undefined
export function initialize(db: D1Database) {
  initialized ??= seed(db).catch(error => {
    initialized = undefined
    throw error
  })
  return initialized
}

async function seed(db: D1Database) {
  const key = "initial_workspace_v1"
  const marker = await db.prepare("SELECT key FROM app_metadata WHERE key = ?").bind(key).first()
  if (marker) return
  const guard = "WHERE NOT EXISTS (SELECT 1 FROM app_metadata WHERE key = ?)"
  const now = new Date().toISOString()
  await db.batch([
    ...initialPhones.map(phone => db.prepare(`INSERT OR IGNORE INTO phone_accounts (id, account, positioning, phone_number)
      SELECT ?, ?, ?, ? ${guard}`).bind(phone.id, phone.account, phone.positioning, phone.phoneNumber, key)),
    ...initialSeries.map(series => db.prepare(`INSERT OR IGNORE INTO series_folders (id, phone_id, name, path)
      SELECT ?, ?, ?, ? ${guard}`).bind(series.id, series.phoneId, series.name, series.path, key)),
    ...initialNotes.map(note => db.prepare(`INSERT OR IGNORE INTO notes (${columns})
      SELECT ${placeholders} ${guard}`).bind(note.id, ...noteFields(note), now, now, key)),
    db.prepare("INSERT OR IGNORE INTO app_metadata (key) VALUES (?)").bind(key),
  ])
}

export async function readWorkspace(db: D1Database): Promise<Workspace> {
  const [phones, series, notes] = await db.batch<Phone | Series | NoteRow>([
    db.prepare("SELECT id, account, positioning, phone_number AS phoneNumber FROM phone_accounts ORDER BY id"),
    db.prepare("SELECT id, phone_id AS phoneId, name, path FROM series_folders ORDER BY phone_id, name COLLATE NOCASE, id"),
    db.prepare(`SELECT ${dataColumns} FROM notes ORDER BY COALESCE(generated_date, '') DESC, created_at DESC, id DESC`),
  ])
  return {
    phones: phones.results as Phone[],
    series: series.results as Series[],
    notes: (notes.results as NoteRow[]).map(row => ({ ...row, publications: JSON.parse(row.publications) })),
  }
}

export function object(value: unknown): Json {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ApiError("数据格式无效。")
  return value as Json
}

function field(value: unknown, label: string, max: number, required = false): string {
  if ((value === undefined || value === null) && !required) return ""
  if (typeof value !== "string" || value.length > max || (required && !value.trim()) || value.includes("\0")) {
    throw new ApiError(`${label}无效，最多 ${max} 个字符。`)
  }
  return value.trim()
}

function date(value: unknown, label: string) {
  if (!value) return null
  if (!validDate(value) || value > dayKey()) throw new ApiError(`${label}必须是今天或此前的有效日期。`)
  return value
}

function phoneId(value: unknown) {
  const id = field(value, "手机编号", 2, true)
  if (!initialPhones.some(phone => phone.id === id)) throw new ApiError("手机编号不存在。")
  return id
}

function seriesId(value: unknown) {
  const id = field(value, "系列编号", 80, true)
  if (!/^[\w-]+$/.test(id)) throw new ApiError("系列编号无效。")
  return id
}

function revision(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new ApiError("记录版本无效，请刷新。")
  return value
}

function noteId(value: unknown) {
  const id = field(value, "笔记编号", 80, true)
  if (!/^[\w-]+$/.test(id)) throw new ApiError("笔记编号无效。")
  return id
}

function parseNote(value: unknown): Draft {
  const item = object(value)
  const phone = phoneId(item.phoneId)
  const series = item.seriesId ? seriesId(item.seriesId) : null
  const folderName = field(item.folderName, "笔记文件夹名称", 250, true)
  if (/^[.]{1,2}$|[\\/]/.test(folderName)) throw new ApiError("请填写单独的文件夹名称，并将完整路径放在路径字段。")
  const stage = field(item.materialStage, "素材状态", 20, true)
  if (!Object.hasOwn(materialStages, stage)) throw new ApiError("素材状态无效。")
  const generatedDate = date(item.generatedDate, "图文生成日期")
  const requested = object(item.publications)
  const publications = Object.fromEntries(platforms.map(({ key, label }) => {
    const entry = object(requested[key])
    const status = field(entry.status, label + "发布状态", 20, true)
    if (!Object.hasOwn(publicationStages, status)) throw new ApiError(label + "发布状态无效。")
    const actual = status === "published" ? date(entry.date, label + "实际发布日期") : null
    if (actual && generatedDate && actual < generatedDate) {
      throw new ApiError(label + "实际发布日期早于图文生成日期，请检查。")
    }
    return [key, { status, date: actual }]
  })) as Publications

  return {
    phoneId: phone, seriesId: series, folderName, generatedDate, publications,
    product: field(item.product, "产品名称", 160),
    model: field(item.model, "产品型号", 100),
    folderPath: field(item.folderPath, "本地文件夹路径", 1800),
    remarks: field(item.remarks, "备注", 3000),
    materialStage: stage as Draft["materialStage"],
  }
}

function parsePhone(value: unknown): Phone {
  const item = object(value)
  return {
    id: phoneId(item.id),
    account: field(item.account, "账号名称", 100, true),
    positioning: field(item.positioning, "内容定位", 200, true),
    phoneNumber: field(item.phoneNumber, "手机号", 40),
  }
}

function updatePhone(db: D1Database, phone: Phone) {
  return db.prepare("UPDATE phone_accounts SET account = ?, positioning = ?, phone_number = ? WHERE id = ?")
    .bind(phone.account, phone.positioning, phone.phoneNumber, phone.id)
}

function parseSeries(value: unknown): Omit<Series, "id"> {
  const item = object(value)
  const name = field(item.name, "系列文件夹名称", 250, true)
  if (/^[.]{1,2}$|[\\/:*?"<>|]/.test(name)) throw new ApiError("请输入有效的系列文件夹名称。")
  return { name, phoneId: phoneId(item.phoneId), path: field(item.path, "系列根目录", 1800) }
}

function updateSeriesPath(db: D1Database, id: string, path: string) {
  return db.prepare("UPDATE series_folders SET path = ? WHERE id = ?")
    .bind(path, id)
}

function checkSeriesOwner(phoneId: string, owner: string | undefined) {
  if (!owner) throw new ApiError("系列不存在，请刷新后重新选择。")
  if (owner !== phoneId) throw new ApiError("请选择属于这台手机的系列。")
}

async function saveNote(db: D1Database, payload: Json) {
  const raw = object(payload.note)
  const note = parseNote(raw)
  if (note.seriesId) {
    const owner = await db.prepare("SELECT phone_id FROM series_folders WHERE id = ?")
      .bind(note.seriesId).first<string>("phone_id")
    checkSeriesOwner(note.phoneId, owner ?? undefined)
  }
  const now = new Date().toISOString()
  const values = noteFields(note)
  if (!raw.id) {
    const id = crypto.randomUUID()
    await db.prepare(`INSERT INTO notes (${columns}) VALUES (${placeholders})`).bind(id, ...values, now, now).run()
    return { id }
  }
  const id = noteId(raw.id)
  const result = await db.prepare(`UPDATE notes SET phone_id = ?, series_id = ?, folder_name = ?,
    product = ?, model = ?, generated_date = ?, folder_path = ?, material_stage = ?, remarks = ?,
    publications = ?, updated_at = ?, revision = revision + 1 WHERE id = ? AND revision = ?`)
    .bind(...values, now, id, revision(raw.revision)).run()
  checkRevision(result)
  return { id }
}

function checkRevision(result: D1Result) {
  if (!result.meta.changes) throw new ApiError("这条记录已在其他页面更新或删除，请刷新后重试。", 409)
}

function array(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new ApiError(`导入列表无效，单次最多 ${max} 条。`)
  return value
}

async function importBackup(db: D1Database, payload: Json) {
  const backup = object(payload.backup)
  if (backup.format !== "xinpo-content-ops" || backup.version !== 1) throw new ApiError("请选择本系统导出的 JSON 备份。")
  const notes = array(backup.notes, 5000)
  const phones = array(backup.phones, 13)
  const series = array(backup.series, 5000)
  const { results: existingSeries } = await db.prepare("SELECT id, phone_id AS phoneId FROM series_folders")
    .all<Pick<Series, "id" | "phoneId">>()
  const owners = new Map(existingSeries.map(folder => [folder.id, folder.phoneId]))
  const backupSeriesIds = new Set<string>()
  const newSeries: D1PreparedStatement[] = []
  const seriesUpdates: D1PreparedStatement[] = []
  for (const value of series) {
    const item = object(value)
    const id = seriesId(item.id)
    const folder = parseSeries(item)
    if (backupSeriesIds.has(id)) throw new ApiError("备份中存在重复的系列编号。")
    backupSeriesIds.add(id)
    if (owners.has(id)) {
      checkSeriesOwner(folder.phoneId, owners.get(id))
      if (payload.includeSettings === true) seriesUpdates.push(updateSeriesPath(db, id, folder.path))
    } else {
      owners.set(id, folder.phoneId)
      newSeries.push(db.prepare("INSERT INTO series_folders (id, phone_id, name, path) VALUES (?, ?, ?, ?)")
        .bind(id, folder.phoneId, folder.name, folder.path))
    }
  }
  const now = new Date().toISOString()
  const ids = new Set<string>()
  const inserts = notes.map(value => {
    const item = object(value)
    const id = noteId(item.id)
    if (ids.has(id)) throw new ApiError("备份中存在重复的笔记编号。")
    ids.add(id)
    const note = parseNote(item)
    if (note.seriesId) checkSeriesOwner(note.phoneId, owners.get(note.seriesId))
    const time = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value) && Number.isFinite(Date.parse(value)) ? value : now
    return db.prepare(`INSERT INTO notes (${columns}) VALUES (${placeholders}) ON CONFLICT(id) DO NOTHING`)
      .bind(id, ...noteFields(note), time(item.createdAt), time(item.updatedAt))
  })
  const settings = payload.includeSettings === true ? phones.map(value => updatePhone(db, parsePhone(value))) : []
  const batch = [...newSeries, ...inserts, ...settings, ...seriesUpdates]
  const result = batch.length ? await db.batch(batch) : []
  const added = result.slice(newSeries.length, newSeries.length + inserts.length)
    .reduce((count, row) => count + (row.meta.changes ?? 0), 0)
  return { added, skipped: notes.length - added, seriesAdded: newSeries.length }
}

export async function mutate(db: D1Database, payload: Json) {
  switch (payload.action) {
    case "saveNote":
      return saveNote(db, payload)
    case "deleteNote": {
      const result = await db.prepare("DELETE FROM notes WHERE id = ? AND revision = ?")
        .bind(noteId(payload.id), revision(payload.revision)).run()
      checkRevision(result)
      return {}
    }
    case "savePhone":
      await updatePhone(db, parsePhone(payload.phone)).run()
      return {}
    case "createSeries": {
      const series = parseSeries(payload.series)
      const id = crypto.randomUUID()
      const result = await db.prepare(
        "INSERT INTO series_folders (id, phone_id, name, path) SELECT ?, ?, ?, ? " +
        "WHERE NOT EXISTS (SELECT 1 FROM series_folders WHERE phone_id = ? AND name = ? COLLATE NOCASE)"
      ).bind(id, series.phoneId, series.name, series.path, series.phoneId, series.name).run()
      if (!result.meta.changes) throw new ApiError("这台手机已关联同名系列。", 409)
      return { id }
    }
    case "saveSeries": {
      const item = object(payload.series)
      const result = await updateSeriesPath(db, seriesId(item.id), field(item.path, "系列根目录", 1800)).run()
      if (!result.meta.changes) throw new ApiError("系列不存在，请刷新后重试。", 404)
      return {}
    }
    case "import":
      return importBackup(db, payload)
    default:
      throw new ApiError("不支持的操作。")
  }
}
