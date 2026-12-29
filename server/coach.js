// Готовит материал для ИИ-разбора одного игрока и проверяет ответ.
// Все цифры считаем сами. ИИ получает пронумерованные факты и правила, ссылается на них, а checkAnswer сверяет ответ.
import { deathTimes } from "../src/learn.js";
import { judgeFight, readFight, tradesOf } from "../src/fights.js";
import { boughtItems, needsOf } from "../src/builds.js";
import { positionsFrom } from "../src/positions.js";
import { MEDALS, heroCard, patchLines, pickPrinciples } from "./knowledge.js";
import { medalOf } from "./base.js";

const POS = { 1: "керри", 2: "мид", 3: "оффлейн", 4: "поддержка 4", 5: "поддержка 5" };
const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
const middle = (list) => { const x = list.filter((v) => v != null).sort((a, b) => a - b); return x.length ? x[Math.floor((x.length - 1) / 2)] : null; };
const NEED = { black_king_bar: "need_dispel", monkey_king_bar: "need_accuracy", spirit_vessel: "need_antiheal", dust: "need_detect", mjollnir: "need_area" };
const PRESS = ["black_king_bar", "blink", "glimmer_cape", "force_staff", "sheepstick", "lotus_orb", "mekansm", "guardian_greaves", "pipe", "crimson_guard", "shivas_guard", "satanic", "manta", "orchid", "bloodthorn", "solar_crest", "cyclone", "heavens_halberd", "nullifier"];

/* Обычные показатели: на этом герое и позиции, а при нехватке матчей на позиции в целом. */
export function normOf(db, { hero, pos, medal = null, pro = false }) {
  if (!db) return null;
  const range = pro ? "m.kind = 'pro'" : `m.kind = 'rank' AND m.rank BETWEEN ${medal === 8 ? 41 : medal * 5 + 1} AND ${medal === 8 ? 41 : medal * 5 + 5}`;
  const read = (own) => db.prepare(`SELECT p.*, m.duration FROM plays p JOIN matches m USING (match_id) WHERE ${range} AND p.pos = ? ${own ? "AND p.hero = ?" : ""} ORDER BY m.start DESC LIMIT 400`).all(...(own ? [pos, hero] : [pos]));
  let rows = read(true), scope = "hero";
  if (rows.length < 12) { rows = read(false); scope = "pos"; }
  if (rows.length < 30 && scope === "pos") return null;
  const per = (f) => middle(rows.map((r) => f(r, r.duration / 60)));
  return { scope, games: rows.length, lh10: per((r) => r.lh10), gold10: per((r) => r.gold10), gpm: per((r) => r.gpm), deaths10: per((r, m) => (r.deaths / m) * 10), part: per((r) => r.part), wards10: per((r, m) => ((r.obs + r.sen) / m) * 10) };
}

