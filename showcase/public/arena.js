// The arena in 3D, for matches that are being played right now. The blocks are those of the real field, and the bodies
// move by the rules of the game: 20 steps a second, the same walk, turn, swing and hurt poses.
// Two uses: show() plays what one visitor's answers say, feed() draws where everybody really stands, ten times a second.
export async function arena(canvas, tags, panel) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false })
  if (!gl) return null
  const map = (await (await fetch('/map.txt')).text()).trim().split('\n').map((l) => l.split(' ').map(Number))
  const PI = Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k

  // ---- blocks
  const X0 = -64, Y0 = 60, Z0 = -40, SX = 128, SY = 48, SZ = 128, LOBBY = 45, cells = new Int8Array(SX * SY * SZ).fill(-1)
  const at = (x, y, z) => (x -= X0, y -= Y0, z -= Z0, x < 0 || y < 0 || z < 0 || x >= SX || y >= SY || z >= SZ ? -1 : cells[(y * SZ + z) * SX + x])
  for (const [a, b, c, d, e, f, t] of map) for (let y = Math.min(b, e); y <= Math.max(b, e); y++) for (let z = Math.min(c, f); z <= Math.max(c, f); z++) for (let x = Math.min(a, d); x <= Math.max(a, d); x++) {
    const i = ((y - Y0) * SZ + z - Z0) * SX + x - X0
    if (x >= X0 && y >= Y0 && z >= Z0 && x < X0 + SX && y < Y0 + SY && z < Z0 + SZ) cells[i] = t
  }
  const first = cells.slice(), WATER = 21, PLANTS = new Set([28, 29, 30, 31, 32, 33]), SMALL = new Set([26, 27, 34, 35, 36]), GLOW = new Set([6, 23, 27])
  const glass = (t) => t === 12 || t === 13 || t === WATER, full = (t) => t >= 0 && !glass(t) && !PLANTS.has(t) && !SMALL.has(t), solid = (x, y, z) => full(at(x, y, z))
  const firm = (t) => t >= 0 && t !== WATER && !PLANTS.has(t)
  const floor = (x, z, from = 82) => { for (let y = from; y > 74; y--) if (firm(at(Math.floor(x), y, Math.floor(z)))) return y + 1; return null }

  // Our own small drawings of the blocks, 16 by 16. The last four are sides of blocks that look different on top.
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const COLOURS = [[53, 57, 157], [58, 175, 217], [161, 39, 35], [241, 118, 20], [72, 72, 74], [54, 49, 57], [176, 205, 196], [236, 230, 223], [236, 230, 223], [247, 208, 62], [74, 60, 92], [144, 61, 47], [76, 127, 153], [216, 127, 51],
    [104, 168, 66], [122, 122, 122], [222, 207, 156], [88, 132, 58], [98, 138, 66], [238, 172, 202], [76, 44, 52], [58, 118, 214], [118, 88, 54], [244, 158, 82], [198, 166, 44], [228, 224, 214], [104, 74, 44], [255, 206, 120], [214, 44, 36], [78, 110, 226], [250, 214, 52], [240, 150, 190], [246, 246, 246], [96, 158, 60], [58, 134, 50], [240, 190, 60], [112, 82, 50], [90, 116, 44], [122, 94, 58], [134, 96, 67],
    [134, 96, 67], [182, 128, 122], [255, 170, 50], [150, 116, 72]]
  const texels = new Uint8Array(16 * 16 * 4 * COLOURS.length)
  COLOURS.forEach((c, t) => {
    const blot = Array.from({ length: 16 }, rnd), blade_ = Array.from({ length: 16 }, () => 3 + Math.floor(rnd() * 10))
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const edge = Math.min(x, y, 15 - x, 15 - y); let k = 1, a = 255, n = (rnd() - 0.5), o = null
      if (t < 4) k = 0.94 + 0.13 * (((x + (y >> 1) * 2) >> 1) % 2) * (y % 2 ? 0.8 : 0.35) + n * 0.12 - (y % 4 === 3 ? 0.07 : 0)
      else if (t === 4) k = edge === 0 ? (x === 15 || y === 15 ? 0.62 : 1.12) : 0.95 + n * 0.16 + (blot[(x >> 2) + (y >> 2) * 4] - 0.5) * 0.16
      else if (t === 5) k = edge === 0 ? (x === 15 || y === 15 ? 0.55 : 1.05) : 0.92 + n * 0.3 + (blot[(x >> 2) + (y >> 2) * 4] - 0.5) * 0.35
      else if (t === 6) { const q = Math.min(x % 8, y % 8, 7 - (x % 8), 7 - (y % 8)); k = q === 0 ? 0.8 : 1.1 + n * 0.1 + q * 0.04 }
      else if (t === 9) k = edge === 0 ? (x === 15 || y === 15 ? 0.72 : 1.14) : 0.93 + ((x + y) % 7 < 2 ? 0.12 : 0) + n * 0.07
      else if (t === 12 || t === 13) a = edge === 0 ? 215 : 110
      else if (t === 14 || t === 37) k = 0.96 + n * 0.3 + (blot[(x >> 2) + (y >> 2) * 4] - 0.5) * 0.12
      else if (t === 15) { const row = y >> 2, joint = (x + (row % 2) * 4) % 8; k = y % 4 === 3 || joint === 7 ? 0.68 : (y % 4 === 0 || joint === 0 ? 1.12 : 0.98) + n * 0.12 }
      else if (t === 17 || t === 18 || t === 19) { k = 0.72 + rnd() * 0.5; if (t === 18 && blot[(x >> 2) + (y >> 2) * 4] > 0.72 && x % 4 && y % 4 && x % 4 < 3 && y % 4 < 3) o = (x + y) % 3 ? [226, 112, 196] : [250, 196, 236]; if (t === 19 && rnd() < 0.12) o = [255, 214, 230] }
      else if (t === 20 || t === 38) k = 0.9 + (x % 4 === 1 ? -0.16 : 0.06) + n * 0.16
      else if (t === WATER) a = 176, k = 0.96 + n * 0.08 + ((x + (y >> 1) * 5) % 11 < 2 ? 0.16 : 0)
      else if (t === 22 || t === 36) k = (y % 4 === 3 ? 0.68 : 1) + n * 0.12 - ((x + (y >> 2) * 6) % 16 === 0 ? 0.25 : 0)
      else if (t === 23) k = 0.94 + blot[(x >> 2) + (y >> 2) * 4] * 0.22 + n * 0.1
      else if (t === 24) k = 0.9 + (x % 3 === 0 ? -0.14 : 0.08) + n * 0.2, (y === 3 || y === 12) && (o = [150, 60, 34])
      else if (t === 25) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); k = 1 + n * 0.05; if (d < 2 || (d > 4 && d < 6)) o = [214, 48, 40] }
      else if (t >= 28 && t <= 32) { const dx = x - 7.5, dy = y - 5, d = Math.hypot(dx, dy); a = 0; if (y > 6 && (x === 7 || x === 8)) a = 255, o = [62, 128, 46]; if (y > 9 && y < 13 && (x === 5 || x === 10)) a = 255, o = [74, 146, 54]; if (d < (t === 31 ? 2.8 : 3.6)) a = 255, o = d < 1.3 ? (t === 32 ? [246, 200, 50] : t === 28 ? [44, 20, 20] : c.map((v) => v * 0.7)) : null, k = 0.92 + ((x + y) % 2) * 0.12 }
      else if (t === 33) { a = 15 - y < blade_[x] && x % 3 !== 1 ? 255 : 0; k = 0.7 + (15 - y) * 0.05 }
      else if (t === 34) { a = Math.hypot(x - 7.5, y - 7.5) < 7.3 && !(x > 7 && Math.abs(y - 7.5) < (x - 7) * 0.5) ? 255 : 0; k = 0.9 + n * 0.2 }
      else if (t === 40) { k = 0.95 + n * 0.26; if (y < 3 + (blade_[x] % 3)) o = [104, 168, 66].map((v) => v * (0.92 + n * 0.3)) }
      else if (t === 41 || t === 43) k = 0.86 + (Math.round(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5))) % 3 ? 0.14 : 0) + n * 0.08
      else if (t === 42) { const h = 15 - y; a = h < blade_[x] + 3 ? 255 : 0; o = h < 4 ? [255, 236, 150] : h < 8 ? [255, 176, 50] : [240, 96, 30] }
      else k = 0.99 + n * (t < 9 ? 0.03 : 0.07)
      texels.set([...(o || c.map((v) => clamp(v * k, 0, 255))), a], ((t * 16 + y) * 16 + x) * 4)
    }
  })

  // ---- small matrix kit, column first
  const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o }
  const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], K = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]
  const RX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1] }
  const RY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1] }
  const RZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }
  const chain = (...m) => m.reduce(mul)

  const program = (v, f) => {
    const p = gl.createProgram()
    for (const [kind, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(kind); gl.shaderSource(s, '#version 300 es\nprecision highp float;precision highp sampler2DArray;\n' + src); gl.compileShader(s); gl.attachShader(p, s) }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) || 'shader')
    return { p, u: new Proxy({}, { get: (o, n) => (o[n] ??= gl.getUniformLocation(p, n)) }) }
  }
  const mesh = (data, sizes, usage = gl.STATIC_DRAW) => {
    const vao = gl.createVertexArray(), buf = gl.createBuffer(), stride = sizes.reduce((a, b) => a + b)
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), usage)
    let o = 0; sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, o * 4); o += n })
    return { vao, buf, n: data.length / stride }
  }
  const draw = (m, mode = gl.TRIANGLES) => { gl.bindVertexArray(m.vao); gl.drawArrays(mode, 0, m.n) }

  const world = program(`layout(location=0) in vec3 p;layout(location=1) in vec3 uv;layout(location=2) in float l;uniform mat4 vp;out vec3 t;out float s;void main(){t=uv;s=l;gl_Position=vp*vec4(p,1.);}`,
    `in vec3 t;in float s;uniform sampler2DArray tex;out vec4 o;void main(){vec4 c=texture(tex,t);if(c.a<.35)discard;o=vec4(c.rgb*s,c.a);}`)
  const body = program(`layout(location=0) in vec3 p;layout(location=1) in vec2 uv;layout(location=2) in vec3 n;uniform mat4 vp,m;out vec2 t;out float s;void main(){t=uv;vec3 w=normalize(mat3(m)*n);s=min(1.,.42+.6*(max(0.,dot(w,normalize(vec3(.2,1.,-.7))))+max(0.,dot(w,normalize(vec3(-.2,1.,.7))))));gl_Position=vp*m*vec4(p,1.);}`,
    `in vec2 t;in float s;uniform sampler2D tex;uniform float hurt,fade;out vec4 o;void main(){vec4 c=texture(tex,t);if(c.a<.1)discard;c.rgb*=s;c.rgb=mix(c.rgb,vec3(1.,0.,0.),hurt*.3);o=vec4(c.rgb,c.a*fade);}`)
  const sky = program(`out vec2 q;void main(){q=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(q,.99999,1.);}`,
    `in vec2 q;uniform vec3 f,r,u;out vec4 o;void main(){float h=normalize(f+q.x*r+q.y*u).y;vec3 c=mix(vec3(.70,.815,1.),vec3(.47,.655,1.),smoothstep(0.,.42,h));o=vec4(h<0.?mix(c,vec3(.66,.77,.97),min(1.,-h*1.6)):c,1.);}`)
  const flat = program(`layout(location=0) in vec3 p;layout(location=1) in vec4 c;uniform mat4 vp;uniform vec3 eye;uniform float far;out vec4 k;void main(){k=c;if(far>0.)k.a*=1.-smoothstep(far*.35,far,length(p.xz-eye.xz));gl_Position=vp*vec4(p,1.);}`,
    `in vec4 k;out vec4 o;void main(){o=k;}`)

  // Every visible side of a block, darker in the corners, as the game lights it.
  const SIDES = [[0, 1, 0, 1], [0, -1, 0, 0.5], [0, 0, -1, 0.8], [0, 0, 1, 0.8], [-1, 0, 0, 0.6], [1, 0, 0, 0.6]]
  const SKINS = { 14: [14, 40, 39], 20: [41, 20, 41], 38: [43, 38, 43] }
  /** A box inside a block, in sixteenths. */
  const chip = (out, x, y, z, [a, b, c, d, e, f], t, bright = 1) => {
    const p = (i, j, k) => [x + (i ? d : a) / 16, y + (j ? e : b) / 16, z + (k ? f : c) / 16]
    for (const [q, l] of [[[p(0, 1, 0), p(1, 1, 0), p(1, 1, 1), p(0, 1, 1)], 1], [[p(0, 0, 0), p(1, 0, 0), p(1, 1, 0), p(0, 1, 0)], 0.8], [[p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)], 0.8], [[p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)], 0.65], [[p(1, 0, 0), p(1, 0, 1), p(1, 1, 1), p(1, 1, 0)], 0.65]]) { const w = [[0.3, 0.7], [0.7, 0.7], [0.7, 0.3], [0.3, 0.3]]; for (const i of [0, 1, 2, 0, 2, 3]) out.push(...q[i], ...w[i], t, l * bright) }
  }
  const cross = (out, x, y, z, t, l) => { for (const [a, b] of [[0.15, 0.85], [0.85, 0.15]]) { const q = [[x + a, y, z + 0.15], [x + b, y, z + 0.85], [x + b, y + 1, z + 0.85], [x + a, y + 1, z + 0.15]], w = [[0, 1], [1, 1], [1, 0], [0, 0]]; for (const i of [0, 1, 2, 0, 2, 3]) out.push(...q[i], ...w[i], t, l) } }
  const shapes = {
    26: (o, x, y, z) => { chip(o, x, y, z, [1, 0, 1, 5, 4, 15], 20); chip(o, x, y, z, [11, 0, 1, 15, 4, 15], 20); chip(o, x, y, z, [1, 3, 2, 15, 7, 6], 38); chip(o, x, y, z, [1, 3, 10, 15, 7, 14], 38); cross(o, x, y + 0.3, z, 42, 1.15) },
    27: (o, x, y, z) => { chip(o, x, y, z, [5, 0, 5, 11, 7, 11], 27, 1.25); chip(o, x, y, z, [6, 7, 6, 10, 9, 10], 4); chip(o, x, y, z, [7, 9, 7, 9, 12, 9], 4) },
    34: (o, x, y, z) => { const q = [[x, y - 0.1, z], [x + 1, y - 0.1, z], [x + 1, y - 0.1, z + 1], [x, y - 0.1, z + 1]], w = [[0, 0], [1, 0], [1, 1], [0, 1]]; for (const i of [0, 1, 2, 0, 2, 3]) o.push(...q[i], ...w[i], 34, 1) },
    35: (o, x, y, z) => { chip(o, x, y, z, [5, 4, 5, 11, 12, 11], 35, 1.1); chip(o, x, y, z, [4, 3, 4, 12, 5, 12], 35); chip(o, x, y, z, [0, 13, 7, 16, 15, 9], 20); chip(o, x, y, z, [0, 0, 6, 2, 15, 10], 4); chip(o, x, y, z, [14, 0, 6, 16, 15, 10], 4) },
    36: (o, x, y, z) => chip(o, x, y, z, [6, 0, 6, 10, 16, 10], 36),
  }
  function build(from, to) {
  const solidMesh = [], glassMesh = []
  for (let y = Y0; y < Y0 + SY; y++) for (let z = from; z < to; z++) for (let x = X0; x < X0 + SX; x++) {
    const t = at(x, y, z)
    if (t < 0) continue
    if (PLANTS.has(t)) { cross(solidMesh, x, y, z, t, 1); continue }
    if (SMALL.has(t)) { shapes[t](solidMesh, x, y, z); continue }
    for (const [dx, dy, dz, light] of SIDES) {
      const n = at(x + dx, y + dy, z + dz)
      if (full(n) || n === t) continue
      const u = dx ? [0, 0, 1] : [1, 0, 0], v = dy ? [0, 0, 1] : [0, 1, 0], q = []
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const p = [x + (dx > 0 ? 1 : 0) + u[0] * a + v[0] * b, y + (dy > 0 ? 1 : 0) + u[1] * a + v[1] * b, z + (dz > 0 ? 1 : 0) + u[2] * a + v[2] * b]
        const sa = a ? 1 : -1, sb = b ? 1 : -1, o = [x + dx, y + dy, z + dz], s = (i, j) => solid(o[0] + u[0] * i + v[0] * j, o[1] + u[1] * i + v[1] * j, o[2] + u[2] * i + v[2] * j)
        const e = s(sa, 0), f = s(0, sb), c = s(sa, sb), ao = glass(t) || GLOW.has(t) ? 1 : [0.55, 0.7, 0.85, 1][e && f ? 0 : 3 - e - f - c]
        if (t === WATER && p[1] > y && at(x, y + 1, z) !== WATER) p[1] -= 0.12
        q.push([...p, a, dy ? b : 1 - b, SKINS[t] ? SKINS[t][dy > 0 ? 0 : dy ? 2 : 1] : t, GLOW.has(t) ? Math.max(0.92, light) : light * ao])
      }
      const order = q[0][6] + q[2][6] >= q[1][6] + q[3][6] ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0]
      for (const i of order) (glass(t) ? glassMesh : solidMesh).push(...q[i])
    }
  }
  return [mesh(solidMesh, [3, 3, 1]), mesh(glassMesh, [3, 3, 1])]
  }
  const field = build(Z0, LOBBY)
  let garden = build(LOBBY, Z0 + SZ), changed = ''
  /** What guards planted, broke or built: [x, y, z, block], and -1 for nothing. */
  function edit(list) {
    const now = JSON.stringify(list)
    if (now === changed || (!changed && !list.length)) return
    changed = now
    cells.set(first)
    for (const [x, y, z, t] of list) if (z >= LOBBY && z < Z0 + SZ && x >= X0 && x < X0 + SX && y >= Y0 && y < Y0 + SY) cells[((y - Y0) * SZ + z - Z0) * SX + x - X0] = t
    for (const m of garden) gl.deleteVertexArray(m.vao), gl.deleteBuffer(m.buf)
    garden = build(LOBBY, Z0 + SZ)
  }
  const blocks = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, blocks)
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 16, 16, COLOURS.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, texels); gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR)
  const smooth = gl.getExtension('EXT_texture_filter_anisotropic'); if (smooth) gl.texParameterf(gl.TEXTURE_2D_ARRAY, smooth.TEXTURE_MAX_ANISOTROPY_EXT, 4)

  // Square clouds, 12 blocks wide and 4 high, at the height the game has them.
  const sheet = []; { const N = 84, hold = []
    for (let i = 0; i < N * N; i++) hold.push(0)
    for (let k = 0; k < 620; k++) { const x = Math.floor(rnd() * N), z = Math.floor(rnd() * N), w = 1 + Math.floor(rnd() * 6), d = 1 + Math.floor(rnd() * 3); for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) if (rnd() > 0.12) hold[((z + j) % N) * N + (x + i) % N] = 1 }
    const on = (x, z) => x >= 0 && z >= 0 && x < N && z < N && hold[z * N + x], quad = (a, b, c, d, l) => { for (const p of [a, b, c, a, c, d]) sheet.push(...p, l, l, l * 1.01, 0.82) }
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (on(x, z)) {
      const a = (x - N / 2) * 12, b = (z - N / 2) * 12, y = 192, A = a + 12, B = b + 12, Y = y + 4
      quad([a, y, b], [A, y, b], [A, y, B], [a, y, B], 0.72)
      if (!on(x - 1, z)) quad([a, y, b], [a, Y, b], [a, Y, B], [a, y, B], 0.9); if (!on(x + 1, z)) quad([A, y, b], [A, Y, b], [A, Y, B], [A, y, B], 0.9)
      if (!on(x, z - 1)) quad([a, y, b], [A, y, b], [A, Y, b], [a, Y, b], 0.8); if (!on(x, z + 1)) quad([a, y, B], [A, y, B], [A, Y, B], [a, Y, B], 0.8)
    } }
  const clouds = mesh(sheet, [3, 4])

  // ---- bodies: the boxes of a player, with the layout of a normal skin
  function box(x, y, z, w, h, d, u, v, grow) {
    const a = [x - grow, y - grow, z - grow].map((n) => n / 16), b = [x + w + grow, y + h + grow, z + d + grow].map((n) => n / 16), o = []
    const face = (n, ps, u0, v0, u1, v1) => { const c = [[u1, v0], [u0, v0], [u0, v1], [u1, v1]]; for (const i of [0, 1, 2, 0, 2, 3]) o.push(...ps[i], c[i][0] / 64, c[i][1] / 64, ...n) }
    const p = (i, j, k) => [i ? b[0] : a[0], j ? b[1] : a[1], k ? b[2] : a[2]]
    face([0, -1, 0], [p(1, 0, 1), p(0, 0, 1), p(0, 0, 0), p(1, 0, 0)], u + d, v, u + d + w, v + d)
    face([0, 1, 0], [p(1, 1, 0), p(0, 1, 0), p(0, 1, 1), p(1, 1, 1)], u + d + w, v + d, u + d + 2 * w, v)
    face([-1, 0, 0], [p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)], u, v + d, u + d, v + d + h)
    face([0, 0, -1], [p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0)], u + d, v + d, u + d + w, v + d + h)
    face([1, 0, 0], [p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1)], u + d + w, v + d, u + 2 * d + w, v + d + h)
    face([0, 0, 1], [p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)], u + 2 * d + w, v + d, u + 2 * d + 2 * w, v + d + h)
    return o
  }
  const part = (x, y, z, w, h, d, u, v, U, V, g) => mesh([...box(x, y, z, w, h, d, u, v, 0), ...box(x, y, z, w, h, d, U, V, g)], [3, 2, 3])
  const PARTS = { head: part(-4, -8, -4, 8, 8, 8, 0, 0, 32, 0, 0.5), body: part(-4, 0, -2, 8, 12, 4, 16, 16, 16, 32, 0.25), ra: part(-3, -2, -2, 4, 12, 4, 40, 16, 40, 32, 0.25), la: part(-1, -2, -2, 4, 12, 4, 32, 48, 48, 48, 0.25), rl: part(-2, 0, -2, 4, 12, 4, 0, 16, 0, 32, 0.25), ll: part(-2, 0, -2, 4, 12, 4, 16, 48, 0, 48, 0.25) }
  const texture = (src, w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); w ? gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src) : gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); for (const [k, v] of [[gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t }
  const skins = {}, OUTFIT = { blue: [70, 150, 255], purple: [176, 108, 255], orange: [255, 146, 50], pink: [255, 112, 178], white: [236, 240, 250], gold: [255, 205, 60] }
  let plain
  /** The same guard in other colours: only the green parts change. Gold covers more. */
  function outfits() {
    const c = document.createElement('canvas'); c.width = c.height = 64
    const p = c.getContext('2d', { willReadFrequently: true })
    for (const [n, [R, G, B]] of Object.entries(OUTFIT)) {
      p.clearRect(0, 0, 64, 64); p.drawImage(plain, 0, 0)
      const d = p.getImageData(0, 0, 64, 64), b = d.data
      for (let i = 0; i < b.length; i += 4) {
        const g = b[i + 1], green = g > 45 && g > b[i] * 1.25 && g > b[i + 2] * 1.02, y = (i / 4) >> 6, dark = n === 'gold' && y >= 16 && !(b[i] > 130 && b[i] > b[i + 2] * 1.15)
        if (green || dark) { const k = green ? g / 230 : 0.45 + (b[i] + g + b[i + 2]) / 765 * 0.9; b[i] = Math.min(255, R * k); b[i + 1] = Math.min(255, G * k); b[i + 2] = Math.min(255, B * k) }
      }
      p.putImageData(d, 0, 0); skins['guard-' + n] = texture(c)
    }
  }
  await Promise.all(['minexai', 'deepseek', 'vnoctiz', 'guard'].map(async (n) => { const i = new Image(); i.src = `/skin-${n}.png`; await i.decode(); skins[n] = texture(i); if (n === 'guard') plain = i }))
  outfits()
  // A sword of our own, 16 by 16, one pixel thick: every pixel has sides, as an item in the hand has.
  const ART = ['.............###', '............#ab#', '...........#abc#', '..........#abc#.', '.........#abc#..', '........#abc#...', '.......#abc#....', '..##..#abc#.....', '..#d##abc#......', '...#d#bc#.......', '...#dd##........', '....#dd##.......', '..#h#.#dd#......', '.#h#...###......', '#eh#............', '###.............']
  const INK = { '#': [38, 40, 48], a: [250, 252, 255], b: [206, 212, 222], c: [150, 158, 172], d: [96, 100, 112], h: [112, 78, 44], e: [150, 108, 62] }, art = new Uint8Array(1024), sword = [], ink = (x, y) => (ART[y]?.[x] || '.') !== '.'
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (ink(x, y)) {
    art.set([...INK[ART[y][x]], 255], (y * 16 + x) * 4)
    const a = x / 16, b = (x + 1) / 16, c = 1 - (y + 1) / 16, d = 1 - y / 16, z = 7.5 / 16, Z = 8.5 / 16, uv = [(x + 0.5) / 16, (y + 0.5) / 16]
    const q = (n, ...p) => { for (const i of [0, 1, 2, 0, 2, 3]) sword.push(...p[i], ...uv, ...n) }
    q([0, 0, 1], [a, c, Z], [b, c, Z], [b, d, Z], [a, d, Z]); q([0, 0, -1], [a, c, z], [b, c, z], [b, d, z], [a, d, z])
    if (!ink(x - 1, y)) q([-1, 0, 0], [a, c, z], [a, c, Z], [a, d, Z], [a, d, z]); if (!ink(x + 1, y)) q([1, 0, 0], [b, c, z], [b, c, Z], [b, d, Z], [b, d, z])
    if (!ink(x, y - 1)) q([0, 1, 0], [a, d, z], [b, d, z], [b, d, Z], [a, d, Z]); if (!ink(x, y + 1)) q([0, -1, 0], [a, c, z], [b, c, z], [b, c, Z], [a, c, Z])
  }
  const blade = mesh(sword, [3, 2, 3]), steel = texture(art, 16, 16)
  const HOLD = chain(RX(-PI / 2), RY(PI), T(1 / 16, 0.125, -0.625), T(0, 4 / 16, 0.5 / 16), RY(-PI / 2), RZ(55 * PI / 180), K(0.85, 0.85, 0.85), T(-0.5, -0.5, -0.5))

  // ---- one fighter. step() is one game tick, pose() is what is drawn between two ticks.
  const wrap = (a) => ((a % 360) + 540) % 360 - 180
  class Fighter {
    constructor(skin, x, tag) { Object.assign(this, { skin, tag, x, y: 80, z: 0.5, vx: 0, vy: 0, vz: 0, yaw: x < 0 ? -90 : 90, body: x < 0 ? -90 : 90, pitch: 0, walk: 0, speed: 0, swing: 0, hurt: 0, dead: 0, age: Math.random() * 100, to: null, foe: null, shown: true, name: '', hp: 20 }); this.keep() }
    keep() { this.o = { x: this.x, y: this.y, z: this.z, yaw: this.yaw, body: this.body, pitch: this.pitch, walk: this.walk, speed: this.speed, swing: this.swing } }
    place(x, z) { this.x = x; this.z = z; this.y = floor(x, z) ?? 80; this.vx = this.vy = this.vz = 0; this.dead = 0; this.keep() }
    hit() { if (!this.swing || this.swing > 3) this.swing = 1 }
    /** A place that the arena sent. The drawing runs a moment behind, so there is always a next place to walk to. */
    hear(t, x, y, z, yaw, pitch, hp, hits) {
      const l = this.heard?.at(-1)
      if (l && Math.hypot(x - l[1], y - l[2], z - l[3]) > 5) this.heard.length = 0, this.jumped = true
      ;(this.heard ??= []).push([t, x, y, z, yaw, pitch]); if (this.heard.length > 30) this.heard.shift()
      if (this.hits !== undefined && hits > this.hits) this.hit()
      this.hits = hits
      if (hp !== null) { if (hp < this.hp - 0.5) this.hurt = 10, puff(this, [0.55, 0.05, 0.08], 6, 1.4); this.hp = hp }
    }
    follow(now) {
      const h = this.heard, t = now - 170
      this.keep(); this.age++
      if (this.jumped) { if (this.at) puff(this, [0.95, 0.96, 1]); this.jumped = false; [, this.x, this.y, this.z] = h.at(-1); this.yaw = this.body = h.at(-1)[4] ?? this.yaw; this.speed = 0; this.keep(); puff(this, [0.95, 0.96, 1]); return }
      let i = h.length - 1; while (i > 0 && h[i][0] > t) i--
      const a = h[i], b = h[i + 1] || a, k = b === a ? 0 : clamp((t - a[0]) / (b[0] - a[0]), 0, 1)
      this.x = mix(a[1], b[1], k); this.y = mix(a[2], b[2], k); this.z = mix(a[3], b[3], k)
      const mx = this.x - this.o.x, mz = this.z - this.o.z, moved = Math.hypot(mx, mz), want = b[4] ?? (moved > 0.02 ? Math.atan2(-mx, mz) * 180 / PI : this.yaw)
      this.yaw += clamp(wrap(want - this.yaw) * 0.5, -40, 40); this.pitch = mix(this.pitch, b[5] || 0, 0.4)
      this.limbs(moved, mx, mz)
    }
    step() {
      this.keep(); this.age++
      if (this.dead) { this.dead++; return }
      const land = floor(this.x, this.z, Math.floor(this.y + 0.6)) ?? 60, ground = this.y <= land + 0.001 && this.vy <= 0
      let look = this.foe, fx = 0, fz = 0, sprint = false
      if (this.to) {
        const dx = this.to.x - this.x, dz = this.to.z - this.z, d = Math.hypot(dx, dz)
        if (d > 0.12) { const k = Math.min(1, d / 0.7); fx = dx / d * k; fz = dz / d * k; sprint = d > 3; if (d > 2.2 || !look) look = { x: this.x + dx, y: this.y, z: this.z + dz } }
        if (sprint && ground && d > 9 && this.age % 26 < 1) { this.vy = 0.42; this.vx += fx * 0.2; this.vz += fz * 0.2 }
        const ahead = floor(this.x + fx * 0.6, this.z + fz * 0.6, 82) ?? 0
        if (ground && d > 0.3 && ahead > this.y + 0.6 && ahead < this.y + 1.3) this.vy = 0.42
      }
      const push = 0.98 * (ground ? (sprint ? 0.13 : 0.1) : sprint ? 0.026 : 0.02), grip = ground ? 0.546 : 0.91
      this.vx += fx * push; this.vz += fz * push
      this.x += this.vx; this.z += this.vz
      const now = floor(this.x, this.z, Math.floor(this.y + 0.6)) ?? 60
      this.y += this.vy
      if (this.y <= now) { this.y = now; this.vy = 0 } else this.vy = (this.vy - 0.08) * 0.98
      this.vx *= grip; this.vz *= grip
      const mx = this.x - this.o.x, mz = this.z - this.o.z, moved = Math.hypot(mx, mz)
      if (look) { const want = Math.atan2(-(look.x - this.x), look.z - this.z) * 180 / PI, flatly = Math.max(0.5, Math.hypot(look.x - this.x, look.z - this.z)); this.yaw += clamp(wrap(want - this.yaw) * 0.5, -40, 40); this.pitch = mix(this.pitch, clamp(-Math.atan2((look.y || 80) - this.y - 0.25, flatly) * 180 / PI, -50, 50), 0.4) }
      this.limbs(moved, mx, mz)
    }
    limbs(moved, mx, mz) {
      // The body follows the legs and the swing, and never lags the head by more than 50 degrees.
      let turn = this.body
      if (moved > 0.05) { turn = Math.atan2(-mx, mz) * 180 / PI; const off = Math.abs(wrap(this.yaw - turn)); if (off > 95 && off < 265) turn -= 180 }
      if (this.swing) turn = this.yaw
      this.body += wrap(turn - this.body) * 0.3
      const lag = wrap(this.yaw - this.body); if (Math.abs(lag) > 50) this.body += lag - Math.sign(lag) * 50
      this.speed += (Math.min(1, moved * 4) - this.speed) * 0.4; this.walk += this.speed
      if (this.swing && ++this.swing > 6) this.swing = 0
      if (this.hurt) this.hurt--
    }
    draw(vp, k, faint) {
      const o = this.o, a = (n) => mix(o[n], this[n], k), turn = o.body + wrap(this.body - o.body) * k, head = (o.yaw + wrap(this.yaw - o.yaw) * k - turn) * PI / 180, look = a('pitch') * PI / 180, age = this.age + k
      const pos = this.walk - this.speed * (1 - k), sp = Math.min(1, a('speed')), sw = this.swing ? clamp((this.swing - 1 + k) / 6, 0, 1) : 0
      this.at = [a('x'), a('y'), a('z')]
      const fall = this.dead ? Math.min(1, Math.sqrt(Math.max(0, (this.dead + k - 1) / 20 * 1.6))) * PI / 2 : 0
      const root = chain(T(...this.at), RY(PI - turn * PI / 180), RZ(fall), K(-0.9375, -0.9375, 0.9375), T(0, -1.501, 0))
      const p = { head: [0, 0, 0, look, head, 0], body: [0, 0, 0, 0, 0, 0], ra: [-5, 2, 0, Math.cos(pos * 0.6662 + PI) * sp, 0, 0], la: [5, 2, 0, Math.cos(pos * 0.6662) * sp, 0, 0], rl: [-1.9, 12, 0, Math.cos(pos * 0.6662) * 1.4 * sp, 0.005, 0.005], ll: [1.9, 12, 0, Math.cos(pos * 0.6662 + PI) * 1.4 * sp, -0.005, -0.005] }
      p.ra[3] = p.ra[3] * 0.5 - PI / 10
      if (sw) {
        const by = Math.sin(Math.sqrt(sw) * PI * 2) * 0.2, ease = 1 - (1 - sw) ** 4
        p.body[4] = by; p.ra[2] = Math.sin(by) * 5; p.ra[0] = -Math.cos(by) * 5; p.la[2] = -Math.sin(by) * 5; p.la[0] = Math.cos(by) * 5
        p.ra[4] += by; p.la[4] += by; p.la[3] += by
        p.ra[3] -= Math.sin(ease * PI) * 1.2 + Math.sin(sw * PI) * -(look - 0.7) * 0.75; p.ra[4] += by * 2; p.ra[5] += Math.sin(sw * PI) * -0.4
      }
      p.ra[5] += Math.cos(age * 0.09) * 0.05 + 0.05; p.la[5] -= Math.cos(age * 0.09) * 0.05 + 0.05; p.ra[3] += Math.sin(age * 0.067) * 0.05; p.la[3] -= Math.sin(age * 0.067) * 0.05
      gl.uniform1f(body.u.hurt, this.hurt || this.dead ? 1 : 0); gl.uniform1f(body.u.fade, faint ? 0.55 : 1)
      gl.bindTexture(gl.TEXTURE_2D, skins[this.skin])
      let arm
      for (const n in p) { const [x, y, z, rx, ry, rz] = p[n], m = chain(root, T(x / 16, y / 16, z / 16), RZ(rz), RY(ry), RX(rx)); if (n === 'ra') arm = m; gl.uniformMatrix4fv(body.u.m, false, m); draw(PARTS[n]) }
      if (!this.bare) gl.bindTexture(gl.TEXTURE_2D, steel), gl.uniformMatrix4fv(body.u.m, false, mul(arm, HOLD)), draw(blade)
    }
  }
  const me = new Fighter('deepseek', -33.5, tags[0]), foe = new Fighter('minexai', 34.5, tags[1])
  me.foe = foe; foe.foe = me
  let bits = []
  const puff = (f, colour, n = 14, y = 0.9) => { for (let i = 0; i < n; i++) bits.push({ x: f.x + (Math.random() - 0.5) * 0.7, y: f.y + y + (Math.random() - 0.5), z: f.z + (Math.random() - 0.5) * 0.7, vx: (Math.random() - 0.5) * 0.14, vy: Math.random() * 0.14, vz: (Math.random() - 0.5) * 0.14, t: 12 + Math.random() * 10, c: colour, s: 0.05 + Math.random() * 0.05 }) }
  function wound(a, b, before, after) {
    if (after < before - 0.5) { a.hurt = 10; b.hit(); const d = Math.hypot(a.x - b.x, a.z - b.z) || 1; if (d < 5) { a.vx += (a.x - b.x) / d * 0.35; a.vz += (a.z - b.z) / d * 0.15; a.vy = 0.36 } puff(a, [0.55, 0.05, 0.08], 6, 1.4) }
  }
  function go(f, x, z) {
    if (Math.hypot(x - f.x, z - f.z) > 24) { puff(f, [0.95, 0.96, 1]); f.place(x, z); puff(f, [0.95, 0.96, 1]) }
    f.to = { x, z }
  }
  /** What the match says now. p and s are blocks ahead and to the right of the visitor's start. */
  function show(m, names) {
    if (me.name && me.id !== m.n) me.place(m.p - 33.5, 0.5 + (m.s || 0)), foe.place((m.r ?? 68) - 33.5, 0.5)
    me.id = m.n; me.name = names[0]; foe.name = names[1]; foe.skin = names[2] || 'minexai'
    wound(me, foe, me.hp, m.hp); wound(foe, me, foe.hp, m.rhp ?? foe.hp)
    me.hp = m.hp; foe.hp = m.rhp ?? foe.hp; foe.shown = m.r !== null
    go(me, m.p - 33.5, 0.5 + (m.s || 0)); if (m.r !== null) go(foe, m.r - 33.5, 0.5 + (m.rs ?? m.s ?? 0))
  }

  // ---- everybody, as the arena sends them: [seat, kind, name, x, y, z, yaw, pitch, health, strikes]
  const crowd = new Map(), SKIN = { attacker: 'deepseek', house: 'minexai', person: 'vnoctiz', guard: 'guard' }
  let live = null, seenFx = 0, sticks = []
  const NOTES = [[1, 0.35, 0.35], [0.35, 0.75, 1], [0.4, 1, 0.5], [1, 0.8, 0.25], [1, 0.5, 0.85]], any = (a) => a[Math.floor(Math.random() * a.length)]
  const spark = (x, y, z, v, c, t, s = 0.07, g = 0.012) => bits.push({ x, y, z, vx: v[0], vy: v[1], vz: v[2], t, c, s, g })
  /** Something that a guard did in the garden. */
  function happen(kind, [x, y, z, a, b, c]) {
    const R = () => Math.random() - 0.5
    if (kind === 'break') for (let i = 0; i < 40; i++) spark(x + R(), y + R() * 2, z + R(), [R() * 0.2, Math.random() * 0.2, R() * 0.2], COLOURS[a].map((v) => v / 255 * (0.7 + Math.random() * 0.4)), 18 + Math.random() * 14, 0.09)
    if (kind === 'splash') for (let i = 0; i < 26; i++) spark(x + R() * 0.6, y, z + R() * 0.6, [R() * 0.12, 0.1 + Math.random() * 0.14, R() * 0.12], [0.6, 0.82, 1], 16 + Math.random() * 8, 0.05)
    if (kind === 'plant') for (let i = 0; i < 14; i++) spark(x + R() * 0.8, y + Math.random() * 0.6, z + R() * 0.8, [0, 0.02, 0], [0.4, 0.95, 0.4], 22, 0.04, 0)
    if (kind === 'notes') for (let i = 0; i < 12; i++) spark(x + R() * 2.4, y + 1.6 + Math.random(), z + R() * 2.4, [0, 0.05, 0], any(NOTES), 26 + Math.random() * 16, 0.09, 0)
    if (kind === 'bell') for (let i = 0; i < 60; i++) { const w = i / 60 * 2 * PI; spark(x, y, z, [Math.cos(w) * 0.32, 0, Math.sin(w) * 0.32], [1, 0.84, 0.3], 26, 0.08, 0) }
    if (kind === 'arrow') sticks.push({ from: [x, y, z], to: [a, b, c], t: 0 }), sticks.length > 12 && sticks.shift()
    if (kind === 'firework') {
      const colour = [a >> 16 & 255, a >> 8 & 255, a & 255].map((v) => v / 255), up = y + 15
      for (let i = 0; i < 22; i++) setTimeout(() => spark(x, y + 1.5 + i * 0.62, z, [R() * 0.03, -0.02, R() * 0.03], [1, 0.9, 0.6], 12, 0.08, 0), i * 45)
      setTimeout(() => { for (let i = 0; i < 170; i++) { const u = R() * 2, w = Math.random() * 2 * PI, q = Math.sqrt(1 - u * u), v = 0.36 + Math.random() * 0.1; spark(x, up, z, [q * Math.cos(w) * v, u * v, q * Math.sin(w) * v], Math.random() < 0.2 ? [1, 1, 1] : colour, 26 + Math.random() * 18, 0.13, 0.006) } }, 1050)
    }
  }
  function feed(d) {
    const now = performance.now(), here = new Set()
    if (live && live.a !== d.a) { for (const f of crowd.values()) f.tag.remove(); crowd.clear() }
    for (const [id, kind, label, ...place] of d.who) {
      const name = label === 'unknown' ? 'AI' : label
      let f = crowd.get(id)
      if (!f || f.kind !== kind) { f?.tag.remove(); const tag = document.createElement('div'); tag.className = 'tag ' + kind; tag.hidden = true; canvas.after(tag); crowd.set(id, f = new Fighter(SKIN[kind], 0, tag)); f.kind = kind; f.jumped = true }
      const words = { attacker: 'ATTACKER', house: 'PROTECT AI', person: 'PLAYER', guard: id === d.you ? 'YOUR AI' : 'GUARD' }[kind]
      if (f.words !== words + name) { const i = document.createElement('i'); i.textContent = words; f.tag.replaceChildren(...(f.bubble ? [f.bubble] : []), i, name); f.words = words + name; f.title = words; f.tag.classList.toggle('you', id === d.you) }
      f.name = name; f.id = id; f.bare = place[2] > 40; f.hear(now, ...place); here.add(id)
    }
    for (const [id, f] of crowd) if (!here.has(id)) f.tag.remove(), crowd.delete(id)
    live = d
    for (const [id, look] of Object.entries(d.looks || {})) { const f = crowd.get(id); if (f) f.skin = skins['guard-' + look] ? 'guard-' + look : 'guard' }
    for (const e of d.fx || []) if (e[0] > seenFx || e[0] < seenFx - 50) seenFx = e[0], happen(e[1], e.slice(2))
  }
  /** Who the camera looks at, and from how far. */
  function shot() {
    if (!live) { const gap = Math.hypot(me.x - foe.x, me.z - foe.z), both = foe.shown && gap < 15; return { a: me, b: both ? foe : null, gap, R: both ? 4.6 + gap * 0.45 : 6, lift: Math.abs(both ? (me.x + foe.x) / 2 : me.x) > 19 ? 3.4 : 2.1 } }
    const all = [...crowd.values()], yours = crowd.get(live.you), bad = all.find((f) => f.kind === 'attacker' && !f.bare), a = yours && !yours.bare && bad ? yours : bad || yours
    if (!a || (a.bare && (eye.mode === 'above' || a.kind === 'house'))) return { a: null, c: [0, 79, 66], R: 25, lift: 23, high: true, garden: true }
    if (a.bare) return { a, R: 7.5, lift: 3.6, high: true, garden: true }
    const b = all.filter((f) => f !== a && !f.bare && (f.kind === 'attacker') !== (a.kind === 'attacker')).sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0], gap = b ? Math.hypot(a.x - b.x, a.z - b.z) : 99, both = gap < 15
    return { a, b: both ? b : null, gap, R: both ? 5 + gap * 0.45 : 6.5, lift: Math.abs(a.x) > 19 ? 3.4 : 2.3 }
  }

  // The person can turn, tilt and come closer, or look through the eyes of their own guard.
  const eye = { mode: 'follow', turn: 0, tilt: 0, near: 1, dx: 0, dy: 0 }
  if (panel) {
    canvas.style.touchAction = 'pan-y'
    let held = null
    canvas.addEventListener('pointerdown', (e) => { held = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId) })
    canvas.addEventListener('pointermove', (e) => { if (!held) return; const dx = e.clientX - held[0], dy = e.clientY - held[1]; held = [e.clientX, e.clientY]; if (eye.mode === 'first') eye.dx = clamp(eye.dx + dx * 0.3, -170, 170), eye.dy = clamp(eye.dy + dy * 0.25, -60, 60), eye.rest = 0; else eye.turn -= dx * 0.008, eye.tilt = clamp(eye.tilt + dy * 0.03, -3, 12) })
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => (held = null))
    if (panel === 'full') canvas.addEventListener('wheel', (e) => { eye.near = clamp(eye.near * (1 + Math.sign(e.deltaY) * 0.1), 0.45, 1.6); e.preventDefault() }, { passive: false })
  }
  const cam = { x: -28, y: 84, z: 9, lx: -33, ly: 81, lz: 0.5 }
  const sees = (a, b, strict) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 5); for (let i = 0; i < n; i++) { const t = at(...a.map((v, j) => Math.floor(v + (b[j] - v) * i / n))); if (t >= 0 && !PLANTS.has(t) && t !== WATER && (strict || !SMALL.has(t))) return false }; return true }
  let side = 0, hidden = 0, last = 0, left = 0, running = false, raf = 0, clock = 0, labels = [], was = false, look = null, posing = false
  function frame(t) {
    raf = requestAnimationFrame(frame)
    paint(t)
  }
  function paint(t) {
    const dt = Math.min(0.1, (t - last) / 1000 || 0); last = t; clock += dt
    left += dt * 20
    while (left >= 1) { left--; for (const s of sticks) s.t++; live ? crowd.forEach((f) => f.follow(t)) : (me.step(), foe.step()); bits = bits.filter((b) => (b.x += b.vx, b.y += b.vy, b.z += b.vz, b.vy -= b.g ?? 0.012, --b.t > 0)) }
    const dpr = Math.min(2, devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight
    if (!W || !H) return
    const w = Math.round(W * dpr), h = Math.round(H * dpr); if (canvas.width !== w || canvas.height !== h) canvas.width = w, canvas.height = h
    // The camera walks along the south side, wide when they are apart and close when they fight.
    const { a: A, b: B, c = B ? [(A.x + B.x) / 2, A.y, (A.z + B.z) / 2] : [A.x + (live ? 0 : 1.5), A.y, A.z], R, lift, high, garden: inGarden } = shot(), own = live && crowd.get(live.you), first_ = !posing && eye.mode === 'first' && own?.o && !own.jumped ? own : null, sway = inGarden ? eye.turn + Math.sin(clock * 0.09) * (A ? 0.12 : 0.3) : A && !high ? eye.turn + Math.sin(clock * 0.11) * 0.5 : clock * 0.05, up = c[1] + lift, cast = live ? [...crowd.values()] : panel ? [] : [me, foe]
    // It stands where no block hides a fighter, and keeps that place while it can. A blocked view cuts to the new place.
    const spot = (turn) => [c[0] + Math.sin(sway + turn) * R, up, c[2] + Math.cos(sway + turn) * R]
    const clear = (p) => !A || high || [A, ...(B ? [B] : [])].every((o) => [0.4, 1.7].every((y) => sees(p, [o.x, o.y + y, o.z])))
    if (inGarden) side = 0
    if (!clear(spot(side))) side = [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.6, -2.6, PI].find((v) => clear(spot(v))) ?? side
    let to = spot(side)
    // In the garden it comes closer until nothing is in between, as the game does.
    if (inGarden) { const head = [c[0], c[1] + 1.5, c[2]], dir = [Math.sin(sway) * R, lift + eye.tilt - 1.5, Math.cos(sway) * R]; let far = eye.near; if (A) while (far > 0.3 && !sees(head, head.map((v, i) => v + dir[i] * far))) far -= 0.06; to = head.map((v, i) => v + dir[i] * far) }
    const e = { x: to[0], y: to[1], z: to[2], lx: c[0], ly: c[1] + 1.35, lz: c[2] }
    hidden = clear([cam.x, cam.y, cam.z]) ? 0 : hidden + dt
    const far = Math.hypot(e.x - cam.x, e.z - cam.z) > 40 || hidden > 0.35 || was !== Boolean(first_); if (far) hidden = 0
    was = Boolean(first_)
    for (const k in e) cam[k] = far ? e[k] : mix(cam[k], e[k], 1 - Math.exp(-dt * 3.2))
    if (posing && own?.o) { // a portrait: from the front, a little from below the hat, where nothing is in between
      const p = [own.x, own.y + 1.5, own.z], a = own.body * PI / 180, at_ = (w, d) => [p[0] - Math.sin(a + w) * d, p[1] + 0.35, p[2] + Math.cos(a + w) * d]
      const best = [3.4, 2.6, 1.9].flatMap((d) => [0.35, -0.35, 0.8, -0.8, 1.4, -1.4, 2.2, -2.2, PI].map((w) => at_(w, d))).find((q) => sees(p, q, true) && sees([p[0], own.y + 0.8, p[2]], q, true)) || at_(0.35, 1.9)
      Object.assign(cam, { x: best[0], y: best[1], z: best[2], lx: p[0], ly: p[1] - 0.2, lz: p[2] })
    } else if (first_) {
      const g = first_, m = (n) => mix(g.o[n], g[n], left), yaw = g.o.yaw + wrap(g.yaw - g.o.yaw) * left, pitch = m('pitch')
      eye.rest = (eye.rest || 0) + dt; if (eye.rest > 2.5) eye.dx *= 1 - Math.min(1, dt * 2), eye.dy *= 1 - Math.min(1, dt * 2)
      look ??= { yaw, pitch }; look.yaw += wrap(yaw - look.yaw) * (1 - Math.exp(-dt * 7)); look.pitch += (pitch - look.pitch) * (1 - Math.exp(-dt * 7))
      const a = (look.yaw + eye.dx) * PI / 180, b = clamp(look.pitch + eye.dy, -80, 80) * PI / 180, bob = Math.abs(Math.sin(g.walk * 0.333)) * 0.07 * Math.min(1, g.speed)
      Object.assign(cam, { x: m('x'), y: m('y') + 1.62 + bob, z: m('z') }); Object.assign(cam, { lx: cam.x - Math.sin(a) * Math.cos(b), ly: cam.y - Math.sin(b), lz: cam.z + Math.cos(a) * Math.cos(b) })
    } else look = null
    const f = [cam.lx - cam.x, cam.ly - cam.y, cam.lz - cam.z], n = Math.hypot(...f); f.forEach((v, i) => (f[i] = v / n))
    const q = Math.hypot(f[0], f[2]), r = [-f[2] / q, 0, f[0] / q], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
    // The fight sits a little below the middle, clear of the words above it.
    const tall = Math.tan((first_ ? 72 : W < H ? 78 : 62) * PI / 360), ratio = W / H, near = 0.05, end = 1200, low = first_ ? 0 : panel || W < H ? -0.02 : 0.22
    const proj = [1 / (tall * ratio), 0, 0, 0, 0, 1 / tall, 0, 0, 0, low, -(end + near) / (end - near), -1, 0, 0, -2 * end * near / (end - near), 0]
    const view = mul([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, 0, 0, 0, 1], T(-cam.x, -cam.y, -cam.z)), vp = mul(proj, view)
    gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.depthMask(false); gl.disable(gl.DEPTH_TEST)
    gl.useProgram(sky.p); gl.uniform3fv(sky.u.f, f.map((v, i) => v + u[i] * low * tall)); gl.uniform3fv(sky.u.r, r.map((v) => v * tall * ratio)); gl.uniform3fv(sky.u.u, u.map((v) => v * tall)); gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true)
    gl.useProgram(world.p); gl.uniformMatrix4fv(world.u.vp, false, vp); gl.bindTexture(gl.TEXTURE_2D_ARRAY, blocks); draw(field[0]); draw(garden[0])
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    const loose = []
    for (const b of cast) if (b.name) { // the round shadow under the feet
      const x = mix(b.o.x, b.x, left), z = mix(b.o.z, b.z, left), y = (floor(x, z) ?? -99) + 0.012, high = Math.max(0, mix(b.o.y, b.y, left) - y); if (high > 3) continue
      for (let i = 0; i < 16; i++) { const a = i / 16 * 2 * PI, d = (i + 1) / 16 * 2 * PI, s = 0.5; loose.push(x, y, z, 0, 0, 0, 0.42 * (1 - high / 3), x + Math.cos(a) * s, y, z + Math.sin(a) * s, 0, 0, 0, 0, x + Math.cos(d) * s, y, z + Math.sin(d) * s, 0, 0, 0, 0) }
    }
    for (const s of sticks) { // arrows, on their way and in the target
      const k = Math.min(1, (s.t + left) / 9), p = s.from.map((v, i) => mix(v, s.to[i], k) + (i === 1 ? Math.sin(k * PI) * 0.35 : 0)), l = 0.7
      if (s.t < 600) for (const [y, z] of [[0.03, 0], [0, 0.03]]) for (const [a, b, d] of [[-l, -1, 1], [0, -1, 1], [0, 1, 1], [-l, -1, 1], [0, 1, 1], [-l, 1, 1]]) loose.push(p[0] + a, p[1] + b * y, p[2] + b * z, ...(a ? [0.95, 0.95, 0.95] : [0.45, 0.32, 0.2]), d)
    }
    for (const b of bits) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) loose.push(b.x + (r[0] * i + u[0] * j) * b.s, b.y + (r[1] * i + u[1] * j) * b.s, b.z + (r[2] * i + u[2] * j) * b.s, ...b.c, 1)
    gl.useProgram(flat.p); gl.uniformMatrix4fv(flat.u.vp, false, vp); gl.uniform3f(flat.u.eye, cam.x, cam.y, cam.z)
    gl.uniform1f(flat.u.far, 500); gl.depthMask(false); draw(clouds); gl.uniform1f(flat.u.far, 0)
    if (loose.length) { gl.bindBuffer(gl.ARRAY_BUFFER, free.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(loose), gl.DYNAMIC_DRAW); free.n = loose.length / 7; draw(free) }
    gl.depthMask(true); gl.useProgram(body.p); gl.uniformMatrix4fv(body.u.vp, false, vp)
    for (const b of cast) if (b.name) b === first_ ? (b.at = [mix(b.o.x, b.x, left), mix(b.o.y, b.y, left), mix(b.o.z, b.z, left)]) : b.draw(vp, left, !b.shown)
    gl.useProgram(world.p); gl.depthMask(false); gl.bindTexture(gl.TEXTURE_2D_ARRAY, blocks); draw(field[1]); draw(garden[1]); gl.depthMask(true)
    if (first_) { // the own hand, as the game shows it
      const g = first_, s = g.swing ? clamp((g.swing - 1 + left) / 6, 0, 1) : 0, q = Math.sin(Math.sqrt(s) * PI), bob = Math.sin(g.walk * 0.333) * 0.03 * g.speed, small = Math.min(1, W / H / 1.5)
      const m = chain(T(0.74 * small - q * 0.4 + bob, -0.5 + q * 0.22 - Math.abs(bob), -0.62 - q * 0.1), RY(0.42 + q * 0.4), RX(-1.15 - Math.sin(s * PI) * 0.5), RZ(0.12), K(0.62, 0.62, 0.62), RX(PI), T(0, -0.35, 0))
      gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(body.p); gl.uniformMatrix4fv(body.u.vp, false, proj); gl.uniform1f(body.u.hurt, g.hurt ? 1 : 0); gl.uniform1f(body.u.fade, 1)
      gl.bindTexture(gl.TEXTURE_2D, skins[g.skin]); gl.uniformMatrix4fv(body.u.m, false, m); draw(PARTS.ra)
      if (!g.bare) gl.bindTexture(gl.TEXTURE_2D, steel), gl.uniformMatrix4fv(body.u.m, false, chain(T(0.62 * small - q * 0.4, -0.5 + q * 0.15, -0.98), RY(-1.3 - q * 0.6), RZ(0.5 + Math.sin(s * PI) * 0.7), K(0.62, 0.62, 0.62), T(-0.3, -0.25, -0.5))), draw(blade)
    }
    labels = []
    for (const b of cast) { // the names over their heads
      const p = b.at || [0, 0, 0], y = p[1] + 2.25, cw = vp[3] * p[0] + vp[7] * y + vp[11] * p[2] + vp[15], cx = (vp[0] * p[0] + vp[4] * y + vp[8] * p[2] + vp[12]) / cw, cy = (vp[1] * p[0] + vp[5] * y + vp[9] * p[2] + vp[13]) / cw, seen = b.name && b !== first_ && cw > 0.3 && Math.abs(cx) < 1.1
      if (seen) labels.push([(cx + 1) / 2, (1 - cy) / 2, b.title || '', b.name, b.kind, b.id === live?.you])
      b.tag.hidden = !seen; if (seen) b.tag.style.transform = `translate(${(cx + 1) / 2 * W}px,${(1 - cy) / 2 * H}px) translate(-50%,-100%) scale(${clamp(9 / cw, 0.62, 1.25)})`
    }
  }
  const free = mesh([0, 0, 0, 0, 0, 0, 0], [3, 4], gl.DYNAMIC_DRAW)
  return {
    show, feed, edit,
    camera: (mode) => { if (mode) Object.assign(eye, { mode, turn: 0, tilt: 0, near: 1, dx: 0, dy: 0 }); return eye.mode },
    /** Words over the head of the own guard. */
    say(text) {
      const f = live && crowd.get(live.you)
      if (!f) return
      f.bubble?.remove(); clearTimeout(f.hush)
      f.bubble = document.createElement('p'); f.bubble.textContent = text; f.tag.prepend(f.bubble)
      f.hush = setTimeout(() => { f.bubble?.remove(); f.bubble = null }, 4000 + Math.min(6000, text.length * 60))
    },
    /** The garden from above, one pixel a block, for the small map. */
    plan(x0, z0, w, d) {
      const p = new Uint8ClampedArray(w * d * 4), tall = (x, z) => { for (let y = 90; y > 74; y--) if (at(x, y, z) >= 0) return y; return 0 }
      for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { const y = tall(x0 + i, z0 + j), t = y ? at(x0 + i, y, z0 + j) : -1, k = t < 0 ? 0 : 1 + clamp((tall(x0 + i, z0 + j - 1) - y) * -0.09, -0.2, 0.16) + ((i + j) % 2) * 0.03; p.set(t < 0 ? [0, 0, 0, 0] : [...COLOURS[t].map((v) => v * k), 255], (j * w + i) * 4) }
      return p
    },
    /** The picture of this moment, with the names over the heads. */
    photo(c) { const old = { ...cam }; posing = true; paint(performance.now()); const p = c.getContext('2d'), k = Math.max(c.width / canvas.width, c.height / canvas.height), w = canvas.width * k, h = canvas.height * k; p.drawImage(canvas, (c.width - w) / 2, (c.height - h) / 2, w, h); posing = false; Object.assign(cam, old); return labels.map(([x, y, ...l]) => [(c.width - w) / 2 + x * w, (c.height - h) / 2 + y * h, ...l]) },
    where: () => [...crowd.values()].map((f) => ({ id: f.id, kind: f.kind, name: f.name, x: f.x, z: f.z, yaw: f.yaw, you: f.id === live?.you, bare: f.bare, hp: f.hp })),
    get running() { return running },
    run(on) { if (on === running) return; running = on; cancelAnimationFrame(raf); if (on) last = performance.now(), raf = requestAnimationFrame(frame); else for (const b of live ? crowd.values() : panel ? [] : [me, foe]) b.tag.hidden = true },
    peek: () => ({ crowd: [...crowd.values()].map((f) => [f.id, f.kind, f.name, f.at]), cam: [cam.x, cam.y, cam.z], me: me.at, foe: foe.at, error: gl.getError(), blocks: (field[0].n + garden[0].n) / 6, seen: hidden === 0 })
  }
}
