import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { call as E, invoke } from '../engine.mjs'
import { sampleArchive, pairedNights } from '../archive.mjs'
import { context, project } from '../normalize.mjs'
import { catalog, session } from '../lifts.mjs'
import { total, sumMeals } from '../meals.mjs'

const require = createRequire(import.meta.url)
const bundled = require('../../miniprogram/lib/engine.js')
const id = 'demo-1'
const source = () => E('demo')
const date = '2026-06-18'
const meal = (id, net = null) => ({
  id,
  action: 'meal',
  net,
  date,
  slot: 1,
  sample: false,
  items: E('sampleMeal').items,
})
const notes = (meals) => ({ meals, edits: [] })
const edit = () => ({
  id,
  index: 0,
  action: 'lift',
  which: 1,
  row: { move: 'incline', specific: '上斜杠铃卧推', sets: 1, reps: 7, kg: 40.5, bw: false },
})
const predict = (s, change) => E('change', { ...s, change, demo: true })

test('identical logic in both distributions and JavaScriptCore string bridge', () => {
  const env = vm.createContext({})
  vm.runInContext(readFileSync(new URL('../../miniprogram/lib/engine.js', import.meta.url), 'utf8'), env)
  const sample = source()
  for (const op of ['demo', 'view', 'activity', 'day']) {
    const x = { ...sample, index: 0, date }
    assert.deepEqual(
      JSON.parse(env.WristEngine.invoke(op, JSON.stringify(x))),
      JSON.parse(invoke(op, JSON.stringify(x)))
    )
    assert.deepEqual(E(op, x), bundled.call(op, x))
  }
  assert.ok(JSON.parse(invoke('import', '{')).error)
})

test('demo is deterministic and isolated from real logs', () => {
  const s = source(),
    v = E('view', s)
  assert.equal(v.night.title, '7 小时 42 分')
  assert.equal(v.night.sample.length, 7)
  assert(!v.night.sample.some((d) => d.date === date))
  assert.equal(v.training.total, 30)
  assert.equal(v.yesterday.steps, '8,426')
  assert.equal(v.trend.insight, '晚练后的睡眠平均短 18 分钟')
  assert.deepEqual(
    v.trend.comparisons.map((x) => x.n),
    [5, 5]
  )
  assert.equal(E('blank').notes.meals.length, 0)
  assert.throws(() => E('notes', { notes: s.notes }))
  assert.throws(() => E('change', { ...s, change: { ...meal('new'), sample: true } }))
  assert.throws(() => predict(s, meal('q')))
})

test('patterns compare valid nights and exclude the current night', () => {
  const s = source(),
    index = s.archive.sleep.findIndex((d) => d.date === '2026-06-17')
  s.archive.sleep.splice(index, 1)
  const v = E('view', s)
  assert.equal(v.night.sample[0].date, '2026-06-16')
  assert.equal(v.night.sample.length, 7)
  s.archive.sleep = s.archive.sleep.slice(-4)
  const short = E('view', s)
  assert.match(short.night.note, /积累/)
  assert.match(short.trend.comparison, /70%/)
  assert.match(short.trend.insight, /更多/)
})

test('trends cover correct dates, 7/28/90 ranges and missing vs observed zero', () => {
  for (const span of [7, 28, 90])
    for (const key of [0, 1, 2, 3]) {
      const v = E('view', { ...source(), span, key })
      assert.equal(v.trend.bars.length, span)
      assert.equal(v.trend.bars.at(-1).date, key ? '2026-06-17' : date)
    }
  const a = source().archive
  a.activities = []
  a.coverage.activities = ['2026-06-17']
  const result = E('view', { archive: a, notes: notes([]), key: 3 })
  assert.equal(result.trend.bars.at(-1).tiny, '0')
  assert.equal(result.trend.bars.at(-2).missing, true)
  const empty = E('view', E('blank', { day: date }))
  assert.equal(empty.yesterday.minutes, '—')
  assert.equal(empty.food.calories, '—')
  assert.equal(empty.night.score, '—')
})

test('Apple Health partial sessions are labeled and cannot imply an empty day', () => {
  const { archive, notes } = source()
  archive.provider = 'apple'
  archive.coverage = { activities: [], partial: archive.activities.map((a) => a.start_local.slice(0, 10)) }
  const v = E('view', { archive, notes, key: 3 })
  assert(v.trend.partial)
  assert(v.yesterday.partial)
  assert(!v.yesterday.complete)
  assert.equal(v.trend.paired.length, 10)
  assert.equal(E('day', { archive, notes, date: '2026-06-15' }).minutes, '—')
})

