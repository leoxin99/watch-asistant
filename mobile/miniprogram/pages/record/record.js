const { screen, parts } = require('../../lib/screen.js')
Page(
  screen({
    privatePage: true,
    data: { showSource: false },
    init(query) {
      this.date = query.date || this.client.day
      const mode = query.mode || 'day'
      this.setData({ mode })
      if (wx.setNavigationBarTitle)
        wx.setNavigationBarTitle({
          title: mode === 'food' ? '饮食记录' : mode === 'sleep' ? '睡眠与基线' : this.date,
        })
    },
    present() {
      const day = this.client.dayView(this.date)
      const v = this.client.view()
      const dates = [this.client.day, ...v.foodDates]
      const night = this.date === v.day ? v.night : day.sleep
      return {
        day,
        night,
        parts: parts(night.title),
        dates,
        idx: dates.indexOf(this.date),
        json: JSON.stringify(day.source, null, 2),
        food: day.food,
      }
    },
    chooseDate(e) {
      this.date = this.data.dates[+e.detail.value]
      this.paint()
    },
    fields() {
      this.setData({ showSource: !this.data.showSource })
    },
  })
)
