/* Разбор драк: что случилось, где и почему. Всё берётся из реплея конкретного матча,
   поэтому тексты у разных драк разные. Координаты — клетки карты 64..191. */

export const mapX = (x) => ((x - 64) / 127) * 100;
export const mapY = (y) => 100 - ((y - 64) / 127) * 100;

const ROSHAN = [[31, 35], [66, 66.5]];
/* Строения в процентах от карты: сторона, вид, линия. */
export const BUILDINGS = [
  ["good", "tower4", "", 14.5, 84.5], ["good", "tower4", "", 10.5, 81.5], ["good", "tower3", "bot", 25.5, 86], ["good", "tower2", "bot", 48.5, 87.5], ["good", "tower1", "bot", 80.5, 85.5],
  ["good", "tower3", "mid", 20.5, 73.5], ["good", "tower2", "mid", 29.5, 65.5], ["good", "tower1", "mid", 40.5, 56.5], ["good", "tower3", "top", 9.5, 70.5], ["good", "tower2", "top", 10.5, 53.5], ["good", "tower1", "top", 10.5, 37.5],
  ["good", "range_rax", "bot", 22, 82.5], ["good", "melee_rax", "bot", 22, 86.8], ["good", "range_rax", "mid", 17, 72.8], ["good", "melee_rax", "mid", 20, 76.5], ["good", "range_rax", "top", 7.6, 73.5], ["good", "melee_rax", "top", 11.6, 73.5], ["good", "fort", "", 8, 86],
  ["bad", "tower4", "", 86.5, 18.5], ["bad", "tower4", "", 83.5, 15.5], ["bad", "tower3", "bot", 88.5, 30.5], ["bad", "tower2", "bot", 88.5, 47.5], ["bad", "tower1", "bot", 88.5, 62.5],
  ["bad", "tower3", "mid", 75.5, 26.5], ["bad", "tower2", "mid", 65.5, 36.5], ["bad", "tower1", "mid", 55.5, 46.5], ["bad", "tower3", "top", 72.5, 13.5], ["bad", "tower2", "top", 46.5, 12.5], ["bad", "tower1", "top", 17.5, 12.5],
  ["bad", "range_rax", "bot", 86.5, 26.5], ["bad", "melee_rax", "bot", 90.5, 26.5], ["bad", "range_rax", "mid", 76.5, 21.5], ["bad", "melee_rax", "mid", 79.5, 24.5], ["bad", "range_rax", "top", 76, 10.5], ["bad", "melee_rax", "top", 76, 14.5], ["bad", "fort", "", 87, 11.5],
].map(([side, kind, lane, x, y]) => ({ side, kind, lane, x, y }));

/* Какие строения ещё стоят к этой секунде. */
export function buildingsAt(match, time) {
  const gone = {};
  (match.objectives || []).forEach((o) => {
    if (o.type !== "building_kill" || o.time > time || typeof o.key !== "string") return;
    const key = o.key.replace("npc_dota_", "");
    gone[key] = (gone[key] || 0) + 1;
  });
  return BUILDINGS.map((b) => {
    const key = `${b.side}guys_${b.kind}${b.lane ? `_${b.lane}` : ""}`;
    const dead = (gone[key] || 0) > 0;
    if (dead) gone[key] -= 1;
    return { ...b, dead };
  });
}

/* Обзорные варды, которые стояли в этот момент. Живут шесть минут, если их не сломали. */
export function wardsAt(match, time) {
  return (match.players || []).flatMap((p) => {
    const left = new Map((p.obs_left_log || []).map((w) => [w.ehandle, w.time]));
    return (p.obs_log || []).filter((w) => w.time <= time && time - w.time < 360 && !(left.has(w.ehandle) && left.get(w.ehandle) < time))
      .map((w) => ({ x: mapX(w.x), y: mapY(w.y), radiant: p.player_slot < 128 }));
  });
}

const LANE = { top: "верхней линии", mid: "миде", bot: "нижней линии" };

