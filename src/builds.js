/* Оценка сборки: когда куплено, что куплено, нажималось ли, что нужно было против этих врагов.
   Время и выбор сравниваются с покупками других игроков на этом герое (OpenDota, покупки до 30-й минуты).
   Предметы «против врагов» — правила сайта, это подписано на экране. */
import { SKIP_ITEMS } from "./draftBrain.js";

const MIN_COST = 1400;
const mean = (list) => { const x = list.filter((v) => v != null); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null; };
const short = (hero) => String(hero?.name || "").replace("npc_dota_hero_", "");
const mmss = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;

/* rows: { item, time, games }, time — до какой секунды куплено. */
export function timingTable(rows) {
  const out = {};
  (rows || []).forEach((r) => { (out[r.item] ||= []).push({ time: Number(r.time), games: Number(r.games) || 0 }); });
  Object.values(out).forEach((list) => list.sort((a, b) => a.time - b.time));
  return out;
}
/* Доля игроков, купивших предмет позже: 1 — раньше всех, 0 — позже всех. */
export function earlier(list, time) {
  const total = (list || []).reduce((t, x) => t + x.games, 0);
  if (total < 40) return null;
  const at = list.findIndex((x) => x.time >= time);
  if (at < 0) return null; // после 30-й минуты сравнивать не с чем
  const before = list.slice(0, at).reduce((t, x) => t + x.games, 0);
  let seen = 0;
  const typical = list.find((x) => { seen += x.games; return seen >= total / 2; });
  return { share: 1 - (before + list[at].games / 2) / total, minute: Math.round(typical.time / 60), games: total };
}

export function boughtItems(player, catalog) {
  const first = new Map();
  (player.purchase_log || []).forEach((e) => { if (!first.has(e.key)) first.set(e.key, e.time); });
  const list = [...first].map(([key, time]) => ({ key, time, info: catalog[key] })).filter((x) => x.info?.cost >= MIN_COST && !SKIP_ITEMS.test(x.key));
  // часть большого предмета, собранного вскоре, отдельной покупкой не считаем
  return list.filter((x) => !list.some((y) => y !== x && (y.info.components || []).includes(x.key) && y.time - x.time < 600)).sort((a, b) => a.time - b.time);
}

const EVADE = ["phantom_assassin", "windrunner", "brewmaster"];
const HEAL = ["necrolyte", "alchemist", "huskar", "morphling", "life_stealer", "oracle", "dazzle", "omniknight", "warlock", "shredder", "bristleback", "abyssal_underlord"];
const HIDE = ["riki", "bounty_hunter", "clinkz", "weaver", "nyx_assassin"];
const COPIES = ["phantom_lancer", "chaos_knight", "naga_siren", "terrorblade"];
const SELF_IMMUNE = ["life_stealer", "juggernaut"];

