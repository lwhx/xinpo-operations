"use client"

import {
  AlertCircle, ArrowLeftRight, CalendarClock, CalendarDays, CheckCircle2, ChevronDown, ChevronLeft,
  ChevronRight, ChevronUp, Copy, FileText, FolderOpen, GripVertical, Layers3, Pencil, Phone, Plus,
  Send, SlidersHorizontal, Trash2,
} from "lucide-react"
import { useState, type ReactNode } from "react"
import {
  ALL_PLATFORM_KEYS, countdownLabel, folderPath, isPending, isPublished, lastRelease,
  materialStages, platforms, publicationStages, shiftDay,
  type Cycle, type Note, type Phone as PhoneRecord, type Platform, type Series, type Workspace,
} from "../lib/workspace"

export const shortDate = (date: string) => date.slice(5).replace("-", "/")

export function CycleBadge({ cycle }: { cycle: Cycle }) {
  const readyFirst = cycle.status === "unrecorded" && cycle.readiness === "ready"
  return (
    <span className={"chip " + (readyFirst ? "first-ready" : cycle.status)}>
      <i />{readyFirst ? "可发首篇" : countdownLabel(cycle)}
    </span>
  )
}

export function ReadinessBadge({ cycle }: { cycle: Cycle }) {
  if (cycle.readiness === "ready") {
    return <span className="readiness-chip ready"><i />已就绪 · {cycle.readyNotes.length} 篇</span>
  }
  if (cycle.readiness === "preparing") {
    return <span className="readiness-chip preparing"><i />制作中 · {cycle.preparingCount} 篇</span>
  }
  const urgent = cycle.status === "due" || cycle.status === "overdue"
  return <span className={"readiness-chip " + (urgent ? "urgent-empty" : "is-empty")}>
    <i />{urgent ? "急需备稿" : "无待发素材"}
  </span>
}

export function MaterialBadge({ stage, onToggle, disabled = false }: {
  stage: Note["materialStage"]; onToggle?: () => void; disabled?: boolean
}) {
  const canToggle = Boolean(onToggle) && stage !== "archived"
  if (!canToggle) return <span className={"stage-pill " + stage}>{materialStages[stage]}</span>
  const nextLabel = stage === "ready" ? "制作中" : "素材就绪"
  return (
    <button type="button" className={"stage-pill interactive " + stage} disabled={disabled}
      title={`点击切换为「${nextLabel}」`}
      aria-label={`当前${materialStages[stage]}，点击切换为${nextLabel}`}
      onClick={event => { event.stopPropagation(); onToggle?.() }}>
      <span>{materialStages[stage]}</span>
      <ArrowLeftRight size={11} strokeWidth={2.2} aria-hidden="true" />
    </button>
  )
}

export function Empty({ children, icon = <FolderOpen size={22} aria-hidden="true" /> }: { children: ReactNode; icon?: ReactNode }) {
  return <div className="empty-state"><span className="empty-state-icon">{icon}</span><p>{children}</p></div>
}

type NoteActions = {
  edit: (note: Note) => void
  release: (note: Note) => void
  remove: (note: Note) => void
  toggleMaterial: (note: Note) => void
  copy: (path: string) => void
}