/* Где это было, словами и с твоей стороны. */
export function placeName(points, mine) {
  if (!points.length) return null;
  if (points.some((p) => points.some((q) => Math.hypot(p.x - q.x, p.y - q.y) > 34))) return "в разных местах карты";
  const x = points.reduce((t, p) => t + p.x, 0) / points.length, y = points.reduce((t, p) => t + p.y, 0) / points.length;
  const own = (radiant) => (mine == null ? (radiant ? "Radiant" : "Dire") : radiant === mine ? "вашей" : "вражеской");
  const forest = (radiant) => (mine == null ? `в лесу ${radiant ? "Radiant" : "Dire"}` : radiant === mine ? "в вашем лесу" : "в лесу соперника");
  if (x < 29 && y > 67) return mine == null ? "на базе Radiant" : `на ${own(true)} базе`;
  if (x > 67 && y < 35) return mine == null ? "на базе Dire" : `на ${own(false)} базе`;
  if (ROSHAN.some(([a, b]) => Math.hypot(a - x, b - y) < 7)) return "у логова Рошана";
  const near = BUILDINGS.filter((b) => b.lane && b.kind.startsWith("tower")).map((b) => ({ b, d: Math.hypot(b.x - x, b.y - y) })).sort((a, b) => a.d - b.d)[0];
  if (near.d < 7.5) return mine == null
    ? `у башни T${near.b.kind.slice(5)} ${near.b.side === "good" ? "Radiant" : "Dire"} на ${LANE[near.b.lane]}`
    : `у ${own(near.b.side === "good")} башни T${near.b.kind.slice(5)} на ${LANE[near.b.lane]}`;
  if ((x < 15 && y < 70) || (y < 17 && x < 66)) return "на верхней линии";
  if ((x > 83 && y > 32) || (y > 82 && x > 32)) return "на нижней линии";
  if (Math.abs(x - y) < 7) return "на реке";
  if (Math.abs(x + y - 100) < 6) return "на миде";
  return forest(y > x);
}

/* Кнопки, которые не относятся к бою: эмоции Dota Plus, порталы, захват точек. */
const NOT_COMBAT = /^(plus_|seasonal|consumable|special_bonus|ability_(capture|lamp|pluck)|twin_gate|high_five|generic|abyssal_underlord_portal_warp)|_(stop|release|toggle_move|end|cancel|return)$/;
export const isCombatKey = (key) => !NOT_COMBAT.test(key);

const heroKills = (killed) => Object.entries(killed || {}).filter(([k]) => k.startsWith("npc_dota_hero_")).reduce((t, [, n]) => t + n, 0);
const tookPart = (f) => Boolean(f) && ((f.damage || 0) > 0 || (f.healing || 0) > 0 || (f.deaths || 0) > 0 || Object.keys(f.ability_uses || {}).some(isCombatKey));

const LANE_SHORT = { top: "на верхней", mid: "на миде", bot: "на нижней" };
/* Что забрали сразу после драки. */
function gainsAfter(match, from, to) {
  const out = [];
  (match.objectives || []).forEach((o) => {
    if (o.time < from || o.time > to) return;
    if (o.type === "CHAT_MESSAGE_ROSHAN_KILL") out.push({ radiant: o.team === 2, text: "Рошан", weight: 9 });
    if (o.type === "CHAT_MESSAGE_MINIBOSS_KILL") out.push({ radiant: o.team === 2, text: "Терзатель", weight: 4 });
    const m = o.type === "building_kill" && String(o.key).match(/(goodguys|badguys)_(tower(\d)|melee_rax|range_rax|fort)_?(top|mid|bot)?/);
    if (m) out.push({ radiant: m[1] === "badguys", text: m[3] ? `башня T${m[3]}${m[4] ? ` ${LANE_SHORT[m[4]]}` : ""}` : m[2] === "fort" ? "трон" : `казармы ${LANE_SHORT[m[4]] || ""}`.trim(), weight: m[3] ? Number(m[3]) : 7 });
  });
  const seen = new Set();
  return out.filter((e) => !seen.has(e.radiant + e.text) && seen.add(e.radiant + e.text)).sort((a, b) => b.weight - a.weight);
}

