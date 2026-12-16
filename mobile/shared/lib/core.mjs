const dayMs = 86400000
function shift(day, offset) {
  return new Date(Date.parse(day + 'T00:00:00Z') + offset * dayMs).toISOString().slice(0, 10)
}

const types = new Map(
  Object.entries({
    indoor_running: '室内跑步',
    track_running: '跑道跑步',
    road_running: '公路跑',
    indoor_cycling: '室内骑行',
    indoor_walking: '室内步行',
    swimming: '游泳',
    open_water_swimming: '开放水域游泳',
    rowing: '划船',
    indoor_rowing: '室内划船',
    cardio: '有氧',
    badminton: '羽毛球',
    basketball: '篮球',
    tennis: '网球',
    pilates: '普拉提',
    treadmill_running: '跑步机跑步',
    elliptical: '椭圆机',
    running: '跑步',
    trail_running: '越野跑',
    walking: '步行',
    hiking: '徒步',
    cycling: '骑行',
    lap_swimming: '泳池游泳',
    strength_training: '力量训练',
    indoor_cardio: '室内有氧',
    yoga: '瑜伽',
  })
)
const number = (value, unit = '') =>
  Number.isFinite(value) ? value.toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + unit : '—'
function minutes(value) {
  if (!Number.isFinite(value)) return '—'
  const total = Math.round(value)
  return total < 60 ? total + ' 分' : Math.floor(total / 60) + ' 小时 ' + (total % 60) + ' 分'
}
function duration(seconds) {
  if (!Number.isFinite(seconds)) return '—'
  return seconds < 60 ? number(seconds, ' 秒') : minutes(seconds / 60)
}
const clock = (value) =>
  typeof value === 'string' && /^[ T](?:[01]\d|2[0-3]):[0-5]\d$/.test(value.slice(10, 16))
    ? value.slice(11, 16)
    : '—'
const isStrength = (t) =>
  /strength[ _]?training|weight[ _]?training|weight[ _]?lifting|力量训练|传统力量训练|功能性力量训练/i.test(
    t
  )
const kindOf = (a) =>
  isStrength(a.type || '') ? 'strength' : /running|^run$|跑步|越野跑/i.test(a.type || '') ? 'run' : 'other'
const activityName = (a) => types.get(a.type) || a.type || '未标注类型'
const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)
function stamp(value) {
  if (typeof value !== 'string') return NaN
  const iso = value.replace(' ', 'T')
  return Date.parse(/(?:[+-]\d{2}:\d{2}|Z)$/.test(iso) ? iso : iso + 'Z') / 1000
}
function training(a) {
  const sets = fitSets(a)
  const active = sets.filter((s) => isActive(s) && Number.isFinite(s.duration) && s.duration > 0)
  const work = active.length ? active.reduce((n, s) => n + s.duration, 0) : null
  const start = stamp(a.start_gmt)
  // A near-end zero-rep blip can be produced by closing an activity after hours of rest.
  const lastSet = sets.at(-1),
    finalRest = sets.at(-2)
  const terminalBlip =
    isActive(lastSet) &&
    lastSet.repetitions === 0 &&
    lastSet.duration > 0 &&
    lastSet.duration <= 3 &&
    (finalRest?.set_type === 'rest' || finalRest?.set_type === 0) &&
    finalRest.duration >= 3600 &&
    Math.abs(stamp(lastSet.start_time) - stamp(finalRest.start_time) - finalRest.duration) <= 3 &&
    Math.abs(start + a.elapsed_sec - stamp(lastSet.start_time) - lastSet.duration) <= 10
  const strongSets = terminalBlip ? active.filter((set) => set !== lastSet) : active
  // FIT set timestamps can repeat across a session; start_time carries the actual timeline.
  const ends = strongSets.map((s) => stamp(s.start_time) + s.duration)
  const last = ends.length && ends.every(Number.isFinite) ? Math.max(...ends) : NaN
  const span = last - start
  const manual = a.correction?.duration_sec
  if (valid(a.manual_activity?.duration_sec, 0.01))
    return {
      time: a.manual_activity.duration_sec,
      work,
      active,
      note: '统计采用器械补录时长',
      corrected: true,
    }
  if (Number.isFinite(manual) && manual > 0 && manual <= a.duration_sec && a.correction?.reason)
    return { time: manual, work, active, note: '修正口径 · ' + a.correction.reason, corrected: true }
  const suspicious = kindOf(a) === 'strength' && a.duration_sec >= 10800
  const tail = a.elapsed_sec - span
  const fitCount = a.garmin?.summary?.summaryDTO?.activeSets
  if (
    suspicious &&
    strongSets.length >= 3 &&
    active.length === fitCount &&
    Number.isFinite(work) &&
    strongSets.every((s) => stamp(s.start_time) >= start - 2) &&
    Number.isFinite(span) &&
    span >= work &&
    span >= 600 &&
    tail >= 3600 &&
    tail >= a.elapsed_sec / 3 &&
    a.garmin?.fit?.session_mesgs?.length === 1
  )
    return {
      time: span,
      work: strongSets.reduce((n, s) => n + s.duration, 0),
      active: strongSets,
      note:
        '按 FIT 最后一组可信工作段估算结束，裁去 ' +
        duration(tail) +
        ' 尾段。' +
        (terminalBlip ? '尾段为长休息，结束时另有不足 3 秒、零次的标记。' : '') +
        '原记录与逐组数据可在下方核对。',
      corrected: true,
    }
  return {
    time: suspicious || !valid(a.duration_sec, 0.01) ? null : a.duration_sec,
    work,
    active,
    note: suspicious ? '原记录超过 3 小时，待核对结束时间，周训练时长暂不计入。' : '',
  }
}
function pace(seconds, meters) {
  if (!(seconds > 0 && meters > 0)) return '—'
  const perKm = Math.round((seconds * 1000) / meters)
  return Math.floor(perKm / 60) + '′' + String(perKm % 60).padStart(2, '0') + '″/公里'
}
export { shift, clock, kindOf, activityName, mean, stamp, training, pace }