test('a prior session extending past sleep onset is never paired, nor is a superseding overnight session', () => {
  const a = source().archive
  const now = () => pairedNights(context(a)).earlyDays.some((d) => d.day === '2026-06-17')
  assert(now())
  const entry = a.activities.find((r) => r.id === id)
  entry.elapsed_sec = 6 * 3600
  assert(!now())
  delete entry.elapsed_sec
  a.activities.push({
    id: 'over',
    type: 'strength_training',
    start_local: '2026-06-18 00:20:00',
    duration_sec: 90,
  })
  a.sleep.at(-1).start = '2026-06-18 01:00:00'
  assert(!now())
  a.activities.pop()
  assert(now())
  entry.start_precision = 'date'
  assert(!now())
})

test('projection uses a 190 day window, drops raw identifiers, GPS, comments and duplicate timed sets', () => {
  const raw = sampleArchive()
  raw.email = 'test@example.invalid'
  raw.sleep.unshift({ date: '2025-01-01', total_min: 400 })
  const a = raw.activities.at(-1)
  a.location = 'private-location'
  a.garmin.user = { profile: 'person' }
  a.garmin.fit.set_mesgs.push({ ...a.garmin.fit.set_mesgs[0] })
  raw.daily.push({ date: '2026-06-17', steps: null, stress_avg: 24 })
  raw.activities.push({ id: a.id, start_local: a.start_local, avg_hr: 123 })
  const s = project(raw),
    r = s.activities.find((x) => x.id === a.id)
  assert(!/private-location|person|test@example/.test(JSON.stringify(s)))
  assert.equal(r.garmin.fit.set_mesgs.length, 10)
  assert.equal(r.avg_hr, 123)
  assert.equal(s.daily.at(-1).steps, 8426)
  assert.equal(s.daily.at(-1).stress_avg, 24)
  assert(!s.sleep.some((x) => x.date === '2025-01-01'))
  assert.deepEqual(project(s), s)
})

test('exercise catalog and real source rows, no rest intervals', () => {
  const s = source(),
    item = E('activity', { ...s, id })
  assert.equal(catalog.length, 6)
  assert.equal(catalog.flat().length, 43)
  assert.deepEqual(
    item.rows.map((r) => r.sets),
    [4, 3, 3]
  )
  assert.equal(item.rows[0].title, '平板杠铃卧推')
  assert.equal(item.source.garmin.fit.set_mesgs.length, 10)
  assert.equal(item.choices[0].values[0].source, '手表记录')
  assert.equal(item.original.length, 3)
})

test('single set edits split contiguous groups and can be fully restored', () => {
  const s = source(),
    before = JSON.stringify(s.archive)
  s.notes = predict(s, edit())
  const v = E('activity', { ...s, id })
  assert.deepEqual(
    v.rows.map((r) => r.sets),
    [1, 1, 2, 3, 3]
  )
  assert.equal(v.rows[1].kg, 40.5)
  assert.equal(v.rows[1].reps, 7)
  assert.equal(v.rows[0].kg, 40)
  assert.equal(v.sets, '10')
  assert.equal(v.original[0].sets, 4)
  assert.deepEqual(
    v.rows.flatMap((r) => r.indexes),
    Array.from({ length: 10 }, (_, i) => i)
  )
  s.notes = predict(s, { id, action: 'reset' })
  assert.deepEqual(s, source())
  assert.equal(JSON.stringify(s.archive), before)
})

test('set corrections cannot silently target a changed watch session', () => {
  const s = source(),
    original = E('activity', { ...s, id })
  s.notes = predict(s, edit())
  assert.throws(() => predict(s, { ...edit(), expected: null }))
  const a = s.archive.activities.find((x) => x.id === id)
  a.garmin.fit.set_mesgs[1].weight = 53
  const detail = E('activity', { ...s, id })
  assert(detail.stale && !detail.changed)
  assert.equal(detail.rows[1].kg, 53)
  assert.equal(detail.suspended[1].kg, 40.5)
  assert.throws(() => predict(s, { ...edit(), base: original.base }))
  s.notes = predict(s, { id, action: 'reset' })
  assert.throws(() => predict(s, { ...edit(), base: original.base }))
})

