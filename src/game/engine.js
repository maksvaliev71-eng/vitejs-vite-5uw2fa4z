/* Правила «Битвы за соты». Чистые функции без экрана: ими пользуется и игра в браузере, и проверка баланса, а позже — сервер для игры онлайн. */
export const ROWS = 13;
const width = (j) => (j % 2 ? 8 : 9);
export const CELLS = [];
const INDEX = new Map();
for (let j = 0; j < ROWS; j++) for (let i = 0; i < width(j); i++) { INDEX.set(`${j}:${i}`, CELLS.length); CELLS.push({ c: CELLS.length, j, i, x: i + (j % 2 ? 0.5 : 0) }); }
export const cellAt = (j, i) => INDEX.get(`${j}:${i}`) ?? -1;
const cube = CELLS.map(({ j, i }) => { const x = i - (j - (j % 2)) / 2; return [x, j, -x - j]; });
const DIST = cube.map((a) => cube.map((b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]))));
export const dist = (a, b) => (a < 0 || b < 0 ? 99 : DIST[a][b]);
export const NEAR = CELLS.map((_, a) => CELLS.filter((c) => DIST[a][c.c] === 1).map((c) => c.c));
const spin = (c) => cellAt(12 - CELLS[c].j, width(CELLS[c].j) - 1 - CELLS[c].i);

const THRONE = { g: cellAt(11, 0), r: cellAt(1, 7) };
const TOWERS = [["g", 4, 0, "top"], ["g", 8, 2, "mid"], ["g", 12, 5, "bot"], ["r", 0, 3, "top"], ["r", 4, 6, "mid"], ["r", 8, 8, "bot"]];
/* Местность: линии, река, лес. Лес проходим, но шаг через него стоит два. */
export const LAND = CELLS.map(({ j, x, c }) => {
  const u = x / 8, v = j / 12;
  if (Math.abs(u - v) < 0.085) return "river";
  const green = v > u, lane = (green ? u < 0.07 || v > 0.95 : v < 0.05 || u > 0.93) || Math.abs(u + v - 1) < 0.075;
  if (lane || dist(c, THRONE.g) <= 1 || dist(c, THRONE.r) <= 1) return "lane";
  const { i } = CELLS[c], k = green ? i * 3 + j : (() => { const o = CELLS[spin(c)]; return o.i * 3 + o.j; })();
  return k % 4 !== 0 ? "wood" : "open";
});
export const sideOf = (c) => (CELLS[c].j / 12 > CELLS[c].x / 8 ? "g" : "r");

