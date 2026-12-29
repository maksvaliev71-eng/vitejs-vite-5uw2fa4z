// База матчей и ночной сбор. Работает только на своём сервере, лишних программ не требует: SQLite встроен в Node.
// Каждую ночь: новые матчи про-команд, матчи отдельных известных игроков и немного обычных рейтинговых игр.
// У обычных игроков имена и номера аккаунтов не сохраняются.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { positionsFrom } from "../src/positions.js";

const OD = process.env.OPENDOTA_URL || "https://api.opendota.com/api/";
const DAY = 86400;
const KEEP_FROM = 120 * DAY;                 // про-матчи берём за последние четыре месяца
const NIGHT = { calls: 1500, ranked: 300 };  // дневной лимит OpenDota 3000, остаток нужен игрокам
const LEAVE = 800;                           // столько запросов в сутки сбор не трогает
const GAP = Number(process.env.COLLECT_GAP_MS) || 2000; // не больше 30 запросов в минуту из 60: остальное нужно самому сайту
const WATCH = ["Yatoro", "Satanic", "Collapse", "Miposhka", "Larl", "Dendi"];
const now = () => Math.floor(Date.now() / 1000);
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms).unref?.(); });
const log = (...a) => console.log(new Date().toISOString(), "база:", ...a);

