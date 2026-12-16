// The WeChat client reads a paired projection. It never calls HealthKit or Garmin.
const engine = require('./engine.js')
const E = engine.call
const Providers = require('./providers.js')
const { MealCloud } = require('./cloud.js')
const STORE = 'wrist.pairing.v1'
const dayNow = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
const randomID = () =>
  'wx-' +
  Date.now().toString(36) +
  '-' +
  Math.random().toString(36).slice(2, 12) +
  Math.random().toString(36).slice(2, 12)
const errors = {
  changed: '另一台设备刚刚更新了记录，请重新同步。',
  session: '配对已过期或已撤销，请重新配对。',
  pair: '请使用未过期、未使用的微信配对码。',
  readonly: '微信仅可修改餐食与训练补记。',
  large: '文件或记录过大。',
  format: '服务不支持这份数据。',
  invalid: '请核对数据格式或重新选图。',
  duplicate: '图片已提交，未重复发送。',
  limit: '已达到识餐提交上限。',
  disabled: '服务尚未开启识餐。',
  no_food: '未识别到食物，请重拍一人份。',
  busy: '服务繁忙，请稍后手动操作。',
  upstream: '识餐暂未返回有效结果。可能已计费，未重发。',
  timeout: '已停止等待识餐结果，可能已计费，未重发。',
  provider: '识餐服务商有变动。请在设置刷新，核对接收方后重新选图。',
  account: '微信身份未通过。请核对 AppID 和体验名单。',
  unavailable: '云函数暂不可用，请核对配置。',
  storage: '用量记录暂不可用，未提交给模型。',
  operation: '本次请求无效，请重新选图。',
  network: '网络连接中断，尚未确认同步。',
  photo: '连接中断，图片可能已发送。请先核对用量，未自动重发。',
  other: '无法确认服务器响应。请核对地址和版本。',
}
class Failure extends Error {
  constructor(code) {
    super(errors[code] || errors.other)
    this.code = code
  }
}
function parseLine(text) {
  const match = /^(https:\/\/[a-zA-Z0-9.-]+(?::(\d{1,5}))?)\/?\s+([A-Za-z0-9_-]{16,128})$/.exec(
    String(text).trim(),
  )
  if (!match || (match[2] && !(Number(match[2]) > 0 && Number(match[2]) < 65536)))
    throw Error('请粘贴个人服务器的 HTTPS 地址和一次性微信配对码。')
  return { origin: match[1], code: match[3] }
}
function validLink(link) {
  if (!link || !/^[0-9a-f]{24}$/.test(link.owner) || !/^[A-Za-z0-9_-]{43}$/.test(link.token)) return false
  try {
    return parseLine(link.origin + ' ' + link.token).origin === link.origin
  } catch (_) {
    return false
  }
}
function request(api, link, path, method = 'GET', data, op, provider) {
  return new Promise((resolve, reject) => {
    if (path !== 'pair' && !validLink(link)) return reject(new Failure('session'))
    const header = { Accept: 'application/json', 'Content-Type': op ? 'image/jpeg' : 'application/json' }
    if (path !== 'pair') header.Authorization = 'Bearer ' + link.token
    if (op) {
      header['Idempotency-Key'] = op
      header['X-Wrist-Provider'] = provider
    }
    const options = {
      url: link.origin + '/v1/' + path,
      method,
      timeout: op ? 38500 : 18000,
      enableCache: false,
      enableHttp2: false,
      dataType: 'json',
      header,
      success(res) {
        const doc = res.data
        if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return reject(new Failure('other'))
        if (res.statusCode !== 200) return reject(new Failure(doc.error || 'other'))
        resolve(doc)
      },
      fail() {
        reject(new Failure(op ? 'photo' : 'network'))
      },
    }
    if (data !== undefined) options.data = data
    // Do not use wx.uploadFile: both clients transmit only the redrawn JPEG bytes.
    api.request(options)
  })
}
function quietMessage(err) {
  return err && /[\u3400-\u9fff]/.test(err.message) ? err.message : errors.other
}

