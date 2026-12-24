// 사람, 자동차, 가전 모델과 움직임
const skinMat = () => world.skin || (world.skin = new T.MeshStandardMaterial({ vertexColors: true, roughness: .72 }));
const carMat = () => world.car || (world.car = new T.MeshStandardMaterial({ vertexColors: true, roughness: .32, metalness: .12, envMap: world.env, envMapIntensity: .55 }));
const lightMat = () => world.lm || (world.lm = new T.MeshBasicMaterial({ vertexColors: true }));
const mesh = (b, m) => { const o = new T.Mesh(b.geo ? b.geo() : b, m); o.castShadow = true; return o; };
const cap = (b, r, l, x, y, z, c, sx = 1, sz = 1) => b.add(new T.CapsuleGeometry(r, l, 5, 12), mat4(x, y, z, 0, 0, 0, sx, 1, sz), c);

function makeHuman(o) {
  const g = new T.Group(), body = new Batch(), S = o.skin || '#e9b48f';
  cap(body, .19, .3, 0, 1.2, 0, o.top, 1.12, .8); cap(body, .16, .06, 0, .93, 0, o.bottom, 1.1, .92); body.cyl(.065, .14, 0, 1.49, 0, S);
  if (o.stripe) body.box(.44, .07, .33, 0, 1.2, 0, o.stripe);
  const y = 1.69; body.ball(.165, 0, y, 0, S, .92, 1.16, .98).ball(.12, 0, y - .1, .03, S, 1, .8, 1);
  for (const e of [-1, 1]) {
    body.ball(.035, e * .152, y - .01, 0, S, .6, 1.3, 1).ball(.026, e * .058, y + .02, .139, '#fff', 1.15, .8, .6).ball(.016, e * .058, y + .02, .153, '#241a18', 1, 1, .6);
    body.box(.062, .014, .02, e * .06, y + .062, .148, o.hair || '#3a2a24', 0, 0, e * -.12);
  }
  body.ball(.024, 0, y - .025, .162, S, .9, 1.2, 1).box(.07, .013, .015, 0, y - .092, .142, '#b0554a');
  if (o.hair && !o.bald) { body.ball(.178, 0, y + .045, -.03, o.hair, .98, 1.08, 1); if (o.long) cap(body, .11, .16, 0, y - .12, -.1, o.hair, 1.2, .6); if (o.bun) body.ball(.085, 0, y + .17, -.12, o.hair); }
  if (o.hat) { body.cyl(.18, .1, 0, y + .13, 0, o.hat).cyl(.27, .02, 0, y + .09, .03, o.hat); }
  if (o.apron) body.box(.3, .5, .02, 0, 1.08, .175, o.apron);
  g.add(mesh(body, skinMat()));
  if (o.tag) { const t = canvasTex(128, 48, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#d81f2a'; c.fillRect(0, 0, w, 7); c.fillStyle = '#222'; c.font = '34px "Black Han Sans",sans-serif'; c.textAlign = 'center'; c.fillText(o.tag, w / 2, 39); }); const m = new T.Mesh(new T.PlaneGeometry(.13, .05), new T.MeshBasicMaterial({ map: t })); m.position.set(.095, 1.34, .162); m.rotation.y = .25; g.add(m); }
  const limb = (r, l, c, x, y, extra, parent = g) => { const p = new T.Group(); p.position.set(x, y, 0); const b = new Batch(); cap(b, r, l, 0, -l / 2, 0, c); extra && extra(b); p.add(mesh(b, skinMat())); parent.add(p); return p; };
  const arm = e => { const p = limb(.062, .24, o.top, e * .245, 1.37); p.fore = limb(.053, .2, o.short ? S : o.top, 0, -.27, b => b.ball(.056, 0, -.27, .01, S, .8, 1.15, .9), p); p.rotation.z = e * .1; return p; };
  const leg = e => { const p = limb(.088, .32, o.bottom, e * .095, .9); p.shin = limb(.07, .32, o.bottom, 0, -.4, b => b.ball(.085, 0, -.44, .05, o.shoes || '#8d9298', .85, .62, 1.6).box(.105, .03, .22, 0, -.482, .05, '#d9d6d2'), p); return p; };
  g.parts = { al: arm(1), ar: arm(-1), ll: leg(1), lr: leg(-1) }; return g;
}
function poseHuman(g, ph, amp, carry) {
  const p = g.parts, s = Math.sin(ph), sw = s * amp;
  p.ll.rotation.x = -sw * .9; p.lr.rotation.x = sw * .9; p.ll.shin.rotation.x = Math.max(0, Math.cos(ph)) * -0 + Math.max(0, Math.sin(ph + 2.2)) * amp * 1.15; p.lr.shin.rotation.x = Math.max(0, Math.sin(ph + 2.2 + PI)) * amp * 1.15;
  if (carry) { p.al.rotation.x = p.ar.rotation.x = -1.05; p.al.fore.rotation.x = p.ar.fore.rotation.x = -.45; }
  else { p.al.rotation.x = sw * .8; p.ar.rotation.x = -sw * .8; p.al.fore.rotation.x = p.ar.fore.rotation.x = -.15 - amp * .7; }
  g.children[0].position.y = Math.abs(Math.cos(ph)) * amp * .04;
}

/* ---------- 자동차 ---------- */
const ext = (pts, w, bevel = .08) => { const s = new T.Shape(); pts.forEach(([a, b], i) => i ? s.lineTo(a, b) : s.moveTo(a, b)); const d = w - bevel * 2; return new T.ExtrudeGeometry(s, { depth: d, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 }).rotateY(-PI / 2).translate(d / 2, 0, 0); };
const CAR = {
  sedan: { L: 4.5, W: 1.9, max: 31, acc: 11, wb: 1.35, r: .34, name: '공유 세단' }, sport: { L: 4.4, W: 1.95, max: 41, acc: 17, wb: 1.4, r: .34, name: '스포츠카' },
  suv: { L: 4.7, W: 2, max: 29, acc: 11, wb: 1.45, r: .4, name: '공유 SUV' }, van: { L: 4.9, W: 2, max: 27, acc: 9, wb: 1.5, r: .36, name: '승합차' }, truck: { L: 6.4, W: 2.15, max: 27, acc: 10, wb: 2.05, r: .42, name: '배송 트럭' }, police: { L: 4.5, W: 1.9, max: 32, acc: 14, wb: 1.35, r: .34, name: '단속차' }
};
function makeCar(type, color, spin) {
  const C = CAR[type], b = new Batch(), l = new Batch(), g = new T.Group(), glass = '#1d3440', H = C.L / 2, W = C.W;
  if (type === 'truck') {
    b.box(1, .3, 6, 0, .62, -.1, '#3a3f46'); b.add(ext([[1.05, .5], [3.05, .5], [3.1, 1.25], [2.75, 2.15], [1.15, 2.25]], W), null, '#fff7f0'); b.add(ext([[2.5, 1.42], [3.16, 1.42], [2.93, 2.02], [2.4, 2.02]], W - .3, .02), null, glass);
    for (const e of [-1, 1]) { b.box(.05, .62, .85, e * W / 2, 1.72, 1.95, glass).box(.06, .36, 2, e * W / 2, 1.05, 2.05, color).box(.1, .3, .18, e * (W / 2 + .14), 1.7, 2.75, '#3a3f46').box(.07, .42, 3.9, e * (W / 2 - .02), 1.18, -1.1, color); l.box(.36, .2, .08, e * .72, .85, 3.17, '#fff3c4').box(.26, .2, .06, e * .85, .86, -3.12, '#ff3b30'); }
    b.box(W - .1, .14, 4, 0, .93, -1.1, '#b98a5c').box(W, .42, .08, 0, 1.18, -3.06, color).box(W, .75, .1, 0, 1.4, .92, '#d9d9dc').box(1.5, .22, .06, 0, .85, 3.19, '#3a3f46').box(W, .16, .2, 0, .55, 3.1, '#3a3f46');
  } else {
    const P = { sedan: [[[-2.2, .34], [2.2, .34], [2.18, .7], [1.0, .92], [-1.45, .95], [-2.15, .86]], [[-1.65, .92], [1.05, .9], [.3, 1.42], [-1.0, 1.44]]], sport: [[[-2.15, .28], [2.15, .26], [2.1, .52], [.9, .8], [-1.4, .88], [-2.15, .82]], [[-1.7, .85], [.85, .78], [.05, 1.18], [-.85, 1.2]]], suv: [[[-2.28, .42], [2.28, .42], [2.24, .95], [1.1, 1.1], [-2.2, 1.12]], [[-2.15, 1.08], [1.2, 1.06], [.55, 1.72], [-1.95, 1.74]]], van: [[[-2.38, .38], [2.38, .38], [2.36, .85], [1.75, 1.12], [-2.34, 1.14]], [[-2.28, 1.1], [1.85, 1.08], [1.15, 1.86], [-2.2, 1.9]]] };
    P.police = P.sedan; const [lo, hi] = P[type]; b.add(ext(lo, W), null, color); b.add(ext(hi, W - .3, .05), null, glass);
    const a = hi[3], c = hi[2]; b.box(W - .42, .07, c[0] - a[0], 0, a[1] + .04, (c[0] + a[0]) / 2, color); const mz = (hi[0][0] + hi[1][0]) / 2; for (const e of [-1, 1]) b.box(.05, a[1] - hi[0][1], .1, e * (W / 2 - .15), (a[1] + hi[0][1]) / 2, mz - .1, color);
    const y = lo[2][1] - .1, yb = lo[lo.length - 1][1] - .16; for (const e of [-1, 1]) { l.box(.42, .13, .1, e * (W / 2 - .3), y, lo[1][0] + .05, '#fff3c4').box(.45, .12, .08, e * (W / 2 - .3), yb, lo[0][0] - .07, '#ff3b30'); b.box(.12, .1, .16, e * (W / 2 + .06), hi[1][1] + .06, hi[1][0] - .45, color); }
    b.box(W - .1, .14, .14, 0, .4, H - .01, '#3a3f46').box(W - .1, .14, .14, 0, .4, -H + .01, '#3a3f46').box(.5, .12, .05, 0, y - .16, H + .03, '#fff');
    if (type === 'sport') { b.box(W - .2, .05, .4, 0, 1.12, -2, color).box(.06, .26, .1, .6, .98, -2, '#222').box(.06, .26, .1, -.6, .98, -2, '#222').box(.3, .015, 1.2, 0, .74, 1.45, '#fff', 0, .18); }
    if (type === 'police') { b.box(W + .04, .16, 3.4, 0, .68, 0, '#1f5fc4').box(1.1, .08, .3, 0, 1.52, -.3, '#333'); }
  }
  const body = new T.Group(); body.add(mesh(b, carMat()), new T.Mesh(l.geo(), lightMat())); g.add(body); g.body = body;
  if (type === 'truck') for (const e of [-1, 1]) { const uv = [[0, 1 - 13 / 16], [.5, 1 - 13 / 16], [.5, 1 - 12 / 16], [0, 1 - 12 / 16]], q = new Batch(), x = e * (W / 2 + .03); const z0 = e > 0 ? -.35 : -2.05, z1 = e > 0 ? -2.05 : -.35; q.quad([x, .98, z0], [x, .98, z1], [x, 1.39, z1], [x, 1.39, z0], '#fff', uv); body.add(new T.Mesh(q.geo(), new T.MeshBasicMaterial({ map: world.signTex }))); }
  if (type === 'police') { g.siren = [-1, 1].map(e => { const m = new T.Mesh(G.box, new T.MeshBasicMaterial({ color: e < 0 ? '#ff3030' : '#3070ff' })); m.scale.set(.45, .14, .26); m.position.set(e * .3, 1.6, -.3); body.add(m); return m; }); }
  const w = new Batch(); w.add(new T.CylinderGeometry(C.r, C.r, .26, 18), mat4(0, 0, 0, 0, 0, PI / 2), '#23232a').add(new T.CylinderGeometry(C.r * .6, C.r * .6, .28, 10), mat4(0, 0, 0, 0, 0, PI / 2), '#cfd3d8').box(.29, C.r * .9, .06, 0, 0, 0, '#6a6f78').box(.29, .06, C.r * .9, 0, 0, 0, '#6a6f78');
  const spots = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, c]) => [a * (W / 2 - .12), C.r, c * C.wb]);
  if (spin) { const wg = w.geo(); g.wheels = spots.map(p => { const h = new T.Group(), m = mesh(wg, carMat()); h.add(m); h.position.set(...p); g.add(h); h.m = m; return h; }); }
  else { const all = new Batch(); for (const p of spots) { const s = all.p.length / 3; w.p.forEach((v, i) => all.p.push(v + p[i % 3])); all.n.push(...w.n); all.c.push(...w.c); all.u.push(...w.u); w.i.forEach(i => all.i.push(i + s)); } body.add(mesh(all, carMat())); }
  return g;
}
const circles = (o, fn) => { const k = (o.L - o.W) / 2, fx = Math.sin(o.yaw), fz = Math.cos(o.yaw); for (const q of [k, 0, -k]) fn(o.x + fx * q, o.z + fz * q, o.W / 2, q); };

