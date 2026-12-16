// Synthetic data only. Exercise real Page handlers and compile WXML and WXSS for Linux CI.
// The result is a component tree. This does not emulate all iOS / WeChat OS behavior.
const path = require('node:path')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const root = path.join(__dirname, '../miniprogram')
const { Client } = require(path.join(root, 'lib/client.js'))
global.window = {}
const { wxmlToJs, wxssToJs } = require('miniprogram-compiler')
const templates = new Function('global', wxmlToJs(root))({})
const sheet = wxssToJs(root)
assert(sheet.length > 0)
const app = { client: null }
global.getApp = () => app
const logs = []
const wx = (global.wx = {
  showToast(x) {
    logs.push(x.title)
  },
  showModal(x) {
    logs.push(x.title)
    x.success?.({ confirm: false })
  },
  hideShareMenu() {},
  navigateTo(x) {
    logs.push(x.url)
  },
  stopPullDownRefresh() {},
  navigateBack() {},
  switchTab(x) {
    logs.push(x.url)
  },
  getMenuButtonBoundingClientRect() {
    return { bottom: 44 }
  },
  canIUse() {
    return false
  },
  request() {
    throw Error('unexpected request in offline demonstration')
  },
})
let pageDef = null
global.Page = (data) => {
  pageDef = data
}
function page(name, query = {}, client = app.client) {
  app.client = client
  const rel = 'pages/' + name + '/' + name
  const src = path.join(root, rel + '.js')
  delete require.cache[src]
  require(src)
  const instance = {
    ...pageDef,
    data: structuredClone(pageDef.data),
    setData(part, cb) {
      assert.ok(Buffer.byteLength(JSON.stringify(part)) < 1024 * 1024, 'setData too large')
      Object.assign(this.data, part)
      if (cb) cb()
    },
  }
  instance.onLoad(query)
  instance.onShow()
  instance.compile = () => templates(rel + '.wxml')(structuredClone(instance.data))
  return instance
}
const e = (dataset = {}, value) => ({ currentTarget: { dataset }, detail: { value } })
function strings(node) {
  return typeof node === 'string' ? node : node?.children?.map(strings).join('') || ''
}
function walk(node, fn) {
  if (!node || typeof node !== 'object') return
  fn(node)
  for (const child of node.children || []) walk(child, fn)
}
function validate(p, node) {
  walk(node, (tag) => {
    for (const [k, v] of Object.entries(tag.attr || {})) {
      if (/^(bind|catch)/.test(k) && v)
        assert.equal(typeof p[v], 'function', 'missing ' + k + ' handler ' + v)
      if (k === 'src' && v.startsWith('/assets/')) assert.ok(fs.existsSync(path.join(root, v)), v)
    }
  })
  assert(!/undefined|\bNaN\b/.test(strings(node)))
}
function fresh() {
  app.client = new Client(wx)
  return app.client
}
fresh()
module.exports = { fresh, page, e, strings, walk, logs, validate, root, wx, app }
