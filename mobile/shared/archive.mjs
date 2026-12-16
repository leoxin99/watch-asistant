import {
  indexArchive,
  shift,
  validDay,
  training,
  daysThrough,
  mean,
  kindOf,
  clock,
  valid,
  stamp,
} from './lib/core.mjs'
export const dayName = (d) =>
  ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(d + 'T12:00Z').getUTCDay()]
export const niceDate = (d) => Number(d.slice(5, 7)) + '月' + Number(d.slice(8)) + '日'
export const shortTime = (mins) =>
  !Number.isFinite(mins)
    ? '—'
    : Math.round(mins) >= 60
      ? Math.floor(Math.round(mins) / 60) + ' 小时 ' + (Math.round(mins) % 60) + ' 分'
      : Math.round(mins) + ' 分'
const dateTime = (seconds) => new Date(seconds * 1000).toISOString().replace('T', ' ').slice(0, 19)
// Project exports use Beijing wall time, either naive or explicitly +08:00.
// Comparing a date alone, or a timestamp from another zone, would invent its order.
const sec = (s) => {
  if (
    typeof s !== 'string' ||
    !/^\d{4}-\d\d-\d\d[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?(?:\+08:00)?$/.test(s) ||
    !validDay(s.slice(0, 10))
  )
    return NaN
  return stamp(s.replace(/\+08:00$/, ''))
}
export const fakeDay = '2026-06-18'
export function sampleArchive() {
  const raw = {
    as_of: fakeDay,
    provider: 'garmin',
    sleep: [],
    daily: [],
    activities: [],
    coverage: { activities: [] },
  }
  const sleepMinutes = [462, 425, 436, 471, 408, 459, 446, 421]
  for (let i = 99; i >= 0; i--) {
    const date = shift(fakeDay, -i)
    const afterLate = (i + 1) % 6 === 4
    const minutes =
      sleepMinutes[i] ?? Math.round(448 + 18 * Math.sin(i) + 19 * Math.cos(i * 1.81) - (afterLate ? 46 : 0))
    const awake = i === 0 ? 18 : 12 + (i % 17)
    const end = sec(date + ' 07:24:00') + (i % 6) * 180
    const deep = i === 0 ? 82 : 70 + (i % 8) * 2,
      rem = i === 0 ? 104 : 90 + (i % 12)
    if (i !== 11 && i !== 33)
      raw.sleep.push({
        date,
        total_min: minutes,
        score: i === 0 ? 87 : Math.round(minutes / 5.48),
        deep_min: deep,
        light_min: minutes - deep - rem,
        rem_min: rem,
        awake_min: awake,
        start: dateTime(end - (minutes + awake) * 60),
        end: dateTime(end),
      })
    if (i === 0) continue
    raw.daily.push({
      date,
      resting_hr: [0, 54, 55, 52, 57, 56, 51, 54][i] ?? Math.round(55 + 3 * Math.sin(i)),
      steps: i === 1 ? 8426 : Math.round(8600 + 3200 * Math.sin(i * 2.1)),
      stress_avg: i === 1 ? 29 : 28 + (i % 8),
      min_hr: 45 + (i % 3),
      max_hr: i === 1 ? 148 : 118 + (i % 49),
    })
    raw.coverage.activities.push(date)
    const block = i % 6
    if (block === 0 || block === 3) continue
    const lift = block === 1 || block === 4,
      run = block === 2
    const start = sec(date + { 1: ' 19:10:00', 4: ' 20:25:00', 2: ' 07:20:00', 5: ' 17:30:00' }[block])
    const a = {
      id: 'demo-' + i,
      type: lift ? 'strength_training' : run ? 'running' : 'walking',
      start_local: dateTime(start),
      start_gmt: dateTime(start - 8 * 3600),
      duration_sec: lift ? (block === 1 ? 2520 : 2340) : run ? 2160 : 1470,
      avg_hr: lift ? 112 : run ? 139 : 99,
      max_hr: lift ? 148 : run ? 154 : 114,
    }
    if (!lift) a.distance_m = run ? 5200 : 1900
    else {
      const set_mesgs = []
      const specs =
        block === 1
          ? [
              [0, 1, 4, 8, 40],
              [24, null, 3, 10, 15],
              [30, null, 3, 12, 12.5],
            ]
          : [
              [23, null, 4, 10, 35],
              [21, 1, 3, 10, 30],
              [7, null, 3, 12, 8],
            ]
      let at = start - 8 * 3600 + 160
      for (const [category, sub, n, repetitions, weight] of specs) {
        for (let j = 0; j < n; j++) {
          set_mesgs.push({
            set_type: 'active',
            category,
            category_subtype: sub,
            repetitions,
            weight,
            start_time: dateTime(at),
            duration: 44,
          })
          set_mesgs.push({ set_type: 'rest', start_time: dateTime(at + 44), duration: 106 })
          at += 150
        }
        at += 120
      }
      a.garmin = { fit: { set_mesgs }, summary: { summaryDTO: { activeSets: 10 } } }
    }
    raw.activities.push(a)
  }
  return raw
}
export function readArchive(raw) {
  const data = indexArchive(raw)
  if (!data.last) throw Error('没有可展示的记录。')
  const day = validDay(raw.as_of)
    ? raw.as_of
    : [
        ...data.sleep.keys(),
        ...Array.from(data.daily.keys(), (d) => shift(d, 1)),
        ...Array.from(data.activities.keys(), (d) => shift(d, 1)),
      ]
        .sort()
        .at(-1) || data.last
  const previous = shift(day, -1)
  const acts = Array.from(data.activities.values())
    .flat()
    .sort((a, b) => b.start_local.localeCompare(a.start_local))
  return { data, day, previous, acts }
}
export function sleepWindow(data, day) {
  const night = data.sleep.get(day) ?? {}
  const past = Array.from(data.sleep.values())
    .filter((s) => s.date < day && valid(s.total_min, 1, 1440))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7)
  const base = mean(past.map((s) => s.total_min))
  const change = base != null && valid(night.total_min, 1, 1440) ? Math.round(night.total_min - base) : null
  return { night, past, base, change }
}
export function history(ctx, key, span) {
  const { data, day, previous } = ctx
  const end = key === 'sleep' ? day : previous
  const row = (d) => {
    if (key === 'sleep') return data.sleep.get(d)?.total_min ?? null
    if (key === 'work') {
      const acts = data.activities.get(d) || []
      if (!acts.length) return data.coverage.has(d) ? 0 : null
      const times = acts.map((a) => training(a).time)
      return times.every(Number.isFinite) ? times.reduce((a, b) => a + b, 0) / 60 : null
    }
    return data.daily.get(d)?.[key] ?? null
  }
  const collect = (d) => {
    const dates = daysThrough(d, span)
    const values = dates.map(row)
    const known = values.filter(Number.isFinite)
    return { dates, values, count: known.length, avg: mean(known) }
  }
  return { ...collect(end), before: collect(shift(end, -span)) }
}
// Collect prior-evening sessions and the sleep that actually began after them.
// Require full Garmin coverage or explicit, visible Apple sessions. Apple pairs are labeled partial.
export function pairedNights(ctx, span = 28) {
  const { data, previous } = ctx
  const early = [],
    late = []
  const visible = new Set(data.provider === 'apple' ? data.raw.coverage?.partial || [] : [])
  for (const d of daysThrough(previous, span)) {
    const s = data.sleep.get(shift(d, 1))
    if (!valid(s?.total_min, 1, 1440) || !s.start || !s.end || (!data.coverage.has(d) && !visible.has(d)))
      continue
    const start = sec(s.start),
      end = sec(s.end)
    if (!(start < end && end - start <= 86400 && s.end.slice(0, 10) === s.date)) continue
    const rows = (data.activities.get(d) || []).filter((a) => kindOf(a) === 'strength')
    if (!rows.length) continue
    const ends = rows.map((a) => {
      const m = training(a)
      const t = m.corrected ? m.time : valid(a.elapsed_sec, 0.01) ? a.elapsed_sec : m.time
      const at = sec(a.start_local)
      if (a.start_precision || !Number.isFinite(at)) return NaN
      if (a.start_gmt && !(Math.abs(stamp(a.start_gmt) + 28800 - at) <= 120)) return NaN
      return m.time == null || !t ? NaN : at + t
    })
    if (!ends.every(Number.isFinite)) continue
    const finish = Math.max(...ends)
    if (!(finish <= start && start - finish < 24 * 3600)) continue
    // A later strength session after midnight belongs to the next start date.
    // We cannot attribute this night to yesterday's session if another came after.
    const overnight = data.activities.get(s.date) || []
    if (
      overnight.some(
        (a) => kindOf(a) === 'strength' && (!(sec(a.start_local) >= start) || a.start_precision)
      )
    )
      continue
    ;(finish >= sec(d + ' 20:00:00') ? late : early).push({
      day: d,
      time: clock(dateTime(finish)),
      sleep: s.total_min,
    })
  }
  const summarize = (arr) => ({ n: arr.length, avg: mean(arr.map((a) => a.sleep)) })
  const a = summarize(early),
    b = summarize(late)
  return {
    early: a,
    late: b,
    delta: a.n >= 5 && b.n >= 5 ? Math.round(b.avg - a.avg) : null,
    earlyDays: early,
    lateDays: late,
  }
}
