// A real HTTPS exchange with an ephemeral service. Never accepts a non-loopback URL.
const { readFileSync } = require('node:fs')
const assert = require('node:assert/strict')
const { Client, E, randomID } = require('../miniprogram/lib/client.js')
const { strip } = require('../miniprogram/lib/photo.js')
const { origin, ios, wechat } = JSON.parse(readFileSync(0, 'utf8'))
assert.match(origin, /^https:\/\/127\.0\.0\.1:\d+$/)
const jpeg = require('jpeg-js').encode({width:64, height:48, data:Buffer.alloc(64*48*4, 187)}).data
let offline = false
const api = {
  request(o) {
    if (offline) return o.fail()
    const body = o.data instanceof ArrayBuffer ? o.data : JSON.stringify(o.data)
    const url = new URL(o.url)
    assert.equal(url.origin, origin)
    fetch(url, { method: o.method, headers: o.header, body, redirect: 'error' })
      .then(async (r) => o.success({ statusCode: r.status, data: await r.json() }))
      .catch(() => o.fail())
  },
  removeStorageSync() {},
  canIUse() {
    return false
  },
}
let auth
async function phone(endpoint = 'data', method = 'GET', data) {
  const header = { 'content-type': 'application/json' }
  if (auth) header.authorization = 'Bearer ' + auth
  const r = await fetch(origin + '/v1/' + endpoint, {
    method,
    headers: header,
    body: JSON.stringify(data),
    redirect: 'error',
  })
  const obj = await r.json()
  assert.equal(r.status, 200, JSON.stringify({ status: r.status, error: obj.error }))
  return obj
}
async function main() {
  auth = (await phone('pair', 'POST', { code: ios, client: 'ios' })).token
  const client = new Client(api)
  await client.bind(origin + ' ' + wechat, false)
  assert(!client.demo && !client.state.notes.meals.length && client.ready)
  const apple = E('import', {
    provider: 'apple',
    archive: {
      as_of: '2026-06-18',
      provider: 'apple',
      coverage: { activities: [], partial: ['2026-06-17'] },
      sleep: [
        { date: '2026-06-18', start: '2026-06-17 22:43:00', end: '2026-06-18 06:15:00', total_min: 450 },
      ],
      daily: [{ date: '2026-06-17', steps: 4500 }],
      activities: [
        {
          id: 'hk-test',
          type: '功能性力量训练',
          start_local: '2026-06-17 19:30:00',
          duration_sec: 2100,
          avg_hr: 125,
        },
      ],
    },
  })
  await phone('data', 'PUT', { archive: apple, notes: { meals: [], edits: [] }, revision: 0 })
  await client.refresh(true)
  const v = client.view()
  assert.equal(v.night.total, 450)
  assert.equal(v.yesterday.steps, '4,500')
  assert.equal(v.sessions[0].kind, 'strength')
  assert.equal(v.training.total, null)
  const a = client.session('hk-test', 0)
  const fix = {
    action: 'lift',
    id: a.id,
    index: 0,
    which: -1,
    expected: null,
    base: a.base,
    row: { move: 'squat', sets: 3, reps: 8, kg: 40, bw: false, specific: '' },
  }
  await client.change(fix, client.epoch)
  const saved = await phone()
  assert.equal(E('view', saved).training.total, 3)
  const bytes = strip(jpeg.buffer.slice(jpeg.byteOffset, jpeg.byteOffset + jpeg.byteLength))
  const op = randomID()
  const items = await client.identify(bytes, op, client.epoch, client.vendor.id)
  assert.equal(items[0].kcal, 120)
  await assert.rejects(() => client.identify(bytes, op, client.epoch, client.vendor.id), { code: 'duplicate' })
  assert.equal((await phone()).notes.meals.length, 0)
  const food = { id: op, action: 'meal', date: '2026-06-18', net: 230, slot: 1, items, sample: false }
  offline = true
  const res = await client.change(food, client.epoch)
  assert(res.pending && client.dirty)
  assert.equal((await phone()).notes.meals.length, 0)
  const other = E('change', { ...saved, change: { ...food, id: randomID(), slot: 0, net: 120 } })
  await phone('data', 'PUT', { revision: saved.revision, notes: other })
  offline = false
  await client.refresh(true)
  const combined = await phone()
  assert.equal(combined.notes.meals.length, 2)
  assert(!client.dirty)
  const remote = E('change', { ...combined, change: { ...food, net: 200 } })
  await phone('data', 'PUT', { revision: combined.revision, notes: remote })
  await client.change({ ...food, net: 300 }, client.epoch)
  assert(client.dirty && client.conflicts.length === 1)
  assert.equal((await phone()).notes.meals.find((x) => x.id === op).net, 200)
  await client.refresh(true, 'local')
  assert.equal((await phone()).notes.meals.find((x) => x.id === op).net, 300)
  assert(!client.dirty && !client.conflicts.length)
  await phone('data', 'DELETE')
  await client.refresh(true)
  assert(client.demo && !client.link && !client.state.notes.meals.some((m) => m.id === op))
  console.log(
    'TLS ✓  Pair, projection, manual sets, photo deduplication, offline merge, conflict, revocation'
  )
}
main().catch((e) => {
  console.error(e.name, e.message)
  process.exitCode = 1
})
