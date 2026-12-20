import { initialNotes, initialPhones, initialSeries } from "./initial-data"
import {
  ALL_PLATFORM_KEYS, DEFAULT_PUBLISH_INTERVAL, MAX_PUBLISH_INTERVAL, MIN_PUBLISH_INTERVAL,
  dayKey, materialStages, platforms, publicationStages, validDate,
  type Draft, type Note, type Phone, type Platform, type Publications, type Series, type Settings, type Workspace,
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
const seriesOrder = "sort_order, phone_id, name COLLATE NOCASE, id"
const nextSeriesPosition = "(SELECT COALESCE(MAX(sort_order), 0) + 1 FROM series_folders)"
const canAssignSeries = "(? IS NULL OR EXISTS (SELECT 1 FROM series_folders WHERE id = ? AND phone_id = ?))"

function noteFields(note: Draft) {
  return [
    note.phoneId, note.seriesId, note.folderName, note.product, note.model, note.generatedDate,
    note.folderPath, note.materialStage, note.remarks, JSON.stringify(note.publications),
  ]
}

const defaultIntervalKey = "default_interval_days"
const defaultPlatformsKey = "default_platforms"

/** 确保本地空库与历史数据库实例都具备完整的表结构 */
async function ensureIntervalSchema(db: D1Database) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS phone_accounts (
      id TEXT PRIMARY KEY,
      account TEXT NOT NULL,
      positioning TEXT NOT NULL,
      phone_number TEXT NOT NULL DEFAULT '',
      publish_interval_days INTEGER
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS series_folders (
      id TEXT PRIMARY KEY,
      phone_id TEXT NOT NULL REFERENCES phone_accounts(id),
      name TEXT NOT NULL,
      path TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      phone_id TEXT NOT NULL REFERENCES phone_accounts(id),
      series_id TEXT REFERENCES series_folders(id),
      folder_name TEXT NOT NULL,
      product TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      generated_date TEXT,
      folder_path TEXT NOT NULL DEFAULT '',
      material_stage TEXT NOT NULL CHECK (material_stage IN ('preparing', 'ready', 'archived')),
      remarks TEXT NOT NULL DEFAULT '',
      publications TEXT NOT NULL CHECK (json_valid(publications)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1
    )`),
    db.prepare("CREATE INDEX IF NOT EXISTS notes_phone_idx ON notes (phone_id)"),
    db.prepare("CREATE TABLE IF NOT EXISTS app_metadata (key TEXT PRIMARY KEY)"),
    db.prepare("CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)"),
  ])
  const { results: phoneColumns } = await db.prepare("PRAGMA table_info(phone_accounts)").all<{ name: string }>()
  if (!phoneColumns.some(column => column.name === "publish_interval_days")) {
    await db.prepare("ALTER TABLE phone_accounts ADD COLUMN publish_interval_days INTEGER").run()
  }
  const { results: seriesColumns } = await db.prepare("PRAGMA table_info(series_folders)").all<{ name: string }>()
  if (!seriesColumns.some(column => column.name === "sort_order")) {
    await db.prepare("ALTER TABLE series_folders ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0").run()
  }
}

let initialized: Promise<void> | undefined
export function initialize(db: D1Database) {
  initialized ??= ensureIntervalSchema(db).then(() => seed(db)).then(async () => {
    const unsorted = await db.prepare("SELECT id FROM series_folders WHERE sort_order = 0 LIMIT 1").first()
    if (unsorted) await applySeriesOrder(db, []).run()
  }).catch(error => {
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
  const [phones, series, notes, settingsRows] = await db.batch<Phone | Series | NoteRow | { key: string; value: string }>([
    db.prepare("SELECT id, account, positioning, phone_number AS phoneNumber, publish_interval_days AS intervalDays FROM phone_accounts ORDER BY id"),
    db.prepare("SELECT id, phone_id AS phoneId, name, path FROM series_folders ORDER BY " + seriesOrder),
    db.prepare(`SELECT ${dataColumns} FROM notes ORDER BY COALESCE(generated_date, '') DESC, created_at DESC, id DESC`),
    db.prepare("SELECT key, value FROM app_settings WHERE key IN (?, ?)").bind(defaultIntervalKey, defaultPlatformsKey),
  ])
  const settingsMap = new Map((settingsRows.results as { key: string; value: string }[]).map(row => [row.key, row.value]))
  const rawInterval = settingsMap.get(defaultIntervalKey)
  const parsedInterval = rawInterval ? Number(rawInterval) : NaN
  const defaultIntervalDays = Number.isInteger(parsedInterval)
    && parsedInterval >= MIN_PUBLISH_INTERVAL
    && parsedInterval <= MAX_PUBLISH_INTERVAL
    ? parsedInterval
    : DEFAULT_PUBLISH_INTERVAL
  let defaultPlatforms: Platform[] = [...ALL_PLATFORM_KEYS]
  const rawPlatforms = settingsMap.get(defaultPlatformsKey)
  if (rawPlatforms) {
    try {
      const parsed = JSON.parse(rawPlatforms)
      if (Array.isArray(parsed)) {
        const valid = parsed.filter((item): item is Platform => typeof item === "string" && ALL_PLATFORM_KEYS.includes(item as Platform))
        if (valid.length > 0) defaultPlatforms = [...new Set(valid)]
      }
    } catch {
      // 忽略损坏配置，回退默认全平台
    }
  }
  return {
    phones: (phones.results as Phone[]).map(phone => ({
      ...phone,
      intervalDays: typeof phone.intervalDays === "number" ? phone.intervalDays : null,
    })),
    series: series.results as Series[],
    notes: (notes.results as NoteRow[]).map(row => ({ ...row, publications: JSON.parse(row.publications) })),
    settings: { defaultIntervalDays, defaultPlatforms },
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

function date(value: unknown, label: string, allowFuture = false) {
  if (!value) return null
  if (!validDate(value) || (!allowFuture && value > dayKey())) throw new ApiError(allowFuture ? `${label}必须是有效日期。` : `${label}必须是今天或此前的有效日期。`)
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
    const actual = status === "published" ? date(entry.date, label + "实际发布日期", true) : null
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

function intervalDays(value: unknown, required = false): number | null {
  if (value === undefined || value === null || value === "") {
    if (required) throw new ApiError(`发布间隔必须是 ${MIN_PUBLISH_INTERVAL}–${MAX_PUBLISH_INTERVAL} 之间的整数天。`)
    return null
  }
  const num = typeof value === "number" ? value : Number(value)
  if (!Number.isInteger(num) || num < MIN_PUBLISH_INTERVAL || num > MAX_PUBLISH_INTERVAL) {
    throw new ApiError(`发布间隔必须是 ${MIN_PUBLISH_INTERVAL}–${MAX_PUBLISH_INTERVAL} 之间的整数天。`)
  }
  return num
}

function parsePhone(value: unknown): Phone {
  const item = object(value)
  return {
    id: phoneId(item.id),
    account: field(item.account, "账号名称", 100, true),
    positioning: field(item.positioning, "内容定位", 200, true),
    phoneNumber: field(item.phoneNumber, "手机号", 40),
    intervalDays: intervalDays(item.intervalDays),
  }
}

function parseDefaultPlatforms(value: unknown): Platform[] {
  if (value === undefined || value === null) return [...ALL_PLATFORM_KEYS]
  if (!Array.isArray(value)) throw new ApiError("默认发布平台配置无效。")
  const valid = value.filter((item): item is Platform => typeof item === "string" && ALL_PLATFORM_KEYS.includes(item as Platform))
  const unique = [...new Set(valid)]
  if (!unique.length || unique.length !== value.length) throw new ApiError("请至少选择一个有效的默认发布平台。")
  return unique
}

function parseSettings(value: unknown): Settings {
  const item = object(value)
  return {
    defaultIntervalDays: intervalDays(item.defaultIntervalDays, true)!,
    defaultPlatforms: parseDefaultPlatforms(item.defaultPlatforms),
  }
}

function updatePhone(db: D1Database, phone: Phone) {
  return db.prepare("UPDATE phone_accounts SET account = ?, positioning = ?, phone_number = ?, publish_interval_days = ? WHERE id = ?")
    .bind(phone.account, phone.positioning, phone.phoneNumber, phone.intervalDays, phone.id)
}

function updateSettings(db: D1Database, settings: Settings) {
  return [
    db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(defaultIntervalKey, String(settings.defaultIntervalDays)),
    db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(defaultPlatformsKey, JSON.stringify(settings.defaultPlatforms)),
  ]
}

function parseSeries(value: unknown): Omit<Series, "id"> {
  const item = object(value)
  const name = field(item.name, "系列文件夹名称", 250, true)
  if (/^[.]{1,2}$|[\\/:*?"<>|]/.test(name)) throw new ApiError("请输入有效的系列文件夹名称。")
  return { name, phoneId: phoneId(item.phoneId), path: field(item.path, "系列根目录", 1800) }
}

function applySeriesOrder(db: D1Database, ids: string[]) {
  return db.prepare(
    "WITH ranked AS MATERIALIZED (" +
    " SELECT id, ROW_NUMBER() OVER (ORDER BY COALESCE(" +
    " (SELECT CAST(key AS INTEGER) FROM json_each(?) WHERE value = series_folders.id), 2147483647), " + seriesOrder +
    ") AS position FROM series_folders)" +
    " UPDATE series_folders SET sort_order = (SELECT position FROM ranked WHERE ranked.id = series_folders.id)"
  ).bind(JSON.stringify(ids))
}

async function reorderSeries(db: D1Database, payload: Json) {
  const previous = array(payload.previous, 5000).map(seriesId)
  const next = array(payload.order, 5000).map(seriesId)
  const ids = new Set(previous)
  if (ids.size !== previous.length || next.length !== previous.length ||
      new Set(next).size !== next.length || next.some(id => !ids.has(id))) {
    throw new ApiError("系列排序无效，请刷新后重试。")
  }
  const result = await db.prepare(
    "WITH current_order AS MATERIALIZED (SELECT json_group_array(id) AS ids FROM" +
    " (SELECT id FROM series_folders ORDER BY " + seriesOrder + "))" +
    " UPDATE series_folders SET sort_order = (" +
    " SELECT CAST(key AS INTEGER) + 1 FROM json_each(?) WHERE value = series_folders.id)" +
    " WHERE (SELECT ids FROM current_order) = ?"
  ).bind(JSON.stringify(next), JSON.stringify(previous)).run()
  if (result.meta.changes !== previous.length) throw new ApiError("系列列表已更新，请刷新后重新排序。", 409)
  return {}
}

async function deleteSeries(db: D1Database, id: string) {
  await db.batch([
    db.prepare(
      "UPDATE notes SET folder_path = CASE WHEN folder_path <> '' THEN folder_path ELSE COALESCE((" +
      " SELECT rtrim(path, '/' || char(92)) || CASE" +
      " WHEN instr(path, char(92)) > 0 OR path GLOB '[A-Za-z]:*' THEN char(92) ELSE '/' END || notes.folder_name" +
      " FROM series_folders WHERE id = notes.series_id AND path <> ''), '') END," +
      " series_id = NULL, updated_at = ?, revision = revision + 1 WHERE series_id = ?"
    ).bind(new Date().toISOString(), id),
    db.prepare("DELETE FROM series_folders WHERE id = ?").bind(id),
  ])
  return {}
}

async function saveNote(db: D1Database, payload: Json) {
  const raw = object(payload.note)
  const note = parseNote(raw)
  const assignment = [note.seriesId, note.seriesId, note.phoneId]
  const now = new Date().toISOString()
  const values = noteFields(note)
  if (!raw.id) {
    const id = crypto.randomUUID()
    const result = await db.prepare(`INSERT INTO notes (${columns}) SELECT ${placeholders} WHERE ${canAssignSeries}`)
      .bind(id, ...values, now, now, ...assignment).run()
    if (!result.meta.changes) throw new ApiError("请选择属于这台手机的有效系列。")
    return { id }
  }
  const id = noteId(raw.id)
  const expected = revision(raw.revision)
  // Allow edits and release registration for a note created before its series changed ownership.
  const result = await db.prepare(`UPDATE notes SET phone_id = ?, series_id = ?, folder_name = ?,
    product = ?, model = ?, generated_date = ?, folder_path = ?, material_stage = ?, remarks = ?,
    publications = ?, updated_at = ?, revision = revision + 1 WHERE id = ? AND revision = ?
    AND (${canAssignSeries} OR (series_id = ? AND phone_id = ?))`)
    .bind(...values, now, id, expected, ...assignment, note.seriesId, note.phoneId).run()
  if (!result.meta.changes && note.seriesId) {
    const current = await db.prepare("SELECT revision FROM notes WHERE id = ?").bind(id).first<number>("revision")
    if (current === expected) throw new ApiError("请选择属于这台手机的有效系列。")
  }
  checkRevision(result)
  return { id }
}

async function batchCreateNotes(db: D1Database, payload: Json) {
  const rawList = array(payload.notes, 200)
  if (!rawList.length) throw new ApiError("请至少添加一条待导入的笔记。")
  const parsed = rawList.map(parseNote)
  const { results: existingSeries } = await db.prepare("SELECT id, phone_id AS phoneId FROM series_folders").all<{ id: string; phoneId: string }>()
  const seriesPhone = new Map(existingSeries.map(item => [item.id, item.phoneId]))
  for (const note of parsed) {
    if (note.seriesId && seriesPhone.get(note.seriesId) !== note.phoneId) {
      throw new ApiError(`笔记「${note.folderName}」所选系列不属于 ${note.phoneId} 号手机。`)
    }
  }
  const now = new Date().toISOString()
  const statements = parsed.map(note => {
    const id = crypto.randomUUID()
    return db.prepare(`INSERT INTO notes (${columns}) VALUES (${placeholders})`).bind(id, ...noteFields(note), now, now)
  })
  await db.batch(statements)
  return { added: parsed.length }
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
  const { results: existingSeries } = await db.prepare("SELECT id FROM series_folders").all<Pick<Series, "id">>()
  const existingIds = new Set(existingSeries.map(folder => folder.id))
  const includeSettings = payload.includeSettings === true
  const backupSeriesIds = new Set<string>()
  const newSeries: D1PreparedStatement[] = []
  const seriesUpdates: D1PreparedStatement[] = []
  for (const value of series) {
    const item = object(value)
    const id = seriesId(item.id)
    const folder = parseSeries(item)
    if (backupSeriesIds.has(id)) throw new ApiError("备份中存在重复的系列编号。")
    backupSeriesIds.add(id)
    if (existingIds.has(id)) {
      if (includeSettings) {
        seriesUpdates.push(db.prepare("UPDATE series_folders SET phone_id = ?, name = ?, path = ? WHERE id = ?")
          .bind(folder.phoneId, folder.name, folder.path, id))
      }
    } else {
      newSeries.push(db.prepare("INSERT INTO series_folders (id, phone_id, name, path, sort_order) VALUES (?, ?, ?, ?, " + nextSeriesPosition + ")")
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
    if (note.seriesId && !existingIds.has(note.seriesId) && !backupSeriesIds.has(note.seriesId)) {
      throw new ApiError("备份中的笔记引用了缺失的系列。")
    }
    const time = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value) && Number.isFinite(Date.parse(value)) ? value : now
    return db.prepare(`INSERT INTO notes (${columns}) VALUES (${placeholders}) ON CONFLICT(id) DO NOTHING`)
      .bind(id, ...noteFields(note), time(item.createdAt), time(item.updatedAt))
  })
  const settings = includeSettings ? phones.map(value => updatePhone(db, parsePhone(value))) : []
  if (includeSettings && backup.settings !== undefined) {
    settings.push(...updateSettings(db, parseSettings(backup.settings)))
  }
  const batch = [...newSeries, ...inserts, ...settings, ...seriesUpdates]
  if (includeSettings && backupSeriesIds.size) batch.push(applySeriesOrder(db, [...backupSeriesIds]))
  const result = batch.length ? await db.batch(batch) : []
  const added = result.slice(newSeries.length, newSeries.length + inserts.length)
    .reduce((count, row) => count + (row.meta.changes ?? 0), 0)
  return { added, skipped: notes.length - added, seriesAdded: newSeries.length }
}

export async function mutate(db: D1Database, payload: Json) {
  switch (payload.action) {
    case "saveNote":
      return saveNote(db, payload)
    case "batchCreateNotes":
      return batchCreateNotes(db, payload)
    case "deleteNote": {
      const result = await db.prepare("DELETE FROM notes WHERE id = ? AND revision = ?")
        .bind(noteId(payload.id), revision(payload.revision)).run()
      checkRevision(result)
      return {}
    }
    case "savePhone":
      await updatePhone(db, parsePhone(payload.phone)).run()
      return {}
    case "saveSettings":
      await db.batch(updateSettings(db, parseSettings(payload.settings)))
      return {}
    case "createSeries": {
      const series = parseSeries(payload.series)
      const id = crypto.randomUUID()
      const result = await db.prepare(
        "INSERT INTO series_folders (id, phone_id, name, path, sort_order) SELECT ?, ?, ?, ?, " + nextSeriesPosition + " " +
        "WHERE NOT EXISTS (SELECT 1 FROM series_folders WHERE phone_id = ? AND name = ? COLLATE NOCASE)"
      ).bind(id, series.phoneId, series.name, series.path, series.phoneId, series.name).run()
      if (!result.meta.changes) throw new ApiError("这台手机已关联同名系列。", 409)
      return { id }
    }
    case "saveSeries": {
      const item = object(payload.series)
      const id = seriesId(item.id)
      const series = parseSeries(item)
      const result = await db.prepare(
        "UPDATE series_folders SET phone_id = ?, name = ?, path = ? WHERE id = ? " +
        "AND NOT EXISTS (SELECT 1 FROM series_folders WHERE phone_id = ? AND name = ? COLLATE NOCASE AND id <> ?)"
      ).bind(series.phoneId, series.name, series.path, id, series.phoneId, series.name, id).run()
      if (!result.meta.changes) {
        const existing = await db.prepare("SELECT id FROM series_folders WHERE id = ?").bind(id).first()
        if (!existing) throw new ApiError("系列不存在，请刷新后重试。", 404)
        throw new ApiError("这台手机已关联同名系列。", 409)
      }
      return {}
    }
    case "deleteSeries":
      return deleteSeries(db, seriesId(payload.id))
    case "reorderSeries":
      return reorderSeries(db, payload)
    case "import":
      return importBackup(db, payload)
    default:
      throw new ApiError("不支持的操作。")
  }
}