/* Всё, что известно о драке. npcOf(i) — внутреннее имя героя игрока. */
export function readFight(match, tf, npcOf) {
  const rows = tf.players || [], index = {};
  match.players.forEach((_, i) => { index[npcOf(i)] = i; });
  const points = rows.flatMap((f, i) => Object.entries(f?.deaths_pos || {}).flatMap(([x, ys]) => Object.keys(ys || {}).map((y) => ({ i, radiant: i < 5, x: mapX(Number(x)), y: mapY(Number(y)) }))));
  const deaths = match.players.flatMap((p, i) => (p.kills_log || []).map((k) => ({ time: k.time, victim: index[k.key], killer: i })))
    .filter((d) => d.victim != null && d.time >= tf.start - 1 && d.time <= tf.end + 1).sort((a, b) => a.time - b.time);
  const side = (radiant) => {
    const all = rows.map((f, i) => ({ i, f: f || {}, took: tookPart(f), kills: heroKills(f?.killed) })).filter((r) => (r.i < 5) === radiant);
    const damage = all.reduce((t, r) => t + (r.f.damage || 0), 0);
    return { all, in: all.filter((r) => r.took), out: all.filter((r) => !r.took), damage, top: [...all].sort((a, b) => (b.f.damage || 0) - (a.f.damage || 0))[0], deaths: deaths.filter((d) => (d.victim < 5) === radiant).length, buybacks: all.filter((r) => r.f.buybacks > 0) };
  };
  const adv = match.radiant_gold_adv || [];
  const at = (t) => adv[Math.max(0, Math.min(adv.length - 1, Math.floor(t / 60)))] || 0;
  return {
    start: tf.start, end: tf.end, points, deaths, radiant: side(true), dire: side(false),
    swing: rows.reduce((t, f, i) => t + (i < 5 ? 1 : -1) * (f?.gold_delta || 0), 0),
    goldBefore: at(tf.start), after: gainsAfter(match, tf.start, tf.end + 90), ended: (match.duration || 0) - tf.end < 90,
  };
}

const k = (v) => (Math.abs(v) >= 1000 ? `${(Math.abs(v) / 1000).toFixed(1).replace(".", ",")}к` : String(Math.round(Math.abs(v))));
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const names = (list, nameOf) => list.map((r) => nameOf(r.i)).join(", ").replace(/, ([^,]*)$/, " и $1");
/* OpenDota начинает драку за 15 секунд до первой смерти, поэтому время считаем от первой смерти. */
const later = (d, fight) => Math.round(d.time - fight.deaths[0].time);

/* Факты без оценки: для общего списка драк. */
export function fightFacts(fight, nameOf, mine = null) {
  const r = fight.radiant, d = fight.dire;
  const us = mine === false ? d : r, them = mine === false ? r : d;
  const facts = [];
  const place = placeName(fight.points, mine);
  const a = mine == null ? "Radiant " : "", b = mine == null ? " Dire" : "";
  let line = `${place ? cap(place) : "Драка"}, ${a}${us.in.length} против ${them.in.length}${b}.`;
  if (us.out.length > 0 && us.out.length < 4) line += ` ${mine == null ? "Без Radiant" : "Не было"}: ${names(us.out, nameOf)}.`;
  if (mine == null && d.out.length > 0 && d.out.length < 4) line += ` Без Dire: ${names(d.out, nameOf)}.`;
  facts.push(line);
  const first = fight.deaths[0];
  if (first) facts.push(`Первым погиб ${nameOf(first.victim)}, его убил ${nameOf(first.killer)}.`);
  if (fight.deaths.length > 2) facts.push(`Всё решилось за ${Math.max(1, later(fight.deaths[fight.deaths.length - 1], fight))} с: погибло ${fight.deaths.length}.`);
  if (us.top?.f.damage && them.top?.f.damage) facts.push(`Больше всего урона: ${nameOf(us.top.i)} ${k(us.top.f.damage)}${mine == null ? "" : " у вас"}, ${nameOf(them.top.i)} ${k(them.top.f.damage)}${mine == null ? "" : " у них"}.`);
  const bb = [...us.buybacks, ...them.buybacks];
  if (bb.length) facts.push(`Байбэк: ${names(bb, nameOf)}.`);
  return facts;
}

