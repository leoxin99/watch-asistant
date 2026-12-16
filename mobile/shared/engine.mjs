import './platform.mjs'
import { sampleArchive } from './archive.mjs'
import { session, patchedRows, fingerprint, validateRow, label } from './lifts.mjs'
import { validDay, todayCN } from './lib/core.mjs'
import { foodSample, breakfast, commitMeal, guessSlot, parseNet } from './meals.mjs'
import { blank, project, context, freshNotes } from './normalize.mjs'
import { present, dayDetail, activityDetail, mealView, liftLabel } from './analysis.mjs'

const stable = (o) =>
  Array.isArray(o)
    ? o.map(stable)
    : o && typeof o === 'object'
      ? Object.fromEntries(
          Object.keys(o)
            .sort()
            .map((k) => [k, stable(o[k])])
        )
      : o
const same = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b))
const byId = (rows) => new Map(rows.map((x) => [x.id, x]))
const idOk = (s) => typeof s === 'string' && /^[a-zA-Z0-9_.:-]{1,160}$/.test(s)
function summary(rec) {
  if (!rec) return '已删除'
  if (rec.items) {
    const view = mealView(rec)
    return view.slotTitle + ' · ' + view.title + ' · ' + view.weight + ' · ' + view.calories + ' 千卡'
  }
  return rec.rows.map((r) => label(r) + ' ' + liftLabel(r)).join('，') || '已恢复手表记录'
}
function mergeBucket(base, local, remote, bucket, conflicts, prefer) {
  const old = byId(base),
    me = byId(local),
    other = byId(remote)
  const identifiers = new Set([...old.keys(), ...me.keys(), ...other.keys()])
  const rows = []
  for (const k of identifiers) {
    const b = old.get(k),
      l = me.get(k),
      r = other.get(k)
    const mine = !same(b, l),
      theirs = !same(b, r)
    const conflict = mine && theirs && !same(l, r)
    if (conflict) {
      const day = bucket === 'meals' ? (l || r || b).date : JSON.parse((l || r || b).base)[1].slice(0, 10)
      conflicts.push({
        id: k,
        day,
        kind: bucket === 'meals' ? '餐食' : '训练',
        mine: summary(l),
        theirs: summary(r),
      })
    }
    const chosen = conflict && prefer === 'remote' ? r : mine ? l : r
    if (chosen) rows.push(chosen)
  }
  return rows
}
export function plan({ base, local, remote, prefer }) {
  const conflicts = [],
    result = {}
  for (const k of ['meals', 'edits'])
    result[k] = mergeBucket(base[k], local[k], remote[k], k, conflicts, prefer)
  const notes = checkNotes(result)
  return { notes, conflicts, changed: !same(notes, remote) }
}
export function mergeNotes(base, local, remote) {
  const { notes, conflicts } = plan({ base, local, remote })
  if (conflicts.length) throw Error('两端修改了同一项。已保留本机记录，请先核对版本。')
  return notes
}
export function checkNotes(notes, allowDemo = false) {
  if (
    !Array.isArray(notes?.meals) ||
    !Array.isArray(notes.edits) ||
    notes.meals.length > 3000 ||
    notes.edits.length > 1500
  )
    throw Error('补记过多或格式错误。')
  const meals = [],
    edits = []
  for (const meal of notes.meals) {
    if (!idOk(meal.id) || !validDay(meal.date) || (meal.sample && !allowDemo))
      throw Error('请核对餐食来源。')
    meals.push(commitMeal([], meal)[0])
  }
  for (const c of notes.edits) {
    if (
      !idOk(c.id) ||
      typeof c.base !== 'string' ||
      c.base.length > 250000 ||
      !Array.isArray(c.rows) ||
      c.rows.length > 1100
    )
      throw Error('训练修正不完整。')
    const signature = JSON.parse(c.base)
    if (!Array.isArray(signature) || signature[0] !== c.id || !validDay(signature[1]?.slice(0, 10)))
      throw Error('训练来源不匹配。')
    const rows = c.rows.map((r) => {
      if (r.move == null && !r.edited && r.sets === 1) validateRow({ ...r, move: 'squat' })
      else validateRow(r)
      if (
        !Array.isArray(r.indexes) ||
        !r.indexes.every((i) => Number.isInteger(i) && i >= 0 && i < 1000) ||
        typeof r.specific !== 'string' ||
        r.specific.length > 80
      )
        throw Error('动作数据格式异常。')
      return {
        move: r.move ?? null,
        specific: r.specific,
        sets: r.sets,
        reps: r.reps,
        kg: r.kg,
        bw: !!r.bw,
        edited: !!r.edited,
        indexes: r.indexes,
      }
    })
    edits.push({ id: c.id, base: c.base, rows })
  }
  if (byId(meals).size !== meals.length || byId(edits).size !== edits.length)
    throw Error('补记存在重复记录。')
  return { meals, edits }
}
export function mutate(archive, notes, change, demo = false) {
  const { action, id } = change
  if (!idOk(id)) throw Error('当前记录没有可用的标识。')
  if (change.expected !== undefined) {
    const original =
      (action === 'meal' || action === 'deleteMeal' ? notes.meals : notes.edits).find((v) => v.id === id) ??
      null
    if (!same(original, change.expected)) throw Error('记录刚刚更新了，请重新打开核对。')
  }
  if (action === 'meal') {
    if (!validDay(change.date) || !!change.sample !== demo) throw Error('餐食日期或来源错误。')
    return checkNotes({ ...notes, meals: commitMeal(notes.meals, change) }, demo)
  }
  if (action === 'deleteMeal') return { ...notes, meals: notes.meals.filter((m) => m.id !== id) }
  const edits = byId(notes.edits),
    a = context(archive).acts.find((a) => a.id === id)
  if (!a) throw Error('缺少原始记录。')
  if (action === 'reset') {
    edits.delete(id)
    return { ...notes, edits: [...edits.values()] }
  }
  const { rows, stale, strength } = session(a, edits)
  if (!strength || stale || (change.base && change.base !== fingerprint(a)))
    throw Error('请先核对最新的手表记录。')
  const pos = change.index
  if (!Number.isInteger(pos) || pos < 0 || pos > rows.length) throw Error('无法定位这一组。')
  let output
  if (action === 'drop' && rows[pos]?.edited && rows[pos].indexes.length === 0) {
    output = rows.filter((_, i) => i !== pos)
  } else if (action === 'lift') {
    const r = change.row
    const row = {
      move: r.move,
      specific: r.specific || '',
      sets: r.sets,
      reps: r.reps ?? null,
      kg: r.kg ?? null,
      bw: !!r.bw,
    }
    output = patchedRows(rows, pos, row, change.which ?? -1)
  } else throw Error('操作不可用。')
  if (output.length) edits.set(id, { id, base: fingerprint(a), rows: output })
  else edits.delete(id)
  return checkNotes({ ...notes, edits: [...edits.values()] }, demo)
}
export function call(op, x = {}) {
  const { archive, notes } = x
  switch (op) {
    case 'demo': {
      const archive = project(sampleArchive(), 'garmin')
      return { archive, notes: { edits: [], meals: [breakfast(archive.as_of)] } }
    }
    case 'blank':
      return { archive: blank(x.day || todayCN(), x.provider || 'local'), notes: freshNotes() }
    case 'import':
      return project(archive, x.provider)
    case 'notes':
      return checkNotes(notes)
    case 'view':
      return present(archive, notes, x)
    case 'activity': {
      const index = x.id ? context(archive).acts.findIndex((a) => a.id === x.id) : x.index
      return activityDetail(archive, notes, index)
    }
    case 'day':
      return dayDetail(archive, notes, x.date)
    case 'sampleMeal':
      return { items: foodSample() }
    case 'mealView':
      return mealView(x.meal)
    case 'net':
      return { grams: parseNet(x.text) }
    case 'slot':
      return { slot: guessSlot(x.hour) }
    case 'change':
      return mutate(archive, notes, x.change, !!x.demo)
    case 'plan':
      return plan(x)
    case 'merge':
      return checkNotes(mergeNotes(x.base, x.local, x.remote))
    default:
      throw Error('请更新应用。')
  }
}
// Bridge takes strings only. Input is data, never a JavaScript program.
export function invoke(op, json) {
  try {
    return JSON.stringify({ data: call(op, JSON.parse(json)) })
  } catch (e) {
    return JSON.stringify({
      error: /[\u3400-\u9fff]/.test(e.message) ? e.message : '记录无法处理，请核对数据。',
    })
  }
}