class Vehicle {
  constructor(scene, type, color, x, z, yaw) { Object.assign(this, CAR[type], { type, x, z, yaw, y: ground(x, z), vx: 0, vz: 0, vy: 0, yr: 0, st: 0, thr: 0, steer: 0, hb: false, pitch: 0, roll: 0, spin: 0, air: 0, mass: type === 'truck' ? 2.2 : 1 }); this.g = makeCar(type, color, true); scene.add(this.g); this.sync(); }
  get vf() { return this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw); }
  get speed() { return hyp(this.vx, this.vz); }
  step(dt, onHit) {
    const active = this.driver || this.speed > .05 || Math.abs(this.yr) > .02 || this.air > 0; if (!active) return;
    if (!this.driver) { this.thr = 0; this.steer = 0; this.hb = false; }
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); let vf = this.vx * fx + this.vz * fz, vl = -this.vx * fz + this.vz * fx;
    const gy = ground(this.x, this.z), up = this.y > gy + .08, sand = this.x > 209 && gy < .2, load = this.load || 0, max = this.max * (this.boost || 1) * (sand ? .6 : 1) * (1 - load * .12), acc = this.acc * (this.boost || 1) * (sand ? .7 : 1) * (1 - load * .2);
    this.st = lerp(this.st, this.steer, 1 - Math.exp(-(isTouch ? 10 : 8) * dt));
    if (!up) {
      if (this.thr > 0) vf += vf < 0 ? 24 * dt : acc * this.thr * Math.max(0, 1 - vf / max) * dt * 1.25; else if (this.thr < 0) vf += vf > .5 ? -25 * dt : vf > -9 ? -8 * dt : 0;
      vf -= vf * (this.thr ? .06 : .55) * dt + Math.sign(vf) * Math.min(Math.abs(vf), (this.driver ? .6 : 6) * dt); if (this.hb) vf -= vf * .9 * dt;
      vl *= Math.exp(-(this.hb ? 1.7 : sand ? 4 : 8.5) * dt);
      const want = -this.st * clamp(vf / 7, -1, 1) * (this.hb ? 2.7 : 2.15) / (1 + Math.abs(vf) * .028) * (this.type === 'truck' ? .86 : 1);
      this.yr = lerp(this.yr, want, 1 - Math.exp(-9 * dt));
    }
    this.slip = Math.abs(vl);
    this.vx = fx * vf - fz * vl; this.vz = fz * vf + fx * vl; this.yaw += this.yr * dt; const ox = this.x, oz = this.z; this.x += this.vx * dt; this.z += this.vz * dt;
    // 높이
    const g2 = ground(this.x, this.z);
    if (g2 > this.y + .75) { this.x = ox; this.z = oz; onHit && onHit(this.speed * .8, 'wall'); this.vx *= -.3; this.vz *= -.3; }
    else if (this.y <= g2 + .02 || (this.vy <= 0 && this.y <= g2 + .16 && !this.air)) { if (this.air > .25 && this.vy < -2) onHit && onHit(-this.vy * .55, 'land'); const rise = (g2 - this.y) / dt; this.y = g2; this.vy = clamp(rise, 0, 9); this.lastAir = this.air; this.air = 0; if (this.vy < 1) this.vy = 0; }
    else { this.vy -= 19 * dt; this.y += this.vy * dt; this.air += dt; if (this.y < g2) this.y = g2; }
    const k = this.wb, hf = ground(this.x + fx * k, this.z + fz * k), hb = ground(this.x - fx * k, this.z - fz * k), tp = this.air ? this.pitch * .99 : Math.atan2(clamp(hb - hf, -1.2, 1.2), k * 2); this.pitch = lerp(this.pitch, tp, 1 - Math.exp(-12 * dt));
    circles(this, (x, z, r, q) => { const h = hitStatic(x, z, r, this.y); if (!h) return; this.x += h.nx * h.d; this.z += h.nz * h.d; const vn = this.vx * h.nx + this.vz * h.nz; if (vn < 0) { this.vx -= h.nx * vn * 1.25; this.vz -= h.nz * vn * 1.25; this.vx *= .97; this.vz *= .97; this.yr += clamp((fz * h.nx - fx * h.nz) * q * -vn * .07, -1.5, 1.5); onHit && onHit(-vn, 'wall'); } });
    this.spin += vf * dt / this.r; this.roll = lerp(this.roll, clamp(this.yr * vf * .0042, -.09, .09), 1 - Math.exp(-7 * dt)); this.vfNow = vf;
  }
  sync() { const g = this.g; g.position.set(this.x, this.y, this.z); g.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); g.body.rotation.z = this.roll; g.body.rotation.x = clamp(-(this.thr || 0) * .018, -.03, .03); g.wheels.forEach((w, i) => { if (i < 2) w.rotation.y = -this.st * .48; w.m.rotation.x = this.spin; }); }
}
// 두 차의 부딪힘. b는 Vehicle 또는 교통 차량
function carHit(a, b) {
  if (hyp(a.x - b.x, a.z - b.z) > (a.L + b.L) / 2 + .5 || Math.abs((a.y || 0) - (b.y || 0)) > 1.6) return 0; let best = null;
  circles(a, (x, z, r, q) => circles(b, (X, Z, R) => { const dx = x - X, dz = z - Z, d = hyp(dx, dz) || .01, o = r + R - d; if (o > 0 && (!best || o > best.o)) best = { o, nx: dx / d, nz: dz / d, q }; })); if (!best) return 0;
  const { nx, nz, o, q } = best, rv = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz, ma = a.mass || 1, mb = b.mass || 1, t = ma + mb; a.x += nx * o * mb / t; a.z += nz * o * mb / t; if (b.push) b.push(-nx * o * ma / t, -nz * o * ma / t); else { b.x -= nx * o * ma / t; b.z -= nz * o * ma / t; }
  if (rv < 0) { const j = -rv * 1.3; a.vx += nx * j * mb / t; a.vz += nz * j * mb / t; b.vx -= nx * j * ma / t; b.vz -= nz * j * ma / t; if (a.yr !== undefined) a.yr += clamp((Math.cos(a.yaw) * nx - Math.sin(a.yaw) * nz) * q * -rv * .04, -1, 1); if (b.yr !== undefined) b.yr += (Math.random() - .5) * -rv * .12; return -rv; } return 0;
}

