// Uses the same adapted BodyParts3D triangles as SceneKit. No continuous render loop.
const { geometry } = require('./atlas.js')
const vertex = [
  'attribute vec3 p;',
  'attribute vec3 n;',
  'uniform vec2 rotation;',
  'uniform vec2 scale;',
  'uniform vec3 color;',
  'varying vec3 tint;',
  'void main(){',
  ' float c=rotation.x, s=rotation.y;',
  ' vec3 point=vec3(-p.x*c+p.z*s,p.y-780.0,p.x*s+p.z*c);',
  ' gl_Position=vec4(point.xy*scale,-point.z/950.0,1.0);',
  ' vec3 normal=vec3(-n.x*c+n.z*s,n.y,n.x*s+n.z*c);',
  ' float f=0.48+0.46*max(0.0,dot(normal,vec3(-0.55,0.46,0.69)));',
  ' f+=0.18*pow(max(0.0,1.0-abs(normal.z)),3.0);',
  ' f+=0.15*pow(max(0.0,dot(normal,vec3(-0.35,0.27,0.89))),12.0);',
  ' tint=color*f;',
  '}',
].join('\n')
const fragment = 'precision mediump float; varying vec3 tint; void main(){ gl_FragColor=vec4(tint,1.0); }'
let meshes
function attach(canvas, w, h, dpr = 2) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, preserveDrawingBuffer: true })
  if (!gl) throw Error('设备不支持肌群图')
  const ratio = Math.min(2.5, dpr)
  canvas.width = Math.round(w * ratio)
  canvas.height = Math.round(h * ratio)
  const program = gl.createProgram()
  function add(type, text) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, text)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error('无法加载肌群图')
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  add(gl.VERTEX_SHADER, vertex)
  add(gl.FRAGMENT_SHADER, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('无法显示模型')
  gl.useProgram(program)
  gl.enable(gl.DEPTH_TEST)
  gl.clearColor(0, 0, 0, 0)
  const normal = gl.getAttribLocation(program, 'n'),
    pos = gl.getAttribLocation(program, 'p')
  const color = gl.getUniformLocation(program, 'color'),
    rotation = gl.getUniformLocation(program, 'rotation')
  const unit = Math.min(w / 760, h / 1800)
  gl.uniform2f(gl.getUniformLocation(program, 'scale'), (unit * 2) / w, (unit * 2) / h)
  gl.viewport(0, 0, canvas.width, canvas.height)
  const buffers = []
  function buffer(type, values) {
    const buf = gl.createBuffer()
    gl.bindBuffer(type, buf)
    gl.bufferData(type, values, gl.STATIC_DRAW)
    buffers.push(buf)
    return buf
  }
  // Coalesce the right and left meshes by region to reduce draw calls on mobile.
  if (!meshes) {
    const parts = new Map()
    for (const shape of geometry()) {
      const { tag, p, normals, indices } = shape
      if (!parts.has(tag)) parts.set(tag, { tag, vertices: [], ix: [] })
      const part = parts.get(tag),
        offset = part.vertices.length / 6
      for (let i = 0; i < p.length; i += 3)
        part.vertices.push(p[i], p[i + 1], p[i + 2], normals[i], normals[i + 1], normals[i + 2])
      for (const i of indices) part.ix.push(i + offset)
    }
    meshes = Array.from(parts.values(), (s) => ({
      tag: s.tag,
      xyz: new Float32Array(s.vertices),
      indices: new Uint16Array(s.ix),
    }))
  }
  const list = meshes.map((m) => ({
    tag: m.tag,
    buf: buffer(gl.ARRAY_BUFFER, m.xyz),
    ix: buffer(gl.ELEMENT_ARRAY_BUFFER, m.indices),
    n: m.indices.length,
  }))
  gl.enableVertexAttribArray(pos)
  gl.enableVertexAttribArray(normal)
  function draw(angle, tags, selected) {
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniform2f(rotation, Math.cos(angle), Math.sin(angle))
    for (const part of list) {
      const rgb =
        part.tag === 'base'
          ? [0.42, 0.54, 0.6]
          : part.tag === selected
            ? [1, 0.46, 0.12]
            : tags.has(part.tag)
              ? selected
                ? [0.11, 0.76, 0.74]
                : [0.12, 0.55, 1]
              : [0.78, 0.85, 0.91]
      gl.uniform3f(color, rgb[0], rgb[1], rgb[2])
      gl.bindBuffer(gl.ARRAY_BUFFER, part.buf)
      gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 24, 0)
      gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, 24, 12)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.ix)
      gl.drawElements(gl.TRIANGLES, part.n, gl.UNSIGNED_SHORT, 0)
    }
  }
  return {
    draw,
    dispose() {
      for (const b of buffers) gl.deleteBuffer(b)
      gl.deleteProgram(program)
    },
  }
}
module.exports = { attach }