test('summary-only Apple session supports manual notes and delete, unknown load vs zero vs bodyweight', () => {
  const s = source(),
    a = s.archive.activities.find((x) => x.id === id)
  delete a.garmin
  assert.equal(E('activity', { ...s, id }).sets, '—')
  const change = {
    ...edit(),
    which: -1,
    row: { move: 'pull_up', sets: 4, reps: 5, kg: null, bw: true, specific: '' },
  }
  s.notes = predict(s, change)
  assert.match(E('activity', { ...s, id }).rows[0].text, /自重/)
  s.notes = predict(s, { ...change, row: { ...change.row, bw: false, kg: 0 } })
  assert.match(E('activity', { ...s, id }).rows[0].text, /0 kg/)
  s.notes = predict(s, { ...change, row: { ...change.row, bw: false, kg: null } })
  assert.match(E('activity', { ...s, id }).rows[0].text, /未知/)
  s.notes = predict(s, { id, index: 0, action: 'drop' })
  assert.equal(s.notes.edits.length, 0)
})

test('bad sets and portions are rejected instead of coerced', () => {
  for (const patch of [
    { sets: 0 },
    { reps: 2.5 },
    { kg: -1 },
    { sets: 101 },
    { move: 'not_an_exercise' },
    { bw: true, kg: 10 },
  ]) {
    assert.throws(() => predict(source(), { ...edit(), row: { ...edit().row, ...patch } }))
  }
  for (const text of ['-1', '0', '10001', '1.55', '1e3', 'hello']) assert.throws(() => E('net', { text }))
  assert.equal(E('net', { text: '  ' }).grams, null)
  assert.equal(E('net', { text: '400.5' }).grams, 400.5)
  assert.deepEqual(
    [5, 9, 10, 14, 15, 16, 17, 20, 21].map((hour) => E('slot', { hour }).slot),
    [0, 0, 1, 1, 3, 3, 2, 2, 3]
  )
})

test('meal calories are per 100 g, reweighing never fills unknown nutrients', () => {
  const m = meal('lunch')
  assert.equal(E('mealView', { meal: m }).calories, '620')
  assert.equal(E('mealView', { meal: { ...m, net: 500 } }).calories, '689')
  assert.deepEqual(
    E('mealView', { meal: m }).macros.map((x) => x.value),
    ['38', '76', '18', '6']
  )
  m.items[0].fiber = null
  assert.equal(sumMeals([m, meal('dinner')]).fiber, null)
  assert.equal(sumMeals([m, meal('dinner')]).kcal, 1240)
  m.items[0].amount = null
  assert.equal(total(m.items, 500).metrics.kcal, null)
  assert.equal(total(m.items.slice(0, 1), 100).metrics.kcal, 214)
})

test('merge preserves independent edits and detects edit/delete on same id', () => {
  const base = notes([meal('m')]),
    local = notes([meal('m', 100), meal('a')]),
    remote = notes([meal('r'), meal('m', 120)])
  assert.throws(() => E('merge', { base, local, remote }))
  const choice = E('plan', { base, local, remote, prefer: 'remote' })
  assert.equal(choice.conflicts.length, 1)
  assert.equal(choice.notes.meals.find((x) => x.id === 'm').net, 120)
  assert.deepEqual(choice.notes.meals.map((x) => x.id).sort(), ['a', 'm', 'r'])
  const removed = E('plan', { base, local, remote: notes([]), prefer: 'remote' })
  assert.equal(removed.conflicts.length, 1)
  assert.deepEqual(
    removed.notes.meals.map((x) => x.id),
    ['a']
  )
})

test('unconfirmed long strength session excluded, supported equipment correction shown separately', () => {
  const s = source(),
    a = s.archive.activities.find((x) => x.id === id)
  a.duration_sec = 14000
  assert.equal(E('activity', { ...s, id }).seconds, null)
  assert.equal(E('view', s).yesterday.minutes, '—')
  a.manual_activity = { duration_sec: 2260, distance_m: 1200 }
  const v = E('activity', { ...s, id })
  assert(v.corrected && v.manual)
  assert.equal(v.seconds, 2260)
  assert.equal(v.source.duration_sec, 14000)
})

test('unrecognized types stay visible, pace is measured per kilometre', () => {
  const s = source()
  s.archive.activities.unshift({
    type: 'new_activity',
    start_local: '2026-06-17 09:00:00',
    duration_sec: 812,
  })
  const v = E('view', s)
  assert(v.yesterday.activities.some((a) => a.title === 'new_activity'))
  assert.equal(v.sessions.find((a) => a.kind === 'run').pace, '6′55″/公里')
})

