const test = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { page, fresh, wx, app, e, strings, logs, validate, root } = require('./wx-harness.cjs')
const { Client, parseLine, E } = require('../miniprogram/lib/client.js')
const { strip } = require('../miniprogram/lib/photo.js')
const origin = 'https://wrist.example.com'
const samplePair = origin + ' ' + 'p'.repeat(30)
const pairs = () => ({ owner: 'a'.repeat(24), token: 'z'.repeat(43), photos: true })

function realApi(override) {
  const calls = []
  let cache = null
  const api = {
    calls,
    canIUse() {
      return true
    },
    request(params) {
      calls.push(params)
      if (override && override(params)) return
      let data = { ok: true }
      if (params.url.endsWith('/pair')) data = pairs()
      if (params.url.endsWith('/data'))
        data =
          params.method === 'PUT'
            ? { revision: params.data.revision + 1 }
            : {
                photos: true,
                revision: 0,
                archive: null,
                notes: { meals: [], edits: [] },
                day_left: 5,
                month_left: 98,
              }
      if (params.url.endsWith('/recognitions'))
        data = { items: E('sampleMeal').items, day_left: 4, month_left: 97 }
      params.success({ data, statusCode: 200 })
    },
    setStorage(o) {
      assert(o.encrypt)
      assert.deepEqual(Object.keys(o.data).sort(), ['origin', 'owner', 'token'])
      cache = o.data
      o.success()
    },
    getStorage(o) {
      assert(o.encrypt)
      o.success({ data: cache })
    },
    removeStorageSync() {
      cache = null
    },
  }
  return api
}

test('seven pages compile to components with real handlers and existing resources', () => {
  const client = fresh()
  const config = require('../miniprogram/app.json')
  assert.equal(config.pages.length, 7)
  for (const url of config.pages) {
    const name = url.split('/').at(-1)
    const p = page(name, { index: '0', date: client.day })
    validate(p, p.compile())
    assert(!p.data.notice)
    p.onUnload()
    assert.equal(client.listeners.size, 0)
    assert(fs.existsSync(path.join(root, url + '.wxss')))
    assert(fs.existsSync(path.join(root, url + '.json')))
  }
  assert.match(strings(page('today').compile()), /8,426/)
})

test('meter, trend and drilldowns use the selected date', () => {
  fresh()
  const p = page('trends')
  p.range(e({ span: 90 }))
  p.metric(e({ metric: 3 }))
  assert.equal(p.data.trend.bars.length, 90)
  p.select(e({ index: 3 }))
  assert.equal(p.data.bar.date, p.data.trend.bars[3].date)
  p.record(e({ date: p.data.bar.date }))
  assert(logs.at(-1).endsWith(p.data.bar.date))
  p.dates()
  p.pairs()
  validate(p, p.compile())
  const r = page('record', { date: '2026-06-18', mode: 'sleep' })
  assert.equal(r.data.night.sample.length, 7)
  const w = page('workouts')
  w.details()
  w.focus(e({ tag: 'pec' }))
  assert(w.data.chosen.rows.length > 0)
  w.filter(e({ index: 2 }))
  assert(w.data.rows.every((i) => i.kind === 'run'))
  validate(w, w.compile())
})

test('edit a particular set, split the row and reset original values', async () => {
  const client = fresh(),
    p = page('session', { index: '0', id: 'demo-1' })
  p.edit(e({ index: 0 }))
  p.scope(e({}, '2'))
  p.choose()
  validate(p, p.compile())
  p.category(e({ index: 4 }))
  assert(p.data.options.some((x) => x.move === 'squat'))
  p.category(e({ index: 0 }))
  p.select(e({ index: p.data.options.findIndex((x) => x.title === '上斜杠铃卧推') }))
  p.field(e({ key: 'kg' }, '40.5'))
  p.field(e({ key: 'reps' }, '7'))
  validate(p, p.compile())
  await p.save()
  assert.equal(p.data.rows[1].text, '1 组 × 7 次 · 40.5 kg')
  assert.equal(p.data.s.sets, '10')
  assert.equal(client.view().training.total, 30)
  const old = wx.showModal
  try {
    wx.showModal = (o) => o.success({ confirm: true })
    await p.reset()
  } finally {
    wx.showModal = old
  }
  assert.equal(p.data.rows[0].text, '4 组 × 8 次 · 40 kg')
  assert.equal(client.state.notes.edits.length, 0)
})