/* ---------- 일반 교통 ---------- */
const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]], locks = {};
class Traffic {
  constructor(scene, k) { const type = anyOf(['sedan', 'sedan', 'suv', 'van', 'sport']); Object.assign(this, { L: CAR[type].L, W: CAR[type].W, mass: 1, vx: 0, vz: 0, y: 0, yr: 0, ox: 0, oz: 0, or: 0, kt: 0, spd: 8, stuck: 0, cruise: 8 + Math.random() * 4 }); this.g = makeCar(type, anyOf(['#ffffff', '#f2c14e', '#3fa7a3', '#e9665a', '#5b6b8c', '#e8a0b4', '#9ec9df', '#2f3b46'])); scene.add(this.g); this.place(k % 7, (k * 3) % 7); }
  place(i, j) { this.free(); do this.d = Math.floor(Math.random() * 4); while (!this.ok(i, j, this.d)); this.i = i; this.j = j; this.s = Math.random() * 30 + 5; this.turn = null; this.ox = this.oz = this.or = this.vx = this.vz = this.kt = 0; this.stuck = 0; this.path(); }
  ok(i, j, d) { const a = i + DIR[d][0], b = j + DIR[d][1]; return a >= 0 && a <= N && b >= 0 && b <= N; }
  free() { if (this.lock && locks[this.lock] === this) delete locks[this.lock]; this.lock = null; }
  at(i, j, d, s) { const [a, b] = DIR[d]; return [roadPos(i) + a * (7 + s) - b * 3.2, roadPos(j) + b * (7 + s) + a * 3.2]; }
  path() {
    if (this.turn) { const { a, c, b } = this.turn, t = this.turn.t, u = 1 - t; this.px = u * u * a[0] + 2 * u * t * c[0] + t * t * b[0]; this.pz = u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]; const dx = 2 * u * (c[0] - a[0]) + 2 * t * (b[0] - c[0]), dz = 2 * u * (c[1] - a[1]) + 2 * t * (b[1] - c[1]); this.py = Math.atan2(dx, dz); }
    else { [this.px, this.pz] = this.at(this.i, this.j, this.d, this.s); this.py = Math.atan2(...DIR[this.d]); }
    this.x = this.px + this.ox; this.z = this.pz + this.oz; this.yaw = this.py + this.or;
  }
  push(x, z) { this.ox += x; this.oz += z; this.x += x; this.z += z; this.kt = 2.2; }
  step(dt, all) {
    if (this.kt > 0 || hyp(this.ox, this.oz) > .05) {
      this.ox += this.vx * dt; this.oz += this.vz * dt; this.or += this.yr * dt; const f = Math.exp(-2.6 * dt); this.vx *= f; this.vz *= f; this.yr *= f; this.kt -= dt;
      const h = hitStatic(this.x, this.z, this.W / 2); if (h) { this.ox += h.nx * h.d; this.oz += h.nz * h.d; }
      if (this.kt <= 0) { const k = Math.exp(-1.6 * dt); this.ox *= k; this.oz *= k; this.or = angDiff(this.or, 0) * k; this.vx = this.vz = 0; } this.spd = 0; this.path(); return;
    }
    this.ox = this.oz = this.or = 0; const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); let want = this.cruise;
    for (const o of all) { if (o === this) continue; const dx = o.x - this.x, dz = o.z - this.z, f = dx * fx + dz * fz, s = Math.abs(-dx * fz + dz * fx), gap = (this.L + (o.L || .6)) / 2; if (f > 0 && f < gap + 9 && s < (this.W + (o.W || .8)) / 2 + .25 && (!(o instanceof Traffic) || Math.cos(o.yaw - this.yaw) > -.4)) want = Math.min(want, Math.max(0, (f - gap - 1.6) * 1.5)); }
    if (this.turn) want = Math.min(want, 6.5);
    else if (this.s > 42) { const ni = this.i + DIR[this.d][0], nj = this.j + DIR[this.d][1], k = ni + ',' + nj; if (!locks[k]) { locks[k] = this; this.lock = k; } if (this.lock !== k) want = Math.min(want, Math.max(0, (49 - this.s) * 1.5)); }
    this.spd += clamp(want - this.spd, -18 * dt, 6 * dt); this.stuck = this.spd < .4 ? this.stuck + dt : 0; const m = this.spd * dt;
    if (this.turn) { this.turn.t += m / this.turn.l; if (this.turn.t >= 1) { this.i = this.turn.i; this.j = this.turn.j; this.d = this.turn.d; this.s = 0; this.turn = null; this.free(); } }
    else { this.s += m; if (this.s >= 50) { const i = this.i + DIR[this.d][0], j = this.j + DIR[this.d][1], c = [0, 1, 2, 3].filter(d => d !== (this.d + 2) % 4 && this.ok(i, j, d)), d = anyOf(c), a = this.at(this.i, this.j, this.d, 50), b = this.at(i, j, d, 0), ctl = d === this.d ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : DIR[this.d][0] ? [b[0], a[1]] : [a[0], b[1]]; this.turn = { a, b, c: ctl, t: 0, i, j, d, l: hyp(b[0] - a[0], b[1] - a[1]) * 1.12 }; } }
    this.path(); this.vx = fx * this.spd; this.vz = fz * this.spd;
  }
  sync() { this.g.position.set(this.x, 0, this.z); this.g.rotation.y = this.yaw; }
}

