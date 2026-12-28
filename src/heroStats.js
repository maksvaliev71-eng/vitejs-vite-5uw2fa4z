/* Разбор всех игр игрока на одном герое. Каждый вывод опирается на его собственные матчи:
   если игр мало или разница невелика, вывод не показывается. */

export const HERO_FIELDS = [
  "kills", "deaths", "assists", "gold_per_min", "xp_per_min", "last_hits", "duration", "lane_role", "lane_efficiency_pct",
  "hero_damage", "tower_damage", "purchase_ward_observer", "purchase_ward_sentry", "heroes", "start_time", "radiant_win", "player_slot", "hero_id",
];

const perMin = (m, key) => (m.duration > 0 && m[key] != null ? (m[key] / m.duration) * 60 : null);
const avg = (list) => { const x = list.filter((v) => v != null); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null; };
const rate = (list) => (list.length ? list.filter((m) => m.won).length / list.length : null);

/* Кор или поддержка. Одного фарма мало: четвёрка на Magnus или Muerta добивает почти как тройка.
   Складываем признаки: варды, крипы, золото на линии, обычная роль героя в этом составе и подсказка игрока.
   Больше нуля — поддержка, около нуля — непонятно. */
const clamp = (v, k) => Math.max(-k, Math.min(k, v));
export function supportScore(m, guess = null, hint = null) {
  const farm = perMin(m, "last_hits");
  if (farm == null) return 0;
  let x = clamp((3.8 - farm) * 0.9, 2.5);
  if (m.lane_role) {
    const wards = ((m.purchase_ward_observer || 0) + 0.7 * (m.purchase_ward_sentry || 0)) / (m.duration / 600);
    x += wards >= 1.5 ? 3 : wards >= 0.8 ? 1.5 : wards < 0.3 ? -1.5 : 0;
    if (m.lane_efficiency_pct != null) x += clamp((58 - m.lane_efficiency_pct) / 12, 1.5);
  }
  if (guess) x += guess >= 4 ? 1 : -1;
  if (hint) x += hint === "support" ? 1.5 : -1.5;
  return x;
}

export function positionOf(m) {
  if (m.position_est >= 1 && m.position_est <= 5) return m.position_est;
  if (!m.lane_role || perMin(m, "last_hits") == null) return null;
  return inGroup(m, supportScore(m) > 0, null);
}
function inGroup(m, support, guess) {
  if (support) return m.lane_role === 1 ? 5 : m.lane_role ? 4 : guess >= 4 ? guess : 4;
  return m.lane_role >= 1 && m.lane_role <= 3 ? m.lane_role : guess && guess <= 3 ? guess : null;
}

/* Позиция каждой игры и откуда она известна: "you" указал игрок, "match" посчитано по всем десяти игрокам,
   "lane" по линии и вардам, "guess" по фарму и составу, null непонятно. */
export function withPositions(list, { manual = {}, known = () => null, guessOf = () => null, hint = null }) {
  return list.map((row) => {
    const exact = known(row), m = exact ? { ...row, trades: exact.trades, part: exact.part, wards: exact.wards } : row;
    const own = manual[m.match_id];
    if (own) return { ...m, pos: own, posBy: "you" };
    if (exact?.pos) return { ...m, pos: exact.pos, posBy: "match" };
    const guess = guessOf(m);
    if (exact) return { ...m, pos: inGroup(m, exact.support, guess), posBy: "match" };
    const x = supportScore(m, guess, hint);
    if (Math.abs(x) < (m.lane_role ? 0.3 : 0.8)) return { ...m, pos: null, posBy: null };
    return { ...m, pos: inGroup(m, x > 0, guess), posBy: m.lane_role ? "lane" : "guess" };
  });
}

export function prepareMatches(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter((m) => m && m.player_slot != null && m.radiant_win != null && m.duration > 600)
    .map((m) => ({ ...m, won: (m.player_slot < 128) === m.radiant_win, pos: positionOf(m), farm: perMin(m, "last_hits"), damage: perMin(m, "hero_damage") }))
    .sort((a, b) => (a.start_time || 0) - (b.start_time || 0));
}

