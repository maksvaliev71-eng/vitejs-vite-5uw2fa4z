// Vercel serverless function → api/share.js
//
// Ссылка на разбор матча: /m/7490235544?s=2 (s — игрок, чьими глазами смотреть).
// Мессенджер видит заголовок и картинку, человек сразу попадает на разбор.

export const config = { maxDuration: 10 };

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function json(url, ms) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export default async function handler(req, res) {
  const url = new URL(req.url, "https://www.draft-hex-dota.ru");
  const id = (url.pathname.match(/\/m\/(\d{6,12})/) || [])[1] || (/^\d{6,12}$/.test(url.searchParams.get("id") || "") ? url.searchParams.get("id") : null);
  const slot = /^\d{1,3}$/.test(url.searchParams.get("s") || "") ? Number(url.searchParams.get("s")) : null;
  const target = id ? `/?match=${id}${slot != null ? `&s=${slot}` : ""}` : "/";

  let title = "Разбор матча Dota 2", text = "Драки, ошибки, оценки игроков и анализ пиков.", image = "https://www.draft-hex-dota.ru/icon-192.png", known = false;
  if (id) {
    try {
      const m = await json(`https://api.opendota.com/api/matches/${id}`, 4000);
      const minutes = Math.round((m.duration || 0) / 60);
      const p = slot != null ? (m.players || []).find((x) => x.player_slot === slot) : null;
      known = m.radiant_win != null;
      if (known) {
        title = `${m.radiant_win ? "Победа Radiant" : "Победа Dire"} ${m.radiant_score ?? "?"}:${m.dire_score ?? "?"}, ${minutes} мин`;
        if (p) {
          const heroes = await json("https://api.opendota.com/api/constants/heroes", 3000).catch(() => ({}));
          const hero = heroes[p.hero_id];
          const won = (p.player_slot < 128) === m.radiant_win;
          title = `${hero ? hero.localized_name : "Игрок"}: ${won ? "победа" : "поражение"}, ${p.kills}/${p.deaths}/${p.assists}`;
          text = `Матч ${m.radiant_score ?? "?"}:${m.dire_score ?? "?"}, ${minutes} мин. Драки, ошибки, оценки игроков и анализ пиков.`;
          const short = String(hero?.name || "").replace("npc_dota_hero_", "");
          if (/^[a-z_]+$/.test(short)) image = `https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/${short}.png`;
        }
      }
    } catch { /* без данных матча останется общий заголовок */ }
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", known ? "public, max-age=300, s-maxage=86400" : "no-store");
  res.end(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${esc(title)} | DraftHex</title><meta name="robots" content="noindex">
<meta name="description" content="${esc(text)}"><meta property="og:site_name" content="DraftHex"><meta property="og:type" content="article">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(text)}"><meta property="og:image" content="${esc(image)}">
<meta http-equiv="refresh" content="0;url=${esc(target)}"></head>
<body style="background:#0B0E12;color:#E9EDF2;font-family:sans-serif"><a style="color:#35D68A" href="${esc(target)}">Открыть разбор</a>
<script>location.replace(${JSON.stringify(target)})</script></body></html>`);
}