/* Чего требовал состав соперника. ok — было, false — не было. */
export function needsOf({ match, me, pos, heroById, catalog }) {
  const players = match.players, player = players[me], mine = player.player_slot < 128, minutes = (match.duration || 0) / 60;
  const foes = players.filter((p) => (p.player_slot < 128) !== mine), team = players.filter((p) => (p.player_slot < 128) === mine);
  const foe = foes.map((p) => heroById(p.hero_id)).filter(Boolean);
  const has = (p, keys) => (p.purchase_log || []).some((e) => keys.includes(e.key));
  const named = (keys) => foe.filter((h) => keys.includes(short(h))).map((h) => h.localized_name);
  const label = (key) => catalog[key]?.dname || key;
  const core = pos <= 3, out = [];
  const damage = Object.entries(player.damage_inflictor || {}), total = damage.reduce((t, [, v]) => t + v, 0);
  const hits = total ? (player.damage_inflictor.null || 0) / total : 0;

  // контроль считаем по секундам, на которые враги реально выводили героев из боя
  const control = foes.filter((p) => (p.stuns || 0) >= 20).sort((a, b) => b.stuns - a.stuns).map((p) => heroById(p.hero_id)).filter(Boolean);
  if (core && control.length >= 2 && minutes >= 25 && !SELF_IMMUNE.includes(short(heroById(player.hero_id)))) {
    out.push({ key: "black_king_bar", ok: has(player, ["black_king_bar", "sphere", "lotus_orb", "aeon_disk", "manta"]), why: `У врагов много контроля: ${control.slice(0, 3).map((h) => h.localized_name).join(", ")}.`, fix: `Нужна защита: ${label("black_king_bar")} или ${label("sphere")}.` });
  }
  const evade = [...named(EVADE), ...foes.filter((p) => has(p, ["butterfly"])).map((p) => heroById(p.hero_id)?.localized_name)].filter(Boolean);
  if (core && hits >= 0.5 && evade.length && minutes >= 30) {
    out.push({ key: "monkey_king_bar", ok: has(player, ["monkey_king_bar", "bloodthorn"]), why: `Удары идут мимо: уклонение есть у ${[...new Set(evade)].join(", ")}.`, fix: `Помогает ${label("monkey_king_bar")}.` });
  }
  const copies = named(COPIES);
  if (core && hits >= 0.5 && copies.length && minutes >= 25) {
    out.push({ key: "mjollnir", ok: has(player, ["maelstrom", "mjollnir", "gungir", "bfury", "radiance", "shivas_guard"]), why: `Враг дерётся копиями: ${copies.join(", ")}.`, fix: `Нужен урон по площади: ${label("bfury")}, ${label("mjollnir")} или ${label("radiance")}.` });
  }
  const heal = named(HEAL);
  if (heal.length >= 2 && minutes >= 20) {
    const ok = team.some((p) => has(p, ["spirit_vessel", "skadi", "shivas_guard"]));
    if (pos >= 3 || ok) out.push({ key: "spirit_vessel", ok, team: true, why: `Враги много лечатся: ${heal.slice(0, 3).join(", ")}.`, fix: `Никто в команде не взял ${label("spirit_vessel")}, ${label("skadi")} или ${label("shivas_guard")}.` });
  }
  const hide = [...named(HIDE), ...foes.filter((p) => has(p, ["invis_sword", "silver_edge"])).map((p) => heroById(p.hero_id)?.localized_name)].filter(Boolean);
  if (pos >= 4 && hide.length) {
    out.push({ key: "dust", ok: team.some((p) => has(p, ["dust", "gem"])), team: true, why: `Враги уходят в невидимость: ${[...new Set(hide)].slice(0, 3).join(", ")}.`, fix: `Никто в команде не взял ${label("dust")}.` });
  }
  return out;
}

const WEIGHTS = { time: 0.35, choice: 0.25, use: 0.2, need: 0.2 };

/* fights — драки игрока: [{ start, owned: [предметы, которые были готовы], used: [нажатые] }].
   popular — ответ itemPopularity: ею оцениваем поздние предметы, которых нет в таблице времени. */
