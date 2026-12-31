/* Правила «Последней соты»: забег на выживание. Без экрана, чтобы баланс можно было проверять на тысячах забегов. */
export const RUN = 480; // секунд до главного босса
export const TIERS = [
  { name: "Тропа", hp: 0.92, dmg: 0.9, gold: 1 }, { name: "Чаща", hp: 1.2, dmg: 1.15, gold: 1.4 }, { name: "Река", hp: 1.42, dmg: 1.3, gold: 1.9 }, { name: "Логово", hp: 1.66, dmg: 1.45, gold: 2.5 }, { name: "Сердце сот", hp: 1.95, dmg: 1.65, gold: 3.3 },
];
/* Приёмы: шестой уровень — «высшая форма», нужна парная сила. */
export const WEAPONS = {
  bolt: { name: "Разряд", pair: "power", up: "Громовой залп", text: ["Молния в ближайшего врага", "+1 молния", "Сильнее удар", "+1 молния, пробивает врага", "+1 молния", "Залп из семи молний насквозь"] },
  chain: { name: "Цепь", pair: "charm", up: "Живая цепь", text: ["Молния прыгает по четырём врагам", "+1 прыжок, сильнее", "+1 прыжок, сильнее", "+1 прыжок, сильнее", "+1 прыжок, сильнее", "Прыгает по 16 врагам"] },
  blades: { name: "Осколки", pair: "boots", up: "Стальной вихрь", text: ["Два осколка кружат вокруг", "+1 осколок", "+1 осколок, шире круг", "+1 осколок", "+1 осколок, сильнее", "Второй круг осколков"] },
  storm: { name: "Буря", pair: "magnet", up: "Гнев неба", text: ["Удар с неба по толпе", "+1 удар", "Шире и сильнее", "+1 удар", "+1 удар, сильнее", "Девять ударов сразу"] },
  frost: { name: "Стужа", pair: "heart", up: "Вечная зима", text: ["Волна холода замедляет всех рядом", "Шире волна", "Сильнее удар", "Шире волна", "Чаще и сильнее", "Замораживает врагов на месте"] },
  ball: { name: "Шар", pair: "armor", up: "Чёрное солнце", text: ["Медленный шар прожигает толпу", "Больше шар", "+1 шар", "Дольше живёт", "Больше и сильнее", "Три огромных шара"] },
};
export const POWERS = {
  power: { name: "Мощь", text: "+12% к урону" }, charm: { name: "Амулет", text: "Приёмы на 8% чаще" }, boots: { name: "Сапоги", text: "+8% к скорости" },
  magnet: { name: "Магнит", text: "Опыт летит к тебе с большего расстояния" }, heart: { name: "Сердце", text: "+20 здоровья и лечение со временем" }, armor: { name: "Броня", text: "Каждый удар слабее на 1" },
};
export const MAX = 5, SLOTS = 4;
/* Постоянные улучшения за золото между забегами. */
export const PERKS = {
  hp: { name: "Здоровье", text: "+10 за уровень", max: 8, cost: 60 }, dmg: { name: "Урон", text: "+5% за уровень", max: 8, cost: 80 }, speed: { name: "Скорость", text: "+3% за уровень", max: 5, cost: 80 },
  gold: { name: "Золото", text: "+10% за уровень", max: 5, cost: 70 }, reroll: { name: "Другие карты", text: "+1 замена за забег", max: 3, cost: 150 }, revive: { name: "Второй шанс", text: "Одно возрождение за забег", max: 1, cost: 700 },
};
export const perkCost = (k, lvl) => Math.round(PERKS[k].cost * (1 + lvl * 0.75));
const FOES = {
  creep: { hp: 9, sp: 45, dmg: 5, r: 13, xp: 1 }, wolf: { hp: 13, sp: 80, dmg: 6, r: 14, xp: 1 }, owl: { hp: 17, sp: 58, dmg: 5, r: 14, xp: 2, shoot: 3.4 }, bull: { hp: 48, sp: 44, dmg: 11, r: 19, xp: 3 }, bear: { hp: 95, sp: 36, dmg: 14, r: 22, xp: 5 },
};
/* Кто приходит и когда: [с какой секунды, враг, вес]. */
const WAVES = [[0, "creep", 10], [40, "wolf", 5], [110, "owl", 2.2], [170, "bull", 3], [270, "bear", 2.4], [300, "wolf", 5], [380, "bear", 2]];
const ELITES = [[90, "wolf", 330, "Вожак волков"], [195, "owl", 680, "Старая сова"], [300, "bull", 1900, "Бешеный бык"], [400, "bear", 3300, "Хозяин леса"]];
export const need = (l) => Math.round(4 + l * 4 + Math.max(0, l - 8) * 7);

