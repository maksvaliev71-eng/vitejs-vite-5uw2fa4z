// Vercel serverless function → api/patch-notes.js
//
// Официальные заметки к патчам с сайта Valve (dota2.com/datafeed), на русском.
//   /api/patch-notes?list=1        список патчей, включая буквенные (7.42a)
//   /api/patch-notes?version=7.42  изменения одного патча
// Браузер не может обратиться к dota2.com напрямую, поэтому запрос идёт отсюда.

export const config = { maxDuration: 30 };

const FEED = "https://www.dota2.com/datafeed";

function send(res, status, body, cache) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", cache || "no-store");
  res.end(JSON.stringify(body));
}

async function feed(path, language) {
  const url = `${FEED}/${path}${path.includes("?") ? "&" : "?"}language=${language}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(12000), headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`Valve HTTP ${r.status}`);
  return r.json();
}

/* Справочники приходят как { result: { data: { heroes: [...] } } }, имя поля разное. */
function listById(json) {
  const box = json?.result?.data || json?.data || json?.result || json || {};
  const list = Array.isArray(box) ? box : Object.values(box).find(Array.isArray) || [];
  return new Map(list.filter((x) => x && x.id != null).map((x) => [Number(x.id), x]));
}

const ENTITIES = { "&nbsp;": " ", "&amp;": "&", "&quot;": '"', "&#39;": "'", "&lt;": "<", "&gt;": ">" };

export function cleanNote(raw) {
  const source = String(raw || "").replace(/\\"/g, '"');
  const sub = /class\s*=\s*["']?subtitle/i.test(source);
  const text = source
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(nbsp|amp|quot|#39|lt|gt);/g, (m) => ENTITIES[m])
    .replace(/\\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { text, sub };
}

function toLines(notes) {
  return (Array.isArray(notes) ? notes : [])
    .map((n) => {
      const { text, sub } = cleanNote(n.note);
      if (!text) return null;
      const line = { text };
      if (sub) line.sub = true;
      if (n.indent_level > 1) line.indent = Math.min(3, n.indent_level - 1);
      const info = cleanNote(n.info).text;
      if (info) line.info = info;
      if (n.aghanims) line.tag = n.aghanims === "shard" ? "Осколок Аганима" : "Скипетр Аганима";
      return line;
    })
    .filter(Boolean);
}

export function buildSections(notes, heroes, items, abilities) {
  const sections = [];
  const add = (title, groups) => {
    const filled = groups.filter((g) => g.lines.length > 0);
    if (filled.length) sections.push({ title, groups: filled });
  };

  add("Общие изменения", (notes.general_notes || []).map((g) => ({ name: cleanNote(g.title).text || null, lines: toLines(g.generic) })));

  const itemGroups = (list) => (list || []).map((x) => {
    const item = items.get(Number(x.ability_id));
    return {
      name: item?.name_loc || cleanNote(x.title).text || "Общее",
      icon: item?.name ? `items/${item.name.replace(/^item_/, "")}` : null,
      lines: toLines(x.ability_notes),
    };
  });
  add("Предметы", itemGroups(notes.items));
  add("Нейтральные предметы", itemGroups(notes.neutral_items));

  add("Герои", (notes.heroes || []).map((h) => {
    const hero = heroes.get(Number(h.hero_id));
    const lines = [...toLines(h.hero_notes)];
    // разделы вроде аспектов приходят отдельным списком и тоже ссылаются на способности
    [...(h.subsections || []), h].forEach((part) => {
      if (part !== h) {
        const title = cleanNote(part.title).text;
        const general = toLines(part.general_notes);
        if (title && (general.length || (part.abilities || []).length)) lines.push({ text: title, sub: true });
        lines.push(...general);
      }
      (part.abilities || []).forEach((a) => {
        const own = toLines(a.ability_notes);
        if (!own.length) return;
        lines.push({ text: abilities.get(Number(a.ability_id))?.name_loc || cleanNote(a.title).text || "Способность", sub: true }, ...own);
      });
    });
    const talents = toLines(h.talent_notes);
    if (talents.length) lines.push({ text: "Таланты", sub: true }, ...talents);
    return {
      name: hero?.name_loc || `Герой ${h.hero_id}`,
      icon: hero?.name ? `heroes/${hero.name.replace(/^npc_dota_hero_/, "")}` : null,
      lines,
    };
  }));

  add("Нейтральные крипы", (notes.neutral_creeps || []).map((c) => ({
    name: c.localized_name || c.name || "Крип",
    lines: [
      ...toLines(c.neutral_creep_notes),
      ...(c.abilities || []).flatMap((a) => toLines(a.ability_notes)),
    ],
  })));
  return sections;
}

export default async function handler(req, res) {
  const query = new URL(req.url, "http://localhost").searchParams;
  try {
    if (query.get("list")) {
      const json = await feed("patchnoteslist", "russian");
      const patches = (json.patches || [])
        .filter((p) => p.patch_number)
        .map((p) => ({ name: String(p.patch_number), date: Number(p.patch_timestamp) * 1000 }));
      if (!patches.length) throw new Error("Пустой список патчей");
      return send(res, 200, { patches }, "public, s-maxage=3600, stale-while-revalidate=86400");
    }

    const version = query.get("version") || "";
    if (!/^\d{1,2}\.\d{1,2}[a-z]?$/.test(version)) return send(res, 400, { error: "Неверный номер патча" });

    const [notes, heroes, items, abilities] = await Promise.all([
      feed(`patchnotes?version=${version}`, "russian"),
      feed("herolist", "russian").then(listById).catch(() => new Map()),
      feed("itemlist", "russian").then(listById).catch(() => new Map()),
      feed("abilitylist", "russian").then(listById).catch(() => new Map()),
    ]);
    const sections = buildSections(notes, heroes, items, abilities);
    if (!sections.length) return send(res, 404, { error: "Для этого патча нет заметок" }, "public, s-maxage=3600");
    return send(res, 200, { version, sections }, "public, s-maxage=43200, stale-while-revalidate=604800");
  } catch (e) {
    return send(res, 502, { error: String(e.message || e) });
  }
}