/* ref: { heroes, items, abilities, heroAbilities, patchnotes }. medal — ранг игрока 1–8, если известен. */
export function buildPacket(match, me, { ref, db = null, medal = null }) {
  const p = match.players[me], byId = (id) => ref.heroes.find((h) => h.id === id), hero = byId(p.hero_id);
  if (!hero || !Array.isArray(p.purchase_log) || !Array.isArray(match.radiant_gold_adv)) return null;
  const mine = p.player_slot < 128, sign = mine ? 1 : -1, minutes = match.duration / 60, won = mine === Boolean(match.radiant_win);
  const positions = positionsFrom(match), pos = positions[me] || 3, support = pos >= 4;
  const nameOf = (i) => byId(match.players[i].hero_id)?.localized_name || "?", npcOf = (i) => byId(match.players[i].hero_id)?.name;
  const itemName = (key) => ref.items?.[key]?.dname || key.replace(/_/g, " "), abilityName = (key) => ref.abilities?.[key]?.dname || null;
  const side = match.players.map((x, i) => ({ x, i })).filter(({ x }) => (x.player_slot < 128) === mine);
  const level = medal || medalOf(p.rank_tier ? (p.rank_tier >= 80 ? 41 : Math.floor(p.rank_tier / 10) * 5 + (p.rank_tier % 10)) : null);
  const facts = [], situations = [];
  const fact = (text, kind = "match") => { facts.push({ id: `F${facts.length + 1}`, kind, text }); };
  const see = (key, weight) => { const old = situations.find((s) => s.key === key); if (old) old.weight = Math.max(old.weight, weight); else situations.push({ key, weight }); };

  /* --- итог и темп --- */
  const teamKills = side.reduce((t, { x }) => t + (x.kills || 0), 0), part = teamKills ? (p.kills + p.assists) / teamKills : null;
  fact(`${won ? "Победа" : "Поражение"} за ${Math.round(minutes)} мин. ${hero.localized_name}, ${POS[pos]}: ${p.kills} убийств, ${p.deaths} смертей, ${p.assists} помощи.`);
  fact(`Золото в минуту ${p.gold_per_min}, опыт в минуту ${p.xp_per_min}, крипов ${p.last_hits}${p.lh_t?.[10] != null ? `, из них к 10-й минуте ${p.lh_t[10]}` : ""}.`);
  if (part != null) { fact(`Участие в убийствах команды ${Math.round(part * 100)}%.`); if (teamKills >= 12 && part < (pos === 1 ? 0.3 : 0.4)) see("low_part", 5); }
  const adv = match.radiant_gold_adv.map((g) => g * sign), at = (m) => adv[Math.min(adv.length - 1, m)];
  const best = Math.max(...adv), worst = Math.min(...adv);
  fact(`Перевес команды по золоту: на 10-й минуте ${Math.round(at(10) || 0)}, на 20-й ${Math.round(at(20) || 0)}${minutes > 32 ? `, на 30-й ${Math.round(at(30) || 0)}` : ""}.${best >= 1000 ? ` Лучший момент ${Math.round(best)} на ${adv.indexOf(best)}-й минуте.` : " Заметного преимущества у вас не было."}${worst <= -1000 ? ` Худший ${Math.round(worst)} на ${adv.indexOf(worst)}-й.` : ""}`);
  if (!won && best >= 8000) see("throw", 9);
  if (best >= 5000) see("ahead", 3);
  if (worst <= -5000) see("behind", 4);

  /* --- линия --- */
  const foeLane = match.players.map((x, i) => i).filter((i) => (match.players[i].player_slot < 128) !== mine && positions[i] === (pos === 1 ? 3 : pos === 3 ? 1 : pos));
  const rival = foeLane[0];
  if (rival != null && p.gold_t?.[10] != null && match.players[rival].gold_t?.[10] != null) {
    const gap = p.gold_t[10] - match.players[rival].gold_t[10];
    fact(`К 10-й минуте у тебя ${p.gold_t[10]} золота, у ${nameOf(rival)} (${POS[positions[rival]]} врага) ${match.players[rival].gold_t[10]}, разница ${gap > 0 ? "+" : ""}${gap}.`);
    if (!support && gap < -700) see("lane", 6); if (!support && gap > 700) see("won_lane", 3);
  }

  /* --- смерти --- */
  const fights = (match.teamfights || []).map((tf) => ({ tf, f: readFight(match, tf, npcOf) }));
  const deaths = deathTimes(match, hero.name), trades = tradesOf(match, npcOf)[me] || [];
  const solo = deaths.filter((t) => !fights.some(({ tf }) => t >= tf.start - 10 && t <= tf.end + 5)), early = deaths.filter((t) => t <= 600);
  if (deaths.length) fact(`Смерти по времени: ${deaths.map(clock).join(", ")}. Вне больших драк ${solo.length}.`);
  if (p.deaths - trades.length >= Math.max(6, minutes / (support ? 4 : 5))) see("deaths", 8);
  if (solo.length >= 3) see("solo", 7);
  if (early.length >= 2) see("early", 6);
  if (deaths.some((t) => t > 2400)) see("late", 3);
  if (trades.length) { fact(`Удачных разменов: ${trades.length} (${trades.map((t) => clock(t.start)).join(", ")}). Такие смерти окупились.`); see("trade", 2); }

  /* --- драки --- */
  const owned = (time) => PRESS.filter((key) => (p.purchase_log || []).some((e) => e.key === key && e.time < time - 10));
  let first = 0, absentLost = 0, noBkb = 0; const unused = {};
  const judged = fights.map(({ tf, f }) => {
    const row = tf.players?.[me] || {}, used = Object.keys(row.item_uses || {}), missed = owned(tf.start).filter((key) => !used.includes(key));
    const us = mine ? f.radiant : f.dire, took = us.all.find((r) => r.i === me)?.took;
    const j = judgeFight(f, me, nameOf, { missedItems: took ? missed : [], skills: [], itemName, abilityName });
    const swing = f.swing * sign, died = (row.deaths || 0) > 0, traded = trades.some((t) => t.start === tf.start);
    if (took) missed.forEach((key) => { unused[key] = (unused[key] || 0) + 1; });
    if (died && f.deaths[0]?.victim === me && !traded) first += 1;
    if (!took && swing < -500) absentLost += 1;
    if (died && missed.includes("black_king_bar")) noBkb += 1;
    return { tf, j, swing, took, died };
  });
  const count = judged.filter((x) => x.took).length;
  if (judged.length) fact(`Больших драк ${judged.length}, ты участвовал в ${count}. Погиб первым без размена в ${first}, проиграно без тебя ${absentLost}.`);
  if (first >= 2) see("first", 8);
  if (absentLost >= 2) see("absent", 7);
  if (noBkb) { fact(`BKB был готов, но не нажат в ${noBkb} драках, где ты погиб.`); see("bkb", 8); }
  Object.entries(unused).filter(([key, n]) => n >= 2 && n >= count * 0.5 && key !== "black_king_bar").slice(0, 2).forEach(([key, n]) => { fact(`${itemName(key)} был куплен, но не нажат в ${n} из ${count} твоих драк.`); see("unused", 5); });
  // самые дорогие драки: именно их стоит разбирать словами
  [...judged].filter((x) => x.j).sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing)).slice(0, 4).sort((a, b) => a.tf.start - b.tf.start)
    .forEach((x) => fact(`Драка ${clock(x.tf.start + 15)}: ${x.j.facts.join(" ")} Итог по золоту ${x.swing > 0 ? "+" : ""}${Math.round(x.swing)} для вас.`, "fight"));
  if (judged.length >= 3) see("teamfight", 2);
  if (judged.some((x) => x.swing > 1500)) see("objectives", 2);

  /* --- сборка и варды --- */
  const bought = boughtItems(p, ref.items || {});
  if (bought.length) fact(`Крупные покупки: ${bought.map((x) => `${itemName(x.key)} ${clock(x.time)}`).join(", ")}.`, "items");
  needsOf({ match, me, pos, heroById: byId, catalog: ref.items || {} }).forEach((n) => { fact(`${n.why} ${n.ok ? "Предмет против этого был." : n.fix}`, "items"); if (!n.ok) see(NEED[n.key], 7); });
  const wards = (p.obs_log || []).length + (p.sen_log || []).length;
  if (support) { fact(`Вардов поставлено ${wards}: обычных ${(p.obs_log || []).length}, сторожевых ${(p.sen_log || []).length}.`); if (wards / minutes < 0.25) see("wards", 6); }

  /* --- сравнение с рангами и про --- */
  const own = { lh10: p.lh_t?.[10] ?? null, gold10: p.gold_t?.[10] ?? null, gpm: p.gold_per_min, deaths10: (p.deaths / minutes) * 10, wards10: (wards / minutes) * 10 };
  const LABEL = { lh10: "крипов к 10-й минуте", gold10: "золота к 10-й минуте", gpm: "золота в минуту", deaths10: "смертей за 10 минут", wards10: "вардов за 10 минут" };
  const show = (k, v) => (/10$/.test(k) && !/^(lh|gold)/.test(k) ? v.toFixed(1).replace(".", ",") : String(Math.round(v)));
  const compare = (who, norm) => {
    if (!norm) return;
    const keys = ["lh10", "gpm", "deaths10", ...(support ? ["wards10"] : ["gold10"])].filter((k) => norm[k] != null && own[k] != null);
    fact(`${who} (${norm.scope === "hero" ? `${hero.localized_name}, ` : ""}${POS[pos]}, ${norm.games} игр), середина: ${keys.map((k) => `${LABEL[k]} ${show(k, norm[k])}, у тебя ${show(k, own[k])}`).join("; ")}.`, "norm");
  };
  const same = level ? normOf(db, { hero: hero.id, pos, medal: level }) : null;
  if (level) { compare(`Ранг ${MEDALS[level]}`, same); if (level < 8) compare(`Следующий ранг ${MEDALS[level + 1]}`, normOf(db, { hero: hero.id, pos, medal: level + 1 })); }
  if (!level || level >= 6) compare("Про", normOf(db, { hero: hero.id, pos, pro: true }));
  if (!support && same?.lh10 && own.lh10 != null) { if (own.lh10 < same.lh10 * 0.8) see("farm", 6); else if (own.lh10 > same.lh10 * 1.15) see("good_farm", 2); }
  else if (!support && p.benchmarks?.last_hits_per_min?.pct < 0.3) see("farm", 6);

  situations.sort((a, b) => b.weight - a.weight);
  const rules = pickPrinciples(situations, pos, level), patch = patchLines(ref, [hero], bought.map((x) => x.key));
  // карточки нужны не всех десяти: свой герой и двое врагов, от которых пришло больше всего урона
  const hurt = Object.entries(p.damage_inflictor_received ? match.players.reduce((o, x, i) => { if ((x.player_slot < 128) !== mine) o[i] = x.damage_targets ? Object.values(x.damage_targets).reduce((t, d) => t + (d[hero.name] || 0), 0) : x.hero_damage || 0; return o; }, {}) : {}).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([i]) => byId(match.players[i].hero_id));
  const cards = [hero, ...hurt].filter(Boolean).map((h) => heroCard(h, ref));
  const teams = [mine, !mine].map((r) => match.players.map((x, i) => ({ x, i })).filter(({ x }) => (x.player_slot < 128) === r).map(({ i }) => `${nameOf(i)} (${POS[positions[i]] || "?"})`).join(", "));
  return { hero: hero.localized_name, pos, medal: level, won, situations, facts, rules, cards, patch, teams, names: match.players.map((_, i) => nameOf(i)) };
}

