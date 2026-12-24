// 도시, 하늘, 바다, 소품. 좌표 단위는 미터이고 바다는 +x 쪽에 있습니다.
const T = THREE, PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const hyp = Math.hypot, angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed & 0xfffffff) / 0x10000000; };
const pick = a => a[Math.floor(rnd() * a.length)];
const anyOf = a => a[Math.floor(Math.random() * a.length)];

const PITCH = 64, ROAD = 14, N = 6;              // 6x6 블록, 도로 폭 14m
const roadPos = i => (i - 3) * PITCH;
const isTouch = matchMedia('(pointer: coarse)').matches;

/* ---------- 지오메트리 묶기 ---------- */
class Batch {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; }
  add(geo, m, color) {
    const g = m ? geo.clone().applyMatrix4(m) : geo, b = this.p.length / 3, c = new T.Color(color);
    const P = g.attributes.position, NN = g.attributes.normal;
    for (let k = 0; k < P.count; k++) {
      this.p.push(P.getX(k), P.getY(k), P.getZ(k)); this.n.push(NN.getX(k), NN.getY(k), NN.getZ(k));
      this.c.push(c.r, c.g, c.b); this.u.push(0, 0);
    }
    if (g.index) for (const k of g.index.array) this.i.push(b + k); else for (let k = 0; k < P.count; k++) this.i.push(b + k);
    return this;
  }
  box(w, h, d, x, y, z, color, ry = 0, rx = 0, rz = 0) { return this.add(G.box, mat4(x, y, z, rx, ry, rz, w, h, d), color); }
  cyl(r, h, x, y, z, color, rx = 0, rz = 0, r2) { return this.add(r2 !== undefined ? new T.CylinderGeometry(r2, r, h, 10) : G.cyl, r2 !== undefined ? mat4(x, y, z, rx, 0, rz) : mat4(x, y, z, rx, 0, rz, r, h, r), color); }
  ball(r, x, y, z, color, sx = 1, sy = 1, sz = 1) { return this.add(G.ball, mat4(x, y, z, 0, 0, 0, r * sx, r * sy, r * sz), color); }
  quad(a, b, c, d, color, uv) {                   // 정면에서 볼 때 왼아래, 오른아래, 오른위, 왼위
    const s = this.p.length / 3, col = new T.Color(color);
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = hyp(...n) || 1;
    [a, b, c, d].forEach((q, k) => { this.p.push(...q); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(col.r, col.g, col.b); this.u.push(...(uv ? uv[k] : [0, 0])); });
    this.i.push(s, s + 1, s + 2, s, s + 2, s + 3); return this;
  }
  flat(x0, z0, x1, z1, y, color) { return this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], color); }
  geo() {
    const g = new T.BufferGeometry(), F = T.Float32BufferAttribute;
    g.setAttribute('position', new F(this.p, 3)); g.setAttribute('normal', new F(this.n, 3));
    g.setAttribute('color', new F(this.c, 3)); g.setAttribute('uv', new F(this.u, 2)); g.setIndex(this.i); return g;
  }
}
const G = { box: new T.BoxGeometry(1, 1, 1), cyl: new T.CylinderGeometry(1, 1, 1, 14), ball: new T.SphereGeometry(1, 18, 14) };
const _q = new T.Quaternion(), _e = new T.Euler();
const mat4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new T.Matrix4().compose(new T.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), new T.Vector3(sx, sy, sz));

/* ---------- 충돌 격자 ---------- */
const CELL = 16, grid = new Map();
const cellsOf = (x0, z0, x1, z1, fn) => { for (let a = Math.floor(x0 / CELL); a <= Math.floor(x1 / CELL); a++) for (let b = Math.floor(z0 / CELL); b <= Math.floor(z1 / CELL); b++) fn(a + ',' + b); };
const mapRects = [];
function solid(x, z, w, d, h = 9, draw = true) {
  const s = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h };
  cellsOf(s.x0 - 3, s.z0 - 3, s.x1 + 3, s.z1 + 3, k => { grid.has(k) || grid.set(k, []); grid.get(k).push(s); });
  if (draw) mapRects.push(s); return s;
}
const near = (x, z) => grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || [];
// 원 하나를 건물 밖으로 밀어냅니다. 맞으면 {nx,nz,d}
function hitStatic(x, z, r, y = 0) {
  let best = null;
  for (const s of near(x, z)) {
    if (y > s.h) continue;
    const cx = clamp(x, s.x0, s.x1), cz = clamp(z, s.z0, s.z1), dx = x - cx, dz = z - cz, d = hyp(dx, dz);
    if (d >= r) continue;
    let h;
    if (d > 1e-4) h = { nx: dx / d, nz: dz / d, d: r - d };
    else {
      const a = [[x - s.x0, -1, 0], [s.x1 - x, 1, 0], [z - s.z0, 0, -1], [s.z1 - z, 0, 1]].sort((p, q) => p[0] - q[0])[0];
      h = { nx: a[1], nz: a[2], d: a[0] + r };
    }
    if (!best || h.d > best.d) best = h;
  }
  if (x < -206 + r) best = { nx: 1, nz: 0, d: -206 + r - x }; if (z < -206 + r) best = { nx: 0, nz: 1, d: -206 + r - z };
  return best;
}
const ramps = [];
function ground(x, z) {
  for (const r of ramps) {
    const dx = x - r.x, dz = z - r.z, f = dx * r.fx + dz * r.fz, s = -dx * r.fz + dz * r.fx;
    if (Math.abs(f) < r.l / 2 && Math.abs(s) < r.w / 2) return r.base + (f + r.l / 2) / r.l * r.h;
  }
  if (x > 204 && x < 306 && Math.abs(z - 32) < (x > 278 ? 15 : 6)) return .3;
  if (z > 214) return -5;
  if (x > 222) return Math.max(-5, .1 - (x - 222) * .07);
  if (x > 199 || z > 199 || x < -199 || z < -199) return .12;
  const fx = Math.abs(((x + 192 + 32) % 64 + 64) % 64 - 32), fz = Math.abs(((z + 192 + 32) % 64 + 64) % 64 - 32);
  return fx > 7 && fz > 7 ? .12 : 0;
}

