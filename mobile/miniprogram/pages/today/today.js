const { screen, go, parts } = require('../../lib/screen.js')
Page(
  screen({
    present() {
      const v = this.client.view()
      return {
        caption: v.dayLabel,
        night: v.night,
        parts: parts(v.night.title),
        date: v.day,
        day: v.yesterday,
        food: v.food,
        stale: v.day !== this.client.day,
      }
    },
    sleep() {
      go('record', '?date=' + this.data.date + '&mode=sleep')
    },
    history() {
      go('record', '?date=' + this.data.food.date + '&mode=food')
    },
  })
)
