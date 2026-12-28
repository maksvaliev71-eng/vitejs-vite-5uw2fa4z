/* Обучение на своих матчах: повторяющиеся ошибки, сравнение с нормой, отчёт по пати
   и проверка плана. Здесь только факты из матчей; советы лежат в lessons.js. */
import { METRICS, positionOf, prepareMatches, problemsOf } from "./heroStats.js";
import { itemPlan, LANES } from "./draftBrain.js";

const isRadiant = (p) => p.player_slot < 128;
const sum = (list, f) => list.reduce((t, x) => t + (f(x) || 0), 0);
const median = (list) => { const s = [...list].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };

/* ---------- ошибки в одном матче ---------- */

/* Когда герой умирал: берём из журналов убийств всех игроков. */
export function deathTimes(match, npc) {
  return (match.players || []).flatMap((p) => (p.kills_log || []).filter((k) => k.key === npc).map((k) => k.time)).sort((a, b) => a - b);
}

/* raw — счётчики из пошагового разбора: драки, где умер первым, не нажал BKB, не пришёл.
   Для каждой ошибки: hit — была ли она, null — данных нет. */
export function matchMistakes(match, i, pos, raw, npc) {
  const p = match.players[i];
  const min = Math.max(1, (match.duration || 0) / 60);
  const parsed = Array.isArray(match.radiant_gold_adv);
  const team = match.players.filter((x) => isRadiant(x) === isRadiant(p));
  const teamKills = sum(team, (x) => x.kills);
  const core = pos != null && pos <= 3, support = pos >= 4;
  const won = isRadiant(p) === match.radiant_win;
  const out = {};
  const put = (key, hit, at) => { out[key] = { hit: Boolean(hit), at: (at || []).slice(0, 6).map(Math.round) }; };

  const traded = raw?.trades || [], lost = p.deaths - traded.length; // смерть в удачном размене не ошибка
  put("deaths", lost >= min / (support ? 4 : 5) && lost >= 6); // поддержка умирает чаще коров
  if (teamKills >= 12) put("fights", (p.kills + p.assists) / teamKills < (pos === 1 ? 0.3 : 0.4)); // керри фармит, с него спрос меньше
  const lh = p.benchmarks?.last_hits_per_min?.pct;
  if (core && typeof lh === "number") put("farm", lh < 0.3);

  if (parsed) {
    const fights = match.teamfights || [];
    const times = deathTimes(match, npc);
    if (fights.length >= 3 && raw) {
      put("first", raw.first.length >= 2, raw.first);
      put("absent", raw.absent.length >= 2, raw.absent);
      put("skills", raw.skills.length >= 3, [...new Set(raw.skills)]);
    }
    if (raw && raw.hasBkb) put("bkb", raw.bkb.length >= 1, raw.bkb);
    if (times.length || p.deaths === 0) {
      const solo = times.filter((t) => !fights.some((f) => t >= f.start - 10 && t <= f.end + 5));
      put("solo", solo.length >= 4, solo);
      const early = times.filter((t) => t <= 600 && !traded.some((x) => t >= x.start - 1 && t <= x.end + 1));
      put("early", early.length >= 2, early);
    }
    if (core && typeof p.lane_efficiency_pct === "number") put("lane", p.lane_efficiency_pct < 50);
    if (support && (p.obs_placed != null || p.sen_placed != null)) put("wards", ((p.obs_placed || 0) + (p.sen_placed || 0)) / min < 0.25);
    const best = Math.max(0, ...match.radiant_gold_adv.map((g) => (isRadiant(p) ? g : -g)));
    if (best >= 8000) put("throw", !won, [match.radiant_gold_adv.findIndex((g) => (isRadiant(p) ? g : -g) === best) * 60]);
  }
  return { id: match.match_id, start: match.start_time, won, hero: p.hero_id, pos, parsed, checks: out };
}

