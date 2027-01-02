(async function () {
  var fail = function (m) { var e = document.getElementById('err'); e.style.display = 'flex'; e.textContent = m }
  var cv = document.getElementById('c'), gl = cv.getContext('webgl2', { antialias: true })
  if (!gl) return fail('This browser cannot show 3D (WebGL2 is off or unsupported). Try a current Chrome, Edge, Firefox or Safari.')
  var raw = Uint8Array.from(atob(document.getElementById('model').textContent.trim()), function (c) { return c.charCodeAt(0) })
  var buf = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  var dv = new DataView(buf.buffer), jl = dv.getUint32(0, true)
  var M = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + jl)))
  var off = 4 + jl; off += (4 - off % 4) % 4
  var P = new Float32Array(buf.buffer, off, M.vCount), I = new Uint32Array(buf.buffer, off + M.vCount * 4, M.iCount)
  document.getElementById('facts').textContent = M.facts.join(', ')
  var rows = M.bom.map(function (l) { var tr = document.createElement('tr'); [String(l.qty), l.name, l.sku].forEach(function (t, k) { var td = document.createElement('td'); td.textContent = t; td.className = ['q', '', 's'][k]; tr.appendChild(td) }); return tr })
  var tbl = document.createElement('table'); rows.forEach(function (r) { tbl.appendChild(r) }); document.getElementById('bom').appendChild(tbl)
  document.getElementById('tb').onclick = function () { var b = document.getElementById('bom'); b.style.display = b.style.display === 'block' ? 'none' : 'block' }

  var sh = function (t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o }
  var pr = gl.createProgram()
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec3 p;uniform mat4 mv,pj;out vec3 v;void main(){vec4 q=mv*vec4(p,1.);v=q.xyz;gl_Position=pj*q;}'))
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;in vec3 v;uniform vec3 col;uniform vec3 up;out vec4 o;void main(){vec3 n=normalize(cross(dFdx(v),dFdy(v)));vec3 l=normalize(vec3(.35,.55,1.));float d=max(dot(n,l),0.);float h=.5+.5*dot(n,up);vec3 c=col*(.28+.22*h+.62*d)+vec3(.12)*pow(max(dot(reflect(-l,n),vec3(0,0,1)),0.),24.);o=vec4(pow(c,vec3(1./2.2)),1.);}'))
  gl.linkProgram(pr); gl.useProgram(pr)
  var U = {}; ['mv', 'pj', 'col', 'up'].forEach(function (k) { U[k] = gl.getUniformLocation(pr, k) })
  var vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, P, gl.STATIC_DRAW)
  var ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib)
  // indices are per geometry (0-based); rebase them onto the shared vertex buffer
  var J = new Uint32Array(I.length); M.geoms.forEach(function (g) { for (var k = 0; k < g.in; k++) J[g.i + k] = I[g.i + k] + g.v })
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, J, gl.STATIC_DRAW)
  var vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib)
  var loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0)
  gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0)

  // bounds of everything drawn, in world space
  var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
  M.inst.forEach(function (n) { var g = M.geoms[n.g], m = n.m; for (var k = g.v; k < g.v + g.vn; k += 7) { var x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2]; for (var a = 0; a < 3; a++) { var w = m[a] * x + m[4 + a] * y + m[8 + a] * z + m[12 + a]; if (w < lo[a]) lo[a] = w; if (w > hi[a]) hi[a] = w } } })
  var ctr = [0, 1, 2].map(function (a) { return (lo[a] + hi[a]) / 2 }), rad = Math.max(1, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2)
  var cols = M.inst.map(function (n) { return [((n.c >> 16) & 255) / 255, ((n.c >> 8) & 255) / 255, (n.c & 255) / 255].map(function (c) { return Math.pow(c, 2.2) }) })
  var fit = function () { var asp = Math.max(0.3, cv.clientWidth / Math.max(1, cv.clientHeight)); return rad / Math.sin(Math.min(Math.PI / 12, Math.atan(Math.tan(Math.PI / 12) * asp))) * 1.05 }
  var view = { az: -Math.PI / 4, el: Math.PI / 5, dist: fit(), t: ctr.slice() }, home = JSON.parse(JSON.stringify(view))

  var mul = function (a, b) { var o = new Float32Array(16); for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s } return o }
  var basis = function () { var ce = Math.cos(view.el), se = Math.sin(view.el), ca = Math.cos(view.az), sa = Math.sin(view.az); var f = [-ce * ca, -ce * sa, -se], r = [-sa, ca, 0], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]; return { f: f, r: r, u: u } }
  var draw = function () {
    var w = cv.clientWidth * devicePixelRatio | 0, h = cv.clientHeight * devicePixelRatio | 0
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h }
    gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    var b = basis(), e = [0, 1, 2].map(function (a) { return view.t[a] - b.f[a] * view.dist })
    var V = new Float32Array([b.r[0], b.u[0], -b.f[0], 0, b.r[1], b.u[1], -b.f[1], 0, b.r[2], b.u[2], -b.f[2], 0, 0, 0, 0, 1])
    V[12] = -(b.r[0] * e[0] + b.r[1] * e[1] + b.r[2] * e[2]); V[13] = -(b.u[0] * e[0] + b.u[1] * e[1] + b.u[2] * e[2]); V[14] = b.f[0] * e[0] + b.f[1] * e[1] + b.f[2] * e[2]
    var fy = 1 / Math.tan(Math.PI / 12), n = Math.max(view.dist * 0.02, view.dist - rad * 1.5), fz = view.dist + rad * 1.5
    gl.uniformMatrix4fv(U.pj, false, new Float32Array([fy * h / w, 0, 0, 0, 0, fy, 0, 0, 0, 0, (fz + n) / (n - fz), -1, 0, 0, 2 * fz * n / (n - fz), 0]))
    gl.uniform3fv(U.up, [V[8], V[9], V[10]]) // world Z in view space
    M.inst.forEach(function (n, k) { var g = M.geoms[n.g]; gl.uniformMatrix4fv(U.mv, false, mul(V, n.m)); gl.uniform3fv(U.col, cols[k]); gl.drawElements(gl.TRIANGLES, g.in, gl.UNSIGNED_INT, g.i * 4) })
  }
  var queued = false, redraw = function () { if (!queued) { queued = true; requestAnimationFrame(function () { queued = false; draw() }) } }
  addEventListener('resize', redraw)

  var pan = function (dx, dy) { var b = basis(), s = view.dist / cv.clientHeight * 2 * Math.tan(Math.PI / 12); for (var k = 0; k < 3; k++) view.t[k] += (-b.r[k] * dx + b.u[k] * dy) * s }
  var reset = function () { view = JSON.parse(JSON.stringify(home)); redraw() }
  // One finger turns the robot. Two pan and zoom at once, around the spot between them. Two quick taps reset the view.
  var pts = new Map(), tap = null, tapped = null
  cv.addEventListener('pointerdown', function (e) {
    cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY, e.button === 2 || e.shiftKey])
    tap = e.pointerType === 'touch' && pts.size === 1 ? [e.clientX, e.clientY, e.timeStamp] : null
    if (!tap) tapped = null
  })
  cv.addEventListener('pointerup', function (e) {
    pts.delete(e.pointerId)
    if (!tap || e.timeStamp - tap[2] > 300) { tap = tapped = null; return }
    if (tapped && tap[2] - tapped[2] < 350 && Math.hypot(tap[0] - tapped[0], tap[1] - tapped[1]) < 40) { tapped = null; reset() } else tapped = tap
    tap = null
  })
  cv.addEventListener('pointercancel', function (e) { pts.delete(e.pointerId); tap = tapped = null })
  cv.addEventListener('contextmenu', function (e) { e.preventDefault() })
  cv.addEventListener('pointermove', function (e) {
    var p = pts.get(e.pointerId); if (!p) return
    if (tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > 10) tap = tapped = null
    var two = pts.size > 1 && Array.from(pts.values()).slice(0, 2), apart = function () { return Math.max(20, Math.hypot(two[0][0] - two[1][0], two[0][1] - two[1][1])) }
    var was = two && apart(), dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY
    if (two) {
      if (two.indexOf(p) < 0) return
      pan(dx / 2, dy / 2)
      var box = cv.getBoundingClientRect(), x = (two[0][0] + two[1][0]) / 2 - box.left - box.width / 2, y = (two[0][1] + two[1][1]) / 2 - box.top - box.height / 2
      pan(-x, -y); view.dist = Math.min(rad * 20, Math.max(rad * 0.3, view.dist * was / apart())); pan(x, y)
    } else if (p[2]) pan(dx, dy)
    else { view.az -= dx * 0.008; view.el = Math.max(-1.5, Math.min(1.5, view.el + dy * 0.008)) }
    redraw()
  })
  cv.addEventListener('wheel', function (e) { e.preventDefault(); view.dist = Math.min(rad * 20, Math.max(rad * 0.3, view.dist * Math.exp(e.deltaY * 0.001))); redraw() }, { passive: false })
  cv.addEventListener('dblclick', reset)
  draw()
})().catch(function (e) { var el = document.getElementById('err'); el.style.display = 'flex'; el.textContent = 'Could not open the model: ' + e.message })