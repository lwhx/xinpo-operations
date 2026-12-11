"use client"

import { CalendarCheck, FolderOpen, Save, SlidersHorizontal, X } from "lucide-react"
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import {
  MAX_PUBLISH_INTERVAL, MIN_PUBLISH_INTERVAL, dayKey, folderPath, isPending, materialStages,
  newPublications, platforms, publicationStages, validDate,
  type Draft, type Note, type Phone, type Platform, type Publication, type Series, type Settings, type Workspace,
} from "../lib/workspace"

export type Submit = (payload: Record<string, unknown>, message: string) => Promise<void>

export function Dialog({ title, description, close, children, error }: {
  title: string; description?: string; close: () => void; children: ReactNode; error?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = ref.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return (
    <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onCancel={event => { event.preventDefault(); close() }}>
      <header className="dialog-head">
        <div><h2 id="dialog-title">{title}</h2>{description && <p>{description}</p>}</div>
        <button className="icon-button" aria-label="关闭窗口" onClick={close}><X size={21} /></button>
      </header>
      {error && <div className="dialog-error" role="alert">{error}</div>}
      {children}
    </dialog>
  )
}

function Actions({ close, saving, text = "保存", icon = <Save size={16} /> }: {
  close: () => void; saving: boolean; text?: string; icon?: ReactNode
}) {
  return <footer className="dialog-actions">
    <button type="button" className="button secondary" onClick={close} disabled={saving}>取消</button>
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

export function NoteForm({ note, data, initialPhone, close, submit, saving, formError }: {
  note?: Note; data: Workspace; initialPhone?: string; close: () => void; submit: Submit; saving: boolean; formError: string
}) {
  const today = dayKey()
  const [draft, setDraft] = useState<Draft>(() => {
    const phoneId = note?.phoneId ?? initialPhone ?? ""
    const existing = note ?? {
      folderName: "", product: "", model: "", folderPath: "",
      materialStage: "ready", remarks: "", publications: newPublications(),
    }
    return {
      ...existing,
      phoneId,
      seriesId: note?.seriesId ?? defaultNoteSeries(data.series, phoneId),
      generatedDate: defaultGeneratedDate(note, today),
    }
  })
  const selectedPhone = data.phones.find(phone => phone.id === draft.phoneId)
  const series = data.series.filter(folder => folder.phoneId === draft.phoneId ||
    (folder.id === note?.seriesId && note.phoneId === draft.phoneId && folder.id === draft.seriesId))
  const change = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(old => ({ ...old, [key]: value }))
  const changePublication = (key: Platform, patch: Partial<Publication>) =>
    setDraft(old => ({ ...old, publications: { ...old.publications, [key]: { ...old.publications[key], ...patch } } }))

  function autofill() {
    const parts = draft.folderName.match(/^(\d{2})-(\d{2})[-\s]*(.+)$/)
    if (!parts) return
    const currentYear = today.slice(0, 4)
    let candidate = currentYear + "-" + parts[1] + "-" + parts[2]
    if (candidate > today) candidate = (Number(currentYear) - 1) + candidate.slice(4)
    if (validDate(candidate)) {
      setDraft(old => ({ ...old, generatedDate: candidate, product: old.product || parts[3].trim() }))
    }
  }

  return <Dialog title={note ? "编辑笔记" : "新增待发布笔记"} description="生成日期可手动修改或从文件夹名提取。每个平台的实际发布日期单独登记。" close={close} error={formError}>
    <form onSubmit={event => {
      event.preventDefault()
      void submit({ action: "saveNote", note: note ? { ...draft, id: note.id, revision: note.revision } : draft }, note ? "已更新笔记" : "已新增笔记")
    }}>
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
          <label className="full">笔记文件夹名称 <span className="required">*</span><input required maxLength={250} placeholder="例如 12-09-大黑牛床" value={draft.folderName} onChange={e => change("folderName", e.target.value)} /></label>
          <label>产品名称<input maxLength={160} value={draft.product} onChange={e => change("product", e.target.value)} /></label>
          <label>产品型号<input maxLength={100} value={draft.model} onChange={e => change("model", e.target.value)} /></label>
          <div><label>图文生成日期<input type="date" max={today} value={draft.generatedDate ?? ""} onChange={e => change("generatedDate", e.target.value || null)} /></label>
            {/^(\d{2})-(\d{2})[-\s]*(.+)$/.test(draft.folderName) && <button type="button" className="text-button field-action" onClick={autofill}>从文件夹名提取日期</button>}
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
      <Actions close={close} saving={saving} text={note ? "保存修改" : "保存笔记"} />
    </form>
  </Dialog>
}

export function ReleaseForm({ note, notes, phones, close, submit, saving, formError }: {
  note?: Note; notes: Note[]; phones: Phone[]; close: () => void; submit: Submit; saving: boolean; formError: string
}) {
  const [id, setId] = useState(note?.id ?? "")
  const [selected, setSelected] = useState<Platform[]>(["xiaohongshu"])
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
    void submit({ action: "saveNote", note: { ...active, publications } }, "已登记实际发布日期")
  }
  return <Dialog title="登记发布" description="可以选今天，也可以补录过去的实际发布日期。" close={close} error={formError}>
    <form onSubmit={register}>
      <div className="dialog-body release-form">
        <label>笔记<select value={id} onChange={e => { setId(e.target.value); setError("") }} required>
          <option value="">选择一条笔记</option>{orderedNotes.map(item =>
            <option value={item.id} key={item.id}>
              {item.phoneId} · {item.folderName}（{materialStages[item.materialStage]}{isPending(item) ? " · 待发" : ""}）
            </option>,
          )}
        </select></label>
        {active && <div className="field-hint">{phones.find(phone => phone.id === active.phoneId)?.account} · 生成日期 {active.generatedDate ?? "未登记"}</div>}
        <label>实际发布日期<input type="date" value={date} required max={today} min={active?.generatedDate ?? undefined} onChange={e => setDate(e.target.value)} /></label>
        <fieldset><legend>本次发布平台</legend>
          <div className="check-grid">{platforms.map(({ key, label }) => <label key={key} className={selected.includes(key) ? "checked" : ""}>
            <input type="checkbox" checked={selected.includes(key)} onChange={e => {
              setSelected(old => e.target.checked ? [...old, key] : old.filter(value => value !== key))
              setError("")
            }} />
            <span>{label}{active?.publications[key].date && <small>{active.publications[key].date}</small>}</span>
          </label>)}</div>
        </fieldset>
        {error && <p className="inline-error" role="alert">{error}</p>}
      </div>
      <Actions close={close} saving={saving} text="确认登记" icon={<CalendarCheck size={16} />} />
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
  return <Dialog title="设置全局发布间隔"
    description="控制所有未单独设置的手机「距离下次发还有几天」的计算标准。" close={close} error={formError}>
    <form onSubmit={event => {
      event.preventDefault()
      void submit({ action: "saveSettings", settings: { defaultIntervalDays: Number(days) } }, `已将全局发布间隔更新为每 ${days} 天`)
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
      </div>
      <Actions close={close} saving={saving} text="保存间隔设置" icon={<SlidersHorizontal size={16} />} />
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
