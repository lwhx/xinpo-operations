import assert from "node:assert/strict"
import { test } from "node:test"
import { buildDailyTasks } from "../lib/daily-tasks.mjs"

const phone = (id, extra={}) => ({id,account:"test",positioning:"test",...extra})
const note = (id,phoneId,materialStage,states,generatedDate="2026-12-05") => ({
  id, phoneId, materialStage, generatedDate, createdAt:generatedDate+"T00:00:00Z",
  publications:Object.fromEntries(states.map(([status,date],i)=>[String(i),{status,date:date??null}])),
})
const cycle = (phoneId,last,start,end,status) => ({phoneId,last,start,end,status})
const today = "2026-12-10"
test("all 13 phones, date windows, first release, review, supplement, archive, skip, disabled", () => {
  const phones = Array.from({length:13},(_,i)=>phone(String(i+1).padStart(2,"0"),i===12?{enabled:false}:{}))
  const cycles = [
    cycle("01","2026-12-05","2026-12-08","2026-12-09","overdue"),
    cycle("02","2026-12-06","2026-12-09","2026-12-10","due"),
    cycle("03","2026-12-08","2026-12-11","2026-12-12","waiting"),
    cycle("04","2026-12-09","2026-12-12","2026-12-13","waiting"),
    cycle("07",today,"2026-12-13","2026-12-14","waiting"),
    cycle("08","2026-12-06","2026-12-09","2026-12-10","due")
  ]
  const notes = [
    note("old","01","ready",[["pending"]],"2026-12-03"),note("new","01","ready",[["pending"]]),
    note("prep","02","preparing",[["pending"]]),note("first","05","ready",[["pending"]]),
    note("unknown","06","ready",[["unknown"]]),note("done","07","ready",[["published",today],["pending"]]),
    note("partial","08","ready",[["published","2026-12-06"],["pending"]]),
    note("archived","09","archived",[["pending"]]),note("missing","10","archived",[["published"]]),
    note("skipped","11","ready",[["skipped"]]),note("unknownPending","12","ready",[["unknown"],["pending"]]),
    note("disabled","13","ready",[["pending"]])
  ]
  const before = JSON.stringify({phones,notes,cycles})
  const rows = buildDailyTasks(phones,notes,cycles,today)
  assert.deepEqual(rows.map(r=>r.kind),["publish","produce","produce","waiting","publish","review","done","produce","produce","review","produce","review","disabled"])
  assert.equal(rows[0].ready[0].id,"old")
  assert.equal(rows[1].preparing.length,1)
  assert.equal(rows[6].publishedToday,1)
  assert.equal(rows[6].supplement.length,1)
  assert.equal(rows[6].ready.length,0)
  assert.equal(rows[7].supplement.length,1)
  for (const i of [8,10,11]) assert.equal(rows[i].ready.length,0)
  assert.equal(rows[0].elapsed,5)
  assert.equal(rows[4].elapsed,null)
  assert.equal(JSON.stringify({phones,notes,cycles}),before)
})
test("year rollover and generation date does not become publication date", () => {
  const r=buildDailyTasks([phone("01")],[],[cycle("01","2026-12-29","2027-01-01","2027-01-02","waiting")],"2026-12-31")
  assert.equal(r[0].kind,"produce")
  const first=buildDailyTasks([phone("01")],[note("first","01","ready",[["pending"]])],[],today)[0]
  assert.equal(first.kind,"publish")
  assert.equal(first.cycle.last,null)
})