test('only an entirely verified empty week is reported as zero work sets', () => {
  const { archive, notes } = source()
  archive.activities = []
  assert.equal(E('view', { archive, notes }).training.total, 0)
  const day = archive.coverage.activities.at(-1)
  archive.coverage.partial = [day]
  const incomplete = project(archive)
  assert(!incomplete.coverage.activities.includes(day))
  assert.equal(E('view', { archive: incomplete, notes }).training.total, null)
  archive.coverage.partial = []
  archive.sync = { pending: { activities: [day] } }
  assert.equal(E('view', { archive: project(archive), notes }).training.total, null)
})

test('an old Apple import cannot certify days with no visible activities', () => {
  const { archive, notes } = source()
  archive.provider = 'apple'
  const apple = project(archive)
  assert.deepEqual(apple.coverage.activities, [])
  assert(apple.coverage.partial.includes('2026-06-17'))
  assert.equal(E('day', { archive: apple, notes, date: '2026-06-15' }).minutes, '—')
  assert.deepEqual(project(apple), apple)
})

test('the Apple activity mean explains its denominator and exposes the prior valid-day count', () => {
  const { archive, notes } = source()
  archive.provider = 'apple'
  archive.coverage = { activities: [] }
  archive.activities = archive.activities.filter((x) => x.start_local.slice(0, 10) >= '2026-06-11')
  const v = E('view', { archive, notes, key: 3 })
  assert.match(v.trend.dayScope, /活动日/)
  assert.equal(v.trend.previousN, 0)
  assert.equal(v.trend.previous, '—')
  assert.match(v.trend.comparison, /70%/)
  assert.equal(E('view', { archive, notes, key: 0 }).trend.dayScope, '')
})

test('invalid pulse sentinels cannot break sync or replace a valid reading', () => {
  const archive = {
    as_of: date,
    provider: 'apple',
    daily: [
      { date: '2026-06-17', steps: 0, resting_hr: 54, max_hr: 130 },
      { date: '2026-06-17', resting_hr: 0, max_hr: 65535, min_hr: -1 },
    ],
    sleep: [{ date, total_min: 0 }],
    activities: [
      { id: 'a', type: 'running', start_local: '2026-06-17 19:00:00', avg_hr: 65535, max_hr: 180 },
    ],
  }
  const s = project(archive)
  assert.deepEqual(s.daily[0], { date: '2026-06-17', steps: 0, resting_hr: 54, max_hr: 130 })
  assert.equal(s.activities[0].max_hr, 180)
  assert.equal(s.activities[0].avg_hr, undefined)
  assert.equal(s.sleep[0].total_min, undefined)
})

test('week review keeps sleep, steps and activity coverage independent of chart window', () => {
  const input = {
    provider: 'garmin',
    as_of: '2026-07-01',
    sleep: [
      { date: '2026-07-01', total_min: 481 },
      { date: '2026-06-30', total_min: 427 },
    ],
    daily: [
      { date: '2026-06-30', steps: 0 },
      { date: '2026-06-29', steps: 8011 },
      { date: '2026-06-28', resting_hr: 58 },
    ],
    activities: [{ id: 'm', type: 'walking', start_local: '2026-06-27 09:28:00' }],
    coverage: { activities: ['2026-06-30', '2026-06-28'], partial: ['2026-06-28'] },
  }
  const archive = E('import', { archive: input, provider: 'garmin' })
  const view = (span) => E('view', { archive, span, notes: E('blank').notes }).trend.audit
  const a = view(7)
  assert.deepEqual(a, view(90))
  assert.equal(a.complete, 1)
  assert.equal(a.steps, 2)
  assert.equal(a.nights, 1)
  const [latest, previous, third, fourth] = a.rows
  assert.deepEqual(
    [latest.date, latest.sleep, latest.steps, latest.activity],
    ['2026-06-30', '7h07', '0', '0 次']
  )
  assert.equal(previous.activity, '待核对')
  assert.equal(third.rest, '58')
  assert.equal(third.steps, '—')
  assert.ok(third.hasDaily)
  assert.equal(fourth.activity, '1 次 可见')
  assert.ok(fourth.incomplete)
  assert.equal(a.rows.at(-1).date, '2026-06-24')
})
test('visible Apple Health activity omissions never count as verified zero', () => {
  const src = { ...sampleArchive(), provider: 'apple' }
  const archive = E('import', { archive: src, provider: 'apple' })
  const a = E('view', { archive, notes: E('blank').notes }).trend.audit
  assert.equal(a.complete, 0)
  assert.ok(a.rows.every((r) => !r.checked && (r.activity === '未见' || r.activity.endsWith('可见'))))
})