class Client {
  constructor(api) {
    this.api = api
    this.cloud = new MealCloud(api)
    this.listeners = new Set()
    this.busy = false
    this.reset()
  }
  reset() {
    this.cloudOnly = false
    this.state = E('demo')
    this.demo = true
    this.revision = null
    this.base = null
    this.dirty = false
    this.link = null
    this.conflicts = []
    this.remember = false
    this.lastPull = 0
    this.alert = ''
    this.status = {}
    this.ready = true
    this.epoch = (this.epoch || 0) + 1
  }
  get canRemember() {
    return !!(
      this.api.canIUse &&
      this.api.canIUse('setStorage.object.encrypt') &&
      this.api.canIUse('getStorage.object.encrypt')
    )
  }
  get label() {
    if (this.cloudOnly) return '本机饮食'
    return this.demo
      ? '示例'
      : { apple: 'Apple 健康', garmin: '佳明归档', local: '已配对' }[this.state.archive.provider] ||
          '个人档案'
  }
  get day() {
    return this.demo ? this.state.archive.as_of : dayNow()
  }
  get photos() {
    return !this.demo && this.ready && this.status.photos === true
  }
  get vendor() {
    return Providers.vendor(this.status.provider)
  }
  get personal() {
    return this.link ? this.link.origin + ' · ' + this.link.owner.slice(-6) : ''
  }
  get editable() {
    return !this.busy && this.ready && !this.conflicts.length
  }
  on(fn) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  emit() {
    this.listeners.forEach((fn) => fn())
  }
  meta() {
    return {
      source: this.label,
      cloudOnly: this.cloudOnly,
      savedLocal: this.cloudOnly && this.remember,
      vendor: this.vendor?.label || '',
      demo: this.demo,
      ready: this.ready,
      busy: this.busy,
      canEdit: this.editable,
      notice: this.alert,
      pending: this.dirty,
      hasConflicts: this.conflicts.length > 0,
    }
  }
  view(key = 0, span = 7) {
    return E('view', { ...this.state, key, span, mealDay: this.day })
  }
  dayView(date) {
    return E('day', { ...this.state, date })
  }
  session(id, index) {
    return E('activity', { ...this.state, id, index })
  }
  async exclusive(fn) {
    if (this.busy) throw new Failure('busy')
    this.busy = true
    this.emit()
    try {
      return await fn()
    } finally {
      this.busy = false
      this.emit()
    }
  }
  async open() {
    if (!this.canRemember) return
    await this.exclusive(async () => {
      const link = await new Promise((resolve) =>
        this.api.getStorage({
          key: STORE,
          encrypt: true,
          success: (r) => resolve(r.data),
          fail: () => resolve(null),
        }),
      )
      if (!validLink(link)) {
        let diary
        try {
          diary = await this.cloud.read()
        } catch (_) {
          return
        }
        if (diary && Array.isArray(diary.meals)) {
          // No network on launch for a local diary. The cloud function will check the pinned ID again.
          this.localDiary({ photos: true, photo_provider: diary.provider }, diary.meals, true)
        }
        return
      }
      this.remember = true
      this.use(link)
      await this.load()
    })
  }
  localDiary(data, meals, remember) {
    const notes = E('notes', { notes: { meals, edits: [] } })
    if (notes.meals.some((m) => m.sample)) throw new Failure('invalid')
    this.reset()
    this.state = { ...E('blank'), notes }
    this.cloudOnly = true
    this.demo = false
    this.status = Providers.status(data, true)
    this.remember = !!remember
    this.alert = remember ? '' : '临时模式 · 关闭小程序进程后记录会消失。'
  }
  async startCloud(remember = false) {
    if (!this.demo) throw new Failure('busy')
    return this.exclusive(async () => {
      const data = await this.cloud.call({ action: 'status' })
      if (
        data.error === 'enroll' &&
        typeof data.enrollment === 'string' &&
        /^[a-f0-9]{64}$/.test(data.enrollment)
      )
        return data.enrollment
      if (data.error) throw new Failure(data.error)
      if (!Providers.status(data, true).photos) throw new Failure('disabled')
      const keep = !!remember && this.canRemember
      const diary = keep ? await this.cloud.read() : null
      if (diary && !Array.isArray(diary.meals)) throw new Failure('invalid')
      if (keep) await this.cloud.save({ meals: diary?.meals || [] }, data.photo_provider)
      this.localDiary(data, diary?.meals || [], keep)
      return ''
    })
  }
  async leaveCloud() {
    if (!this.cloudOnly) return
    await this.exclusive(async () => {
      if (this.remember) {
        try {
          this.cloud.clear()
        } catch (_) {
          throw Error('加密日记未确认清除，请检查微信存储。')
        }
      }
      this.reset()
    })
  }
  use(link) {
    this.epoch++
    this.state = E('blank')
    this.ready = false
    this.link = link
    this.demo = false
    this.base = null
    this.revision = null
    this.alert = ''
    this.dirty = false
    this.status = {}
    this.conflicts = []
    this.emit()
  }
  async bind(line, remember) {
    if (this.link || this.cloudOnly) throw Error('请先退出当前模式。')
    const { origin, code } = parseLine(line)
    return this.exclusive(async () => {
      const r = await request(this.api, { origin }, 'pair', 'POST', { client: 'wechat', code })
      const link = { origin, token: r.token, owner: r.owner }
      if (!validLink(link)) throw new Failure('other')
      this.use(link)
      let failed = false
      if (remember && this.canRemember) {
        this.remember = await new Promise((resolve) =>
          this.api.setStorage({
            key: STORE,
            encrypt: true,
            data: link,
            success: () => resolve(true),
            fail: () => resolve(false),
          }),
        )
        failed = !this.remember
      }
      await this.load()
      if (failed) this.alert = '加密存储不可用，仅保持本次连接。'
    })
  }
  async disconnect() {
    return this.exclusive(async () => {
      let remote = false
      try {
        if (this.link) {
          await request(this.api, this.link, 'logout', 'POST')
          remote = true
        }
      } catch (e) {
        remote = e.code === 'session'
      }
      let failed = false
      try {
        this.api.removeStorageSync(STORE)
      } catch (_) {
        failed = true
      }
      this.reset()
      if (failed) this.alert = '未确认移除凭据，请清除小程序存储。'
      else if (!remote) this.alert = '已退出。服务器未确认撤销，请在服务端撤销微信配对。'
    })
  }
  handle(err) {
    if (err.code === 'session') {
      try {
        this.api.removeStorageSync(STORE)
      } catch (_) {}
      this.reset()
    }
    this.alert = quietMessage(err)
    this.emit()
  }
  async refresh(force = false, prefer) {
    if (this.cloudOnly && !this.busy && force) {
      return this.exclusive(async () => {
        try {
          const data = await this.cloud.call({ action: 'status' })
          if (data.error === 'enroll') throw new Failure('account')
          if (data.error) throw new Failure(data.error)
          const status = Providers.status(data, true)
          if (!status.photos) throw new Failure('disabled')
          if (this.remember) await this.cloud.save(this.state.notes, status.provider)
          this.status = status
          this.alert = this.remember ? '' : '临时模式 · 关闭小程序进程后记录会消失。'
        } catch (err) {
          this.status = {}
          this.handle(err)
        }
      })
    }
    if (this.busy || !this.link) return
    if (!force && (Date.now() - this.lastPull < 20000 || this.conflicts.length)) return
    await this.exclusive(async () => {
      try {
        await this.load(prefer)
      } catch (err) {
        this.handle(err)
      }
    })
  }
  async load(prefer) {
    const data = await request(this.api, this.link, 'data')
    if (!Number.isSafeInteger(data.revision) || data.revision < 0) throw new Failure('other')
    const archive = data.archive
      ? E('import', { archive: data.archive, provider: data.archive.provider })
      : E('blank').archive
    const remote = E('notes', { notes: data.notes })
    let next = remote,
      changed = false
    this.status = Providers.status(data)
    if (this.dirty) {
      const choice = data.revision === this.pendingRevision ? prefer : undefined
      const plan = E('plan', { base: this.base, local: this.state.notes, remote, prefer: choice })
      if (plan.conflicts.length && !choice) {
        this.conflicts = plan.conflicts
        this.pendingRevision = data.revision
        this.alert = '两端修改了同一条记录。请在设置核对，暂未覆盖。'
        return
      }
      next = plan.notes
      changed = plan.changed
    }
    this.state = { archive, notes: next }
    this.ready = true
    this.base = remote
    this.revision = data.revision
    this.conflicts = []
    this.pendingRevision = null
    this.lastPull = Date.now()
    this.dirty = changed
    this.alert = ''
    if (changed) await this.commit()
  }
  async commit() {
    const result = await request(this.api, this.link, 'data', 'PUT', {
      revision: this.revision,
      notes: this.state.notes,
    })
    if (result.revision !== this.revision + 1) throw new Failure('other')
    this.revision = result.revision
    this.dirty = false
    this.base = this.state.notes
    this.alert = ''
  }
  async change(change, epoch) {
    if (epoch !== this.epoch || !this.editable) throw Error('请刷新后重新打开这条记录。')
    const notes = E('change', { ...this.state, change, demo: this.demo })
    if (this.cloudOnly) {
      return this.exclusive(async () => {
        if (this.remember) await this.cloud.save(notes, this.status.provider || '')
        this.state = { ...this.state, notes }
        return { local: true }
      })
    }
    this.state = { ...this.state, notes }
    if (this.demo) {
      this.emit()
      return { local: true }
    }
    this.dirty = true
    return this.exclusive(async () => {
      try {
        try {
          await this.commit()
        } catch (e) {
          if (e.code === 'changed') await this.load()
          else throw e
        }
      } catch (err) {
        this.handle(err)
        if (this.demo) throw err
        this.alert = '修改暂存在当前会话，退出可能丢失。' + quietMessage(err)
      }
      return { pending: this.dirty }
    })
  }
  async identify(bytes, op, epoch, provider) {
    if (!provider || provider !== this.vendor?.id) throw new Failure('provider')
    if (this.epoch !== epoch || !this.photos || !this.editable) throw new Failure('disabled')
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength > 2097152) throw new Failure('large')
    return this.exclusive(async () => {
      try {
        const data = this.cloudOnly
          ? await this.cloud.send(op, provider, bytes)
          : await request(this.api, this.link, 'recognitions', 'POST', bytes, op, provider)
        if (data.error) throw new Failure(data.error === 'enroll' ? 'account' : data.error)
        if ((data.photo_provider === undefined ? 'boohee' : data.photo_provider) !== provider)
          throw new Failure('provider')
        this.status = { photos: true, provider, day_left: data.day_left, month_left: data.month_left }
        return data.items
      } catch (err) {
        this.status = { photos: !['account', 'provider', 'disabled'].includes(err.code), provider }
        if (err.code === 'session') this.handle(err)
        throw err
      }
    })
  }
}

module.exports = { Client, E, parseLine, randomID, dayNow, quietMessage }
