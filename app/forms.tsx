"use client"

import { CalendarCheck, FolderOpen, ListPlus, Plus, Save, SlidersHorizontal, X } from "lucide-react"
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react"
import {
  ALL_PLATFORM_KEYS, MAX_PUBLISH_INTERVAL, MIN_PUBLISH_INTERVAL, dayKey, folderPath,
  isPending, materialStages, newPublications, parseFolderMetadata, platforms, publicationStages,
  type Draft, type Note, type Phone, type Platform, type Publication, type Series, type Settings, type Workspace,
} from "../lib/workspace"

export type Submit = (
  payload: Record<string, unknown>,
  message: string,
  options?: { keepOpen?: boolean },
) => Promise<boolean>

export function Dialog({ title, description, close, children, error, wide = false }: {
  title: string; description?: string; close: () => void; children: ReactNode; error?: string; wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const element = ref.current
    element?.showModal()
    return () => {
      element?.close()
      if (opener && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog ref={ref} className={"dialog" + (wide ? " dialog-wide" : "")} aria-labelledby="dialog-title" onCancel={event => { event.preventDefault(); close() }}>
      <header className="dialog-head">
        <div><h2 id="dialog-title">{title}</h2>{description && <p>{description}</p>}</div>
        <button type="button" className="icon-button" aria-label="关闭窗口" onClick={close}><X size={20} aria-hidden="true" /></button>
      </header>
      {error && <div className="dialog-error" role="alert">{error}</div>}
      {children}
    </dialog>
  )
}

function Actions({ close, saving, text = "保存", icon = <Save size={16} aria-hidden="true" />, extra }: {
  close: () => void; saving: boolean; text?: string; icon?: ReactNode; extra?: ReactNode
}) {
  return <footer className="dialog-actions">
    <button type="button" className="button secondary" onClick={close} disabled={saving}>取消</button>
    {extra}
    <button className="button primary" disabled={saving}>{icon}{saving ? "正在保存…" : text}</button>
  </footer>
}

function defaultNoteSeries(series: Series[], phoneId: string) {
  const matches = series.filter(folder => folder.phoneId === phoneId)
  return matches.length === 1 ? matches[0].id : null
}

function defaultGeneratedDate(note: Note | undefined, today: string) {
  if (note?.generatedDate) return note.generatedDate
  const publishedBeforeToday = note && Object.values(note.publications).some(
    publication => publication.status === "published" && publication.date && publication.date < today,
  )
  return publishedBeforeToday ? null : today
}

function pendingPlatformsFor(note?: Note): Platform[] {
  if (!note) return []
  return platforms
    .filter(({ key }) => note.publications[key].status === "pending" || note.publications[key].status === "unknown")
    .map(({ key }) => key)
}

export function NoteForm({ note, data, initialPhone, close, submit, saving, formError }: {
  note?: Note; data: Workspace; initialPhone?: string; close: () => void; submit: Submit; saving: boolean; formError: string
}) {
  const today = dayKey()
  const enabledPlatforms = data.settings?.defaultPlatforms ?? ALL_PLATFORM_KEYS
  const folderInputRef = useRef<HTMLInputElement>(null)
  const continueRef = useRef(false)

  function createBlankDraft(phoneId: string, seriesId: string | null): Draft {
    return {
      phoneId,
      seriesId,
      folderName: "",
      product: "",
      model: "",
      generatedDate: today,
      folderPath: "",
      materialStage: "ready",
      remarks: "",
      publications: newPublications("pending", enabledPlatforms),
    }
  }

  const [draft, setDraft] = useState<Draft>(() => {
    const phoneId = note?.phoneId ?? initialPhone ?? ""
    if (note) {
      return {
        ...note,
        phoneId,
        seriesId: note.seriesId ?? defaultNoteSeries(data.series, phoneId),
        generatedDate: defaultGeneratedDate(note, today),
      }
    }
    return createBlankDraft(phoneId, defaultNoteSeries(data.series, phoneId))
  })
  const selectedPhone = data.phones.find(phone => phone.id === draft.phoneId)
  const series = data.series.filter(folder => folder.phoneId === draft.phoneId ||
    (folder.id === note?.seriesId && note.phoneId === draft.phoneId && folder.id === draft.seriesId))
  const change = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(old => ({ ...old, [key]: value }))
  const changePublication = (key: Platform, patch: Partial<Publication>) =>
    setDraft(old => ({ ...old, publications: { ...old.publications, [key]: { ...old.publications[key], ...patch } } }))

  function autofill(overwriteDate = true) {
    const parsed = parseFolderMetadata(draft.folderName, today)
    if (!parsed.generatedDate && !parsed.product) return
    setDraft(old => ({
      ...old,
      generatedDate: parsed.generatedDate && (overwriteDate || !old.generatedDate || old.generatedDate === today)
        ? parsed.generatedDate
        : old.generatedDate,
      product: old.product || parsed.product,
    }))
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const keepOpen = !note && continueRef.current
    continueRef.current = false
    const ok = await submit(
      { action: "saveNote", note: note ? { ...draft, id: note.id, revision: note.revision } : draft },
      note ? "已更新笔记" : keepOpen ? "已保存，可继续新增下一条" : "已新增笔记",
      { keepOpen },
    )
    if (ok && keepOpen) {
      setDraft(old => createBlankDraft(old.phoneId, old.seriesId))
      window.setTimeout(() => folderInputRef.current?.focus(), 0)
    }
  }

  return <Dialog title={note ? "编辑笔记" : "新增待发布笔记"} description="输入「MM-DD-产品名」后失焦自动提取日期与产品名。平台默认按全局发布规则初始化。" close={close} error={formError}>
    <form onSubmit={event => { void handleSubmit(event) }}>
      <div className="dialog-body">
        <div className="form-grid">
          <label>手机编号 <span className="required">*</span><select value={draft.phoneId} required onChange={e => {
            const phoneId = e.target.value
            setDraft(old => {
              const sameSeries = data.series.some(folder => folder.id === old.seriesId && folder.phoneId === phoneId)
              return {
                ...old, phoneId,
                seriesId: sameSeries ? old.seriesId : defaultNoteSeries(data.series, phoneId),
              }
            })
          }}>
            <option value="">选择手机</option>{data.phones.map(phone => <option key={phone.id} value={phone.id}>{phone.id} · {phone.account} · {phone.positioning}</option>)}
          </select></label>
          <label>系列文件夹<select value={draft.seriesId ?? ""} onChange={e => change("seriesId", e.target.value || null)}>
            <option value="">{series.length ? "选择系列（可选）" : "无已配置的系列"}</option>
            {series.map(folder => <option key={folder.id} value={folder.id}>{folder.name}{folder.phoneId !== draft.phoneId ? "（当前归属 " + folder.phoneId + " 号）" : ""}</option>)}
          </select></label>
          {selectedPhone && <div className="field-hint full">内容定位 · {selectedPhone.positioning}</div>}
          <label className="full">笔记文件夹名称 <span className="required">*</span>
            <input ref={folderInputRef} required maxLength={250} placeholder="例如 12-09-大黑牛床（失焦自动提取日期和产品名）"
              value={draft.folderName} onChange={e => change("folderName", e.target.value)}
              onBlur={() => autofill(false)} />
          </label>
          <label>产品名称<input maxLength={160} value={draft.product} onChange={e => change("product", e.target.value)} /></label>
          <label>产品型号<input maxLength={100} value={draft.model} onChange={e => change("model", e.target.value)} /></label>
          <div><label>图文生成日期<input type="date" max={today} value={draft.generatedDate ?? ""} onChange={e => change("generatedDate", e.target.value || null)} /></label>
            {/^(\d{1,2})-(\d{1,2})[-\s_]*(.+)$/.test(draft.folderName.trim()) && <button type="button" className="text-button field-action" onClick={() => autofill(true)}>重新从文件夹名提取</button>}
          </div>
          <label>素材状态<select value={draft.materialStage} onChange={e => change("materialStage", e.target.value as Draft["materialStage"])}>
            {Object.entries(materialStages).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label className="full">本地文件夹路径<input maxLength={1800} value={draft.folderPath} onChange={e => change("folderPath", e.target.value)} placeholder={draft.folderName ? folderPath({ ...draft, folderPath: "" }, data.series) || "粘贴 Windows 完整文件夹路径" : "可根据系列根目录自动拼接"} /></label>
        </div>
        <div className="form-divider"><h3>五平台发布状态</h3><p>已发布但日期未知时，日期可留空。</p></div>
        <div className="platform-form">
          {platforms.map(({ key, label }) => {
            const publication = draft.publications[key]
            return <div className="platform-row" key={key}>
              <span className="platform-name">{label}</span>
              <select aria-label={label + "发布状态"} value={publication.status} onChange={e => {
                const status = e.target.value as Publication["status"]
                changePublication(key, { status, date: status === "published" ? publication.date : null })
              }}>
                {Object.entries(publicationStages).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
              <input type="date" aria-label={label + "实际发布日期"} min={draft.generatedDate ?? undefined} max={today} disabled={publication.status !== "published"} value={publication.date ?? ""} onChange={e => changePublication(key, { date: e.target.value || null })} />
            </div>
          })}
        </div>
        <label className="remarks">备注<textarea maxLength={3000} rows={2} value={draft.remarks} onChange={e => change("remarks", e.target.value)} /></label>
      </div>
      <Actions
        close={close}
        saving={saving}
        text={note ? "保存修改" : "保存笔记"}
        extra={!note && (
          <button type="submit" className="button secondary" disabled={saving} onClick={() => { continueRef.current = true }}>
            <Plus size={15} />保存并继续新增
          </button>
        )}
      />
    </form>
  </Dialog>
}

export function ReleaseForm({ note, notes, phones, close, submit, saving, formError }: {
  note?: Note; notes: Note[]; phones: Phone[]; close: () => void; submit: Submit; saving: boolean; formError: string
}) {
  const [id, setId] = useState(note?.id ?? "")
  const [selected, setSelected] = useState<Platform[]>(() => pendingPlatformsFor(note))
  const [skipRest, setSkipRest] = useState(false)
  const today = dayKey()
  const [date, setDate] = useState(today)
  const active = notes.find(item => item.id === id)
  const [error, setError] = useState("")

  // 将待发布且素材就绪的笔记排在前面，方便登记
  const orderedNotes = [...notes].sort((a, b) => {
    const rank = (item: Note) => {
      if (isPending(item) && item.materialStage === "ready") return 0
      if (isPending(item)) return 1
      return 2
    }
    return rank(a) - rank(b)
  })

  const activePendingPlatforms = pendingPlatformsFor(active)
  const remainingUnselectedPending = activePendingPlatforms.filter(key => !selected.includes(key))

  function selectNote(nextId: string) {
    setId(nextId)
    setError("")
    const found = notes.find(item => item.id === nextId)
    setSelected(pendingPlatformsFor(found))
    setSkipRest(false)
  }

  function register(event: FormEvent) {
    event.preventDefault()
    if (!active || !selected.length) {
      setError("请选择一条笔记和至少一个平台。")
      return
    }
    if (selected.some(key => active.publications[key].date && active.publications[key].date !== date) &&
      !window.confirm("所选平台已有实际发布日期。要用所选日期覆盖吗？")) return
    const publications = { ...active.publications }
    for (const key of selected) publications[key] = { status: "published", date }
    if (skipRest) {
      for (const key of remainingUnselectedPending) {
        publications[key] = { status: "skipped", date: null }
      }
    }
    void submit({ action: "saveNote", note: { ...active, publications } }, "已登记实际发布日期")
  }

  return <Dialog title="登记发布" description="选择笔记后自动勾选待发平台，可按当天或补录历史实际发布日期。" close={close} error={formError}>
    <form onSubmit={register}>
      <div className="dialog-body release-form">
        <label>笔记<select value={id} onChange={e => selectNote(e.target.value)} required>
          <option value="">选择一条笔记</option>{orderedNotes.map(item =>
            <option value={item.id} key={item.id}>
              {item.phoneId} · {item.folderName}（{materialStages[item.materialStage]}{isPending(item) ? " · 待发" : " · 已完成"}）
            </option>,
          )}
        </select></label>
        {active && <div className="field-hint">{phones.find(phone => phone.id === active.phoneId)?.account} · 生成日期 {active.generatedDate ?? "未登记"}</div>}
        <label>实际发布日期<input type="date" value={date} required max={today} min={active?.generatedDate ?? undefined} onChange={e => setDate(e.target.value)} /></label>
        <fieldset>
          <div className="fieldset-head">
            <legend>本次发布平台</legend>
            {active && <div className="quick-select-links">
              <button type="button" className="text-button" onClick={() => setSelected(activePendingPlatforms)}>仅选待发({activePendingPlatforms.length})</button>
              <button type="button" className="text-button" onClick={() => setSelected([...ALL_PLATFORM_KEYS])}>全选</button>
              <button type="button" className="text-button" onClick={() => setSelected([])}>清空</button>
            </div>}
          </div>
          <div className="check-grid">{platforms.map(({ key, label }) => {
            const pub = active?.publications[key]
            const statusText = pub?.status === "published"
              ? (pub.date ?? "已发布")
              : pub ? publicationStages[pub.status] : ""
            return <label key={key} className={(selected.includes(key) ? "checked " : "") + (pub?.status === "published" ? "is-published" : "")}>
              <input type="checkbox" checked={selected.includes(key)} onChange={e => {
                setSelected(old => e.target.checked ? [...old, key] : old.filter(value => value !== key))
                setError("")
              }} />
              <span>{label}{statusText && <small>{statusText}</small>}</span>
            </label>
          })}</div>
        </fieldset>
        {active && remainingUnselectedPending.length > 0 && (
          <label className="inline-check skip-rest-check">
            <input type="checkbox" checked={skipRest} onChange={e => setSkipRest(e.target.checked)} />
            其余未勾选的待发平台（{remainingUnselectedPending.map(k => platforms.find(p => p.key === k)?.label).join("、")}）自动标为「不适用」
          </label>
        )}
        {error && <p className="inline-error" role="alert">{error}</p>}
      </div>
      <Actions close={close} saving={saving} text="确认登记" icon={<CalendarCheck size={16} />} />
    </form>
  </Dialog>
}

type ParsedBatchRow = {
  key: string
  folderName: string
  folderPath: string
  phoneId: string
  seriesId: string | null
  seriesName: string
  generatedDate: string | null
  product: string
  autoMatched: boolean
}

/** 将粘贴的一行文件夹名或完整本地路径解析为待创建笔记预览行 */
function parseBatchLine(
  line: string,
  index: number,
  seriesList: Series[],
  fallbackPhoneId: string,
  fallbackSeriesId: string | null,
  today: string,
): ParsedBatchRow | null {
  const cleaned = line.trim().replace(/^["']|["']$/g, "")
  if (!cleaned) return null
  const normalized = cleaned.replace(/[\\/]+$/, "")
  const segments = normalized.split(/[\\/]/).filter(Boolean)
  const folderName = segments.at(-1) ?? ""
  if (!folderName || /^[.]{1,2}$/.test(folderName)) return null

  const isPath = segments.length > 1 || /^[A-Za-z]:/.test(normalized)
  const parentSegments = segments.slice(0, -1)

  // 优先根据完整路径前缀或父目录名匹配已有系列
  let matchedSeries: Series | undefined
  if (isPath) {
    const lowerNorm = normalized.toLocaleLowerCase()
    matchedSeries = seriesList.find(s => {
      if (s.path) {
        const p = s.path.replace(/[\\/]+$/, "").toLocaleLowerCase()
        if (lowerNorm.startsWith(p + "\\") || lowerNorm.startsWith(p + "/")) return true
      }
      return parentSegments.some(seg => seg.toLocaleLowerCase() === s.name.toLocaleLowerCase())
    })
  }

  const chosenSeries = matchedSeries ?? (fallbackSeriesId ? seriesList.find(s => s.id === fallbackSeriesId) : undefined)
  const phoneId = chosenSeries?.phoneId ?? fallbackPhoneId
  const meta = parseFolderMetadata(folderName, today)

  return {
    key: `${index}-${folderName}`,
    folderName,
    folderPath: isPath ? normalized : "",
    phoneId,
    seriesId: chosenSeries?.id ?? null,
    seriesName: chosenSeries?.name ?? "",
    generatedDate: meta.generatedDate ?? today,
    product: meta.product,
    autoMatched: Boolean(matchedSeries),
  }
}

export function BatchImportForm({ data, initialPhone, close, submit, saving, formError }: {
  data: Workspace; initialPhone?: string; close: () => void; submit: Submit; saving: boolean; formError: string
}) {
  const today = dayKey()
  const enabledPlatforms = data.settings?.defaultPlatforms ?? ALL_PLATFORM_KEYS
  const [phoneId, setPhoneId] = useState(initialPhone ?? "")
  const [seriesId, setSeriesId] = useState<string>(() => (initialPhone ? defaultNoteSeries(data.series, initialPhone) ?? "" : ""))
  const [materialStage, setMaterialStage] = useState<Draft["materialStage"]>("ready")
  const [text, setText] = useState("")
  const [localError, setLocalError] = useState("")

  const phoneSeries = data.series.filter(folder => !phoneId || folder.phoneId === phoneId)

  const rows = useMemo(() => {
    return text.split(/\r?\n/)
      .map((line, index) => parseBatchLine(line, index, data.series, phoneId, seriesId || null, today))
      .filter((row): row is ParsedBatchRow => row !== null)
  }, [text, data.series, phoneId, seriesId, today])

  const missingPhoneCount = rows.filter(row => !row.phoneId).length

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!rows.length) {
      setLocalError("请先粘贴至少一条笔记文件夹名称或完整路径。")
      return
    }
    if (missingPhoneCount > 0) {
      setLocalError(`有 ${missingPhoneCount} 条笔记未能自动识别归属手机，请在上方选择默认手机。`)
      return
    }
    setLocalError("")
    const notes: Draft[] = rows.map(row => ({
      phoneId: row.phoneId,
      seriesId: row.seriesId,
      folderName: row.folderName,
      product: row.product,
      model: "",
      generatedDate: row.generatedDate,
      folderPath: row.folderPath,
      materialStage,
      remarks: "",
      publications: newPublications("pending", enabledPlatforms),
    }))
    void submit({ action: "batchCreateNotes", notes }, `已批量导入 ${notes.length} 条待发布笔记`)
  }

  return <Dialog wide title="批量导入待发布笔记"
    description={"每行粘贴一个文件夹名（如 12-09-大黑牛床）或完整路径（如 Z:\\整案家具智能交付\\01.网红时尚A系列\\12-09-海盐沙发），自动提取日期、产品名并匹配系列归属手机。"}
    close={close} error={formError || localError}>
    <form onSubmit={handleSubmit}>
      <div className="dialog-body batch-form">
        <div className="batch-defaults">
          <label>默认手机
            <select value={phoneId} onChange={e => {
              const nextPhone = e.target.value
              setPhoneId(nextPhone)
              setSeriesId(nextPhone ? defaultNoteSeries(data.series, nextPhone) ?? "" : "")
              setLocalError("")
            }}>
              <option value="">按路径自动识别 / 手动选择</option>
              {data.phones.map(phone => <option key={phone.id} value={phone.id}>{phone.id} · {phone.account}</option>)}
            </select>
          </label>
          <label>默认系列（可选）
            <select value={seriesId} onChange={e => {
              const nextSeriesId = e.target.value
              setSeriesId(nextSeriesId)
              const found = data.series.find(s => s.id === nextSeriesId)
              if (found && found.phoneId !== phoneId) setPhoneId(found.phoneId)
              setLocalError("")
            }}>
              <option value="">不指定系列</option>
              {phoneSeries.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
            </select>
          </label>
          <label>默认素材状态
            <select value={materialStage} onChange={e => setMaterialStage(e.target.value as Draft["materialStage"])}>
              <option value="ready">素材就绪</option>
              <option value="preparing">制作中</option>
            </select>
          </label>
        </div>

        <label>粘贴多行文件夹名或路径（单次最多 200 条）
          <textarea rows={5} value={text} onChange={e => { setText(e.target.value); setLocalError("") }}
            placeholder={"12-11-云朵沙发\n12-11-奶油茶几\nZ:\\整案家具智能交付\\01.网红时尚A系列\\12-11-极简休闲椅"} />
        </label>

        {rows.length > 0 && (
          <div className="batch-preview">
            <div className="batch-preview-head">
              <strong>解析预览（共 {rows.length} 条）</strong>
              {missingPhoneCount > 0
                ? <span className="batch-warn">有 {missingPhoneCount} 条缺少手机归属</span>
                : <span className="batch-ok">全部就绪 · 按默认平台（{enabledPlatforms.map(k => platforms.find(p => p.key === k)?.short).join("/")}）创建</span>}
            </div>
            <div className="batch-preview-scroll">
              <table className="batch-preview-table">
                <thead>
                  <tr><th>文件夹名称</th><th>归属手机 / 系列</th><th>生成日期</th><th>产品名</th></tr>
                </thead>
                <tbody>
                  {rows.slice(0, 50).map(row => {
                    const phone = data.phones.find(p => p.id === row.phoneId)
                    return <tr key={row.key} className={!row.phoneId ? "row-warn" : undefined}>
                      <td><strong>{row.folderName}</strong></td>
                      <td>
                        {row.phoneId
                          ? <span>{row.phoneId} · {phone?.account}{row.seriesName ? ` / ${row.seriesName}` : ""}{row.autoMatched ? "（自动匹配）" : ""}</span>
                          : <span className="batch-warn">未指定手机</span>}
                      </td>
                      <td className="record-date">{row.generatedDate ?? "—"}</td>
                      <td>{row.product || "—"}</td>
                    </tr>
                  })}
                </tbody>
              </table>
              {rows.length > 50 && <p className="field-hint batch-more">仅预览前 50 条，提交时将导入全部 {rows.length} 条。</p>}
            </div>
          </div>
        )}
      </div>
      <Actions close={close} saving={saving} text={rows.length ? `批量导入 ${rows.length} 条` : "批量导入"} icon={<ListPlus size={16} />} />
    </form>
  </Dialog>
}

type SettingsFormProps = { close: () => void; submit: Submit; saving: boolean; formError: string }
const intervalPresets = [2, 3, 4, 5, 7]

export function PhoneSettingsForm({ phone, defaultIntervalDays, close, submit, saving, formError }: SettingsFormProps & {
  phone: Phone; defaultIntervalDays: number
}) {
  const [value, setValue] = useState(phone)
  const [intervalInput, setIntervalInput] = useState(phone.intervalDays ? String(phone.intervalDays) : "")

  return <Dialog title={`编辑 ${phone.id} 号手机`} description="可在此修改账号资料，或为这台手机单独设定发布间隔天数。" close={close} error={formError}>
    <form onSubmit={event => {
      event.preventDefault()
      const parsed = intervalInput.trim() === "" ? null : Number(intervalInput)
      void submit({ action: "savePhone", phone: { ...value, intervalDays: parsed } }, "已保存手机资料")
    }}>
      <div className="dialog-body form-grid">
        <label>账号名称<input required maxLength={100} value={value.account} onChange={e => setValue({ ...value, account: e.target.value })} /></label>
        <label>内容定位<input required maxLength={200} value={value.positioning} onChange={e => setValue({ ...value, positioning: e.target.value })} /></label>
        <label>手机号<input type="tel" maxLength={40} value={value.phoneNumber} onChange={e => setValue({ ...value, phoneNumber: e.target.value })} /></label>
        <div>
          <label>单独发布间隔（天）
            <input type="number" min={MIN_PUBLISH_INTERVAL} max={MAX_PUBLISH_INTERVAL} step={1}
              placeholder={`跟随全局（每 ${defaultIntervalDays} 天）`}
              value={intervalInput} onChange={e => setIntervalInput(e.target.value)} />
          </label>
          <div className="preset-row">
            <button type="button" className={"preset-pill" + (intervalInput === "" ? " active" : "")} onClick={() => setIntervalInput("")}>跟随全局({defaultIntervalDays}天)</button>
            {intervalPresets.map(days =>
              <button type="button" key={days} className={"preset-pill" + (intervalInput === String(days) ? " active" : "")}
                onClick={() => setIntervalInput(String(days))}>{days}天</button>,
            )}
          </div>
        </div>
      </div>
      <Actions close={close} saving={saving} />
    </form>
  </Dialog>
}

export function IntervalSettingsForm({ settings, customCount, close, submit, saving, formError }: SettingsFormProps & {
  settings: Settings; customCount: number
}) {
  const [days, setDays] = useState(String(settings.defaultIntervalDays))
  const [enabledPlatforms, setEnabledPlatforms] = useState<Platform[]>(
    settings.defaultPlatforms?.length ? settings.defaultPlatforms : [...ALL_PLATFORM_KEYS],
  )
  const [localError, setLocalError] = useState("")

  return <Dialog title="发布规则设置"
    description="配置全局默认发布间隔天数，以及新建/批量导入笔记时的默认启用平台。" close={close} error={formError || localError}>
    <form onSubmit={event => {
      event.preventDefault()
      if (!enabledPlatforms.length) {
        setLocalError("请至少勾选一个默认发布平台。")
        return
      }
      setLocalError("")
      void submit(
        { action: "saveSettings", settings: { defaultIntervalDays: Number(days), defaultPlatforms: enabledPlatforms } },
        `已更新发布规则（每 ${days} 天 · ${enabledPlatforms.length} 个默认平台）`,
      )
    }}>
      <div className="dialog-body release-form">
        <label>全局默认间隔天数（{MIN_PUBLISH_INTERVAL}–{MAX_PUBLISH_INTERVAL} 天）
          <input type="number" required min={MIN_PUBLISH_INTERVAL} max={MAX_PUBLISH_INTERVAL} step={1}
            value={days} onChange={e => setDays(e.target.value)} />
        </label>
        <div className="preset-row">
          {intervalPresets.map(preset =>
            <button type="button" key={preset} className={"preset-pill" + (days === String(preset) ? " active" : "")}
              onClick={() => setDays(String(preset))}>每 {preset} 天</button>,
          )}
        </div>
        <p className="field-hint">
          示例：设为每 {Number(days) || settings.defaultIntervalDays} 天，上次发布后第 {Number(days) || settings.defaultIntervalDays} 天显示「今日可发」，之前显示「还有 X 天」，之后显示「已超期 X 天」。
          {customCount > 0 ? ` 当前有 ${customCount} 台手机使用单独自定义间隔，不会受此影响。` : ""}
        </p>

        <div className="form-divider">
          <h3>新建笔记默认发布平台</h3>
          <p>未勾选的平台在新建/批量导入时将自动标记为「不适用」，避免无效项堆积在待发布列表中。</p>
        </div>
        <div className="check-grid">
          {platforms.map(({ key, label }) => {
            const checked = enabledPlatforms.includes(key)
            return <label key={key} className={checked ? "checked" : ""}>
              <input type="checkbox" checked={checked} onChange={e => {
                setEnabledPlatforms(old => e.target.checked ? [...old, key] : old.filter(v => v !== key))
                setLocalError("")
              }} />
              <span>{label}</span>
            </label>
          })}
        </div>
      </div>
      <Actions close={close} saving={saving} text="保存规则设置" icon={<SlidersHorizontal size={16} />} />
    </form>
  </Dialog>
}

export function SeriesForm({ phones, series, close, submit, saving, formError }: SettingsFormProps & { phones: Phone[]; series?: Series }) {
  const [name, setName] = useState(series?.name ?? "")
  const [phoneId, setPhoneId] = useState(series?.phoneId ?? "")
  const [path, setPath] = useState(series?.path ?? "")
  return <Dialog title={series ? "编辑系列" : "新增系列"} close={close} error={formError}>
    <form onSubmit={event => {
      event.preventDefault()
      if (series) void submit({ action: "saveSeries", series: { id: series.id, name, phoneId, path } }, "已更新系列")
      else void submit({ action: "createSeries", series: { name, phoneId, path } }, "已新增系列")
    }}>
      <div className="dialog-body form-grid">
        <label>系列文件夹名称<input required maxLength={250} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>对应手机<select required value={phoneId} onChange={e => setPhoneId(e.target.value)}>
          <option value="">选择手机</option>
          {phones.map(phone => <option key={phone.id} value={phone.id}>{phone.id} · {phone.account} · {phone.positioning}</option>)}
        </select></label>
        {series && series.phoneId !== phoneId && <p className="field-hint full">该手机可在新增笔记时选择此系列。需要转移历史笔记时，请在笔记记录里单独修改。</p>}
        <label className="full">本地系列根目录<input maxLength={1800} value={path} onChange={e => setPath(e.target.value)} placeholder={series ? undefined : "粘贴 Windows 完整目录路径（可选）"} /><span className="field-hint">用于自动拼接笔记的本地文件夹路径。</span></label>
      </div>
      <Actions close={close} saving={saving} text={series ? "保存修改" : "保存系列"} icon={<FolderOpen size={16} />} />
    </form>
  </Dialog>
}