/* ---------- 보행자: 블록 둘레를 걷습니다 ---------- */
const LOOKS = [{ top: '#d7332f', bottom: '#2a2a33', hair: '#2a1d1a', bun: 1 }, { top: '#fff', bottom: '#3f6fa8', hair: '#3b2a22', short: 1 }, { top: '#ffd166', bottom: '#4a4f5c', hair: '#1f1a1c', short: 1 }, { top: '#19a7a0', bottom: '#e8dcc8', hair: '#5a3a28', long: 1 }, { top: '#f58fae', bottom: '#39405c', hair: '#2a1d1a', long: 1 }, { top: '#7d6bc9', bottom: '#2f3440', hair: '#8b8b90', hat: '#e8d5a8' }, { top: '#ff8d5c', bottom: '#5b4a3f', hair: '#2a2320', stripe: '#fff', short: 1 }];
class Ped {
  constructor(scene, k) { this.g = makeHuman({ ...LOOKS[k % LOOKS.length], skin: anyOf(['#f0c09a', '#e3ab84', '#d99b72']) }); scene.add(this.g); this.k = k; this.ph = Math.random() * 6; this.v = 1.2 + Math.random() * .8; this.dir = k % 2 ? 1 : -1; this.fall = 0; this.dx = this.dz = 0; this.yaw = 0; this.place(k % 6, (k * 5 + 2) % 6); }
  place(i, j) { this.cx = roadPos(i) + 32; this.cz = roadPos(j) + 32; this.t = Math.random() * 180; this.ox = this.oz = 0; this.walk(0); }
  walk(d) { this.t = (this.t + d + 180) % 180; const q = Math.floor(this.t / 45), r = this.t % 45 - 22.5, H = 22.5; const [x, z] = [[r, -H], [H, r], [-r, H], [-H, -r]][q]; this.wx = this.cx + x; this.wz = this.cz + z; this.wy = [PI / 2, 0, -PI / 2, PI][q] + (this.dir < 0 ? PI : 0); this.x = this.wx + this.ox; this.z = this.wz + this.oz; }
  step(dt, cars, say, onBump) {
    let amp = .5; if (this.fall > 0) { this.fall -= dt; this.ox += this.dx * dt; this.oz += this.dz * dt; this.dx *= Math.exp(-3 * dt); this.dz *= Math.exp(-3 * dt); this.walk(0); this.g.position.set(this.x, .12 + (this.fall > .5 ? .25 : 0), this.z); this.g.rotation.set(this.fall > .5 ? -1.45 : -1.45 * this.fall * 2, this.yaw, 0, 'YXZ'); if (this.fall <= 0) say(this, anyOf(['거 운전 조심해요!', '민원 넣을 거예요!', '아이고, 허리야!'])); return; }
    for (const c of cars) { const dx = this.x - c.x, dz = this.z - c.z, d = hyp(dx, dz), sp = hyp(c.vx, c.vz); if (sp > 5 && d < 9 && dx * c.vx + dz * c.vz > 0) { const s = Math.sign(-c.vz * dx + c.vx * dz) || 1; this.dx = -c.vz / sp * s * 5; this.dz = c.vx / sp * s * 5; if (!(this.scare > 0)) say(this, anyOf(['으악!', '어어어!', '조심해요!'])); this.scare = .6; } if (sp > 2.5 && d < c.W / 2 + .9 && c.y < 1.2) { this.fall = 2.4; this.dx = c.vx * .7; this.dz = c.vz * .7; this.yaw = Math.atan2(-c.vx, -c.vz); onBump(c, sp); return; } }
    if (this.scare > 0) { this.scare -= dt; this.ox += this.dx * dt; this.oz += this.dz * dt; this.yaw = Math.atan2(this.dx, this.dz); amp = 1; this.walk(0); const h = hitStatic(this.x, this.z, .4); if (h) { this.ox += h.nx * h.d; this.oz += h.nz * h.d; } }
    else { const k = Math.exp(-1 * dt); this.ox *= k; this.oz *= k; this.walk(this.v * this.dir * dt); this.yaw += angDiff(this.wy, this.yaw) * Math.min(1, dt * 7); }
    this.ph += dt * (amp > .8 ? 13 : 7); poseHuman(this.g, this.ph, amp); this.g.position.set(this.x, .12, this.z); this.g.rotation.set(0, this.yaw, 0);
  }
}

