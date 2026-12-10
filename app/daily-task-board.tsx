"use client"

import { useMemo, useState } from "react"
import { CalendarClock, CheckCircle2, Copy, FileText, FolderOpen, Send } from "lucide-react"
import { folderPath, type Cycle, type Note, type Workspace } from "../lib/workspace"
import { buildDailyTasks, type TaskKind } from "../lib/daily-tasks.mjs"

type Filter = "all" | TaskKind | "supplement"
type Props = {
  data: Workspace; cycles: Cycle[]; today: string;
  openPhone: (id: string) => void;
  createNote: (id: string) => void;
  goPhonePending: (id: string) => void;
  editNote: (note: Note) => void;
  releaseNote: (note: Note) => void;
  copy: (path: string) => void;
}
const groups: { key: Filter; label: string }[] = [
  { key: "all", label: "全部" }, { key: "publish", label: "可发布" },
  { key: "produce", label: "需制作" }, { key: "review", label: "待核实" },
  { key: "supplement", label: "待补发" }, { key: "done", label: "今日已发" },
  { key: "waiting", label: "间隔中" }, { key: "disabled", label: "已停用" },
]
const priority: Record<TaskKind, number> = { review: 0, publish: 1, produce: 2, waiting: 3, done: 4, disabled: 5 }
const shortDate = (date: string | null) => date ? date.slice(5).replace("-", "/") : "—"
const fullWindow = (cycle: Cycle) => cycle.start && cycle.end
  ? shortDate(cycle.start) + "–" + shortDate(cycle.end) : "待确认"