export const valid = (v, min = 0, max = Infinity) => Number.isFinite(v) && v >= min && v <= max
export const validDay = (s) =>
  typeof s === 'string' &&
  /^(19|20|21)\d\d-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s + 'T00:00Z').toISOString().slice(0, 10) === s
export const daysThrough = (end, n) => Array.from({ length: n }, (_, i) => shift(end, i + 1 - n))
export const todayCN = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
export const isActive = (s) => s?.set_type === 'active' || s?.set_type === 1
export function fitSets(a) {
  const raw = a.garmin?.fit?.set_mesgs
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  return raw.filter((s) => {
    if (!s || typeof s !== 'object') return false
    // FIT timestamps alone can repeat. De-duplicate only fully matching timed sets.
    if (!s.start_time || !Number.isFinite(stamp(s.start_time))) return true
    const k = JSON.stringify([
      s.start_time,
      s.set_type,
      s.duration,
      s.repetitions,
      s.weight,
      s.category,
      s.category_subtype,
    ])
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}
export const distance = (a) =>
  valid(a.manual_activity?.distance_m)
    ? a.manual_activity.distance_m
    : valid(a.distance_m)
      ? a.distance_m
      : null
const fields = {
  steps: [0],
  resting_hr: [1, 400],
  min_hr: [1, 400],
  max_hr: [1, 400],
  stress_avg: [0, 100],
  score: [0, 100],
  total_min: [0.001, 1440],
  awake_min: [0, 1440],
  deep_min: [0, 1440],
  light_min: [0, 1440],
  rem_min: [0, 1440],
  avg_sleep_stress: [0, 100],
  duration_sec: [0.001],
  elapsed_sec: [0.001],
  avg_hr: [1, 400],
  distance_m: [0],
}
function combine(old, row) {
  const output = { ...old }
  for (const [k, v] of Object.entries(row)) {
    if (
      ['__proto__', 'constructor', 'prototype'].includes(k) ||
      v == null ||
      v === '' ||
      (Object.hasOwn(fields, k) && !valid(v, ...fields[k]))
    )
      continue
    if (
      typeof v === 'object' &&
      !Array.isArray(v) &&
      ['garmin', 'correction', 'manual_activity'].includes(k)
    ) {
      output[k] = {
        ...output[k],
        ...Object.fromEntries(Object.entries(v).filter(([, value]) => value != null)),
      }
    } else output[k] = v
  }
  return output
}

export function indexArchive(raw) {
  if (!raw || !['daily', 'sleep', 'activities'].every((k) => Array.isArray(raw[k])))
    throw Error('归档结构不符')
  const sleep = new Map(),
    daily = new Map(),
    activities = new Map(),
    byId = new Map()
  let merged = 0,
    unidentified = 0
  for (const [kind, map] of [
    ['sleep', sleep],
    ['daily', daily],
  ]) {
    for (const row of raw[kind]) {
      if (!validDay(row?.date)) throw Error('无效归档日期')
      if (map.has(row.date)) merged++
      map.set(row.date, combine(map.get(row.date), row))
    }
  }
  for (const row of raw.activities) {
    if (typeof row?.start_local !== 'string' || !validDay(row.start_local.slice(0, 10)))
      throw Error('无效训练日期')
    const id = ['number', 'string'].includes(typeof row.id) && String(row.id).trim() ? String(row.id) : null
    // Anonymous rows are retained separately. Only the exact same object may be replayed.
    const key = id ?? 'missing-id-' + JSON.stringify(row)
    if (byId.has(key)) merged++
    else if (!id) unidentified++
    const entry = combine(byId.get(key), row)
    if (id) entry.id = id
    else delete entry.id
    byId.set(key, entry)
  }
  // A confirmed machine annotation may still have a standalone row in an old export.
  const linked = new Set()
  for (const a of byId.values()) {
    if (a.manual_activity?.id && String(a.manual_activity.id) !== a.id)
      linked.add(String(a.manual_activity.id))
  }
  for (const [key, a] of byId) {
    if (linked.has(key)) {
      merged++
      continue
    }
    const day = a.start_local.slice(0, 10)
    if (!activities.has(day)) activities.set(day, [])
    activities.get(day).push(a)
  }
  for (const rows of activities.values()) rows.sort((a, b) => a.start_local.localeCompare(b.start_local))
  const query = raw.coverage?.activities ?? []
  if (!Array.isArray(query)) throw Error('无效覆盖范围')
  const gaps = new Set(Array.isArray(raw.sync?.pending?.activities) ? raw.sync.pending.activities : [])
  const coverage = new Set(
    query.filter(
      (d) =>
        validDay(d) &&
        !gaps.has(d) &&
        (activities.has(d) ||
          ['steps', 'stress_avg', 'min_hr', 'max_hr', 'resting_hr'].some((k) =>
            Number.isFinite(daily.get(d)?.[k])
          ))
    )
  )
  const pending = (Array.isArray(raw.pending_equipment) ? raw.pending_equipment : []).filter(
    (a) => a && validDay(a.date) && !linked.has(String(a.id)) && !byId.has(String(a.id))
  )
  const known = [...daily.keys(), ...sleep.keys(), ...activities.keys(), ...coverage].sort()
  return {
    sleep,
    daily,
    activities,
    coverage,
    pending,
    merged,
    unidentified,
    first: known[0],
    last: known.at(-1),
    raw,
    provider: raw.provider || '',
    gaps,
  }
}