/* ---------- 가전 ---------- */
const ITEMS = {
  micro: { n: '전자레인지', pay: 22000, w: .15, frag: .8, h: .5 }, robot: { n: '로봇청소기', pay: 26000, w: .1, frag: .9, h: .3 }, tv: { n: '75인치 TV', pay: 58000, w: .4, frag: 1.6, h: 1.25 }, wash: { n: '드럼세탁기', pay: 46000, w: .7, frag: .8, h: 1.1 },
  air: { n: '스탠드 에어컨', pay: 52000, w: .6, frag: 1.1, h: 1.8 }, fridge: { n: '4도어 냉장고', pay: 72000, w: 1, frag: 1, h: 1.85 }, dry: { n: '세탁기·건조기 세트', pay: 80000, w: 1, frag: 1, h: 2.0 }, style: { n: '의류관리기', pay: 60000, w: .7, frag: 1.1, h: 1.85 }
};
function makeItem(k) {
  const b = new Batch(), drum = y => { b.box(.95, .98, .85, 0, y, 0, '#fbfaf8').box(.95, .16, .02, 0, y + .4, .43, '#dfe3e6').box(.26, .07, .03, .2, y + .4, .435, '#24303a').add(G.cyl, mat4(0, y - .06, .43, PI / 2, 0, 0, .33, .06, .33), '#b8bec4').add(G.cyl, mat4(0, y - .06, .45, PI / 2, 0, 0, .25, .06, .25), '#2c3e4c'); };
  if (k === 'micro') b.box(.8, .46, .5, 0, .24, 0, '#33363d').box(.52, .34, .02, -.1, .24, .255, '#121419').box(.03, .32, .04, .19, .24, .27, '#d4d7da').box(.12, .08, .02, .3, .35, .255, '#6ff0d0');
  if (k === 'robot') b.cyl(.34, .13, 0, .1, 0, '#fbfaf8').cyl(.12, .05, 0, .19, 0, '#33363d').box(.5, .34, .22, 0, .19, -.42, '#e6e4e0');
  if (k === 'tv') b.box(1.75, 1.02, .07, 0, .68, 0, '#17181d').box(1.68, .95, .01, 0, .68, .04, '#ff8f6b').box(1.68, .42, .012, 0, .43, .041, '#2a6f8f').ball(.16, .3, .78, .04, '#ffe7a0', 1, 1, .1).box(.7, .04, .34, 0, .02, 0, '#3a3d44').box(.1, .18, .06, 0, .1, 0, '#3a3d44');
  if (k === 'wash') drum(.5); if (k === 'dry') { drum(.5); drum(1.5); }
  if (k === 'air') b.box(.48, 1.78, .36, 0, .9, 0, '#fbf9f5').cyl(.17, .02, 0, 1.45, .185, '#c8cdd0', PI / 2).cyl(.17, .02, 0, 1, .185, '#c8cdd0', PI / 2).box(.48, .06, .37, 0, .06, 0, '#c9a27a');
  if (k === 'fridge') { b.box(1.05, 1.82, .8, 0, .92, 0, '#aeb6bc'); for (const [x, y, h, c] of [[-.26, 1.3, 1.02, '#f0d9c8'], [.26, 1.3, 1.02, '#9cc9c4'], [-.26, .42, .7, '#9cc9c4'], [.26, .42, .7, '#f0d9c8']]) b.box(.5, h, .03, x, y, .41, c).box(.02, h * .5, .04, x - Math.sign(x) * .2, y, .44, '#fff'); }
  if (k === 'style') b.box(.6, 1.82, .56, 0, .92, 0, '#3d3a42').box(.54, 1.74, .02, 0, .92, .285, '#6d5b66').box(.02, .7, .04, .22, .95, .3, '#e8d9c8').box(.2, .05, .02, 0, 1.55, .3, '#9fe8ff');
  const m = mesh(b, skinMat()); return m;
}
