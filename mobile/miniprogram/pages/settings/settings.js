const { screen, ask, show, dataset, go } = require('../../lib/screen.js')
const { parseLine, quietMessage } = require('../../lib/client.js')
const links = {
  source: 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html',
  license: 'https://creativecommons.org/licenses/by/4.0/',
}
Page(
  screen({
    data: { remember: false, privacy: false, codeValue: '', error: '' },
    present() {
      const c = this.client
      if (this.lastItems !== c.conflicts) {
        this.lastItems = c.conflicts
        this.reviewPage = 0
        this.chunks = []
        // Do not silently drop rows from a long conflict while asking for a global choice.
        // This also keeps each setData payload comfortably below 1 MiB.
        const width = 1800
        c.conflicts.forEach((item, index) => {
          const mine = Array.from(item.mine),
            theirs = Array.from(item.theirs)
          const parts = Math.max(1, Math.ceil(Math.max(mine.length, theirs.length) / width))
          for (let j = 0; j < parts; j++) {
            const piece = (letters) => letters.slice(j * width, (j + 1) * width).join('')
            this.chunks.push({
              key: index + '-' + j,
              num: index + 1,
              day: item.day,
              kind: item.kind,
              part: parts > 1 ? ' · 第 ' + (j + 1) + '/' + parts + ' 段' : '',
              mine: piece(mine),
              theirs: piece(theirs),
            })
          }
        })
      }
      return {
        connected: !!c.link,
        canRemember: c.canRemember,
        kept: c.remember,
        identity: c.personal,
        day: c.state.archive.as_of,
        status: c.status,
        photos: c.photos,
        conflictCount: c.conflicts.length,
        page: this.reviewPage + 1,
        pages: Math.ceil(this.chunks.length / 6),
        conflicts: this.chunks.slice(this.reviewPage * 6, this.reviewPage * 6 + 6),
      }
    },
    persistMeals(e) {
      this.setData({ keepMeals: !!e.detail.value })
    },
    async activateCloud() {
      if (!this.client.demo || this.client.busy || this.pairing) return
      this.pairing = true
      this.setData({ error: '', enrollment: '' })
      try {
        if (
          !(await ask(
            '使用微信云识餐？',
            '微信云开发会核对当前微信身份。云端保存去标识的用量记录。每张餐图须另行确认后才会发送，不读取手表。' +
              (this.data.keepMeals ? '餐食摘要保存在微信本机加密存储。' : '餐食仅在本次会话内可用。'),
            '继续',
          ))
        )
          return
        const code = await this.client.startCloud(this.data.keepMeals)
        if (code) return this.setData({ enrollment: code })
        wx.switchTab({ url: '/pages/today/today' })
      } catch (e) {
        this.setData({ error: quietMessage(e) })
      } finally {
        this.pairing = false
      }
    },
    copyCode() {
      if (this.data.enrollment) wx.setClipboardData({ data: this.data.enrollment })
    },
    async stopCloud() {
      if (!this.client.cloudOnly || this.client.busy) return
      if (
        !(await ask(
          '退出并清空饮食记录？',
          '本机饮食记录将删除。已提交的请求和用量记录不会撤回。',
          '清空',
          true,
        ))
      )
        return
      try {
        await this.client.leaveCloud()
        this.setData({ keepMeals: false, error: '', enrollment: '' })
        wx.switchTab({ url: '/pages/today/today' })
      } catch (e) {
        this.note(e)
      }
    },
    input(e) {
      this.line = e.detail.value
    },
    remember(e) {
      this.setData({ remember: e.detail.value })
    },
    async connect() {
      if (this.pairing || this.client.busy) return
      const line = this.line || ''
      this.pairing = true
      this.setData({ error: '' })
      try {
        const { origin } = parseLine(line)
        if (
          !(await ask(
            '确认配对个人服务？',
            origin +
              '\n将发送一次性配对码，读取该档案已共享的运动、睡眠和餐食摘要，并允许你修改补记。请核对域名和身份。',
            '同意配对',
          ))
        )
          return
        this.line = ''
        this.setData({ codeValue: '' })
        await this.client.bind(line, this.data.remember)
        show('已配对')
      } catch (e) {
        if (this.client.link) this.client.handle(e)
        this.setData({ error: quietMessage(e) })
      } finally {
        this.pairing = false
      }
    },
    async refresh() {
      await this.client.refresh(true)
    },
    stepReview(e) {
      const step = Number(dataset(e).step)
      const next = this.reviewPage + step
      if (this.client.busy || Math.abs(step) !== 1 || next < 0 || next >= this.data.pages) return
      this.reviewPage = next
      this.paint()
      wx.pageScrollTo?.({ scrollTop: 0, duration: 0 })
    },
    async resolve(e) {
      const snapshot = this.lastItems
      const policy = dataset(e).policy
      if (
        !snapshot.length ||
        this.data.page !== this.data.pages ||
        this.client.busy ||
        !['local', 'remote'].includes(policy)
      )
        return
      if (
        await ask(
          '采用' + (policy === 'local' ? '微信' : '服务器') + '版本？',
          '这会处理全部 ' + snapshot.length + ' 项冲突，其他记录将自动合并。',
          '确认',
          true,
        )
      ) {
        if (snapshot !== this.client.conflicts) return show('冲突已有变化，请重新核对')
        await this.client.refresh(true, policy)
      }
    },
    async logout() {
      if (
        !(await ask(
          '解除微信配对？',
          this.client.dirty
            ? '本次会话中尚未上传的修改会丢失。服务器数据保留。'
            : '清空微信端的会话和配对凭据。iPhone 和服务器上的数据保留。',
          '解除',
          true,
        ))
      )
        return
      try {
        await this.client.disconnect()
        this.setData({ error: '', remember: false })
        wx.switchTab({ url: '/pages/today/today' })
      } catch (e) {
        this.note(e)
      }
    },
    privacy() {
      this.setData({ privacy: !this.data.privacy })
    },
    copy(e) {
      const url = dataset(e).key === 'privacy' ? this.client.vendor?.policy : links[dataset(e).key]
      if (url) wx.setClipboardData({ data: url })
    },
    policy() {
      if (wx.openPrivacyContract)
        wx.openPrivacyContract({ fail: () => show('请先在小程序后台配置隐私保护指引') })
    },
    dispose() {
      this.line = ''
    },
  }),
)
