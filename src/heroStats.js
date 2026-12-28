/* Разбор всех игр игрока на одном герое. Каждый вывод опирается на его собственные матчи:
   если игр мало или разница невелика, вывод не показывается. */

export const HERO_FIELDS = [
  "kills", "deaths", "assists", "gold_per_min", "xp_per_min", "last_hits", "duration", "lane_role", "lane_efficiency_pct",
  "hero_damage", "tower_damage", "purchase_ward_observer", "heroes", "start_time", "radiant_win", "player_slot", "hero_id",
];

const perMin = (m, key) => (m.duration > 0 && m[key] != null ? (m[key] / m.duration) * 60 : null);
const avg = (list) => { const x = list.filter((v) => v != null); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null; };
const rate = (list) => (list.length ? list.filter((m) => m.won).length / list.length : null);

/* Линию OpenDota знает только у разобранных матчей. Кор или поддержка — по добитым крипам. */
export function positionOf(m) {
  const farm = perMin(m, "last_hits");
  if (!m.lane_role || farm == null) return null;
  if (m.lane_role === 2) return farm >= 2.5 ? 2 : 4;
  if (m.lane_role === 1) return farm >= 4 ? 1 : 5;
  return farm >= 3.2 ? 3 : 4;
}

export function prepareMatches(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter((m) => m && m.player_slot != null && m.radiant_win != null && m.duration > 600)
    .map((m) => ({ ...m, won: (m.player_slot < 128) === m.radiant_win, pos: positionOf(m), farm: perMin(m, "last_hits"), damage: perMin(m, "hero_damage") }))
    .sort((a, b) => (a.start_time || 0) - (b.start_time || 0));
}

/* Насколько меняется винрейт, когда показатель хороший и когда плохой. Порог — медиана игрока. */
function split(list, value, lowerIsBetter) {
  const known = list.filter((m) => value(m) != null);
  if (known.length < 16) return null;
  const sorted = known.map(value).sort((a, b) => a - b);
  const mid = sorted[Math.floor((sorted.length - 1) / 2)];
  const low = known.filter((m) => value(m) <= mid), high = known.filter((m) => value(m) > mid);
  if (low.length < 8 || high.length < 8) return null;
  const good = lowerIsBetter ? low : high, bad = lowerIsBetter ? high : low;
  const gap = rate(good) - rate(bad);
  // случайный разброс: показываем только то, что заметно больше него
  const noise = Math.sqrt(0.25 / good.length + 0.25 / bad.length);
  return { mid, good: rate(good), bad: rate(bad), gap, solid: gap > noise * 2, games: known.length };
}

export const METRICS = {
  deaths: { value: (m) => m.deaths, lower: true, ok: (m, t) => m.deaths <= t, goal: (t) => `не больше ${t} смертей за игру` },
  farm: { value: (m) => m.farm, lower: false, ok: (m, t) => m.farm >= t, goal: (t) => `не меньше ${t.toFixed(1).replace(".", ",")} крипов в минуту` },
  lane: { value: (m) => m.lane_efficiency_pct, lower: false, ok: (m, t) => m.lane_efficiency_pct >= t, goal: (t) => `забрать не меньше ${t}% золота на линии` },
  wards: { value: (m) => m.purchase_ward_observer, lower: false, ok: (m, t) => m.purchase_ward_observer >= t, goal: (t) => `купить не меньше ${t} обзорных вардов` },
  fights: { value: (m) => ((m.kills + m.assists) / m.duration) * 60, lower: false, ok: (m, t) => ((m.kills + m.assists) / m.duration) * 60 >= t, goal: (t) => `не меньше ${Math.round(t * 40)} убийств и помощи за 40 минут` },
};

const pct = (v) => `${Math.round(v * 100)}%`;
const n1 = (v) => v.toFixed(1).replace(".", ",");
const TEXT = {
  deaths: (s) => ({ title: "Лишние смерти", text: `Когда умираешь не больше ${s.mid} раз, побед ${pct(s.good)}. Когда чаще, ${pct(s.bad)}.`, action: "Перед каждым выходом с линии спроси себя, видно ли трёх врагов на карте. Если нет, бей крипов у своей башни.", target: s.mid }),
  farm: (s) => ({ title: "Мало крипов", text: `При фарме выше ${n1(s.mid)} крипа в минуту побед ${pct(s.good)}, ниже ${pct(s.bad)}.`, action: "Между драками сразу иди к ближайшей волне, потом в лес. Не стой с командой, если драка не начинается за 20 секунд.", target: Math.round((s.mid + 0.1) * 10) / 10 }),
  lane: (s) => ({ title: "Слабая линия", text: `Когда забираешь больше ${Math.round(s.mid)}% золота на линии, побед ${pct(s.good)}, иначе ${pct(s.bad)}.`, action: "Первые пять минут думай только о добивании. Размен здоровьем начинай, когда у врага потрачены способности.", target: Math.round(s.mid) + 1 }),
  wards: (s) => ({ title: "Мало обзора", text: `Когда покупаешь больше ${s.mid} вардов, побед ${pct(s.good)}, иначе ${pct(s.bad)}.`, action: "Забирай варды сразу, как они появились в лавке, и ставь туда, куда команда пойдёт через минуту.", target: Math.round(s.mid) + 1 }),
  fights: (s) => ({ title: "Редко участвуешь в драках", text: `Когда участвуешь в убийствах чаще обычного, побед ${pct(s.good)}, реже ${pct(s.bad)}.`, action: "Держи телепорт всегда. Начинается драка рядом с башней: телепорт сразу, а не через десять секунд.", target: Math.round((s.mid + 0.005) * 100) / 100 }),
};

