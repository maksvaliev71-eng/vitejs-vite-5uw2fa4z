// Обычный Node-сервер: заменяет Vercel на любом хостинге.
// Отдаёт собранный сайт из dist, выполняет функции из api/, сжимает картинки героев
// и подстраховывает игроков, у которых напрямую не открывается OpenDota.
// Запуск: node server/index.js   (порт в переменной PORT, по умолчанию 8080)

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

import { makeStats } from "../src/draftBrain.js";
import { renderPage, sitemap } from "./pages.js";
import { baseStatus, openBase, proHero, readPairs, startCollector, startPairs } from "./base.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const API = path.join(ROOT, "api");
const PORT = Number(process.env.PORT) || 8080;
/* Гости всегда попадают на адрес с www: так было раньше, и сохранённые у них данные не потеряются. */
const MAIN_HOST = process.env.MAIN_HOST || "www.draft-hex-dota.ru";
const BARE_HOST = MAIN_HOST.replace(/^www\./, "");

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8", ".wasm": "application/wasm",
};
const PACKABLE = /^(text\/|application\/(json|xml|javascript|wasm)|image\/svg)/;

/* ---------- кэш ответов в памяти ---------- */
const LIMIT = (Number(process.env.CACHE_MB) || 96) * 1024 * 1024;
const cache = new Map();
let used = 0;
function put(key, entry) {
  drop(key);
  if (entry.body.length > LIMIT / 4) return;
  cache.set(key, entry);
  used += entry.body.length;
  for (const old of cache.keys()) { if (used <= LIMIT) break; drop(old); }
}
function drop(key) {
  const old = cache.get(key);
  if (old) { used -= old.body.length; cache.delete(key); }
}
function get(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.stale < Date.now()) { drop(key); return null; }
  cache.delete(key); cache.set(key, entry); // недавно нужное уходит последним
  return entry;
}
/* Одинаковые запросы, пришедшие одновременно, выполняем один раз. */
const running = new Map();
function once(key, work) {
  if (!running.has(key)) running.set(key, work().finally(() => running.delete(key)));
  return running.get(key);
}

/* ---------- отправка ---------- */
function send(req, res, status, headers, body) {
  const type = String(headers["Content-Type"] || "");
  const accept = String(req.headers["accept-encoding"] || "");
  let data = body;
  if (body.length > 1024 && PACKABLE.test(type) && !headers["Content-Encoding"]) {
    if (/\bbr\b/.test(accept)) { data = zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }); headers["Content-Encoding"] = "br"; }
    else if (/\bgzip\b/.test(accept)) { data = zlib.gzipSync(body); headers["Content-Encoding"] = "gzip"; }
    headers.Vary = "Accept-Encoding";
  }
  res.writeHead(status, { ...headers, "Content-Length": data.length });
  res.end(req.method === "HEAD" ? undefined : data);
}
const json = (req, res, status, value) => send(req, res, status, { "Content-Type": TYPES[".json"], "Cache-Control": "no-store" }, Buffer.from(JSON.stringify(value)));

/* ---------- готовый сайт ---------- */
const files = new Map();
function loadDist(dir = DIST) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, name.name);
    if (name.isDirectory()) { loadDist(full); continue; }
    const raw = fs.readFileSync(full), type = TYPES[path.extname(full).toLowerCase()] || "application/octet-stream";
    const pack = raw.length > 1024 && PACKABLE.test(type);
    files.set("/" + path.relative(DIST, full).split(path.sep).join("/"), {
      raw, type, etag: `"${crypto.createHash("sha1").update(raw).digest("base64url").slice(0, 20)}"`,
      br: pack ? zlib.brotliCompressSync(raw) : null, gz: pack ? zlib.gzipSync(raw, { level: 9 }) : null,
    });
  }
}
function sendFile(req, res, name) {
  const file = files.get(name);
  if (!file) return false;
  const forever = name.startsWith("/assets/") || name.startsWith("/fonts/");
  const headers = { "Content-Type": file.type, ETag: file.etag, Vary: "Accept-Encoding", "Cache-Control": forever ? "public, max-age=31536000, immutable" : name === "/index.html" ? "no-cache" : "public, max-age=3600" };
  if (req.headers["if-none-match"] === file.etag) { res.writeHead(304, headers); res.end(); return true; }
  const accept = String(req.headers["accept-encoding"] || "");
  let body = file.raw;
  if (file.br && /\bbr\b/.test(accept)) { body = file.br; headers["Content-Encoding"] = "br"; }
  else if (file.gz && /\bgzip\b/.test(accept)) { body = file.gz; headers["Content-Encoding"] = "gzip"; }
  res.writeHead(200, { ...headers, "Content-Length": body.length });
  res.end(req.method === "HEAD" ? undefined : body);
  return true;
}

