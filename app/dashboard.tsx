"use client"

import {
  CalendarDays, Check, CheckCircle2, ChevronRight, Cloud, Database, Download, FileJson, FolderOpen,
  Layers3, LayoutDashboard, Menu, NotebookPen, Plus, RefreshCw, Search, Send, ShieldCheck,
  Smartphone, Trash2, Upload, X,
} from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import {
  DEFAULT_PUBLISH_INTERVAL, dayKey, folderPath, isPending, isPublished, lastRelease,
  materialStages, platforms, publicationStages, publishCycles,
  type Backup, type Note, type Phone, type Series, type Workspace,
} from "../lib/workspace"
import {
  Dialog, IntervalSettingsForm, NoteForm, PhoneSettingsForm, ReleaseForm, SeriesForm, type Submit,
} from "./forms"
import { CalendarView, Dashboard, NotesTable, PhonesView, SeriesView } from "./views"

const pages = [
  { id: "overview", label: "运营总览", icon: LayoutDashboard, title: "运营总览", description: "查看每台手机上次发了什么、距下次发布天数，以及下次笔记是否已就绪。" },
  { id: "pending", label: "待发布笔记", icon: Layers3, title: "待发布笔记", description: "查看还有哪些笔记没发，区分「素材就绪」与「制作中」，随时登记发布。" },
  { id: "published", label: "已发布笔记", icon: CheckCircle2, title: "已发布笔记", description: "查看已经发过的笔记，按最近实际发布日期倒序排列。" },
  { id: "notes", label: "全部笔记", icon: NotebookPen, title: "全部笔记", description: "从图文生成到五平台发布，完整查看与检索每条笔记记录。" },
  { id: "calendar", label: "发布日历", icon: CalendarDays, title: "发布日历", description: "按日期查看实际发布、自定义间隔推算的建议发布日和图文生成记录。" },
  { id: "phones", label: "手机与账号", icon: Smartphone, title: "手机与账号", description: "管理 13 台手机的上次发布、倒计时、素材就绪状态与自定义发布间隔。" },
  { id: "folders", label: "系列文件夹", icon: FolderOpen, title: "系列文件夹", description: "按手机管理系列文件夹和本地目录路径。" },
  { id: "backup", label: "数据备份", icon: Database, title: "数据备份", description: "下载完整备份、导出发布明细，或恢复已有记录。" },
] as const
type Page = typeof pages[number]["id"]
type Modal = { type: "note"; note?: Note; phoneId?: string }
  | { type: "release" | "delete"; note?: Note }
  | { type: "phone"; phone: Phone }
  | { type: "settings" }
  | { type: "series"; series?: Series }
  | { type: "deleteSeries"; series: Series }
  | { type: "import"; backup: Backup; name: string }

const blank: Workspace = { phones: [], series: [], notes: [], settings: { defaultIntervalDays: DEFAULT_PUBLISH_INTERVAL } }
const emptyFilters = { keyword: "", phone: "", series: "", material: "", platform: "", status: "" }

async function api<T>(payload?: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/workspace", payload ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  } : { cache: "no-store" })
  const result: unknown = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = (result as { error?: string } | null)?.error
    throw new Error(error ?? "暂时无法连接数据库，请刷新重试。")
  }
  return result as T
}

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function csvCell(value: string) {
  const safe = /^[\t\r\n]|^\s*[=+@-]/.test(value) ? "'" + value : value
  return '"' + safe.replaceAll('"', '""') + '"'
}

function pathFor(note: Note, data: Workspace) { return folderPath(note, data.series) }

