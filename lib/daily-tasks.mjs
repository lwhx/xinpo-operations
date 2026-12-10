// Pure task derivation; does not write publication dates or modify notes.
export function buildDailyTasks(phones, notes, cycles, today) {
  const tomorrow = new Date(today + "T00:00:00Z");
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const nextDay = tomorrow.toISOString().slice(0, 10);
  const byPhone = new Map();
  for (const note of notes) {
    if (!byPhone.has(note.phoneId)) byPhone.set(note.phoneId, []);
    byPhone.get(note.phoneId).push(note);
  }
  const cycleMap = new Map(cycles.map(cycle => [cycle.phoneId, cycle]));
  const chronological = (a, b) =>
    (a.generatedDate || "9999-12-31").localeCompare(b.generatedDate || "9999-12-31") ||
    (a.createdAt || "").localeCompare(b.createdAt || "") || a.id.localeCompare(b.id);
  return phones.map(phone => {
    const cycle = cycleMap.get(phone.id) || {phoneId: phone.id, last: null, start: null, end: null, status: "unrecorded"};
    const records = [...(byPhone.get(phone.id) || [])].sort(chronological);
    const entries = records.map(note => {
      const publications = Object.values(note.publications);
      const published = publications.some(p => p.status === "published");
      const missingDate = publications.some(p => p.status === "published" && !p.date);
      const unknown = publications.some(p => p.status === "unknown");
      const pending = publications.some(p => p.status === "pending");
      const publishedToday = publications.some(p => p.status === "published" && p.date === today);
      return {note, published, pending, review: missingDate || (note.materialStage !== "archived" && unknown), publishedToday};
    });
    const review = entries.filter(e => e.review).map(e => e.note);
    const fresh = entries.filter(e => !e.published && !e.review && e.pending && e.note.materialStage !== "archived");
    const ready = fresh.filter(e => e.note.materialStage === "ready").map(e => e.note);
    const preparing = fresh.filter(e => e.note.materialStage === "preparing").map(e => e.note);
    const supplement = entries.filter(e => e.published && !e.review && e.pending && e.note.materialStage === "ready").map(e => e.note);
    const publishedToday = entries.filter(e => e.publishedToday).length;
    let kind, label;
    const disabled = phone.enabled === false || phone.enabled === 0 || phone.isEnabled === false || phone.isEnabled === 0;
    if (disabled) { kind = "disabled"; label = "已停用"; }
    else if (review.length) { kind = "review"; label = "发布待核实"; }
    else if (publishedToday) { kind = "done"; label = "今日已登记发布"; }
    else if (cycle.status === "overdue" || cycle.status === "due") {
      if (ready.length) { kind = "publish"; label = cycle.status === "overdue" ? "超期 · 可发布" : "今日可发布"; }
      else { kind = "produce"; label = cycle.status === "overdue" ? "超期 · 缺素材" : "到期 · 需制作"; }
    } else if (!cycle.last) {
      if (ready.length) { kind = "publish"; label = "可首次发布 / 需确认历史"; }
      else { kind = "produce"; label = "无发布记录 · 需制作"; }
    } else if (!ready.length && cycle.start && cycle.start <= nextDay) {
      kind = "produce"; label = "明日到期 · 需制作";
    } else { kind = "waiting"; label = "发布间隔中"; }
    const elapsed = cycle.last ? Math.round((Date.parse(today + "T00:00:00Z") - Date.parse(cycle.last + "T00:00:00Z")) / 86400000) : null;
    return {phone, cycle, kind, label, ready, preparing, review, supplement, publishedToday, elapsed};
  }).sort((a,b) => a.phone.id.localeCompare(b.phone.id));
}
