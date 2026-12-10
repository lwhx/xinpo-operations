"use client"

import {
  CalendarClock, CalendarDays, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  Copy, FileText, FolderOpen, GripVertical, Layers3, Pencil, Phone, Send, Smartphone, Trash2,
} from "lucide-react"
import { useState, type ReactNode } from "react"
import {
  cycleLabels, folderPath, isPending, lastRelease, materialStages, platforms, publicationStages, shiftDay,
  type Cycle, type Note, type Phone as PhoneRecord, type Series, type Workspace,
} from "../lib/workspace"

export const shortDate = (date: string) => date.slice(5).replace("-", "/")
export const windowLabel = (cycle: Cycle) => cycle.start && cycle.end ? shortDate(cycle.start) + " – " + shortDate(cycle.end) : "—"

export function CycleBadge({ cycle }: { cycle: Cycle }) {
  return <span className={"chip " + cycle.status}><i />{cycleLabels[cycle.status]}</span>
}

export function Empty({ children, icon = <FolderOpen size={24} /> }: { children: ReactNode; icon?: ReactNode }) {
  return <div className="empty"><span className="empty-icon">{icon}</span><p>{children}</p></div>
}

type NoteActions = {
  edit: (note: Note) => void
  release: (note: Note) => void
  remove: (note: Note) => void
  copy: (path: string) => void
}