function recordsCsv(data: Workspace) {
  const header = ["手机编号", "账号", "内容定位", "系列", "笔记文件夹", "产品", "型号", "生成日期", "最近实际发布日期", "素材状态", "本地文件夹路径", ...platforms.flatMap(({ label }) => [label + "状态", label + "实际发布日期"]), "备注"]
  const rows = data.notes.map(note => {
    const phone = data.phones.find(phone => phone.id === note.phoneId)
    const series = data.series.find(series => series.id === note.seriesId)
    return [note.phoneId, phone?.account ?? "", phone?.positioning ?? "", series?.name ?? "", note.folderName,
      note.product, note.model, note.generatedDate ?? "", lastRelease(note) ?? "", materialStages[note.materialStage],
      pathFor(note, data), ...platforms.flatMap(({ key }) => [publicationStages[note.publications[key].status], note.publications[key].date ?? ""]), note.remarks]
  })
  return "\uFEFF" + [header, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n")
}

function currentPage(): Page {
  const id = typeof window === "undefined" ? "" : window.location.hash.slice(1)
  return pages.find(page => page.id === id)?.id ?? "overview"
}

export default function Page() {
  const [page, setPage] = useState<Page>("overview")
  const [data, setData] = useState<Workspace>(blank)
  const [loading, setLoading] = useState(true)
  const [connectionError, setConnectionError] = useState("")
  const [formError, setFormError] = useState("")
  const [notification, setNotification] = useState("")
  const [menu, setMenu] = useState(false)
  const [modal, setModal] = useState<Modal | null>(null)
  const [saving, setSaving] = useState(false)
  const [includeSettings, setIncludeSettings] = useState(false)
  const [filters, setFilters] = useState(emptyFilters)
  const [today, setToday] = useState(dayKey)
  const fileInput = useRef<HTMLInputElement>(null)
  const requestNumber = useRef(0)
  const mutationActive = useRef(false)
  const active = pages.find(item => item.id === page)!
  const defaultIntervalDays = data.settings?.defaultIntervalDays ?? DEFAULT_PUBLISH_INTERVAL
  const cycles = publishCycles(data.phones, data.notes, today, defaultIntervalDays)
  const pendingCount = data.notes.filter(isPending).length
  const publishedCount = data.notes.filter(isPublished).length
  const customIntervalCount = data.phones.filter(phone => phone.intervalDays !== null).length

  const load = useCallback(async (showLoading = true) => {
    const request = ++requestNumber.current
    if (showLoading) setLoading(true)
    try {
      const next = await api<Workspace>()
      if (request === requestNumber.current) {
        setData({ ...next, settings: next.settings ?? { defaultIntervalDays: DEFAULT_PUBLISH_INTERVAL } })
        setConnectionError("")
      }
    } catch (error) {
      if (request === requestNumber.current) setConnectionError((error as Error).message)
    } finally {
      if (request === requestNumber.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    const navigate = () => { setPage(currentPage()); setMenu(false) }
    navigate()
    window.addEventListener("hashchange", navigate)
    const timer = window.setInterval(() => setToday(dayKey()), 30000)
    return () => { window.removeEventListener("hashchange", navigate); window.clearInterval(timer) }
  }, [load])

  useEffect(() => {
    if (!notification) return
    const timeout = window.setTimeout(() => setNotification(""), 4200)
    return () => window.clearTimeout(timeout)
  }, [notification])

  function go(next: Page, values = emptyFilters) {
    setPage(next)
    setFilters(values)
    setMenu(false)
    if (window.location.hash !== "#" + next) window.location.hash = next
    window.scrollTo({ top: 0, behavior: "instant" })
  }

  function open(value: Modal) {
    setFormError("")
    setIncludeSettings(false)
    setModal(value)
  }

  function close() {
    if (mutationActive.current) return
    setFormError("")
    setModal(null)
  }

  const submit: Submit = async (payload, message) => {
    if (mutationActive.current) return
    mutationActive.current = true
    setSaving(true)
    setFormError("")
    try {
      const result = await api<{ added?: number; skipped?: number; seriesAdded?: number }>(payload)
      setModal(null)
      setNotification(payload.action === "import"
        ? `已导入 ${result.seriesAdded} 个系列和 ${result.added} 条笔记，跳过 ${result.skipped} 条已有笔记。`
        : message)
      await load(false)
    } catch (error) {
      if (payload.action === "reorderSeries") {
        setNotification((error as Error).message)
        await load(false)
      } else {
        setFormError((error as Error).message)
      }
    } finally {
      mutationActive.current = false
      setSaving(false)
    }
  }

  function moveSeries(id: string, index: number) {
    const previous = data.series.map(folder => folder.id)
    const from = previous.indexOf(id)
    if (from < 0 || from === index || index < 0 || index >= previous.length) return
    const order = [...previous]
    order.splice(from, 1)
    order.splice(index, 0, id)
    void submit({ action: "reorderSeries", previous, order }, "已保存系列顺序")
  }

  async function copy(path: string) {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(path)
      else {
        const area = document.createElement("textarea")
        area.value = path
        area.style.position = "fixed"
        area.style.opacity = "0"
        document.body.appendChild(area)
        area.select()
        const copied = document.execCommand("copy")
        area.remove()
        if (!copied) throw new Error("copy failed")
      }
      setNotification("路径已复制，可粘贴到 Windows 资源管理器")
    } catch {
      window.prompt("请手动复制本地路径", path)
    }
  }

  function exportBackup() {
    const backup: Backup = { ...data, format: "xinpo-content-ops", version: 1, exportedAt: new Date().toISOString() }
    download("鑫泊庄园_备份_" + today + ".json", JSON.stringify(backup, null, 2), "application/json;charset=utf-8")
    setNotification("备份已导出")
  }

  async function importFile(file?: File) {
    if (!file) return
    try {
      if (file.size > 7_990_000) throw new Error("文件超过单次导入大小上限。")
      const backup = JSON.parse((await file.text()).replace(/^\uFEFF/, "")) as Backup
      if (backup.format !== "xinpo-content-ops" || backup.version !== 1 ||
          !Array.isArray(backup.notes) || !Array.isArray(backup.phones) || !Array.isArray(backup.series)) {
        throw new Error("请选择本系统导出的 JSON 备份。")
      }
      open({ type: "import", backup, name: file.name })
    } catch (error) {
      setNotification(error instanceof SyntaxError ? "无法读取 JSON 备份，请检查文件。" : (error as Error).message)
    }
  }

  const actions = {
    edit: (note: Note) => open({ type: "note", note }),
    release: (note: Note) => open({ type: "release", note }),
    remove: (note: Note) => open({ type: "delete", note }),
    copy,
  }

  const isNotesListPage = page === "notes" || page === "pending" || page === "published"
  const keyword = filters.keyword.trim().toLocaleLowerCase()
  const filtered = data.notes.filter(note => {
    if (page === "pending" && !isPending(note)) return false
    if (page === "published" && !isPublished(note)) return false
    if (filters.phone && note.phoneId !== filters.phone) return false
    if (filters.series && note.seriesId !== filters.series) return false
    if (filters.material && note.materialStage !== filters.material) return false
    const relevant = platforms.filter(platform => !filters.platform || platform.key === filters.platform)
    if (filters.status && !relevant.some(platform => note.publications[platform.key].status === filters.status)) return false
    if (page === "pending" && filters.platform && !filters.status && !relevant.some(({ key }) => ["pending", "unknown"].includes(note.publications[key].status))) return false
    if (page === "published" && filters.platform && !filters.status && !relevant.some(({ key }) => note.publications[key].status === "published")) return false
    if (!keyword) return true
    const phone = data.phones.find(item => item.id === note.phoneId)
    return [note.folderName, note.product, note.model, note.phoneId, phone?.account, phone?.positioning, note.remarks,
      data.series.find(item => item.id === note.seriesId)?.name, pathFor(note, data), note.generatedDate, lastRelease(note)]
      .some(value => value?.toLocaleLowerCase().includes(keyword))
  })

  // 待发布优先展示「素材就绪」；已发布按最近实际发布日期倒序
  const sortedNotes = page === "published"
    ? [...filtered].sort((a, b) => (lastRelease(b) ?? "").localeCompare(lastRelease(a) ?? "") || b.updatedAt.localeCompare(a.updatedAt))
    : page === "pending"
      ? [...filtered].sort((a, b) => {
          const rank = (stage: Note["materialStage"]) => stage === "ready" ? 0 : 1
          return rank(a.materialStage) - rank(b.materialStage)
        })
      : filtered

  const connected = !loading && !connectionError
  const dateLabel = new Intl.DateTimeFormat("zh-CN", { timeZone: "UTC", month: "long", day: "numeric", weekday: "short" }).format(new Date(today + "T00:00:00Z"))
  const navBadge = (id: Page) => id === "pending" ? pendingCount : id === "published" ? publishedCount : null

  return <div className="shell">
    {menu && <button className="nav-overlay" onClick={() => setMenu(false)} aria-label="关闭菜单" />}
    <aside className={"sidebar " + (menu ? "nav-open" : "")}>
      <button className="brand" onClick={() => go("overview")}>
        <span className="brand-mark"><LayoutDashboard size={23} strokeWidth={1.8} /></span>
        <span><strong>鑫泊庄园</strong><small>图文运营管理中心</small></span>
      </button>
      <nav aria-label="主导航">
        <div className="nav-group">内容运营</div>
        {pages.slice(0, 5).map(({ id, label, icon: Icon }) => {
          const count = navBadge(id)
          return <button key={id} aria-current={page === id ? "page" : undefined} className={page === id ? "nav-item active" : "nav-item"} onClick={() => go(id)}>
            <Icon size={18} />
            <span className="nav-label">{label}</span>
            {count !== null && <span className="nav-badge">{count}</span>}
          </button>
        })}
        <div className="nav-group">工作区管理</div>
        {pages.slice(5).map(({ id, label, icon: Icon }) => <button key={id} aria-current={page === id ? "page" : undefined} className={page === id ? "nav-item active" : "nav-item"} onClick={() => go(id)}><Icon size={18} /><span className="nav-label">{label}</span></button>)}
      </nav>
      <div className="nav-footer"><ShieldCheck size={19} /><div><strong>私密工作区</strong><small><i className={connected ? "connected" : ""} />{connected ? "云端数据库已连接" : connectionError ? "云端连接异常" : "正在连接数据库"}</small></div></div>
    </aside>

    <div className="app-main">
      <header className="topbar"><div className="breadcrumb"><button className="icon-button mobile-menu" aria-label="打开菜单" onClick={() => setMenu(!menu)}>{menu ? <X size={23} /> : <Menu size={23} />}</button><span>工作区</span><ChevronRight size={14} /><strong>{active.label}</strong></div>
        <div className="top-right"><span className="top-date"><CalendarDays size={16} />{dateLabel}</span><button className="icon-button refresh" title="刷新数据" aria-label="刷新数据" disabled={loading || saving} onClick={() => void load()}><RefreshCw size={17} className={loading ? "spinning" : ""} /></button></div>
      </header>

      <main className="main-content">
        <div className="page-head"><div><h1>{active.title}</h1><p>{active.description}</p></div>
          <div className="page-actions">{page === "folders" ?
            <button className="button primary" disabled={!connected} onClick={() => open({ type: "series" })}><Plus size={19} />新增系列</button>
            : <>
            <button className="button secondary" disabled={!connected || !data.notes.length} onClick={() => open({ type: "release" })}><Send size={17} />登记发布</button>
            <button className="button primary" disabled={!connected} onClick={() => open({ type: "note" })}><Plus size={19} />新增笔记</button>
          </>}</div>
        </div>

        {connectionError && <div className="error-banner" role="alert"><span>{connectionError}</span><button className="button secondary" onClick={() => void load()}>重试连接</button></div>}
        {loading && !data.phones.length && <div className="card loading" role="status"><RefreshCw size={21} className="spinning" /> 正在读取云端数据…</div>}
        {data.phones.length > 0 && <>
          {page === "overview" && <Dashboard
            data={data}
            cycles={cycles}
            today={today}
            defaultIntervalDays={defaultIntervalDays}
            actions={actions}
            openPhone={id => id ? go("notes", { ...emptyFilters, phone: id }) : go("phones")}
            openPhoneSettings={phone => open({ type: "phone", phone })}
            openSettings={() => open({ type: "settings" })}
            addNoteForPhone={phoneId => open({ type: "note", phoneId })}
            goNotes={() => go("notes")}
            goPending={() => go("pending")}
            goPublished={() => go("published")}
            goCalendar={() => go("calendar")}
          />}

          {isNotesListPage && <section className="card records-card">
            <div className="filter-bar">
              <label className="search-field"><Search size={18} /><input aria-label="搜索笔记" placeholder="搜索文件夹、产品、账号或路径" value={filters.keyword} onChange={e => setFilters({ ...filters, keyword: e.target.value })} /></label>
              <select aria-label="筛选手机" value={filters.phone} onChange={e => setFilters({ ...filters, phone: e.target.value, series: "" })}><option value="">全部手机</option>{data.phones.map(phone => <option key={phone.id} value={phone.id}>{phone.id} · {phone.account}</option>)}</select>
              <select aria-label="筛选系列" value={filters.series} onChange={e => setFilters({ ...filters, series: e.target.value })}><option value="">全部系列</option>{data.series.filter(series => !filters.phone || series.phoneId === filters.phone).map(series => <option key={series.id} value={series.id}>{series.name}</option>)}</select>
              <select aria-label="筛选素材状态" value={filters.material} onChange={e => setFilters({ ...filters, material: e.target.value })}><option value="">素材状态</option>{Object.entries(materialStages).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
              <select aria-label="筛选平台" value={filters.platform} onChange={e => setFilters({ ...filters, platform: e.target.value })}><option value="">全部平台</option>{platforms.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}</select>
              {page !== "published" && <select aria-label="筛选发布状态" value={filters.status} onChange={e => setFilters({ ...filters, status: e.target.value })}><option value="">发布状态</option>{Object.entries(publicationStages).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>}
            </div>
            <div className="result-bar">
              <span>共 {sortedNotes.length} 条{page === "pending" ? "待发布笔记" : page === "published" ? "已发布笔记" : "笔记"}</span>
              {Object.values(filters).some(Boolean) && <button className="text-button" onClick={() => setFilters(emptyFilters)}>清除筛选</button>}
            </div>
            <NotesTable
              notes={sortedNotes}
              data={data}
              actions={actions}
              emptyText={page === "pending" ? "暂无待发布笔记" : page === "published" ? "暂无已发布笔记" : "没有符合条件的笔记"}
            />
          </section>}

          {page === "calendar" && <CalendarView data={data} cycles={cycles} today={today} edit={actions.edit} />}
          {page === "phones" && <PhonesView
            data={data}
            cycles={cycles}
            defaultIntervalDays={defaultIntervalDays}
            edit={phone => open({ type: "phone", phone })}
            openSettings={() => open({ type: "settings" })}
            editNote={actions.edit}
            releaseNote={actions.release}
            addNote={phoneId => open({ type: "note", phoneId })}
            openPending={phoneId => go("pending", { ...emptyFilters, phone: phoneId })}
            openPublished={phoneId => go("published", { ...emptyFilters, phone: phoneId })}
            notes={id => go("notes", { ...emptyFilters, phone: id })}
          />}
          {page === "folders" && <SeriesView data={data} edit={series => open({ type: "series", series })}
            remove={series => open({ type: "deleteSeries", series })} move={moveSeries} saving={saving}
            copy={copy} notes={id => go("notes", { ...emptyFilters, series: id })} />}
          {page === "backup" && <div className="backup-grid">
            <section className="card backup-card"><span className="stat-icon jade"><Database size={22} /></span><h2>下载完整备份</h2><p>JSON 文件包含全部笔记、手机账号、自定义发布间隔、系列路径和五平台状态。</p><button className="button secondary" disabled={!connected} onClick={exportBackup}><Download size={17} />下载 JSON 备份</button></section>
            <section className="card backup-card"><span className="stat-icon blue"><FileJson size={22} /></span><h2>导出发布明细</h2><p>下载 CSV 表格，在 Excel 中查看笔记与各平台实际发布日期。</p><button className="button secondary" disabled={!connected} onClick={() => { download("鑫泊庄园_发布明细_" + today + ".csv", recordsCsv(data), "text/csv;charset=utf-8"); setNotification("发布明细已导出") }}><Download size={17} />导出 CSV</button></section>
            <section className="card backup-card"><span className="stat-icon amber"><Cloud size={22} /></span><h2>导入 JSON 备份</h2><p>添加缺失的系列和笔记。可选择恢复账号资料、发布间隔、系列设置与顺序。</p><button className="button secondary" disabled={!connected} onClick={() => fileInput.current?.click()}><Upload size={17} />选择文件</button><input ref={fileInput} className="visually-hidden" type="file" accept=".json,application/json" tabIndex={-1} onChange={e => { void importFile(e.currentTarget.files?.[0]); e.currentTarget.value = "" }} /></section>
          </div>}
        </>}
      </main>
    </div>

    {modal?.type === "note" && <NoteForm note={modal.note} data={data} initialPhone={modal.phoneId ?? filters.phone} close={close} submit={submit} saving={saving} formError={formError} />}
    {modal?.type === "release" && <ReleaseForm note={modal.note} notes={data.notes} phones={data.phones} close={close} submit={submit} saving={saving} formError={formError} />}
    {modal?.type === "phone" && <PhoneSettingsForm phone={modal.phone} defaultIntervalDays={defaultIntervalDays} close={close} submit={submit} saving={saving} formError={formError} />}
    {modal?.type === "settings" && <IntervalSettingsForm settings={{ defaultIntervalDays }} customCount={customIntervalCount} close={close} submit={submit} saving={saving} formError={formError} />}
    {modal?.type === "series" && <SeriesForm series={modal.series} phones={data.phones} close={close} submit={submit} saving={saving} formError={formError} />}
    {modal?.type === "deleteSeries" && <Dialog title="删除系列"
      description="关联笔记会解除系列关联，笔记内容和已知的本地路径会保留。" close={close} error={formError}>
      <div className="dialog-body confirm-body"><strong>{modal.series.name}</strong></div>
      <div className="dialog-actions">
        <button className="button secondary" onClick={close} disabled={saving}>取消</button>
        <button className="button destructive" disabled={saving} onClick={() => void submit({ action: "deleteSeries", id: modal.series.id }, "已删除系列")}><Trash2 size={17} />确认删除系列</button>
      </div>
    </Dialog>}
    {modal?.type === "delete" && modal.note && <Dialog title="删除笔记" description="删除后，相关平台发布记录也会移除，手机发布周期将重新计算。" close={close} error={formError}>
      <div className="dialog-body confirm-body"><strong>{modal.note.folderName}</strong></div>
      <div className="dialog-actions"><button className="button secondary" onClick={close} disabled={saving}>取消</button><button className="button destructive" disabled={saving} onClick={() => void submit({ action: "deleteNote", id: modal.note!.id, revision: modal.note!.revision }, "已删除笔记")}><Trash2 size={17} />确认删除</button></div>
    </Dialog>}
    {modal?.type === "import" && <Dialog title="导入备份" description={modal.name} close={close} error={formError}>
      <div className="dialog-body release-form"><p>备份内有 {modal.backup.series.length} 个系列和 {modal.backup.notes.length} 条笔记。已有笔记将跳过。</p><label className="inline-check"><input type="checkbox" checked={includeSettings} onChange={e => setIncludeSettings(e.target.checked)} />用备份恢复账号资料、发布间隔、系列设置与顺序</label></div>
      <div className="dialog-actions"><button className="button secondary" onClick={close} disabled={saving}>取消</button><button className="button primary" disabled={saving} onClick={() => void submit({ action: "import", backup: modal.backup, includeSettings }, "已导入备份")}><Upload size={17} />确认导入</button></div>
    </Dialog>}
    {notification && <div className="toast" role="status"><Check size={17} />{notification}<button className="icon-button" aria-label="关闭提示" onClick={() => setNotification("")}><X size={17} /></button></div>}
  </div>
}
