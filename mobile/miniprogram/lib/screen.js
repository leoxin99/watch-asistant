const { quietMessage } = require('./client.js')
const show = (title) => wx.showToast({ title, icon: 'none', duration: 2200 })
const message = (title, content) => wx.showModal({ title, content, showCancel: false })
const ask = (title, content, confirmText = '确认', danger = false) =>
  new Promise((resolve) => {
    wx.showModal({
      title,
      content,
      confirmText,
      confirmColor: danger ? '#cf3339' : '#006bea',
      success: (r) => resolve(!!r.confirm),
      fail: () => resolve(false),
    })
  })
function go(name, query = '') {
  wx.navigateTo({ url: '/pages/' + name + '/' + name + query })
}
function dataset(e) {
  return e.currentTarget.dataset
}
function screen(page) {
  return {
    data: {},
    onLoad(query = {}) {
      this.client = getApp().client
      this.query = query
      this.epoch = this.client.epoch
      let inset = 56
      if (wx.getMenuButtonBoundingClientRect) {
        const area = wx.getMenuButtonBoundingClientRect()
        if (area && area.bottom) inset = Math.max(44, area.bottom + 6)
      }
      this.setData({ inset })
      if (this.init) this.init(query)
    },
    onShow() {
      if (wx.hideShareMenu) wx.hideShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] })
      if (this.unlisten) this.unlisten()
      this.unlisten = this.client.on(() => this.paint())
      this.paint()
    },
    onHide() {
      if (this.unlisten) this.unlisten()
    },
    onUnload() {
      if (this.unlisten) this.unlisten()
      if (this.dispose) this.dispose()
    },
    paint() {
      const data = this.client.meta()
      if (this.epoch !== this.client.epoch && this.privatePage) {
        if (!this.leaving) {
          this.leaving = true
          if (this.dispose) this.dispose()
          wx.switchTab({ url: '/pages/today/today' })
        }
        return
      }
      try {
        const extra = this.present ? this.present() : {}
        this.setData({ ...data, ...extra }, () => {
          if (this.afterPaint) this.afterPaint()
        })
      } catch (e) {
        this.setData({ ...data, notice: quietMessage(e) })
      }
    },
    async onPullDownRefresh() {
      try {
        await this.client.refresh(true)
        this.paint()
      } finally {
        wx.stopPullDownRefresh()
      }
    },
    settings() {
      go('settings')
    },
    record(e) {
      go('record', '?date=' + encodeURIComponent(dataset(e).date))
    },
    openSession(e) {
      const { id, index } = dataset(e)
      go('session', '?index=' + encodeURIComponent(index) + (id ? '&id=' + encodeURIComponent(id) : ''))
    },
    meal(e) {
      const { id } = dataset(e)
      go('meal', id ? '?id=' + encodeURIComponent(id) : '')
    },
    note(e) {
      message('未完成', quietMessage(e))
    },
    ...page,
  }
}
function parts(label) {
  return String(label || '—')
    .split(' ')
    .map((text, index) => ({ index, text, number: /^[0-9—]/.test(text) }))
}
module.exports = { screen, dataset, show, message, ask, go, parts }
