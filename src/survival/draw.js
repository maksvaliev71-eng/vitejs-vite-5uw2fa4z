/* Рисует кадр «Последней соты» на холсте. Состояние игры здесь не меняется. */
import { bladesAt } from "./engine.js";
const HX = [[0, -1], [0.866, -0.5], [0.866, 0.5], [0, 1], [-0.866, 0.5], [-0.866, -0.5]];
export const FACES = { wolf: "/game/s/wolf.svg", owl: "/game/s/owl.svg", bull: "/game/s/bull.svg", bear: "/game/s/bear.svg", boss: "/game/s/boss.svg" };
export const SKINS = { storm: { name: "Обычный", price: 0 }, "storm-ice": { name: "Лёд", price: 400 }, "storm-lava": { name: "Лава", price: 900 }, "storm-star": { name: "Звездочёт", price: 2000 } };
const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
const poly = (g, pts, fill) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); };
/* Картинка нужного размера плюс её белая копия для вспышки при ударе. */
function stamp(img, w, h, k) { const a = canvas(w * k, h * k), g = a.getContext("2d"); if (img) g.drawImage(img, 0, 0, a.width, a.height); const b = canvas(a.width, a.height), q = b.getContext("2d"); q.drawImage(a, 0, 0); q.globalCompositeOperation = "source-in"; q.fillStyle = "#fff"; q.fillRect(0, 0, b.width, b.height); return { a, b, w, h }; }
function creepArt(k) { const c = canvas(34 * k, 36 * k), g = c.getContext("2d"); g.scale(k, k); [[9, 26, 20, 6], [25, 25, 21, 6], [17, 32, 27, 7.5]].forEach(([x, y, h, w]) => { poly(g, [[x - w, y - w * 0.4], [x, y - h], [x, y + 3]], "#FFC9CC"); poly(g, [[x + w, y - w * 0.4], [x, y - h], [x, y + 3]], "#C43E4C"); g.fillStyle = "#0B0F14"; g.fillRect(x - 3.4, y - 8, 2.2, 3); g.fillRect(x + 1.4, y - 8, 2.2, 3); }); return c; }
function groundTile(k) {
  const R = 34, w = R * 1.732, h = R * 3, cols = 4, rows = 3, c = canvas(w * cols * k, h * rows * k), g = c.getContext("2d"); g.scale(c.width / (w * cols), c.height / (h * rows));
  g.fillStyle = "#071712"; g.fillRect(0, 0, w * cols, h * rows);
  const tone = ["#0F3A2D", "#114233", "#0D3428", "#134A39", "#0F3E30"];
  for (let j = -1; j <= rows * 2; j++) for (let i = -1; i <= cols; i++) { const jj = (j + rows * 2) % (rows * 2), ii = (i + cols) % cols, x = i * w + (j & 1 ? w / 2 : 0) + w / 2, y = j * R * 1.5 + R; poly(g, HX.map(([a, b]) => [x + a * (R - 1.5), y + b * (R - 1.5) + 3]), "#061210"); poly(g, HX.map(([a, b]) => [x + a * (R - 1.5), y + b * (R - 1.5)]), tone[(ii * 3 + jj * 2) % 5]); }
  return { c, w: w * cols, h: h * rows };
}
export async function loadArt(skin, k) {
  const [hero, ...rest] = await Promise.all([load(`/game/s/${skin}.svg`), ...Object.values(FACES).map(load)]), kinds = Object.keys(FACES), size = { wolf: [38, 36], owl: [36, 34], bull: [50, 47], bear: [58, 55], boss: [150, 187] };
  const foe = {}; kinds.forEach((n, i) => { foe[n] = stamp(rest[i], ...size[n], k); foe[`${n}!`] = n === "boss" ? foe[n] : stamp(rest[i], size[n][0] * 1.9, size[n][1] * 1.9, k); });
  foe.creep = stamp(creepArt(k), 34, 36, k);
  return { hero: stamp(hero, 62, 77, k), foe, ground: groundTile(Math.min(k, 2)) };
}
export const newFx = () => ({ bits: [], nums: [], arcs: [], rings: [], shake: 0, red: 0, aim: null });
export function feed(fx, ev, calm) {
  for (const e of ev) {
    if (e.t === "dmg" && fx.nums.length < 46) fx.nums.push({ x: e.x + (Math.random() - 0.5) * 12, y: e.y, n: e.n, t: 0, crit: e.crit });
    if (e.t === "die") for (let i = 0, n = e.big ? 34 : fx.bits.length > 160 ? 2 : 5; i < n; i++) { const a = Math.random() * 6.28, v = 40 + Math.random() * (e.big ? 260 : 110); fx.bits.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, r: 2 + Math.random() * (e.big ? 7 : 4), a: Math.random() * 6, t: 0, c: Math.random() < 0.5 ? "#F06B75" : "#FFC9CC" }); }
    if (e.t === "chain") fx.arcs.push({ pts: e.pts, t: 0 });
    if (e.t === "nova") fx.rings.push({ x: e.x, y: e.y, r: e.r, t: 0, c: "#A9E6FF" });
    if (e.t === "blast") { fx.rings.push({ x: e.x, y: e.y, r: e.r, t: 0, c: e.mine ? "#FFE9A6" : "#F06B75", bolt: e.mine }); if (!e.mine && !calm) fx.shake = 0.25; }
    if (e.t === "hurt") { fx.red = 0.35; if (!calm) fx.shake = 0.18; }
    if (e.t === "aim") fx.aim = { ...e, left: 0.75 };
    if (e.t === "revive") fx.rings.push({ x: 0, y: 0, r: 260, t: 0, c: "#35D399", me: true });
    if (e.t === "die" && e.big && !calm) fx.shake = 0.4;
  }
}
const hexPath = (g, x, y, r, sq = 1) => { g.beginPath(); HX.forEach(([a, b], i) => (i ? g.lineTo(x + a * r, y + b * r * sq) : g.moveTo(x + a * r, y + b * r * sq))); g.closePath(); };
const zig = (g, ax, ay, bx, by, n = 5, amp = 9) => { g.moveTo(ax, ay); for (let i = 1; i < n; i++) { const t = i / n; g.lineTo(ax + (bx - ax) * t + (Math.random() - 0.5) * amp * 2, ay + (by - ay) * t + (Math.random() - 0.5) * amp * 2); } g.lineTo(bx, by); };