export const METRICS = {
  deaths: { value: (m) => m.deaths, lower: true, ok: (m, t) => m.deaths <= t, goal: (t) => `не больше ${t} смертей за игру` },
  farm: { value: (m) => m.farm, lower: false, ok: (m, t) => m.farm >= t, goal: (t) => `не меньше ${t.toFixed(1).replace(".", ",")} крипов в минуту` },
  lane: { value: (m) => m.lane_efficiency_pct, lower: false, ok: (m, t) => m.lane_efficiency_pct >= t, goal: (t) => `забрать не меньше ${t}% золота на линии` },
  wards: { value: (m) => m.purchase_ward_observer, lower: false, ok: (m, t) => m.purchase_ward_observer >= t, goal: (t) => `купить не меньше ${t} обзорных вардов` },
};

const n1 = (v) => v.toFixed(1).replace(".", ",");

/* Ошибка определяется уровнем игры, а не связью с победами. В проигранных матчах умирают чаще
   и убивают меньше у всех, поэтому такая связь нашлась бы на любом герое и ничего не значила.
   Для каждой проверки: value(m) — плохой ли матч, null — данных нет. */
const minutes = (m) => m.duration / 60;
const CHECKS = {
  deaths: {
    // поддержка умирает чаще коров, для неё граница мягче
    bad: (m) => { const lost = m.deaths - (m.trades || 0); return m.deaths == null ? null : lost >= minutes(m) / (m.pos >= 4 ? 4 : 5) && lost >= 6; },
    text: (r) => ({ title: "Лишние смерти", text: `Слишком много смертей в ${r.bad} из ${r.known} игр. В среднем ${n1(r.avg((m) => m.deaths))} за игру.`, action: "Перед каждым выходом с линии спроси себя, видно ли трёх врагов на карте. Если нет, бей крипов у своей башни.", target: Math.max(4, Math.round(r.avg(minutes) / 6.5)) }),
  },
  lane: {
    only: (m) => m.pos != null && m.pos <= 3,
    bad: (m) => (m.lane_efficiency_pct == null ? null : m.lane_efficiency_pct < 50),
    text: (r) => ({ title: "Слабая линия", text: `В ${r.bad} из ${r.known} игр забрал меньше половины золота на линии.`, action: "Первые пять минут думай только о добивании. Размен здоровьем начинай, когда у врага потрачены способности.", target: 55 }),
  },
  wards: {
    only: (m) => m.pos >= 4,
    bad: (m) => (m.purchase_ward_observer == null ? null : m.purchase_ward_observer < minutes(m) / 10),
    text: (r) => ({ title: "Мало обзора", text: `В ${r.bad} из ${r.known} игр куплено меньше одного обзорного варда на десять минут.`, action: "Забирай варды сразу, как они появились в лавке, и ставь туда, куда команда пойдёт через минуту.", target: Math.max(3, Math.round(r.avg(minutes) / 7)) }),
  },
};

/* Показываем то, что повторяется: не меньше пяти матчей и чаще, чем в каждом третьем. */
export function problemsOf(list, keys) {
  return keys.map((key) => {
    const c = CHECKS[key];
    const known = list.filter((m) => (!c.only || c.only(m)) && c.bad(m) != null);
    const bad = known.filter((m) => c.bad(m)).length;
    if (known.length < 10 || bad < 5 || bad / known.length < 0.35) return null;
    return { key, gap: bad / known.length, ...c.text({ bad, known: known.length, avg: (f) => avg(known.map(f)) }) };
  }).filter(Boolean).sort((a, b) => b.gap - a.gap);
}

/* Фарм сравниваем с игроками на том же герое: percentile — какую долю из них обгоняешь. */
export function farmProblem(farm, percentile, sameRank) {
  if (farm == null || percentile == null || percentile >= 0.35) return null;
  return { key: "farm", gap: 1 - percentile, title: "Мало крипов", text: `${n1(farm)} крипа в минуту: больше, чем у ${Math.round(percentile * 100)}% ${sameRank ? "игроков твоего ранга" : "игроков"} на этом герое.`, action: "Между драками сразу иди к ближайшей волне, потом в лес. Не стой с командой, если драка не начинается за 20 секунд.", target: Math.round(farm * 1.1 * 10) / 10 };
}

