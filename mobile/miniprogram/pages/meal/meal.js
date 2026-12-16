const { screen, dataset, ask, show } = require('../../lib/screen.js')
const { E, randomID, dayNow, quietMessage } = require('../../lib/client.js')
const Photo = require('../../lib/photo.js')
Page(
  screen({
    privatePage: true,
    data: {
      slots: ['早餐', '午餐', '晚餐', '加餐'],
      stage: 'choose',
      photo: '',
      waiting: false,
      submitted: false,
      weightOpen: false,
      editing: false,
      error: '',
      number: '',
      netError: '',
    },
    init(query) {
      if (query.id) {
        const original = this.client.state.notes.meals.find((m) => m.id === decodeURIComponent(query.id))
        if (!original) {
          this.setData({ error: '该餐食已不在记录里。', stage: 'missing' })
          return
        }
        if (wx.setNavigationBarTitle) wx.setNavigationBarTitle({ title: '餐食详情' })
        this.original = original
        this.setData({ editing: true })
        this.populate(original)
      }
    },
    present() {
      return {
        photos: this.client.photos,
        host: this.client.cloudOnly ? '微信云开发' : this.client.link ? this.client.link.origin : '',
        recipient: (this.pinned || this.client.vendor)?.label || '',
      }
    },
    populate(meal) {
      this.draft = meal
      const result = E('mealView', { meal })
      this.setData({
        stage: 'review',
        result,
        slot: meal.slot,
        error: '',
        number: meal.net == null ? '' : String(meal.net),
      })
    },
    sample() {
      if (!this.client.demo || this.data.stage !== 'choose') return
      this.populate({
        id: randomID(),
        date: this.client.day,
        slot: 1,
        net: null,
        sample: true,
        items: E('sampleMeal').items,
      })
    },
    async pick(e) {
      if (this.data.waiting || !this.client.photos) return
      this.setData({ waiting: true, error: '' })
      try {
        const picture = await Photo.choose(this, dataset(e).from)
        if (!picture) return
        if (this.gone || this.client.epoch !== this.epoch) {
          Photo.discard(picture.path)
          return
        }
        this.pinned = this.client.vendor
        if (!this.pinned) {
          Photo.discard(picture.path)
          throw Error('请先核对识餐服务。')
        }
        this.picture = picture
        this.op = randomID()
        this.setData({
          photo: picture.path,
          recipient: this.pinned.label,
          stage: 'consent',
          submitted: false,
        })
      } catch (error) {
        this.setData({ error: quietMessage(error) })
      } finally {
        if (!this.gone) this.setData({ waiting: false })
      }
    },
    async send() {
      if (!this.picture || this.data.submitted || this.data.waiting || this.data.stage !== 'consent') return
      const date = dayNow()
      const slot = E('slot', { hour: new Date(Date.now() + 28800000).getUTCHours() }).slot
      this.setData({ submitted: true, waiting: true, error: '' })
      try {
        const items = await this.client.identify(this.picture.bytes, this.op, this.epoch, this.pinned?.id)
        if (!this.gone) this.populate({ id: this.op, date, slot, net: null, sample: false, items })
      } catch (e) {
        if (!this.gone) this.setData({ error: quietMessage(e) })
      } finally {
        this.clearImage()
        if (!this.gone) this.setData({ waiting: false, photo: '' })
      }
    },
    slot(e) {
      this.setData({ slot: +dataset(e).index })
    },
    weight() {
      this.setData({
        weightOpen: true,
        netError: '',
        number: this.draft.net == null ? '' : String(this.draft.net),
      })
    },
    hideWeight() {
      this.setData({ weightOpen: false, netError: '' })
    },
    number(e) {
      this.setData({ number: e.detail.value })
    },
    revise(e) {
      try {
        const net = E('net', { text: dataset(e).auto ? '' : this.data.number.replace(',', '.') }).grams
        const updated = { ...this.draft, net }
        const result = E('mealView', { meal: updated })
        this.draft = updated
        this.setData({ weightOpen: false, result, netError: '' })
      } catch (err) {
        this.setData({ netError: quietMessage(err) })
      }
    },
    retake() {
      if (this.data.waiting || this.data.editing) return
      this.clearImage()
      this.draft = null
      this.pinned = null
      this.setData({ stage: 'choose', submitted: false, photo: '', result: null, error: '' })
    },
    async save() {
      if (this.saving || !this.draft || this.data.stage !== 'review') return
      await this.apply({
        ...this.draft,
        action: 'meal',
        slot: this.data.slot,
        expected: this.original || null,
      })
    },
    async remove() {
      if (!this.original || this.saving) return
      if (await ask('删除这餐？', '删除记录不能撤回已提交的识别请求。', '删除', true))
        await this.apply({ action: 'deleteMeal', id: this.original.id, expected: this.original })
    },
    async apply(change) {
      this.saving = true
      try {
        const result = await this.client.change(change, this.epoch)
        if (result.pending) show('待同步，请在设置中核对')
        wx.navigateBack()
      } catch (error) {
        this.saving = false
        this.setData({ error: quietMessage(error) })
      }
    },
    privacy() {
      const policy = (this.pinned || this.client.vendor)?.policy
      if (policy) wx.setClipboardData({ data: policy })
    },
    clearImage() {
      if (this.picture) Photo.discard(this.picture.path)
      this.picture = null
    },
    dispose() {
      this.gone = true
      this.clearImage()
    },
    hold() {},
  }),
)