/* ---------- функции из api/ ---------- */
const handlers = new Map(fs.readdirSync(API).filter((f) => /^[a-z-]+\.js$/.test(f)).map((f) => [f.slice(0, -3), pathToFileURL(path.join(API, f)).href]));

async function readBody(req, max = 100 * 1024) {
  const parts = [];
  let size = 0;
  for await (const part of req) { size += part.length; if (size > max) throw new Error("Слишком большой запрос"); parts.push(part); }
  return Buffer.concat(parts);
}
/* Функция думает, что работает на Vercel: собираем её ответ целиком, потом отправляем и при возможности запоминаем. */
function capture() {
  const headers = {}, parts = [];
  let finish;
  const done = new Promise((ok) => { finish = ok; });
  const set = (h) => Object.entries(h || {}).forEach(([k, v]) => { headers[k.replace(/(^|-)[a-z]/g, (c) => c.toUpperCase())] = v; });
  const res = {
    statusCode: 200, headersSent: false,
    setHeader: (k, v) => { set({ [k]: v }); return res; }, getHeader: (k) => headers[k],
    writeHead: (code, a, b) => { res.statusCode = code; set(typeof a === "object" ? a : b); return res; },
    write: (d) => { parts.push(Buffer.from(d)); return true; },
    end: (d) => { if (d != null) parts.push(Buffer.from(d)); res.headersSent = true; finish({ status: res.statusCode, headers, body: Buffer.concat(parts) }); return res; },
    status: (code) => { res.statusCode = code; return res; },
    json: (v) => { set({ "Content-Type": TYPES[".json"] }); return res.end(JSON.stringify(v)); },
    send: (v) => (typeof v === "object" && !Buffer.isBuffer(v) ? res.json(v) : res.end(v)),
    redirect: (a, b) => { res.statusCode = b ? a : 302; set({ Location: b || a }); return res.end(); },
  };
  return { res, done };
}
async function callHandler(name, req, url, body) {
  const { default: handler } = await import(handlers.get(name));
  const type = String(req.headers["content-type"] || "");
  const fake = { method: req.method, url: req.url, headers: { ...req.headers }, socket: req.socket, query: Object.fromEntries(url.searchParams), body: undefined };
  if (body?.length) { try { fake.body = /json/.test(type) ? JSON.parse(body) : Object.fromEntries(new URLSearchParams(body.toString())); } catch { fake.body = {}; } }
  const { res, done } = capture();
  const result = handler(fake, res);
  await Promise.race([done, Promise.resolve(result).then(() => new Promise((ok) => setTimeout(ok, 50)))]);
  return Promise.race([done, new Promise((_, no) => setTimeout(() => no(new Error("Функция не ответила")), 70000).unref())]);
}
const seconds = (control, name) => Number((String(control || "").match(new RegExp(`${name}=(\\d+)`)) || [])[1]) || 0;

