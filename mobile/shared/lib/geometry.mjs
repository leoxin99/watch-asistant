import encoded from './anatomy.mjs'

// World units are millimetres. +x is the model's right, +y up, +z anterior.
// The neutral scaffold, the rectus and the latissimus are schematic lofts.
// They supplement, rather than rescale, the atlas's available surface muscles.
export function geometry() {
  const shapes = []
  const push = (tag, xyz, tri, both = true) => {
    for (const sign of both ? [1, -1] : [1]) {
      const p = Float32Array.from(xyz, (v, i) => (i % 3 === 0 ? v * sign : v))
      const indices = Uint16Array.from(tri)
      const normals = new Float32Array(p.length)
      for (let k = 0; k < indices.length; k += 3) {
        if (sign < 0) [indices[k], indices[k + 1]] = [indices[k + 1], indices[k]]
        const a = 3 * indices[k],
          b = 3 * indices[k + 1],
          c = 3 * indices[k + 2]
        const ux = p[b] - p[a],
          uy = p[b + 1] - p[a + 1],
          uz = p[b + 2] - p[a + 2]
        const vx = p[c] - p[a],
          vy = p[c + 1] - p[a + 1],
          vz = p[c + 2] - p[a + 2]
        const nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx
        const l = Math.max(0.1, Math.sqrt(Math.hypot(nx, ny, nz)))
        for (const i of [a, b, c]) {
          normals[i] += nx / l
          normals[i + 1] += ny / l
          normals[i + 2] += nz / l
        }
      }
      for (let i = 0; i < p.length; i += 3) {
        const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1
        for (let k = i; k < i + 3; k++) normals[k] /= l
      }
      shapes.push({ tag, p, indices, normals })
    }
  }
  const blob = Uint8Array.from(decode(encoded), (c) => c.charCodeAt(0)),
    v = new DataView(blob.buffer)
  let q = 0
  const short = () => {
    q += 2
    return v.getInt16(q - 2, true)
  }
  while (q < blob.length) {
    let tag = ''
    while (blob[q]) tag += String.fromCharCode(blob[q++])
    q++
    const cnt = blob[q++]
    for (let i = 0; i < cnt; i++) {
      const pts = blob[q++],
        faces = short(),
        lo = [short(), short(), short()],
        hi = [short(), short(), short()]
      const vertices = Array.from(
        { length: pts * 3 },
        (_, i) => lo[i % 3] + ((hi[i % 3] - lo[i % 3]) * blob[q++]) / 255
      )
      let triangles = blob.slice(q, q + 3 * faces)
      q += 3 * faces
      // Clip distal tendons at the neutral wrist and ankle cuffs.
      if (['arm', 'shin', 'quad'].includes(tag)) {
        const low = { arm: 783, shin: 39, quad: 374 }[tag]
        triangles = triangles.filter((_, j) => {
          const i = j - (j % 3)
          return [0, 1, 2].every((k) => vertices[triangles[i + k] * 3 + 1] >= low)
        })
      }
      push(tag, vertices, triangles)
    }
  }
  function loft(rows, both = true, tag = 'base', n = 16) {
    const vertices = [],
      tri = []
    rows.forEach(([y, x, z, w, d, slope = 0], i) => {
      for (let j = 0; j < n; j++) {
        const t = (j * 2 * Math.PI) / n,
          a = Math.cos(t),
          b = Math.sin(t)
        vertices.push(x + a * w, y, z + b * d + a * slope)
        if (i) {
          const u = (i - 1) * n + j,
            next = (i - 1) * n + ((j + 1) % n)
          tri.push(u, u + n, next, next, u + n, next + n)
        }
      }
    })
    push(tag, vertices, tri, both)
  }
  // Simplified mannequin: face, ears, neck, ribcage and pelvis.
  loft(
    [
      [1420, 0, 55, 2, 4],
      [1434, 0, 41, 34, 43],
      [1462, 0, 14, 54, 76],
      [1492, 0, 3, 65, 96],
      [1520, 0, 0, 71, 100],
      [1550, 0, -1, 74, 99],
      [1584, 0, -1, 69, 86],
      [1612, 0, -1, 55, 68],
      [1626, 0, 0, 39, 47],
      [1635, 0, 0, 21, 24],
      [1638, 0, 0, 1, 1],
    ],
    false,
    'base',
    24
  )
  loft([
    [1471, 62, 0, 1, 2],
    [1484, 67, 0, 9, 10],
    [1517, 69, -3, 9, 12],
    [1534, 65, -3, 2, 3],
  ])
  loft(
    [
      [1250, 0, 8, 96, 64],
      [1330, 0, -8, 98, 53],
      [1360, 0, -11, 62, 52],
      [1400, 0, -15, 51, 47],
      [1430, 0, -21, 50, 49],
      [1460, 0, -22, 49, 54],
      [1490, 0, -22, 49, 62],
      [1528, 0, -23, 50, 59],
    ],
    false
  )
  loft(
    [
      [697, 0, 0, 16, 38],
      [741, 0, 6, 86, 62],
      [794, 0, 9, 131, 75],
      [881, 0, 5, 134, 85],
      [962, 0, 12, 110, 82],
      [1020, 0, 15, 108, 87],
      [1125, 0, 9, 126, 94],
      [1190, 0, 7, 130, 98],
      [1260, 0, 2, 138, 85],
      [1308, 0, -7, 131, 62],
      [1330, 0, -20, 88, 41],
    ],
    false
  )
  loft([
    [1188, 141, -12, 26, 37],
    [1240, 160, -25, 42, 41],
    [1282, 156, -25, 47, 42],
    [1320, 131, -23, 51, 27],
    [1341, 86, -29, 36, 16],
    [1362, 45, -34, 19, 12],
  ])
  // Right upper and lower limbs, mirrored for the opposite side.
  loft([
    [750, 265, 37, 19, 14],
    [784, 255, 23, 25, 19, -3],
    [845, 251, 9, 26, 21, -4],
    [900, 239, -9, 29, 23, -4],
    [970, 231, -14, 28, 26],
    [1035, 218, -28, 28, 26],
    [1075, 210, -29, 27, 24],
    [1160, 196, -27, 27, 24],
    [1222, 187, -29, 24, 26],
    [1280, 171, -23, 25, 28],
  ])
  loft([
    [672, 288, 71, 29, 8, -10],
    [694, 286, 62, 37, 13, -10],
    [730, 276, 47, 41, 17, -7],
    [771, 260, 30, 28, 20],
    [799, 258, 22, 21, 13],
  ])
  for (let i = 0; i < 4; i++) {
    const x = 258 + 19 * i,
      z = 80 - 5 * i,
      y = [647, 624, 617, 627][i]
    loft(
      [
        [y, x + 5, z + 16, 1, 1],
        [y + 6, x + 4, z + 14, 6, 6],
        [660, x + 2, z + 8, 7, 7],
        [689, x, z - 5, 9, 11],
        [714, x - 6, z - 19, 9, 9],
      ],
      true,
      'base',
      8
    )
  }
  loft(
    [
      [661, 324, 65, 2, 3],
      [668, 324, 61, 7, 7],
      [698, 321, 50, 10, 10],
      [739, 298, 37, 13, 13],
      [754, 286, 35, 9, 11],
    ],
    true,
    'base',
    10
  )
  loft([
    [-40, 79, -15, 24, 20],
    [0, 78, -24, 33, 31],
    [64, 75, -32, 24, 24],
    [180, 74, -34, 30, 26],
    [264, 74, -30, 32, 30],
    [323, 78, -18, 37, 33],
    [367, 80, -17, 41, 38],
    [401, 80, -16, 38, 35],
    [450, 86, -13, 41, 38],
    [581, 89, -4, 52, 42],
    [719, 76, 2, 58, 51],
    [812, 71, 5, 63, 58],
    [888, 80, 9, 45, 49],
  ])
  loft([
    [-76, 94, 42, 1, 2],
    [-75, 94, 42, 30, 99, 10],
    [-70, 94, 35, 40, 117, 12],
    [-52, 94, 34, 45, 116, 14],
    [-38, 90, 25, 44, 111, 16],
    [-25, 87, 7, 38, 84, 12],
    [-12, 82, -14, 34, 56],
    [8, 80, -26, 32, 37],
    [33, 78, -26, 25, 25],
  ])
  // External oblique meets the midline at a stylised segmented abdominal wall.
  for (const [y0, y1, z, x, w] of [
    [834, 961, 104, 22, 21],
    [964, 1026, 114, 25, 24],
    [1029, 1090, 120, 27, 26],
    [1093, 1153, 120, 26, 25],
  ]) {
    const d = y1 - y0
    loft(
      [
        [y0, x, z - 12, w * 0.67, 4],
        [y0 + d * 0.12, x, z - 7, w * 0.87, 11, -2],
        [y0 + d * 0.51, x, z - 6, w, 16, -3],
        [y1 - 7, x, z - 8, w * 0.96, 12, -3],
        [y1, x, z - 9, w * 0.74, 4],
      ],
      true,
      'abs',
      14
    )
  }
  loft(
    [
      [852, 42, -80, 2, 4],
      [929, 58, -82, 32, 10, 13],
      [1012, 69, -77, 51, 14, 18],
      [1094, 88, -81, 63, 16, 26],
      [1160, 108, -84, 50, 20, 31],
      [1203, 128, -71, 34, 19, 24],
      [1259, 158, -45, 3, 4],
    ],
    true,
    'lat',
    16
  )
  return shapes
}

// JSCore and WeChat's app context have no browser atob().
function decode(b64) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let text = '',
    v = 0,
    bits = 0
  for (const ch of b64.replace(/=+$/, '')) {
    v = (v << 6) | alphabet.indexOf(ch)
    bits += 6
    if (bits >= 8) {
      bits -= 8
      text += String.fromCharCode((v >> bits) & 255)
    }
  }
  return text
}
export function native() {
  return geometry().map((s) => ({
    tag: s.tag,
    p: Array.from(s.p),
    normals: Array.from(s.normals),
    indices: Array.from(s.indices),
  }))
}