/* Отбираем то, что повторяется: ошибка была хотя бы в трёх матчах и в каждом третьем из тех, где её можно проверить. */
export function habitsOf(list) {
  const keys = [...new Set(list.flatMap((m) => Object.keys(m.checks)))];
  const rows = keys.map((key) => {
    const known = list.filter((m) => m.checks[key]).sort((a, b) => b.start - a.start);
    const hits = known.filter((m) => m.checks[key].hit);
    const recent = known.slice(0, 5), older = known.slice(5);
    const share = (l) => l.filter((m) => m.checks[key].hit).length / l.length;
    return {
      key, known: known.length, hits: hits.length, share: known.length ? hits.length / known.length : 0,
      losses: hits.filter((m) => !m.won).length,
      list: known.map((m) => ({ id: m.id, hero: m.hero, won: m.won, start: m.start, hit: m.checks[key].hit, at: m.checks[key].at })),
      trend: older.length >= 5 ? { now: recent.filter((m) => m.checks[key].hit).length, before: share(older), delta: share(recent) - share(older) } : null,
    };
  });
  return {
    repeated: rows.filter((r) => r.hits >= 3 && r.share >= 1 / 3).sort((a, b) => b.share * Math.sqrt(b.hits) - a.share * Math.sqrt(a.hits)),
    rare: rows.filter((r) => r.hits > 0 && !(r.hits >= 3 && r.share >= 1 / 3)).sort((a, b) => b.share - a.share),
    good: rows.filter((r) => r.known >= 5 && r.share <= 0.1).map((r) => r.key),
  };
}

/* ---------- матч против своей обычной игры ---------- */

const NORM = [
  { key: "deaths", label: "Смерти", lower: true, value: (m) => m.deaths, step: 0 },
  { key: "gpm", label: "Золото в минуту", value: (m) => m.gold_per_min, step: 0 },
  { key: "farm", label: "Крипы в минуту", value: (m) => m.farm, step: 1 },
  { key: "damage", label: "Урон в минуту", value: (m) => m.damage, step: 0 },
  { key: "part", label: "Убийства и помощь за 40 минут", value: (m) => (m.duration ? ((m.kills + m.assists) / m.duration) * 2400 : null), step: 0 },
  { key: "lane", label: "Золото на линии, %", value: (m) => m.lane_efficiency_pct, step: 0 },
];

export function compareToNorm(history, match, player) {
  const now = prepareMatches([{ ...player, match_id: match.match_id, duration: match.duration, start_time: match.start_time, radiant_win: match.radiant_win }])[0];
  if (!now) return null;
  const others = history.filter((m) => String(m.match_id) !== String(match.match_id));
  const samePos = now.pos ? others.filter((m) => m.pos === now.pos) : [];
  const base = samePos.length >= 8 ? samePos : others;
  if (base.length < 5) return { games: base.length, rows: [] };
  const rows = NORM.map((n) => {
    const known = base.map(n.value).filter((v) => v != null && !Number.isNaN(v)).sort((a, b) => a - b);
    const value = n.value(now);
    if (known.length < 5 || value == null) return null;
    const q = (x) => known[Math.round((known.length - 1) * x)];
    // необычным считаем только то, что вышло за середину твоих игр
    const state = value > q(0.75) ? (n.lower ? "bad" : "good") : value < q(0.25) ? (n.lower ? "good" : "bad") : "same";
    return { key: n.key, label: n.label, step: n.step, value, usual: q(0.5), low: q(0.25), high: q(0.75), state };
  }).filter(Boolean);
  return { games: base.length, pos: samePos.length >= 8 ? now.pos : null, rows };
}

/* ---------- пати ---------- */

const together = (a, b) => {
  const map = new Map(b.map((m) => [m.match_id, m]));
  return a.filter((m) => map.has(m.match_id) && (map.get(m.match_id).player_slot < 128) === (m.player_slot < 128));
};
const winsOf = (list) => list.filter((m) => m.won).length;