export function NotesTable({ notes, data, actions, condensed = false, saving = false, emptyText = "没有符合条件的笔记" }: {
  notes: Note[]; data: Workspace; actions: NoteActions; condensed?: boolean; saving?: boolean; emptyText?: string
}) {
  if (!notes.length) return <Empty>{emptyText}</Empty>
  return <div className="table-scroll"><table className="notes-table">
    <thead><tr><th scope="col">笔记文件夹</th><th scope="col">手机 / 内容定位</th><th scope="col">生成日期</th><th scope="col">最近实际发布</th><th scope="col">五平台状态</th><th scope="col">操作</th></tr></thead>
    <tbody>{notes.map(note => {
      const phone = data.phones.find(item => item.id === note.phoneId)
      const path = folderPath(note, data.series)
      const released = lastRelease(note)
      const series = data.series.find(item => item.id === note.seriesId)
      const unknownDate = Object.values(note.publications).some(item => item.status === "published" && !item.date)
      return <tr key={note.id}>
        <td>
          <div className="note-title-line">
            <button className="note-title" onClick={() => actions.edit(note)}>{note.folderName}</button>
            {!condensed && <MaterialBadge stage={note.materialStage} disabled={saving} onToggle={() => actions.toggleMaterial(note)} />}
          </div>
          <small>{[series?.name, note.product && note.product !== note.folderName ? note.product : null, note.model].filter(Boolean).join(" · ") || "—"}</small>
        </td>
        <td><div className="account-cell"><span className="phone-number">{note.phoneId}</span><span>{phone?.account}</span></div><small>{phone?.positioning}</small></td>
        <td className="record-date">{note.generatedDate ?? "—"}</td>
        <td className="record-date">{released ?? (unknownDate ? "日期待补" : "—")}</td>
        <td><div className="platforms" aria-label={platforms.map(({ key, label }) => label + publicationStages[note.publications[key].status]).join("、")}>
          {platforms.map(({ key, label, short }) => {
            const pub = note.publications[key]
            return <span key={key} className={"platform-token " + pub.status}
              title={`${label} · ${publicationStages[pub.status]}${pub.date ? " · " + pub.date : ""}`}>{short}</span>
          })}
        </div></td>
        <td><div className="row-actions">
          <button className="icon-button" title="登记发布" aria-label={note.folderName + "登记发布"} onClick={() => actions.release(note)}><Send size={16} /></button>
          <button className="icon-button" title={path || "未设置本地路径"} aria-label={note.folderName + "复制路径"} disabled={!path} onClick={() => actions.copy(path)}><Copy size={16} /></button>
          <button className="icon-button" title="编辑笔记" aria-label={note.folderName + "编辑"} onClick={() => actions.edit(note)}><Pencil size={16} /></button>
          {!condensed && <button className="icon-button danger" title="删除笔记" aria-label={note.folderName + "删除"} onClick={() => actions.remove(note)}><Trash2 size={16} /></button>}
        </div></td>
      </tr>
    })}</tbody>
  </table></div>
}

