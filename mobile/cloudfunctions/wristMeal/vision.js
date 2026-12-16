'use strict'
const https = require('node:https')
const spec = require('./vision.json')
const foods = require('./foods.json')
const known = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key)
const fail = (code) => {
  throw new Error(code)
}

function options(provider) {
  if (!known(spec.providers, provider)) fail('disabled')
  return spec.providers[provider]
}
function body(provider, jpeg) {
  const cfg = options(provider)
  const url = (cfg.base64 === 'data' ? 'data:image/jpeg;base64,' : '') + jpeg.toString('base64')
  const text = spec.prompt + Object.keys(foods).join('、')
  return {
    model: cfg.model,
    ...cfg.options,
    stream: false,
    max_tokens: spec.max_tokens,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url } },
          { type: 'text', text },
        ],
      },
    ],
  }
}
function value(v, max, min = 0) {
  if (!Number.isFinite(v) || v < min || v > max) fail('invalid')
  return v
}
function row(item) {
  if (!item || typeof item.name !== 'string') fail('invalid')
  const name = item.name.trim()
  if (!/^[\u3400-\u9fffa-zA-Z0-9（）()·、 +\-]{1,40}$/.test(name) || !/[\u3400-\u9fff]/.test(name))
    fail('invalid')
  const amount = value(item.amount, 5000, 1)
  if (known(foods, name)) return { name, amount, ...foods[name].values }
  const out = { name, amount }
  for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fiber'])
    out[k] = item[k] == null ? null : value(item[k], k === 'kcal' ? 930 : 100)
  const { kcal, protein, carbs, fat, fiber } = out
  if (kcal === null || (fiber != null && carbs != null && fiber > carbs + 0.5)) fail('invalid')
  if ((protein || 0) + (carbs || 0) + (fat || 0) > 103) fail('invalid')
  if ([protein, carbs, fat].every(Number.isFinite)) {
    const estimate = 4 * protein + 4 * carbs + 9 * fat - 2 * (fiber || 0)
    if (Math.abs(kcal - estimate) > Math.max(35, 0.35 * estimate)) fail('invalid')
  }
  return out
}
function normalize(doc) {
  const choice = doc?.choices?.[0]
  const content = choice?.message?.content
  if (typeof content !== 'string' || ![undefined, null, 'stop'].includes(choice.finish_reason))
    fail('upstream')
  let result
  try {
    result = JSON.parse(content)
  } catch (_) {
    fail('invalid')
  }
  if (!Array.isArray(result?.items) || result.items.length > 12) fail('invalid')
  if (!result.items.length) fail('no_food')
  const items = result.items.map(row)
  if (items.reduce((v, i) => v + i.amount, 0) > 5000) fail('invalid')
  return items
}

// Never follow redirects, retry, accept a caller-supplied URL, or forward provider error bodies.
function post(provider, key, jpeg) {
  const payload = Buffer.from(JSON.stringify(body(provider, jpeg)))
  return new Promise((resolve, reject) => {
    const invalid = () => reject(new Error('upstream'))
    const req = https.request(
      options(provider).url,
      {
        method: 'POST',
        agent: false,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': payload.length,
          Authorization: 'Bearer ' + key,
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy()
          return invalid()
        }
        const pieces = []
        let size = 0
        res.on('data', (x) => {
          size += x.length
          if (size > 512 * 1024) {
            res.destroy()
            return invalid()
          }
          pieces.push(x)
        })
        res.on('error', invalid)
        res.on('aborted', invalid)
        res.on('end', () => {
          try {
            resolve(normalize(JSON.parse(Buffer.concat(pieces).toString('utf8'))))
          } catch (e) {
            reject(new Error(['no_food', 'invalid'].includes(e.message) ? e.message : 'upstream'))
          }
        })
      },
    )
    const timeout = setTimeout(() => {
      reject(new Error('timeout'))
      req.destroy()
    }, 23000)
    req.on('close', () => clearTimeout(timeout))
    req.on('error', invalid)
    req.end(payload)
  })
}
module.exports = { options, body, normalize, post }