async function api(req, res, name, url) {
  if (name === "pairs" && base && req.method === "GET") {
    const id = `part=${url.searchParams.get("part") || "0"}${url.searchParams.get("rank") ? `&rank=${url.searchParams.get("rank")}` : ""}`, ready = !url.searchParams.get("hero") && readPairs(base, id);
    if (ready) return send(req, res, 200, { "Content-Type": TYPES[".json"], "Cache-Control": "public, max-age=3600" }, Buffer.from(ready.body));
  }
  const key = `api:${url.pathname}${url.search}`;
  const cacheable = req.method === "GET" && !name.startsWith("steam-") && !name.startsWith("premium-");
  const run = async () => {
    const out = await callHandler(name, req, url, req.method === "GET" || req.method === "HEAD" ? null : await readBody(req));
    const fresh = seconds(out.headers["Cache-Control"], "s-maxage");
    if (cacheable && out.status === 200 && fresh) {
      const stale = Math.max(seconds(out.headers["Cache-Control"], "stale-while-revalidate"), 0);
      put(key, { ...out, fresh: Date.now() + fresh * 1000, stale: Date.now() + (fresh + stale) * 1000 });
    }
    return out;
  };
  const saved = cacheable ? get(key) : null;
  if (saved) {
    if (saved.fresh < Date.now()) once(key, run).catch(() => {}); // отдаём прежнее, обновляем в фоне
    return send(req, res, saved.status, { ...saved.headers }, saved.body);
  }
  const out = await (cacheable ? once(key, run) : run());
  return send(req, res, out.status, { ...out.headers }, out.body);
}

/* ---------- картинки героев ---------- */
const STEAM = "https://cdn.cloudflare.steamstatic.com/apps/dota2/";
const HERO_IMAGE = /^https:\/\/cdn\.cloudflare\.steamstatic\.com\/apps\/dota2\/(images|videos)\/dota_react\/heroes\/[a-z0-9_/]+\.png$/;
let sharp;
async function getSharp() {
  if (sharp === undefined) sharp = await import("sharp").then((m) => m.default).catch(() => null);
  return sharp;
}
const MONTH = 30 * 86400000;
async function picture(source, width) {
  const key = `img:${width || 0}:${source}`;
  return get(key) || once(key, async () => {
    const r = await fetch(source, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw Object.assign(new Error(`Steam HTTP ${r.status}`), { status: r.status === 404 ? 404 : 502 });
    let body = Buffer.from(await r.arrayBuffer()), type = r.headers.get("content-type") || "image/png";
    const tool = width ? await getSharp() : null;
    if (tool) { body = await tool(body).resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(); type = "image/webp"; }
    const entry = { status: 200, headers: { "Content-Type": type, "Cache-Control": "public, max-age=2592000" }, body, fresh: Date.now() + MONTH, stale: Date.now() + MONTH };
    put(key, entry);
    return entry;
  });
}

/* ---------- запасной путь к данным ----------
   Сайт сначала обращается к OpenDota и unpkg сам, у каждого игрока свой лимит запросов.
   Сюда он приходит, только если напрямую не получилось. */
const UPSTREAM = {
  od: { base: "https://api.opendota.com/api/", allow: /^(matches\/\d{6,12}|players\/\d{1,12}(\/(matches|recentMatches|heroes|peers|wl|totals|counts))?|heroStats|heroes\/\d{1,3}\/(matchups|itemPopularity|durations)|constants\/[a-z_]+|scenarios\/[a-zA-Z]+|benchmarks|explorer|request\/\d{1,12})$/ },
  npm: { base: "https://unpkg.com/", allow: /^dotaconstants@latest\/build\/[a-z_]+\.json$/ },
};
const visits = new Map();
function tooMany(req) {
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",").pop().trim(), now = Date.now();
  const list = (visits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); visits.set(ip, list);
  if (visits.size > 5000) visits.clear();
  return list.length > 90;
}
async function relay(req, res, which, rest, url) {
  const up = UPSTREAM[which];
  const post = req.method === "POST" && which === "od" && /^request\/\d+$/.test(rest);
  if (!up || !up.allow.test(rest) || (req.method !== "GET" && req.method !== "HEAD" && !post)) return json(req, res, 404, { error: "Нет такого адреса" });
  if (tooMany(req)) return json(req, res, 429, { error: "Слишком много запросов" });
  const key = `up:${which}:${rest}${url.search}`;
  const load = async () => {
    const r = await fetch(`${up.base}${rest}${url.search}`, { method: post ? "POST" : "GET", signal: AbortSignal.timeout(50000), headers: { "User-Agent": "DraftHex (+https://draft-hex-dota.ru)" } });
    const out = { status: r.status, headers: { "Content-Type": r.headers.get("content-type") || TYPES[".json"], "Cache-Control": "no-store" }, body: Buffer.from(await r.arrayBuffer()) };
    if (r.status === 200 && !post && !rest.startsWith("request/")) {
      const parsed = rest.startsWith("matches/") && !/"version":null/.test(out.body.toString("latin1"));
      const ttl = parsed || which === "npm" ? 86400000 : /^(players|matches)\//.test(rest) ? 60000 : 3600000;
      put(key, { ...out, fresh: Date.now() + ttl, stale: Date.now() + ttl });
    }
    return out;
  };
  const out = (!post && get(key)) || await (post ? load() : once(key, load));
  return send(req, res, out.status, { ...out.headers }, out.body);
}