export function analyzeHero(matches, pos) {
  const list = pos ? matches.filter((m) => m.pos === pos) : matches;
  const games = list.length;
  if (!games) return { games: 0 };
  const support = pos === 4 || pos === 5;
  const sum = (key) => list.reduce((t, m) => t + (m[key] || 0), 0);

  // смерти, участие в драках и фарм смешиваются с длительностью мало, если делить на минуты,
  // но порог в смертях игроку понятнее в штуках
  const keys = support ? ["deaths", "wards", "fights"] : ["deaths", "farm", "lane", "fights"];
  const checks = keys.map((key) => ({ key, s: split(list, METRICS[key].value, METRICS[key].lower) })).filter((x) => x.s);
  const problems = checks.filter((x) => x.s.solid && x.s.gap >= 0.1).sort((a, b) => b.s.gap - a.s.gap).map((x) => ({ key: x.key, gap: x.s.gap, ...TEXT[x.key](x.s) }));

  const byLength = [["до 30 минут", 0, 1800], ["30–45 минут", 1800, 2700], ["дольше 45 минут", 2700, 1e9]].map(([label, from, to]) => {
    const part = list.filter((m) => m.duration >= from && m.duration < to);
    return { label, games: part.length, wins: part.filter((m) => m.won).length };
  }).filter((x) => x.games >= 3);

  const recent = list.slice(-10), older = list.slice(0, -10);
  const trend = older.length >= 10 ? { now: rate(recent), before: rate(older), deathsNow: avg(recent.map((m) => m.deaths)), deathsBefore: avg(older.map((m) => m.deaths)) } : null;

  const foes = new Map(), friends = new Map();
  list.forEach((m) => Object.entries(m.heroes || {}).forEach(([slot, h]) => {
    if (!h?.hero_id || Number(slot) === m.player_slot) return;
    const same = (Number(slot) < 128) === (m.player_slot < 128);
    const map = same ? friends : foes;
    const row = map.get(h.hero_id) || { id: h.hero_id, games: 0, wins: 0 };
    row.games += 1; if (m.won) row.wins += 1;
    map.set(h.hero_id, row);
  }));
  const enough = Math.max(3, Math.round(games / 25));
  // подтягиваем к среднему винрейту, чтобы три случайные игры не становились выводом
  const base = rate(list);
  const strength = (r) => (r.wins + base * 5) / (r.games + 5) - base;
  const top = (map, dir) => [...map.values()].filter((r) => r.games >= enough).map((r) => ({ ...r, lift: strength(r) }))
    .filter((r) => r.lift * dir > 0.05).sort((a, b) => (b.lift - a.lift) * dir).slice(0, 5);

  return {
    games, wins: list.filter((m) => m.won).length, rate: base, list, support,
    kda: (sum("kills") + sum("assists")) / Math.max(1, sum("deaths")),
    kills: sum("kills") / games, deaths: sum("deaths") / games, assists: sum("assists") / games,
    gpm: avg(list.map((m) => m.gold_per_min)), xpm: avg(list.map((m) => m.xp_per_min)), farm: avg(list.map((m) => m.farm)),
    damage: avg(list.map((m) => m.damage)), tower: avg(list.map((m) => m.tower_damage)), lane: avg(list.map((m) => m.lane_efficiency_pct)),
    wards: avg(list.map((m) => m.purchase_ward_observer)),
    problems, byLength, trend, hard: top(foes, -1), easy: top(foes, 1), partners: top(friends, 1),
  };
}

/* Какую долю игроков обгоняет значение. table — [{ percentile, value }] по возрастанию. */
export function percentileOf(table, value) {
  if (!Array.isArray(table) || value == null) return null;
  const rows = table.filter((r) => r.value != null).map((r) => ({ p: Number(r.percentile), v: Number(r.value) })).sort((a, b) => a.v - b.v);
  if (rows.length < 3) return null;
  if (value <= rows[0].v) return rows[0].p;
  for (let i = 1; i < rows.length; i += 1) {
    if (value <= rows[i].v) {
      const span = rows[i].v - rows[i - 1].v || 1;
      return rows[i - 1].p + ((value - rows[i - 1].v) / span) * (rows[i].p - rows[i - 1].p);
    }
  }
  return rows[rows.length - 1].p;
}

/* Цель считается по играм, сыгранным после того, как её поставили. */
export function goalProgress(goal, matches) {
  const metric = goal && METRICS[goal.key];
  if (!metric) return null;
  const after = matches.filter((m) => m.start_time > goal.since && (!goal.pos || !m.pos || m.pos === goal.pos) && metric.value(m) != null).slice(0, 5);
  return { played: after.length, done: after.filter((m) => metric.ok(m, goal.target)).length, results: after.map((m) => metric.ok(m, goal.target)), text: metric.goal(goal.target) };
}
