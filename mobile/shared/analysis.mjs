import { sleepWindow, dayName, niceDate, shortTime, history, pairedNights } from './archive.mjs'
import {
  clock,
  activityName,
  kindOf,
  training,
  distance,
  pace,
  shift,
  daysThrough,
  validDay,
  todayCN,
} from './lib/core.mjs'
import { label, groups, session, muscleStats, groupOf, pickerOptions, fingerprint } from './lifts.mjs'
import { mealSlots, nutrientNames, nutrients, mealTitle, total, sumMeals } from './meals.mjs'
import { context } from './normalize.mjs'
import { muscles as muscleNames } from './lib/exercise.mjs'

const fmt = (v, d = 0) => (Number.isFinite(v) ? String(+v.toFixed(d)) : '—')
export const fmtNum = (v, d = 0) => fmt(v, d).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const measure = (n, unit, d = 0) => (n != null ? fmtNum(n, d) + ' ' + unit : '—')
const rate = (x) => measure(x, '次/分')
const minuteTime = (v) => (v == null ? '—' : Math.round(v / 60) + ' 分钟')
const targetNames = ['睡眠', '步数', '静息心率', '运动']
const metricKeys = ['sleep', 'steps', 'resting_hr', 'work']
const metricUnits = ['分钟', '步', '次/分', '分钟']
const datestring = (d) => niceDate(d) + '  ' + dayName(d)
const isWalk = (a) => /walk|hiking|步行|徒步/i.test(a.type)
const kinds = (a) => (kindOf(a) === 'other' && isWalk(a) ? 'walk' : kindOf(a))
const getter = (notes) => new Map(notes.edits.map((c) => [c.id, c]))
export function macro(values) {
  return nutrients.slice(1).map((k, i) => ({
    title: nutrientNames[i + 1],
    value: fmt(values[k], 1),
    unit: values[k] == null ? '' : 'g',
  }))
}
export function mealView(meal) {
  const z = total(meal.items, meal.net ?? null)
  return {
    id: meal.id,
    date: meal.date,
    title: mealTitle(meal.items),
    weight: z.weight == null ? '选填' : (meal.net != null ? '' : '约 ') + measure(z.weight, '克', 1),
    slot: meal.slot,
    slotTitle: mealSlots[meal.slot],
    calories: fmtNum(z.metrics.kcal),
    macros: macro(z.metrics),
    incomplete: nutrients.some((key) => z.metrics[key] == null),
    detail: meal.items.map((it, i) => ({ index: i, name: it.name, grams: measure(z.grams[i], '克', 1) })),
    parts: meal.items.map((it) => it.name).join('、'),
    net: meal.net,
  }
}
function mealDay(notes, date) {
  const meals = notes.meals.filter((m) => m.date === date).sort((a, b) => a.slot - b.slot)
  const aggregate = sumMeals(meals)
  return {
    date,
    label: niceDate(date),
    count: meals.length,
    calories: fmtNum(aggregate.kcal),
    macros: macro(aggregate),
    meals: meals.map(mealView),
    incomplete: nutrients.some((key) => aggregate[key] == null),
  }
}
function night(s) {
  if (!s) return { title: '—', range: '尚未收到睡眠数据', score: '—', stages: [], total: null }
  const parts = [
    ['深睡', 'deep_min'],
    ['浅睡', 'light_min'],
    ['快速眼动', 'rem_min'],
    ['清醒', 'awake_min'],
  ]
  const complete =
    parts.every(([, k]) => Number.isFinite(s[k])) &&
    Math.abs(s.total_min - s.deep_min - s.light_min - s.rem_min) < 3
  const sum = complete ? parts.reduce((n, [, k]) => n + s[k], 0) : 0
  return {
    date: s.date,
    title: shortTime(s.total_min),
    total: s.total_min ?? null,
    score: fmt(s.score),
    range: clock(s.start) + ' – ' + clock(s.end),
    stages: parts.map(([name, k]) => ({ name, value: shortTime(s[k]), fraction: sum ? s[k] / sum : 0 })),
    showBar: sum > 0,
  }
}
function basis(ctx) {
  const { night: n, past, base, change } = sleepWindow(ctx.data, ctx.day)
  const note =
    change == null
      ? n.total_min == null
        ? '尚未收到睡眠数据'
        : '等待更多有效夜晚'
      : past.length < 7
        ? '基线积累中，已有 ' + past.length + ' 晚'
        : change === 0
          ? '和前 7 个有效夜晚持平'
          : '比前 7 个有效夜晚平均' + (change > 0 ? '多 ' : '少 ') + Math.abs(change) + ' 分钟'
  return {
    ...night(n),
    note,
    baseline: shortTime(base),
    sample: past.map((s) => ({ date: s.date, label: datestring(s.date), value: shortTime(s.total_min) })),
  }
}
const trainings = (ctx, changes) =>
  ctx.acts.map((a, index) => {
    const k = kinds(a),
      rec = session(a, changes),
      t = training(a),
      meters = distance(a)
    const kind = rec.strength ? 'strength' : k,
      date = a.start_local.slice(0, 10)
    const distanceText = meters != null ? measure(meters / 1000, '公里', 2) : '—'
    const duration = minuteTime(t.time)
    return {
      index,
      id: a.id,
      kind,
      date,
      day: niceDate(date),
      start: clock(a.start_local),
      title: activityName(a),
      duration,
      seconds: t.time,
      detail:
        (t.corrected ? '已修正 · ' : '') +
        ((k === 'walk' || k === 'run') && meters > 0 ? distanceText : duration),
      avgHR: fmt(a.avg_hr),
      maxHR: fmt(a.max_hr),
      distance: distanceText,
      sets: fmt(rec.count),
      manual: !!a.manual_activity,
      pace: (k === 'run' || k === 'walk') && t.time > 0 && meters > 0 ? pace(t.time, meters) : '',
      corrected: !!t.corrected,
      hint: t.note || '',
      changed: rec.applied,
      stale: rec.stale,
    }
  })
