const { Client } = require('./lib/client.js')
App({
  onLaunch() {
    const client = (this.client = new Client(wx))
    client.open().catch((e) => client.handle(e))
  },
  onShow() {
    if (this.client) this.client.refresh()
  },
})