/* ---------- запрос ---------- */
const TONE = {
  low: "Игрок начинающий или среднего уровня. Объясняй простыми словами, без сленга. Дай одну главную привычку, а не список всего.",
  mid: "Игрок уверенно знает основы. Говори о таймингах, карте и решениях перед дракой. Две главные мысли.",
  high: "Игрок высокого уровня. Не объясняй основы. Говори о темпе, выборе цели, обмене ресурсов и порядке действий команды.",
};
export function promptOf(packet) {
  const tone = TONE[packet.medal == null ? "mid" : packet.medal <= 3 ? "low" : packet.medal <= 6 ? "mid" : "high"];
  const system = `Ты тренер по Dota 2. Разбираешь один матч одного игрока и обращаешься к нему на «ты», по-русски.
Правила, которые нельзя нарушать:
1. Цифры, время, герои и предметы бери только из раздела ФАКТЫ. Ничего не досчитывай и не вспоминай.
2. Советы бери из раздела ПРАВИЛА и привязывай к фактам. Не приписывай игроку намерений и не говори, чего он не видел или не знал: этого в данных нет.
3. После каждого вывода укажи номера фактов и правил, на которых он стоит.
4. Если фактов для вывода мало, так и скажи. Удачный размен не ошибка.
5. Факт из драки не означает причину поражения. Пиши «помогло», «стоило золота», а не «из-за этого проиграли».
${tone}
Ответь только в формате JSON: {"summary": "2 предложения", "good": {"text": "что получилось", "refs": ["F1"]}, "main": [{"title": "до 6 слов", "text": "что произошло", "do": "что сделать в следующей игре", "refs": ["F3", "D1"]}], "goal": "одна проверяемая цель на следующую игру"}. В main от одного до трёх пунктов, самый важный первым.`;
  const user = `ИГРОК: ${packet.hero}, ${POS[packet.pos]}, ранг ${packet.medal ? MEDALS[packet.medal] : "неизвестен"}.
СВОИ: ${packet.teams[0]}
ВРАГИ: ${packet.teams[1]}

ФАКТЫ
${packet.facts.map((f) => `${f.id}. ${f.text}`).join("\n")}

ПРАВИЛА
${packet.rules.map((r) => `${r.id}. ${r.text}`).join("\n")}

СПРАВКА (для понимания, на неё не ссылайся)
${packet.cards.join("\n")}${packet.patch.lines.length ? `\nПатч ${packet.patch.patch}: ${packet.patch.lines.join(" | ")}` : ""}`;
  return { system, user };
}