/* ---------- 캔버스 텍스처 ---------- */
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
function facade(kind) {
  const lit = Array.from({ length: 64 }, () => rnd() < .42 ? pick(['#ffd58a', '#ffe9bd', '#ffc06a', '#bfe4ff']) : null);
  const paint = glow => (g, W) => {
    const s = W / 8; g.fillStyle = glow ? '#000' : '#fff'; g.fillRect(0, 0, W, W);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const x = c * s, y = r * s, L = lit[r * 8 + c];
      const R = kind === 'glass' ? [.04, .06, .92, .8] : kind === 'apt' ? [.08, .16, .84, .6] : [.24, .2, .52, .58];
      const [a, b, w, h] = R.map(v => v * s);
      if (glow) { if (L) { g.fillStyle = L; g.fillRect(x + a, y + b, w, h); } continue; }
      if (kind === 'win') { g.fillStyle = '#d9d3cf'; g.fillRect(x + a - 3, y + b + h, w + 6, 4); }
      const gr = g.createLinearGradient(0, y + b, 0, y + b + h); gr.addColorStop(0, kind === 'glass' ? '#8fc4d6' : '#7fa9bd'); gr.addColorStop(1, '#35566b');
      g.fillStyle = gr; g.fillRect(x + a, y + b, w, h);
      g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(x + a + w / 2 - 1, y + b, 2, h);
      if (kind === 'apt') { g.fillStyle = '#c9c5c4'; g.fillRect(x + 2, y + s * .7, s - 4, s * .16); g.fillStyle = '#9b9797'; g.fillRect(x + 2, y + s * .86, s - 4, 3); }
    }
  };
  const map = canvasTex(512, 512, paint(false)), em = canvasTex(256, 256, paint(true));
  for (const t of [map, em]) t.wrapS = t.wrapT = T.RepeatWrapping;
  return new T.MeshLambertMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true });
}
const SIGNS = [
  ['분식', '#e5453a', '#fff'], ['노을카페', '#2f6f73', '#ffeccd'], ['약국', '#fff', '#0b8a5a'], ['치킨', '#ffb52e', '#7a1f12'],
  ['노래방', '#7b2f8f', '#ffe36b'], ['미용실', '#ff8fb0', '#fff'], ['편의점', '#1d63c4', '#fff'], ['꽃집', '#fff0ea', '#d8447a'],
  ['세탁소', '#3aa6c9', '#fff'], ['비빔밥', '#b5301f', '#ffe7a8'], ['콩나물국밥', '#f3e2b8', '#5b2c14'], ['PC방', '#22204f', '#6ff0ff'],
  ['서점', '#6b4a2f', '#ffeccd'], ['빵집', '#f6c98a', '#6d3410'], ['오락실', '#ff5a4e', '#fff6b0'], ['사진관', '#263a4a', '#fff'],
  ['호텔 노을', '#ff7a6b', '#fff'], ['호텔 산호', '#19a7a0', '#fff'], ['파도 모텔', '#f7f0ff', '#8b4fc0'], ['호텔 야자', '#ffd166', '#a13a2e'],
  ['별빛 아파트', '#fff', '#3b5b7d'], ['물류창고', '#2d5c88', '#fff'], ['떡볶이', '#d8372b', '#fff'], ['국수집', '#fff3d6', '#23424f'],
  ['하이마트 배송', '#d81f2a', '#fff'], ['정자 쉼터', '#5a3a22', '#ffeccd'], ['한옥스테이', '#3a2a20', '#ffe0a8'], ['전통찻집', '#6a3d25', '#fff0d0'],
  ['전망타워', '#24576b', '#fff'], ['게임회사', '#ff8d3a', '#fff'], ['방송국', '#c92f55', '#fff'], ['부동산', '#4378d8', '#fff']];
const SI = Object.fromEntries(SIGNS.map((s, i) => [s[0], i]));

/* ---------- 도시 ---------- */
const doors = [], lampPos = [], palms = [], trees = [], coupons = [], parkedSpots = [];
const world = { glow: [], signs: null };
const LAYOUT = ['AACTTB', 'APCTTB', 'HHCSCB', 'HHPCCB', 'ACCTPB', 'RRRCCB'];
const DISTRICT = { A: '별빛 아파트단지', C: '중앙시장', T: '신도심', H: '한옥마을', P: '바람공원', S: '하이마트 앞', B: '노을해변', R: '항구' };
const STORE = { x: 32, z: -32, desk: { x: 25, z: -31.5 }, bay: { x: 41, z: -21, yaw: 0 } };
function districtAt(x, z) {
  if (x > 199) return Math.abs(z - 32) < 16 && x > 204 ? '노을부두' : '노을해변';
  const i = clamp(Math.floor((x + 192) / 64), 0, 5), j = clamp(Math.floor((z + 192) / 64), 0, 5); return DISTRICT[LAYOUT[j][i]];
}

