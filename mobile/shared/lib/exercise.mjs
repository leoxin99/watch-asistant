import { fitSets, isActive, training } from './core.mjs'

export const muscles = {
  pec: '胸大肌',
  front: '三角肌前束',
  side: '三角肌中束',
  rear: '三角肌后束',
  bi: '肱二头肌与肱肌',
  tri: '肱三头肌',
  arm: '前臂肌群',
  trap: '斜方肌',
  blade: '肩胛周围肌群',
  lat: '背阔肌',
  spine: '竖脊肌群',
  abs: '腹直肌',
  waist: '腹斜肌',
  serr: '前锯肌',
  hip: '臀大肌',
  abduct: '髋外展肌群',
  adduct: '大腿内收肌群',
  quad: '股四头肌',
  ham: '腘绳肌群',
  calf: '小腿后群',
  shin: '小腿前群',
}

// Typical movement roles only. Lists are never used as activation or recovery scores.
const schema = {
  bench_press: '卧推 / 推胸|pec|tri front',
  incline: '上斜卧推|pec front|tri',
  push_up: '俯卧撑|pec tri|front serr',
  flye: '夹胸 / 飞鸟|pec|front',
  dip: '双杠臂屈伸|tri pec|front',
  shoulder_press: '推举|front side|tri trap',
  lateral_raise: '侧平举|side|trap',
  front_raise: '前平举|front|',
  rear_fly: '反向飞鸟|rear|blade trap',
  face_pull: '面拉|rear blade|trap bi',
  pull_up: '引体向上|lat|bi arm trap',
  pulldown: '高位下拉|lat|bi blade',
  row: '力量划船|lat trap|blade rear bi arm',
  shrug: '耸肩|trap|arm',
  curl: '弯举|bi|arm',
  wrist: '腕弯举|arm|',
  triceps_extension: '臂屈伸 / 下压|tri|',
  squat: '深蹲|quad hip|adduct spine',
  leg_press: '腿举|quad hip|adduct',
  knee: '坐姿腿屈伸|quad|',
  lunge: '弓步 / 分腿蹲|quad hip|abduct adduct',
  step_up: '踏台|quad hip|abduct',
  deadlift: '传统硬拉|hip ham|quad spine trap arm',
  rdl: '罗马尼亚硬拉|ham hip|spine arm',
  hip_raise: '臀推 / 臀桥|hip|ham',
  leg_curl: '腿弯举|ham|calf',
  calf_raise: '提踵|calf|',
  tibia: '勾脚 / 胫骨前肌抬脚|shin|',
  abduction: '髋外展|abduct|hip',
  adduction: '髋内收|adduct|',
  crunch: '卷腹|abs|waist',
  plank: '平板支撑|abs waist|serr hip',
  side_plank: '侧桥|waist|abduct serr',
  hyperextension: '背伸|spine hip|ham',
  chop: '转体 / 伐木|waist|abs',
  carry: '农夫行走|arm trap|waist spine',
  punch: '肩胛前伸|serr|',
  sit_up: '仰卧起坐|abs|waist',
  good_morning: '负重体前屈|ham hip|spine',
  pullover: '直臂下拉 / 上拉|lat|tri pec',
  clam: '蚌式开合|abduct|hip',
  kickback: '髋后伸|hip|ham',
  dead_bug: '死虫式|abs waist|',
}
const desc = (str) => {
  const [name, p, s] = str.split('|')
  return { name, primary: p.split(' '), secondary: s ? s.split(' ') : [] }
}
export const moves = Object.fromEntries(Object.entries(schema).map(([k, s]) => [k, desc(s)]))
const categories = [
  'bench_press',
  'calf_raise',
  null,
  'carry',
  'chop',
  null,
  'crunch',
  'curl',
  'deadlift',
  'flye',
  'hip_raise',
  'hip_stability',
  null,
  'hyperextension',
  'lateral_raise',
  'leg_curl',
  null,
  'lunge',
  null,
  'plank',
  null,
  'pull_up',
  'push_up',
  'row',
  'shoulder_press',
  null,
  'shrug',
  'sit_up',
  'squat',
  null,
  'triceps_extension',
]
// FIT profile 21.223.0. Do not silently label new or mixed subtypes as
// the parent movement. Some category names group very different exercises.
const lastSubtype = [
  26,
  20,
  null,
  8,
  22,
  null,
  86,
  50,
  25,
  12,
  49,
  34,
  null,
  39,
  41,
  13,
  null,
  90,
  null,
  135,
  null,
  45,
  90,
  52,
  31,
  null,
  24,
  40,
  102,
  null,
  44,
]
const group = (move, ...codes) => Object.fromEntries(codes.map((n) => [n, move]))
const subtypes = {
  row: { 0: null, ...group('face_pull', 5, 6, 39) },
  squat: {
    0: 'leg_press',
    ...group('step_up', 11, 17, 26, 32, 41, 66, 67, 92),
    ...group(null, 16, 31, 39, 49, 50, 55, 56, 79, 83, 87, 91, 96, 99, 101),
  },
  bench_press: { 17: null, ...group('incline', 8, 9, 10, 14, 19) },
  deadlift: { ...group(null, 5, 7, 19, 22), ...group('rdl', 13, 14, 23, 24) },
  pull_up: {
    ...group('pulldown', 1, 5, 11, 12, 13, 18, 25),
    ...group('pullover', 8, 19, 20, 21),
    9: null,
    10: null,
  },
  flye: { 8: null, 9: null, ...group('rear_fly', 5, 6, 10, 11, 12) },
  shoulder_press: { 23: 'front_raise', 28: 'front_raise', ...group(null, 2, 5, 7, 19, 21, 26, 29) },
  lateral_raise: {
    ...group(null, 0, 2, 4, 6, 7, 8, 9, 12, 13, 19, 20, 21, 22, 23, 27, 30, 31, 32, 33, 35, 37, 40, 41),
    ...group('front_raise', 5, 10, 16, 38),
    ...group('rear_fly', 3, 15, 25, 29),
    ...group('dip', 17, 18, 36),
    28: 'row',
  },
  hip_stability: {
    ...group('abduction', 0, 5, 6, 11, 21, 22, 27, 28, 29),
    ...group('adduction', 9, 10, 23, 24, 25, 26),
    1: 'dead_bug',
    2: 'dead_bug',
    ...group('kickback', 17, 18, 30, 31),
  },
  hip_raise: { ...group('clam', 6, 42, 44), ...group(null, 7, 8, 23, 45, 47, 48, 49), 46: 'adduction' },
  curl: { ...group('wrist', 4, 5, 6, 17, 18, 30), 40: 'triceps_extension' },
  leg_curl: { ...group('good_morning', 2, 3, 4, 7, 9, 11, 12, 13), 8: null },
  triceps_extension: {
    ...group('dip', 0, 1, 2, 9, 10, 28, 29, 31, 32, 36, 37, 40),
    12: null,
    26: null,
    27: null,
  },
  plank: {
    ...group(
      'side_plank',
      20,
      21,
      24,
      25,
      60,
      61,
      62,
      63,
      66,
      67,
      70,
      71,
      72,
      73,
      74,
      75,
      76,
      77,
      78,
      79,
      80,
      81,
      82,
      83,
      88,
      89,
      105,
      106
    ),
    ...group(
      null,
      2,
      3,
      4,
      5,
      6,
      7,
      12,
      13,
      26,
      27,
      28,
      29,
      30,
      31,
      32,
      33,
      34,
      35,
      36,
      37,
      38,
      39,
      40,
      41,
      42,
      68,
      69,
      86,
      87,
      103,
      104,
      111,
      112,
      113,
      114,
      125,
      134
    ),
    130: 'hip_raise',
    131: 'hip_raise',
  },
  crunch: { 85: null },
}
const single = (v) => (Array.isArray(v) ? (v.length === 1 ? v[0] : null) : v)
export function fitMove(s) {
  const exercise = single(s.category),
    sub = single(s.category_subtype)
  if (exercise == null || (Array.isArray(s.category_subtype) && s.category_subtype.length > 1)) return null
  const category = /^\d+$/.test(String(exercise))
    ? categories[Number(exercise)]
    : String(exercise).toLowerCase()
  if (!category) return null
  const exceptions = Object.hasOwn(subtypes, category) ? subtypes[category] : null
  if (sub != null && sub !== '' && /^\d+$/.test(String(sub))) {
    const max = lastSubtype[categories.indexOf(category)]
    if (max == null || Number(sub) > max) return null
    if (exceptions && Object.hasOwn(exceptions, Number(sub))) return exceptions[Number(sub)]
  }
  if (sub != null && typeof sub === 'string' && !/^\d+$/.test(sub)) {
    const x = sub.toLowerCase()
    for (const [pattern, id] of [
      [/wrist_curl/, 'wrist'],
      [/face_pull/, 'face_pull'],
      [/rear_fly|reverse_fly/, 'rear_fly'],
      [/front_raise/, 'front_raise'],
      [/leg_press/, 'leg_press'],
      [/lat_pulldown/, 'pulldown'],
      [/romanian_deadlift/, 'rdl'],
      [/hip_abduction/, 'abduction'],
      [/hip_adduction/, 'adduction'],
      [/side_plank/, 'side_plank'],
      [/good_morning/, 'good_morning'],
      [/step_up/, 'step_up'],
      [/incline.*bench_press/, 'incline'],
    ]) {
      if (pattern.test(x)) return id
    }
    if (!x.includes(category)) return null
  }
  return Object.hasOwn(moves, category) ? category : null
}
export const exerciseDay = (a) => a.start_local.slice(0, 10)
export function deviceSets(a) {
  const rows = fitSets(a).filter(isActive)
  const history = training(a)
  // Ignore the known terminal zero-rep button press only with the same FIT evidence.
  return history.corrected &&
    history.active.length === rows.length - 1 &&
    rows.at(-1)?.repetitions === 0 &&
    rows.at(-1)?.duration <= 3
    ? rows.slice(0, -1)
    : rows
}
