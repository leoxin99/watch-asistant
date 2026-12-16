// Everything runs against in-memory fixtures. No remote API access or real app IDs.
const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const jpeg = require('jpeg-js')
const path = require('node:path')
const fs = require('node:fs')
const { makeHandler, changeQuota, redraw } = require('../cloudfunctions/wristMeal/gateway.js')
const { body, normalize, options } = require('../cloudfunctions/wristMeal/vision.js')
const { Client, E } = require('../miniprogram/lib/client.js')
const { page, e, wx, strings, validate, root } = require('./wx-harness.cjs')
const { strip } = require('../miniprogram/lib/photo.js')
const picture = jpeg.encode({
  data: Buffer.alloc(4 * 48 * 48, 188),
  width: 48,
  height: 48,
  comments: ['private string'],
}).data
const ctx = { APPID: 'test-app', OPENID: 'test-person' }
const uid = crypto.createHash('sha256').update('test-app:test-person').digest('hex')
const env = {
  WRIST_APP_ID: ctx.APPID,
  WRIST_ALLOWED_IDS: uid,
  WRIST_PROVIDER: 'qwen',
  DASHSCOPE_API_KEY: 'fake',
}
const action = {
  action: 'recognize',
  jpeg: picture.toString('base64'),
  provider: 'qwen',
  op: 'synthetic-operation-1',
}
const reply = (items) => ({
  choices: [{ message: { content: JSON.stringify({ items }) }, finish_reason: 'stop' }],
})
const standard = { name: '水煮全蛋', amount: 50, kcal: 999 }
function storage() {
  let doc = null,
    chain = Promise.resolve()
  const db = {
    get snapshot() {
      return doc
    },
    collection(name) {
      assert.equal(name, 'wrist_quota')
      return {
        doc(id) {
          assert.equal(id, 'limits-v1')
          return {
            async get() {
              return { data: structuredClone(doc) }
            },
            async set({ data }) {
              doc = structuredClone(data)
            },
          }
        },
      }
    },
    runTransaction(run) {
      const result = chain.then(() => run(db))
      chain = result.catch(() => {})
      return result
    },
  }
  return db
}
function setup(over = {}) {
  const db = storage(),
    sent = []
  const handler = makeHandler({
    context: () => ctx,
    database: () => db,
    env,
    now: () => Date.parse('2026-04-30T16:01:00Z'),
    send: async (...args) => {
      sent.push(args)
      return normalize(reply([standard]))
    },
    ...over,
  })
  return { handler, sent, db }
}
test('SDK entry denies execution without an authenticated WeChat runtime', async () => {
  const sdk = require('wx-server-sdk')
  const handler = require('../cloudfunctions/wristMeal').main
  assert.equal(typeof sdk.database().runTransaction, 'function')
  assert.deepEqual(await handler({ action: 'status' }), { error: 'account' })
})
test('untrusted identities and posted account data never grant access', async () => {
  for (const candidate of [
    {},
    { ...ctx, APPID: 'other' },
    { ...ctx, SOURCE: 'http' },
    { APPID: ctx.APPID },
  ]) {
    const { handler, sent } = setup({ context: () => candidate })
    assert.deepEqual(await handler({ ...action, ...ctx }), { error: 'account' })
    assert.equal(sent.length, 0)
  }
  const { handler, db, sent } = setup({ env: { ...env, WRIST_ALLOWED_IDS: '' } })
  assert.deepEqual(await handler({ action: 'status' }), { error: 'enroll', enrollment: uid })
  assert.deepEqual(await handler({ ...action, uid }), { error: 'account' })
  assert.equal(db.snapshot, null)
  assert.equal(sent.length, 0)
})
test('server pins vendor, rejects malformed photos and discards metadata before sending', async () => {
  const { handler, sent, db } = setup()
  assert.equal((await handler({ action: 'status' })).day_left, 6)
  for (const x of [
    { provider: 'glm' },
    { op: 'bad' },
    { jpeg: 'bad' },
    { jpeg: '+'.repeat(830000) },
    { jpeg: Buffer.alloc(1024).toString('base64') },
  ])
    assert.ok((await handler({ ...action, ...x })).error)
  assert.equal(sent.length, 0)
  assert.equal(db.snapshot, null)
  assert.throws(() =>
    redraw(
      jpeg.encode({ width: 1500, height: 40, data: Buffer.alloc(1500 * 40 * 4) }).data.toString('base64')
    )
  )
  const r = await handler({
    ...action,
    url: 'https://unused.invalid',
    archive: { daily: [{}] },
    photos: false,
  })
  assert.equal(r.items[0].kcal, 155)
  assert.equal(r.day_left, 5)
  assert.equal(sent.length, 1)
  assert.equal(sent[0][0], 'qwen')
  assert.equal(sent[0].length, 3)
  assert.ok(picture.includes('private string'))
  assert.ok(!sent[0][2].includes('private string'))
  assert.deepEqual(Object.keys(db.snapshot.events[0]).sort(), ['day', 'op', 'who'])
  assert.equal(db.snapshot.events[0].day, '2026-05-01')
  for (const marker of [ctx.OPENID, uid, action.op, action.jpeg, '水煮全蛋', 'archive', 'fake'])
    assert.ok(!JSON.stringify(db.snapshot).includes(marker))
})
test('duplicate races, provider failure and storage outage cannot resubmit pictures', async () => {
  const { handler, sent } = setup()
  const batch = await Promise.all([handler(action), handler(action), handler(action)])
  assert.equal(sent.length, 1)
  assert.equal(batch.filter((v) => v.error === 'duplicate').length, 2)
  let calls = 0
  const failing = setup({
    send: async () => {
      calls++
      throw Error('sensitive vendor log')
    },
  })
  assert.deepEqual(await failing.handler(action), { error: 'upstream', day_left: 5, month_left: 99 })
  assert.equal((await failing.handler(action)).error, 'duplicate')
  assert.equal(calls, 1)
  const broken = setup({
    database: () => ({
      runTransaction: async () => {
        throw Error('offline')
      },
    }),
  })
  assert.deepEqual(await broken.handler(action), { error: 'storage' })
  assert.equal(broken.sent.length, 0)
})
test('daily, monthly and shared caps hold, including the Beijing month boundary', () => {
  let state = null
  const apply = (user, date, operation) => (state = changeQuota(state, user, date, operation))
  for (const user of ['u1', 'u2']) {
    for (let i = 0; i < 100; i++)
      apply(user, '2026-05-' + String(1 + Math.floor(i / 6)).padStart(2, '0'), 'op' + i)
    assert.throws(() => apply(user, '2026-05-18', 'opX'), /limit/)
  }
  assert.throws(() => apply('u3', '2026-05-19', 'another'), /limit/)
  assert.equal(apply('u1', '2026-06-01', 'new').balance.month_left, 99)
  for (let i = 0; i < 5; i++) apply('u1', '2026-06-01', 'plus' + i)
  assert.throws(() => apply('u1', '2026-06-01', 'excess'), /limit/)
  apply('u1', '2026-06-30', 'last')
  assert.throws(() => apply('u1', '2026-07-01', 'last'), /duplicate/)
  assert.equal(apply('u1', '2026-07-01', 'first').balance.day_left, 5)
  assert.throws(() => changeQuota({ events: [{}] }, 'u1', '2026-07-01', 'first'), /storage/)
})
test('allowlisted HTTPS vendors receive only one image and the fixed prompt', () => {
  for (const id of ['deepseek', 'qwen', 'glm']) {
    const b = body(id, picture)
    assert.equal(b.model, options(id).model)
    assert.equal(b.messages.length, 1)
    assert.equal(b.messages[0].content.length, 2)
    assert.equal(b.stream, false)
    assert.ok(b.messages[0].content[0].image_url.url.endsWith(action.jpeg))
    assert.ok(b.messages[0].content[1].text.includes('JSON'))
    assert.ok(!JSON.stringify(b).includes(ctx.OPENID))
  }
  for (const id of ['other', '__proto__', 'constructor', 'https://unused.invalid'])
    assert.throws(() => body(id, picture))
})
test('per-100g values, missing fields and ambiguous replies do not become fabricated totals', () => {
  const [rice, egg, dish] = normalize(
    reply([
      { name: '熟短粒白米饭', amount: 110, fiber: 9 },
      standard,
      { name: '菠菜炒鸡蛋', amount: 120, kcal: 115, protein: 9, fat: 7, carbs: 4, fiber: null },
    ])
  )
  assert.equal(egg.kcal, 155)
  assert.equal(rice.fiber, null)
  assert.equal(dish.fiber, null)
  assert.equal(dish.kcal, 115)
  const total = E('mealView', {
    meal: { items: [egg, rice], id: 'local-a', date: '2026-05-01', slot: 1, net: null },
  })
  assert.equal(total.calories, '221')
  for (const row of [
    { ...standard, amount: -1 },
    { ...standard, amount: true },
    { name: '豆腐', kcal: 999, amount: 1 },
    { name: '<script>', kcal: 1, amount: 1 },
    { name: '面', amount: 20, kcal: 580, carbs: 7, protein: 4, fat: 1 },
    { name: '菜', amount: 20, kcal: 20, carbs: 1, fiber: 90 },
  ])
    assert.throws(() => normalize(reply([row])))
  assert.throws(() => normalize(reply([])), /no_food/)
  assert.throws(() => normalize({ choices: [{ ...reply([standard]).choices[0], finish_reason: 'length' }] }))
})
function appMock() {
  const { handler, sent, db } = setup()
  const calls = [],
    store = new Map()
  const api = {
    cloud: {
      init() {},
      async callFunction({ name, data }) {
        assert.equal(name, 'wristMeal')
        calls.push(data)
        return { result: await handler(data) }
      },
    },
    arrayBufferToBase64: (v) => Buffer.from(v).toString('base64'),
    canIUse: () => true,
    getStorage: (o) => {
      assert.ok(o.encrypt)
      store.has(o.key) ? o.success({ data: store.get(o.key) }) : o.fail({ errMsg: 'data not found' })
    },
    setStorage: (o) => {
      assert.ok(o.encrypt)
      store.set(o.key, structuredClone(o.data))
      o.success({})
    },
    removeStorageSync: (key) => store.delete(key),
    request() {
      throw Error('No HTTP in cloud-only mode')
    },
  }
  return { api, store, calls, sent, db, c: new Client(api) }
}
test('compiled mini program goes from enrollment to meal review with explicit consent and encrypted diary only', async () => {
  const { c, calls, api, sent, store } = appMock()
  await c.open()
  assert.equal(calls.length, 0)
  const home = page('settings', {}, c)
  assert.match(strings(home.compile()), /启用微信云识餐/)
  const modal = wx.showModal
  const photo = require('../miniprogram/lib/photo.js')
  const choose = photo.choose
  try {
    home.persistMeals(e({}, true))
    await home.activateCloud()
    assert.equal(calls.length, 0)
    wx.showModal = (o) => o.success({ confirm: true })
    await home.activateCloud()
    assert.equal(calls.length, 1)
    assert.ok(c.cloudOnly && c.remember && c.photos && !c.demo)
    const today = page('today', {}, c)
    validate(today, today.compile())
    assert.ok(!strings(today.compile()).includes('昨夜睡眠'))
    assert.ok(!strings(today.compile()).includes('示例'))
    assert.equal(c.view().food.count, 0)
    assert.match(strings(today.compile()), /阿里云千问/)
    const p = page('meal', {}, c)
    photo.choose = async () => ({ path: 'wxfile://synthetic.jpg', bytes: strip(picture) })
    await p.pick(e({ from: 'camera' }))
    assert.equal(calls.length, 1)
    assert.equal(p.data.stage, 'consent')
    assert.match(strings(p.compile()), /同意发送给阿里云千问/)
    await Promise.all([p.send(), p.send()])
    assert.equal(calls.length, 2)
    assert.equal(sent.length, 1)
    assert.deepEqual(Object.keys(calls[1]).sort(), ['action', 'jpeg', 'op', 'provider'])
    assert.equal(p.data.stage, 'review')
    assert.equal(p.data.result.calories, '78')
    await p.save()
    assert.equal(c.view().food.count, 1)
    const saved = JSON.stringify([...store.values()])
    assert.ok(!saved.includes('jpeg') && !saved.includes('wxfile') && !saved.includes('archive'))
    const newClient = new Client(api)
    await newClient.open()
    assert.equal(newClient.view().food.count, 1)
    assert.equal(calls.length, 2)
    await newClient.leaveCloud()
    assert.equal(store.size, 0)
  } finally {
    wx.showModal = modal
    photo.choose = choose
  }
})
test('no storage or paid call before explicit permission and provider confirmation', async () => {
  const { api, c, store, sent } = appMock()
  await c.startCloud(false)
  assert.equal(store.size, 0)
  await assert.rejects(c.identify(strip(picture), action.op, c.epoch, 'glm'), /服务商/)
  assert.equal(sent.length, 0)
  const restored = new Client(api)
  await restored.open()
  assert.equal(restored.demo, true)
})

test('standalone tabs show local nutrition, never sample workout statistics', async () => {
  const { c } = appMock()
  await c.startCloud(false)
  const trend = page('trends', {}, c)
  const training = page('workouts', {}, c)
  for (const p of [trend, training]) {
    const tree = p.compile()
    validate(p, tree)
    assert.ok(!strings(tree).includes('力量训练'))
  }
  assert.equal(trend.data.mealDays.length, 7)
  assert.ok(trend.data.mealDays.every((x) => x.count === 0 && x.calories === '—'))
  assert.match(strings(trend.compile()), /未记录/)
  assert.match(strings(training.compile()), /当前仅记录饮食/)
})
test('weekly audit opens seven traceable rows from the compiled trend page', () => {
  const c = new Client(wx)
  const p = page('trends', {}, c)
  assert.match(strings(p.compile()), /近 7 日记录核对/)
  p.toggleAudit()
  const tree = p.compile()
  assert.equal(p.data.trend.audit.rows.length, 7)
  validate(p, tree)
  assert.ok(strings(tree).includes(p.data.trend.audit.rows[0].short))
})