/* Приёмы: aim — что выбирает игрок: enemy, ally, cell или self. */
export const HEROES = {
  sword: { name: "Мечник", role: "Керри", hp: 62, dmg: 12, range: 1, move: 3, grow: [9, 3.1], lane: "bot", text: "В начале слабый, ему нужно золото с крипов. К концу игры бьёт сильнее всех.", early: 2, late: 5, control: 1,
    skills: [
      { id: "dash", name: "Рывок", aim: "enemy", range: 4, cd: 3, text: "Прыжок к врагу за 4 соты и удар" },
      { id: "whirl", name: "Вихрь", aim: "self", range: 1, cd: 3, text: "Удар по всем врагам вокруг" },
      { id: "execute", name: "Казнь", aim: "enemy", range: 1, cd: 6, ult: true, text: "Тройной урон одному врагу рядом" }],
    buy: ["blade", "boots", "crown", "charm", "shield"] },
  storm: { name: "Буревестник", role: "Мид", hp: 50, dmg: 10, range: 3, move: 3, grow: [6, 2.2], lane: "mid", text: "Бьёт издалека и быстро исчезает. Рано набирает силу, но сам хрупкий.", early: 4, late: 3, control: 1,
    skills: [
      { id: "bolt", name: "Разряд", aim: "enemy", range: 4, cd: 2, text: "Урон одному врагу за 4 соты" },
      { id: "blink", name: "Прыжок", aim: "cell", range: 4, cd: 4, text: "Переносит на 4 соты, даже через врагов" },
      { id: "storm", name: "Буря", aim: "cell", range: 4, cd: 6, ult: true, text: "Большой урон по соте и всем вокруг неё" }],
    buy: ["charm", "blade", "crown", "boots", "shield"] },
  stone: { name: "Страж", role: "Оффлейн", hp: 92, dmg: 8, range: 1, move: 3, grow: [13, 1.4], lane: "top", text: "Первым входит в драку и останавливает врагов. Его трудно убить.", early: 4, late: 3, control: 5,
    skills: [
      { id: "ram", name: "Таран", aim: "enemy", range: 3, cd: 3, text: "Врывается во врага, тот пропускает ход" },
      { id: "skin", name: "Каменная кожа", short: "Кожа", aim: "self", range: 0, cd: 4, text: "Щит поглощает урон два хода" },
      { id: "quake", name: "Землетрясение", short: "Тряска", aim: "self", range: 2, cd: 6, ult: true, text: "Урон всем за 2 соты, они пропускают ход" }],
    buy: ["shield", "boots", "charm", "crown", "blade"] },
  hunter: { name: "Ловчий", role: "Поддержка 4", hp: 60, dmg: 9, range: 2, move: 3, grow: [8, 1.7], lane: "mid", text: "Ходит по линиям и ловит тех, кто зашёл далеко.", early: 5, late: 2, control: 4,
    skills: [
      { id: "hook", name: "Крюк", aim: "enemy", range: 4, cd: 3, text: "Тянет врага к тебе и бьёт" },
      { id: "ambush", name: "Засада", aim: "self", range: 0, cd: 4, text: "Два хода тебя не видят, следующий удар двойной" },
      { id: "net", name: "Большая облава", short: "Облава", aim: "self", range: 2, cd: 7, ult: true, text: "Все враги за 2 соты пропускают ход" }],
    buy: ["boots", "blade", "charm", "shield", "crown"] },
  healer: { name: "Знахарка", role: "Поддержка 5", hp: 54, dmg: 7, range: 3, move: 3, grow: [8, 1.3], lane: "bot", text: "Лечит союзников и ставит им щиты. Без команды слаба.", early: 3, late: 4, control: 1,
    skills: [
      { id: "heal", name: "Лечение", aim: "ally", range: 4, cd: 2, text: "Лечит себя или союзника за 4 соты" },
      { id: "ward", name: "Оберег", aim: "ally", range: 4, cd: 3, text: "Даёт союзнику щит на два хода" },
      { id: "spring", name: "Живой источник", short: "Источник", aim: "self", range: 3, cd: 6, ult: true, text: "Лечит всех союзников за 3 соты" }],
    buy: ["charm", "shield", "boots", "crown", "blade"] },
};
export const ITEMS = {
  blade: { name: "Клинок", cost: 300, text: "+7 к урону", dmg: 7 },
  shield: { name: "Щит", cost: 300, text: "+35 к здоровью", hp: 35 },
  boots: { name: "Сапоги", cost: 250, text: "+1 сота за ход", move: 1 },
  charm: { name: "Амулет", cost: 350, text: "Приёмы готовы на ход раньше, их сила +25%", power: 0.25 },
  crown: { name: "Венец", cost: 700, text: "+12 к урону и +40 к здоровью", dmg: 12, hp: 40 },
};
export const LEVELS = { easy: { name: "Лёгкий", noise: 40, gold: 0.6 }, normal: { name: "Средний", noise: 9, gold: 1 }, hard: { name: "Сложный", noise: 3, gold: 1.3 } };
export const ULT_LEVEL = 3, MAX_LEVEL = 8, LAST_ROUND = 34, SIEGE = 14;
const NEED = (lvl) => 3 + lvl * 2; // опыта до следующего уровня
export const needXp = NEED;
export const foe = (t) => (t === "g" ? "r" : "g");
const HARD = (u) => u.kind === "tower" || u.kind === "throne";

