const { screen, dataset, parts, go } = require('../../lib/screen.js')
Page(
  screen({
    data: {
      metric: 0,
      span: 7,
      spans: [7, 28, 90],
      metrics: ['睡眠', '步数', '静息心率', '运动'],
      list: false,
      pairs: false,
      audit: false,
      selected: -1,
    },
    present() {
      if (this.client.cloudOnly) {
        const end = this.client.day
        const days = Array.from({ length: 7 }, (_, i) => {
          const date = new Date(Date.parse(end + 'T00:00:00Z') - i * 86400000).toISOString().slice(0, 10)
          const food = this.client.dayView(date).food
          return { date, count: food.count, calories: food.calories }
        })
        return { trend: { asOf: end }, mealDays: days, entries: days.reduce((n, d) => n + d.count, 0) }
      }
      const trend = this.client.view(this.data.metric, this.data.span).trend
      const selected = this.data.selected < 0 ? trend.bars.length - 1 : this.data.selected
      return {
        trend,
        selected,
        bar: trend.bars[selected],
        parts: parts(trend.mean),
        days: trend.bars.slice().reverse(),
      }
    },
    browseFood(e) {
      go('record', '?mode=food&date=' + encodeURIComponent(dataset(e).date))
    },
    afterPaint() {
      if (this.client.cloudOnly || !wx.createSelectorQuery) return
      wx.createSelectorQuery()
        .in(this)
        .select('#bars')
        .boundingClientRect((rect) => {
          this.rect = rect
        })
        .exec()
    },
    range(e) {
      this.setData({ span: +dataset(e).span, selected: -1, list: false, pairs: false }, () => this.paint())
    },
    metric(e) {
      this.setData({ metric: +dataset(e).metric, selected: -1, list: false }, () => this.paint())
    },
    select(e) {
      this.pick(+dataset(e).index)
    },
    scrub(e) {
      if (!this.rect || !this.rect.width) return
      const x = e.touches[0].clientX,
        i = Math.floor(((x - this.rect.left) / this.rect.width) * this.data.span)
      this.pick(Math.min(this.data.span - 1, Math.max(0, i)))
    },
    pick(i) {
      if (i !== this.data.selected && this.data.trend.bars[i])
        this.setData({ selected: i, bar: this.data.trend.bars[i] })
    },
    dates() {
      this.setData({ list: !this.data.list })
    },
    toggleAudit() {
      this.setData({ audit: !this.data.audit })
    },
    pairs() {
      this.setData({ pairs: !this.data.pairs })
    },
  })
)
