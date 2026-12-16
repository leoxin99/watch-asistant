// Only project the fields used in this app. Identity, location, raw FIT streams,
// route polylines, account names and third-party URLs do not leave the archive.
import {
  indexArchive,
  shift,
  training,
  clock,
  todayCN,
  valid,
  validDay,
  kindOf,
  distance,
  fitSets,
  isActive,
} from './lib/core.mjs'
import { deviceSets } from './lib/exercise.mjs'
import { readArchive } from './archive.mjs'

export const DATA_DAYS = 190
const cleanText = (v, n = 80) =>
  typeof v === 'string' && v.length <= n && !/[\u0000-\u001f]/.test(v) ? v : undefined
const number = (n, min = 0, max = 1e7) => (valid(n, min, max) ? n : undefined)
const numeric = (v, keys) =>
  Object.fromEntries(keys.map((k) => [k, number(v[k])]).filter((x) => x[1] !== undefined))
function time(v, withDate = false) {
  if (typeof v !== 'string' || !validDay(v.slice(0, 10))) return undefined
  if (withDate && v.length === 10) return v
  if (!/^[\d-]{10}[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?(?:Z|[+-]\d\d:\d\d)?$/.test(v))
    return undefined
  return v
}
function code(v) {
  const one = (x) =>
    Number.isInteger(x) && x >= 0 && x <= 65535
      ? x
      : typeof x === 'string' && /^[a-z0-9_]{1,90}$/i.test(x)
        ? x
        : null
  return Array.isArray(v) ? v.slice(0, 12).map(one) : one(v)
}
const allowedId = (v) => typeof v === 'string' && /^[\w.:-]{1,160}$/.test(v)
export const blank = (day = todayCN(), provider = 'local') => ({
  provider,
  as_of: day,
  sleep: [],
  daily: [],
  activities: [],
  coverage: { activities: [] },
})
export const freshNotes = () => ({ meals: [], edits: [] })
export function context(archive) {
  if (archive.sleep.length || archive.daily.length || archive.activities.length) return readArchive(archive)
  return { day: archive.as_of, previous: shift(archive.as_of, -1), data: indexArchive(archive), acts: [] }
}
export function project(source, expected) {
  if (
    !source ||
    !['sleep', 'daily', 'activities'].every((k) => Array.isArray(source[k]) && source[k].length <= 50000)
  )
    throw Error('需要手表助手导出的 JSON 归档。')
  const provider = source.provider || expected || 'garmin'
  if (!['garmin', 'apple', 'local'].includes(provider) || (expected && provider !== expected))
    throw Error('请先核对健康数据来源。')
  if (!source.activities.length && !source.sleep.length && !source.daily.length) {
    if (!expected) throw Error('归档中没有记录。')
    return blank(validDay(source.as_of) ? source.as_of : todayCN(), provider)
  }
  const { day, data, acts } = readArchive(source)
  const start = shift(day, 1 - DATA_DAYS),
    inRange = (d) => validDay(d) && d >= start && d <= day
  const out = blank(day, provider)
  out.sleep = Array.from(data.sleep.values())
    .filter((r) => inRange(r.date))
    .map((r) => ({
      date: r.date,
      start: time(r.start),
      end: time(r.end),
      ...numeric(r, ['total_min', 'deep_min', 'light_min', 'rem_min', 'awake_min', 'score']),
    }))
  out.daily = Array.from(data.daily.values())
    .filter((r) => inRange(r.date))
    .map((r) => ({
      date: r.date,
      ...numeric(r, ['steps', 'resting_hr', 'max_hr', 'min_hr', 'stress_avg']),
    }))
  out.activities = acts
    .filter((a) => inRange(a.start_local.slice(0, 10)))
    .map((a) => {
      if (!time(a.start_local, true)) throw Error('活动开始日期格式异常。')
      const obj = {
        id: allowedId(a.id) ? a.id : undefined,
        type: cleanText(a.type) || '未分类',
        start_local: a.start_local,
        start_gmt: time(a.start_gmt),
        ...numeric(a, ['duration_sec', 'elapsed_sec', 'distance_m', 'avg_hr', 'max_hr']),
      }
      if (a.start_precision || clock(a.start_local) === '—') obj.start_precision = 'date'
      const model = training(a)
      if (model.corrected && a.manual_activity?.duration_sec) {
        obj.manual_activity = { duration_sec: model.time, distance_m: distance(a) ?? undefined }
      } else if (model.corrected) {
        obj.correction = { duration_sec: model.time, reason: '按归档修正或可信 FIT 末组估算' }
      } else if (a.manual_activity?.distance_m != null)
        obj.manual_activity = { distance_m: distance(a) ?? undefined }
      const sets = deviceSets(a)
      const removed = fitSets(a).filter(isActive).length - sets.length
      const activeSets = number(a.garmin?.summary?.summaryDTO?.activeSets, 0, 1000)
      if (sets.length > 1000) throw Error('单场训练分组过多，请先核对归档。')
      if (sets.length || activeSets != null) {
        obj.garmin = {
          summary: {
            summaryDTO: { activeSets: activeSets == null ? undefined : Math.max(0, activeSets - removed) },
          },
          fit: {
            set_mesgs: sets.map((s) => ({
              set_type: 'active',
              category: code(s.category),
              category_subtype: code(s.category_subtype),
              start_time: time(s.start_time),
              duration: number(s.duration),
              repetitions: number(s.repetitions, 0, 1000),
              weight: number(s.weight, 0, 2000),
            })),
          },
        }
      }
      return obj
    })
  if (out.activities.length > 2500) throw Error('活动过多，请缩短归档日期范围。')
  if (provider === 'apple') {
    // HealthKit deliberately hides read denials. Even an imported file that labels an
    // empty day complete must never turn this into a verified rest day.
    out.coverage.partial = Array.from(new Set(out.activities.map((a) => a.start_local.slice(0, 10)))).sort()
  } else {
    const partial = new Set(
      Array.isArray(source.coverage?.partial) ? source.coverage.partial.filter(inRange) : []
    )
    out.coverage.activities = Array.from(data.coverage).filter((d) => inRange(d) && !partial.has(d))
    if (partial.size) out.coverage.partial = [...partial]
  }
  return JSON.parse(JSON.stringify(out))
}
