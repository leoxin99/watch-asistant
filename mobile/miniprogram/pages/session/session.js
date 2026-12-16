const { screen, dataset, show, ask } = require('../../lib/screen.js')
function integer(text, max, optional) {
  if (text === '' && optional) return null
  if (!/^\d{1,4}$/.test(text) || +text < 1 || +text > max) throw Error('请填 1 至 ' + max + ' 的整数。')
  return +text
}
function weight(text) {
  if (text === '') return null
  const s = text.replace(',', '.')
  if (!/^\d{1,4}([.]\d{1,2})?$/.test(s) || +s > 2000)
    throw Error('重量在 0 至 2,000 公斤之间，最多两位小数。')
  return +s
}
const text = (v) => (v == null ? '' : String(v))
const small = (r, index) => ({ index, text: r.text, title: r.title, edited: !!r.edited })
Page(
  screen({
    privatePage: true,
    data: { open: false, chooser: false, fields: false, history: false, limit: 50 },
    init(query) {
      this.id = query.id ? decodeURIComponent(query.id) : ''
      this.index = +query.index
    },
    present() {
      let s
      try {
        s = this.client.session(this.id, this.index)
      } catch (_) {
        return { missing: true }
      }
      this.latest = s
      const { choices, base, expected, source, rows, original, suspended, ...summary } = s
      // Large archives and correction fingerprints never go through setData.
      const first = rows.slice(0, this.data.limit).map(small)
      const json = JSON.stringify(source, null, 2)
      const size = 26000
      return {
        s: summary,
        rows: first,
        more: rows.length > first.length,
        total: rows.length,
        original: original.slice(0, this.data.limit).map(small),
        suspended: suspended.slice(0, this.data.limit).map(small),
        pageCount: Math.ceil(json.length / size),
        raw: json.slice(0, size),
        part: 0,
        missing: false,
      }
    },
    next() {
      this.setData({ limit: Math.min(1100, this.data.limit + 50) }, () => this.paint())
    },
    toggleFields() {
      this.setData({ fields: !this.data.fields })
    },
    history() {
      this.setData({ history: !this.data.history })
    },
    part(e) {
      const part = this.data.part + +dataset(e).delta
      if (part >= 0 && part < this.data.pageCount)
        this.setData({
          part,
          raw: JSON.stringify(this.latest.source, null, 2).slice(part * 26000, (part + 1) * 26000),
        })
    },
    edit(e) {
      const s = this.latest,
        pos = +dataset(e).index
      if (!s || s.stale || !s.id || !this.client.editable || !(pos >= 0 && pos <= s.rows.length)) return
      this.snapshot = s
      const r = s.rows[pos] || {},
        group = r.group || 0
      this.move = r.move ? r : null
      const n = r.sets || 1
      const scope = [
        '全部 ' + n + ' 组',
        ...Array.from({ length: n }, (_, i) => '只改第 ' + (i + 1) + ' 组'),
      ]
      this.setData({
        open: true,
        chooser: false,
        group,
        scope,
        which: 0,
        position: pos,
        append: !s.rows[pos],
        sets: String(n),
        reps: text(r.reps),
        kg: text(r.kg),
        bw: !!r.bw,
        remove: !!r.edited && !r.indexes.length,
        moveName: this.move ? r.title : '请选择',
        groups: s.choices.map((c) => c.name),
        options: s.choices[group].values,
      })
    },
    dismiss() {
      if (!this.client.busy) this.setData({ open: false, chooser: false })
    },
    choose() {
      this.setData({ chooser: !this.data.chooser })
    },
    category(e) {
      const group = +dataset(e).index
      this.setData({ group, options: this.snapshot.choices[group].values })
    },
    select(e) {
      this.move = this.data.options[+dataset(e).index]
      this.setData({ moveName: this.move.title, chooser: false })
    },
    scope(e) {
      this.setData({ which: +e.detail.value })
    },
    bw(e) {
      this.setData({ bw: e.detail.value })
    },
    field(e) {
      const key = dataset(e).key
      if (['kg', 'sets', 'reps'].includes(key)) this.setData({ [key]: e.detail.value })
    },
    async send(action, session) {
      try {
        const res = await this.client.change(
          { ...action, id: session.id, expected: session.expected, base: session.base },
          this.epoch
        )
        this.setData({ open: false, chooser: false })
        show(res.pending ? '待同步' : res.local ? '已改示例' : '已保存')
      } catch (err) {
        this.note(err)
      }
    },
    async save() {
      try {
        const d = this.data
        if (!this.move) throw Error('请先选择动作。')
        const row = {
          move: this.move.move,
          specific: this.move.specific || '',
          sets: d.which ? 1 : integer(d.sets, 100, false),
          reps: integer(d.reps, 1000, true),
          kg: d.bw ? null : weight(d.kg),
          bw: d.bw,
        }
        await this.send({ action: 'lift', index: d.position, which: d.which - 1, row }, this.snapshot)
      } catch (err) {
        this.note(err)
      }
    },
    async drop() {
      if (await ask('删除这条补记？', '原手表记录保留。', '删除', true))
        await this.send({ action: 'drop', index: this.data.position }, this.snapshot)
    },
    async reset() {
      const session = this.latest
      if (await ask('恢复原始记录？', '移除本场所有修正和补记，不改动原始设备。', '恢复', true))
        await this.send({ action: 'reset' }, session)
    },
    hold() {},
  })
)
