// Everything here is per 100 g until the final portion is applied.
export const mealSlots = ['早餐', '午餐', '晚餐', '加餐']
export const nutrients = ['kcal', 'protein', 'carbs', 'fat', 'fiber']
export const nutrientNames = ['热量', '蛋白质', '碳水', '脂肪', '膳食纤维']
export const guessSlot = (h) => (h >= 5 && h < 10 ? 0 : h >= 10 && h < 15 ? 1 : h >= 17 && h < 21 ? 2 : 3)
const num = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
export function cleanFoods(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 40)
    throw Error('没有识别出完整的一餐，请重新拍摄。')
  return items.map((it) => {
    if (!it || typeof it.name !== 'string' || !it.name.trim() || it.name.length > 60)
      throw Error('识别结果缺少菜名，请重新拍摄。')
    const row = { name: it.name.trim(), amount: num(it.amount, 0.01, 10000) ? it.amount : null }
    for (const key of nutrients) row[key] = num(it[key], 0, key === 'kcal' ? 1000 : 100) ? it[key] : null
    return row
  })
}
export function total(items, net = null) {
  const rows = cleanFoods(items)
  if (net !== null && !num(net, 1, 10000)) throw Error('请填 1 至 10,000 克，或留空。')
  const known = rows.every((r) => r.amount != null)
  const measured = known ? rows.reduce((n, i) => n + i.amount, 0) : null
  // A single item can be weighed even if the vendor returned no gram estimate.
  // With multiple unknown portions the weight alone is not enough to split it.
  const grams = rows.map((r) =>
    net === null ? r.amount : known ? (net * r.amount) / measured : rows.length === 1 ? net : null
  )
  const metrics = {}
  for (const key of nutrients) {
    metrics[key] = rows.every((r, i) => grams[i] != null && r[key] != null)
      ? rows.reduce((n, r, i) => n + (r[key] * grams[i]) / 100, 0)
      : null
  }
  return { measured, grams, weight: net ?? measured, metrics }
}
export const sumMeals = (list) => {
  const summaries = list.map((r) => total(r.items, r.net))
  return Object.fromEntries(
    nutrients.map((k) => [
      k,
      summaries.length && summaries.every((s) => s.metrics[k] != null)
        ? summaries.reduce((sum, s) => sum + s.metrics[k], 0)
        : null,
    ])
  )
}
export const mealTitle = (items) => {
  const names = items.map((i) => i.name)
  if (names.includes('鸡腿肉') && names.includes('米饭')) return '鸡腿饭'
  if (names.includes('燕麦片') && names.includes('酸奶')) return '燕麦酸奶'
  return names.slice(0, 2).join('和')
}
export function commitMeal(meals, meal) {
  if (!Number.isInteger(meal.slot) || !mealSlots[meal.slot] || !meal.id) throw Error('餐次无效')
  const items = cleanFoods(meal.items)
  total(items, meal.net)
  const row = {
    id: meal.id,
    date: meal.date,
    slot: meal.slot,
    net: meal.net,
    items,
    sample: meal.sample === true,
  }
  return [...meals.filter((m) => m.id !== meal.id), row].sort((a, b) => a.slot - b.slot)
}
export function splitMeals(records, day) {
  return {
    meals: records.filter((m) => m.date === day).sort((a, b) => a.slot - b.slot),
    otherMeals: records
      .filter((m) => m.date !== day)
      .sort((a, b) => b.date.localeCompare(a.date) || a.slot - b.slot),
  }
}
export function parseNet(text) {
  const s = String(text).trim()
  if (!s) return null
  if (!/^\d{1,5}([.]\d)?$/.test(s) || !num(Number(s), 1, 10000))
    throw Error('请填 1 至 10,000 克，最多一位小数。')
  return Number(s)
}
export const foodSample = () => [
  { name: '鸡腿肉', amount: 150, kcal: 214, protein: 20.4, carbs: 3, fat: 11.2, fiber: 0 },
  { name: '米饭', amount: 200, kcal: 132, protein: 2.5, carbs: 32, fat: 0.3, fiber: 0.7 },
  { name: '西蓝花', amount: 100, kcal: 35, protein: 2.4, carbs: 7.5, fat: 0.6, fiber: 4.6 },
]
export const breakfast = (date) => ({
  id: 'oats',
  slot: 0,
  date,
  net: null,
  sample: true,
  items: [
    { name: '燕麦片', amount: 55, kcal: 380, protein: 13, carbs: 66, fat: 7, fiber: 10 },
    { name: '酸奶', amount: 200, kcal: 74, protein: 4.2, carbs: 8.8, fat: 2.6, fiber: 0 },
    { name: '蓝莓', amount: 50, kcal: 58, protein: 0.7, carbs: 14, fat: 0.3, fiber: 2.4 },
  ],
})
