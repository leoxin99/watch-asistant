// Only the JPEG redrawn on a private 2D canvas may leave the client.
function strip(bytes) {
  const src = new Uint8Array(bytes)
  const invalid = () => {
    throw Error('图片转码失败，请重新拍摄。')
  }
  if (src[0] !== 255 || src[1] !== 216 || src[src.length - 2] !== 255 || src[src.length - 1] !== 217)
    invalid()
  const output = new Uint8Array(src.length)
  output.set(src.subarray(0, 2))
  let i = 2,
    w = 2
  while (i < src.length - 3) {
    const start = i
    if (src[i++] !== 255) invalid()
    while (src[i] === 255) i++
    const code = src[i++]
    if (code === 218) {
      output.set(src.subarray(start), w)
      return output.slice(0, w + src.length - start).buffer
    }
    const len = src[i] * 256 + src[i + 1]
    if (!Number.isInteger(len) || len < 2 || i + len > src.length) invalid()
    i += len
    if (code !== 254 && !(code >= 225 && code <= 239)) {
      output.set(src.subarray(start, i), w)
      w += i - start
    }
  }
  invalid()
}

function api(method, params = {}, target = wx) {
  return new Promise((resolve, reject) => target[method]({ ...params, success: resolve, fail: reject }))
}
function discard(path) {
  if (!path) return
  try {
    wx.getFileSystemManager().unlink({ filePath: path, fail() {} })
  } catch (_) {}
}
function getCanvas(page) {
  return new Promise((resolve, reject) => {
    wx.createSelectorQuery()
      .in(page)
      .select('#encode')
      .fields({ node: true })
      .exec((results) => {
        if (results && results[0] && results[0].node) resolve(results[0].node)
        else reject(Error('当前版本不支持安全重绘，请更新微信。'))
      })
  })
}
function raster(canvas, path, edge) {
  return new Promise((resolve, reject) => {
    const image = canvas.createImage()
    image.onload = () => {
      try {
        const w = image.width,
          h = image.height
        if (!(w > 0 && h > 0 && w * h <= 65000000)) throw Error('请选择分辨率较低的餐图。')
        const ratio = Math.min(1, edge / Math.max(w, h))
        canvas.width = Math.round(w * ratio)
        canvas.height = Math.round(h * ratio)
        if (Math.min(canvas.width, canvas.height) < 32) throw Error('图片太小，请换一张。')
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve()
      } catch (e) {
        reject(e)
      }
    }
    image.onerror = () => reject(Error('无法在本机打开图片。'))
    image.src = path
  })
}
async function choose(page, sourceType) {
  if (wx.requirePrivacyAuthorize) {
    try {
      await api('requirePrivacyAuthorize')
    } catch (_) {
      throw Error('未获照片处理授权。你仍可以查看手表记录。')
    }
  }
  let selected
  try {
    selected = await api('chooseMedia', {
      count: 1,
      mediaType: ['image'],
      sourceType: [sourceType],
      sizeType: ['compressed'],
      camera: 'back',
    })
  } catch (e) {
    if (/cancel/i.test(e.errMsg || '')) return null
    throw Error('相机或相册不可用，请检查微信权限。')
  }
  const file = selected.tempFiles[0]
  if (!file || !file.tempFilePath || !(file.size > 0 && file.size <= 15 * 1024 * 1024))
    throw Error('请选择 15 MiB 以内的餐图。')
  const canvas = await getCanvas(page)
  try {
    await raster(canvas, file.tempFilePath, page.client.cloudOnly ? 1024 : 1440)
    for (const quality of [0.87, 0.72, 0.59]) {
      const tmp = await new Promise((resolve, reject) =>
        wx.canvasToTempFilePath(
          {
            canvas,
            x: 0,
            y: 0,
            width: canvas.width,
            height: canvas.height,
            destWidth: canvas.width,
            destHeight: canvas.height,
            fileType: 'jpg',
            quality,
            success: (r) => resolve(r.tempFilePath),
            fail: () => reject(Error('无法生成 JPEG。')),
          },
          page,
        ),
      )
      let keep = false
      try {
        const { data } = await api('readFile', { filePath: tmp }, wx.getFileSystemManager())
        const bytes = strip(data)
        if (bytes.byteLength <= (page.client.cloudOnly ? 600 * 1024 : 2097152)) {
          keep = true
          return { path: tmp, bytes }
        }
      } finally {
        if (!keep) discard(tmp)
      }
    }
    throw Error('图片压缩后仍过大，请重拍。')
  } finally {
    canvas.width = 1
    canvas.height = 1
  }
}
module.exports = { choose, strip, discard }