export function NotesTable({ notes, data, actions, condensed = false }: { notes: Note[]; data: Workspace; actions: NoteActions; condensed?: boolean }) {
  if (!notes.length) return <Empty>没有符合条件的笔记</Empty>
  return <div className="table-scroll"><table className="notes-table">
    <thead><tr><th scope="col">笔记文件夹</th><th scope="col">手机 / 内容定位</th><th scope="col">生成日期</th><th scope="col">最近实际发布</th><th scope="col">五平台状态</th><th scope="col">操作</th></tr></thead>
    <tbody>{notes.map(note => {
      const phone = data.phones.find(item => item.id === note.phoneId)
      const path = folderPath(note, data.series)
      const released = lastRelease(note)
      const series = data.series.find(item => item.id === note.seriesId)
      const unknownDate = Object.values(note.publications).some(item => item.status === "published" && !item.date)
      return <tr key={note.id}>
        <td><button className="note-title" onClick={() => actions.edit(note)}>{note.folderName}</button>
          <small>{[series?.name, note.model, !condensed ? materialStages[note.materialStage] : null].filter(Boolean).join(" · ") || "—"}</small></td>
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

export function Dashboard({ data, cycles, today, actions, openPhone, goNotes, goPending, goCalendar }: {
  data: Workspace; cycles: Cycle[]; today: string; actions: NoteActions
  openPhone: (id: string) => void; goNotes: () => void; goPending: () => void; goCalendar: () => void
}) {
  const pending = data.notes.filter(isPending)
  const due = cycles.filter(cycle => cycle.status === "due" || cycle.status === "overdue").length
  const todays = data.notes.filter(note => Object.values(note.publications).some(pub => pub.status === "published" && pub.date === today)).length
  const stats = [
    { name: "手机与账号", value: data.phones.length, hint: "按手机编号管理", icon: Smartphone, color: "jade", click: () => openPhone("") },
    { name: "待发布素材", value: pending.length, hint: "含待核实的记录", icon: Layers3, color: "blue", click: goPending },
    { name: "可安排发布", value: due, hint: "含发布窗口已超期", icon: CalendarClock, color: "amber", click: goCalendar },
    { name: "今日已发布", value: todays, hint: "按笔记去重统计", icon: CheckCircle2, color: "violet", click: goCalendar },
  ]
  const score = { due: 0, overdue: 1, waiting: 2, unrecorded: 3 }
  const ordered = [...cycles].sort((a, b) => score[a.status] - score[b.status] || a.phoneId.localeCompare(b.phoneId))
  return <>
    <div className="stats">{stats.map(({ name, value, hint, icon: Icon, color, click }) =>
      <button className="stat" key={name} onClick={click}>
        <div className="stat-top"><span>{name}</span><span className={"stat-icon " + color}><Icon size={19} strokeWidth={1.8} /></span></div>
        <strong>{value}</strong><small>{hint}</small>
      </button>
    )}</div>

    <div className="dashboard-grid">
      <section className="card cycle-card">
        <header className="card-head">
          <div><h2>手机发布节奏</h2><p>从上次实际发布起算，第 3–4 天进入发布窗口</p></div>
          <button className="soft-button" onClick={() => openPhone("")}>全部 {data.phones.length} 台<ChevronRight size={15} /></button>
        </header>
        <div className="table-scroll">
          <table className="cycle-table">
            <thead><tr><th scope="col">手机 / 账号</th><th scope="col">上次实际发布</th><th scope="col">建议发布窗口</th><th scope="col">周期状态</th></tr></thead>
            <tbody>{ordered.slice(0, 7).map(cycle => {
              const phone = data.phones.find(item => item.id === cycle.phoneId)
              return <tr key={cycle.phoneId}>
                <td><button className="phone-cell" onClick={() => openPhone(cycle.phoneId)}><span className="phone-number">{cycle.phoneId}</span><span><strong>{phone?.account}</strong><small>{phone?.positioning}</small></span></button></td>
                <td className="record-date">{cycle.last ?? "—"}</td><td className="record-date">{windowLabel(cycle)}</td><td><CycleBadge cycle={cycle} /></td>
              </tr>
            })}</tbody>
          </table>
        </div>
      </section>

      <section className="card queue-card">
        <header className="card-head"><div><h2>待发布素材</h2><p>按生成日期排列</p></div><button className="soft-button" onClick={goPending}>查看全部<ChevronRight size={15} /></button></header>
        {pending.length ? <div className="queue-list">{pending.slice(0, 4).map(note =>
          <article className="queue-item" key={note.id}>
            <div className="queue-icon"><FileText size={19} /></div>
            <div className="queue-content">
              <button className="note-title" onClick={() => actions.edit(note)}>{note.folderName}</button>
              <span><span className="queue-phone">{note.phoneId} 号手机</span>{note.generatedDate && <><i />{shortDate(note.generatedDate)} 生成</>}</span>
            </div>
            <button className="icon-button quick-icon" aria-label={note.folderName + "快捷登记"} title="快速登记发布" onClick={() => actions.release(note)}><Send size={17} /></button>
          </article>
        )}</div> : <Empty>暂无待发布素材</Empty>}
      </section>
    </div>
    <section className="card recent-card">
      <header className="card-head"><div><h2>近期笔记</h2><p>按图文生成日期排列</p></div><button className="soft-button" onClick={goNotes}>全部笔记<ChevronRight size={15} /></button></header>
      <NotesTable notes={data.notes.slice(0, 5)} data={data} actions={actions} condensed />
    </section>
  </>
}

export function PhonesView({ data, cycles, edit, notes }: { data: Workspace; cycles: Cycle[]; edit: (item: PhoneRecord) => void; notes: (id: string) => void }) {
  return <div className="phone-grid">{data.phones.map(phone => {
    const cycle = cycles.find(item => item.phoneId === phone.id)!
    return <section className="card phone-card" key={phone.id}>
      <div className="phone-head"><span className="phone-number large">{phone.id}</span><div><h2>{phone.account}</h2><p>{phone.positioning}</p></div><button className="icon-button" aria-label={"编辑手机 " + phone.id} title="编辑手机" onClick={() => edit(phone)}><Pencil size={17} /></button></div>
      <div className="phone-contact"><Phone size={15} />{phone.phoneNumber || "手机号未填写"}</div>
      <div className="phone-facts"><div><span>上次实际发布</span><strong>{cycle.last ?? "—"}</strong></div><div><span>发布窗口</span><strong>{windowLabel(cycle)}</strong></div></div>
      <div className="phone-bottom"><CycleBadge cycle={cycle} /><button className="text-button" onClick={() => notes(phone.id)}>查看笔记</button></div>
    </section>
  })}</div>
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
    if (!cycle.start || !cycle.end) continue
    const account = data.phones.find(item => item.id === cycle.phoneId)?.account
    for (const day of [cycle.start, cycle.end]) add({ kind: "window", day, label: `${cycle.phoneId} 号 · ${account}`, detail: "建议发布窗口 · " + windowLabel(cycle) })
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
      <div className="calendar-toolbar"><span className="calendar-legend actual"><i />实际发布</span><label><input type="checkbox" checked={showWindow} onChange={e => setShowWindow(e.target.checked)} />建议窗口</label><label><input type="checkbox" checked={showGenerated} onChange={e => setShowGenerated(e.target.checked)} />图文生成</label></div>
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