function daily(ctx, activities, d) {
  const r = ctx.data.daily.get(d) || {},
    a = activities.filter((x) => x.date === d),
    complete = ctx.data.coverage.has(d)
  const partial = ctx.data.raw.coverage?.partial?.includes(d) || false
  const numeric = a.length
    ? a.every((x) => x.seconds != null)
      ? a.reduce((n, x) => n + x.seconds, 0) / 60
      : null
    : complete
      ? 0
      : null
  return {
    date: d,
    label: datestring(d),
    steps: fmtNum(r.steps),
    rest: fmt(r.resting_hr),
    pressure: fmt(r.stress_avg),
    low: fmt(r.min_hr),
    high: fmt(r.max_hr),
    minutes: fmt(numeric),
    activities: a,
    complete,
    partial,
    sleep: night(ctx.data.sleep.get(d)),
    note: a.length
      ? partial
        ? '仅统计手表中可见的记录'
        : a.length + ' 次活动'
      : complete
        ? '当天暂无已记录活动'
        : '没有可见活动，完整性未知',
  }
}
// The audit covers completed calendar days. An absent workout may be an unknown query,
// a partial Apple Health view, or a verified empty list. Keep these states distinct.
function auditWeek(ctx) {
  const source = ctx.data
  const apple = source.provider === 'apple'
  const rows = daysThrough(ctx.previous, 7)
    .reverse()
    .map((date) => {
      const r = source.daily.get(date) || {}
      const s = source.sleep.get(date)
      const acts = source.activities.get(date) || []
      const checked = !apple && source.coverage.has(date) && !source.raw.coverage?.partial?.includes(date)
      const hasSteps = Number.isFinite(r.steps)
      const hasDaily =
        hasSteps || ['resting_hr', 'min_hr', 'max_hr', 'stress_avg'].some((k) => Number.isFinite(r[k]))
      const hasSleep = s?.total_min > 0
      const incomplete = acts.some((a) => !(training(a).time > 0))
      const corrected = acts.some((a) => training(a).corrected)
      const status = acts.length
        ? acts.length + ' 次' + (checked ? '' : ' 可见')
        : checked
          ? '0 次'
          : apple
            ? '未见'
            : '待核对'
      const flags = []
      if (!hasSleep) flags.push('睡眠时长缺测')
      if (!hasDaily) flags.push('日常缺测')
      else if (!hasSteps) flags.push('步数缺测')
      if (!apple && !checked) flags.push('活动覆盖待核对')
      if (incomplete) flags.push('活动时长缺测')
      if (corrected) flags.push('有时长修正')
      return {
        date,
        label: datestring(date),
        short: date.slice(5).replace('-', '/'),
        sleep: hasSleep
          ? Math.floor(Math.round(s.total_min) / 60) +
            'h' +
            String(Math.round(s.total_min) % 60).padStart(2, '0')
          : '—',
        steps: fmtNum(r.steps),
        rest: fmt(r.resting_hr),
        activity: status,
        checked,
        hasSleep,
        hasDaily,
        hasSteps,
        incomplete,
        corrected,
        flags: flags.join(' · '),
      }
    })
  const nights = rows.filter((r) => r.hasSleep).length
  const steps = rows.filter((r) => r.hasSteps).length
  const complete = rows.filter((r) => r.checked).length
  const flagged = rows.filter((r) => r.flags).length
  const summary =
    '睡眠 ' +
    nights +
    '/7 · 步数 ' +
    steps +
    '/7 · ' +
    (apple ? '活动仅限可见' : '活动核实 ' + complete + '/7')
  const description = apple
    ? 'Apple 健康仅返回已授权且可见的活动。「未见」不代表休息。'
    : '「0 次」表示已核对的活动列表为空。「可见」只统计已取得的活动，可能还有漏项。'
  return { summary, flagged, rows, description, nights, steps, complete }
}