/* ---------- база матчей ----------
   Сбой базы не должен ронять сайт: без неё просто не будет блока про. */
let base = null;
const DATA = process.env.DATA_DIR || path.join(process.env.HOME || ROOT, "data");
if (process.env.NODE_ENV === "production") {
  try {
    base = openBase(DATA); startCollector(base, DATA);
    startPairs(base, async (key) => {
      const url = new URL(`http://localhost/api/pairs?${key}`), out = await callHandler("pairs", { method: "GET", url: `/api/pairs?${key}`, headers: {}, socket: {} }, url, null);
      if (out.status !== 200) throw new Error(out.body.toString().slice(0, 160));
      return out.body.toString();
    });
  } catch (e) { console.error("база не открылась:", e.message); }
}
function fromBase(req, res, name, url) {
  if (!base) return json(req, res, 503, { error: "База не подключена" });
  if (name === "base") return json(req, res, 200, baseStatus(base));
  const hero = Number(url.searchParams.get("hero")), pos = Number(url.searchParams.get("pos")) || null;
  if (!(hero > 0 && hero < 1000) || (pos && !(pos >= 1 && pos <= 5))) return json(req, res, 400, { error: "Неверный герой" });
  const key = `pro:${hero}:${pos || 0}`, saved = get(key);
  if (saved) return send(req, res, 200, { ...saved.headers }, saved.body);
  const until = Date.now() + 1800000;
  const out = { status: 200, headers: { "Content-Type": TYPES[".json"], "Cache-Control": "public, max-age=1800" }, body: Buffer.from(JSON.stringify(proHero(base, hero, pos))), fresh: until, stale: until };
  put(key, out);
  return send(req, res, 200, { ...out.headers }, out.body);
}

/* ---------- страницы разделов и героев ----------
   Данные берём из тех же источников, что и сам сайт. Не пришли: страница откроется с коротким текстом. */