/* ---------- проверка ответа ---------- */
const numbers = (text) => (String(text).replace(/(\d)[\s\u00a0](?=\d{3}\b)/g, "$1").match(/\d+(?::\d{2})?(?:[.,]\d+)?/g) || []).map((x) => x.replace(",", "."));
/* Возвращает { ok, answer, problems }. Пункт с выдуманной цифрой, чужим героем или без ссылки на факт выбрасываем. */
export function checkAnswer(raw, packet, { heroes, items }) {
  let a;
  try { a = JSON.parse(String(raw).replace(/^[^{]*/, "").replace(/[^}]*$/, "")); } catch { return { ok: false, answer: null, problems: ["ответ не в формате JSON"] }; }
  const problems = [], byRef = new Map([...packet.facts, ...packet.rules].map((x) => [x.id, x.text])), all = [...packet.facts, ...packet.rules].map((x) => x.text).join(" ");
  const allowed = new Set(numbers(all)), low = all.toLowerCase();
  const strangers = [...heroes.map((h) => h.localized_name).filter((n) => !packet.names.includes(n)), ...Object.values(items || {}).filter((i) => i.cost >= 1000 && i.dname).map((i) => i.dname)]
    .filter((n) => n.length > 3 && !low.includes(n.toLowerCase()));
  const test = (where, text, extra = "") => {
    const own = new Set(numbers(extra)), t = String(text || "");
    const odd = numbers(t).filter((n) => !allowed.has(n) && !own.has(n) && !(Number(n) <= 3 && !n.includes(":"))); // «один-два» можно
    const alien = strangers.filter((n) => new RegExp(`(^|[^\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "iu").test(t));
    if (odd.length) problems.push(`${where}: цифр нет в матче (${odd.join(", ")})`);
    if (alien.length) problems.push(`${where}: нет в матче (${alien.join(", ")})`);
    return !odd.length && !alien.length;
  };
  const cited = (where, refs) => { const good = (refs || []).filter((r) => byRef.has(r)); if (!good.some((r) => r.startsWith("F") && packet.facts.some((f) => f.id === r))) { problems.push(`${where}: нет ссылки на факт`); return false; } return true; };
  const main = (Array.isArray(a.main) ? a.main : []).slice(0, 3).filter((x, i) => x?.title && x.text && x.do && cited(`пункт ${i + 1}`, x.refs) && test(`пункт ${i + 1}`, `${x.title} ${x.text} ${x.do}`));
  const good = a.good?.text && cited("похвала", a.good.refs) && test("похвала", a.good.text) ? a.good : null;
  const summary = a.summary && test("итог", a.summary) ? a.summary : null;
  // цель может содержать новую цифру («не больше 5 смертей»), но не чужих героев
  const goal = a.goal && test("цель", a.goal, a.goal) ? a.goal : null;
  return { ok: Boolean(summary && main.length), answer: { summary, good, main, goal }, problems };
}