export function newRun({ tier = 0, perks = {}, seed = (Math.random() * 1e9) | 0 } = {}) {
  const p = (k) => perks[k] || 0, hp = 100 + p("hp") * 10;
  return {
    seed, tier, t: 0, p: { x: 0, y: 0, hp, max: hp, inv: 0, dir: 1, going: false }, base: { dmg: 1 + p("dmg") * 0.05, speed: 1 + p("speed") * 0.03, gold: (1 + p("gold") * 0.1) * TIERS[tier].gold }, rerolls: 1 + p("reroll"), lives: p("revive"),
    foes: [], shots: [], gems: [], marks: [], balls: [], bullets: [], ev: [], w: { bolt: 1 }, pow: {}, cd: { bolt: 0.3 }, xp: 0, lvl: 1, gold: 0, kills: 0, spawn: 0, elite: 0, boss: null, choice: null, queue: 0, spin: 0, over: false, win: false, hurt: 0, id: 0, dealt: {},
  };
}
const rnd = (s) => { s.seed = (s.seed + 0x6d2b79f5) | 0; let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const P = (s, k) => s.pow[k] || 0;
const dmgK = (s) => s.base.dmg * (1 + P(s, "power") * 0.12), cdK = (s) => 1 - P(s, "charm") * 0.08;
export const speedOf = (s) => 132 * s.base.speed * (1 + P(s, "boots") * 0.08);
const pickR = (s) => 62 + P(s, "magnet") * 30;

/* ---- Карточки ---- */
export function cards(s) {
  const pool = [], gold = [];
  for (const k in WEAPONS) {
    const l = s.w[k] || 0;
    if (l === MAX && P(s, WEAPONS[k].pair)) gold.push({ type: "w", k, lvl: 6 });
    else if (l && l < MAX) pool.push({ type: "w", k, lvl: l + 1, v: 1.25 });
    else if (!l && Object.keys(s.w).length < SLOTS) pool.push({ type: "w", k, lvl: 1, v: 1 });
  }
  for (const k in POWERS) { const l = P(s, k); if (l ? l < MAX : Object.keys(s.pow).length < SLOTS) pool.push({ type: "p", k, lvl: l + 1, v: l ? 1 : 0.9 }); }
  const out = gold.slice(0, 2);
  while (out.length < 3 && pool.length) { let r = rnd(s) * pool.reduce((n, c) => n + c.v, 0), i = 0; while (i < pool.length - 1 && (r -= pool[i].v) > 0) i++; out.push(pool.splice(i, 1)[0]); }
  if (out.length < 3) out.push({ type: "heal" });
  if (out.length < 3) out.push({ type: "gold" });
  return out;
}
export function choose(s, i) {
  const c = s.choice?.cards[i]; if (!c) return;
  if (c.type === "w") { s.w[c.k] = c.lvl; s.cd[c.k] = Math.min(s.cd[c.k] ?? 0.2, 0.2); }
  if (c.type === "p") { s.pow[c.k] = c.lvl; if (c.k === "heart") { s.p.max += 20; s.p.hp += 20; } }
  if (c.type === "heal") s.p.hp = Math.min(s.p.max, s.p.hp + 40);
  if (c.type === "gold") s.gold += 25;
  s.choice = null; s.p.inv = Math.max(s.p.inv, 0.6);
}
export function reroll(s) { if (!s.choice || s.rerolls < 1) return; s.rerolls--; s.choice = { ...s.choice, cards: cards(s) }; }

/* ---- Мир ---- */
function addFoe(s, kind, extra = {}, at) {
  const f = FOES[kind], T = TIERS[s.tier], a = rnd(s) * Math.PI * 2, R = 500 + rnd(s) * 60, k = 1 + (s.t / 60) * 0.42 + Math.pow(s.t / 240, 2) * 0.9;
  const hp = Math.round((extra.hp ?? f.hp * k) * T.hp);
  const e = { id: ++s.id, kind, x: at ? at[0] : s.p.x + Math.cos(a) * R, y: at ? at[1] : s.p.y + Math.sin(a) * R, hp, max: hp, sp: f.sp * (0.9 + rnd(s) * 0.2), dmg: f.dmg * T.dmg * (1 + s.t / 600), r: f.r, xp: f.xp, hit: 0, slow: 0, ice: 0, flash: 0, shoot: f.shoot ? f.shoot * (0.6 + rnd(s)) : 0, blade: 0, kx: 0, ky: 0, ...extra };
  e.hp = hp;
  e.max = e.hp; s.foes.push(e); return e;
}
function strike(s, e, n, src, push = 0, px = s.p.x, py = s.p.y) {
  if (e.hp <= 0) return;
  const crit = rnd(s) < 0.08, v = Math.max(1, Math.round(n * dmgK(s) * (crit ? 2 : 1) * (0.9 + rnd(s) * 0.2)));
  s.dealt[src] = (s.dealt[src] || 0) + Math.min(v, e.hp); e.hp -= v; if (e.flash < -0.14) e.flash = 0.08;
  if (push && !e.elite && !e.boss) { const d = Math.hypot(e.x - px, e.y - py) || 1; e.kx += ((e.x - px) / d) * push; e.ky += ((e.y - py) / d) * push; }
  s.ev.push({ t: "dmg", x: e.x, y: e.y - e.r, n: v, crit });
  if (e.hp <= 0) kill(s, e);
}
function kill(s, e) {
  s.kills++; s.ev.push({ t: "die", x: e.x, y: e.y, r: e.r, big: !!(e.elite || e.boss) });
  if (e.boss) { s.gold += 120 * s.base.gold; s.win = true; s.over = true; s.ev.push({ t: "win" }); return; }
  s.gems.push({ x: e.x, y: e.y, k: e.elite ? "chest" : "xp", n: e.xp, v: 0 });
  if (!e.elite && rnd(s) < 0.035) s.gems.push({ x: e.x + 12, y: e.y, k: "gold", n: 3, v: 0 });
  if (!e.elite && rnd(s) < 0.0045) s.gems.push({ x: e.x - 12, y: e.y, k: "heal", n: 25, v: 0 });
  if (e.elite) s.gold += 20 * s.base.gold;
}
function wound(s, n) {
  if (s.p.inv > 0) return;
  const v = Math.max(1, Math.round(n - P(s, "armor"))); s.p.hp -= v; s.p.inv = 0.28; s.hurt = 0.3; s.ev.push({ t: "hurt", n: v });
  if (s.p.hp <= 0) { if (s.lives > 0) { s.lives--; s.p.hp = s.p.max * 0.6; s.p.inv = 2.5; s.ev.push({ t: "revive" }); for (const e of s.foes) if (!e.boss) { const d = Math.hypot(e.x - s.p.x, e.y - s.p.y) || 1; if (d < 260) { e.kx += ((e.x - s.p.x) / d) * 900; e.ky += ((e.y - s.p.y) / d) * 900; } } } else { s.p.hp = 0; s.over = true; s.ev.push({ t: "lose" }); } }
}
const near = (s, n, R = 420) => s.foes.filter((e) => e.hp > 0).map((e) => [e, (e.x - s.p.x) ** 2 + (e.y - s.p.y) ** 2]).filter((x) => x[1] < R * R).sort((a, b) => a[1] - b[1]).slice(0, n).map((x) => x[0]);

function weapons(s, dt) {
  const p = s.p, fire = (k, every, go) => { const l = s.w[k]; if (!l) return; s.cd[k] = (s.cd[k] ?? 0) - dt; if (s.cd[k] <= 0) { s.cd[k] = go(l) === false ? 0.15 : every(l) * cdK(s); } };
  fire("bolt", () => 0.8, (l) => {
    const n = [0, 1, 2, 2, 3, 4, 7][l], list = near(s, n, 360); if (!list.length) return false;
    for (let i = 0; i < n; i++) { const e = list[i % list.length], a = Math.atan2(e.y - p.y, e.x - p.x) + (i >= list.length ? (i - list.length / 2) * 0.16 : 0); s.shots.push({ x: p.x, y: p.y - 14, vx: Math.cos(a) * 430, vy: Math.sin(a) * 430, dmg: [0, 12, 13, 19, 22, 27, 38][l], hp: l >= 6 ? 4 : l >= 4 ? 2 : 1, life: 0.95, seen: [] }); }
    s.ev.push({ t: "shoot" });
  });
  fire("chain", () => 1.9, (l) => {
    let cur = near(s, 1, 300)[0]; if (!cur) return false;
    const pts = [[p.x, p.y - 20]], done = new Set(), jumps = l === 6 ? 16 : 3 + l;
    for (let i = 0; i < jumps && cur; i++) { pts.push([cur.x, cur.y - 6]); done.add(cur); const at = cur; strike(s, cur, [0, 18, 23, 29, 36, 45, 68][l], "chain"); cur = null; let best = 150 * 150; for (const e of s.foes) { if (e.hp <= 0 || done.has(e)) continue; const d = (e.x - at.x) ** 2 + (e.y - at.y) ** 2; if (d < best) { best = d; cur = e; } } }
    s.ev.push({ t: "chain", pts });
  });
  if (s.w.blades) {
    const l = s.w.blades; s.spin += dt * 3.1;
    for (const e of s.foes) e.blade -= dt;
    for (const [bx, by] of bladesAt(s)) for (const e of s.foes) if (e.blade <= 0 && e.hp > 0 && (e.x - bx) ** 2 + (e.y - by) ** 2 < (e.r + 13) ** 2) { e.blade = 0.42; strike(s, e, [0, 15, 18, 23, 28, 36, 50][l], "blades", 110); }
  }
  fire("storm", () => 2.7, (l) => {
    const list = near(s, 40, 330); if (!list.length) return false;
    for (let i = 0; i < [0, 1, 2, 2, 3, 4, 9][l]; i++) { const e = list[Math.floor(rnd(s) * list.length)]; s.marks.push({ x: e.x, y: e.y, r: l >= 3 ? 66 : 54, t: 0.38 + i * 0.07, dmg: [0, 26, 30, 42, 48, 60, 82][l], mine: true }); }
  });
  fire("frost", (l) => (l >= 5 ? 3.2 : 4), (l) => {
    const r = [0, 100, 122, 124, 148, 152, 190][l]; if (!near(s, 1, r).length) return false;
    for (const e of s.foes) if (e.hp > 0 && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < (r + e.r) ** 2) { e.slow = 2.2; if (l === 6 && !e.boss) e.ice = e.elite ? 0.5 : 1.3; strike(s, e, [0, 17, 21, 32, 38, 50, 72][l], "frost", 60); }
    s.ev.push({ t: "nova", x: p.x, y: p.y, r });
  });
  fire("ball", () => 3.6, (l) => {
    const e = near(s, 1, 420)[0], a = e ? Math.atan2(e.y - p.y, e.x - p.x) : rnd(s) * 6.28, n = l === 6 ? 3 : l >= 3 ? 2 : 1;
    for (let i = 0; i < n; i++) { const b = a + (i - (n - 1) / 2) * 0.7; s.balls.push({ x: p.x, y: p.y - 10, vx: Math.cos(b) * 78, vy: Math.sin(b) * 78, r: [0, 30, 37, 38, 40, 48, 66][l], life: l >= 4 ? 4.6 : 3.4, tick: 0, dmg: [0, 9, 11, 12, 15, 19, 27][l] }); }
  });
}
export function bladesAt(s) { const l = s.w.blades; if (!l) return []; const n = Math.min(6, l + 1), R = l >= 3 ? 82 : 68, out = []; for (let i = 0; i < n; i++) { const a = s.spin + (i / n) * 6.283; out.push([s.p.x + Math.cos(a) * R, s.p.y + Math.sin(a) * R, a]); } if (l === 6) for (let i = 0; i < 8; i++) { const a = -s.spin * 0.8 + (i / 8) * 6.283; out.push([s.p.x + Math.cos(a) * 142, s.p.y + Math.sin(a) * 142, a]); } return out; }

function bossMind(s, b, dt) {
  b.think -= dt;
  if (b.dash > 0) { b.dash -= dt; b.x += b.dx * dt; b.y += b.dy * dt; return; }
  if (b.think > 0) return;
  const T = TIERS[s.tier], fury = b.hp < b.max * 0.5, act = b.turn++ % 4; b.think = fury ? 1.9 : 2.6;
  if (act === 0) { for (let i = 0; i < (fury ? 5 : 3); i++) { const a = rnd(s) * 6.28, d = i ? 60 + rnd(s) * 130 : 0; s.marks.push({ x: s.p.x + Math.cos(a) * d, y: s.p.y + Math.sin(a) * d, r: 74, t: 1 + i * 0.18, full: 1 + i * 0.18, dmg: 22 * T.dmg }); } }
  if (act === 1) { const n = fury ? 20 : 14; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + b.turn; s.bullets.push({ x: b.x, y: b.y - 20, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, dmg: 11 * T.dmg, life: 5 }); } }
  if (act === 2) { const d = Math.hypot(s.p.x - b.x, s.p.y - b.y) || 1; b.dx = ((s.p.x - b.x) / d) * 330; b.dy = ((s.p.y - b.y) / d) * 330; b.wait = 0.75; b.next = Math.min(1.2, (d + 90) / 330); s.ev.push({ t: "aim", x: b.x, y: b.y, a: Math.atan2(b.dy, b.dx), len: b.next * 330 }); }
  if (act === 3) for (let i = 0; i < (fury ? 12 : 8); i++) { const a = (i / 8) * 6.28; addFoe(s, i % 3 ? "creep" : "wolf", {}, [b.x + Math.cos(a) * 70, b.y + Math.sin(a) * 70]); }
}