function buildCity(scene) {
  const plain = new Batch(), fac = { win: new Batch(), glass: new Batch(), apt: new Batch() }, sign = new Batch(), road = new Batch();
  const signQuad = (idx, x, y, z, nx, nz, w, h) => {
    const rx = nz, rz = -nx, u0 = (idx % 2) / 2, v1 = 1 - Math.floor(idx / 2) / 16, a = w / 2, b = h / 2;
    sign.quad([x - rx * a, y - b, z - rz * a], [x + rx * a, y - b, z + rz * a], [x + rx * a, y + b, z + rz * a], [x - rx * a, y + b, z - rz * a], '#fff',
      [[u0, v1 - 1 / 16], [u0 + .5, v1 - 1 / 16], [u0 + .5, v1], [u0, v1]]);
    plain.box(rx ? w + .25 : .22, h + .25, rz ? w + .25 : .22, x - nx * .14, y, z - nz * .14, '#4a3b44');
  };
  const walls = (F, x, z, w, d, y0, h, color) => {
    const ou = Math.floor(rnd() * 8) / 8, ov = Math.floor(rnd() * 8) / 8, uv = l => { const u = Math.max(1, Math.round(l / 4)) / 8, v = Math.round(h / 3.3) / 8; return [[ou, ov], [ou + u, ov], [ou + u, ov + v], [ou, ov + v]]; };
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, y1 = y0 + h;
    F.quad([a, y0, e], [b, y0, e], [b, y1, e], [a, y1, e], color, uv(w)); F.quad([b, y0, c], [a, y0, c], [a, y1, c], [b, y1, c], color, uv(w));
    F.quad([b, y0, e], [b, y0, c], [b, y1, c], [b, y1, e], color, uv(d)); F.quad([a, y0, c], [a, y0, e], [a, y1, e], [a, y1, c], color, uv(d));
  };
  const building = (x, z, w, d, h, color, f = 'win', base = '#8c7f86') => {
    h = Math.round(h / 3.3) * 3.3; plain.box(w, 4, d, x, 2.1, z, base); walls(fac[f], x, z, w - .3, d - .3, 4.1, h, color);
    plain.box(w + .5, .7, d + .5, x, h + 4.3, z, color); plain.box(w - .8, .1, d - .8, x, h + 4.7, z, '#a89f9c');
    solid(x, z, w, d, h + 4); return h + 4.7;
  };
  const roofStuff = (x, z, w, d, y) => {
    plain.box(3, 2.4, 3, x - w * .2, y + 1.2, z, '#cfc6c0');
    if (rnd() < .6) plain.cyl(1.1, 1.8, x + w * .22, y + 1.4, z + d * .15, pick(['#f2c230', '#3f8fd0']));
    plain.box(1.4, 1, 1, x + w * .1, y + .5, z - d * .25, '#dcdcdc');
  };
  const door = (x, z, nx, nz, name, zone, color = '#ff6f5e') => {
    const sx = nz ? 1 : 0, sz = nx ? 1 : 0;
    plain.box(sx * 2.6 + .2, 3, sz * 2.6 + .2, x, 1.6, z, '#f6efe6'); plain.box(sx * 2.1 + .3, 2.6, sz * 2.1 + .3, x, 1.42, z, '#27404d');
    plain.box(sx * 3.4 + Math.abs(nx) * 1.6, .18, sz * 3.4 + Math.abs(nz) * 1.6, x + nx * .8, 3.25, z + nz * .8, color);
    // 도로에 트럭을 세울 자리
    const rx = nx ? roadPos(Math.round((x + nx * 18) / 64) + 3) - nx * 4.6 : x, rz = nz ? roadPos(Math.round((z + nz * 18) / 64) + 3) - nz * 4.6 : z;
    doors.push({ x: x + nx * 1.6, z: z + nz * 1.6, nx, nz, px: rx, pz: rz, name, zone });
  };
  const PASTEL = ['#ffb3a3', '#ffd9a0', '#a8e0d6', '#f7b8d0', '#c9c4f2', '#fff1dc', '#9fd3ea'], WARM = ['#e8b48c', '#d98f79', '#f0dcc0', '#c9a08c', '#b7c4b8', '#e6c274', '#b98a94'];

  // 바닥과 차선
  road.flat(-199, -199, 199, 199, 0, '#54505c');
  road.flat(-330, -330, 209, -199, .1, '#7fa35f'); road.flat(-330, -199, -199, 330, .1, '#7fa35f'); road.flat(-199, 199, 209, 214, .12, '#b9b0ab');
  road.flat(199, -199, 209, 199, .13, '#f0c9b0');
  for (let z = -198; z < 198; z += 4) road.flat(199.2, z, 208.8, z + 2, .15, '#e8b39b');
  road.quad([209, .1, 214], [222, .1, 214], [222, .1, -330], [209, .1, -330], '#f7dcae'); road.quad([222, .1, 214], [300, -5.36, 214], [300, -5.36, -330], [222, .1, -330], '#efcb97');
  plain.box(410, 6, 1, 4, -2.85, 214.4, '#8b8587');
  for (let i = 0; i <= N; i++) for (let j = 0; j < N; j++) {
    const p = roadPos(i), a = roadPos(j) + 7, b = a + 50;
    for (const o of [-.22, .22]) { road.flat(p + o - .07, a + 3.5, p + o + .07, b - 3.5, .03, '#ffc93c'); road.flat(a + 3.5, p + o - .07, b - 3.5, p + o + .07, .03, '#ffc93c'); }
    for (const e of [a + 1.6, b - 1.6]) for (let k = -5.6; k <= 5.7; k += 1.6) { road.flat(p + k - .4, e - 1.3, p + k + .4, e + 1.3, .03, '#f3eee8'); road.flat(e - 1.3, p + k - .4, e + 1.3, p + k + .4, .03, '#f3eee8'); }
  }
  // 블록
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const cx = roadPos(i) + 32, cz = roadPos(j) + 32, t = LAYOUT[j][i], zone = DISTRICT[t];
    plain.box(50, .3, 50, cx, -.03, cz, '#d8cbc4');
    const inner = { P: '#86b765', A: '#9cbf7d', H: '#d9c3a0', R: '#9c9698', S: '#77727e' }[t] || '#c3b5b0';
    road.flat(cx - 21, cz - 21, cx + 21, cz + 21, .135, inner);
    if (t === 'C') for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      const x = cx - 14 + k * 14, w = 13.4, d = 14 + rnd() * 3, h = pick([6.6, 9.9, 9.9, 13.2, 16.5]), z = cz + s * (21 - d / 2);
      const top = building(x, z, w, d, h, pick(WARM)); roofStuff(x, z, w, d, top);
      const si = pick([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 22, 23, 31]), zf = cz + s * 21;
      signQuad(si, x, 4.7, zf + s * .35, 0, s, 9, 1.7); door(x - 3.6, zf, 0, s, SIGNS[si][0], zone, SIGNS[si][1]);
      plain.box(6, 2.4, .2, x + 2.6, 1.7, zf, '#5d8ea0'); plain.box(6.4, .15, 1.5, x + 2.6, 3.2, zf + s * .7, SIGNS[si][1], 0, s * .2);
      if (rnd() < .6) signQuad(pick([3, 4, 11, 14, 22]), x + 6.1, 8.2, zf + s * .9, 1, 0, 1.4, 1.4);
    }
    if (t === 'T') for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = cx + a * 11, z = cz + b * 11, h = 26 + rnd() * 44, c = pick(['#d6ecf2', '#f3d9cf', '#cfd6ee', '#ffe6c9', '#bfe2dd']);
      const top = building(x, z, 18, 18, h, c, 'glass', '#6c6476'); building(x, z, 13, 13, h + 10, c, 'glass'); plain.cyl(.18, 9, x, top + 16, z, '#e9e4e4');
      const n = pick(['전망타워', '게임회사', '방송국', '부동산', '노을카페']); signQuad(SI[n], x, 5.4, z + b * 9.4, 0, b, 9, 2); door(x, z + b * 9, 0, b, n, zone, SIGNS[SI[n]][1]);
      for (const e of [-6, 6]) plain.box(4.5, 2.6, .2, x + e, 1.8, z + b * 9, '#7fb4c4');
    }
    if (t === 'B') for (let k = 0; k < 3; k++) {
      const z = cz - 14 + k * 14, h = pick([9.9, 13.2, 16.5, 19.8]), c = pick(PASTEL), x = cx + 11.5, top = building(x, z, 19, 12.6, h, c, 'win', '#fff3e6');
      for (let y = 7.4; y < top - 1; y += 3.3) plain.box(1.1, .22, 12.9, cx + 21.3, y, z, '#fffaf2');               // 아르데코 차양
      plain.box(1.2, top + 1.5, 1.6, cx + 21.2, top / 2 + 1, z + 3.6, pick(['#ff6f5e', '#19a7a0', '#ffb84d', '#b06fd0']));
      const si = 16 + (k + j) % 4; signQuad(si, cx + 21.7, 5, z - 1.6, 1, 0, 7.6, 1.8); door(cx + 21, z - 2.4, 1, 0, SIGNS[si][0], zone, SIGNS[si][1]);
      const c2 = pick(WARM), t2 = building(cx - 12.5, z, 17, 12.6, pick([6.6, 9.9, 13.2]), c2); roofStuff(cx - 12.5, z, 17, 12, t2);
      const s2 = pick([0, 3, 6, 9, 13, 14]); signQuad(s2, cx - 21.35, 4.7, z, -1, 0, 8, 1.6); door(cx - 21, z + 3, -1, 0, SIGNS[s2][0], zone, SIGNS[s2][1]);
    }
    if (t === 'A') for (const s of [-1, 1]) {
      const h = pick([36.3, 42.9, 49.5]), c = pick(['#f6efe4', '#eee2dc', '#e7edf0']), z = cz + s * 14, top = building(cx, z, 38, 10, h, c, 'apt');
      plain.box(4, h + 2, .5, cx, h / 2 + 3, z + s * 5, pick(['#e8836f', '#5f9fb8', '#e5b65a'])); roofStuff(cx, z, 30, 10, top);
      signQuad(20, cx, 4.6, z + s * 5.4, 0, s, 8, 1.7);
      for (const k of [-11, 11]) door(cx + k, z + s * 5, 0, s, `${100 + i + j * 6 + (s > 0 ? 1 : 2)}동 ${k > 0 ? 2 : 1}호 라인`, zone, '#5f9fb8');
      if (s > 0) { plain.box(2.6, .3, 2.6, cx, 2.4, cz, '#ff7a6b'); plain.box(1, .15, 4.6, cx, 1.3, cz + 3.2, '#ffd166', 0, .55); for (const [a, b] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) plain.cyl(.09, 2.4, cx + a, 1.2, cz + b, '#2f8f9a'); }
      for (let k = 0; k < 4; k++) trees.push([cx - 17 + k * 11.3, cz + s * 5.5]);
    }
    if (t === 'H') for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = cx + a * 10.8, z = cz + b * 9.5, w = 14, d = 8;
      plain.box(w + 2, .5, d + 2, x, .35, z, '#a99e93'); plain.box(w, 3, d, x, 2.1, z, '#f7efdf'); solid(x, z, w + 1, d + 1, 6);
      for (let k = -3; k <= 3; k++) for (const e of [-1, 1]) plain.box(.35, 3.1, .35, x + k * w / 6, 2.1, z + e * d / 2, '#6b3f26');
      for (let k = -2.5; k <= 2.5; k++) for (const e of [-1, 1]) plain.box(1.5, 1.9, .1, x + k * w / 6, 1.8, z + e * (d / 2 + .05), k % 2 > 0 ? '#c99b63' : '#fff6e2');
      // 기와지붕: 처마 끝이 들리도록 네 조각
      const E = w / 2 + 1.9, D = d / 2 + 1.9, R = w / 2 - 1, y = 3.7, up = .65, m = '#4b4a55';
      for (const e of [-1, 1]) {
        const p = (px, py, pz) => [x + px * e, py, z + pz * e];
        plain.quad(p(-E, y + up, D), p(0, y - .1, D), p(0, y + 2.7, 0), p(-R, y + 2.9, 0), m); plain.quad(p(0, y - .1, D), p(E, y + up, D), p(R, y + 2.9, 0), p(0, y + 2.7, 0), m);
        plain.quad(p(E, y + up, D), p(E, y + up, -D), p(R, y + 2.9, 0), p(R, y + 2.9, 0), '#3f3e49');
        plain.quad(p(0, y - .1, D), p(-E, y + up, D), p(-E, y + up - .3, D - .2), p(0, y - .4, D - .2), '#8f5a3a'); plain.quad(p(E, y + up, D), p(0, y - .1, D), p(0, y - .4, D - .2), p(E, y + up - .3, D - .2), '#8f5a3a');
        for (let k = -6; k <= 6; k++) { const q = k / 6; plain.add(G.box, mat4(x + q * (E + R) / 2, y + 1.55 + Math.abs(q) * .35, z + e * D / 2, e * .5, 0, 0, .16, .16, D * 1.12), '#5d5c68'); }
      }
      plain.box(R * 2 + .5, .4, .45, x, y + 2.95, z, '#33323c');
      const wz = cz + b * 20.5; for (const k of [-1, 1]) { plain.box(6.6, 1.7, .6, x + k * 5.9, .95, wz, '#cdb798'); plain.box(6.9, .3, 1, x + k * 5.9, 1.9, wz, '#4b4a55'); solid(x + k * 5.9, wz, 6.6, .6, 2, false); }
      plain.box(3.6, .35, 1.6, x, 3.4, wz, '#4b4a55'); for (const k of [-1.5, 1.5]) plain.box(.3, 3.2, .3, x + k, 1.7, wz, '#6b3f26');
      const n = pick(['한옥스테이', '전통찻집']); signQuad(SI[n], x, 2.85, wz + b * .5, 0, b, 2.8, .7);
      doors.push({ x, z: wz - b * 2.2, nx: 0, nz: b, px: x, pz: roadPos(Math.round((z + b * 22) / 64) + 3) - b * 4.6, name: n, zone });
      trees.push([cx + a * 3, cz + b * 17]);
    }
    if (t === 'P') {
      road.flat(cx - 2, cz - 21, cx + 2, cz + 21, .15, '#e6cfa8'); road.flat(cx - 21, cz - 2, cx + 21, cz + 2, .15, '#e6cfa8');
      plain.cyl(6, .2, cx + 11, .16, cz + 11, '#5db4c9'); plain.cyl(6.5, .12, cx + 11, .16, cz + 11, '#d9d0c6');
      const gx = cx - 10, gz = cz - 12; plain.cyl(3.4, .4, gx, .3, gz, '#b9a48c'); for (let k = 0; k < 6; k++) plain.cyl(.16, 3, gx + 2.7 * Math.cos(k * PI / 3), 1.9, gz + 2.7 * Math.sin(k * PI / 3), '#b5402f');
      plain.add(new T.ConeGeometry(4.6, 2.2, 6), mat4(gx, 4.5, gz), '#3f5d58'); signQuad(SI['정자 쉼터'], gx, 3.2, gz - 3.2, 0, -1, 2.6, .65);
      doors.push({ x: gx, z: gz - 5, nx: 0, nz: -1, px: gx, pz: roadPos(j) + 4.6, name: '정자 쉼터', zone });
      for (let k = 0; k < 16; k++) { const x = cx - 19 + rnd() * 38, z = cz - 19 + rnd() * 38; if (Math.abs(x - cx) > 4 && Math.abs(z - cz) > 4 && hyp(x - gx, z - gz) > 7 && hyp(x - cx - 11, z - cz - 11) > 8) trees.push([x, z]); }
    }
    if (t === 'R') {
      plain.box(22, 8, 16, cx - 8, 4, cz - 12, '#b9c7cf'); plain.box(22.6, .8, 16.6, cx - 8, 8.2, cz - 12, '#7d2f2c'); solid(cx - 8, cz - 12, 22, 16, 9);
      signQuad(21, cx - 8, 6.3, cz - 20.2, 0, -1, 10, 2.2); door(cx - 8, cz - 20, 0, -1, '물류창고', zone, '#2d5c88'); door(cx - 8, cz - 4, 0, 1, '물류창고 뒷문', zone, '#2d5c88'); doors.pop();
      for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) { const n = 1 + Math.floor(rnd() * 3), x = cx - 15 + a * 9.6, z = cz + 6 + b * 9; for (let k = 0; k < n; k++) { plain.box(8.4, 2.6, 2.6, x, 1.45 + k * 2.65, z, pick(['#d8553f', '#2f7f94', '#e3a63a', '#5b7f55', '#8c4a6e'])); plain.box(.1, 2.3, 2.2, x + 4.22, 1.45 + k * 2.65, z, '#4d4650'); } solid(x, z, 8.4, 2.6, n * 2.6); }
    }
    if (t === 'S') buildStore(scene, plain, cx, cz);
    // 가로등과 가로수
    for (const o of [-16, 5]) { lampPos.push([cx + o, cz - 24, PI], [cx + o + 11, cz + 24, 0], [cx - 24, cz + o, -PI / 2], [cx + 24, cz + o + 11, PI / 2]); }
    for (const o of [-5.5, 16]) { const L = t === 'B' || t === 'T' ? palms : trees; if (t !== 'S') { L.push([cx + o, cz - 23.4], [cx - 23.4, cz + o]); if (t !== 'B') L.push([cx - o, cz + 23.4]); } }
  }
  // 해변, 부두, 항구
  for (let z = -192; z < 200; z += 13) { palms.push([207.5, z + rnd() * 3]); if (rnd() < .6) palms.push([213 + rnd() * 6, z + 6]); }
  for (let k = palms.length - 1; k >= 0; k--) if (palms[k][0] > 199 && (Math.abs(palms[k][1] - 32) < 9 || palms[k][0] > 211 && Math.abs(Math.abs(palms[k][1] - 5) - 85) < 34)) palms.splice(k, 1);
  for (let k = 0; k < 26; k++) { const x = 214 + rnd() * 14, z = -185 + rnd() * 370; if (Math.abs(z - 32) < 14) continue; const c = pick(['#ff6f5e', '#19a7a0', '#ffd166', '#fff']), y = ground(x, z); plain.cyl(.05, 2.4, x, y + 1.2, z, '#fff'); plain.add(new T.ConeGeometry(1.7, .7, 10), mat4(x, y + 2.5, z), c); plain.box(.8, .12, 2, x + 1.5, y + .35, z, '#fff8ea', .2); plain.box(.8, .12, .8, x + 1.5, y + .6, z - 1.2, c, .2, .8); }
  for (const z of [-120, -40, 110]) { plain.box(3.4, .3, 3.4, 219, 2.4, z, '#fff'); plain.box(2.6, 2, 2.6, 219, 3.5, z, pick(PASTEL)); plain.box(3.6, .25, 3.6, 219, 4.7, z, '#ff6f5e'); for (const [a, b] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) plain.cyl(.12, 2.6, 219 + a, 1.2, z + b, '#fff'); solid(219, z, 3, 3, 5, false); }
  plain.box(74, .5, 12, 241, .05, 32, '#b98a63'); plain.box(28, .5, 30, 292, .05, 32, '#b98a63');
  for (let x = 206; x < 278; x += 2) plain.box(.08, .02, 12, x, .31, 32, '#8e6444'); for (let x = 214; x < 304; x += 9) for (const e of [-5, 5]) plain.cyl(.35, 7, x, -3.4, 32 + e, '#7a5639');
  for (const e of [-1, 1]) { plain.box(72, .12, .12, 241.5, 1.3, 32 + e * 5.9, '#fff8ea'); for (let x = 206; x < 278; x += 4) plain.box(.12, 1, .12, x, .8, 32 + e * 5.9, '#fff8ea'); solid(241, 32 + e * 6.1, 72, .3, 1.4, false); plain.box(28, .12, .12, 292, 1.3, 32 + e * 14.8, '#fff8ea'); solid(292, 32 + e * 15, 28, .3, 1.4, false); solid(278, 32 + e * 10.6, .3, 9, 1.4, false); plain.box(.12, .12, 9, 278, 1.3, 32 + e * 10.6, '#fff8ea'); }
  solid(306, 32, .4, 30, 1.4, false); plain.box(.12, .12, 30, 305.9, 1.3, 32, '#fff8ea'); solid(294, 32, 5, 11, 20, false);
  for (const x of [-60, 60, 150]) { plain.box(1.4, 26, 1.4, x - 5, 13, 209, '#e06a45'); plain.box(1.4, 26, 1.4, x + 5, 13, 209, '#e06a45'); plain.box(13, 1.6, 1.6, x, 25, 209, '#e06a45'); plain.box(1.8, 1.8, 34, x, 27, 218, '#e06a45'); plain.box(.15, 14, .15, x, 19, 230, '#444'); solid(x - 5, 209, 1.4, 1.4, 20); solid(x + 5, 209, 1.4, 1.4, 20); }
  plain.box(60, 7, 13, 60, 0, 236, '#8f2f36'); plain.box(60, .4, 13, 60, 3.6, 236, '#d9cfc8'); plain.box(10, 9, 11, 38, 8, 236, '#fff6ea'); for (let k = 0; k < 9; k++) plain.box(4.4, 3 + rnd() * 5, 10, 50 + k * 4.6, 5.5, 236, pick(['#d8553f', '#2f7f94', '#e3a63a', '#5b7f55']));
  // 언덕
  const hill = new T.SphereGeometry(1, 14, 8, 0, PI * 2, 0, PI / 2);
  for (let k = 0; k < 26; k++) { const s = 30 + rnd() * 45, h = 14 + rnd() * 46; const [x, z] = k < 14 ? [-330 + k * 42, -245 - s * .7 - rnd() * 40] : [-245 - s * .7 - rnd() * 40, -300 + (k - 14) * 48]; plain.add(hill, mat4(x, 0, z, 0, rnd() * 6, 0, s, h, s), pick(['#6d9a5c', '#7ba765', '#5f8d62', '#86a96a'])); }
  plain.cyl(3.2, 24, 262, 9, -170, '#fff6ea', 0, 0, 2.1); plain.cyl(2.75, 4, 262, 10, -170, '#ff5a4e'); plain.cyl(2.8, .5, 262, 21.2, -170, '#ff5a4e'); plain.add(new T.ConeGeometry(2.4, 2.6, 12), mat4(262, 25.4, -170), '#ff5a4e'); plain.cyl(1.5, 3, 262, 22.8, -170, '#ffe9a8'); plain.ball(9, 262, -4, -170, '#8f8580', 1.3, .7, 1.3);
  // 점프대
  for (const [x, z, y] of [[216, -80, 0], [216, 90, PI], [-32, -160, PI / 2], [-192, 60, 0], [96, 205, PI / 2]]) {
    const r = { x, z, fx: Math.sin(y), fz: Math.cos(y), l: 9, w: 5, h: 2.1, base: ground(x, z) }; ramps.push(r);
    const P = (f, s, h) => [x + r.fx * f - r.fz * s, h + r.base, z + r.fz * f + r.fx * s];
    plain.quad(P(-4.5, 2.5, .02), P(-4.5, -2.5, .02), P(4.5, -2.5, 2.1), P(4.5, 2.5, 2.1), '#ffb52e').quad(P(4.5, -2.5, 0), P(4.5, 2.5, 0), P(4.5, 2.5, 2.1), P(4.5, -2.5, 2.1), '#c4502f');
    plain.quad(P(-4.5, -2.5, 0), P(4.5, -2.5, 0), P(4.5, -2.5, 2.1), P(-4.5, -2.5, .02), '#e06a3a').quad(P(4.5, 2.5, 0), P(-4.5, 2.5, 0), P(-4.5, 2.5, .02), P(4.5, 2.5, 2.1), '#e06a3a');
    for (const f of [-2, 0, 2]) plain.quad(P(f - .3, 2, .5 + (f + 2) * .233 + .07), P(f - .3, -2, .5 + (f + 2) * .233 + .07), P(f + .3, -2, .64 + (f + 2) * .233 + .07), P(f + .3, 2, .64 + (f + 2) * .233 + .07), '#fff6e2');
  }
  // 숨은 쿠폰 20장
  for (const [x, z] of [[292, 44], [262 - 30, -168], [-10, -140], [-106, -96], [-160, -32], [-96, 32], [-32, 41], [85, 32], [96, 210], [-150, 208], [216, 150], [216, -30], [160, 0], [-203, -100], [-203, 120], [-160, 96], [104, 104], [32, -203], [-160, -160], [203, -196]]) coupons.push({ x, z });
  for (const [i, x, z, y] of [[0, 58.5, -12.8, -PI / 2], [1, 196.6, 70, 0], [2, 196.6, -90, 0], [0, -68.6, 36, 0], [3, -123.4, -30, PI], [1, 100, -68.6, PI / 2], [2, 30, 123.4, -PI / 2], [3, -90, 187.4, -PI / 2], [0, 155, 59.4, -PI / 2], [1, -187.4, -110, PI]]) parkedSpots.push({ i, x, z, yaw: y });

  const lam = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  const add = (b, m, cast = true) => { const o = new T.Mesh(b.geo(), m); o.castShadow = cast; o.receiveShadow = true; o.matrixAutoUpdate = false; scene.add(o); return o; };
  world.fac = {}; for (const k in fac) { world.fac[k] = facade(k); add(fac[k], world.fac[k]); }
  add(plain, lam); add(road, new T.MeshLambertMaterial({ vertexColors: true }), false);
  const st = canvasTex(1024, 2048, (g) => SIGNS.forEach(([s, bg, fg], i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 128; g.fillStyle = bg; g.fillRect(x, y, 512, 128); g.strokeStyle = fg; g.globalAlpha = .55; g.lineWidth = 5; g.strokeRect(x + 9, y + 9, 494, 110); g.globalAlpha = 1;
    g.fillStyle = fg; g.font = '88px "Black Han Sans",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x + 256, y + 68, 460);
  }));
  world.signTex = st; world.signMat = new T.MeshBasicMaterial({ map: st }); add(sign, world.signMat, false);
  buildPlants(scene); buildWheel(scene);
}

