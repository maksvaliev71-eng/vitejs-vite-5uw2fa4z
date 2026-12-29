// Vercel serverless function → api/pairs.js
//
// Статистика пар героев по обычным матчам: кто кого обыгрывает и кто с кем сочетается.
// Источник — открытый SQL-доступ OpenDota. Ответ хранится в сети Vercel сутки, поэтому
// к OpenDota уходит всего несколько запросов в день, сколько бы людей ни открыло сайт.
//   /api/pairs?part=0..3      очередной кусок свежих матчей (около 80 тысяч)
//   /api/pairs?part=bench&hero=1&role=core  обычные показатели героя в роли
//   /api/pairs?part=roles     на каких позициях играют героев (по разобранным матчам)

export const config = { maxDuration: 60 };

const WINDOW = 200000;

function send(res, status, body, cache) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", cache || "no-store");
  res.end(JSON.stringify(body));
}

async function explore(sql) {
  const url = `https://api.opendota.com/api/explorer?sql=${encodeURIComponent(sql.replace(/\s+/g, " ").trim())}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(50000), headers: { "User-Agent": "DraftHex (+https://draft-hex-dota.ru)" } });
  if (!r.ok) throw new Error(`OpenDota HTTP ${r.status}`);
  const json = await r.json();
  if (json.err) throw new Error(String(json.err));
  return json.rows || [];
}

/* Ранги группами: по одному рангу матчей на каждую пару героев слишком мало. */
const RANKS = { low: "avg_rank_tier < 40", mid: "avg_rank_tier >= 40 AND avg_rank_tier < 60", high: "avg_rank_tier >= 60" };
/* Дата последнего патча, вместе с буквенными: матчи до него не считаем. */
async function patchStart() {
  try {
    const r = await fetch("https://www.dota2.com/datafeed/patchnoteslist?language=english", { signal: AbortSignal.timeout(6000) });
    const last = Math.max(...((await r.json()).patches || []).map((p) => Number(p.patch_timestamp)).filter(Number.isFinite));
    return Number.isFinite(last) ? last : 0;
  } catch { return 0; }
}
const range = (lo, hi, extra = "") => `match_id > ${lo} AND match_id <= ${hi}${extra}`;
const vsSql = (lo, hi, extra) => `
  SELECT a.h AS a, b.h AS b, count(*) AS g, sum(CASE WHEN m.radiant_win THEN 1 ELSE 0 END) AS w
  FROM (SELECT radiant_win, radiant_team, dire_team FROM public_matches WHERE ${range(lo, hi, extra)}) m,
  unnest(m.radiant_team) a(h), unnest(m.dire_team) b(h) GROUP BY 1, 2`;
const withSql = (lo, hi, extra) => `
  SELECT a.h AS a, b.h AS b, count(*) AS g, sum(CASE WHEN m.win THEN 1 ELSE 0 END) AS w
  FROM (SELECT radiant_team AS team, radiant_win AS win FROM public_matches WHERE ${range(lo, hi, extra)}
        UNION ALL SELECT dire_team, NOT radiant_win FROM public_matches WHERE ${range(lo, hi, extra)}) m,
  unnest(m.team) a(h), unnest(m.team) b(h) WHERE a.h < b.h GROUP BY 1, 2`;
/* Трое с лучшим фармом в команде — коры, их роль даёт линия. Поддержка на лёгкой линии —
   пятая позиция, остальные — четвёртая. */
const rolesSql = (since) => `
  SELECT hero_id AS h, pos, count(*) AS g FROM (
    SELECT hero_id, CASE WHEN rk <= 3 THEN lane_role WHEN lane_role = 1 THEN 5 ELSE 4 END AS pos FROM (
      SELECT pm.hero_id, pm.lane_role,
        rank() OVER (PARTITION BY pm.match_id, pm.player_slot < 128 ORDER BY pm.last_hits DESC) AS rk
      FROM player_matches pm JOIN matches m ON m.match_id = pm.match_id
      WHERE m.start_time > ${since} AND pm.lane_role BETWEEN 1 AND 3) q) z
  GROUP BY 1, 2`;

export function packPairs(vsRows, withRows) {
  const ids = [...new Set(vsRows.flatMap((r) => [Number(r.a), Number(r.b)]))].filter((id) => id > 0).sort((a, b) => a - b);
  const at = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const size = (n * (n - 1)) / 2;
  const cell = (i, j) => (i * (2 * n - i - 1)) / 2 + (j - i - 1); // i < j
  const vsGames = Array(size).fill(0), vsWins = Array(size).fill(0), withGames = Array(size).fill(0), withWins = Array(size).fill(0);
  let games = 0;
  vsRows.forEach((r) => {
    const i = at.get(Number(r.a)), j = at.get(Number(r.b)), g = Number(r.g), w = Number(r.w);
    if (i == null || j == null || i === j) return;
    games += g;
    if (i < j) { vsGames[cell(i, j)] += g; vsWins[cell(i, j)] += w; }
    else { vsGames[cell(j, i)] += g; vsWins[cell(j, i)] += g - w; }
  });
  withRows.forEach((r) => {
    const i = at.get(Number(r.a)), j = at.get(Number(r.b));
    if (i == null || j == null || i === j) return;
    const k = i < j ? cell(i, j) : cell(j, i);
    withGames[k] += Number(r.g); withWins[k] += Number(r.w);
  });
  return { ids, matches: Math.round(games / 25), vsGames, vsWins, withGames, withWins };
}

export default async function handler(req, res) {
  const query = new URL(req.url, "http://localhost").searchParams;
  const part = query.get("part") || "0";
  const day = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=259200";
  try {
    if (part === "bench") {
      const hero = query.get("hero") || "", role = query.get("role") || "";
      if (!/^\d{1,3}$/.test(hero) || !["core", "support"].includes(role)) return send(res, 400, { error: "Неверный параметр" });
      const r = await fetch(`https://api.opendota.com/api/benchmarks?hero_id=${hero}&role=${role}`, { signal: AbortSignal.timeout(10000), headers: { "User-Agent": "DraftHex (+https://draft-hex-dota.ru)" } });
      if (!r.ok) throw new Error(`OpenDota HTTP ${r.status}`);
      const { result } = await r.json();
      if (!Array.isArray(result?.gold_per_min) || !result.gold_per_min.some((x) => x.value)) throw new Error("Нет показателей");
      return send(res, 200, { result }, day);
    }
    if (part === "roles") {
      const long = Math.floor(Date.now() / 86400000) * 86400 - 120 * 86400;
      const read = async (since) => {
        const roles = {};
        (await explore(rolesSql(since))).forEach((r) => {
          const pos = Number(r.pos);
          if (pos >= 1 && pos <= 5) (roles[r.h] ||= [0, 0, 0, 0, 0])[pos - 1] = Number(r.g);
        });
        return roles;
      };
      // сначала только текущий патч, а сразу после его выхода последние четыре месяца
      let roles = await read(Math.max(long, await patchStart()));
      if (Object.keys(roles).length < 60) roles = await read(long);
      if (Object.keys(roles).length < 60) throw new Error("Мало данных о позициях");
      return send(res, 200, { roles }, day);
    }
    if (!/^[0-3]$/.test(part)) return send(res, 400, { error: "Неверный параметр" });
    const rank = query.get("rank") || "";
    if (rank && !RANKS[rank]) return send(res, 400, { error: "Неверный ранг" });
    const back = (Number(part) + 1) * WINDOW;
    const [[edge], patch] = await Promise.all([
      explore(`WITH m AS (SELECT max(match_id) AS id FROM public_matches) SELECT m.id AS id, (SELECT min(start_time) FROM public_matches WHERE match_id > m.id - ${back} AND match_id <= m.id - ${back} + 3000) AS since FROM m`)
        .catch(() => explore("SELECT max(match_id) AS id FROM public_matches")), patchStart(),
    ]);
    const newest = Number(edge?.id), since = Math.max(Number(edge?.since) || 0, patch);
    if (!newest) throw new Error("OpenDota не вернул матчи");
    const hi = newest - Number(part) * WINDOW, lo = hi - WINDOW;
    const extra = `${patch ? ` AND start_time >= ${patch}` : ""}${rank ? ` AND ${RANKS[rank]}` : ""}`;
    const [vs, together] = await Promise.all([explore(vsSql(lo, hi, extra)), explore(withSql(lo, hi, extra))]);
    const body = packPairs(vs, together);
    if (body.matches < (rank ? 1500 : 5000)) throw new Error(`Мало матчей: ${body.matches}`);
    return send(res, 200, { ...body, since, patch, updated: Date.now() }, day);
  } catch (e) {
    return send(res, 502, { error: String(e.message || e) });
  }
}