export function analyzeHero(matches, pos) {
  const list = pos ? matches.filter((m) => m.pos === pos) : matches;
  const games = list.length;
  if (!games) return { games: 0 };
  const support = pos === 4 || pos === 5;
  const sum = (key) => list.reduce((t, m) => t + (m[key] || 0), 0);

  const problems = problemsOf(list, ["deaths", "lane", "wards"]);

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

/* Одна формула оценки, 1–10, для матча и для героя. В матче она считается по одной игре,
   на герое — по каждой доступной, потом берётся среднее. Если показатель неизвестен
   (нет реплея — нет вардов), его вес делят остальные. */
const mean = (list) => { const x = list.filter((v) => v != null && !Number.isNaN(v)); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null; };
const WEIGHTS = { core: { bench: 0.5, part: 0.25, alive: 0.25 }, support: { bench: 0.25, part: 0.35, alive: 0.2, wards: 0.2 } };

/* когда у команды всего несколько убийств, доля участия ничего не доказывает */
export const partOf = (own, team) => Math.min(1, (own + 4) / (team + 10) / 0.75);

/* g: support, minutes, показатели в минуту, deaths без удачных разменов, part 0..1 или null, wards штук или null.
   table — обычные показатели игроков на этом герое в этой роли; spare — запасные доли из самого матча. */
export function gradeGame(g, table, spare = {}) {
  const at = (key, value) => (table ? percentileOf(table[key], value) : null) ?? spare[key] ?? null;
  const farm = mean(g.support ? [at("xp_per_min", g.xpm)] : [at("gold_per_min", g.gpm), at("xp_per_min", g.xpm), at("last_hits_per_min", g.lh)]);
  const fight = mean([at("hero_damage_per_min", g.damage), at("kills_per_min", g.kills / g.minutes), g.support ? null : at("tower_damage", g.tower)]);
  const bench = farm == null || fight == null ? farm ?? fight : g.support ? (farm + 2 * fight) / 3 : (farm + fight) / 2;
  const alive = 1 - Math.min(1, (Math.max(0, g.deaths) / g.minutes) * 40 / 12);
  const wards = g.support && g.wards != null ? Math.min(1, g.wards / (g.minutes * 0.6)) : null;
  const values = { bench, part: g.part, alive, wards };
  let sum = 0, weight = 0;
  Object.entries(WEIGHTS[g.support ? "support" : "core"]).forEach(([key, w]) => { if (values[key] != null) { sum += w * values[key]; weight += w; } });
  return { support: g.support, farm, fight, bench, part: g.part, alive, wards, score: 1 + 9 * (sum / weight) };
}

export function scoreHero(list, tables) {
  if (!tables || !list?.length) return null;
  const games = list.map((m) => {
    const minutes = (m.duration || 0) / 60, support = m.pos >= 4, table = support ? tables.support : tables.core;
    if (minutes < 10 || !m.pos || !table) return null;
    const bought = m.lane_role ? (m.purchase_ward_observer || 0) + (m.purchase_ward_sentry || 0) : null;
    const row = {
      support, minutes, gpm: m.gold_per_min, xpm: m.xp_per_min, lh: m.farm, damage: m.damage, kills: m.kills || 0, tower: m.tower_damage,
      deaths: (m.deaths || 0) - (m.trades || 0), part: m.part ?? null, wards: m.wards ?? bought,
    };
    // динамику считаем одинаково для проверенных и непроверенных игр, иначе она врёт
    return { won: m.won, full: m.part != null, plain: gradeGame({ ...row, deaths: m.deaths || 0, part: null }, table).score, ...gradeGame(row, table) };
  }).filter((g) => g && g.bench != null);
  if (games.length < 3) return null;
  const of = (part, key = "score") => mean(part.map((g) => g[key]));
  const won = games.filter((g) => g.won), lost = games.filter((g) => !g.won);
  const same = games.every((g) => g.full) ? "score" : "plain";
  return {
    games: games.length, full: games.filter((g) => g.full).length, supports: games.filter((g) => g.support).length, score: of(games),
    recent: games.length >= 20 ? of(games.slice(-10), same) : null, before: games.length >= 20 ? of(games.slice(0, -10), same) : null,
    won: won.length >= 3 ? of(won) : null, lost: lost.length >= 3 ? of(lost) : null,
    parts: [["Фарм и опыт", of(games, "farm")], ["Урон и убийства", of(games, "fight")], ["Участие в убийствах", of(games, "part")], ["Выживание", of(games, "alive")], ["Варды", of(games, "wards")]].filter((x) => x[1] != null),
  };
}