/* members: [{ id, name, matches }], первый — сам игрок. */
export function partyReport(members) {
  const [me, ...friends] = members;
  const shared = friends.map((f) => new Set(together(me.matches, f.matches).map((m) => m.match_id)));
  const all = me.matches.filter((m) => shared.some((s) => s.has(m.match_id)));
  const sizes = friends.map((_, k) => k + 1).map((n) => {
    const part = all.filter((m) => shared.filter((s) => s.has(m.match_id)).length === n);
    return { size: n + 1, games: part.length, wins: winsOf(part) };
  }).filter((x) => x.games > 0);

  const inParty = new Set(all.map((m) => m.match_id));
  const people = members.map((x) => {
    const list = x === me ? all : together(x.matches, me.matches).filter((m) => inParty.has(m.match_id));
    const games = list.length, base = games ? winsOf(list) / games : 0;
    const group = (key) => {
      const map = new Map();
      list.forEach((m) => { if (m[key]) { const r = map.get(m[key]) || { id: m[key], games: 0, wins: 0 }; r.games += 1; if (m.won) r.wins += 1; map.set(m[key], r); } });
      return [...map.values()].sort((a, b) => b.games - a.games);
    };
    const lift = (r) => (r.wins + base * 5) / (r.games + 5) - base;
    const main = group("pos");
    return {
      id: x.id, name: x.name, me: x === me, games, wins: winsOf(list),
      deaths: games ? sum(list, (m) => m.deaths) / games : null,
      kda: games ? (sum(list, (m) => m.kills) + sum(list, (m) => m.assists)) / Math.max(1, sum(list, (m) => m.deaths)) : null,
      positions: main, best: group("hero_id").filter((r) => r.games >= 4 && lift(r) > 0.04).sort((a, b) => lift(b) - lift(a)).slice(0, 3),
      problem: problemsOf(list, ["deaths", "lane", "wards"])[0] || null,
    };
  });

  const pairs = [];
  members.forEach((a, i) => members.slice(i + 1).forEach((b) => {
    const list = together(a.matches, b.matches).filter((m) => a === me || inParty.has(m.match_id));
    if (list.length >= 3) pairs.push({ a, b, games: list.length, wins: winsOf(list) });
  }));
  pairs.sort((x, y) => (y.wins + 5) / (y.games + 10) - (x.wins + 5) / (x.games + 10));

  const duo = new Map(), base = all.length ? winsOf(all) / all.length : 0;
  friends.forEach((f) => {
    const byId = new Map(f.matches.map((m) => [m.match_id, m]));
    together(me.matches, f.matches).forEach((m) => {
      const key = `${m.hero_id}_${byId.get(m.match_id).hero_id}_${f.id}`;
      const r = duo.get(key) || { mine: m.hero_id, theirs: byId.get(m.match_id).hero_id, name: f.name, games: 0, wins: 0 };
      r.games += 1; if (m.won) r.wins += 1; duo.set(key, r);
    });
  });
  const score = (r) => (r.wins + base * 5) / (r.games + 5) - base;
  return {
    games: all.length, wins: winsOf(all), sizes, people, pairs,
    duos: [...duo.values()].filter((r) => r.games >= 3 && score(r) > 0.05).sort((a, b) => score(b) - score(a)).slice(0, 4),
  };
}

