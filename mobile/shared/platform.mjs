// WeChat JSCore variants may not provide these small standard library additions.
if (!Object.hasOwn) Object.hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
if (!Array.prototype.at)
  Object.defineProperty(Array.prototype, 'at', {
    configurable: true,
    value: function (i) {
      return this[i < 0 ? this.length + i : i]
    },
  })
if (!Object.fromEntries)
  Object.fromEntries = (entries) => {
    const obj = Object.create(null)
    for (const [k, v] of entries) obj[k] = v
    return obj
  }
