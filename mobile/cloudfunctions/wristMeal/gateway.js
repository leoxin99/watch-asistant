'use strict'
const crypto = require('node:crypto')
const codec = require('jpeg-js')
const vision = require('./vision')
const digest = (s) => crypto.createHash('sha256').update(s).digest('hex')
const fail = (code) => {
  throw new Error(code)
}
const safe = new Set([
  'account',
  'disabled',
  'duplicate',
  'operation',
  'limit',
  'invalid',
  'large',
  'provider',
  'upstream',
  'timeout',
  'no_food',
  'storage',
])
const MAX = 600 * 1024

function redraw(encoded) {
  if (typeof encoded !== 'string' || encoded.length > (MAX * 4) / 3) fail('large')
  if (encoded.length < 16 || encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) fail('invalid')
  const bytes = Buffer.from(encoded, 'base64')
  if (bytes.readUIntBE(0, 3) !== 0xffd8ff || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) fail('invalid')
  try {
    const { data, width, height } = codec.decode(bytes, {
      maxResolutionInMP: 1.2,
      maxMemoryUsageInMB: 64,
      tolerantDecoding: false,
    })
    if (Math.min(width, height) < 32 || Math.max(width, height) > 1024) fail('invalid')
    // Copy only pixels. In particular, do not hand EXIF or comments back to the encoder.
    return codec.encode({ data, width, height }, 86).data
  } catch (_) {
    fail('invalid')
  }
}
function changeQuota(doc, uid, day, operation) {
  const month = day.slice(0, 7)
  if (
    doc &&
    (!Array.isArray(doc.events) ||
      doc.events.length > 400 ||
      doc.events.some(
        (e) =>
          !e ||
          !/^\d{4}-\d{2}-\d{2}$/.test(e.day) ||
          !/^[a-f0-9]{64}$/.test(e.op) ||
          !/^[a-f0-9]{64}$/.test(e.who),
      ))
  )
    fail('storage')
  const yesterday = new Date(Date.parse(day + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10)
  const who = digest('quota:' + uid)
  const events = (doc?.events || []).filter((e) => e.day >= month || e.day === yesterday)
  const current = events.filter((e) => e.day.startsWith(month))
  const own = current.filter((e) => e.who === who)
  const today = own.filter((e) => e.day === day).length
  const remaining = Math.min(100 - own.length, 200 - current.length)
  if (operation) {
    const op = digest(who + ':' + operation)
    if (events.some((e) => e.op === op)) fail('duplicate')
    if (remaining <= 0 || today >= 6) fail('limit')
    events.push({ day, who, op })
  }
  const month_left = Math.max(0, remaining - Number(!!operation))
  return {
    events,
    balance: { day_left: Math.max(0, Math.min(6 - today - Number(!!operation), month_left)), month_left },
  }
}
async function quota(db, uid, day, operation) {
  const doc = (source) => source.collection('wrist_quota').doc('limits-v1')
  const read = async (source) => {
    const result = await doc(source).get()
    if (!result || !Object.hasOwn(result, 'data')) fail('storage')
    return changeQuota(result.data, uid, day, operation)
  }
  try {
    if (!operation) return (await read(db)).balance
    const committed = await db.runTransaction(async (tx) => {
      const { events, balance } = await read(tx)
      await doc(tx).set({ data: { events } })
      return balance
    })
    const balance = committed?.result ?? committed
    if (!Number.isInteger(balance?.day_left)) fail('storage')
    return balance
  } catch (e) {
    if (['limit', 'duplicate'].includes(e.message)) throw e
    fail('storage')
  }
}

// This module works only with an authenticated Mini Program invocation. No HTTP trigger.
// event never supplies the identity, model URL, API key, date or available quota.
function makeHandler({ context, database, env, now = Date.now, send = vision.post }) {
  return async (event) => {
    try {
      const ctx = context()
      if (
        !ctx ||
        !env.WRIST_APP_ID ||
        ctx.APPID !== env.WRIST_APP_ID ||
        typeof ctx.OPENID !== 'string' ||
        !ctx.OPENID ||
        ctx.SOURCE === 'http'
      )
        fail('account')
      if (!event || !['status', 'recognize'].includes(event.action)) fail('invalid')
      const uid = digest(ctx.APPID + ':' + ctx.OPENID)
      if (
        !(env.WRIST_ALLOWED_IDS || '')
          .toLowerCase()
          .split(/[\s,]+/)
          .includes(uid)
      ) {
        if (event.action === 'status') return { error: 'enroll', enrollment: uid }
        fail('account')
      }
      const provider = env.WRIST_PROVIDER
      const model = vision.options(provider)
      const key = env[model.env]
      if (!key || !/^[!-~]+$/.test(key)) fail('disabled')
      const day = new Date(now() + 28800000).toISOString().slice(0, 10)
      if (event.action === 'status')
        return { photos: true, photo_provider: provider, ...(await quota(database(), uid, day)) }
      if (event.provider !== provider) fail('provider')
      if (typeof event.op !== 'string' || !/^[a-zA-Z0-9_-]{16,128}$/.test(event.op)) fail('operation')
      const jpeg = redraw(event.jpeg)
      const balance = await quota(database(), uid, day, event.op)
      // The only outbound model call is outside the transaction and after the reservation commits.
      try {
        return { items: await send(provider, key, jpeg), photo_provider: provider, ...balance }
      } catch (e) {
        return { error: safe.has(e.message) ? e.message : 'upstream', ...balance }
      }
    } catch (e) {
      return { error: safe.has(e?.message) ? e.message : 'unavailable' }
    }
  }
}
module.exports = { makeHandler, changeQuota, quota, redraw }