/* Оценка драки для одного игрока: заголовок, факты и совет, собранные из того, что в ней было.
   info: missedItems, skills — ненажатое; itemName, abilityName — названия (или null, если справочника нет). */
/* Удачный размен: игрок погиб, но успел нажать кнопки, и его команда убила больше, чем потеряла.
   Такая смерть не ошибка. Кто именно начал драку, данные не показывают, поэтому этого не утверждаем. */
export function goodTrade(fight, i) {
  const us = i < 5 ? fight.radiant : fight.dire, them = i < 5 ? fight.dire : fight.radiant;
  const row = us.all.find((r) => r.i === i);
  if (!row || !(row.f.deaths > 0) || them.deaths <= us.deaths) return null;
  const keys = Object.keys(row.f.ability_uses || {}).filter(isCombatKey), items = Object.keys(row.f.item_uses || {}).filter((k) => !/ward|tpscroll|travel|tango|flask|clarity|dust|smoke/.test(k));
  return keys.length + items.length > 0 ? { us: us.deaths, them: them.deaths, keys } : null;
}

/* Сколько удачных разменов у каждого из десяти игроков и когда они были. */
const tradeCache = new WeakMap();
export function tradesOf(match, npcOf) {
  if (tradeCache.has(match)) return tradeCache.get(match);
  const out = (match.players || []).map(() => []);
  if (out.length === 10) (match.teamfights || []).forEach((tf) => {
    const fight = readFight(match, tf, npcOf);
    out.forEach((list, i) => { if (goodTrade(fight, i)) list.push({ start: tf.start, end: tf.end }); });
  });
  tradeCache.set(match, out);
  return out;
}