/* ---------- проверка плана ---------- */

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/* Сверяем то, что советует план по этому составу, с тем, что было в матче. */
export function checkPlan({ match, me, plan, timings, positions, heroById, itemName, trades = [] }) {
  const players = match.players, player = players[me];
  const mine = isRadiant(player), hero = heroById(player.hero_id), pos = positions[me];
  const out = [];
  const add = (group, state, title, text, lesson) => out.push({ group, state, title, text, lesson });

  const lane = LANES.find((l) => l.us.includes(pos)), planLane = lane && plan.lanes.find((l) => l.name === lane.name);
  const at10 = (side, list) => players.filter((p, i) => isRadiant(p) === side && list.includes(positions[i])).map((p) => p.gold_t?.[10]);
  if (lane && planLane) {
    const us = at10(mine, lane.us), them = at10(!mine, lane.them);
    if (us.length && us.length === them.length && [...us, ...them].every((v) => typeof v === "number")) {
      const gap = sum(us, (v) => v) - sum(them, (v) => v);
      const need = planLane.state === "good" ? 0 : planLane.state === "bad" ? -1200 : -500;
      const fact = Math.abs(gap) < 200 ? "к десятой минуте золото поровну" : `к десятой минуте ${gap > 0 ? "вы впереди" : "вы позади"} на ${Math.abs(gap)} золота`;
      add("lane", gap >= need ? "ok" : "bad", planLane.state === "good" ? "Давить на линии" : planLane.state === "bad" ? "Выстоять на тяжёлой линии" : "Не проиграть равную линию", `${lane.name}: ${fact}.`, "lane");
    }
  }

  const log = player.purchase_log || [];
  itemPlan(timings, pos <= 3 ? 5 : 3).forEach((x) => {
    const time = player.first_purchase_time?.[x.item] ?? log.find((e) => e.key === x.item)?.time;
    const limit = x.minute * 60 + 120; // две минуты запаса
    if (time == null) { if (match.duration > limit) add("items", "skip", itemName(x.item), "Не куплен. Это может быть и осознанный выбор."); return; }
    add("items", time <= limit ? "ok" : "bad", itemName(x.item), `Куплен в ${clock(time)}, обычный срок до ${x.minute} минуты.`, "items");
  });

  const kills = players.flatMap((p) => (p.kills_log || []).map((k) => ({ time: k.time, victim: k.key }))).sort((a, b) => a.time - b.time);
  const side = Object.fromEntries(players.map((p) => [heroById(p.hero_id)?.name, isRadiant(p)]));
  const fights = (match.teamfights || []).map((tf) => {
    const dead = kills.filter((k) => k.victim in side && k.time >= tf.start && k.time <= tf.end + 1);
    const f = tf.players?.[me] || {};
    return { start: tf.start, us: dead.find((k) => side[k.victim] === mine)?.victim, them: dead.find((k) => side[k.victim] !== mine)?.victim, took: (f.damage || 0) > 0 || (f.healing || 0) > 0 || (f.deaths || 0) > 0 || Object.keys(f.ability_uses || {}).length > 0 };
  });
  if (fights.length >= 3 && hero) {
    const took = fights.filter((f) => f.took).length;
    if (plan.first === hero) add("fight", took / fights.length >= 0.6 ? "ok" : "bad", "Начинать драки", `По плану первым входишь ты. Ты участвовал в ${took} из ${fights.length} драк.`, "absent");
    else {
      const first = fights.filter((f) => f.us === hero.name && !trades.some((x) => x.start === f.start));
      add("fight", first.length >= 2 && first.length / fights.length >= 0.25 ? "bad" : "ok", `Входить после ${plan.first.localized_name}`, first.length ? `Первым из своих и без пользы ты погиб в ${first.length} из ${fights.length} драк: ${first.map((f) => clock(f.start)).join(", ")}.` : `Ни в одной из ${fights.length} драк ты не погиб первым зря.`, "first");
    }
    const kill = fights.filter((f) => f.them);
    if (plan.target && kill.length >= 3) {
      const n = kill.filter((f) => f.them === plan.target.name).length;
      add("fight", n / kill.length >= 0.25 ? "ok" : n === 0 ? "bad" : "skip", `Бить первым: ${plan.target.localized_name}`, n ? `Команда убила его первым в ${n} из ${kill.length} драк.` : `Ни в одной из ${kill.length} драк он не умер первым.`, "target");
    }
  }
  return out;
}

export { METRICS, positionOf };