export function draw(g, s, art, fx, view, dt) {
  const { W, H, k } = view, p = s.p; let sx = 0, sy = 0;
  if (fx.shake > 0) { fx.shake -= dt; sx = (Math.random() - 0.5) * 24 * fx.shake; sy = (Math.random() - 0.5) * 24 * fx.shake; }
  const ox = W / 2 - p.x + sx, oy = H * 0.5 - p.y + sy, seen = (x, y, r) => x + ox > -r && x + ox < W + r && y + oy > -r && y + oy < H + r;
  g.setTransform(k, 0, 0, k, 0, 0); g.imageSmoothingEnabled = true;
  const T = art.ground; for (let x = (((ox % T.w) + T.w) % T.w) - T.w; x < W; x += T.w) for (let y = (((oy % T.h) + T.h) % T.h) - T.h; y < H; y += T.h) g.drawImage(T.c, x, y, T.w + 0.5, T.h + 0.5);
  g.translate(ox, oy);
  // кристаллы на земле, чтобы было видно движение
  const Q = 170, x0 = Math.floor((-ox - 40) / Q), y0 = Math.floor((-oy - 40) / Q);
  for (let a = x0; a <= x0 + W / Q + 2; a++) for (let b = y0; b <= y0 + H / Q + 2; b++) { const h = Math.abs(Math.imul(a * 73856093 ^ b * 19349663, 2654435761)) >>> 0; if (h % 5 > 2) continue; const x = a * Q + (h >> 4) % 130, y = b * Q + (h >> 12) % 130, z = 10 + (h >> 6) % 12; for (const [d, q] of [[-7, 0.7], [7, 0.8], [0, 1.2]]) { poly(g, [[x + d - 5, y], [x + d, y - z * q * 1.6], [x + d, y + 4]], "#1B6B50"); poly(g, [[x + d + 5, y], [x + d, y - z * q * 1.6], [x + d, y + 4]], "#0B3024"); } }
  // предупреждения об ударах
  for (const m of s.marks) { if (m.mine) continue; const q = 1 - m.t / (m.full || 1); g.globalAlpha = 0.28; g.fillStyle = "#F06B75"; g.beginPath(); g.arc(m.x, m.y, m.r * Math.min(1, Math.max(0, q)), 0, 7); g.fill(); g.globalAlpha = 0.95; g.strokeStyle = "#FF9AA3"; g.lineWidth = 3; g.beginPath(); g.arc(m.x, m.y, m.r, 0, 7); g.stroke(); g.globalAlpha = 1; }
  if (fx.aim) { fx.aim.left -= dt; const { x, y, a, len, left } = fx.aim; if (left <= 0) fx.aim = null; else { g.save(); g.translate(x, y); g.rotate(a); g.globalAlpha = 0.35; g.fillStyle = "#F06B75"; g.fillRect(0, -46, len, 92); g.restore(); g.globalAlpha = 1; } }
  // опыт, золото, сундуки
  for (const m of s.gems) {
    if (!seen(m.x, m.y, 20)) continue;
    const y = m.y + Math.sin(s.t * 4 + m.x) * 2;
    if (m.k === "xp") { const r = m.n >= 5 ? 7 : m.n >= 3 ? 6 : 4.6, c = m.n >= 5 ? ["#E3C6FF", "#8A5CD0"] : m.n >= 2 ? ["#BFF0FF", "#2F93BD"] : ["#CFFFE9", "#1FA978"]; poly(g, [[m.x - r, y], [m.x, y - r * 1.5], [m.x, y + r * 1.2]], c[0]); poly(g, [[m.x + r, y], [m.x, y - r * 1.5], [m.x, y + r * 1.2]], c[1]); }
    else if (m.k === "gold") { hexPath(g, m.x, y, 7.5); g.fillStyle = "#E9C46A"; g.fill(); hexPath(g, m.x, y, 4); g.fillStyle = "#8A6420"; g.fill(); }
    else if (m.k === "heal") { g.fillStyle = "#fff"; g.fillRect(m.x - 9, y - 9, 18, 18); g.fillStyle = "#F06B75"; g.fillRect(m.x - 6.5, y - 2.2, 13, 4.4); g.fillRect(m.x - 2.2, y - 6.5, 4.4, 13); }
    else { g.globalAlpha = 0.3 + Math.sin(s.t * 6) * 0.1; hexPath(g, m.x, y, 30); g.fillStyle = "#E9C46A"; g.fill(); g.globalAlpha = 1; poly(g, [[m.x - 15, y - 4], [m.x + 15, y - 4], [m.x + 13, y + 12], [m.x - 13, y + 12]], "#8A6420"); poly(g, [[m.x - 15, y - 4], [m.x - 10, y - 14], [m.x + 10, y - 14], [m.x + 15, y - 4]], "#E9C46A"); g.fillStyle = "#FFF4DC"; g.fillRect(m.x - 3, y - 6, 6, 7); }
  }
  // шары под фигурами
  for (const b of s.balls) { const r = b.r * (1 + Math.sin(s.t * 14) * 0.05); g.globalAlpha = Math.min(1, b.life * 2) * 0.35; g.fillStyle = "#B98AD0"; g.beginPath(); g.arc(b.x, b.y, r, 0, 7); g.fill(); g.globalAlpha = Math.min(1, b.life * 2); hexPath(g, b.x, b.y, r * 0.62); g.fillStyle = "#4A2F86"; g.fill(); hexPath(g, b.x, b.y, r * 0.34); g.fillStyle = "#E2D4FF"; g.fill(); g.globalAlpha = 1; }
  // фигуры по глубине
  const list = s.foes.filter((e) => seen(e.x, e.y, 90)); list.push(p); list.sort((a, b) => a.y - b.y);
  g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); for (const e of list) { const r = e === p ? 15 : e.r; g.moveTo(e.x + r, e.y + r * 0.7); g.ellipse(e.x, e.y + r * 0.7, r, r * 0.42, 0, 0, 7); } g.fill();
  for (const e of list) {
    if (e === p) {
      if (p.inv > 0.3 && Math.floor(s.t * 14) % 2) g.globalAlpha = 0.45;
      const A = art.hero, bob = p.going ? Math.abs(Math.sin(s.t * 11)) * 4 : Math.sin(s.t * 3) * 1.5;
      g.save(); g.translate(p.x, p.y + 14 - bob); g.scale(p.dir < 0 ? -1 : 1, 1); if (p.going) g.rotate(0.06); g.drawImage(s.hurt > 0.2 ? A.b : A.a, -A.w / 2, -A.h * 0.88, A.w, A.h); g.restore(); g.globalAlpha = 1; continue;
    }
    const A = art.foe[e.elite ? `${e.kind}!` : e.kind], hop = e.ice > 0 ? 0 : Math.abs(Math.sin(s.t * (5 + e.sp * 0.06) + e.id)) * (e.boss ? 3 : 4), y = e.y - A.h * (e.boss ? 0.78 : 0.6) - hop;
    if (e.elite) { g.globalAlpha = 0.4; hexPath(g, e.x, e.y + e.r * 0.6, e.r * 1.5, 0.45); g.strokeStyle = "#E9C46A"; g.lineWidth = 3; g.stroke(); g.globalAlpha = 1; }
    g.drawImage(A.a, e.x - A.w / 2, y, A.w, A.h); if (e.flash > 0 && e.ice <= 0) { g.globalAlpha = e.boss || e.elite ? 0.35 : 0.85; g.drawImage(A.b, e.x - A.w / 2, y, A.w, A.h); g.globalAlpha = 1; }
    if (e.ice > 0 || e.slow > 0) { g.globalAlpha = e.ice > 0 ? 0.6 : 0.28; hexPath(g, e.x, e.y - 2, e.r * 1.15); g.fillStyle = "#A9E6FF"; g.fill(); g.globalAlpha = 1; }
    if (e.elite) { g.fillStyle = "#05080B"; g.fillRect(e.x - 30, y - 9, 60, 6); g.fillStyle = "#E9C46A"; g.fillRect(e.x - 29, y - 8, 58 * Math.max(0, e.hp / e.max), 4); }
  }
  // полоска здоровья героя
  g.fillStyle = "#05080B"; g.fillRect(p.x - 23, p.y + 20, 46, 7); g.fillStyle = p.hp < p.max * 0.3 ? "#F06B75" : "#35D399"; g.fillRect(p.x - 22, p.y + 21, 44 * Math.max(0, p.hp / p.max), 5);
  for (const [x, y, a] of bladesAt(s)) { g.save(); g.translate(x, y - 4); g.rotate(a + 1.57); poly(g, [[-6, 0], [0, -17], [0, 11]], "#E2FFF4"); poly(g, [[6, 0], [0, -17], [0, 11]], "#35D399"); g.restore(); }
  g.lineCap = "round"; g.strokeStyle = "#FFF2B0"; g.lineWidth = 5; g.beginPath(); for (const b of s.shots) { g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * 0.045, b.y - b.vy * 0.045); } g.stroke(); g.strokeStyle = "#E9C46A"; g.lineWidth = 2; g.stroke();
  for (const b of s.bullets) { g.beginPath(); g.arc(b.x, b.y, 8, 0, 7); g.fillStyle = "#7A1622"; g.fill(); g.beginPath(); g.arc(b.x, b.y, 5, 0, 7); g.fillStyle = "#FFC9CC"; g.fill(); }
  // вспышки
  for (const a of fx.arcs) { a.t += dt; g.globalAlpha = Math.max(0, 1 - a.t / 0.22); g.beginPath(); for (let i = 1; i < a.pts.length; i++) zig(g, ...a.pts[i - 1], ...a.pts[i]); g.strokeStyle = "#7FCDEE"; g.lineWidth = 6; g.stroke(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); } fx.arcs = fx.arcs.filter((a) => a.t < 0.22);
  for (const r of fx.rings) { r.t += dt; const q = Math.min(1, r.t / 0.32), x = r.me ? p.x : r.x, y = r.me ? p.y : r.y; g.globalAlpha = 1 - q; g.strokeStyle = r.c; g.lineWidth = 7 * (1 - q) + 1; g.beginPath(); g.arc(x, y, r.r * (0.35 + 0.65 * q), 0, 7); g.stroke(); g.globalAlpha = (1 - q) * 0.3; g.fillStyle = r.c; g.fill(); if (r.bolt) { g.globalAlpha = 1 - q; g.beginPath(); zig(g, x + 14, y - 230, x, y, 7, 13); g.strokeStyle = "#FFE9A6"; g.lineWidth = 6; g.stroke(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke(); } } fx.rings = fx.rings.filter((r) => r.t < 0.32); g.globalAlpha = 1;
  for (const b of fx.bits) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 260 * dt; g.globalAlpha = Math.max(0, 1 - b.t / 0.6); g.fillStyle = b.c; g.beginPath(); for (let i = 0; i < 3; i++) { const a = b.a + b.t * 8 + i * 2.1; if (i) g.lineTo(b.x + Math.cos(a) * b.r, b.y + Math.sin(a) * b.r); else g.moveTo(b.x + Math.cos(a) * b.r, b.y + Math.sin(a) * b.r); } g.fill(); } fx.bits = fx.bits.filter((b) => b.t < 0.6);
  g.textAlign = "center"; g.lineJoin = "round"; for (const n of fx.nums) { n.t += dt; g.globalAlpha = Math.max(0, 1 - n.t / 0.6); g.font = `900 ${n.crit ? 25 : 17}px "Sofia Sans Extra Condensed",Sofia,Impact,sans-serif`; g.lineWidth = 3; g.strokeStyle = "#05080B"; const y = n.y - 10 - n.t * 34; g.strokeText(n.n, n.x, y); g.fillStyle = n.crit ? "#E9C46A" : "#fff"; g.fillText(n.n, n.x, y); } fx.nums = fx.nums.filter((n) => n.t < 0.6); g.globalAlpha = 1;
  // где вожак, босс или сундук, если их не видно
  g.setTransform(k, 0, 0, k, 0, 0);
  for (const [x, y, c] of [...s.foes.filter((e) => e.elite || e.boss).map((e) => [e.x, e.y, "#F06B75"]), ...s.gems.filter((m) => m.k === "chest").map((m) => [m.x, m.y, "#E9C46A"])]) { const X = x + ox, Y = y + oy; if (X > 0 && X < W && Y > 60 && Y < H) continue; const a = Math.atan2(Y - H / 2, X - W / 2), m = Math.min((W / 2 - 20) / Math.abs(Math.cos(a) || 0.001), (H / 2 - 96) / Math.abs(Math.sin(a) || 0.001)); g.save(); g.translate(W / 2 + Math.cos(a) * m, H / 2 + Math.sin(a) * m); g.rotate(a); poly(g, [[13, 0], [-8, -10], [-3, 0], [-8, 10]], c); g.restore(); }
  fx.red = Math.max(0, fx.red - dt); const low = p.hp < p.max * 0.3 ? 0.16 + Math.sin(s.t * 6) * 0.06 : 0, r = Math.max(low, fx.red); if (r > 0) { g.globalAlpha = r; g.strokeStyle = "#F06B75"; g.lineWidth = 26; g.strokeRect(0, 0, W, H); g.globalAlpha = 1; }
}
