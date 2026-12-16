import { deviceSets, fitMove, moves } from './lib/exercise.mjs'
import { kindOf, valid, fitSets, isActive } from './lib/core.mjs'

export const groups = ['胸', '背', '肩', '手臂', '臀腿', '核心']
const categories = [
  ['bench_press', 'incline', 'flye', 'push_up'],
  ['row', 'pulldown', 'pull_up', 'shrug', 'pullover', 'hyperextension'],
  ['shoulder_press', 'lateral_raise', 'rear_fly', 'front_raise', 'face_pull'],
  ['curl', 'triceps_extension', 'dip', 'wrist', 'carry'],
  [
    'squat',
    'deadlift',
    'leg_press',
    'lunge',
    'rdl',
    'knee',
    'step_up',
    'hip_raise',
    'leg_curl',
    'calf_raise',
    'abduction',
    'adduction',
    'clam',
    'kickback',
    'good_morning',
    'tibia',
  ],
  ['crunch', 'plank', 'side_plank', 'sit_up', 'dead_bug', 'chop', 'punch'],
]
export const catalog = categories
export const groupOf = (move) => categories.findIndex((ids) => ids.includes(move))
const shortNames = {
  bench_press: '卧推',
  incline: '上斜卧推',
  flye: '夹胸飞鸟',
  shoulder_press: '肩上推举',
  row: '划船',
  triceps_extension: '肱三头肌下压 / 臂屈伸',
  wrist: '腕弯举',
  knee: '坐姿腿屈伸',
}
export const moveLabel = (move) => shortNames[move] || moves[move]?.name || '未识别动作'
export const label = (g) => g.specific || moveLabel(g.move)
import { setName } from './variants.mjs'
export { setName }
const validCount = (n) => Number.isInteger(n) && n >= 1 && n <= 1000
export function sourceRows(a) {
  const raw = deviceSets(a)
  const groups = []
  for (const [i, set] of raw.entries()) {
    const move = fitMove(set)
    const reps = validCount(set.repetitions) ? set.repetitions : null
    const kg = valid(set.weight, 0, 2000) ? set.weight : null
    const specific = move ? setName(set) : ''
    const sourceCode = JSON.stringify([set.category, set.category_subtype])
    const last = groups.at(-1)
    // Unknown values and mixed sets are never silently rolled together.
    if (
      move &&
      last &&
      last.move === move &&
      last.sourceCode === sourceCode &&
      last.kg === kg &&
      last.reps === reps &&
      kg != null &&
      reps != null &&
      last.sets < 100
    ) {
      last.sets++
      last.indexes.push(i)
    } else groups.push({ move, sets: 1, reps, kg, specific, bw: false, sourceCode, indexes: [i] })
  }
  return groups
}
export const fingerprint = (a) =>
  JSON.stringify([
    a.id,
    a.start_local,
    a.type,
    a.garmin?.summary?.summaryDTO?.activeSets,
    deviceSets(a).map((s) => [
      s.start_time,
      s.duration,
      s.category,
      s.category_subtype,
      s.repetitions,
      s.weight,
    ]),
  ])
export function session(a, changes) {
  const raw = sourceRows(a)
  const key = a.id || null,
    entry = key ? changes.get(key) : null
  const stale = !!entry && entry.base !== fingerprint(a)
  const applied = entry && !stale
  const rows = applied ? entry.rows : raw
  const allWorking = fitSets(a).filter(isActive).length
  const unknown = Math.max(0, (a.garmin?.summary?.summaryDTO?.activeSets ?? 0) - allWorking)
  const sum = rows.reduce((n, r) => n + r.sets, 0)
  const extras = rows.filter((r) => !r.indexes.length).reduce((n, r) => n + r.sets, 0)
  const ungrouped = Number.isInteger(unknown) && unknown <= 500 ? Math.max(0, unknown - extras) : 0
  return {
    raw,
    rows,
    stale,
    applied: !!applied,
    count: sum + ungrouped || null,
    ungrouped,
    strength: kindOf(a) === 'strength' || raw.length > 0,
  }
}
export function validateRow(r) {
  if (!r || typeof r.move !== 'string' || !Object.hasOwn(moves, r.move)) throw Error('先选一个动作。')
  if (!Number.isInteger(r.sets) || r.sets < 1 || r.sets > 100) throw Error('组数需为 1 至 100 的整数。')
  if (r.reps !== null && !validCount(r.reps)) throw Error('次数请填 1 至 1,000 的整数，或留空。')
  if (r.kg !== null && !valid(r.kg, 0, 2000)) throw Error('重量请填 0 至 2,000 公斤，或留空。')
  if (r.bw && r.kg !== null) throw Error('自重动作请留空外加重量。')
}
export function patchedRows(rows, i, draft, which = -1) {
  validateRow(draft)
  const original = rows[i]
  const particular = which >= 0
  if (particular && (!original || !Number.isInteger(which) || which >= original.sets || draft.sets !== 1))
    throw Error('逐组位置无效。')
  const part = (r, begin, count) => ({ ...r, sets: count, indexes: r.indexes.slice(begin, begin + count) })
  const indices = particular ? original.indexes.slice(which, which + 1) : (original?.indexes ?? [])
  const mid = { ...draft, indexes: indices, edited: true }
  const pieces = []
  if (particular && which > 0) pieces.push(part(original, 0, which))
  pieces.push(mid)
  if (particular && which < original.sets - 1)
    pieces.push(part(original, which + 1, original.sets - which - 1))
  return [...rows.slice(0, i), ...pieces, ...rows.slice(i + 1)]
}
export function muscleStats(acts, edits) {
  const counts = Array(6).fill(0),
    tags = new Set()
  let total = 0,
    unknown = 0,
    main = 0
  const citations = new Map()
  for (const a of acts) {
    const sessionRow = session(a, edits)
    if (!sessionRow.strength) continue
    if (!sessionRow.count) {
      unknown++
      continue
    }
    total += sessionRow.count
    for (const g of sessionRow.rows) {
      const i = groupOf(g.move)
      if (i < 0) continue
      main += g.sets
      counts[i] += g.sets
      for (const tag of moves[g.move].primary) {
        tags.add(tag)
        if (!citations.has(tag)) citations.set(tag, [])
        citations.get(tag).push({ label: label(g), sets: g.sets, date: a.start_local.slice(0, 10) })
      }
    }
  }
  return { counts, total, tags, main, unknown, citations }
}
export function pickerOptions(group, acts, edits) {
  const all = []
  for (const a of acts.slice(0, 80)) {
    const s = session(a, edits)
    for (const r of [...s.raw, ...s.rows]) {
      if (groupOf(r.move) !== group || !r.move) continue
      all.push({ move: r.move, specific: r.specific || '', source: r.edited ? '已改过' : '手表记录' })
    }
  }
  const options = catalog[group] || []
  if (group === 0) {
    all.push(
      { move: 'bench_press', specific: '平板杠铃卧推', source: '常用' },
      { move: 'incline', specific: '上斜杠铃卧推', source: '常用' },
      { move: 'bench_press', specific: '哑铃卧推', source: '常用' }
    )
  }
  for (const move of options)
    if (!all.some((x) => x.move === move && (!x.specific || group === 0)))
      all.push({ move, specific: '', source: '常用' })
  all.sort(
    (a, b) =>
      ['手表记录', '已改过', '常用'].indexOf(a.source) - ['手表记录', '已改过', '常用'].indexOf(b.source)
  )
  const distinct = new Map()
  for (const option of all) if (!distinct.has(label(option))) distinct.set(label(option), option)
  return [...distinct.values()]
}