test('sample meal is offline, can be rescaled and saves only once', async () => {
  const c = fresh()
  const p = page('meal')
  p.sample()
  assert.equal(c.view().food.count, 1)
  assert.equal(p.data.result.calories, '620')
  p.weight()
  p.number(e({}, '15000'))
  p.revise(e())
  assert.match(p.data.netError, /10,000/)
  p.number(e({}, '500'))
  p.revise(e())
  assert.equal(p.data.result.calories, '689')
  p.slot(e({ index: 2 }))
  await Promise.all([p.save(), p.save()])
  assert.equal(c.view().food.count, 2)
  const item = c.state.notes.meals.at(-1)
  assert.equal(item.slot, 2)
  const existing = page('meal', { id: item.id })
  existing.weight()
  existing.revise(e({ auto: true }))
  await existing.save()
  assert.equal(c.view().food.count, 2)
  assert.equal(c.state.notes.meals.at(-1).net, null)
  const old = wx.showModal
  try {
    wx.showModal = (o) => o.success({ confirm: true })
    await page('meal', { id: item.id }).remove()
    assert.equal(c.view().food.count, 1)
  } finally {
    wx.showModal = old
  }
})

test('credentials restricted to HTTPS and explicitly encrypted storage', async () => {
  for (const x of [
    'http://foo',
    'https://x/path',
    'https://user@domain',
    'https://good?x',
    'https://bad:79999',
    'file:///tmp/file',
  ]) {
    assert.throws(() => parseLine(x + ' abcdefghijklmnop'))
  }
  assert.throws(() => parseLine(origin + ' 123456'))
  const api = realApi()
  const a = new Client(api)
  await a.bind(samplePair, false)
  assert(!a.remember)
  assert(!api.calls[0].header.Authorization)
  assert.equal(api.calls[0].data.client, 'wechat')
  assert(!JSON.stringify(a.meta()).includes(pairs().token))
  assert.equal(a.state.notes.meals.length, 0)
  const b = new Client(api)
  await b.open()
  assert(b.demo)
  await b.bind(samplePair, true)
  assert(b.remember)
  const c = new Client(api)
  await c.open()
  assert(!c.demo && c.ready)
  await c.disconnect()
  assert(c.demo && !c.link)
  const d = new Client(api)
  await d.open()
  assert(d.demo)
})

test('no control path uploads a selected picture before consent; no health payload in image and notes PUT', async () => {
  const api = realApi()
  const c = new Client(api)
  await c.bind(samplePair, false)
  const p = page('meal', {}, c)
  const bytes = strip(require('jpeg-js').encode({width:64,height:48,data:Buffer.alloc(64*48*4,187)}).data)
  const photo = require('../miniprogram/lib/photo.js')
  const original = photo.choose
  try {
    photo.choose = async () => ({ path: 'wxfile://synthetic.jpg', bytes })
    await p.pick(e({ from: 'camera' }))
    assert.equal(p.data.stage, 'consent')
    assert.equal(api.calls.length, 2)
    p.retake()
    assert.equal(api.calls.length, 2)
    await p.pick(e({ from: 'album' }))
    await Promise.all([p.send(), p.send()])
    assert.equal(p.data.stage, 'review')
    assert.equal(c.state.notes.meals.length, 0)
    const last = api.calls.at(-1)
    assert.equal(last.url, origin + '/v1/recognitions')
    assert(last.data instanceof ArrayBuffer)
    assert.equal(last.data, bytes)
    assert(last.header['Idempotency-Key'])
    assert.equal(last.header['Content-Type'], 'image/jpeg')
    p.number(e({}, '420'))
    p.revise(e())
    await p.save()
    assert.equal(api.calls.filter((o) => o.url.endsWith('/recognitions')).length, 1)
    assert.equal(api.calls.at(-1).method, 'PUT')
    assert.deepEqual(Object.keys(api.calls.at(-1).data).sort(), ['notes', 'revision'])
    assert.equal(c.state.notes.meals.length, 1)
    assert(!JSON.stringify(c.state.notes).includes('wxfile'))
  } finally {
    photo.choose = original
  }
})

