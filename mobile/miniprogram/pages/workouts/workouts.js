const { screen, dataset } = require('../../lib/screen.js')
const figure = require('../../lib/figure.js')
Page(
  screen({
    data: { tab: 0, options: ['全部', '力量', '跑步', '其他'], full: false, selected: '', graphics: true },
    init() {
      this.start = 0
      this.limit = 12
      this.sources = 16
      this.angle = -0.15
      this.tags = new Set()
    },
    present() {
      if (this.client.cloudOnly) return { caption: '本机饮食' }
      const { training, sessions } = this.client.view()
      this.tags = new Set(training.muscles.map((x) => x.tag))
      const tab = this.data.tab,
        classes = ['', 'strength', 'run']
      const items = sessions.filter(
        (s) => !tab || (tab === 3 ? !classes.includes(s.kind) : s.kind === classes[tab])
      )
      if (this.start >= items.length) {
        this.start = 0
        this.limit = 12
      }
      const chosen = training.muscles.find((m) => m.tag === this.data.selected)
      const summary = { ...training, muscles: training.muscles.map(({ tag, name }) => ({ tag, name })) }
      return {
        caption: '近 7 日 · ' + training.start + ' – ' + training.end,
        training: summary,
        rows: items.slice(this.start || 0, this.limit),
        more: this.limit < items.length,
        previous: this.start > 0,
        chosen: chosen
          ? {
              ...chosen,
              rows: chosen.rows.slice(this.sources - 16, this.sources).map((r, index) => ({ ...r, index })),
              previous: this.sources > 16,
              more: this.sources < chosen.rows.length,
            }
          : null,
      }
    },
    filter(e) {
      this.start = 0
      this.limit = 12
      this.setData({ tab: +dataset(e).index }, () => this.paint())
    },
    more() {
      this.start = this.limit
      this.limit += 12
      this.paint()
    },
    earlier() {
      this.start = Math.max(0, this.start - 12)
      this.limit = this.start + 12
      this.paint()
    },
    sourcePage(e) {
      this.sources = Math.max(16, this.sources + Number(dataset(e).step) * 16)
      this.paint()
    },
    details() {
      this.setData({ full: !this.data.full, selected: '' }, () => this.paint())
    },
    focus(e) {
      const tag = dataset(e).tag,
        selected = this.data.selected === tag ? '' : tag
      this.sources = 16
      this.angle = ['rear', 'tri', 'trap', 'blade', 'spine', 'hip', 'ham', 'calf', 'lat'].includes(selected)
        ? Math.PI
        : -0.15
      this.setData({ selected }, () => this.paint())
    },
    draw() {
      if (this.model) this.model.draw(this.angle, this.tags, this.data.selected)
    },
    afterPaint() {
      if (this.client.cloudOnly) {
        this.model = null
        return
      }
      if (this.model) {
        this.draw()
        return
      }
      if (!this.data.graphics || this.starting || !wx.createSelectorQuery) return
      this.starting = true
      wx.createSelectorQuery()
        .in(this)
        .select('#figure')
        .fields({ node: true, size: true })
        .exec((results) => {
          this.starting = false
          if (this.gone) return
          const area = results && results[0]
          try {
            if (!area || !area.node || !area.width) throw Error()
            this.model = figure.attach(
              area.node,
              area.width,
              area.height,
              wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : 2
            )
            this.draw()
          } catch (_) {
            this.setData({ graphics: false })
          }
        })
    },
    begin(e) {
      this.drag = { x: e.touches[0].clientX, angle: this.angle, moved: false }
    },
    turn(e) {
      if (!this.drag) return
      const diff = e.touches[0].clientX - this.drag.x
      if (Math.abs(diff) > 4) this.drag.moved = true
      this.angle = this.drag.angle + diff * 0.032
      this.draw()
    },
    end() {
      if (this.drag && !this.drag.moved) {
        this.angle += Math.PI
        this.draw()
      }
      this.drag = null
    },
    dispose() {
      this.gone = true
      if (this.model) this.model.dispose()
      this.model = null
    },
  })
)