function buildStore(scene, plain, cx, cz) {
  const z = cz - 12.5, f = z + 8.5;
  plain.box(40, 9, 17, cx, 4.6, z, '#f3f0ee'); solid(cx, z, 40, 17, 11); plain.box(40.6, 3.4, 17.6, cx, 9, z, '#d81f2a'); plain.box(39, .3, 16, cx, 10.8, z, '#b9b3b3');
  plain.box(36, 5.4, .3, cx, 3, f, '#4f93bd'); for (let k = -4; k <= 4; k++) plain.box(.22, 5.4, .4, cx + k * 4.5, 3, f + .05, '#2b3a44');
  plain.box(9, .3, 2.6, cx, 5.4, f + 1.2, '#fff'); plain.box(3.6, 3.6, .4, cx, 2, f + .08, '#9fd3ea');
  for (let k = 0; k < 6; k++) { plain.box(.14, .04, 9, cx + 4 + k * 3.6, .16, cz + 9, '#fff'); }
  plain.box(1.2, 1.1, 2.6, cx - 7, .7, f + 2.2, '#d81f2a', PI / 2); plain.box(1.3, .1, 2.8, cx - 7, 1.3, f + 2.2, '#fff', PI / 2); solid(cx - 7, f + 2.2, 2.6, 1.2, 1.3, false);
  // 진열 제품
  plain.box(1.5, 2.6, 1.1, cx + 7, 1.7, f + 1, '#c9d1d6'); plain.box(.05, 2.5, 1.12, cx + 7, 1.7, f + 1.01, '#7d8890'); plain.box(1.2, 1.3, 1.1, cx + 9.4, 1, f + 1, '#fff'); plain.add(G.cyl, mat4(cx + 9.4, 1, f + 1.56, PI / 2, 0, 0, .42, .06, .42), '#3a4a55');
  solid(cx + 8.2, f + 1, 4, 1.2, 3, false);
  const tex = canvasTex(2048, 200, (g, w, h) => { g.fillStyle = '#d81f2a'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '165px "Black Han Sans",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('하이마트 전주롯데마트점', w / 2, h / 2 + 8, w - 60); });
  const s = new T.Mesh(new T.PlaneGeometry(30, 2.93), new T.MeshBasicMaterial({ map: tex })); s.position.set(cx, 9, f + .36); scene.add(s);
  for (let k = 0; k < 13; k++) { const a = k / 12; plain.ball(.42, cx - 14 + a * 28, 7.4 - Math.sin(a * PI) * 1.1, f + .8, ['#ff5a4e', '#ffd166', '#19a7a0', '#fff'][k % 4], 1, 1.15, 1); }
}

/* ---------- 식물, 가로등, 부술 수 있는 소품 ---------- */
const props = [];                                    // {kind,inst,i,x,z,r,...}
function instanced(scene, geo, mat, list, cast = true) {
  const m = new T.InstancedMesh(geo, mat, list.length); m.castShadow = cast; m.receiveShadow = false; m.frustumCulled = false;
  list.forEach((q, i) => m.setMatrixAt(i, q)); scene.add(m); return m;
}
function buildPlants(scene) {
  const p = new Batch(); let px = 0;
  for (let k = 0; k < 6; k++) { p.cyl(.24 - k * .018, 1.45, px, .7 + k * 1.35, 0, k % 2 ? '#a57a58' : '#b58a64', 0, -k * .035, .2 - k * .018); px += k * .045; }
  for (let k = 0; k < 11; k++) {
    const a = k / 11 * PI * 2, c = Math.cos(a), s = Math.sin(a), L = 3.6 + (k % 3) * .4; let prev = null;
    for (let q = 0; q <= 5; q++) {
      const t = q / 5, r = t * L, y = 8.2 + Math.sin(t * 2.1) * 1.1 - t * t * 2.4, w = .62 * Math.sin((t * .86 + .1) * PI), P = e => [px + c * r - s * w * e, y - Math.abs(e) * .28, s * r + c * w * e], M = [px + c * r, y, s * r];
      if (prev) { const col = q < 3 ? '#3f9a5a' : '#62b364'; p.quad(prev[0], P(1), M, prev[1], col); p.quad(prev[1], M, P(-1), prev[2], '#358a55'); } prev = [P(1), M, P(-1)];
    }
  }
  p.ball(.2, px + .2, 8, .15, '#7a4a28').ball(.2, px - .15, 7.95, -.2, '#7a4a28');
  const t = new Batch(); t.cyl(.24, 2.6, 0, 1.3, 0, '#7a5540', 0, 0, .15); const ico = new T.IcosahedronGeometry(1, 1);
  for (const [x, y, z, r, c] of [[0, 3.8, 0, 1.6, '#5da355'], [.9, 3.3, .5, 1.1, '#4d9250'], [-.9, 3.4, -.3, 1.15, '#6cb35c'], [.1, 4.8, -.2, 1.05, '#7cc067'], [-.2, 3.2, .95, 1, '#549a52']]) t.add(ico, mat4(x, y, z, 0, r * 5, 0, r, r * .88, r), c);
  const lam = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  const place = L => L.map(([x, z]) => { const s = .85 + rnd() * .35; solid(x, z, .5, .5, 6, false); return mat4(x, ground(x, z) - .05, z, 0, rnd() * 6.3, 0, s, s * (.9 + rnd() * .25), s); });
  instanced(scene, p.geo(), lam, place(palms)); instanced(scene, t.geo(), lam, place(trees));

  const lamp = new Batch(); lamp.cyl(.12, 6.6, 0, 3.3, 0, '#4b5a62', 0, 0, .08).box(.12, .12, 2.6, 0, 6.6, 1.2, '#4b5a62').box(.35, .14, .9, 0, 6.52, 2.4, '#fff2c8').cyl(.22, .5, 0, .25, 0, '#3a474e');
  const bin = new Batch(); bin.cyl(.36, 1, 0, .5, 0, '#2f8f7a').cyl(.4, .12, 0, 1.05, 0, '#1f6a5c');
  const hyd = new Batch(); hyd.cyl(.2, .75, 0, .38, 0, '#e5402f').ball(.21, 0, .78, 0, '#e5402f').cyl(.1, .6, 0, .5, 0, '#ffd166', 0, PI / 2);
  const cone = new Batch(); cone.add(new T.ConeGeometry(.28, .85, 10), mat4(0, .45, 0), '#ff7a2e').box(.6, .06, .6, 0, .03, 0, '#d95a1a').cyl(.17, .14, 0, .45, 0, '#fff');
  const bench = new Batch(); bench.box(2, .1, .5, 0, .5, 0, '#b5713f').box(2, .5, .08, 0, .85, -.24, '#b5713f').box(.1, .5, .5, -.8, .25, 0, '#3a474e').box(.1, .5, .5, .8, .25, 0, '#3a474e');
  const crate = new Batch(); crate.box(.8, .7, .8, 0, .35, 0, '#c99860').box(.82, .1, .2, 0, .5, 0, '#e8d3a8').box(.2, .72, .82, 0, .355, 0, '#e8d3a8');
  const mk = (name, b, list, r, mass) => { const inst = instanced(scene, b.geo(), lam, list.map(([x, z, y]) => mat4(x, ground(x, z), z, 0, y || 0, 0))); list.forEach(([x, z, y], i) => props.push({ kind: name, inst, i, x, z, y0: ground(x, z), yaw: y || 0, r, mass, fly: 0 })); };
  mk('lamp', lamp, lampPos, .25, 3);
  const B = [], H = [], C = [], S = [], K = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const cx = roadPos(i) + 32, cz = roadPos(j) + 32; B.push([cx - 21.8, cz - 24], [cx + 12, cz + 24]); H.push([cx + 23.8, cz - 20]); S.push([cx - 11, cz - 23, PI], [cx + 23, cz + 3, PI / 2]); if ((i + j) % 3 === 0) for (let k = 0; k < 4; k++) C.push([cx - 24.3 + k * 1.3, cz + 22.8]); if ((i * 5 + j) % 4 === 1) for (let k = 0; k < 3; k++) K.push([cx + 18 + k * .9, cz + 22.8]); }
  mk('bin', bin, B, .38, 1); mk('hyd', hyd, H, .25, 1); mk('cone', cone, C, .3, .3); mk('bench', bench, S, .6, 1.4); mk('crate', crate, K, .45, .6);
  // 밤에 켜지는 바닥 불빛
  const gt = canvasTex(128, 128, g => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,214,140,1)'); r.addColorStop(.45, 'rgba(255,180,100,.4)'); r.addColorStop(1, 'rgba(255,160,90,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  world.glowTex = gt; world.glowMat = new T.MeshBasicMaterial({ map: gt, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0, fog: false });
  world.glowMesh = instanced(scene, new T.PlaneGeometry(13, 13).rotateX(-PI / 2), world.glowMat, lampPos.map(([x, z, y]) => mat4(x + Math.sin(y) * 2.4, .2, z + Math.cos(y) * 2.4)), false);
}
function buildWheel(scene) {
  const b = new Batch(), R = 15; const ring = new T.TorusGeometry(R, .22, 6, 40);
  for (const e of [-1.5, 1.5]) { b.add(ring, mat4(0, 0, e), '#fff6ea'); for (let k = 0; k < 12; k++) b.add(G.box, mat4(Math.cos(k * PI / 6) * R / 2, Math.sin(k * PI / 6) * R / 2, e, 0, 0, k * PI / 6, R, .14, .14), '#ff8d7a'); }
  b.cyl(.6, 4, 0, 0, 0, '#ffd166', PI / 2);
  const g = new T.Group(); g.position.set(294, 18.5, 32); g.rotation.y = PI / 2; scene.add(g);
  const lam = new T.MeshLambertMaterial({ vertexColors: true }), spin = new T.Mesh(b.geo(), lam); spin.castShadow = true; g.add(spin);
  const cab = new Batch(); cab.box(2, 1, 1.8, 0, -1.6, 0, '#fff').box(2.2, .2, 2, 0, -.2, 0, '#fff').cyl(.05, 1.6, .8, -.8, .7, '#fff').cyl(.05, 1.6, -.8, -.8, -.7, '#fff');
  const cg = cab.geo(), cabs = []; for (let k = 0; k < 12; k++) { const m = new T.Mesh(cg, new T.MeshLambertMaterial({ color: ['#ff5a4e', '#19a7a0', '#ffd166', '#b06fd0'][k % 4] })); g.add(m); cabs.push(m); }
  const legs = new Batch(); for (const e of [-2.4, 2.4]) for (const s of [-1, 1]) legs.add(G.box, mat4(s * 4.2, -9.2, e, 0, 0, s * .43, .6, 20.2, .5), '#fff6ea'); g.add(new T.Mesh(legs.geo(), lam));
  const pts = []; for (let k = 0; k < 60; k++) for (const e of [-1.8, 1.8]) pts.push(Math.cos(k * PI / 30) * R, Math.sin(k * PI / 30) * R, e);
  const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.Float32BufferAttribute(pts, 3)); const pm = new T.PointsMaterial({ color: '#ffcf6b', size: .7, map: world.glowTex, transparent: true, blending: T.AdditiveBlending, depthWrite: false }); spin.add(new T.Points(pg, pm));
  world.wheel = a => { spin.rotation.z = a; cabs.forEach((c, k) => c.position.set(Math.cos(a + k * PI / 6) * R, Math.sin(a + k * PI / 6) * R, 0)); }; world.wheel(0); world.wheelPts = pm;
}

/* ---------- 하늘, 바다, 시간 ---------- */
const hex = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
// 시각, 하늘 위, 하늘 중간, 지평선, 햇빛색, 햇빛, 환경광, 밤
const SKY = [[0, '#0d1440', '#232a66', '#4a4480', '#93a8ff', .9, 1.0, 1], [5, '#141b4d', '#343475', '#6a4f86', '#93a8ff', .9, 1.0, 1], [6.6, '#5b7fc0', '#f0a9a0', '#ffd2a1', '#ffc08a', 2.0, 1.6, .25], [9, '#3f94dc', '#86c5ee', '#d5ecf0', '#fff1d8', 3.0, 2.0, 0], [15.6, '#3f94dc', '#86c5ee', '#f0e6d4', '#fff0d0', 3.0, 2.0, 0], [17.4, '#4f6fc0', '#f29a9a', '#ffc37d', '#ffb072', 3.0, 1.8, .2], [18.6, '#403a8e', '#e0608a', '#ff9a62', '#ff8a5c', 2.2, 1.6, .65], [19.8, '#1b1d5c', '#5a3a8c', '#c45a8a', '#a99cff', 1.0, 1.25, 1], [21.5, '#0d1440', '#232a66', '#4a4480', '#93a8ff', .9, 1.0, 1], [24, '#0d1440', '#232a66', '#4a4480', '#93a8ff', .9, 1.0, 1]];
const V3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
function buildSky(scene) {
  const u = world.u = { time: { value: 0 }, top: { value: V3() }, mid: { value: V3() }, hor: { value: V3() }, sun: { value: V3(1, .2, .3) }, sunC: { value: V3() }, night: { value: 0 } };
  const head = 'uniform float time,night;uniform vec3 top,mid,hor,sun,sunC;varying vec3 w;', noise = 'float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}';
  const sky = new T.Mesh(new T.SphereGeometry(800, 32, 20), new T.ShaderMaterial({
    uniforms: u, side: T.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: head + noise + `void main(){vec3 d=normalize(w);float y=max(d.y,0.);vec3 c=mix(hor,mid,smoothstep(0.,.22,y));c=mix(c,top,smoothstep(.12,.65,y));
      float s=max(dot(d,normalize(sun)),0.);c+=sunC*(pow(s,8.)*.18+pow(s,60.)*.3)*(1.-night*.8);c=mix(c,mix(vec3(1.,.95,.8),vec3(1.,.72,.5),night),smoothstep(.9975,.9984,s)*step(0.,sun.y+.06));
      vec2 q=d.xz/(y+.12)*1.3+time*.004;float n=ns(q)*.5+ns(q*2.1)*.3+ns(q*4.3)*.2;float k=smoothstep(.52,.78,n)*smoothstep(.02,.2,y);c=mix(c,mix(hor*1.08,mid,.25)+sunC*.12,k*.75);
      vec2 g=floor(d.xz/(y+.3)*130.);c+=step(.9965,h2(g))*night*smoothstep(.1,.4,y)*(1.-k)*.8;gl_FragColor=vec4(c,1.);}` }));
  sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky); world.sky = sky;
  const sea = new T.Mesh(new T.PlaneGeometry(2400, 2400).rotateX(-PI / 2), new T.ShaderMaterial({
    uniforms: u, vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: head + noise + `void main(){vec3 v=normalize(cameraPosition-w);float dist=length(cameraPosition-w);vec2 p=w.xz;float a=1./(1.+dist*.012);
      vec2 g=vec2(cos(p.x*.35+time*1.1)+cos(p.x*.8-p.y*.5+time*1.7)*.7,cos(p.y*.42+time)+cos(p.y*.9+p.x*.4+time*1.4)*.7)*.10+(vec2(ns(p*1.4+time),ns(p*1.4-time+9.))-.5)*.35;g*=a;
      vec3 n=normalize(vec3(g.x,1.,g.y));float f=pow(1.-max(dot(n,v),0.),4.);vec3 r=reflect(-v,n);vec3 sk=mix(hor,mid,smoothstep(0.,.35,r.y));
      vec3 deep=mix(vec3(.05,.42,.52),vec3(.05,.12,.28),night);vec3 shal=mix(vec3(.35,.78,.76),vec3(.12,.25,.42),night);float sh=smoothstep(275.,234.,p.x)*step(p.y,214.);
      vec3 c=mix(mix(deep,shal,sh),sk,clamp(f+.12,0.,1.));float s=max(dot(r,normalize(sun)),0.);c+=sunC*(pow(s,140.)*1.2+pow(s,14.)*.22);
      float fo=smoothstep(.0,1.,sin(p.x*.55+time*.8+ns(p*.15)*6.))*smoothstep(245.,233.,p.x)*step(p.y,214.)*ns(p*2.);c=mix(c,vec3(1.,.96,.92)*(1.-night*.5),fo*.8);
      c=mix(c,hor,smoothstep(180.,620.,dist));gl_FragColor=vec4(c,1.);}` }));
  sea.position.y = -.75; scene.add(sea);
  world.hemi = new T.HemisphereLight('#fff', '#c98', 1.6); scene.add(world.hemi);
  const L = world.sunL = new T.DirectionalLight('#fff', 3); L.castShadow = true; L.shadow.mapSize.setScalar(isTouch ? 1024 : 2048);
  Object.assign(L.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 10, far: 330 }); L.shadow.bias = -.0006; L.shadow.normalBias = .25; scene.add(L, L.target);
  scene.fog = new T.Fog('#ffc', 130, 560);
}
function setTime(scene, h, fx, fz) {
  let k = 0; while (SKY[k + 1][0] < h) k++; const A = SKY[k], B = SKY[k + 1], t = clamp((h - A[0]) / (B[0] - A[0]), 0, 1), mix = i => { const a = hex(A[i]), b = hex(B[i]); return a.map((v, q) => lerp(v, b[q], t)); }, num = i => lerp(A[i], B[i], t);
  const u = world.u, S = T.SRGBColorSpace, a = (h - 6) / 12 * PI, night = num(7);
  u.top.value.set(...mix(1)); u.mid.value.set(...mix(2)); u.hor.value.set(...mix(3)); u.sunC.value.set(...mix(4)); u.night.value = night;
  const up = Math.sin(a); u.sun.value.set(-Math.cos(a), up, .32).normalize();
  scene.fog.color.setRGB(...mix(3), S); world.sunL.color.setRGB(...mix(4), S); world.sunL.intensity = num(5) * clamp(Math.abs(up) * 6, .25, 1);
  world.hemi.color.setRGB(...mix(2).map(v => lerp(v, 1, .5)), S); world.hemi.groundColor.setRGB(...mix(3).map(v => lerp(v, .8, .3) * .72), S); world.hemi.intensity = num(6) * 1.25;
  const d = V3(up > 0 ? -Math.cos(a) : Math.cos(a), Math.max(Math.abs(up), .5), .45).normalize(), s = 124 / L_SIZE; // 그림자 떨림 방지
  const gx = Math.round(fx / s) * s, gz = Math.round(fz / s) * s; world.sunL.target.position.set(gx, 0, gz); world.sunL.position.set(gx + d.x * 160, d.y * 160, gz + d.z * 160);
  world.night = night; if (!world.glowMat) return; for (const k in world.fac) world.fac[k].emissiveIntensity = night * .95; world.glowMat.opacity = night * .55; world.wheelPts.opacity = .25 + night * .75; world.signMat.color.setScalar(lerp(.86, 1.08, night));
}
const L_SIZE = isTouch ? 1024 : 2048;