export default function DailyTaskBoard({ data, cycles, today, openPhone, createNote, goPhonePending, editNote, releaseNote, copy }: Props) {
  const [filter, setFilter] = useState<Filter>("all")
  const [order, setOrder] = useState("priority")
  const tasks = useMemo(() => buildDailyTasks(data.phones, data.notes, cycles, today), [data, cycles, today])
  const matches = (task: typeof tasks[number], key: Filter) =>
    key === "all" || (key === "supplement" ? task.kind !== "disabled" && task.supplement.length > 0 : task.kind === key)
  const count = (key: Filter) => tasks.filter(task => matches(task, key)).length
  const active = tasks.filter(task => task.kind !== "disabled")
  const readyCount = active.reduce((sum, task) => sum + task.ready.length, 0)
  const posted = tasks.reduce((sum, task) => sum + task.publishedToday, 0)
  const shown = tasks.filter(task => matches(task, filter)).sort((a,b) => order === "phone" ? a.phone.id.localeCompare(b.phone.id) :
    priority[a.kind] - priority[b.kind] ||
    (a.cycle.status === "overdue" ? 0 : 1) - (b.cycle.status === "overdue" ? 0 : 1) ||
    (a.cycle.start ?? "9999-12-31").localeCompare(b.cycle.start ?? "9999-12-31") ||
    a.phone.id.localeCompare(b.phone.id))
  const stats: { key: Filter; name: string; number: number; hint: string; icon: typeof Send; color: string }[] = [
    { key: "publish", name: "今日可发布", number: count("publish"), hint: "台 · 含超期及首次候选", icon: Send, color: "jade" },
    { key: "produce", name: "需要制作", number: count("produce"), hint: "台 · 到期或明日到期缺素材", icon: FileText, color: "amber" },
    { key: "review", name: "发布待核实", number: count("review"), hint: "台 · 未知历史先确认", icon: CalendarClock, color: "blue" },
    { key: "done", name: "今日已发布", number: posted, hint: "篇 · 按笔记去重", icon: CheckCircle2, color: "violet" },
  ]
  return <section aria-label="每日任务看板" className="daily-task-board">
    <div className="stats">{stats.map(({key, name, number, hint, icon: Icon, color}) =>
      <button className={"stat daily-stat" + (filter === key ? " selected" : "")} key={key} aria-pressed={filter === key} onClick={() => setFilter(filter === key ? "all" : key)}>
        <div className="stat-top"><span>{name}</span><span className={"stat-icon " + color}><Icon size={19} strokeWidth={1.8} /></span></div>
        <strong>{number}</strong><small>{hint}</small>
      </button>)}</div>
    <div className="card daily-card">
      <header className="card-head daily-head"><div><h2>每日任务看板</h2><p>{today} · {active.length} 台启用手机 · {readyCount} 篇新笔记就绪 · {count("supplement")} 台有待补发平台</p></div>
        <label className="daily-sort">排序 <select aria-label="任务排序" value={order} onChange={e => setOrder(e.target.value)}><option value="priority">任务优先级</option><option value="phone">手机编号</option></select></label>
      </header>
      <div className="daily-filters" aria-label="任务筛选">{groups.map(group => <button type="button" key={group.key}
        aria-pressed={filter === group.key} className={filter === group.key ? "active" : ""} onClick={() => setFilter(group.key)}>{group.label}<span>{count(group.key)}</span></button>)}</div>
      <div className="table-scroll"><table className="daily-table">
        <thead><tr><th scope="col">手机 / 内容定位</th><th scope="col">上次实际发布</th><th scope="col">建议发布窗口</th><th scope="col">素材库存</th><th scope="col">今日任务 / 推荐素材</th><th scope="col">快捷操作</th></tr></thead>
        <tbody>{shown.map(task => {
          const { phone, cycle, kind, ready, preparing, review, supplement } = task
          const candidate = kind === "review" ? review[0] : kind === "publish" ? ready[0] : kind === "produce" ? preparing[0] : ready[0]
          const path = candidate ? folderPath(candidate, data.series) : ""
          const first = kind === "publish" && !cycle.last
          return <tr key={phone.id}>
            <td><button className="phone-cell" onClick={() => openPhone(phone.id)}><span className="phone-number">{phone.id}</span><span><strong>{phone.account}</strong><small>{phone.positioning}</small></span></button></td>
            <td className="record-date">{cycle.last ?? "未登记"}{task.elapsed !== null && <small>已隔 {task.elapsed} 天</small>}</td>
            <td className="record-date" title={cycle.start && cycle.end ? cycle.start + " 至 " + cycle.end : undefined}>{fullWindow(cycle)}</td>
            <td><button className="daily-stock" onClick={() => goPhonePending(phone.id)}><strong>{ready.length}</strong> 篇就绪</button>{preparing.length > 0 && <small>制作中 {preparing.length} 篇</small>}{supplement.length > 0 && <small>待补发 {supplement.length} 篇</small>}</td>
            <td><span className={"daily-chip " + kind}><i />{task.label}</span>{candidate && <button className="daily-candidate" onClick={() => editNote(candidate)} title={candidate.folderName}>{candidate.folderName}</button>}{review.length > 1 && <small>另有 {review.length-1} 条待核实</small>}{first && <small>确认无漏登后再发布</small>}</td>
            <td><div className="daily-actions">
              {kind === "review" && candidate && <button className="button secondary small-button" onClick={() => editNote(candidate)}>核实记录</button>}
              {kind === "publish" && candidate && <><button className="button primary small-button" onClick={() => releaseNote(candidate)}><Send size={14} />登记发布</button><button className="text-button" onClick={() => goPhonePending(phone.id)}>选其他素材</button></>}
              {kind === "produce" && <button className="button secondary small-button" onClick={() => candidate ? editNote(candidate) : createNote(phone.id)}>{candidate ? "继续制作" : "新增笔记"}</button>}
              {(kind === "waiting" || kind === "done") && <button className="text-button" onClick={() => openPhone(phone.id)}>查看记录</button>}
              {kind !== "disabled" && kind !== "review" && supplement.length > 0 && <button className="text-button" onClick={() => releaseNote(supplement[0])}>登记补发</button>}
              {path && kind !== "disabled" && <button className="icon-button" title="复制素材路径" aria-label={candidate!.folderName + "复制路径"} onClick={() => copy(path)}><Copy size={15}/></button>}
            </div></td>
          </tr>
        })}{!shown.length && <tr><td colSpan={6}><div className="daily-empty"><FolderOpen size={20}/>当前筛选没有任务</div></td></tr>}</tbody>
      </table></div>
      <footer className="daily-foot">按实际发布日期计算周期；生成日期仅用于推荐较早素材。待核实与部分平台待补发不计入新笔记库存，登记发布前请确认实际已发平台。</footer>
    </div>
  </section>
}
