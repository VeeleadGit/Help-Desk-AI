// A small ray marcher: the robot of the assistant as a real 3D scene, with soft shadows, ambient occlusion and reflections.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
const [,, out, sizeText = '160', aaText = '2', part = 'all'] = process.argv;
// part: `all`, `head`, or a layer of the living robot: `body`, `arm`, `look:<yaw>:<pitch>` (the head as the viewer sees it, in radians)
const LOOK = part.startsWith('look') ? part.split(':').slice(1).map(Number) : undefined;
const HEAD = part === 'head' || !!LOOK;
/** Layers are cut out of the whole robot: `true` while a ray looks for what the layer shows, `false` for shadows and reflections. */
let isLooking = false;
const N = +sizeText, AA = +aaText;
const { sqrt, abs, max, min, sin, cos, hypot, exp, pow } = Math;
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const box = (x, y, z, hx, hy, hz, r) => { const a = abs(x) - hx + r, b = abs(y) - hy + r, c = abs(z) - hz + r; return hypot(max(a, 0), max(b, 0), max(c, 0)) + min(max(a, b, c), 0) - r; };
const cap = (x, y, z, ax, ay, az, bx, by, bz, r) => { const px = x - ax, py = y - ay, pz = z - az, qx = bx - ax, qy = by - ay, qz = bz - az; const h = min(1, max(0, (px * qx + py * qy + pz * qz) / (qx * qx + qy * qy + qz * qz))); return hypot(px - qx * h, py - qy * h, pz - qz * h) - r; };
const ell = (x, y, z, a, b, c) => { const k0 = hypot(x / a, y / b, z / c), k1 = hypot(x / (a * a), y / (b * b), z / (c * c)); return k1 < 1e-9 ? -min(a, b, c) : k0 * (k0 - 1) / k1; };
let mat = 0;
const W = 1, V = 2, E = 3, H = 4, T = 5, D = 6;
function map(x, y, z) {
  let d = 1e9, m = 0; const add = (v, k) => { if (v < d) { d = v; m = k; } };
  const [bx, by, bz] = [x, y, z];
  if (LOOK) [x, y, z] = headSpace(x, y, z);
  if (!isLooking || (part !== 'body' && part !== 'arm')) {
  const hy = y - 0.5;
  add(box(x, hy, z, 1.02, 0.8, 0.8, 0.6), W);
  // visor
  add(box(x, hy + 0.02, z - 0.5, 0.8, 0.53, 0.36, 0.34), V);
  // eyes and smile
  add(cap(x, hy, z, -0.33, 0.02, 0.87, -0.33, 0.16, 0.86, 0.1), E);
  add(cap(x, hy, z, 0.33, 0.02, 0.87, 0.33, 0.16, 0.86, 0.1), E);
  { const sx = x, sy = hy + 0.1, sz = z - 0.87; const a = Math.atan2(sy, sx); const c = max(-2.55, min(-0.6, a > 1.57 ? -2.55 : a)); add(hypot(sx - cos(c) * 0.19, sy - sin(c) * 0.15, sz) - 0.038, E); }
  // headset: band, cups, microphone
  { const r = hypot(x / 1.02, hy / 0.96); add(hypot((r - 1.03) * 0.98, z * 0.8) - 0.085 + (hy < 0.05 ? (0.05 - hy) * 3 : 0), H); }
  for (const s of [-1, 1]) { const ex = (x - s * 1.08), ey = hy; const q = hypot(ey, z); const dx = abs(ex) - 0.17; const dr = q - 0.33; const o = min(max(dx + 0.09, dr + 0.09), 0) + hypot(max(dx + 0.09, 0), max(dr + 0.09, 0)) - 0.09; add(o, H); const dx2 = abs(x - s * 1.24) - 0.05, dr2 = q - 0.2; add(min(max(dx2 + 0.03, dr2 + 0.03), 0) + hypot(max(dx2 + 0.03, 0), max(dr2 + 0.03, 0)) - 0.03, T); }
  add(min(cap(x, hy, z, 1.1, -0.2, 0.1, 0.98, -0.55, 0.55, 0.045), cap(x, hy, z, 0.98, -0.55, 0.55, 0.52, -0.68, 0.86, 0.045)), H);
  add(ell(x - 0.47, hy + 0.69, z - 0.88, 0.13, 0.09, 0.09), T);
  }
  if (part === 'head' || (LOOK && isLooking)) { mat = m; return d; }
  [x, y, z] = [bx, by, bz];
  if (!isLooking || part !== 'arm') {
  // neck, body, arms
  add(cap(x, y, z, 0, -0.5, 0, 0, -0.2, 0, 0.26), D);
  let b = ell(x, y + 1.12, z, 0.78, 0.68, 0.6);
  add(b, W);
  add(ell(x, y + 1.02, z - 0.56, 0.21, 0.21, 0.08), H);
  add(ell(x, y + 1.02, z - 0.62, 0.1, 0.1, 0.06), E);
  add(smin(cap(x, y, z, -0.74, -0.86, 0.05, -1.02, -1.3, 0.2, 0.17), hypot(x + 1.05, y + 1.38, z - 0.24) - 0.2, 0.1), H);
  }
  if (isLooking && part === 'body') { mat = m; return d; }
  add(smin(cap(x, y, z, 0.74, -0.86, 0.05, 1.22, -0.72, 0.2, 0.16), cap(x, y, z, 1.22, -0.72, 0.2, 1.42, -0.32, 0.32, 0.17), 0.12), H);
  add(ell(x - 1.47, y + 0.16, z - 0.36, 0.2, 0.23, 0.17), W);
  mat = m; return d;
}
const COL = { [W]: [0.9, 0.915, 1], [V]: [0.028, 0.03, 0.095], [E]: [0.25, 0.95, 0.88], [H]: [0.235, 0.16, 0.86], [T]: [0.07, 0.72, 0.68], [D]: [0.12, 0.12, 0.24] };
const GLOSS = { [W]: 0.45, [V]: 1, [E]: 0.2, [H]: 0.7, [T]: 0.6, [D]: 0.4 };
const norm = v => { const l = hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const L1 = norm([-0.55, 0.85, 0.75]), L2 = norm([0.9, 0.15, 0.35]), L3 = norm([0.35, 0.5, -0.9]);
// the room: bright from above, a window on the left, violet from the right
const env = r => { const t = r[1] * 0.5 + 0.5; const c = [0.32 + 0.6 * t, 0.33 + 0.6 * t, 0.52 + 0.5 * t]; const w = max(0, dot(r, norm([-0.6, 0.55, 0.6]))); const s = pow(w, 26) * 2.6 + (w > 0.93 ? 0.9 : 0); const p = pow(max(0, dot(r, L2)), 7) * 0.7; return [c[0] + s + p * 0.6, c[1] + s + p * 0.35, c[2] + s + p]; };
const normal = (x, y, z) => { const e = 0.0012; return norm([map(x + e, y, z) - map(x - e, y, z), map(x, y + e, z) - map(x, y - e, z), map(x, y, z + e) - map(x, y, z - e)]); };
const march = (o, d, far) => { let t = 0; for (let i = 0; i < 110; i++) { const v = map(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (v < 0.0008) return t; t += v * 0.9; if (t > far) break; } return -1; };
const shadow = (o, l) => { let k = 1, t = 0.03; for (let i = 0; i < 36; i++) { const v = map(o[0] + l[0] * t, o[1] + l[1] * t, o[2] + l[2] * t); k = min(k, 9 * v / t); t += min(0.22, max(0.02, v)); if (k < 0.01 || t > 4) break; } return max(0, min(1, k)); };
function shade(p, d, depth) {
  const m = mat; if (depth === 0) isLooking = true; const n = normal(...p); isLooking = false; let ao = 0; for (let i = 1; i < 6; i++) { const h = i * 0.075; ao += (h - map(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h)) / (1 << i); } ao = max(0, 1 - 2.3 * ao);
  const o = [p[0] + n[0] * 0.01, p[1] + n[1] * 0.01, p[2] + n[2] * 0.01], c = COL[m];
  if (m === E) return [c[0] * 1.15, c[1] * 1.1, c[2] * 1.1];
  const k1 = max(0, dot(n, L1)) * shadow(o, L1), k2 = max(0, dot(n, L2)), sky = 0.5 + 0.5 * n[1], k3 = pow(max(0, dot(n, L3)), 1.5);
  const light = [1.55 * k1 + 0.34 * k2 + (0.5 * sky + 0.16) * ao + 0.5 * k3, 1.5 * k1 + 0.24 * k2 + (0.52 * sky + 0.16) * ao + 0.38 * k3, 1.42 * k1 + 0.62 * k2 + (0.66 * sky + 0.24) * ao + 0.95 * k3];
  const r = [d[0] - 2 * dot(d, n) * n[0], d[1] - 2 * dot(d, n) * n[1], d[2] - 2 * dot(d, n) * n[2]];
  let e = env(r); if (depth === 0 && (m === V || m === H)) { const t = march(o, r, 4); if (t > 0) { const q = [o[0] + r[0] * t, o[1] + r[1] * t, o[2] + r[2] * t]; map(...q); e = shade(q, r, 1); } }
  const f = GLOSS[m] * (0.05 + 0.95 * pow(1 - max(0, -dot(n, d)), 5)) * (0.5 + 0.5 * ao), h = norm([L1[0] - d[0], L1[1] - d[1], L1[2] - d[2]]), sp = pow(max(0, dot(n, h)), 90) * GLOSS[m] * (m === V ? 0.12 : 1.3) /* a strong shine on the visor would cover the eyes */ * (k1 > 0 ? 1 : 0);
  return [0, 1, 2].map(i => c[i] * light[i] * 0.72 + e[i] * f + sp);
}
const yaw = -0.36, pitch = 0.1, cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch);
const turn = ([x, y, z]) => { const y1 = y * cp + z * sp, z1 = -y * sp + z * cp; return [x * cy + z1 * sy, y1, -x * sy + z1 * cy]; };
const headSpace = (() => {
  if (!LOOK) return undefined;
  const PIVOT = 0.2, [a, b] = LOOK, ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b);
  // back from the room to the viewer, then back from the turned head
  const undo = (x, y, z, c, s, p, q) => { const x1 = x * c - z * s, z1 = x * s + z * c; return [x1, y * p - z1 * q, y * q + z1 * p]; };
  const move = (x, y, z) => { const v = undo(x, y, z, cy, sy, cp, sp); return undo(v[0], v[1], v[2], ca, sa, cb, sb); };
  const X = move(1, 0, 0), Y = move(0, 1, 0), Z = move(0, 0, 1);
  return (x, y, z) => { y -= PIVOT; return [X[0] * x + Y[0] * y + Z[0] * z, X[1] * x + Y[1] * y + Z[1] * z + PIVOT, X[2] * x + Y[2] * y + Z[2] * z]; };
})();
const tone = v => { const a = v * (2.51 * v + 0.03) / (v * (2.43 * v + 0.59) + 0.14); return pow(max(0, min(1, a)), 1 / 2.2); };
const px = Buffer.alloc(N * (N * 4 + 1));
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  let r = 0, g = 0, b = 0, a = 0;
  for (let u = 0; u < AA; u++) for (let v = 0; v < AA; v++) {
    const sx = ((i + (u + 0.5) / AA) / N * 2 - 1) * (HEAD ? 1.42 : 1.98) + (HEAD ? 0 : 0.1), syy = -((j + (v + 0.5) / AA) / N * 2 - 1) * (HEAD ? 1.42 : 1.98) + (HEAD ? 0.47 : -0.13);
    const D0 = norm([sx * 0.128, syy * 0.128, -1]); const o = turn([sx * 0.0 + 0, 0, 0]); const eye = turn([0, 0, 7.8]); const d = turn(D0);
    isLooking = true; const t = march(eye, d, 14); if (t > 0) { const p = [eye[0] + d[0] * t, eye[1] + d[1] * t, eye[2] + d[2] * t]; map(...p); isLooking = false; const c = shade(p, d, 0); r += tone(c[0]); g += tone(c[1]); b += tone(c[2]); a++; }
  }
  const k = j * (N * 4 + 1) + 1 + i * 4; if (a) { px[k] = r / a * 255; px[k + 1] = g / a * 255; px[k + 2] = b / a * 255; px[k + 3] = a / (AA * AA) * 255; }
}
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const b = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([l, b, c]); };
const head = Buffer.alloc(13); head.writeUInt32BE(N, 0); head.writeUInt32BE(N, 4); head[8] = 8; head[9] = 6;
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(px, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
