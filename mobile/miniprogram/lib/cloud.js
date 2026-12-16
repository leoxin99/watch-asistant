// Leave env empty for the Mini Program's default CloudBase environment.
// Only a public environment ID may be placed here, never an access key.
const ENV = ''
const KEY = 'wrist.meals.local.v1'
class MealCloud {
  constructor(api) {
    this.api = api
    this.started = false
  }
  async call(data) {
    const api = this.api.cloud
    if (!api || typeof api.callFunction !== 'function')
      throw Error('请在已关联云开发环境的微信小程序中使用。')
    try {
      if (!this.started) {
        api.init(ENV ? { env: ENV, traceUser: false } : { traceUser: false })
        this.started = true
      }
      const reply = await api.callFunction({ name: 'wristMeal', data })
      if (reply && reply.result && typeof reply.result === 'object') return reply.result
    } catch (_) {}
    throw Error(
      data.action === 'recognize'
        ? '云函数未确认结果。可能已计费，请核对用量，未自动重发。'
        : '无法连接腕记云函数。请核对小程序 AppID、环境和部署状态。',
    )
  }
  send(op, provider, bytes) {
    if (bytes.byteLength > 600 * 1024) throw Error('餐图过大，请重拍。')
    if (!this.api.arrayBufferToBase64) throw Error('请更新微信后使用拍照记餐。')
    return this.call({ action: 'recognize', op, provider, jpeg: this.api.arrayBufferToBase64(bytes) })
  }
  read() {
    return new Promise((resolve, reject) =>
      this.api.getStorage({
        key: KEY,
        encrypt: true,
        success: (r) => resolve(r.data),
        fail: (e) => {
          if (/not found|no such data|不存在/i.test(e?.errMsg || '')) resolve(null)
          else reject(Error('本机加密记录无法读取，暂未覆盖。请检查微信版本或使用临时模式。'))
        },
      }),
    )
  }
  save(notes, provider) {
    // No photos, keys, provider replies or wearable data in the local diary.
    return new Promise((resolve, reject) =>
      this.api.setStorage({
        key: KEY,
        encrypt: true,
        data: { meals: notes.meals, provider },
        success: () => resolve(true),
        fail: () => reject(Error('微信加密存储失败。未保存本次修改，请检查空间或删除旧记录。')),
      }),
    )
  }
  clear() {
    this.api.removeStorageSync(KEY)
  }
}
module.exports = { MealCloud }