let facts = { heroes: [], stats: null, items: null, at: 0 };
async function loadFacts() {
  const read = async (address) => { const r = await fetch(address, { signal: AbortSignal.timeout(20000), headers: { "User-Agent": "DraftHex (+https://draft-hex-dota.ru)" } }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
  const own = `http://127.0.0.1:${PORT}`;
  const [heroes, pairs, items] = await Promise.all([
    read(`${own}/proxy/od/heroStats`).catch(() => null), read(`${own}/api/pairs?part=0`).catch(() => null), facts.items || read(`${own}/proxy/npm/dotaconstants@latest/build/items.json`).catch(() => null),
  ]);
  const good = Array.isArray(heroes) && heroes.length > 100;
  facts = { heroes: good ? heroes.filter((h) => h.localized_name) : facts.heroes, stats: pairs?.ids ? makeStats(pairs, {}) : facts.stats, items: items || facts.items, at: Date.now() };
  for (const key of [...cache.keys()]) if (key.startsWith("page:")) drop(key);
  return good && Boolean(pairs?.ids);
}
if (process.env.NODE_ENV === "production") {
  const plan = async () => { const ok = await loadFacts().catch(() => false); setTimeout(plan, ok ? 6 * 3600000 : 10 * 60000).unref(); };
  setTimeout(plan, 3000).unref();
}
function sendPage(req, res, pathname) {
  const file = files.get("/index.html");
  if (!file) return false;
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (clean !== pathname) { res.writeHead(301, { Location: clean || "/" }); res.end(); return true; }
  const key = `page:${clean}`, saved = get(key);
  if (saved) { send(req, res, 200, { ...saved.headers }, saved.body); return true; }
  const page = renderPage(file.raw.toString("utf8"), clean, { ...facts, pro: base ? (id) => proHero(base, id) : null });
  if (!page) return false;
  const out = { status: 200, headers: { "Content-Type": TYPES[".html"], "Cache-Control": "no-cache" }, body: Buffer.from(page.html), fresh: Date.now() + 3600000, stale: Date.now() + 3600000 };
  if (page.full) put(key, out);
  send(req, res, 200, { ...out.headers }, out.body);
  return true;
}

/* ---------- маршруты ---------- */
async function route(req, res) {
  const url = new URL(req.url, "http://localhost");
  const host = String(req.headers.host || "").toLowerCase().split(":")[0];
  if (url.pathname === "/healthz") return json(req, res, 200, { ok: true, files: files.size, cacheMb: Math.round(used / 1048576) });
  if (host === BARE_HOST && BARE_HOST !== MAIN_HOST) { res.writeHead(308, { Location: `https://${MAIN_HOST}${req.url}` }); return res.end(); }

  let m = url.pathname.match(/^\/api\/([a-z-]+)$/);
  if (m && (m[1] === "base" || m[1] === "pro")) return fromBase(req, res, m[1], url);
  if (m) return handlers.has(m[1]) ? api(req, res, m[1], url) : json(req, res, 404, { error: "Нет такой функции" });
  if (/^\/m\/\d+$/.test(url.pathname)) return api(req, res, "share", url);
  m = url.pathname.match(/^\/proxy\/(od|npm)\/(.+)$/);
  if (m) return relay(req, res, m[1], m[2], url);

  if (req.method !== "GET" && req.method !== "HEAD") return json(req, res, 405, { error: "Метод не поддерживается" });
  if (url.pathname === "/_vercel/image") {
    const source = url.searchParams.get("url") || "", width = Number(url.searchParams.get("w"));
    if (!HERO_IMAGE.test(source) || ![256, 640].includes(width)) return json(req, res, 400, { error: "Неверная картинка" });
    const pic = await picture(source, width);
    return send(req, res, 200, { ...pic.headers }, pic.body);
  }
  m = url.pathname.match(/^\/steam\/heroes\/([a-z0-9_]+\.png)$/);
  if (m) { const pic = await picture(`${STEAM}images/dota_react/heroes/${m[1]}`, 0); return send(req, res, 200, { ...pic.headers }, pic.body); }

  let name;
  try { name = decodeURIComponent(url.pathname); } catch { return json(req, res, 400, { error: "Неверный адрес" }); }
  if (name === "/sitemap.xml") return send(req, res, 200, { "Content-Type": TYPES[".xml"], "Cache-Control": "public, max-age=3600" }, Buffer.from(sitemap(facts.heroes)));
  if (sendPage(req, res, name)) return undefined;
  if (sendFile(req, res, name)) return undefined;
  if (path.extname(name)) return json(req, res, 404, { error: "Файл не найден" });
  // незнакомый адрес: сайт откроется, но поисковик узнает, что такой страницы нет
  const shell = files.get("/index.html");
  if (shell) return send(req, res, 404, { "Content-Type": shell.type, "Cache-Control": "no-cache" }, shell.raw);
  return json(req, res, 503, { error: "Сайт ещё не собран" });
}

loadDist();
const server = http.createServer((req, res) => {
  route(req, res).catch((e) => {
    console.error(new Date().toISOString(), req.method, req.url.split("?")[0], e.message);
    if (!res.headersSent) json(req, res, e.status || 502, { error: "Сервер не смог ответить" }); else res.destroy();
  });
});
server.keepAliveTimeout = 65000;
server.listen(PORT, "0.0.0.0", () => console.log(`DraftHex: порт ${PORT}, файлов ${files.size}, функций ${handlers.size}`));
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); });