export function judgeFight(fight, me, nameOf, info) {
  const mine = me < 5, us = mine ? fight.radiant : fight.dire, them = mine ? fight.dire : fight.radiant;
  const row = us.all.find((r) => r.i === me);
  if (!row) return null;
  const f = row.f, took = row.took, swing = fight.swing * (mine ? 1 : -1), before = fight.goldBefore * (mine ? 1 : -1);
  const n = us.in.length, m = them.in.length;
  const share = us.damage ? Math.round(((f.damage || 0) / us.damage) * 100) : 0;
  const death = fight.deaths.find((d) => d.victim === me);
  const died = (f.deaths || 0) > 0;
  const order = fight.deaths.filter((d) => (d.victim < 5) === mine);
  const first = died && fight.deaths.length > 0 && fight.deaths[0].victim === me;
  const noBkb = died && info.missedItems.includes("black_king_bar");
  const gained = fight.after.filter((e) => e.radiant === mine), gave = fight.after.filter((e) => e.radiant !== mine);
  const killer = death ? nameOf(death.killer) : null;
  const killerKeys = death && info.abilityName
    ? Object.keys(them.all.find((r) => r.i === death.killer)?.f.ability_uses || {}).filter(isCombatKey).map(info.abilityName).filter(Boolean).slice(0, 2) : [];
  const danger = them.top;
  const missing = us.out.filter((r) => r.i !== me);
  const lostFight = swing < -500, wonFight = swing > 500 && them.deaths >= us.deaths;
  const skill = info.skills[0] && info.abilityName ? info.abilityName(info.skills[0]) : null;

  const facts = [];
  const place = placeName(fight.points, mine);
  facts.push(`${place ? cap(place) : "Драка"}, ${n} против ${m}.${missing.length && missing.length < 4 ? ` Не было: ${names(missing, nameOf)}.` : ""}`);
  if (Math.abs(before) >= 1500) facts.push(`До драки вы ${before > 0 ? "вели" : "отставали"} на ${k(before)} золота.`);
  if (took) {
    const turn = order.findIndex((d) => d.victim === me) + 1, wait = death ? later(death, fight) : 0;
    facts.push((f.damage || 0) < 100 ? `Ты был рядом, но урона почти не нанёс${(f.healing || 0) > 300 ? `, зато вылечил ${k(f.healing)}` : ""}.`
      : `Ты нанёс ${k(f.damage)} урона, это ${share}% урона команды${(f.healing || 0) > 300 ? `, и вылечил ${k(f.healing)}` : ""}.`);
    facts.push(!died ? "Ты остался жив." : !death ? "Ты погиб." : first ? `Ты погиб первым, тебя убил ${killer}.` : `Тебя убил ${killer}${wait > 0 ? ` через ${wait} с после первой смерти` : ""}${turn > 1 ? `, ты погиб ${turn}-м из своих` : ""}.`);
  }
  if (!first && fight.deaths[0]) facts.push(`Первым погиб ${nameOf(fight.deaths[0].victim)}${(fight.deaths[0].victim < 5) === mine ? " у вас" : " у них"}, его убил ${nameOf(fight.deaths[0].killer)}.`);
  if (gained.length || gave.length) facts.push([gained.length && `После драки ваше: ${gained.slice(0, 3).map((e) => e.text).join(", ")}.`, gave.length && `${gained.length ? "У них" : "После драки у них"}: ${gave.slice(0, 3).map((e) => e.text).join(", ")}.`].filter(Boolean).join(" "));

  const guard = killerKeys.length ? `Он применил ${killerKeys.join(" и ")}: не подходи, пока это не потрачено.` : n < m ? `Вас было ${n} против ${m}: в меньшинстве первым не заходи.`
    : before < -1500 ? "Вы отставали: держись за спинами своих и у башни." : share < 10 ? "Ты упал, не успев подраться: заходи вторым, после того кто крепче." : `Урон ты дал, но стоял слишком близко. Держи дистанцию от ${killer}.`;
  let title, tip;
  const trade = goodTrade(fight, me);
  if (trade) {
    const pressed = info.abilityName ? trade.keys.map(info.abilityName).filter(Boolean).slice(0, 2) : [];
    title = `Удачный размен: ${trade.us} на ${trade.them}`;
    tip = `${pressed.length ? `Ты нажал ${pressed.join(" и ")}` : "Ты успел нажать кнопки"}, и команда убила больше, чем потеряла. Такая смерть не ошибка.${gained.length ? ` И сразу забрали: ${gained[0].text}.` : fight.ended ? "" : " Дальше команда должна забрать объект, пока враги мертвы."}`;
  } else if (noBkb) {
    title = "BKB остался в кармане";
    tip = `Больше всего урона у них дал ${nameOf(danger.i)}. Жми Black King Bar на входе, а не когда тебя уже держат.`;
  } else if (first) {
    title = share >= 25 ? "Погиб первым, но с пользой" : "Ты погиб первым";
    tip = `Тебя убил ${killer}. ${guard}`;
  } else if (!took && lostFight) {
    title = `Проиграли ${n} на ${m} без тебя`;
    tip = m > n ? "Вас было меньше. Прилетай телепортом сразу или дай знак отходить." : "Бойцов хватало, но без тебя не вышло. Держись ближе, когда команда собирается вместе.";
  } else if (!took) {
    title = wonFight ? "Справились без тебя" : "Размен без тебя";
    tip = "Если в это время ты фармил или бил башню, это хороший обмен.";
  } else if (lostFight && m - n >= 2) {
    title = `Вас было меньше: ${n} против ${m}`;
    tip = `Не хватало: ${names(missing, nameOf)}. Меньшинством отходите к башне и ждите остальных.`;
  } else if (lostFight && died && share < 12) {
    title = "Погиб, почти не помог уроном";
    tip = killer ? `Ты успел дать ${share}% урона команды. Входи позже: ${killer} ${killerKeys.length ? `сначала должен потратить ${killerKeys.join(" и ")}` : "должен сначала показаться"}.` : `Ты успел дать ${share}% урона команды. Входи на пару секунд позже остальных.`;
  } else if (lostFight && skill) {
    title = `${skill} не использован`;
    tip = `С ним размен мог быть другим. Если способность была готова, начинай с неё следующую драку.`;
  } else if (lostFight && died) {
    title = us.deaths >= 4 ? "Команду вырезали" : `Проиграли ${n} на ${m}`;
    tip = `Больше всего урона дал ${nameOf(danger.i)}: ${k(danger.f.damage || 0)}. ${before < -3000 ? "Вы отставали по золоту, такую драку лучше принимать только у своей башни." : "Начинайте с него или держите на нём контроль."}`;
  } else if (lostFight) {
    title = "Ты выжил, команда нет";
    tip = share >= 30 ? `Ты дал ${share}% урона, но остальных не хватило. Не тяните такие драки: отходите вместе.` : `Ты дал ${share}% урона команды. Когда первым падает ${order[0] ? nameOf(order[0].victim) : "союзник"}, либо помогай сразу, либо отходи.`;
  } else if (wonFight && row.kills >= 2) {
    title = `${row.kills} ${row.kills < 5 ? "убийства" : "убийств"} в одной драке`;
    tip = gained.length ? `И сразу забрали: ${gained[0].text}. Так и нужно.` : fight.ended ? "Этого хватило, чтобы закончить игру." : "Но после драки ничего не взяли. Пока враги мертвы, идите на башню или Рошана.";
  } else if (wonFight && gained.length) {
    title = `Выиграли, и ${gained[0].text} ваш${/^(башня)/.test(gained[0].text) ? "а" : /^казармы/.test(gained[0].text) ? "и" : ""}`;
    tip = share < 8 && (f.healing || 0) < 300 && !row.kills ? `Команда справилась почти без тебя: твоего урона ${share}%.${skill ? ` ${skill} не использован.` : ""} В такой драке можно было фармить или бить другую линию.`
      : row.kills ? `Ты дал ${share}% урона и ${row.kills === 1 ? "убийство" : "убийства"}. Победа, потом сразу объект: так и играйте.` : us.deaths === 0 ? "Без потерь и сразу с объектом. Запомни, как вошли в эту драку." : `Лучше всех сыграл ${nameOf(us.top.i)}, ${k(us.top.f.damage || 0)} урона. Держись рядом с ним.`;
  } else if (wonFight && !fight.ended && fight.start > 600) {
    title = them.deaths < 2 ? "Небольшой плюс" : "Выиграли, но ничего не забрали";
    tip = them.deaths < 2 ? "Убили одного, для башни этого мало. Поставьте вард и ищите следующего." : `У них погибло ${them.deaths}, но за полторы минуты после этого вы не снесли ни одной башни. Идите на ближайшую сразу.`;
  } else if (wonFight) {
    title = us.deaths === 0 ? "Чистая победа" : "Драка выиграна";
    tip = us.deaths === 0 ? "Никого не потеряли. Запомни, как вошли, и повторите." : `Лучше всех сыграл ${nameOf(us.top.i)}. Держитесь рядом с ним в следующей драке.`;
  } else {
    title = m - n >= 2 ? `Отбились меньшинством: ${n} против ${m}` : `Размен ${us.deaths} на ${them.deaths}`;
    tip = skill ? `${skill} не использован. С ним размен мог стать вашим.`
      : gave.length > gained.length ? `По убийствам ровно, но потом они забрали: ${gave[0].text}. Следите за линиями во время драки.`
      : gained.length ? `По убийствам ровно, но выиграли вы: ${gained[0].text}.`
      : missing.length ? `Не хватало: ${names(missing, nameOf)}. Полным составом такой размен чаще ваш.`
      : before > 1500 ? "С перевесом по золоту не разменивайтесь: ищите драку, где враг поймал не вас, а вы его."
      : before < -1500 ? "Вы отставали, поэтому ровный размен вам на руку. Тяните время и фармите."
      : share >= 35 ? `Ты дал ${share}% урона. Без тебя эта драка была бы проиграна.` : "Силы равны. Решит, у кого лучше обзор: поставьте вард до следующей драки.";
  }
  return { title, tip, facts, trade, place, share, first, noBkb, took, died, swing, killer, us, them, deaths: fight.deaths, gained, gave };
}