function trend(ctx, keyIndex = 0, span = 7) {
  const key = metricKeys[keyIndex] || 'sleep'
  const h = history(ctx, key, span)
  const enough = h.count >= Math.ceil(0.7 * span) && h.before.count >= Math.ceil(0.7 * span)
  const diff = enough ? Math.round(h.avg - h.before.avg) : null
  const max = Math.max(1, ...h.values.filter(Number.isFinite))
  const pairs = pairedNights(ctx, Math.max(28, span))
  const unit = metricUnits[keyIndex]
  const human = (v) => (v == null ? '—' : key === 'sleep' ? shortTime(v) : measure(v, unit))
  return {
    audit: auditWeek(ctx),
    partial: ctx.data.provider === 'apple',
    title: targetNames[keyIndex],
    asOf: niceDate(h.dates.at(-1)),
    n: h.count,
    previousN: h.before.count,
    dayScope:
      key === 'work' && ctx.data.provider === 'apple'
        ? '只按可见且时长齐全的活动日求平均。没有返回活动的日期未按休息日计算。'
        : '',
    span,
    mean: human(h.avg),
    previous: human(h.before.avg),
    comparison:
      diff == null
        ? '两个时段的有效记录各满 70% 后比较'
        : !diff
          ? '和前 ' + span + ' 天持平'
          : '比前 ' + span + ' 天日均' + (diff > 0 ? '多 ' : '少 ') + Math.abs(diff) + ' ' + unit,
    bars: h.dates.map((date, i) => {
      const n = h.values[i]
      return {
        date,
        day: datestring(date),
        label: dayName(date).slice(-1),
        value: human(n),
        missing: n == null,
        tiny:
          n == null
            ? '缺'
            : key === 'sleep'
              ? Math.floor(Math.round(n) / 60) + 'h' + String(Math.round(n) % 60).padStart(2, '0')
              : fmt(n),
        fraction: n == null ? null : n / max,
      }
    }),
    first: niceDate(h.dates[0]),
    last: niceDate(h.dates.at(-1)),
    pairSpan: Math.max(28, span),
    insight:
      pairs.delta == null
        ? '还需要更多可对照的夜晚'
        : Math.abs(pairs.delta) < 10
          ? '两组的平均睡眠时长接近'
          : '晚练后的睡眠平均' + (pairs.delta > 0 ? '长 ' : '短 ') + Math.abs(pairs.delta) + ' 分钟',
    comparisons: [
      { group: '20 点前结束', n: pairs.early.n, value: shortTime(pairs.early.avg) },
      { group: '20 点及以后', n: pairs.late.n, value: shortTime(pairs.late.avg) },
    ],
    paired: [...pairs.earlyDays, ...pairs.lateDays]
      .sort((a, b) => b.day.localeCompare(a.day))
      .map((r) => ({
        date: shift(r.day, 1),
        label: niceDate(r.day) + ' ' + r.time + ' 结束',
        value: shortTime(r.sleep),
      })),
  }
}
export function present(archive, notes, args = {}) {
  const ctx = context(archive),
    changes = getter(notes)
  const acts = trainings(ctx, changes)
  const end = ctx.previous,
    start = shift(end, -6),
    recent = ctx.acts.filter((a) => a.start_local.slice(0, 10) >= start && a.start_local.slice(0, 10) <= end)
  const muscles = muscleStats(recent, changes),
    max = Math.max(1, ...muscles.counts)
  const date = validDay(args.mealDay) ? args.mealDay : ctx.day
  const verifiedWeek = daysThrough(end, 7).every((day) => ctx.data.coverage.has(day))
  const ranks = groups
    .map((name, i) => ({ name, count: muscles.counts[i], fraction: muscles.counts[i] / max, id: i }))
    .sort((a, b) => b.count - a.count)
  return {
    day: ctx.day,
    dayLabel: datestring(ctx.day),
    provider: ctx.data.provider,
    night: basis(ctx),
    yesterday: daily(ctx, acts, ctx.previous),
    food: mealDay(notes, date),
    foodDates: Array.from(new Set(notes.meals.map((m) => m.date)))
      .filter((d) => d !== date)
      .sort()
      .reverse(),
    sessions: acts,
    training: {
      start: niceDate(start),
      end: niceDate(end),
      total: muscles.total || (verifiedWeek && !muscles.unknown ? 0 : null),
      unclassified: muscles.total - muscles.main,
      unknown: muscles.unknown,
      groups: ranks,
      top: ranks.filter((x) => x.count).slice(0, 3),
      muscles: [...muscles.tags].map((tag) => ({
        tag,
        name: muscleNames[tag],
        rows: muscles.citations.get(tag),
      })),
    },
    trend: trend(
      ctx,
      Number.isInteger(args.key) && args.key >= 0 && args.key <= 3 ? args.key : 0,
      [7, 28, 90].includes(args.span) ? args.span : 7
    ),
  }
}
export function dayDetail(archive, notes, date) {
  if (!validDay(date)) throw Error('日期无效。')
  const ctx = context(archive),
    acts = trainings(ctx, getter(notes))
  return {
    ...daily(ctx, acts, date),
    food: mealDay(notes, date),
    source: { sleep: ctx.data.sleep.get(date) ?? null, daily: ctx.data.daily.get(date) ?? null },
  }
}
export function liftLabel(r) {
  return (
    r.sets +
    ' 组' +
    (r.reps == null ? ' · 次数未知' : ' × ' + r.reps + ' 次') +
    (r.bw ? ' · 自重' : r.kg == null ? ' · 重量未知' : ' · ' + fmt(r.kg, 2) + ' kg')
  )
}
export function activityDetail(archive, notes, index) {
  const ctx = context(archive),
    changes = getter(notes),
    a = ctx.acts[index]
  if (!a) throw Error('找不到这次训练，请刷新。')
  const s = session(a, changes)
  const old = changes.get(a.id)
  const show = (x) => ({ title: label(x), text: liftLabel(x), group: Math.max(0, groupOf(x.move)), ...x })
  return {
    ...trainings(ctx, changes)[index],
    source: a,
    base: fingerprint(a),
    expected: old ?? null,
    rows: s.rows.map(show),
    original: s.raw.map(show),
    ungrouped: s.ungrouped,
    suspended: s.stale ? old.rows.map(show) : [],
    choices: s.strength
      ? groups.map((name, i) => ({
          name,
          values: pickerOptions(i, ctx.acts, changes).map((o) => ({ ...o, title: label(o) })),
        }))
      : [],
  }
}