/* Один шаг. mx, my — куда идёт игрок, длина от 0 до 1. */
export function tick(s, dt, mx = 0, my = 0) {
  s.ev.length = 0;
  if (s.over || s.choice) return;
  const p = s.p, m = Math.hypot(mx, my), v = speedOf(s);
  s.t += dt; s.gold += dt * 0.3 * s.base.gold; p.inv -= dt; s.hurt -= dt; p.going = m > 0.12;
  if (p.going) { const k = v / Math.max(1, m); p.x += mx * k * dt; p.y += my * k * dt; if (Math.abs(mx) > 0.15) p.dir = Math.sign(mx); }
  if (P(s, "heart")) p.hp = Math.min(p.max, p.hp + P(s, "heart") * 0.22 * dt);
  // волны
  if (!s.boss) {
    const want = Math.min(190, 9 + s.t * 0.34 + Math.sin(s.t / 13) * 7);
    s.spawn -= dt;
    if (s.spawn <= 0) { s.spawn = 0.22; const list = WAVES.filter((w) => s.t >= w[0]); let k = Math.min(1 + Math.floor(s.t / 90), Math.ceil(want - s.foes.length)); while (k-- > 0) { let r = rnd(s) * list.reduce((n, w) => n + w[2], 0), i = 0; while (i < list.length - 1 && (r -= list[i][2]) > 0) i++; addFoe(s, list[i][1]); } }
    const el = ELITES[s.elite];
    if (el && s.t >= el[0]) { s.elite++; const f = FOES[el[1]]; addFoe(s, el[1], { hp: el[2], elite: true, name: el[3], r: f.r * 1.9, dmg: f.dmg * 1.7 * TIERS[s.tier].dmg, sp: Math.min(70, f.sp * 1.1), xp: 10 }); s.ev.push({ t: "elite", name: el[3] }); }
    if (s.t >= RUN) { s.foes = s.foes.filter((e) => e.elite || Math.hypot(e.x - p.x, e.y - p.y) < 300).slice(0, 40); s.boss = addFoe(s, "bear", { hp: 9500, boss: true, kind: "boss", name: "Каменный владыка", r: 48, dmg: 24 * TIERS[s.tier].dmg, sp: 52, think: 2, turn: 0, dash: 0, wait: 0 }, [p.x, p.y - 420]); s.ev.push({ t: "boss" }); }
  }
  // враги: идут к герою и расталкивают друг друга
  const grid = new Map(), G = 44;
  for (const e of s.foes) { const k = Math.floor(e.x / G) * 5003 + Math.floor(e.y / G), c = grid.get(k); if (c) c.push(e); else grid.set(k, [e]); }
  for (const e of s.foes) {
    if (e.hp <= 0) continue;
    e.flash -= dt; e.hit -= dt; e.slow -= dt; e.ice -= dt;
    let dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    if (d > 780 && !e.boss) { const a = rnd(s) * 6.283; e.x = p.x + Math.cos(a) * 520; e.y = p.y + Math.sin(a) * 520; continue; }
    if (e.boss && e.wait > 0) { e.wait -= dt; if (e.wait <= 0) e.dash = e.next; } else if (e.boss) bossMind(s, e, dt);
    if (e.ice <= 0 && !(e.boss && (e.dash > 0 || e.wait > 0))) {
      let sp = e.sp * (e.slow > 0 ? (e.boss ? 0.8 : 0.55) : 1);
      if (e.shoot > 0 && !e.elite && d < 190) sp *= -0.35;
      e.x += (dx / d) * sp * dt; e.y += (dy / d) * sp * dt;
      const gx = Math.floor(e.x / G), gy = Math.floor(e.y / G);
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const c = grid.get((gx + a) * 5003 + gy + b); if (c) for (const o of c) { if (o === e) continue; const ox = e.x - o.x, oy = e.y - o.y, q = ox * ox + oy * oy, R = (e.r + o.r) * 0.82; if (q < R * R && q > 0.01) { const l = Math.sqrt(q), z = ((R - l) / l) * (e.boss || e.elite ? 0.03 : 0.22); e.x += ox * z; e.y += oy * z; } } }
    }
    e.x += e.kx * dt; e.y += e.ky * dt; e.kx *= 1 - 7 * dt; e.ky *= 1 - 7 * dt;
    if (e.shoot > 0) { e.shoot -= dt; if (e.shoot <= 0.01) { e.shoot = e.elite ? 1.5 : 3.4; if (d < 400) for (let i = e.elite ? -1 : 0; i <= (e.elite ? 1 : 0); i++) { const a = Math.atan2(dy, dx) + i * 0.3; s.bullets.push({ x: e.x, y: e.y - 6, vx: Math.cos(a) * 135, vy: Math.sin(a) * 135, dmg: e.dmg * 1.3, life: 4 }); } } }
    dx = p.x - e.x; dy = p.y - e.y;
    if (e.hit <= 0 && dx * dx + dy * dy < (e.r + 12) ** 2) { e.hit = 0.7; wound(s, e.dmg); if (s.over) return; }
  }
  weapons(s, dt);
  for (const b of s.shots) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; for (const e of s.foes) if (e.hp > 0 && !b.seen.includes(e.id) && (e.x - b.x) ** 2 + (e.y - b.y) ** 2 < (e.r + 7) ** 2) { b.seen.push(e.id); strike(s, e, b.dmg, "bolt", 70, b.x - b.vx, b.y - b.vy); if (--b.hp <= 0) { b.life = 0; break; } } }
  for (const b of s.balls) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; b.tick -= dt; if (b.tick <= 0) { b.tick = 0.25; for (const e of s.foes) if (e.hp > 0 && (e.x - b.x) ** 2 + (e.y - b.y) ** 2 < (e.r + b.r) ** 2) strike(s, e, b.dmg, "ball"); } }
  for (const k of s.marks) { k.t -= dt; if (k.t <= 0 && !k.done) { k.done = true; s.ev.push({ t: "blast", x: k.x, y: k.y, r: k.r, mine: k.mine }); if (k.mine) { for (const e of s.foes) if (e.hp > 0 && (e.x - k.x) ** 2 + (e.y - k.y) ** 2 < (e.r + k.r) ** 2) strike(s, e, k.dmg, "storm", 90, k.x, k.y); } else if ((p.x - k.x) ** 2 + (p.y - k.y) ** 2 < k.r * k.r) wound(s, k.dmg); } }
  for (const b of s.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; if ((p.x - b.x) ** 2 + (p.y - 8 - b.y) ** 2 < 15 * 15) { b.life = 0; wound(s, b.dmg); } }
  if (s.over && !s.win) return;
  const R = pickR(s);
  for (const g of s.gems) { const dx = p.x - g.x, dy = p.y - g.y, d = Math.hypot(dx, dy); if (d < R || g.v) { g.v = Math.min(520, g.v + 900 * dt); g.x += (dx / (d || 1)) * g.v * dt; g.y += (dy / (d || 1)) * g.v * dt; } if (d < 20) { g.done = true; if (g.k === "xp") s.xp += g.n; if (g.k === "gold") s.gold += g.n * s.base.gold; if (g.k === "heal") p.hp = Math.min(p.max, p.hp + g.n); if (g.k === "chest") { s.queue++; s.chest = (s.chest || 0) + 1; } s.ev.push({ t: "pick", k: g.k }); } }
  if (s.gems.length > 260) { const far = s.gems.filter((g) => g.k === "xp" && !g.v); far.slice(0, s.gems.length - 260).forEach((g, i) => { const to = far[far.length - 1 - i]; if (to && to !== g) { to.n += g.n; g.done = true; } }); }
  s.foes = s.foes.filter((e) => e.hp > 0); s.shots = s.shots.filter((b) => b.life > 0); s.balls = s.balls.filter((b) => b.life > 0); s.marks = s.marks.filter((k) => !k.done); s.bullets = s.bullets.filter((b) => b.life > 0); s.gems = s.gems.filter((g) => !g.done);
  while (s.xp >= need(s.lvl)) { s.xp -= need(s.lvl); s.lvl++; s.queue++; }
  if (s.queue > 0 && !s.over) { s.queue--; const chest = s.chest > 0; if (chest) s.chest--; s.choice = { chest, cards: cards(s) }; s.ev.push({ t: "level" }); }
}
/* Простой игрок-компьютер: обходит толпу и подбирает опыт. Нужен для проверки баланса. */
export function bot(s) {
  const p = s.p; let x = 0, y = 0;
  for (const e of s.foes) { const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy); if (d < 150) { const w = (150 - d) / 150 / (d || 1) * (e.boss || e.elite ? 5 : 1); x += dx * w; y += dy * w; } }
  for (const b of s.bullets) { const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy); if (d < 80) { x += (-b.vy / 130) * 0.8; y += (b.vx / 130) * 0.8; } }
  for (const k of s.marks) if (!k.mine) { const dx = p.x - k.x || 1, dy = p.y - k.y, d = Math.hypot(dx, dy); if (d < k.r + 20) { x += (dx / d) * 4; y += (dy / d) * 4; } }
  let best = null, bd = 1e9; for (const g of s.gems) { const d = Math.hypot(g.x - p.x, g.y - p.y) / (g.k === "xp" ? 1 : 3); if (d < bd) { bd = d; best = g; } }
  if (best) { const d = Math.hypot(best.x - p.x, best.y - p.y) || 1; x += ((best.x - p.x) / d) * 0.75; y += ((best.y - p.y) / d) * 0.75; }
  const l = Math.hypot(x, y); return l > 0.05 ? [x / Math.max(1, l), y / Math.max(1, l)] : [0, 0];
}
