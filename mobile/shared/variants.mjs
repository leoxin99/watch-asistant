// Local display names for selected FIT category/subtype pairs. Only show a variant
// when this exact combination was recorded. Keep the original codes in the archive.
const groups = {
  bench_press: [
    0,
    {
      1: '平板杠铃卧推',
      3: '杠铃地板卧推',
      4: '窄握杠铃卧推',
      5: '下斜哑铃卧推',
      6: '哑铃卧推',
      7: '哑铃地板卧推',
      8: '上斜杠铃卧推',
      9: '上斜哑铃卧推',
      10: '史密斯机上斜卧推',
      22: '史密斯机卧推',
      25: '宽握杠铃卧推',
    },
  ],
  calf_raise: [1, { 6: '坐姿提踵', 7: '负重坐姿提踵', 18: '站姿提踵' }],
  curl: [
    7,
    { 0: '交替哑铃弯举', 3: '杠铃弯举', 5: '杠铃腕弯举', 8: '绳索弯举', 9: '绳索锤式弯举', 46: '哑铃弯举' },
  ],
  deadlift: [
    8,
    {
      0: '杠铃硬拉',
      1: '杠铃直腿硬拉',
      2: '哑铃硬拉',
      4: '哑铃直腿硬拉',
      14: '哑铃单腿罗马尼亚硬拉',
      23: '罗马尼亚硬拉',
    },
  ],
  flye: [9, { 0: '绳索夹胸', 2: '哑铃飞鸟', 3: '上斜哑铃飞鸟', 5: '跪姿反向飞鸟' }],
  hip_raise: [10, { 0: '杠铃臀桥', 1: '杠铃臀推', 11: '臀桥', 12: '负重臀桥' }],
  lateral_raise: [14, { 3: '俯身侧平举', 5: '绳索前平举', 14: '单臂绳索侧平举', 34: '哑铃侧平举' }],
  lunge: [
    17,
    {
      5: '哑铃保加利亚分腿蹲',
      7: '杠铃保加利亚分腿蹲',
      10: '杠铃弓步',
      11: '杠铃后撤弓步',
      21: '哑铃弓步',
    },
  ],
  plank: [19, { 43: '平板支撑', 66: '侧桥' }],
  pull_up: [21, { 5: '窄握高位下拉', 11: '跪姿高位下拉', 13: '高位下拉', 38: '引体向上' }],
  push_up: [22, { 40: '负重俯卧撑', 77: '俯卧撑' }],
  row: [
    23,
    {
      1: '站姿绳索划船',
      2: '哑铃划船',
      5: '面拉',
      13: '单臂俯身划船',
      18: '坐姿绳索划船',
      28: 'T 杆划船',
      45: '杠铃划船',
    },
  ],
  shoulder_press: [24, { 1: '阿诺德推举', 4: '杠铃推肩', 14: '杠铃过顶推举', 17: '坐姿哑铃推肩' }],
  squat: [
    28,
    {
      0: '腿举',
      6: '杠铃背蹲',
      7: '杠铃箱式深蹲',
      8: '杠铃前蹲',
      9: '杠铃哈克深蹲',
      32: '哑铃踏台',
      37: '高脚杯深蹲',
      42: '单腿深蹲',
      47: '手枪深蹲',
      62: '负重深蹲',
      69: '相扑深蹲',
      100: '徒手深蹲',
    },
  ],
  triceps_extension: [
    30,
    {
      0: '凳上臂屈伸',
      5: '绳索过顶臂屈伸',
      6: '哑铃臂后伸',
      7: '仰卧哑铃臂屈伸',
      19: '绳索下压',
      39: '肱三头肌下压',
      40: '负重双杠臂屈伸',
    },
  ],
}
const byCode = new Map(Object.entries(groups).map(([name, [i]]) => [String(i), name]))
const aliases = {
  bench_press: {
    barbell_bench_press: 1,
    dumbbell_bench_press: 6,
    incline_barbell_bench_press: 8,
    incline_dumbbell_bench_press: 9,
  },
  squat: { barbell_back_squat: 6, leg_press: 0, goblet_squat: 37 },
  row: { dumbbell_row: 2, seated_cable_row: 18, barbell_row: 45 },
  deadlift: { barbell_deadlift: 0, romanian_deadlift: 23 },
}
const scalar = (v) => (Array.isArray(v) ? (v.length === 1 ? v[0] : null) : v)
export function setName(set) {
  const key = String(scalar(set.category)).toLowerCase(),
    sub = String(scalar(set.category_subtype)).toLowerCase()
  const cat = byCode.get(key) ?? key
  const labels = Object.hasOwn(groups, cat) ? groups[cat][1] : null
  if (!labels) return ''
  const code = Object.hasOwn(aliases, cat) && Object.hasOwn(aliases[cat], sub) ? aliases[cat][sub] : sub
  return Object.hasOwn(labels, code) ? labels[code] : ''
}