export function openBase(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, "matches.db"));
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS stats (key TEXT PRIMARY KEY, at INTEGER, body TEXT);
    CREATE TABLE IF NOT EXISTS queue (match_id INTEGER PRIMARY KEY, kind TEXT, tries INTEGER DEFAULT 0, after INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS pros (account_id INTEGER PRIMARY KEY, name TEXT, team TEXT);
    CREATE TABLE IF NOT EXISTS matches (match_id INTEGER PRIMARY KEY, kind TEXT, start INTEGER, duration INTEGER, patch INTEGER, radiant_win INTEGER, league TEXT, radiant TEXT, dire TEXT, rank INTEGER, gold TEXT, fights INTEGER);
    CREATE TABLE IF NOT EXISTS plays (match_id INTEGER, slot INTEGER, hero INTEGER, pos INTEGER, won INTEGER, account_id INTEGER, name TEXT, team TEXT,
      kills INTEGER, deaths INTEGER, assists INTEGER, gpm INTEGER, xpm INTEGER, lh INTEGER, worth INTEGER, damage INTEGER, tower INTEGER, part REAL, lane INTEGER, lane_eff INTEGER,
      lh10 INTEGER, gold10 INTEGER, xp10 INTEGER, lh20 INTEGER, gold20 INTEGER, xp20 INTEGER, obs INTEGER, sen INTEGER, stuns REAL, final TEXT, bought TEXT, detail TEXT, PRIMARY KEY (match_id, slot));
    CREATE INDEX IF NOT EXISTS plays_hero ON plays (hero, pos);
    CREATE INDEX IF NOT EXISTS plays_account ON plays (account_id) WHERE account_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS matches_kind ON matches (kind, start);`);
  return db;
}
const metaOf = (db) => ({
  get: (key) => { const r = db.prepare("SELECT value FROM meta WHERE key = ?").get(key); return r ? JSON.parse(r.value) : null; },
  set: (key, value) => db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value)),
});

/* Ранг одним числом: Рекрут 1 = 6, Рекрут 5 = 10, Страж 1 = 11 и так далее, Титан = 41. */
const rankCode = (tier) => (tier >= 80 ? 41 : Math.floor(tier / 10) * 5 + (tier % 10));
export const medalOf = (code) => (code == null ? null : Math.min(8, Math.max(1, Math.ceil(code / 5) - 1)));
const medalCounts = (db) => { const out = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((m) => [m, 0])); db.prepare("SELECT rank, count(*) AS n FROM matches WHERE kind = 'rank' AND rank IS NOT NULL GROUP BY rank").all().forEach((r) => { out[medalOf(r.rank)] += r.n; }); return out; };

/* Поровну матчей каждого ранга: первым берём тот ранг, которого в базе меньше всего. */
export function balanceRanks(candidates, have, limit) {
  const by = {}, count = { ...have }, out = [];
  candidates.forEach(({ id, medal }) => { (by[medal] ||= []).push(id); });
  while (out.length < limit) {
    const medal = Object.keys(by).filter((m) => by[m].length).sort((a, b) => count[a] - count[b])[0];
    if (!medal) break;
    out.push(by[medal].shift()); count[medal] += 1;
  }
  return out;
}

/* ---------- один матч ---------- */
const CHEAP = /^(tango|flask|clarity|enchanted_mango|faerie_fire|tpscroll|branches|ward_|dust|smoke|recipe_|blood_grenade|famango|infused_raindrop|bottle$|courier)/;
const whole = (v) => (Number.isFinite(v) ? Math.round(v) : null);
const at = (list, minute) => (Array.isArray(list) && list.length > minute ? whole(list[minute]) : null);

export function saveMatch(db, m, kind) {
  const players = (m.players || []).filter((p) => p.hero_id);
  if (players.length !== 10 || !(m.duration > 900) || m.radiant_win == null) return "skip";
  if (!players.some((p) => Array.isArray(p.purchase_log) && p.purchase_log.length)) return "raw"; // реплей ещё не разобран
  const pro = kind === "pro", positions = positionsFrom({ ...m, players });
  const tiers = players.map((p) => p.rank_tier).filter(Boolean);
  const rank = tiers.length ? Math.round(tiers.reduce((t, x) => t + rankCode(x), 0) / tiers.length) : null;
  const team = (radiant) => m[radiant ? "radiant_team" : "dire_team"]?.name || m[radiant ? "radiant_name" : "dire_name"] || null;
  const known = db.prepare("SELECT name FROM pros WHERE account_id = ?");
  db.exec("BEGIN");
  try {
    db.prepare("INSERT OR REPLACE INTO matches VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(m.match_id, kind, m.start_time || 0, m.duration, m.patch ?? null, m.radiant_win ? 1 : 0, pro ? m.league?.name || null : null, pro ? team(true) : null, pro ? team(false) : null, rank, JSON.stringify(m.radiant_gold_adv || []), (m.teamfights || []).length);
    const add = db.prepare(`INSERT OR REPLACE INTO plays VALUES (${Array(32).fill("?").join(",")})`);
    players.forEach((p, i) => {
      const radiant = p.player_slot < 128, first = {};
      (p.purchase_log || []).forEach((e) => { if (!CHEAP.test(e.key) && first[e.key] == null) first[e.key] = e.time; });
      const spots = (l) => (l || []).map((w) => [w.time, Math.round(w.x), Math.round(w.y)]);
      add.run(
        m.match_id, p.player_slot, p.hero_id, positions[i], radiant === Boolean(m.radiant_win) ? 1 : 0,
        pro ? p.account_id || null : null, pro ? known.get(p.account_id || 0)?.name || p.name || p.personaname || null : null, pro ? team(radiant) : null,
        p.kills || 0, p.deaths || 0, p.assists || 0, p.gold_per_min || 0, p.xp_per_min || 0, p.last_hits || 0, whole(p.net_worth), whole(p.hero_damage), whole(p.tower_damage), p.teamfight_participation ?? null, p.lane_role || null, p.lane_efficiency_pct ?? null,
        at(p.lh_t, 10), at(p.gold_t, 10), at(p.xp_t, 10), at(p.lh_t, 20), at(p.gold_t, 20), at(p.xp_t, 20), (p.obs_log || []).length, (p.sen_log || []).length, p.stuns ?? null,
        JSON.stringify([0, 1, 2, 3, 4, 5].map((n) => p[`item_${n}`]).filter(Boolean)), JSON.stringify(first),
        JSON.stringify({ skills: p.ability_upgrades_arr || [], obs: spots(p.obs_log), sen: spots(p.sen_log), gold: (p.gold_t || []).filter((_, k) => k % 5 === 0), lh: (p.lh_t || []).filter((_, k) => k % 5 === 0), used: p.item_uses || {}, buyback: (p.buyback_log || []).map((b) => b.time) }),
      );
    });
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  return "ok";
}

/* ---------- ночной сбор ---------- */
export async function collect(db, { calls = NIGHT.calls, ranked = NIGHT.ranked, dir = "." } = {}) {
  const meta = metaOf(db);
  const run = meta.get("running") || { started: now(), calls: 0, saved: 0, ranked: 0, step: "lists" };
  const keep = () => meta.set("running", run);
  let slow = 0;
  class Stop extends Error {}
  class Pause extends Stop {} // временная помеха: через час продолжим с того же места
  /* Лимит OpenDota обнуляется в начале каждой минуты. */
  const nextMinute = () => sleep(process.env.COLLECT_GAP_MS ? 20 : 62000 - (Date.now() % 60000));
  const ask = async (what) => {
    if (run.calls >= calls) throw new Stop("норма на сегодня собрана");
    for (let fails = 0, waits = 0; ;) {
      await sleep(GAP * (1 + fails * 10));
      let r;
      try { r = await fetch(OD + what, { signal: AbortSignal.timeout(60000), headers: { "User-Agent": "DraftHex (+https://draft-hex-dota.ru)" } }); } catch (e) { fails += 1; if (fails >= 3) throw new Pause(`OpenDota не отвечает: ${e.message}`); continue; }
      const head = (name) => (r.headers.get(name) == null ? null : Number(r.headers.get(name)));
      const day = head("x-rate-limit-remaining-day"), minute = head("x-rate-limit-remaining-minute");
      if (day != null && day < LEAVE) slow = Math.max(1, day);
      if (r.status === 429) {
        if (slow) throw new Stop("дневной лимит OpenDota почти исчерпан");
        waits += 1;
        if (waits > 8) throw new Pause("OpenDota просит подождать");
        await nextMinute();
        continue;
      }
      run.calls += 1;
      if (r.ok) { const data = await r.json(); if (minute != null && minute < 10) await nextMinute(); return data; }
      if (r.status === 404) return null;
      fails += 1;
      if (fails >= 3) return null;
    }
  };
  const has = db.prepare("SELECT 1 FROM matches WHERE match_id = ? UNION SELECT 1 FROM queue WHERE match_id = ?");
  const push = db.prepare("INSERT OR IGNORE INTO queue (match_id, kind) VALUES (?, ?)");
  const pages = async (what, kind, limit, oldest, cursor) => {
    let less = cursor || null;
    for (let i = 0; i < limit; i += 1) {
      const rows = await ask(`${what}${less ? `?less_than_match_id=${less}` : ""}`);
      if (!Array.isArray(rows) || !rows.length) return { less, end: true };
      let fresh = 0;
      rows.forEach((r) => { if ((!oldest || r.start_time >= oldest) && !has.get(r.match_id, r.match_id)) { push.run(r.match_id, kind); fresh += 1; } });
      less = Math.min(...rows.map((r) => Number(r.match_id)));
      if (oldest && rows.every((r) => r.start_time < oldest)) return { less, end: true };
      if (!fresh && !cursor) break; // дошли до уже собранного
    }
    return { less, end: false };
  };
  let why = "всё новое собрано";
  try {
    if (run.step === "lists") {
      const pros = await ask("proPlayers");
      if (Array.isArray(pros) && pros.length) {
        const add = db.prepare("INSERT INTO pros VALUES (?,?,?) ON CONFLICT (account_id) DO UPDATE SET name = excluded.name, team = excluded.team");
        db.exec("BEGIN"); pros.forEach((p) => { if (p.account_id) add.run(p.account_id, p.name || p.personaname || null, p.team_name || null); }); db.exec("COMMIT");
      }
      const oldest = now() - KEEP_FROM;
      const head = await pages("proMatches", "pro", 6, oldest);
      const back = meta.get("back") || { less: head.less, end: head.end };
      if (!back.end) meta.set("back", await pages("proMatches", "pro", 12, oldest, back.less)); else meta.set("back", back);
      // известные игроки: их официальные матчи, даже если сейчас они на паузе
      for (const name of WATCH) {
        const ids = db.prepare("SELECT account_id FROM pros WHERE lower(name) = lower(?)").all(name);
        for (const { account_id: id } of ids.slice(0, 2)) {
          const rows = await ask(`players/${id}/matches?lobby_type=1&limit=60&significant=0`);
          (Array.isArray(rows) ? rows : []).forEach((r) => { if (!has.get(r.match_id, r.match_id)) push.run(r.match_id, "pro"); });
        }
      }
      if (ranked) {
        // свежие разобранные матчи, затем их средний ранг, затем поровну от Рекрута до Титана
        const ids = [];
        for (let i = 0, less = null; i < 30; i += 1) { // Рекруты и Стражи редко разбирают реплеи, поэтому ищем шире
          const rows = await ask(`parsedMatches${less ? `?less_than_match_id=${less}` : ""}`);
          if (!Array.isArray(rows) || !rows.length) break;
          rows.forEach((r) => ids.push(Number(r.match_id)));
          less = Math.min(...ids);
        }
        const fresh = ids.filter((id) => Number.isInteger(id) && !has.get(id, id)), known = [];
        for (let i = 0; i < fresh.length; i += 400) {
          const sql = `SELECT match_id AS id, avg_rank_tier AS t FROM public_matches WHERE avg_rank_tier IS NOT NULL AND match_id IN (${fresh.slice(i, i + 400).join(",")})`;
          const got = await ask(`explorer?sql=${encodeURIComponent(sql)}`);
          (got?.rows || []).forEach((r) => known.push({ id: Number(r.id), medal: Math.min(8, Math.max(1, Math.floor(Number(r.t) / 10))) }));
        }
        const chosen = known.length >= 50 ? balanceRanks(known, medalCounts(db), ranked) : fresh.slice(0, ranked);
        // номер в очереди задаёт порядок обхода, поэтому выбранное просто складываем
        chosen.forEach((id) => push.run(id, "rank"));
      }
      run.step = "matches"; keep();
    }
    const next = db.prepare("SELECT * FROM queue WHERE kind = ? AND after < ? ORDER BY match_id DESC LIMIT 1");
    const done = db.prepare("DELETE FROM queue WHERE match_id = ?");
    for (;;) {
      if (slow) throw new Stop(`оставляем игрокам ${slow} запросов`);
      try { const s = fs.statfsSync(dir); if (s.bavail * s.bsize < 3e9) throw new Stop("на диске осталось меньше 3 ГБ"); } catch (e) { if (e instanceof Stop) throw e; }
      // обычные игры берём вперемешку с про, чтобы к утру набралось и тех и других
      const kinds = run.ranked < ranked && run.calls % 4 === 0 ? ["rank", "pro"] : run.ranked < ranked ? ["pro", "rank"] : ["pro"];
      const row = next.get(kinds[0], now()) || (kinds[1] && next.get(kinds[1], now()));
      if (!row) break;
      const match = await ask(`matches/${row.match_id}`);
      if (row.kind === "rank") run.ranked += 1;
      const result = match ? saveMatch(db, match, row.kind) : "skip";
      if (result === "raw" && row.kind === "pro" && row.tries < 3) db.prepare("UPDATE queue SET tries = tries + 1, after = ? WHERE match_id = ?").run(now() + DAY / 2, row.match_id);
      else done.run(row.match_id);
      if (result === "ok") run.saved += 1;
      keep();
    }
  } catch (e) {
    why = e.message;
    if (!(e instanceof Stop)) console.error(e);
    if (e instanceof Pause) {
      run.pause = now() + 3600; keep();
      log(`собрано ${run.saved}, запросов ${run.calls}, пауза на час: ${why}`);
      return { ...run, why };
    }
  }
  db.prepare("DELETE FROM queue WHERE kind = 'rank'").run(); // завтра возьмём свежие
  const out = { started: run.started, finished: now(), calls: run.calls, saved: run.saved, why };
  meta.set("last", out);
  db.prepare("DELETE FROM meta WHERE key = 'running'").run();
  db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  log(`собрано ${out.saved}, запросов ${out.calls}, ${why}`);
  return out;
}

/* Ночь по Москве: с 2 до 6. Пустую базу начинаем наполнять сразу, прерванный сбор продолжаем. */
export function shouldRun(db, time = Date.now()) {
  const meta = metaOf(db), last = meta.get("last"), sec = Math.floor(time / 1000);
  const running = meta.get("running");
  if (running) return !(running.pause > sec);
  if (!last || (last.why === "OpenDota просит подождать" && sec - last.finished > 300)) return true;
  const hour = new Date(time).getUTCHours(), night = hour === 23 || hour < 3;
  if (night && sec - last.finished > 12 * 3600) return true;
  return db.prepare("SELECT count(*) AS n FROM matches").get().n < 100 && sec - last.finished > 3600;
}
export function startCollector(db, dir) {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { if (shouldRun(db)) await collect(db, { dir }); } catch (e) { console.error("база:", e); } finally { busy = false; }
  };
  setTimeout(tick, 20000).unref();
  setInterval(tick, 600000).unref();
}

/* ---------- ответы сайту ---------- */
const middle = (list) => { const x = list.filter((v) => v != null).sort((a, b) => a - b); return x.length ? x[Math.floor((x.length - 1) / 2)] : null; };

export function baseStatus(db) {
  const meta = metaOf(db), n = (sql) => db.prepare(sql).get().n;
  return {
    pro: n("SELECT count(*) AS n FROM matches WHERE kind = 'pro'"), ranked: n("SELECT count(*) AS n FROM matches WHERE kind = 'rank'"),
    ranks: medalCounts(db),
    pairs: n("SELECT count(*) AS n FROM stats"), pairsAll: PAIR_KEYS.length,
    waiting: n("SELECT count(*) AS n FROM queue"), players: n("SELECT count(DISTINCT account_id) AS n FROM plays WHERE account_id IS NOT NULL"),
    now: meta.get("running"), last: meta.get("last"),
  };
}

/* Как на герое играют про: сначала текущий патч, при нехватке игр последние четыре месяца. */
export function proHero(db, hero, pos = null) {
  const patch = db.prepare("SELECT max(patch) AS p FROM matches WHERE kind = 'pro'").get().p;
  const all = db.prepare(`SELECT p.*, m.start, m.patch, m.duration, m.league FROM plays p JOIN matches m USING (match_id) WHERE p.hero = ? AND m.kind = 'pro' AND m.start > ? ORDER BY m.start DESC LIMIT 600`).all(hero, now() - KEEP_FROM);
  const positions = {};
  all.forEach((r) => { if (r.pos) positions[r.pos] = (positions[r.pos] || 0) + 1; });
  const fits = all.filter((r) => !pos || r.pos === pos), current = fits.filter((r) => patch != null && r.patch === patch);
  const rows = current.length >= 15 ? current : fits;
  const items = {};
  rows.forEach((r) => Object.entries(JSON.parse(r.bought)).forEach(([key, time]) => { const x = (items[key] ||= { times: [], wins: 0 }); x.times.push(time); x.wins += r.won; }));
  const mid = (key) => middle(rows.map((r) => r[key]));
  return {
    hero, pos, games: rows.length, wins: rows.filter((r) => r.won).length, scope: current.length >= 15 ? "patch" : "months", positions,
    middle: Object.fromEntries(["lh10", "gold10", "lh20", "gold20", "gpm", "xpm", "kills", "deaths", "assists", "part", "obs", "sen"].map((k) => [k, mid(k)])),
    items: Object.entries(items).map(([key, x]) => ({ key, games: x.times.length, wins: x.wins, time: middle(x.times) })).filter((x) => x.games >= Math.max(2, rows.length * 0.1)).sort((a, b) => b.games - a.games).slice(0, 160),
    recent: rows.slice(0, 6).map((r) => ({ match_id: r.match_id, name: r.name, team: r.team, pos: r.pos, won: r.won, kills: r.kills, deaths: r.deaths, assists: r.assists, start: r.start, duration: r.duration, league: r.league })),
  };
}

/* ---------- статистика пар героев по рангам ----------
   OpenDota считает её долго и берёт за запрос как за десять, поэтому готовим заранее и отдаём из базы. */
export const PAIR_KEYS = ["", "&rank=mid", "&rank=low", "&rank=high"].flatMap((r) => [0, 1].map((p) => `part=${p}${r}`)).concat("part=roles", ["", "&rank=mid", "&rank=low", "&rank=high"].flatMap((r) => [2, 3].map((p) => `part=${p}${r}`)));
export const readPairs = (db, key) => { const r = db.prepare("SELECT at, body FROM stats WHERE key = ?").get(key); return r && now() - r.at < 3 * DAY ? r : null; };
export const savePairs = (db, key, body) => db.prepare("INSERT INTO stats VALUES (?,?,?) ON CONFLICT (key) DO UPDATE SET at = excluded.at, body = excluded.body").run(key, now(), body);
/* load(key) возвращает текст ответа или бросает ошибку. */
export function startPairs(db, load) {
  const tick = async () => {
    const old = PAIR_KEYS.map((key) => ({ key, at: db.prepare("SELECT at FROM stats WHERE key = ?").get(key)?.at || 0 })).filter((x) => now() - x.at > 20 * 3600);
    const next = old.find((x) => !x.at) || old.sort((a, b) => a.at - b.at)[0];
    let wait = 600000;
    if (next) {
      try { savePairs(db, next.key, await load(next.key)); wait = 75000; } catch (e) { log(`пары ${next.key}: ${e.message}`); wait = 180000; }
    }
    setTimeout(tick, wait).unref();
  };
  setTimeout(tick, 5000).unref();
}