/** 按发稿紧迫度排序：已超期（超期越多越前） > 今日可发 > 间隔中（剩余越少越前） > 尚未发布 */
function sortCycles(a: Cycle, b: Cycle) {
  const score = { overdue: 0, due: 1, waiting: 2, unrecorded: 3 }
  if (score[a.status] !== score[b.status]) return score[a.status] - score[b.status]
  if (a.daysUntil !== null && b.daysUntil !== null && a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil
  return a.phoneId.localeCompare(b.phoneId)
}

type CycleFilter = "all" | "actionable" | "needMaterial" | "waiting" | "unrecorded"

export function Dashboard({
  data, cycles, today, defaultIntervalDays, saving, actions,
  openPhone, openPhoneSettings, openSettings, addNoteForPhone,
  goNotes, goPending, goPublished, goCalendar,
}: {
  data: Workspace; cycles: Cycle[]; today: string; defaultIntervalDays: number; saving: boolean; actions: NoteActions
  openPhone: (id: string) => void
  openPhoneSettings: (phone: PhoneRecord) => void
  openSettings: () => void
  addNoteForPhone: (phoneId: string) => void
  goNotes: () => void; goPending: () => void; goPublished: () => void; goCalendar: () => void
}) {
  const [cycleFilter, setCycleFilter] = useState<CycleFilter>("all")
  const pending = data.notes.filter(isPending)
  const readyPending = pending.filter(note => note.materialStage === "ready")
  const published = data.notes.filter(isPublished)
  const actionableCycles = cycles.filter(cycle => cycle.status === "due" || cycle.status === "overdue")
  const needMaterialCycles = actionableCycles.filter(cycle => cycle.readiness !== "ready")
  const waitingCycles = cycles.filter(cycle => cycle.status === "waiting")
  const unrecordedCycles = cycles.filter(cycle => cycle.status === "unrecorded")
  const todays = data.notes.filter(note => Object.values(note.publications).some(pub => pub.status === "published" && pub.date === today)).length

  const stats = [
    {
      name: "可安排发布",
      value: actionableCycles.length,
      hint: needMaterialCycles.length > 0 ? `其中 ${needMaterialCycles.length} 台到期缺素材` : `默认每 ${defaultIntervalDays} 天 · 含超期`,
      icon: needMaterialCycles.length > 0 ? AlertCircle : CalendarClock,
      color: "amber",
      click: () => setCycleFilter(needMaterialCycles.length > 0 ? "needMaterial" : "actionable"),
    },
    { name: "待发布笔记", value: pending.length, hint: `其中 ${readyPending.length} 条素材已就绪`, icon: Layers3, color: "blue", click: goPending },
    { name: "已发布笔记", value: published.length, hint: "至少 1 个平台已发布", icon: CheckCircle2, color: "jade", click: goPublished },
    { name: "今日已发布", value: todays, hint: "按笔记去重统计", icon: CalendarDays, color: "violet", click: goCalendar },
  ]

  const filterTabs: { id: CycleFilter; label: string; count: number; alert?: boolean }[] = [
    { id: "all", label: "全部手机", count: cycles.length },
    { id: "actionable", label: "今日可发·超期", count: actionableCycles.length },
    { id: "needMaterial", label: "到期缺素材", count: needMaterialCycles.length, alert: needMaterialCycles.length > 0 },
    { id: "waiting", label: "间隔中", count: waitingCycles.length },
    { id: "unrecorded", label: "尚未发布", count: unrecordedCycles.length },
  ]

  const ordered = [...cycles].sort(sortCycles).filter(cycle => {
    if (cycleFilter === "actionable") return cycle.status === "due" || cycle.status === "overdue"
    if (cycleFilter === "needMaterial") return (cycle.status === "due" || cycle.status === "overdue") && cycle.readiness !== "ready"
    if (cycleFilter === "waiting") return cycle.status === "waiting"
    if (cycleFilter === "unrecorded") return cycle.status === "unrecorded"
    return true
  })

  const queueNotes = [...pending].sort((a, b) => {
    const stageScore = (stage: Note["materialStage"]) => stage === "ready" ? 0 : 1
    return stageScore(a.materialStage) - stageScore(b.materialStage)
  })
  const recentPublished = [...published].sort((a, b) => (lastRelease(b) ?? "").localeCompare(lastRelease(a) ?? "") || b.updatedAt.localeCompare(a.updatedAt))

  return <>
    <div className="stats">{stats.map(({ name, value, hint, icon: Icon, color, click }) =>
      <button type="button" className={"stat stat-" + color} key={name} onClick={click}>
        <div className="stat-top"><span>{name}</span><span className={"stat-icon " + color}><Icon size={17} strokeWidth={1.9} aria-hidden="true" /></span></div>
        <strong>{value}</strong><small>{hint}</small>
      </button>
    )}</div>

    <div className="dashboard-grid">
      <section className="card cycle-card">
        <header className="card-head">
          <div>
            <h2>手机发布节奏与备稿状态</h2>
            <p>上次发了什么、距下次发还有几天、下条素材是否就绪一目了然</p>
          </div>
          <div className="card-head-actions">
            <button className="button secondary small-button" onClick={openSettings}>
              <SlidersHorizontal size={14} />规则 · 每 {defaultIntervalDays} 天
            </button>
            <button className="soft-button" onClick={() => openPhone("")}>手机卡片<ChevronRight size={15} /></button>
          </div>
        </header>

        <div className="filter-pills" role="tablist" aria-label="按发布状态筛选手机">
          {filterTabs.map(tab => (
            <button key={tab.id} type="button" role="tab" aria-selected={cycleFilter === tab.id}
              className={"filter-pill" + (cycleFilter === tab.id ? " active" : "") + (tab.alert ? " is-alert" : "")}
              onClick={() => setCycleFilter(tab.id)}>
              <span>{tab.label}</span>
              <em className="pill-count">{tab.count}</em>
            </button>
          ))}
        </div>

        {ordered.length ? <div className="table-scroll">
          <table className="cycle-table">
            <thead>
              <tr>
                <th scope="col">手机 / 账号</th>
                <th scope="col">上次发布</th>
                <th scope="col">距下次发布</th>
                <th scope="col">下次笔记就绪情况</th>
                <th scope="col" className="col-action">操作</th>
              </tr>
            </thead>
            <tbody>{ordered.map(cycle => {
              const phone = data.phones.find(item => item.id === cycle.phoneId)
              const actionable = cycle.status === "due" || cycle.status === "overdue"
              const urgentMissing = actionable && cycle.readiness !== "ready"
              const canPublishNow = (actionable || cycle.status === "unrecorded") && cycle.readiness === "ready" && Boolean(cycle.nextNote)
              const hasReady = cycle.readiness === "ready" && Boolean(cycle.nextNote)
              return <tr key={cycle.phoneId} className={urgentMissing ? "row-urgent" : canPublishNow ? "row-ready" : undefined}>
                <td>
                  <button type="button" className="phone-cell" onClick={() => openPhone(cycle.phoneId)}>
                    <span className={"phone-number" + (hasReady ? " is-ready" : urgentMissing ? " is-urgent" : "")}>{cycle.phoneId}</span>
                    <span><strong>{phone?.account}</strong><small>{phone?.positioning}</small></span>
                  </button>
                </td>
                <td>
                  {cycle.lastNote ? (
                    <div className="cell-stack">
                      <button type="button" className="note-title compact" onClick={() => actions.edit(cycle.lastNote!)}>{cycle.lastNote.folderName}</button>
                      <small className="record-date">{cycle.last}</small>
                    </div>
                  ) : <span className="muted-dash">—</span>}
                </td>
                <td>
                  <div className="cell-stack">
                    <CycleBadge cycle={cycle} />
                    <div className="interval-line">
                      {cycle.nextDate && <small className="record-date">下次 {shortDate(cycle.nextDate)} ·</small>}
                      {phone ? (
                        <button type="button" className={"interval-link" + (cycle.customInterval ? " custom" : "")}
                          title="点击修改该手机发布间隔" onClick={() => openPhoneSettings(phone)}>
                          每{cycle.intervalDays}天{cycle.customInterval ? "(自定)" : ""}
                        </button>
                      ) : <small>每{cycle.intervalDays}天</small>}
                    </div>
                  </div>
                </td>
                <td>
                  <div className="cell-stack">
                    <ReadinessBadge cycle={cycle} />
                    {cycle.nextNote ? (
                      <button type="button" className="note-title compact" onClick={() => actions.edit(cycle.nextNote!)}>{cycle.nextNote.folderName}</button>
                    ) : <small className="muted-hint">暂无库存，需补充待发</small>}
                  </div>
                </td>
                <td className="col-action">
                  {canPublishNow ? (
                    <button type="button" className="button action-publish small-button" onClick={() => actions.release(cycle.nextNote!)}>
                      <Send size={13} aria-hidden="true" />登记发布
                    </button>
                  ) : cycle.nextNote ? (
                    <button type="button" className="button action-publish-soft small-button" onClick={() => actions.release(cycle.nextNote!)}>
                      <Send size={13} aria-hidden="true" />登记发布
                    </button>
                  ) : (
                    <button type="button" className={"button small-button " + (urgentMissing ? "action-urgent" : "action-add")}
                      onClick={() => addNoteForPhone(cycle.phoneId)}>
                      <Plus size={14} aria-hidden="true" />添待发
                    </button>
                  )}
                </td>
              </tr>
            })}</tbody>
          </table>
        </div> : <Empty>当前筛选条件下没有手机</Empty>}
      </section>

      <section className="card queue-card">
        <header className="card-head">
          <div><h2>待发布素材</h2><p>点击标签可一键切换就绪状态</p></div>
          <button className="soft-button" onClick={goPending}>查看全部<ChevronRight size={15} /></button>
        </header>
        {queueNotes.length ? <div className="queue-list">{queueNotes.slice(0, 7).map(note =>
          <article className="queue-item" key={note.id}>
            <div className="queue-icon"><FileText size={17} /></div>
            <div className="queue-content">
              <button className="note-title" onClick={() => actions.edit(note)}>{note.folderName}</button>
              <div className="queue-meta">
                <span className="queue-phone">{note.phoneId} 号</span>
                <MaterialBadge stage={note.materialStage} disabled={saving} onToggle={() => actions.toggleMaterial(note)} />
                {note.generatedDate && <span className="queue-date">{shortDate(note.generatedDate)}</span>}
              </div>
            </div>
            <button className="icon-button quick-icon" aria-label={note.folderName + "快捷登记"} title="快速登记发布" onClick={() => actions.release(note)}><Send size={16} /></button>
          </article>
        )}</div> : <Empty>暂无待发布素材</Empty>}
      </section>
    </div>

    <section className="card recent-card">
      <header className="card-head">
        <div><h2>近期已发布笔记</h2><p>按最近实际发布日期倒序排列</p></div>
        <div className="card-head-actions">
          <button className="soft-button" onClick={goPublished}>全部已发 ({published.length})<ChevronRight size={15} /></button>
          <button className="soft-button" onClick={goNotes}>全部笔记<ChevronRight size={15} /></button>
        </div>
      </header>
      <NotesTable notes={recentPublished.slice(0, 5)} data={data} actions={actions} condensed saving={saving} emptyText="暂无已发布笔记，点击右上角「登记发布」开始记录" />
    </section>
  </>
}

export function PhonesView({
  data, cycles, defaultIntervalDays, defaultPlatforms, edit, openSettings, editNote, releaseNote, addNote,
  openPending, openPublished, notes,
}: {
  data: Workspace; cycles: Cycle[]; defaultIntervalDays: number; defaultPlatforms: Platform[]
  edit: (item: PhoneRecord) => void
  openSettings: () => void
  editNote: (note: Note) => void
  releaseNote: (note: Note) => void
  addNote: (phoneId: string) => void
  openPending: (phoneId: string) => void
  openPublished: (phoneId: string) => void
  notes: (id: string) => void
}) {
  const customCount = data.phones.filter(phone => phone.intervalDays !== null).length
  const platformSummary = (defaultPlatforms?.length ? defaultPlatforms : ALL_PLATFORM_KEYS)
    .map(key => platforms.find(p => p.key === key)?.label).filter(Boolean).join("、")

  return <>
    <section className="card settings-bar">
      <div className="settings-bar-info">
        <span className="stat-icon jade"><SlidersHorizontal size={18} /></span>
        <div>
          <strong>全局发布规则：每 {defaultIntervalDays} 天发一次 · 默认平台（{platformSummary}）</strong>
          <p>{customCount > 0 ? `已有 ${customCount} 台手机使用单独自定义间隔，其余手机跟随全局设置。` : "当前所有手机均跟随全局默认间隔；点击任意手机右上角编辑图标可单独设置。"}</p>
        </div>
      </div>
      <button className="button secondary" onClick={openSettings}><SlidersHorizontal size={15} />修改发布规则</button>
    </section>

    <div className="phone-grid">{data.phones.map(phone => {
      const cycle = cycles.find(item => item.phoneId === phone.id)!
      const actionable = cycle.status === "due" || cycle.status === "overdue"
      const urgentMissing = actionable && cycle.readiness !== "ready"
      const canPublishNow = (actionable || cycle.status === "unrecorded") && cycle.readiness === "ready" && Boolean(cycle.nextNote)
      const pendingTotal = cycle.readyNotes.length + cycle.preparingCount
      return <section className={"card phone-card" + (urgentMissing ? " phone-card-urgent" : canPublishNow ? " phone-card-ready" : "")} key={phone.id}>
        <div className="phone-head">
          <span className={"phone-number large" + (cycle.readiness === "ready" ? " is-ready" : urgentMissing ? " is-urgent" : "")}>{phone.id}</span>
          <div className="phone-head-text">
            <div className="phone-title-row">
              <h2>{phone.account}</h2>
              <button type="button" className={"interval-link" + (cycle.customInterval ? " custom" : "")}
                title="点击修改间隔天数" onClick={() => edit(phone)}>
                {cycle.customInterval ? `自定义·每${cycle.intervalDays}天` : `每${cycle.intervalDays}天`}
              </button>
            </div>
            <p>{phone.positioning}</p>
          </div>
          <button type="button" className="icon-button" aria-label={"编辑手机 " + phone.id} title="编辑手机与间隔天数" onClick={() => edit(phone)}><Pencil size={16} aria-hidden="true" /></button>
        </div>

        <div className="phone-contact"><Phone size={13} aria-hidden="true" />{phone.phoneNumber || "手机号未填写"}</div>

        <div className="phone-facts">
          <div>
            <span>上次发布</span>
            {cycle.lastNote ? (
              <>
                <button type="button" className="note-title compact phone-last-note" onClick={() => editNote(cycle.lastNote!)}>{cycle.lastNote.folderName}</button>
                <small className="record-date">{cycle.last}</small>
              </>
            ) : <small className="phone-section-empty">暂无发布记录</small>}
          </div>
          <div>
            <span>发布节奏</span>
            <div className="phone-fact-badge"><CycleBadge cycle={cycle} /></div>
            {cycle.nextDate && <small className="record-date">建议 {shortDate(cycle.nextDate)}</small>}
          </div>
        </div>

        <div className="phone-section">
          <div className="phone-section-head">
            <span className="phone-section-label">下次素材就绪</span>
            <ReadinessBadge cycle={cycle} />
          </div>
          {cycle.nextNote ? (
            <div className="phone-next-row">
              <button type="button" className="note-title compact" onClick={() => editNote(cycle.nextNote!)}>{cycle.nextNote.folderName}</button>
              <button type="button" className={"button small-button " + (canPublishNow ? "action-publish" : "action-publish-soft")}
                onClick={() => releaseNote(cycle.nextNote!)}>
                <Send size={13} aria-hidden="true" />登记发布
              </button>
            </div>
          ) : (
            <div className="phone-next-row">
              <p className="phone-section-empty">暂无库存素材</p>
              <button type="button" className={"button small-button " + (urgentMissing ? "action-urgent" : "action-add")}
                onClick={() => addNote(phone.id)}>
                <Plus size={14} aria-hidden="true" />添加待发
              </button>
            </div>
          )}
        </div>

        <div className="phone-bottom">
          <div className="phone-links">
            <button type="button" className={"phone-stat-link" + (pendingTotal > 0 ? " has-count" : "")} onClick={() => openPending(phone.id)}>
              待发 <em>{pendingTotal}</em>
            </button>
            <button type="button" className="phone-stat-link" onClick={() => openPublished(phone.id)}>已发</button>
            <button type="button" className="phone-stat-link" onClick={() => notes(phone.id)}>全部笔记</button>
          </div>
        </div>
      </section>
    })}</div>
  </>
}

export function SeriesView({ data, edit, remove, move, copy, notes, saving }: {
  data: Workspace; edit: (item: Series) => void; remove: (item: Series) => void
  move: (id: string, index: number) => void; copy: (path: string) => void; notes: (id: string) => void; saving: boolean
}) {
  const [target, setTarget] = useState<number | null>(null)
  function dropPosition(x: number, y: number) {
    const row = document.elementFromPoint(x, y)?.closest<HTMLTableRowElement>("tr[data-series-position]")
    return row ? Number(row.dataset.seriesPosition) : null
  }
  return <section className="card">
    <header className="card-head"><div><h2>系列路径映射</h2><p>拖动排序手柄或点击上下按钮调整显示顺序。</p></div></header>
    {!data.series.length ? <Empty>暂无系列文件夹</Empty> : <div className="table-scroll"><table className="series-table" aria-busy={saving}><thead><tr><th scope="col">排序</th><th scope="col">系列文件夹</th><th scope="col">对应手机</th><th scope="col">本地系列根目录</th><th scope="col">操作</th></tr></thead>
      <tbody>{data.series.map((series, index) => <tr key={series.id} data-series-position={index}
        className={target === index ? "series-drop-target" : undefined}>
        <td><div className="series-move">
          <span className="series-grip" title="拖动调整顺序"
            onPointerDown={event => {
              if (saving || event.button !== 0 || !event.isPrimary) return
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={event => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
              const position = dropPosition(event.clientX, event.clientY)
              setTarget(position === index ? null : position)
            }}
            onPointerUp={event => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
              const position = dropPosition(event.clientX, event.clientY)
              if (position !== null) move(series.id, position)
              setTarget(null)
            }}
            onLostPointerCapture={() => setTarget(null)}><GripVertical size={16} /></span>
          <button className="icon-button" title="上移" aria-label={series.name + "上移"} disabled={saving || index === 0} onClick={() => move(series.id, index - 1)}><ChevronUp size={16} /></button>
          <button className="icon-button" title="下移" aria-label={series.name + "下移"} disabled={saving || index === data.series.length - 1} onClick={() => move(series.id, index + 1)}><ChevronDown size={16} /></button>
        </div></td>
        <td><button className="note-title series-name" onClick={() => notes(series.id)}><FolderOpen size={17} />{series.name}</button></td>
        <td><div className="account-cell"><span className="phone-number">{series.phoneId}</span>{data.phones.find(phone => phone.id === series.phoneId)?.account}</div></td>
        <td><span className="file-path">{series.path || "未配置"}</span></td>
        <td><div className="row-actions">
          <button className="icon-button" title="复制路径" aria-label={series.name + "复制路径"} disabled={!series.path} onClick={() => copy(series.path)}><Copy size={17} /></button>
          <button className="icon-button" title="编辑系列" aria-label={series.name + "编辑系列"} disabled={saving} onClick={() => edit(series)}><Pencil size={17} /></button>
          <button className="icon-button danger" title="删除系列" aria-label={series.name + "删除系列"} disabled={saving} onClick={() => remove(series)}><Trash2 size={17} /></button>
        </div></td>
      </tr>)}</tbody>
    </table></div>}
  </section>
}

type CalendarEvent = { kind: "actual" | "window" | "generated"; day: string; label: string; detail: string; note?: Note }

export function CalendarView({ data, cycles, today, edit }: { data: Workspace; cycles: Cycle[]; today: string; edit: (note: Note) => void }) {
  const [month, setMonth] = useState(today.slice(0, 7))
  const [selected, setSelected] = useState(today)
  const [phoneId, setPhoneId] = useState("")
  const [showWindow, setShowWindow] = useState(true)
  const [showGenerated, setShowGenerated] = useState(false)
  const first = month + "-01"
  const weekday = new Date(first + "T00:00:00Z").getUTCDay()
  const firstCell = shiftDay(first, -(weekday + 6) % 7)
  const dates = Array.from({ length: 42 }, (_, index) => shiftDay(firstCell, index))
  const byDay = new Map<string, CalendarEvent[]>()
  function add(event: CalendarEvent) { byDay.set(event.day, [...(byDay.get(event.day) ?? []), event]) }
  for (const note of data.notes.filter(note => !phoneId || note.phoneId === phoneId)) {
    const account = data.phones.find(item => item.id === note.phoneId)?.account
    const publicationDays = new Map<string, string[]>()
    for (const platform of platforms) {
      const pub = note.publications[platform.key]
      if (pub.status === "published" && pub.date) {
        publicationDays.set(pub.date, [...(publicationDays.get(pub.date) ?? []), platform.label])
      }
    }
    for (const [day, labels] of publicationDays) {
      add({ kind: "actual", day, label: note.folderName, detail: `${note.phoneId} · ${account} · ${labels.join("、")}`, note })
    }
    if (showGenerated && note.generatedDate) add({ kind: "generated", day: note.generatedDate, label: note.folderName, detail: note.phoneId + " 号 · 图文生成", note })
  }
  if (showWindow) for (const cycle of cycles.filter(cycle => !phoneId || cycle.phoneId === phoneId)) {
    if (!cycle.nextDate) continue
    const account = data.phones.find(item => item.id === cycle.phoneId)?.account
    const readinessText = cycle.readiness === "ready"
      ? `下条已就绪：${cycle.nextNote?.folderName}`
      : cycle.readiness === "preparing"
        ? `制作中：${cycle.nextNote?.folderName}`
        : "暂无待发素材"
    add({
      kind: "window",
      day: cycle.nextDate,
      label: `${cycle.phoneId} 号 · ${account}`,
      detail: `建议发布日（每 ${cycle.intervalDays} 天）· ${countdownLabel(cycle)} · ${readinessText}`,
      note: cycle.nextNote ?? undefined,
    })
  }
  const selectedEvents = byDay.get(selected) ?? []
  function move(delta: number) {
    const date = new Date(first + "T00:00:00Z")
    date.setUTCMonth(date.getUTCMonth() + delta)
    const next = date.toISOString().slice(0, 7)
    setMonth(next)
    setSelected(next === today.slice(0, 7) ? today : next + "-01")
  }
  return <div className="calendar-layout">
    <section className="card calendar-card">
      <header className="card-head calendar-head">
        <div className="calendar-controls">
          <button className="icon-button" aria-label="上个月" onClick={() => move(-1)}><ChevronLeft size={20} /></button>
          <h2>{Number(month.slice(0, 4))} 年 {Number(month.slice(5))} 月</h2>
          <button className="icon-button" aria-label="下个月" onClick={() => move(1)}><ChevronRight size={20} /></button>
          <button className="button secondary small-button" onClick={() => { setMonth(today.slice(0, 7)); setSelected(today) }}>今天</button>
        </div>
        <select className="small-select" aria-label="按手机筛选日历" value={phoneId} onChange={e => setPhoneId(e.target.value)}>
          <option value="">全部手机</option>{data.phones.map(phone => <option key={phone.id} value={phone.id}>{phone.id} · {phone.account}</option>)}
        </select>
      </header>
      <div className="calendar-toolbar"><span className="calendar-legend actual"><i />实际发布</span><label><input type="checkbox" checked={showWindow} onChange={e => setShowWindow(e.target.checked)} />建议发布日</label><label><input type="checkbox" checked={showGenerated} onChange={e => setShowGenerated(e.target.checked)} />图文生成</label></div>
      <div className="calendar-grid">
        {"一二三四五六日".split("").map(day => <span className="weekday" key={day}>{day}</span>)}
        {dates.map(day => {
          const events = byDay.get(day) ?? []
          return <button key={day} aria-pressed={selected === day} aria-label={`${day}，${events.length} 条记录`} className={"day " + (day.slice(0, 7) !== month ? "outside " : "") + (selected === day ? "selected " : "") + (day === today ? "today" : "")}
            onClick={() => { setSelected(day); setMonth(day.slice(0, 7)) }}>
            <span className="day-number">{Number(day.slice(-2))}</span>
            {events.slice(0, 2).map((event, index) => <span className={"calendar-event " + event.kind} key={index}>{event.label}</span>)}
            {events.length > 2 && <small>+{events.length - 2}</small>}
          </button>
        })}
      </div>
    </section>
    <section className="card day-detail">
      <header className="card-head"><div><h2>{shortDate(selected)} 日程</h2><p>{selectedEvents.length} 条记录</p></div><CalendarDays size={20} /></header>
      {selectedEvents.length ? <div className="day-events">{selectedEvents.map((event, index) =>
        <div key={index} className="day-event">
          <span className={"event-marker " + event.kind} />
          <div>{event.note ? <button className="note-title" onClick={() => edit(event.note!)}>{event.label}</button> : <strong>{event.label}</strong>}<small>{event.detail}</small></div>
        </div>)}</div> : <Empty icon={<CalendarDays size={23} />}>当天暂无日程</Empty>}
    </section>
  </div>
}