export function rateBuild({ match, me, pos, heroById, catalog, ids, rows, popular, fights }) {
  const player = match.players[me];
  if (!Array.isArray(player?.purchase_log) || !catalog || !pos) return null;
  const table = timingTable(rows), label = (key) => catalog[key]?.dname || key;
  const sum = (list) => list.reduce((t, x) => t + x.games, 0);
  const top = Math.max(0, ...Object.entries(table).filter(([k]) => !SKIP_ITEMS.test(k)).map(([, l]) => sum(l)));
  const late = {};
  ["mid_game_items", "late_game_items"].forEach((part) => Object.entries(popular?.[part] || {}).forEach(([id, n]) => { const key = ids?.[id]; if (key) late[key] = (late[key] || 0) + Number(n); }));
  const lateTop = Math.max(0, ...Object.entries(late).filter(([k]) => !SKIP_ITEMS.test(k) && catalog[k]?.cost >= MIN_COST).map(([, n]) => n));

  const items = boughtItems(player, catalog).map((x) => {
    const when = earlier(table[x.key], x.time);
    const share = Math.max(top >= 100 ? sum(table[x.key] || []) / top : 0, lateTop >= 20 ? (late[x.key] || 0) / lateTop : 0);
    const choice = top >= 100 || lateTop >= 20 ? Math.min(1, share / 0.35) : null;
    const chances = fights.filter((f) => f.owned.includes(x.key)), used = chances.filter((f) => f.used.includes(x.key)).length;
    return { key: x.key, name: label(x.key), time: x.time, clock: mmss(x.time), cost: x.info.cost, early: when?.share ?? null, minute: when?.minute ?? null, choice, chances: chances.length, used };
  });
  if (!items.length) return null;
  const weighted = (get) => { const x = items.filter((i) => get(i) != null), c = x.reduce((t, i) => t + i.cost, 0); return c ? x.reduce((t, i) => t + get(i) * i.cost, 0) / c : null; };
  const pressed = items.filter((i) => i.chances >= 2);
  const needs = needsOf({ match, me, pos, heroById, catalog });
  const parts = {
    time: weighted((i) => i.early), choice: weighted((i) => i.choice),
    use: pressed.length ? mean(pressed.map((i) => Math.min(1, i.used / i.chances / 0.75))) : null, // четверть драк предмет мог перезаряжаться
    need: needs.length ? needs.filter((n) => n.ok).length / needs.length : null,
  };
  if (parts.time == null && parts.choice == null) return { score: null, parts, items, needs, tips: [] };
  let value = 0, weight = 0;
  Object.entries(WEIGHTS).forEach(([k, w]) => { if (parts[k] != null) { value += w * parts[k]; weight += w; } });

  const rare = items.filter((i) => i.choice != null && i.choice < 0.15);
  const tips = [
    ...needs.filter((n) => !n.ok).map((n) => ({ rank: 3, key: n.key, title: n.why, text: n.fix })),
    ...items.filter((i) => i.early != null && i.early < 0.25 && i.time > i.minute * 60).map((i) => ({ rank: 2 + (0.25 - i.early), key: i.key, title: `${i.name} поздно: ${i.clock}`, text: `Обычно его собирают к ${i.minute}-й минуте. Среди купивших до 30-й минуты примерно ${Math.round((1 - i.early) * 10) * 10}% успели раньше.` })),
    ...pressed.filter((i) => i.used / i.chances < 0.5).map((i) => ({ rank: 2.1 + (0.5 - i.used / i.chances), key: i.key, title: `${i.name}: нажат в ${i.used} из ${i.chances} драк`, text: "Предмет был готов, но в бою его не нажали. Часть драк он мог перезаряжаться." })),
    ...(rare.length ? [{ rank: 1, key: rare[0].key, title: `Берут редко: ${rare.slice(0, 3).map((i) => i.name).join(", ")}`, text: "На этом герое это почти не покупают. Если предмет взят под конкретную игру, это не ошибка." }] : []),
  ].sort((a, b) => b.rank - a.rank).slice(0, 4);
  return { score: 1 + 9 * (value / weight), parts, items, needs, tips };
}

/* Сборки по многим матчам на герое: средняя оценка и привычные сроки. saved — короткие записи { s, i: [[key, time, early]] }. */
export function sumBuilds(saved, label) {
  const list = saved.filter((b) => b?.s != null);
  if (list.length < 3) return null;
  const by = {};
  list.forEach((b) => b.i.forEach(([key, time, early, minute]) => { const x = (by[key] ||= { key, name: label(key), times: [], early: [], minute: null }); x.times.push(time); if (early != null) x.early.push(early); if (minute) x.minute = minute; }));
  const items = Object.values(by).filter((x) => x.times.length >= Math.max(2, list.length * 0.15)).sort((a, b) => b.times.length - a.times.length).slice(0, 8)
    .map((x) => ({ key: x.key, name: x.name, games: x.times.length, clock: mmss(mean(x.times)), time: mean(x.times), early: x.early.length >= 2 ? mean(x.early) : null, minute: x.minute })).sort((a, b) => a.time - b.time);
  const part = (k) => mean(list.map((b) => b.p?.[k] ?? null));
  return { games: list.length, score: mean(list.map((b) => b.s)), items, parts: { time: part("time"), choice: part("choice"), use: part("use"), need: part("need") } };
}
export const shortBuild = (b) => (b?.score == null ? null : { s: Math.round(b.score * 10) / 10, p: Object.fromEntries(Object.entries(b.parts).map(([k, v]) => [k, v == null ? null : Math.round(v * 100) / 100])), i: b.items.map((x) => [x.key, x.time, x.early == null ? null : Math.round(x.early * 100) / 100, x.minute]) });