export function newGame({ hero = "sword", level = "normal", seed = Date.now() % 1e9, auto = false, all = true } = {}) {
  // all — игрок ходит всей пятёркой, me — выбранная сейчас фигура; buy — закупается ли команда сама
  const s = { v: 2, all: all && !auto, buy: all && !auto, rest: 0, seed, level, round: 0, u: [], queue: [], me: auto ? null : `g-${hero}`, winner: null, n: 0, kills: { g: 0, r: 0 }, feed: [] };
  for (const t of ["g", "r"]) {
    s.u.push({ id: `${t}-throne`, kind: "throne", team: t, c: THRONE[t], hp: 150, max: 150, dmg: 14, range: 2 });
    for (const k of Object.keys(HEROES)) {
      const h = HEROES[k];
      s.u.push({ id: `${t}-${k}`, kind: "hero", hero: k, team: t, c: -1, hp: h.hp, max: h.hp, dmg: h.dmg, range: h.range, move: h.move, lvl: 1, xp: 0, gold: 0, earned: 0, items: [], cd: [0, 0, 0], shield: 0, shieldT: 0, stun: 0, hidden: 0, back: 0, k: 0, d: 0, a: 0, dealt: 0, healed: 0, moved: false, acted: false });
    }
  }
  for (const [t, j, i, lane] of TOWERS) s.u.push({ id: `${t}-tower-${lane}`, kind: "tower", team: t, lane, c: cellAt(j, i), hp: 75, max: 75, dmg: 12, range: 2 });
  const start = { stone: [6, 0], storm: [7, 3], hunter: [9, 1], healer: [11, 2], sword: [12, 4] };
  for (const k in start) { const c = cellAt(...start[k]); get(s, `g-${k}`).c = c; get(s, `r-${k}`).c = spin(c); }
  startRound(s, []);
  return s;
}
const rnd = (s) => { s.seed = (s.seed + 0x6d2b79f5) | 0; let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const get = (s, id) => s.u.find((x) => x.id === id);
export const alive = (u) => u.c >= 0 && u.hp > 0;
export const on = (s, c) => s.u.find((x) => x.c === c);
const foes = (s, t) => s.u.filter((x) => x.team !== t && alive(x));
const pals = (s, t) => s.u.filter((x) => x.team === t && alive(x));
const seen = (u) => !u.hidden;
export const power = (u) => (1 + 0.13 * (u.lvl - 1)) * (u.items.includes("charm") ? 1.25 : 1);

/* Куда можно дойти: сквозь своих можно, встать на них нельзя. */
export function reach(s, u, steps = u.move) {
  const cost = new Map([[u.c, 0]]), prev = new Map(), line = [u.c], busy = new Map(s.u.filter(alive).map((x) => [x.c, x]));
  while (line.length) {
    line.sort((a, b) => cost.get(a) - cost.get(b));
    const a = line.shift();
    for (const b of NEAR[a]) {
      const x = busy.get(b);
      if (x && (x.team !== u.team || HARD(x))) continue;
      const w = cost.get(a) + (LAND[b] === "wood" ? 2 : 1);
      if (w <= steps && w < (cost.get(b) ?? 99)) { cost.set(b, w); prev.set(b, a); line.push(b); }
    }
  }
  for (const c of [...cost.keys()]) if (c !== u.c && busy.has(c)) cost.delete(c);
  return { cost, path: (c) => { const p = [c]; while (prev.has(p[0])) p.unshift(prev.get(p[0])); return p; } };
}
/* Расстояние до цели от каждой соты, с учётом леса и стоящих башен. */
const flows = new Map();
function flow(s, goal) {
  const wall = s.u.filter((x) => HARD(x) && alive(x)).map((x) => x.c), key = `${goal}|${wall.join()}`;
  if (flows.has(key)) return flows.get(key);
  const d = CELLS.map(() => 99), line = [goal], block = new Set(wall); d[goal] = 0;
  while (line.length) { line.sort((a, b) => d[a] - d[b]); const a = line.shift(); for (const b of NEAR[a]) { if (block.has(b)) continue; const w = d[a] + (LAND[a] === "wood" ? 2 : 1); if (w < d[b]) { d[b] = w; line.push(b); } } }
  if (flows.size > 400) flows.clear();
  flows.set(key, d); return d;
}
const freeNear = (s, c) => { const busy = new Set(s.u.filter(alive).map((x) => x.c)); return CELLS.map((x) => x.c).filter((x) => !busy.has(x)).sort((a, b) => dist(a, c) - dist(b, c))[0]; };

const xpTo = (s, u, n, ev) => { u.xp += n; while (u.lvl < MAX_LEVEL && u.xp >= NEED(u.lvl)) { u.xp -= NEED(u.lvl); u.lvl++; const [h, d] = HEROES[u.hero].grow; u.max += h; if (alive(u)) u.hp += h; u.dmg += d; ev.push({ t: "level", id: u.id, lvl: u.lvl }); } if (u.lvl >= MAX_LEVEL) u.xp = Math.min(u.xp, NEED(u.lvl)); };
const pay = (s, u, n) => { const v = Math.round(n * (s.me && u.team !== s.u.find((x) => x.id === s.me).team ? LEVELS[s.level].gold : 1)); u.gold += v; u.earned += v; };
const say = (s, text, team) => { s.feed = [...s.feed.slice(-5), { n: ++s.n, round: s.round, text, team }]; };
export const titleOf = (u) => (u.kind === "hero" ? HEROES[u.hero].name : u.kind === "creep" ? "Крипы" : u.kind === "tower" ? "Башня" : "Трон");

/* Башню и трон без своих крипов рядом ломать вдвое дольше; трон закрыт, пока цела каждая из трёх башен. */
export const throneOpen = (s, team) => s.u.some((x) => x.kind === "tower" && x.team === team && x.hp <= 0);
export const covered = (s, tgt) => HARD(tgt) && s.round < SIEGE && !s.u.some((x) => x.kind === "creep" && x.team !== tgt.team && alive(x) && dist(x.c, tgt.c) <= 2);
function harm(s, src, tgt, amount, ev) {
  if (!alive(tgt)) return 0;
  let n = Math.round(amount);
  if (src.hidden) { n *= 2; src.hidden = 0; }
  if (src.kind === "hero" && covered(s, tgt)) n = Math.round(n / 2);
  if (HARD(tgt) && s.round >= SIEGE) n = Math.round(n * 1.4); // осада: строения падают быстрее
  if (tgt.shield > 0) { const a = Math.min(tgt.shield, n); tgt.shield -= a; n -= a; if (!n) { ev.push({ t: "hit", id: tgt.id, from: src.id, n: 0, c: tgt.c }); return 0; } }
  n = Math.min(n, tgt.hp); tgt.hp -= n;
  if (src.kind === "hero") src.dealt += n;
  if (tgt.kind === "hero" && src.kind === "hero") tgt.last = { ...(tgt.last || {}), [src.id]: s.round };
  ev.push({ t: "hit", id: tgt.id, from: src.id, n, c: tgt.c });
  if (tgt.hp <= 0) fall(s, src, tgt, ev);
  return n;
}
function fall(s, src, tgt, ev) {
  const at = tgt.c, team = foe(tgt.team), near = s.u.filter((x) => x.kind === "hero" && x.team === team && alive(x) && dist(x.c, at) <= 4);
  tgt.hp = 0; ev.push({ t: "die", id: tgt.id, from: src.id, c: at });
  if (tgt.kind === "creep") {
    if (src.kind === "hero") pay(s, src, 55);
    near.forEach((h) => xpTo(s, h, near.length > 1 ? 2 : 3, ev));
    s.u = s.u.filter((x) => x !== tgt);
  } else if (tgt.kind === "hero") {
    tgt.c = -1; tgt.d++; tgt.back = 3 + Math.floor(tgt.lvl / 2); tgt.shield = 0; tgt.stun = 0; tgt.hidden = 0; s.kills[team]++;
    if (src.kind === "hero") { src.k++; pay(s, src, 160); }
    const helped = Object.entries(tgt.last || {}).filter(([id, r]) => id !== src.id && s.round - r <= 2).map(([id]) => get(s, id));
    helped.forEach((h) => { h.a++; pay(s, h, 80); }); tgt.last = {};
    near.forEach((h) => xpTo(s, h, 4, ev));
    say(s, src.kind === "hero" ? `${team === "g" ? "Наши" : "Враги"}: ${HEROES[src.hero].name} убивает героя ${HEROES[tgt.hero].name}` : `${tgt.team === "g" ? "Наш" : "Вражеский"} герой ${HEROES[tgt.hero].name} погиб от ${src.kind === "creep" ? "крипов" : src.kind === "tower" ? "башни" : "трона"}`, team);
  } else if (tgt.kind === "tower") {
    tgt.c = -1; s.u.filter((x) => x.kind === "hero" && x.team === team).forEach((h) => pay(s, h, 110));
    say(s, `${team === "g" ? "Наши" : "Враги"} сломали башню: ${{ top: "верхняя", mid: "центральная", bot: "нижняя" }[tgt.lane]} линия`, team);
  } else { s.winner = team; say(s, "Трон сломан", team); }
}
const mend = (s, src, tgt, n, ev) => { const v = Math.min(Math.round(n), Math.round(tgt.max - tgt.hp)); tgt.hp += v; if (src.kind === "hero") src.healed += v; ev.push({ t: "heal", id: tgt.id, n: v, c: tgt.c }); };
const guard = (tgt, n, ev) => { tgt.shield = Math.max(tgt.shield, Math.round(n)); tgt.shieldT = 2; ev.push({ t: "shield", id: tgt.id, n: tgt.shield, c: tgt.c }); };
const stop = (tgt, ev) => { if (HARD(tgt) || !alive(tgt)) return; tgt.stun = 1; ev.push({ t: "stun", id: tgt.id, c: tgt.c }); };

export const canHit = (s, u, tgt, from = u.c) => alive(tgt) && tgt.team !== u.team && seen(tgt) && dist(from, tgt.c) <= u.range && !(tgt.kind === "throne" && !throneOpen(s, tgt.team));
/* Цели приёма k, если стоять на соте from. Для aim "cell" возвращаются соты, для остального — номера фигур. */
export function targets(s, u, k, from = u.c) {
  const sk = HEROES[u.hero].skills[k];
  if (u.cd[k] > 0 || (sk.ult && u.lvl < ULT_LEVEL)) return [];
  const live = s.u.filter((x) => alive(x) && !HARD(x)), stand = (c) => NEAR[c].some((b) => b === from || !on(s, b));
  if (sk.aim === "enemy") return live.filter((x) => x.team !== u.team && seen(x) && dist(from, x.c) <= sk.range && (!["dash", "ram"].includes(sk.id) || stand(x.c))).map((x) => x.id);
  if (sk.aim === "ally") return live.filter((x) => x.team === u.team && x.kind === "hero" && dist(x === u ? from : x.c, from) <= sk.range && (sk.id !== "heal" || x.hp < x.max)).map((x) => x.id);
  if (sk.aim === "cell") return CELLS.map((x) => x.c).filter((c) => dist(from, c) <= sk.range && (sk.id === "blink" ? c !== from && !on(s, c) : live.some((x) => x.team !== u.team && dist(x.c, c) <= 1)));
  if (sk.id === "spring") return live.some((x) => x.team === u.team && x.kind === "hero" && x.hp < x.max && dist(x.c, from) <= sk.range) ? [u.id] : [];
  if (["skin", "ambush"].includes(sk.id)) return [u.id];
  return live.some((x) => x.team !== u.team && dist(x.c, from) <= sk.range) ? [u.id] : [];
}
/* Сота рядом с целью, куда встаёт герой после рывка. */
const landing = (s, u, c) => (dist(u.c, c) === 1 ? u.c : NEAR[c].filter((b) => !on(s, b)).sort((a, b) => dist(a, u.c) - dist(b, u.c))[0]);

function useSkill(s, u, k, aim, ev) {
  const sk = HEROES[u.hero].skills[k], pw = power(u), tgt = typeof aim === "string" ? get(s, aim) : null, around = (c, r) => foes(s, u.team).filter((x) => !HARD(x) && dist(x.c, c) <= r);
  ev.push({ t: "skill", id: u.id, k, name: sk.name, aim: tgt ? tgt.c : typeof aim === "number" ? aim : u.c, r: { whirl: 1, quake: 2, net: 2, spring: 3, storm: 1 }[sk.id] || 0 });
  u.cd[k] = sk.cd - (u.items.includes("charm") ? 1 : 0) + 1;
  const jump = (c) => { ev.push({ t: "move", id: u.id, path: [u.c, c], jump: true }); u.c = c; };
  if (sk.id === "dash" || sk.id === "ram") { const c = landing(s, u, tgt.c); if (c !== u.c && c != null) jump(c); if (sk.id === "dash") harm(s, u, tgt, u.dmg * 1.1, ev); else { harm(s, u, tgt, 9 * pw, ev); stop(tgt, ev); } }
  if (sk.id === "whirl") around(u.c, 1).forEach((x) => harm(s, u, x, u.dmg * 1.15, ev));
  if (sk.id === "execute") harm(s, u, tgt, u.dmg * 3, ev);
  if (sk.id === "bolt") harm(s, u, tgt, 17 * pw, ev);
  if (sk.id === "blink") jump(aim);
  if (sk.id === "storm") around(aim, 1).forEach((x) => harm(s, u, x, 27 * pw, ev));
  if (sk.id === "skin") guard(u, 26 * pw, ev);
  if (sk.id === "quake") around(u.c, 2).forEach((x) => { harm(s, u, x, 13 * pw, ev); stop(x, ev); });
  if (sk.id === "hook") { const c = dist(u.c, tgt.c) === 1 ? tgt.c : NEAR[u.c].filter((b) => !on(s, b)).sort((a, b) => dist(a, tgt.c) - dist(b, tgt.c))[0]; if (c != null && c !== tgt.c) { ev.push({ t: "move", id: tgt.id, path: [tgt.c, c], jump: true }); tgt.c = c; } harm(s, u, tgt, 12 * pw, ev); }
  if (sk.id === "ambush") { u.hidden = 3; ev.push({ t: "hide", id: u.id, c: u.c }); }
  if (sk.id === "net") around(u.c, 2).forEach((x) => { harm(s, u, x, 8 * pw, ev); stop(x, ev); });
  if (sk.id === "heal") mend(s, u, tgt, 21 * pw, ev);
  if (sk.id === "ward") guard(tgt, 18 * pw, ev);
  if (sk.id === "spring") pals(s, u.team).filter((x) => x.kind === "hero" && dist(x.c, u.c) <= 3).forEach((x) => { mend(s, u, x, 28 * pw, ev); guard(x, 8 * pw, ev); });
}
/* Действие героя. Возвращает события для показа или null, если так нельзя. */
export function act(s, id, a) {
  const u = get(s, id), ev = [];
  if (!u || s.winner) return null;
  if (a.type === "buy") { const it = ITEMS[a.item]; if (!it || u.items.includes(a.item) || u.gold < it.cost) return null; u.gold -= it.cost; u.items.push(a.item); u.dmg += it.dmg || 0; u.move += it.move || 0; if (it.hp) { u.max += it.hp; if (alive(u)) u.hp += it.hp; } return [{ t: "buy", id, item: a.item }]; }
  if (!alive(u) || u.stun) return null;
  if (a.type === "move") { if (u.moved) return null; const r = reach(s, u); if (a.to === u.c || !r.cost.has(a.to)) return null; ev.push({ t: "move", id, path: r.path(a.to) }); u.c = a.to; u.moved = true; return ev; }
  if (u.acted) return null;
  if (a.type === "hit") { const x = get(s, a.target); if (!x || !canHit(s, u, x)) return null; u.acted = true; harm(s, u, x, u.dmg, ev); return ev; }
  if (a.type === "skill") { if (!targets(s, u, a.k).includes(a.aim)) return null; u.acted = true; useSkill(s, u, a.k, a.aim, ev); return ev; }
  return null;
}

/* ---- Компьютер ---- */
function laneGoal(s, t, lane) {
  const wave = s.u.filter((x) => x.kind === "creep" && x.team === t && x.lane === lane), tower = get(s, `${foe(t)}-tower-${lane}`), end = alive(tower) ? tower.c : THRONE[foe(t)], f = flow(s, end);
  if (wave.length) return { c: wave.sort((a, b) => f[a.c] - f[b.c])[0].c, left: Math.min(...wave.map((x) => f[x.c])) };
  const own = get(s, `${t}-tower-${lane}`); return { c: alive(own) ? own.c : THRONE[t], left: 30 };
}
function goalOf(s, u) {
  const t = u.team, home = THRONE[t];
  if (u.hp < u.max * 0.32) return { c: home, w: 5, run: true };
  const danger = foes(s, t).filter((x) => !HARD(x) && dist(x.c, home) <= 3);
  if (danger.length && dist(u.c, home) <= 8) return { c: danger[0].c, w: 2.4 };
  const lanes = ["top", "mid", "bot"].map((l) => ({ l, ...laneGoal(s, t, l) }));
  if (s.round < 9) { const g = lanes.find((x) => x.l === HEROES[u.hero].lane); return { c: g.c, w: 2 }; }
  // после восьмого хода команда собирается: керри с поддержкой на одной линии, остальные там, где крипы зашли дальше
  const best = lanes.sort((a, b) => a.left - b.left);
  const g = ["sword", "healer"].includes(u.hero) && best[1].left < 12 ? best[1] : best[0];
  return { c: s.round >= SIEGE ? siege(s, u.team, g) : g.c, w: s.round >= SIEGE ? 2.8 : 2 };
}
const siege = (s, t, g) => { const x = get(s, `${foe(t)}-tower-${g.l}`); return alive(x) ? x.c : THRONE[foe(t)]; };
function options(s, u) {
  const list = [], g = goalOf(s, u), f = flow(s, g.c), r = u.moved ? { cost: new Map([[u.c, 0]]) } : reach(s, u), en = foes(s, u.team), mine = pals(s, u.team), sk = HEROES[u.hero].skills, pw = power(u), base = u.c;
  const worth = (x, n) => { const real = Math.max(0, n - (x.shield || 0)), v = Math.min(real, x.hp), kill = real >= x.hp; if (x.kind === "hero") return v * 1.1 + (kill ? 42 : 0) + (1 - x.hp / x.max) * 6; if (x.kind === "creep") return v * 0.55 + (kill ? 17 : 0); if (x.kind === "tower") return v * (covered(s, x) ? 0.5 : s.round >= SIEGE ? 2.1 : 1.4) + (kill ? 45 : 0); return v * (s.round >= SIEGE ? 3 : 2) + (kill ? 500 : 0); };
  const threat = (c) => { let n = 0; for (const x of en) { const d = dist(c, x.c); if (x.kind === "hero" && !x.stun && d <= x.range + x.move) n += x.dmg * 0.75; else if (x.kind === "creep" && d <= 1 + x.move) n += x.dmg * 0.3; else if (HARD(x) && d <= x.range) n += mine.some((m) => m.kind === "creep" && dist(m.c, x.c) <= x.range) ? x.dmg * 0.35 : x.dmg * 1.5; } const help = mine.filter((m) => m.kind === "hero" && m !== u && dist(m.c, c) <= 3).length; n *= 1 - Math.min(0.4, help * 0.14); const left = u.hp + u.shield - n; return n * (u.hero === "stone" ? 0.32 : 0.5) + (left <= 0 ? 34 : 0); };
  for (const c of r.cost.keys()) {
    const place = -g.w * Math.min(f[c], 40) - threat(c) + (g.run && dist(c, THRONE[u.team]) <= 1 ? 10 : 0), step = c === base ? null : { type: "move", to: c };
    list.push({ step, a: null, v: place });
    if (u.acted) continue;
    u.c = c; // примеряем соту
    for (const x of en) if (canHit(s, u, x)) list.push({ step, a: { type: "hit", target: x.id }, v: place + worth(x, u.dmg * (u.hidden ? 2 : 1)) });
    sk.forEach((q, k) => {
      for (const aim of targets(s, u, k)) {
        const x = typeof aim === "string" ? get(s, aim) : null; let v = 0, at = place; const near = (cc, rr) => en.filter((e) => !HARD(e) && dist(e.c, cc) <= rr), cut = q.ult ? 13 : 3;
        const hero = x?.kind === "hero";
        if (q.id === "dash") { v = worth(x, u.dmg * 1.1) + (hero ? 3 : -3); at -= hero ? 0 : 4; }
        if (q.id === "ram") v = worth(x, 9 * pw) + (hero && !x.stun ? 15 : 0);
        if (q.id === "whirl") v = near(c, 1).reduce((n, e) => n + worth(e, u.dmg * 1.15), 0);
        if (q.id === "execute") v = worth(x, u.dmg * 3);
        if (q.id === "bolt") v = worth(x, 17 * pw);
        if (q.id === "blink") { if (step) continue; at = -g.w * Math.min(f[aim], 40) - threat(aim); v = g.run ? 6 : -7; }
        if (q.id === "storm") v = near(aim, 1).reduce((n, e) => n + worth(e, 27 * pw), 0);
        if (q.id === "skin") v = u.shield ? -5 : Math.min(26, threat(c) * 0.9);
        if (q.id === "quake") v = near(c, 2).reduce((n, e) => n + worth(e, 13 * pw) + (e.kind === "hero" ? 13 : 1), 0);
        if (q.id === "hook") v = worth(x, 12 * pw) + (hero ? 7 : -4);
        if (q.id === "ambush") v = en.some((e) => e.kind === "hero" && dist(e.c, c) <= 6) ? 9 : -5;
        if (q.id === "net") v = near(c, 2).reduce((n, e) => n + worth(e, 8 * pw) + (e.kind === "hero" ? 14 : 1), 0);
        if (q.id === "heal") v = Math.min(21 * pw, x.max - x.hp) * 0.85 + (x.hp < x.max * 0.4 ? 8 : 0);
        if (q.id === "ward") v = x.shield ? -5 : en.some((e) => e.kind === "hero" && dist(e.c, x === u ? c : x.c) <= 4) ? 13 : 1;
        if (q.id === "spring") v = mine.filter((m) => m.kind === "hero" && dist(m === u ? c : m.c, c) <= 3).reduce((n, m) => n + Math.min(28 * pw, m.max - m.hp) * 0.8, 0);
        list.push({ step, a: { type: "skill", k, aim }, v: at + v - cut });
      }
    });
    u.c = base;
  }
  u.c = base;
  return list;
}
/* Лучший ход для героя: им пользуется компьютер и кнопка «Подсказка». */
export function advise(s, id, noise = 0) {
  const u = get(s, id); let best = null;
  for (const o of options(s, u)) { const v = o.v + (noise ? (rnd(s) - 0.5) * noise : 0); if (!best || v > best.v) best = { ...o, v }; }
  return best;
}
function shop(s, u) { for (const k of HEROES[u.hero].buy) { if (u.items.includes(k)) continue; return u.gold >= ITEMS[k].cost ? act(s, u.id, { type: "buy", item: k }) || [] : []; } return []; }
function heroTurn(s, u) {
  const ev = shop(s, u), mine = s.me ? get(s, s.me).team : null, noise = mine && u.team !== mine ? LEVELS[s.level].noise : 9, o = advise(s, u.id, noise);
  if (o?.step) ev.push(...(act(s, u.id, o.step) || []));
  if (o?.a) ev.push(...(act(s, u.id, o.a) || []));
  return ev;
}
function creepTurn(s, u) {
  const ev = [], rank = (x) => ({ creep: 0, tower: 1, throne: 1, hero: 2 }[x.kind]), pick = () => foes(s, u.team).filter((x) => canHit(s, u, x)).sort((a, b) => rank(a) - rank(b) || a.hp - b.hp)[0];
  let x = pick();
  if (!x) {
    const turn = { top: cellAt(0, 0), bot: cellAt(12, 8) }[u.lane];
    if (turn != null && !u.turned && dist(u.c, turn) <= 1) u.turned = true;
    const tower = get(s, `${foe(u.team)}-tower-${u.lane}`), close = foes(s, u.team).filter((e) => e.kind === "creep" && dist(e.c, u.c) <= 3).sort((a, b) => dist(a.c, u.c) - dist(b.c, u.c))[0];
    const goal = close ? close.c : turn != null && !u.turned ? turn : alive(tower) ? tower.c : THRONE[foe(u.team)], f = flow(s, goal), r = reach(s, u);
    const c = [...r.cost.keys()].sort((a, b) => f[a] - f[b] || r.cost.get(a) - r.cost.get(b))[0];
    if (c !== u.c && f[c] < f[u.c]) { ev.push({ t: "move", id: u.id, path: r.path(c) }); u.c = c; }
    x = pick();
  }
  if (x) harm(s, u, x, x.kind === "hero" ? u.dmg * 0.7 : u.dmg, ev);
  return ev;
}
function towerTurn(s, u) {
  const ev = [], x = foes(s, u.team).filter((e) => seen(e) && dist(e.c, u.c) <= u.range).sort((a, b) => (a.kind === "hero") - (b.kind === "hero") || a.hp - b.hp)[0];
  if (x) harm(s, u, x, u.dmg, ev);
  return ev;
}
function startRound(s, ev) {
  s.round++;
  for (const u of s.u.filter((x) => x.kind === "hero")) {
    u.moved = false; u.acted = false; pay(s, u, 14);
    if (s.buy && u.team === "g") ev.push(...shop(s, u));
    if (u.back > 0 && --u.back === 0) { u.c = freeNear(s, THRONE[u.team]); u.hp = u.max; u.cd = u.cd.map((x) => Math.max(0, x - 2)); ev.push({ t: "back", id: u.id, c: u.c }); } else if (alive(u)) { const n = dist(u.c, THRONE[u.team]) <= 1 ? Math.round(u.max * 0.34) : 1; if (u.hp < u.max) u.hp = Math.min(u.max, u.hp + n); }
  }
  if (s.round % 3 === 1) for (const t of ["g", "r"]) for (const lane of ["top", "mid", "bot"]) {
    const g = { top: cellAt(10, 0), mid: cellAt(10, 1), bot: cellAt(12, 1) }[lane], r = spin({ top: cellAt(12, 1), mid: cellAt(10, 1), bot: cellAt(10, 0) }[lane]);
    const k = 1 + s.round * 0.04 + Math.max(0, s.round - 15) * 0.07, u = { id: `${t}-c${++s.n}`, kind: "creep", team: t, lane, c: freeNear(s, t === "g" ? g : r), hp: Math.round(26 * k), dmg: Math.round(8 * k), range: 1, move: 2, stun: 0, shield: 0 };
    u.max = u.hp; s.u.push(u); ev.push({ t: "spawn", id: u.id, c: u.c });
  }
  if (s.round > LAST_ROUND) {
    const sum = (t) => s.u.filter((x) => HARD(x) && x.team === t).reduce((n, x) => n + x.hp / x.max, 0), d = sum("g") - sum("r");
    s.winner = d > 0 || (d === 0 && s.kills.g >= s.kills.r) ? "g" : "r"; s.byTime = true; return;
  }
  // кто ходит первым, чередуется, чтобы ни у одной стороны не было преимущества; игрок всегда открывает ход своей команды
  const side = (t) => { const x = s.u.filter((q) => q.team === t), h = x.filter((q) => q.kind === "hero").sort((a, b) => (b.id === s.me) - (a.id === s.me)); return [...h, ...x.filter((q) => q.kind === "creep"), ...x.filter(HARD)].map((q) => q.id); };
  s.queue = s.round % 2 ? [...side("g"), ...side("r")] : [...side("r"), ...side("g")];
}
const finish = (u) => { if (u.kind !== "hero") return; u.cd = u.cd.map((x) => Math.max(0, x - 1)); if (u.shieldT > 0 && --u.shieldT === 0) u.shield = 0; if (u.hidden > 0) u.hidden--; };
/* Следующий ход в очереди. { wait: true } — ждём игрока. */
export function step(s) {
  if (s.winner) return { over: true, ev: [] };
  const ev = [];
  if (!s.queue.length) { startRound(s, ev); return { ev, round: true }; }
  const u = get(s, s.queue[0]);
  if (!u || !alive(u)) { s.queue.shift(); if (u) finish(u); return { ev, skip: true }; }
  if (u.stun) { u.stun = 0; s.queue.shift(); finish(u); ev.push({ t: "skipped", id: u.id, c: u.c }); return { ev, id: u.id }; }
  if (s.rest !== s.round && (s.all ? u.kind === "hero" && u.team === "g" : u.id === s.me)) { if (!ready(s).includes(s.me)) s.me = u.id; return { wait: true, ev }; }
  s.queue.shift();
  ev.push(...(u.kind === "hero" ? heroTurn(s, u) : u.kind === "creep" ? creepTurn(s, u) : towerTurn(s, u)));
  finish(u);
  return { ev, id: u.id };
}
/* Кем игрок ещё может ходить. Пусто, пока ходят другие. */
export function ready(s) {
  const first = get(s, s.queue[0]);
  if (s.winner || s.rest === s.round || !first || first.kind !== "hero" || first.team !== "g") return [];
  if (!s.all) return s.queue[0] === s.me && alive(first) && !first.stun ? [s.me] : [];
  return s.queue.filter((id) => { const x = get(s, id); return x?.kind === "hero" && x.team === "g" && alive(x) && !x.stun; });
}
export function endTurn(s) { if (!ready(s).includes(s.me)) return; finish(get(s, s.me)); s.queue = s.queue.filter((id) => id !== s.me); s.me = ready(s)[0] || s.me; }
/* Сколько снимет обычный удар: показываем на цели до удара. */
export const hitPreview = (s, u, x) => { let n = Math.round(u.dmg) * (u.hidden ? 2 : 1); if (covered(s, x)) n = Math.round(n / 2); if (HARD(x) && s.round >= SIEGE) n = Math.round(n * 1.4); return n; };
/* Откуда достать врага за один ход: самая дальняя от него сота, до которой хватает шагов. */
export function approach(s, u, x) {
  if (u.moved || u.acted) return null;
  const r = reach(s, u);
  return [...r.cost.keys()].filter((c) => c !== u.c && canHit(s, u, x, c)).sort((a, b) => dist(b, x.c) - dist(a, x.c) || r.cost.get(a) - r.cost.get(b))[0] ?? null;
}