test('photo fails safely and cannot automatically replay', async () => {
  const api = realApi((o) => {
    if (o.url.endsWith('/recognitions')) {
      o.fail()
      return true
    }
  })
  const c = new Client(api)
  await c.bind(samplePair, false)
  const p = page('meal', {}, c)
  p.picture = { path: 'wxfile://synthetic', bytes: new ArrayBuffer(32) }
  p.op = 'sampletest12345678'
  p.pinned = c.vendor // Simulate the recipient displayed when selecting this photo.
  p.setData({ stage: 'consent' })
  await p.send()
  await p.send()
  assert.match(p.data.error, /未自动重发/)
  assert.equal(c.state.notes.meals.length, 0)
  assert.equal(api.calls.filter((o) => o.url.endsWith('recognitions')).length, 1)
})

test('profile changes invalidate a pending draft', async () => {
  const api = realApi(),
    c = new Client(api)
  const epoch = c.epoch
  await c.bind(samplePair, false)
  await assert.rejects(() => c.change({ id: 'old', action: 'deleteMeal' }, epoch))
  assert.equal(api.calls.length, 2)
  const p = page('settings', {}, c)
  p.privacy()
  assert(!JSON.stringify(p.data).includes(pairs().token))
  validate(p, p.compile())
})

test('jpeg header sanitizer drops comments and location metadata; fails closed for malformed input', () => {
  const bits = Uint8Array.from([
    255, 216, 255, 224, 0, 3, 1, 255, 225, 0, 4, 23, 45, 255, 254, 0, 4, 11, 11, 255, 218, 0, 2, 4, 255,
    217,
  ])
  assert.deepEqual(
    [...new Uint8Array(strip(bits))],
    [255, 216, 255, 224, 0, 3, 1, 255, 218, 0, 2, 4, 255, 217]
  )
  assert.throws(() => strip(bits.subarray(0, 8)))
  assert.throws(() => strip(Uint8Array.from([255, 216, 255, 224, 255, 255, 0, 255, 217])))
})

test('SceneKit and WeChat consume the same finite triangle geometry', () => {
  const Atlas = require('../miniprogram/lib/atlas.js')
  const meshes = Atlas.geometry(),
    native = Atlas.native()
  assert.equal(meshes.length, native.length)
  let count = 0
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i]
    assert.deepEqual([...m.p], native[i].p)
    assert.deepEqual([...m.normals], native[i].normals)
    assert.deepEqual([...m.indices], native[i].indices)
    assert.equal(m.p.length, m.normals.length)
    assert(m.p.every(Number.isFinite) && m.normals.every(Number.isFinite))
    assert(m.indices.every((n) => n < m.p.length / 3))
    count += m.indices.length / 3
  }
  assert.equal(count, 21482)
})

test('long, many or changed conflicts must be reviewable before a global choice', async () => {
  const c = fresh()
  const all = Array.from({ length: 17 }, (_, i) => ({
    day: '2026-05-01',
    kind: '餐食',
    mine: '我的' + i,
    theirs: '远端' + i,
  }))
  all[0].mine = '🙂'.repeat(5500) + '末尾'
  c.conflicts = all
  const settings = page('settings', {}, c)
  const pieces = []
  assert.equal(settings.data.pages, 4)
  for (let i = 0; i < settings.data.pages; i++) {
    const tree = settings.compile()
    validate(settings, tree)
    for (const item of settings.data.conflicts) if (item.num === 1) pieces.push(item.mine)
    if (i !== settings.data.pages - 1) {
      assert(!strings(tree).includes('冲突项保留微信版本'))
      const start = logs.length
      await settings.resolve(e({ policy: 'local' }))
      assert.equal(logs.length, start)
      settings.stepReview(e({ step: 1 }))
    }
  }
  assert.equal(pieces.join(''), all[0].mine)
  assert(strings(settings.compile()).includes('冲突项保留微信版本'))
  assert(strings(settings.compile()).includes('远端16'))
  c.conflicts = [...all]
  c.emit()
  assert.equal(settings.data.page, 1)
  settings.onUnload()
})
