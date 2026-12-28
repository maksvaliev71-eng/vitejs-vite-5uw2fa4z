// Vercel serverless function → api/ru-names.js
//
// Русские названия предметов и героев напрямую от Valve через Steam Web API.
// Использует STEAM_API_KEY, который уже настроен для входа через Steam.
// В отличие от STRATZ, ключ Steam не привязан к IP-адресу и работает с Vercel.
//
// Ограничение источника: Steam отдаёт только НАЗВАНИЯ. Описаний предметов и
// способностей у него нет — они остаются английскими из dotaconstants.

export const config = { maxDuration: 30 };

/* --- всё необходимое внутри файла: Vercel не подключает файлы с _ в начале,
       а req.query / res.status в этом проекте недоступны --- */

function getQuery(req) {
  try {
    const host = (req.headers && req.headers.host) || "localhost";
    const u = new URL(req.url, `http://${host}`);
    const out = {};
    u.searchParams.forEach((v, k) => { out[k] = v; });
    return out;
  } catch {
    return {};
  }
}

function sendJson(res, status, obj, cacheHeader) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (cacheHeader) res.setHeader("Cache-Control", cacheHeader);
  res.end(JSON.stringify(obj));
}

function kvCreds() {
  return {
    url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
  };
}

async function cacheGet(key) {
  const { url, token } = kvCreds();
  if (!url || !token) return null;
  try {
    const r = await fetch(`${url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!r.ok) return null;
    const data = await r.json();
    return data && data.result ? JSON.parse(data.result) : null;
  } catch {
    return null;
  }
}

async function cacheSet(key, value, ttlSeconds = 604800) {
  const { url, token } = kvCreds();
  if (!url || !token) return;
  try {
    await fetch(`${url}/set/${encodeURIComponent(key)}?EX=${ttlSeconds}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(JSON.stringify(value)),
    });
  } catch {
    // кэш необязателен
  }
}

const STEAM_BASE = "https://api.steampowered.com/IEconDOTA2_570";

async function steamFetch(path, key) {
  try {
    const r = await fetch(`${STEAM_BASE}/${path}&key=${key}&language=ru`);
    if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
    const json = await r.json();
    return { ok: true, data: json };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

export default async function handler(req, res) {
  const key = process.env.STEAM_API_KEY;
  if (!key) return sendJson(res, 500, { error: "STEAM_API_KEY не настроен" });

  const part = String(getQuery(req).part || "all");
  const cacheKey = `ru_names_steam_${part}`;

  const cached = await cacheGet(cacheKey);
  if (cached) {
    return sendJson(res, 200, Object.assign({}, cached, { cached: true }),
      "public, s-maxage=86400, stale-while-revalidate=604800");
  }

  const diagnostics = {};
  const items = {};
  const heroes = {};

  const [ri, rh] = await Promise.all([
    steamFetch("GetGameItems/v1/?", key),
    steamFetch("GetHeroes/v1/?itemizedonly=0", key),
  ]);

  if (ri.ok) {
    const list = (ri.data && ri.data.result && ri.data.result.items) || [];
    list.forEach((it) => {
      if (!it || !it.name || !it.localized_name) return;
      // Steam: "item_blink" → ключ dotaconstants: "blink"
      const k = String(it.name).replace(/^item_/, "");
      if (k) items[k] = it.localized_name;
    });
  } else {
    diagnostics.items = ri.error;
  }

  if (rh.ok) {
    const list = (rh.data && rh.data.result && rh.data.result.heroes) || [];
    list.forEach((h) => {
      if (!h || !h.name || !h.localized_name) return;
      heroes[h.name] = h.localized_name;
    });
  } else {
    diagnostics.heroes = rh.error;
  }

  if (Object.keys(items).length === 0 && Object.keys(heroes).length === 0) {
    return sendJson(res, 502, { error: "Steam не вернул локализацию", diagnostics });
  }

  const payload = {
    part,
    source: "steam",
    items,
    // Steam описаний не отдаёт — оставляем пустыми, интерфейс покажет английские
    itemDescriptions: {},
    heroes,
    abilities: {},
    counts: {
      items: Object.keys(items).length,
      heroes: Object.keys(heroes).length,
      abilities: 0,
    },
    diagnostics,
  };

  await cacheSet(cacheKey, payload, 604800);
  return sendJson(res, 200, payload,
    "public, s-maxage=86400, stale-while-revalidate=604800");
}
