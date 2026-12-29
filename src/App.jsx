import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  BarChart, Bar, LineChart, Line, ComposedChart, Area, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import {
  Search, Swords, TrendingUp, TrendingDown, Loader2, Info, ChevronDown, ArrowUpDown, IdCard, Network, Table2, Crown, Star, X, Plus, Users, Sparkles, Home, Menu, ArrowRight, User, Lock, GitCompare, BookOpen, History, Gem, Check, Skull, Coins, Lightbulb, Mic, Camera, Monitor,
} from "lucide-react";
import {
  LANES, STAGES, lanePower, roleShare, assignPositions, buildPlan, cleanFixed, laneMatch, comboOf, currentStats, durationProfile, itemPlan, loadStats, makeStats, onStats, recommend, winChance, SKIP_ITEMS,
} from "./draftBrain.js";
import { CAMERA_SPAN, CAMERA_TOP, canReadScreen, canUseCamera, useDraftReader } from "./useDraftReader.js";
import { createPortal } from "react-dom";
import { checkPlan, compareToNorm, habitsOf, matchMistakes, partyReport } from "./learn.js";
import { LESSONS } from "./lessons.js";
import { rateBuild, shortBuild, sumBuilds } from "./builds.js";
import { positionsFrom } from "./positions.js";
import { SECTIONS, SITE, heroSlug, heroTitle, pathOf, sectionAt } from "./routes.js";
import { buildingsAt, fightFacts, goodTrade, isCombatKey, tradesOf, judgeFight, mapX, mapY, readFight, wardsAt } from "./fights.js";
import { HERO_FIELDS, analyzeHero, farmProblem, goalProgress, gradeGame, partOf, percentileOf, prepareMatches, scoreHero, withPositions } from "./heroStats.js";

/* ---------- shared design tokens ---------- */

const ATTR = {
  str: { label: "Сила", color: "#F06B75" },
  agi: { label: "Ловкость", color: "#35D399" },
  int: { label: "Интеллект", color: "#5B9FE0" },
  all: { label: "Универсал", color: "#D9AE55" },
};

const ROLE_RU = {
  Carry: "Керри", Support: "Саппорт", Nuker: "Нюкер", Disabler: "Дизейблер",
  Jungler: "Джанглер", Durable: "Танк", Escape: "Побег", Pusher: "Пушер",
  Initiator: "Инициатор",
};

function img(path) {
  return `https://cdn.cloudflare.steamstatic.com${path}`;
}

/* ---------- shared UI: skeletons + toasts ---------- */

function SkeletonLine({ width = "100%", height = 12, style }) {
  return <div className="skeleton" style={{ width, height, borderRadius: 6, ...style }} />;
}

function SkeletonRows({ count = 5 }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "4px 0" }}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <SkeletonLine width={22} height={22} style={{ borderRadius: 4, flexShrink: 0 }} />
          <SkeletonLine width={`${45 + ((i * 13) % 35)}%`} />
          <SkeletonLine width={38} style={{ marginLeft: "auto" }} />
        </div>
      ))}
    </div>
  );
}

function SkeletonBlock({ height = 200 }) {
  return <div className="skeleton" style={{ width: "100%", height, borderRadius: 10 }} />;
}

// module-level pub/sub so any hook can raise a toast without prop drilling
let toastListener = null;
function notify(message) {
  if (toastListener) toastListener(message);
}

function Toast({ message, onClose }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onClose, 5000);
    return () => clearTimeout(t);
  }, [message, onClose]);

  if (!message) return null;
  return (
    <div className="toast-box" style={styles.toast} role="status">
      <Info size={15} color="#F06B75" style={{ flexShrink: 0 }} />
      <span style={{ flex: 1 }}>{message}</span>
      <button style={styles.toastClose} onClick={onClose} aria-label="Закрыть"><X size={14} /></button>
    </div>
  );
}

/* Портреты берём у Valve и просим Vercel отдать их сжатыми: 256 точек для списков, 640 для больших.
   Если сжатие не ответило несколько раз подряд, до перезагрузки берём картинки напрямую. */
let resizeFails = 0;
const resized = (url, width) => `/_vercel/image?url=${encodeURIComponent(url.split("?")[0])}&w=${width}&q=80`;

/* Портрет героя. Маленькие иконки мини-карты не используем: на телефоне они мылятся. */
function HeroIcon({ hero, style, alt }) {
  const [step, setStep] = useState(() => (resizeFails > 2 ? 1 : 0));
  if (!hero) return <span style={{ ...style, background: "#2A3744", display: "inline-block" }} />;
  if (step > 1) {
    return (
      <div style={{ ...style, background: "#2A3744", display: "flex", alignItems: "center", justifyContent: "center", color: "#F1F4F7", fontWeight: 700, fontSize: 15, flexShrink: 0 }}>
        {hero.localized_name.charAt(0)}
      </div>
    );
  }
  return (
    <img src={step ? img(hero.img) : resized(img(hero.img), 256)} alt={alt || ""} style={{ objectFit: "cover", ...style }} loading="lazy" decoding="async"
      onError={() => { if (!step) resizeFails += 1; setStep(step + 1); }} />
  );
}

/* Большая картинка: герой в полный рост на спокойном фоне. Портрет крупным планом показываем, только если рендера нет. */
const renderUrl = (hero) => img(hero.img).split("?")[0].replace("/images/dota_react/heroes/", "/videos/dota_react/heroes/renders/");
const warmed = new Set();
/* Скачиваем картинку заранее, чтобы на следующем экране она уже была. */
function warmArt(hero) {
  if (!hero?.img || warmed.has(hero.id) || resizeFails > 2) return;
  warmed.add(hero.id);
  new Image().src = resized(renderUrl(hero), 640);
}

const seenArt = new Set();

/* Фон героя: соты, которые светятся за спиной цветом его атрибута. */
const COMB_TONE = { agi: ["#35D399", "#101A1B"], str: ["#F0505F", "#1B1318"], int: ["#4C9DF5", "#10182A"], all: ["#E3B04B", "#1B1814"] };
const combs = {};
function combOf(attr) {
  const key = COMB_TONE[attr] ? attr : "all";
  if (combs[key]) return combs[key];
  const [light, dark] = COMB_TONE[key], r = 44, w = r * Math.sqrt(3), size = r - 3, side = (size * Math.sqrt(3)) / 2;
  let cells = "";
  for (let row = 0; row < 10; row += 1) {
    for (let col = 0; col < 12; col += 1) {
      const x = col * w + (row % 2 ? w / 2 : 0) - 20, y = row * r * 1.5 - 14;
      const near = Math.max(0, 1 - Math.hypot(x - 390, (y - 265) * 1.15) / 410), spark = ((col * 37 + row * 91) % 7) / 6;
      cells += `<path d="M${x.toFixed(1)} ${(y - size).toFixed(1)}l${side.toFixed(1)} ${size / 2}v${size}l-${side.toFixed(1)} ${size / 2}-${side.toFixed(1)}-${size / 2}v-${size}z" fill="${light}" fill-opacity="${(0.03 + near * (0.16 + 0.5 * spark * spark)).toFixed(2)}"/>`;
    }
  }
  combs[key] = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 560" stroke="#3A4857" stroke-opacity=".5" stroke-width="1.5"><path d="M0 0H780V560H0z" fill="${dark}"/>${cells}</svg>`)}")`;
  return combs[key];
}

function HeroArt({ hero }) {
  const [seen] = useState(() => seenArt.has(hero?.id));
  const [ready, setReady] = useState(seen);
  const [step, setStep] = useState(() => (resizeFails > 2 ? 1 : 0)); // 0 сжатая, 1 напрямую, 2 нет картинки
  if (!hero) return <span className="ha" />;
  return (
    <div className={`ha${ready ? " on" : ""}${seen ? " seen" : ""}`} role="img" aria-label={hero.localized_name} style={{ backgroundImage: combOf(hero.primary_attr) }}>
      {step < 2 ? <img className="ha-full" src={step ? renderUrl(hero) : resized(renderUrl(hero), 640)} alt="" decoding={seen ? "sync" : "async"} onLoad={() => { seenArt.add(hero.id); setReady(true); }} onError={() => { if (!step) resizeFails += 1; setStep(step + 1); }} />
        : <HeroIcon hero={hero} />}
    </div>
  );
}


/* ---------- localStorage-backed cache (survives page reloads, TTL-based) ---------- */

const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function readLocalCache(key, ttlMs = CACHE_TTL_MS) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (Date.now() - ts > ttlMs) return null;
    return data;
  } catch {
    return null;
  }
}

function writeLocalCache(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // storage full or unavailable — silently skip, network fetch still works
  }
}

/* ---------- shared matchups cache (persists across tab switches + reloads) ---------- */

const matchupsCache = new Map();

/* OpenDota's free tier rate-limits bulk requests. Without pacing, a burst gets 429s
   and heroes silently end up with no matchup data (= no edges in the graph).
   This paces requests inside a rolling window and retries once on 429. */
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 55;
const rateTimestamps = [];

async function rateLimitedFetch(url, attempt = 0) {
  const now = Date.now();
  while (rateTimestamps.length && now - rateTimestamps[0] > RATE_WINDOW_MS) rateTimestamps.shift();
  if (rateTimestamps.length >= RATE_MAX) {
    const waitMs = RATE_WINDOW_MS - (now - rateTimestamps[0]) + 50;
    await new Promise((res) => setTimeout(res, waitMs));
    return rateLimitedFetch(url, attempt);
  }
  rateTimestamps.push(Date.now());
  const r = await fetch(url);
  if (r.status === 429 && attempt < 2) {
    await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
    return rateLimitedFetch(url, attempt + 1);
  }
  return r;
}

async function getMatchups(heroId) {
  if (matchupsCache.has(heroId)) return matchupsCache.get(heroId);
  const cacheKey = `dw_matchups_${heroId}`;
  const cached = readLocalCache(cacheKey);
  if (cached) {
    matchupsCache.set(heroId, cached);
    return cached;
  }
  const r = await rateLimitedFetch(`https://api.opendota.com/api/heroes/${heroId}/matchups`);
  if (!r.ok) throw new Error("network");
  const data = await r.json();
  matchupsCache.set(heroId, data);
  matchupsMeta.set(heroId, { source: "pro", scope: "про-матчи", stale: false, fetchedAt: Date.now() });
  writeLocalCache(cacheKey, data);
  return data;
}

/* Matchups from ordinary public games, via STRATZ (our backend holds the token).
   OpenDota's endpoint only covers pro matches, which is a tiny and unrepresentative
   sample, so public is the default everywhere and pro is an explicit choice. */
const publicMatchupsCache = new Map();
/* Что именно показано: охват выборки и не устаревшая ли копия. Без этого два человека
   могли видеть разные цифры и не понимать почему. */
const matchupsMeta = new Map();

async function getPublicMatchups(heroId) {
  // сводка по всем парам загружается один раз на сайт; если она задержалась, не держим человека
  const stats = await Promise.race([
    loadStats(),
    new Promise((_, fail) => setTimeout(() => fail(new Error("сводка ещё считается")), 15000)),
  ]);
  const now = currentStats() || stats;
  const rows = now.ids.filter((id) => id !== heroId).map((id) => {
    const cell = now.vsRaw(heroId, id);
    return { hero_id: id, games_played: cell.games, wins: cell.wins };
  });
  if (!rows.some((r) => r.games_played > 0)) {
    const err = new Error("нет данных о герое");
    err.detail = err.message;
    throw err;
  }
  publicMatchupsCache.set(heroId, rows);
  matchupsMeta.set(heroId, { source: "public", scope: `${Math.round(now.matches / 1000)} тыс. свежих игр`, stale: false, fetchedAt: Date.now() });
  return rows;
}

/* source: "public" (STRATZ, ordinary games) or "pro" (OpenDota pro matches) */
function useMatchups(heroId, source = "public", refreshKey = 0) {
  const [state, setState] = useState({ loading: false, data: null, error: null });
  useEffect(() => {
    if (!heroId) return;

    const memCache = source === "pro" ? matchupsCache : publicMatchupsCache;
    if (memCache.has(heroId)) {
      setState({ loading: false, data: memCache.get(heroId), error: null });
      return;
    }

    let cancelled = false;
    setState({ loading: true, data: null, error: null });

    const load = source === "pro" ? getMatchups(heroId) : getPublicMatchups(heroId);
    load
      .then((data) => {
        if (!cancelled) {
          setState({ loading: false, data, error: null, fellBack: false, meta: matchupsMeta.get(heroId) || null });
        }
      })
      .catch((e) => {
        // if the public source isn't available yet, show pro data rather than an empty table
        if (source === "pro") {
          if (!cancelled) {
            setState({ loading: false, data: null, error: "Не удалось загрузить матчапы." });
          }
          return;
        }
        getMatchups(heroId)
          .then((data) => {
            if (!cancelled) {
              setState({
                loading: false,
                data,
                error: null,
                fellBack: true,
                fallbackReason: e && e.detail ? String(e.detail) : null,
                meta: matchupsMeta.get(heroId) || null,
              });
            }
          })
          .catch(() => {
            if (!cancelled) {
              setState({
                loading: false,
                data: null,
                error: `Не удалось загрузить матчапы${e && e.detail ? `: ${e.detail}` : ""}`,
              });
            }
          });
      });

    return () => {
      cancelled = true;
    };
  }, [heroId, source, refreshKey]);
  return state;
}

/* ---------- item catalog (dotaconstants) + item popularity per hero (OpenDota, real purchase data) ---------- */

let itemsCatalogPromise = null;

async function getItemsCatalog() {
  if (itemsCatalogPromise) return itemsCatalogPromise;
  const cached = readLocalCache("dw_items_catalog");
  if (cached) {
    itemsCatalogPromise = Promise.resolve(cached);
    return cached;
  }
  itemsCatalogPromise = (async () => {
    const [itemsRes, idsRes] = await Promise.all([
      fetch("https://unpkg.com/dotaconstants@latest/build/items.json"),
      fetch("https://unpkg.com/dotaconstants@latest/build/item_ids.json"),
    ]);
    if (!itemsRes.ok || !idsRes.ok) throw new Error("network");
    const items = await itemsRes.json(); // { item_key: { dname, cost, img, ... } }
    const ids = await idsRes.json(); // { "1": "blink", "2": "blades_of_attack", ... }
    const data = { items, ids };
    writeLocalCache("dw_items_catalog", data);
    return data;
  })();
  return itemsCatalogPromise;
}

let patchNotesPromise = null;

async function getPatchNotes() {
  if (patchNotesPromise) return patchNotesPromise;
  const cached = readLocalCache("dw_patchnotes");
  if (cached) {
    patchNotesPromise = Promise.resolve(cached);
    return cached;
  }
  patchNotesPromise = (async () => {
    const r = await fetch("https://unpkg.com/dotaconstants@latest/build/patchnotes.json");
    if (!r.ok) throw new Error("network");
    const data = await r.json();
    try {
      writeLocalCache("dw_patchnotes", data);
    } catch {
      // may exceed storage quota — fine, we just refetch next time
    }
    return data;
  })();
  return patchNotesPromise;
}

/* patchnotes.json groups changes by patch, then by hero/item key. The exact nesting has
   changed across versions, so this flattens whatever shape it finds into printable lines
   instead of assuming one structure. */
/* Структура patchnotes.json менялась между версиями, поэтому вытаскиваем все строковые
   значения из любой вложенности, а не рассчитываем на конкретную форму. */
function flattenPatchSection(value, depth = 0) {
  if (value == null || depth > 6) return [];
  if (typeof value === "string") {
    const s = value.trim();
    return s ? [s] : [];
  }
  if (typeof value === "number" || typeof value === "boolean") return [];
  if (Array.isArray(value)) return value.flatMap((v) => flattenPatchSection(v, depth + 1));
  if (typeof value === "object") {
    // у объектов-заметок текст лежит в одном из этих полей
    const direct = value.note ?? value.info ?? value.text ?? value.description;
    if (typeof direct === "string" && direct.trim()) return [direct.trim()];
    return Object.values(value).flatMap((v) => flattenPatchSection(v, depth + 1));
  }
  return [];
}

/* Valve ships an official Russian localization. The raw file is several MB of KeyValues,
   so we parse it once, keep only ability/item name+description keys, and cache that subset.
   Loaded lazily (only when the reference tab asks for it) and always optional: if anything
   fails, the UI falls back to the English names from dotaconstants. */
let ruLocalePromise = null;

function resetRuLocale() {
  ruLocalePromise = null;
}

/* Загружается в два этапа: сначала лёгкие названия предметов и героев (появляются почти
   сразу), затем описания способностей — они весят заметно больше. Таймаут охватывает и
   чтение тела ответа: раньше он снимался раньше времени и загрузка могла висеть вечно. */
/* Русские названия берём у Valve через Steam (наш backend). Один запрос, один ответ.
   Steam отдаёт только названия предметов и героев — описания и способности
   остаются английскими из dotaconstants. */
async function getRuLocale() {
  if (ruLocalePromise) return ruLocalePromise;

  const cached = readLocalCache("dw_ru_steam_v1");
  const usable = cached && Object.keys(cached.items || {}).length > 0;
  if (usable) {
    ruLocalePromise = Promise.resolve(cached);
    return cached;
  }

  ruLocalePromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    let r;
    try {
      r = await fetch("/api/ru-names", { signal: controller.signal });
    } catch (e) {
      clearTimeout(timer);
      throw Object.assign(new Error("locale request failed"), {
        tried: [e && e.name === "AbortError" ? "превышено время ожидания" : "сеть недоступна"],
      });
    }
    clearTimeout(timer);

    const json = await r.json().catch(() => null);
    if (!r.ok || !json) {
      const detail =
        json && json.diagnostics
          ? Object.entries(json.diagnostics).map(([k, v]) => `${k}: ${v}`)
          : [`HTTP ${r.status}`];
      throw Object.assign(new Error("locale endpoint failed"), { tried: detail });
    }

    const data = {
      items: json.items || {},
      itemDescriptions: json.itemDescriptions || {},
      heroes: json.heroes || {},
      abilities: json.abilities || {},
      counts: json.counts || {},
      diagnostics: json.diagnostics || {},
    };

    if (Object.keys(data.items).length > 0) {
      try {
        writeLocalCache("dw_ru_steam_v1", data);
      } catch {
        // не влезло в хранилище — сервер всё равно кэширует
      }
    }
    return data;
  })();

  ruLocalePromise.catch(() => {
    ruLocalePromise = null;
  });
  return ruLocalePromise;
}

function ruName(ru, key, isItem) {
  if (!ru) return null;
  if (isItem) return ru.items?.[key] || null;
  return ru.abilities?.[`n:${key}`] || null;
}

function ruDesc(ru, key, isItem) {
  if (!ru) return null;
  if (isItem) return ru.itemDescriptions?.[key] || null;
  return ru.abilities?.[`d:${key}`] || null;
}

let abilityIdsPromise = null;

async function getAbilityIds() {
  if (abilityIdsPromise) return abilityIdsPromise;
  const cached = readLocalCache("dw_ability_ids");
  if (cached) {
    abilityIdsPromise = Promise.resolve(cached);
    return cached;
  }
  abilityIdsPromise = (async () => {
    const r = await fetch("https://unpkg.com/dotaconstants@latest/build/ability_ids.json");
    if (!r.ok) throw new Error("network");
    const data = await r.json(); // { "5001": "antimage_mana_break", ... }
    writeLocalCache("dw_ability_ids", data);
    return data;
  })();
  abilityIdsPromise.catch(() => { abilityIdsPromise = null; });
  return abilityIdsPromise;
}

let abilitiesCatalogPromise = null;

async function getAbilitiesCatalog() {
  if (abilitiesCatalogPromise) return abilitiesCatalogPromise;
  const cached = readLocalCache("dw_abilities_catalog");
  if (cached) {
    abilitiesCatalogPromise = Promise.resolve(cached);
    return cached;
  }
  abilitiesCatalogPromise = (async () => {
    const [abRes, heroAbRes] = await Promise.all([
      fetch("https://unpkg.com/dotaconstants@latest/build/abilities.json"),
      fetch("https://unpkg.com/dotaconstants@latest/build/hero_abilities.json"),
    ]);
    if (!abRes.ok || !heroAbRes.ok) throw new Error("network");
    const abilities = await abRes.json(); // { ability_key: { dname, desc, img, ... } }
    const heroAbilities = await heroAbRes.json(); // { npc_dota_hero_x: { abilities: [...], talents: [...] } }
    const data = { abilities, heroAbilities };
    writeLocalCache("dw_abilities_catalog", data);
    return data;
  })();
  return abilitiesCatalogPromise;
}

const itemPopularityCache = new Map();

async function getItemPopularity(heroId) {
  if (itemPopularityCache.has(heroId)) return itemPopularityCache.get(heroId);
  const cacheKey = `dw_itempop_${heroId}`;
  const cached = readLocalCache(cacheKey);
  if (cached) {
    itemPopularityCache.set(heroId, cached);
    return cached;
  }
  const r = await fetch(`https://api.opendota.com/api/heroes/${heroId}/itemPopularity`);
  if (!r.ok) throw new Error("network");
  const data = await r.json();
  itemPopularityCache.set(heroId, data);
  writeLocalCache(cacheKey, data);
  return data;
}

function useHeroItems(heroId) {
  const [state, setState] = useState({ loading: false, popularity: null, catalog: null, error: null });
  useEffect(() => {
    if (!heroId) return;
    let cancelled = false;
    setState({ loading: true, popularity: null, catalog: null, error: null });
    Promise.all([getItemPopularity(heroId), getItemsCatalog()])
      .then(([popularity, catalog]) => {
        if (!cancelled) setState({ loading: false, popularity, catalog, error: null });
      })
      .catch(() => {
        if (!cancelled) {
          setState({ loading: false, popularity: null, catalog: null, error: "Не удалось загрузить данные по предметам." });
          notify("Данные по предметам не загрузились.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [heroId]);
  return state;
}

/* ---------- lane role win rates (real OpenDota scenario data) ---------- */

const LANE_LABELS = { 1: "Сейф-лейн", 2: "Мид", 3: "Оффлейн", 4: "Джунгли" };

async function getLaneRoles(heroId) {
  const cacheKey = `dw_laneroles_${heroId}`;
  const cached = readLocalCache(cacheKey);
  if (cached) return cached;
  const r = await fetch(`https://api.opendota.com/api/scenarios/laneRoles?hero_id=${heroId}`);
  if (!r.ok) throw new Error("network");
  const data = await r.json();
  writeLocalCache(cacheKey, data);
  return data;
}

function useLaneRoles(heroId) {
  const [state, setState] = useState({ loading: false, rows: null, error: null });
  useEffect(() => {
    if (!heroId) return;
    let cancelled = false;
    setState({ loading: true, rows: null, error: null });
    getLaneRoles(heroId)
      .then((rows) => {
        if (!cancelled) setState({ loading: false, rows, error: null });
      })
      .catch(() => {
        if (!cancelled) setState({ loading: false, rows: null, error: "Не удалось загрузить данные по линиям." });
      });
    return () => {
      cancelled = true;
    };
  }, [heroId]);
  return state;
}

/* ---------- experimental: win rate strictly since the current patch (via Explorer SQL) ---------- */

let latestPatchPromise = null;

async function getLatestPatch() {
  if (latestPatchPromise) return latestPatchPromise;
  const cached = readLocalCache("dw_latest_patch");
  if (cached) {
    latestPatchPromise = Promise.resolve(cached);
    return cached;
  }
  latestPatchPromise = (async () => {
    const r = await fetch("https://api.opendota.com/api/constants/patch");
    if (!r.ok) throw new Error("network");
    const patches = await r.json(); // [{ name, date }, ...] chronological
    const latest = patches[patches.length - 1];
    const ts = Math.floor(new Date(latest.date).getTime() / 1000);
    const data = { name: latest.name, ts };
    writeLocalCache("dw_latest_patch", data);
    return data;
  })();
  return latestPatchPromise;
}

/* Matchups from ordinary public games instead of the tiny pro sample. There is no simple
   endpoint for this, so it goes through Explorer SQL: unnest the opposing team of every
   public match the hero appears in and count wins per enemy. Heavier and slower than the
   pro endpoint, hence the explicit toggle and long cache. */
async function getPatchWinRate(heroId) {
  const patch = await getLatestPatch();
  const cacheKey = `dw_patchwr_${heroId}_${patch.name}`;
  const cached = readLocalCache(cacheKey);
  if (cached) return { ...cached, patchName: patch.name };

  const sql = `
    SELECT
      COUNT(*) AS games,
      SUM(CASE WHEN
        (radiant_win AND ${heroId} = ANY(string_to_array(radiant_team, ',')::int[]))
        OR (NOT radiant_win AND ${heroId} = ANY(string_to_array(dire_team, ',')::int[]))
      THEN 1 ELSE 0 END) AS wins
    FROM public_matches
    WHERE start_time >= ${patch.ts}
    AND (${heroId} = ANY(string_to_array(radiant_team, ',')::int[]) OR ${heroId} = ANY(string_to_array(dire_team, ',')::int[]))
  `.replace(/\s+/g, " ").trim();

  const r = await fetch(`https://api.opendota.com/api/explorer?sql=${encodeURIComponent(sql)}`);
  if (!r.ok) throw new Error("network");
  const json = await r.json();
  const row = json.rows && json.rows[0];
  if (!row) throw new Error("no data");
  const data = { games: Number(row.games) || 0, wins: Number(row.wins) || 0 };
  writeLocalCache(cacheKey, data);
  return { ...data, patchName: patch.name };
}

/* ---------- experimental: global monthly win-rate trend for a hero (via Explorer SQL) ---------- */

async function getHeroMonthlyTrend(heroId) {
  const cacheKey = `dw_monthly_${heroId}`;
  const cached = readLocalCache(cacheKey, PLAYER_TTL_MS * 4); // ~1h, this data doesn't need to be ultra-fresh
  if (cached) return cached;

  const sql = `
    SELECT
      date_trunc('month', to_timestamp(start_time)) AS month,
      COUNT(*) AS games,
      SUM(CASE WHEN
        (radiant_win AND ${heroId} = ANY(string_to_array(radiant_team, ',')::int[]))
        OR (NOT radiant_win AND ${heroId} = ANY(string_to_array(dire_team, ',')::int[]))
      THEN 1 ELSE 0 END) AS wins
    FROM public_matches
    WHERE start_time >= extract(epoch FROM now() - interval '6 months')
    AND (${heroId} = ANY(string_to_array(radiant_team, ',')::int[]) OR ${heroId} = ANY(string_to_array(dire_team, ',')::int[]))
    GROUP BY month
    ORDER BY month ASC
  `.replace(/\s+/g, " ").trim();

  const r = await fetch(`https://api.opendota.com/api/explorer?sql=${encodeURIComponent(sql)}`);
  if (!r.ok) throw new Error("network");
  const json = await r.json();
  const rows = (json.rows || []).map((row) => {
    const d = new Date(row.month);
    return {
      label: `${MONTH_RU[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`,
      games: Number(row.games) || 0,
      winRate: Number(row.games) > 0 ? Math.round((Number(row.wins) / Number(row.games)) * 1000) / 10 : 0,
    };
  });
  writeLocalCache(cacheKey, rows);
  return rows;
}

function useHeroMonthlyTrend(heroId) {
  const [state, setState] = useState({ loading: false, rows: null, error: null });
  useEffect(() => {
    if (!heroId) return;
    let cancelled = false;
    setState({ loading: true, rows: null, error: null });
    getHeroMonthlyTrend(heroId)
      .then((rows) => {
        if (!cancelled) setState({ loading: false, rows, error: null });
      })
      .catch(() => {
        if (!cancelled) setState({ loading: false, rows: null, error: "unavailable" });
      });
    return () => {
      cancelled = true;
    };
  }, [heroId]);
  return state;
}

function usePatchWinRate(heroId) {
  const [state, setState] = useState({ loading: false, data: null, error: null });
  useEffect(() => {
    if (!heroId) return;
    let cancelled = false;
    setState({ loading: true, data: null, error: null });
    getPatchWinRate(heroId)
      .then((data) => {
        if (!cancelled) setState({ loading: false, data, error: null });
      })
      .catch(() => {
        // experimental feature — fail silently, rest of the page stays unaffected
        if (!cancelled) setState({ loading: false, data: null, error: "unavailable" });
      });
    return () => {
      cancelled = true;
    };
  }, [heroId]);
  return state;
}

/* ---------- personal profile (public OpenDota player data, Steam32 account id — no login needed) ---------- */

function steam64To32(id64str) {
  try {
    const id64 = BigInt(id64str);
    const base = 76561197960265728n;
    if (id64 < base) return null;
    return (id64 - base).toString();
  } catch {
    return null;
  }
}

function parseSteamAccountId(raw) {
  const trimmed = (raw || "").trim();
  const profileMatch = trimmed.match(/\/profiles\/(\d{17})/);
  if (profileMatch) return steam64To32(profileMatch[1]);
  if (/^\d{17}$/.test(trimmed)) return steam64To32(trimmed);
  if (/^\d+$/.test(trimmed)) return trimmed;
  return null;
}

const PLAYER_TTL_MS = 15 * 60 * 1000; // 15 minutes — personal data changes often

async function fetchPlayerBundle(accountId, rankedOnly = true) {
  const cacheKey = `dw_player_${accountId}_${rankedOnly ? "ranked" : "all"}`;
  const cached = readLocalCache(cacheKey, PLAYER_TTL_MS);
  if (cached) return cached;

  /* У OpenDota по умолчанию включён фильтр significant=1: он отбрасывает турбо и
     нестандартные режимы. Чтобы «Все матчи» действительно означало все, его надо снять. */
  const lobby = rankedOnly ? "?lobby_type=7" : "?significant=0";
  const lobbyAmp = rankedOnly ? "&lobby_type=7" : "&significant=0";

  const [profileRes, wlRes, heroesRes, matchesRes, peersRes] = await Promise.all([
    fetch(`https://api.opendota.com/api/players/${accountId}`),
    // lobby_type=7 — только рейтинговые; без него считаются все режимы
    fetch(`https://api.opendota.com/api/players/${accountId}/wl${lobby}`),
    fetch(`https://api.opendota.com/api/players/${accountId}/heroes${lobby}`),
    // gpm/xpm/last_hits/lane_role приходят только если запросить их явно
    fetch(
      `https://api.opendota.com/api/players/${accountId}/matches?limit=300${lobbyAmp}` +
        "&project=kills&project=deaths&project=assists" +
        "&project=gold_per_min&project=xp_per_min&project=last_hits" +
        "&project=lane_role&project=duration&project=hero_damage&project=tower_damage" +
        "&project=party_size" +
        "&project=hero_id&project=start_time&project=radiant_win&project=player_slot"
    ),
    fetch(`https://api.opendota.com/api/players/${accountId}/peers${lobby}`),
  ]);
  if (!profileRes.ok || !wlRes.ok || !heroesRes.ok || !matchesRes.ok) throw new Error("network");

  const profile = await profileRes.json();
  const wl = await wlRes.json();
  const heroesPlayed = await heroesRes.json();
  const matches = await matchesRes.json();
  const peers = peersRes.ok ? await peersRes.json() : [];

  const data = { profile, wl, heroesPlayed, matches, peers };
  writeLocalCache(cacheKey, data);
  return data;
}

function usePlayerBundle(accountId, rankedOnly = true) {
  const [state, setState] = useState({ loading: false, data: null, error: null });
  useEffect(() => {
    if (!accountId) {
      setState({ loading: false, data: null, error: null });
      return;
    }
    let cancelled = false;
    setState({ loading: true, data: null, error: null });
    fetchPlayerBundle(accountId, rankedOnly)
      .then((data) => {
        if (!cancelled) setState({ loading: false, data, error: null });
      })
      .catch(() => {
        if (!cancelled) {
          setState({ loading: false, data: null, error: "Не удалось загрузить профиль. Проверь ID или настройки приватности матчей в Dota 2." });
          notify("Профиль не загрузился — проверь ID и приватность матчей.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, rankedOnly]);
  return state;
}

/* ---------- root app ---------- */

const TABS = [
  { key: "home", label: "Главная", icon: Home },
  { key: "live", label: "Драфт онлайн", icon: Lightbulb },
  { key: "draft", label: "Драфт 5×5", icon: Users },
  { key: "captains", label: "Тренажёр", icon: Swords },
  { key: "card", label: "Карточка", icon: IdCard },
  { key: "table", label: "Контрпики", icon: Table2 },
  { key: "compare", label: "Сравнение", icon: GitCompare },
  { key: "roles", label: "Топ по ролям", icon: Crown },
  { key: "matches", label: "Матчи", icon: History },
  { key: "habits", label: "Мои ошибки", icon: Lightbulb },
  { key: "myhero", label: "На герое", icon: Star },
  { key: "party", label: "Пати", icon: Users },
  { key: "profile", label: "Профиль", icon: User },
  { key: "reference", label: "Способности и предметы", icon: BookOpen },
  { key: "patches", label: "Патчи", icon: History },
  { key: "pricing", label: "Тарифы", icon: Gem },
];

/* Если что-то падает, пользователь видел пустой серый экран и не мог сообщить, что
   именно сломалось. Теперь ошибка выводится на страницу. */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("[DraftHex] сбой интерфейса:", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={styles.crashWrap}>
        <div style={styles.crashCard}>
          <div style={styles.crashTitle}>Что-то сломалось</div>
          <div style={styles.crashText}>
            Страница не смогла отрисоваться. Ниже техническая причина — пришли её,
            и я починю.
          </div>
          <pre style={styles.crashPre}>{String(this.state.error && this.state.error.message || this.state.error)}</pre>
          <button
            style={styles.crashBtn}
            onClick={() => {
              try {
                localStorage.clear();
              } catch {
                // хранилище недоступно
              }
              window.location.reload();
            }}
          >
            Очистить данные и перезагрузить
          </button>
        </div>
      </div>
    );
  }
}

export default function AppRoot() {
  return (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}

function App() {
  const [heroes, setHeroes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  /* Сессия: после входа через Steam запоминаем игрока, чтобы разделы знали, кто он,
     и не приходилось вводить ID заново после перезагрузки. */
  const [steamIdFromUrl] = useState(() => {
    if (typeof window === "undefined") return null;
    const id = new URLSearchParams(window.location.search).get("steamid");
    if (id) window.history.replaceState({}, "", window.location.pathname);
    return id;
  });

  /* Ссылка на разбор: /?match=ID&s=слот игрока. Адрес чистим, матч помним до закрытия вкладки. */
  const [shared] = useState(() => {
    if (typeof window === "undefined") return null;
    const q = new URLSearchParams(window.location.search);
    const id = q.get("match");
    if (!/^\d{6,12}$/.test(id || "")) return null;
    window.history.replaceState({}, "", window.location.pathname);
    saveOpenMatch(id);
    return { id, slot: /^\d{1,3}$/.test(q.get("s") || "") ? Number(q.get("s")) : null };
  });

  const [steamId, setSteamId] = useState(() => {
    if (steamIdFromUrl) return steamIdFromUrl;
    try {
      return localStorage.getItem("dw_steam_id");
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!steamIdFromUrl) return;
    setSteamId(steamIdFromUrl);
    try {
      localStorage.setItem("dw_steam_id", steamIdFromUrl);
    } catch {
      // хранилище недоступно — сессия проживёт до перезагрузки
    }
  }, [steamIdFromUrl]);

  useAutoParse(useMemo(() => parseSteamAccountId(steamId || ""), [steamId]));

  function signOut() {
    setSteamId(null);
    try {
      localStorage.removeItem("dw_steam_id");
      localStorage.removeItem("dw_premium_paid");
    } catch {
      // ничего страшного
    }
    setTab("home");
  }
  const [tab, setTabState] = useState(() => {
    if (steamIdFromUrl) return "profile";
    if (shared) return "matches";
    const landed = sectionAt(window.location.pathname);
    if (landed && landed.section.path !== "/") return landed.section.tab;
    try {
      const saved = localStorage.getItem("dw_last_tab");
      if (saved && TABS.some((t) => t.key === saved)) return saved;
    } catch {
      // storage unavailable — fall back to home
    }
    return "home";
  });

  function setTab(next) {
    setMatchToOpen(null);
    saveOpenMatch(null);
    setTabState(next);
    try {
      localStorage.setItem("dw_last_tab", next);
    } catch {
      // storage unavailable — tab just won't persist
    }
  }
  /* Герой из адреса /geroi/axe или выбранный руками. Первый по списку, пока ничего не выбрано, в адрес не попадает. */
  const [slug] = useState(() => sectionAt(window.location.pathname)?.slug || null);
  const [selectedId, setSelected] = useState(null);
  const [picked, setPicked] = useState(Boolean(slug));
  const setSelectedId = (id) => { setPicked(true); setSelected(id); };
  const pickFirst = (list) => { const h = slug && list.find((x) => heroSlug(x.localized_name) === slug); if (!h) setPicked(false); if (list.length) setSelected((h || list[0]).id); };
  const [matchToOpen, setMatchToOpen] = useState(() => shared?.id || null);
  const [myHero, setMyHero] = useState(null);
  const [more, setMore] = useState(false);
  const [toast, setToast] = useState(null);
  const [showTour, setShowTour] = useState(() => {
    if (shared || (sectionAt(window.location.pathname)?.section.path || "/") !== "/") return false; // пришли за конкретной страницей, а не знакомиться с сайтом
    try {
      return !localStorage.getItem("dw_tour_seen_v1");
    } catch {
      return false;
    }
  });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  useEffect(() => {
    toastListener = setToast;
    return () => {
      toastListener = null;
    };
  }, []);

  function closeTour() {
    setShowTour(false);
    try {
      localStorage.setItem("dw_tour_seen_v1", "1");
    } catch {
      // storage unavailable — tour will just show again next time
    }
  }

  useEffect(() => {
    const cached = readLocalCache("dw_hero_stats");
    if (cached) {
      cached.forEach((h) => knownHeroes.set(h.id, h));
      setHeroes(cached);
      setLoading(false);
      pickFirst(cached);
      return; // instant load, skip network — refreshes again after TTL expires
    }
    fetch("https://api.opendota.com/api/heroStats")
      .then((r) => {
        if (!r.ok) throw new Error("network");
        return r.json();
      })
      .then((data) => {
        writeLocalCache("dw_hero_stats", data);
        data.forEach((h) => knownHeroes.set(h.id, h));
        setHeroes(data);
        setLoading(false);
        pickFirst(data);
      })
      .catch(() => {
        setError("Не удалось загрузить данные OpenDota. Проверь подключение к интернету и обнови страницу.");
        setLoading(false);
      });
  }, []);

  const heroById = (id) => heroes.find((h) => h.id === id);
  const selected = selectedId ? heroById(selectedId) : null;

  /* У каждого раздела свой адрес и заголовок: их видят поисковики, ими можно делиться, работает кнопка «Назад». */
  const cardHero = tab === "card" && picked ? selected : null;
  const firstPath = useRef(true);
  useEffect(() => {
    if (tab === "card" && picked && !selected) return; // герои ещё грузятся
    const section = SECTIONS.find((s) => s.tab === tab);
    const path = cardHero ? `/geroi/${heroSlug(cardHero.localized_name)}` : pathOf(tab) || "/";
    const { title } = cardHero ? heroTitle(cardHero.localized_name) : section || SECTIONS[0];
    document.title = title;
    document.querySelector('link[rel="canonical"]')?.setAttribute("href", SITE + path);
    if (window.location.pathname !== path) window.history[firstPath.current ? "replaceState" : "pushState"]({}, "", path + window.location.hash);
    firstPath.current = false;
  }, [tab, cardHero, picked, selected]);
  useEffect(() => {
    const back = () => {
      const at = sectionAt(window.location.pathname);
      if (!at) return;
      const h = at.slug && [...knownHeroes.values()].find((x) => heroSlug(x.localized_name) === at.slug);
      if (h) { setPicked(true); setSelected(h.id); } else setPicked(false);
      setTabState(at.section.tab);
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  return (
    <div style={styles.page}>
      <a className="skip-link" href="#main">К содержимому</a>
      <style>{`
        * { box-sizing: border-box; }
        html, body { overflow-x: clip; max-width: 100%; margin: 0; padding: 0; }
        body { display: block !important; place-items: initial !important; min-width: 0 !important; }
        #root { max-width: none !important; width: 100% !important; margin: 0 !important; padding: 0 !important; border: 0 !important; text-align: left !important; }
        ::-webkit-scrollbar { width: 8px; height: 8px; }
        ::-webkit-scrollbar-thumb { background: #3A4857; border-radius: 4px; }
        button { font-family: inherit; }
        :root { color-scheme: dark; }
        body { background: #0B0F14; color: #F1F4F7; font-size: 16px; line-height: 1.45; letter-spacing: 0; }
        h1, h2, h3 { color: #F1F4F7; font-family: inherit; }
        p { margin-top: 0; }
        .skip-link { position: absolute; left: -9999px; }
        .skip-link:focus { left: 12px; top: 12px; z-index: 300; padding: 10px 14px; background: #35D399; color: #0B0F14; }
        .side-nav {
          position: fixed; inset: 0 auto 0 0; width: 232px; z-index: 50; overflow-y: auto; scrollbar-width: none;
          display: flex; flex-direction: column; gap: 2px; padding: 24px 16px; background: #111820;
        }
        .nav-brand {
          display: flex; align-items: center; gap: 11px; padding: 0 12px; min-height: 40px; border: 0;
          background: transparent; color: #F1F4F7; font-size: 20px; font-weight: 800; cursor: pointer;
        }
        .side-nav .nav-brand { margin-bottom: 20px; }
        .nav-item {
          display: flex; align-items: center; gap: 12px; width: 100%; min-height: 46px; padding: 0 12px; border: 0; background: transparent;
          color: #9AA6B3; font-size: 16px; font-weight: 600; text-align: left; cursor: pointer;
        }
        .nav-item:hover, .nav-item.active { color: #F1F4F7; }
        .nav-item.active svg { color: #35D399; }
        .nav-sub { margin: 0 0 8px 21px; border-left: 2px solid #202B36; }
        .nav-sub button { position: relative; display: flex; align-items: center; width: 100%; min-height: 38px; padding: 0 0 0 22px; border: 0; background: none; color: #9AA6B3; font-size: 15px; text-align: left; cursor: pointer; }
        .nav-sub button:hover, .nav-sub .on { color: #F1F4F7; }
        .nav-sub .on { font-weight: 600; }
        .nav-sub .on::before { content: ""; position: absolute; left: -8px; width: 14px; height: 16px; background: #35D399; clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); }
        .nav-patch { margin: 22px 12px 0; font-size: 14px; color: #9AA6B3; }
        .nav-patch button { display: block; min-height: 32px; padding: 0; border: 0; background: transparent; color: #35D399; font-size: 14px; cursor: pointer; }
        .ha { display: block; position: relative; overflow: hidden; width: 100%; height: 100%; background: #171F28 center / max(100%, 460px) auto no-repeat; }
        .ha > :first-child:not(.ha-full) { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .ha-full { position: absolute; left: 50%; top: -5%; width: auto; max-width: none; height: 160%; transform: translateX(-50%); opacity: 0; transition: opacity .2s; }
        .ha.on .ha-full { opacity: 1; } .ha.seen .ha-full { transition: none; }
        .tab-content { animation: tabIn .18s ease-out; }
        @keyframes tabIn { from { opacity: .3; } to { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { .tab-content { animation: none; } }
        .mm { position: relative; width: 100%; aspect-ratio: 1; overflow: hidden; background: #111820; }
        .mm-cam { position: absolute; inset: 0; transform-origin: 0 0; transition: transform .9s cubic-bezier(.65, 0, .25, 1); }
        .mm-img { position: absolute; inset: 0; width: 100%; height: 100%; filter: brightness(.72) saturate(.8); }
        .mm svg { position: absolute; inset: 0; width: 100%; height: 100%; }
        .mm-dead { position: absolute; width: 14%; aspect-ratio: 1.6; padding: .6%; clip-path: polygon(13% 0, 87% 0, 100% 50%, 87% 100%, 13% 100%, 0 50%); transition: transform .9s cubic-bezier(.65, 0, .25, 1); }
        .mm-dead > :first-child { display: flex; width: 100% !important; height: 100% !important; clip-path: polygon(13% 0, 87% 0, 100% 50%, 87% 100%, 13% 100%, 0 50%); }
        .mm-dead > b { position: absolute; left: 50%; bottom: 0; min-width: 24%; padding: 0 4px 1px; background: #0B0F14; color: #F1F4F7; font-size: clamp(11px, 2.6vw, 16px); line-height: 1.1; text-align: center; transform: translateX(-50%); }
        .mm-legend { display: flex; flex-wrap: wrap; gap: 3px 14px; margin-top: 8px; font-size: 13px; color: #9AA6B3; }
        .mm-legend i { display: inline-block; width: 10px; height: 11px; margin-right: 6px; clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); }
        .deck-story { margin: 0 0 16px; padding: 0; list-style: none; }
        .deck-story li { position: relative; padding: 4px 0 4px 20px; font-size: 16px; line-height: 1.45; }
        .deck-story li::before { content: ""; position: absolute; left: 0; top: 11px; width: 9px; height: 10px; background: #4A5866; clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); }
        .deck-h { margin: 20px 0 8px; font-size: 17px; font-weight: 700; }
        .ft { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 16px 0; }
        .ft-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; margin-bottom: 6px; } .ft-head span { font-size: 13px; color: #9AA6B3; }
        .ft-row { display: grid; grid-template-columns: 54px minmax(0, 1fr); gap: 9px; align-items: center; min-height: 38px; } .ft-row.off { opacity: .42; }
        .ft-row > :first-child { width: 54px !important; height: 31px !important; }
        .ft-row span { display: flex; flex-wrap: wrap; align-items: center; gap: 0 6px; font-size: 13px; color: #9AA6B3; } .ft-row em { font-style: normal; color: #F1F4F7; } .ft-row b { margin-left: auto; font-size: 19px; color: #F1F4F7; }
        .ft-row i { display: block; height: 5px; margin-top: 2px; background: #2A3744; } .ft-row u { display: block; height: 100%; }
        .hx { clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); }
        .sec-tabs { display: none; }
        .all-sec { display: none; }
        .top-user { display: flex; align-items: center; justify-content: center; width: 40px; height: 44px; padding: 0; border: 0; background: #202B36; color: #F1F4F7; cursor: pointer; clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); }
        .top-bar, .bottom-nav { display: none; }
        .main { margin-left: 232px; padding: 28px 32px; }
        .main-bleed { padding: 0; }
        .main-bleed > footer { padding-bottom: 28px; }
        .hero-band { position: relative; overflow: hidden; min-height: 470px; display: flex; background: #171F28; }
        .hero-band-bg { position: absolute; inset: 0; width: 100%; height: 100%; }
        .hero-band-art { position: absolute; right: -40px; bottom: -34px; width: min(690px, 58%); height: auto; }
        .hero-band-text {
          position: relative; width: 100%; max-width: 560px; padding: 30px 28px 36px;
          display: flex; flex-direction: column; justify-content: space-between; gap: 28px;
        }
        .home-inner { padding: 24px 28px 0; }
        .battle { display: flex; flex-wrap: wrap; gap: 24px 40px; }
        .battle-map { flex: 3 1 440px; min-width: 0; }
        .battle-side { flex: 2 1 320px; min-width: 0; }
        @media (min-width: 1200px) {
          .battle-side { max-height: 900px; overflow-y: auto; }
        }
        @media (max-width: 1000px) {
          .side-nav { display: none; }
          .top-bar {
            position: sticky; top: 0; z-index: 60; display: flex; align-items: center; justify-content: space-between;
            height: 60px; padding: 0 14px; background: #111820;
          }
          .top-bar .nav-brand { padding: 0; }
          .bottom-nav {
            position: fixed; inset: auto 0 0 0; z-index: 55; display: grid; grid-template-columns: repeat(5, 1fr);
            background: #111820; padding-bottom: env(safe-area-inset-bottom);
          }
          .bottom-nav button {
            display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
            min-height: 58px; padding: 0; border: 0; background: transparent; color: #9AA6B3; font-size: 13px; cursor: pointer;
          }
          .bottom-nav button.active { color: #35D399; }
          .main { margin-left: 0; padding: 16px 14px calc(80px + env(safe-area-inset-bottom)); }
          .main-bleed { padding: 0 0 calc(80px + env(safe-area-inset-bottom)); }
          .home-inner { padding: 14px 14px 0; }
          .sec-tabs { display: flex; gap: 6px; margin: -2px -14px 18px; padding: 0 14px; }
          .sec-tabs button { flex-shrink: 0; min-height: 42px; padding: 0 14px; border: 0; background: #171F28; color: #9AA6B3; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; }
          .sec-tabs [aria-current] { background: #F1F4F7; color: #0B0F14; }
          .all-sec { position: fixed; inset: 60px 0 0; z-index: 54; display: grid; align-content: start; gap: 12px; overflow-y: auto; padding: 18px 14px calc(90px + env(safe-area-inset-bottom)); background: #0B0F14; }
          .all-sec h2 { margin: 0 0 4px; font-size: 44px; }
          .all-sec section { padding: 14px 18px; background: linear-gradient(240deg, transparent 21px, #171F28 21.5px); }
          .all-sec h3 { margin: 0 0 6px; font-size: 27px; }
          .all-sec section div { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
          .all-sec button { min-height: 44px; padding: 0; border: 0; background: none; color: #F1F4F7; font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
          .all-sec .on { color: #35D399; }
          .toast-box { bottom: calc(74px + env(safe-area-inset-bottom)) !important; }
        }
        @media (max-width: 700px) {
          .hero-band { display: block; min-height: 0; }
          .hero-band-text { padding: 16px 16px 0; gap: 26px; }
          .hero-band-bg { height: 270px; }
          .hero-band-art { position: relative; display: block; right: auto; bottom: auto; width: 104%; max-width: none; margin: 4px 0 -36px 4%; }
          .battle-map, .battle-side { flex-basis: 100%; }
        }
        input:focus-visible, button:focus-visible { outline: 2px solid #35D399; outline-offset: 2px; }
        .row, .role-row, .matchup-row, .side-row, .hero-chip, .suggestion-item {
          transition: background-color 0.18s ease-out, border-color 0.18s ease-out;
        }
        .row:hover { background: #2A3744 !important; }
        .hero-chip:hover { background: #2A3744 !important; border-color: #3A4857 !important; }
        .node-btn {
          cursor: pointer;
          transition: transform 0.15s ease;
          transform-box: fill-box;
          transform-origin: center;
          will-change: transform;
        }
        .node-btn:hover { transform: scale(1.15); }
        .edge-line { transition: opacity 0.25s ease, stroke-width 0.25s ease; }
        .spin { animation: spin 1s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeInUp { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        .role-row:hover, .side-row:hover { background: #2A3744; }
        .panel, .card { transition: border-color 0.18s ease-out; }
        @keyframes floatHero {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-14px); }
        }
        @keyframes pulseGlow {
          0%, 100% { opacity: 0.6; transform: translateX(-50%) scale(1); }
          50% { opacity: 1; transform: translateX(-50%) scale(1.1); }
        }
        @keyframes spinSlow {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes nodePulse {
          0%, 100% { opacity: 0.5; transform: scale(1); }
          50% { opacity: 1; transform: scale(1.6); }
        }
        .hex-node { animation: nodePulse 2.4s ease-in-out infinite; transform-box: fill-box; }
        .home-card { transition: transform 0.18s ease-out, border-color 0.18s ease-out; will-change: transform; }
        .home-card:hover { transform: translateY(-3px); border-color: #35D399 !important; }
        .stat-box { transition: border-color 0.18s ease-out; }
        .stat-box:hover { border-color: #35D399 !important; }
        .btn-lift { transition: transform 0.15s ease-out; }
        .btn-lift:hover { transform: translateY(-1px); }
        .skeleton {
          background: linear-gradient(90deg, #202B36 25%, #2A3744 50%, #202B36 75%);
          background-size: 200% 100%;
          animation: shimmer 1.4s ease-in-out infinite;
        }
        @keyframes shimmer {
          from { background-position: 200% 0; }
          to { background-position: -200% 0; }
        }
        @keyframes toastIn {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          *, *::before, *::after {
            animation-duration: 0.01ms !important;
            animation-iteration-count: 1 !important;
            transition-duration: 0.01ms !important;
            scroll-behavior: auto !important;
          }
        }
        .recharts-wrapper, .recharts-surface, .recharts-wrapper svg,
        .recharts-sector, .recharts-rectangle, .recharts-layer, .recharts-pie {
          outline: none !important;
        }
        .recharts-wrapper *:focus, .recharts-wrapper *:focus-visible { outline: none !important; }
        .recharts-tooltip-wrapper { outline: none !important; }
        input, select, textarea { font-size: 16px !important; }
        @keyframes boltFlash {
          0%, 84%, 100% { opacity: 0; }
          86% { opacity: 0.9; }
          88% { opacity: 0.15; }
          90% { opacity: 0.75; }
          94% { opacity: 0; }
        }
        .rank-bolt { display: none; }
        @keyframes avatarPulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.03); }
        }
        @media (prefers-reduced-motion: reduce) {
          .rank-bolt, .rank-avatar { animation: none !important; }
        }
        .home-text-col { text-align: left; }

        .pf-num { font-family: 'Sofia Sans Extra Condensed', 'Onest', sans-serif; font-weight: 900; line-height: 0.95; }
        .pf-h { font-family: 'Sofia Sans Extra Condensed', 'Onest', sans-serif; font-weight: 900; font-size: 34px; line-height: 1; margin: 0 0 8px; color: #F1F4F7; }
        .pf-note { color: #9AA6B3; font-size: 13px; margin: 0 0 6px; }
        .pf-head { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; }
        .pf-hero { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px 40px; }
        .pf-big { font-size: clamp(88px, 17vw, 152px); }
        .pf-totals { display: flex; flex-wrap: wrap; gap: 14px 30px; padding-bottom: 8px; }
        .pf-totals .pf-num { font-size: 46px; }
        @media (max-width: 480px) { .pf-totals { display: grid; grid-template-columns: 1fr 1fr; } }
        .pf-totals div > span { display: block; color: #9AA6B3; font-size: 13px; }
        .pf-form { display: flex; gap: 2px; height: 80px; }
        .pf-form i { flex: 1; min-width: 0; display: flex; flex-direction: column; }
        .pf-form i > span { height: 40px; display: flex; align-items: flex-end; }
        .pf-form i > span + span { align-items: flex-start; border-top: 1px solid #9AA6B3; }
        .pf-form b { display: block; width: 100%; }
        .ps b { font-size: 17px; } .ps > div { margin: 10px 0; } .ps p { max-width: 760px; margin: 0 0 12px; line-height: 1.5; color: #9AA6B3; }
        .ps-row { display: grid; grid-template-columns: minmax(0, 1fr) 124px; gap: 10px; align-items: center; border-bottom: 1px solid #2A3744; }
        .ps-row .pf-row { border-bottom: 0; }
        .ps-row select { width: 100%; height: 40px; padding: 0 8px; border: 0; border-radius: 0; background: #202B36; color: #F1F4F7; font: inherit; font-size: 15px; }
        .bl-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 10px; } .bl-head .pf-h { margin: 0; }
        .bl-row { display: grid; grid-template-columns: 64px minmax(0, 1fr) auto; gap: 14px; align-items: center; padding: 10px 0; border-bottom: 1px solid #2A3744; }
        .bl-row img, .bl-tip img { display: block; width: 64px; height: 47px; object-fit: cover; background: #202B36; }
        .bl-row b { display: block; } .bl-row span { display: block; font-size: 14px; line-height: 1.35; color: #9AA6B3; } .bl-row > :last-child { text-align: right; } .bl-row .pf-num { font-size: 26px; }
        .foot-nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 18px; margin: 10px 0; } .foot-nav a { display: inline-flex; align-items: center; min-height: 36px; color: #9AA6B3; text-decoration: none; } .foot-nav a:hover { color: #F1F4F7; }
        .pro-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 14px; margin-bottom: 10px; } .pro-facts .pf-num { display: block; font-size: 32px; } .pro-facts span { font-size: 14px; line-height: 1.35; color: #9AA6B3; }
        .pro-row { display: grid; grid-template-columns: minmax(0, 1fr) auto 86px; gap: 14px; align-items: center; min-height: 56px; padding: 8px 0; border-bottom: 1px solid #2A3744; color: inherit; text-decoration: none; }
        .pro-row b, .pro-row span { display: block; } .pro-row span { font-size: 14px; color: #9AA6B3; } .pro-row em { font-style: normal; font-size: 20px; } .pro-row strong { font-size: 14px; text-align: right; }
        .bl-tip { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 14px; padding: 10px 0; } .bl-tip p { margin: 0; line-height: 1.45; } .bl-tip b { display: block; }
        .bl-ok { display: flex; gap: 10px; margin: 12px 0 0; line-height: 1.45; } .bl-ok svg { flex-shrink: 0; margin-top: 2px; color: #35D399; }
        .pf-cols { display: flex; flex-wrap: wrap; gap: 20px; }
        .pf-cols > section { flex: 1 1 300px; min-width: 0; padding: clamp(18px, 2.2vw, 26px) clamp(16px, 2.4vw, 28px); background: linear-gradient(240deg, transparent 21px, #171F28 21.5px); }
        .pf-cols > section.wide { flex: 3 1 440px; }
        .pf-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; padding: 4px 0; border: 0; border-bottom: 1px solid #2A3744; background: none; color: inherit; font: inherit; text-align: left; }
        button.pf-row { cursor: pointer; }
        .pf-cols > section { container-type: inline-size; }
        @container (max-width: 460px) { .pf-row .pf-bar { display: none; } .pf-row .pf-name { flex: 1 1 0; white-space: normal; } }
        button.pf-row:hover { background: #202B36; }
        .pf-row img { width: 64px; height: 36px; object-fit: cover; flex-shrink: 0; }
        .pf-name { flex: 0 1 170px; min-width: 0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .pf-games { flex: 0 0 62px; color: #9AA6B3; font-size: 14px; }
        .pf-bar { flex: 1; min-width: 24px; height: 6px; background: #F06B75; }
        .pf-bar > span { display: block; height: 100%; background: #35D399; }
        .pf-pct { flex: 0 0 52px; text-align: right; font-size: 26px; }
        .pf-issue { padding: 14px 0; border-bottom: 1px solid #2A3744; }
        .pf-issue .pf-num { font-size: 48px; color: #F06B75; }
        .pf-issue strong { display: block; margin-top: 4px; }
        .pf-issue p { margin: 0; color: #9AA6B3; font-size: 14px; }
        .pf-day { display: flex; justify-content: space-between; align-items: baseline; margin-top: 18px; padding-bottom: 6px; }
        .pf-match { min-height: 64px; margin-bottom: 5px; padding: 0 14px 0 0; border: 0; background: #171F28; }
        .pf-match:hover { background: #202B36 !important; }
        .pf-match img { width: 106px; height: 64px; }
        .pf-filters { display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: flex-end; }
        .pf-filters label { min-width: 0; } .pf-filters input[type=date] { appearance: none; -webkit-appearance: none; box-sizing: border-box; max-width: 100%; min-width: 0; height: 44px; display: flex; align-items: center; text-align: left; }
        .pf-filters input::-webkit-date-and-time-value { text-align: left; margin: 0; }
        @supports (-webkit-touch-callout: none) { .pf-filters input[type=date].empty::before { content: 'Любая'; color: #9AA6B3; } }
        @media (max-width: 760px) { .pf-dates label:first-child { flex-basis: 100%; } .pf-dates label { flex: 1 1 calc(50% - 9px); } }
        .pf-filters label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: #9AA6B3; flex: 1 1 140px; }
        @media (max-width: 560px) {
          .pf-name { flex: 1 1 0; }
          .pf-bar, .pf-row img + .pf-name + .pf-games + .pf-bar { display: none; }
          .pf-row img { width: 52px; height: 30px; }
          .pf-match img { width: 92px; height: 52px; } .pf-match { gap: 10px; }
          .pf-form i:nth-child(-n+15) { display: none; }
        }

        .deck { position: fixed; inset: 0; z-index: 1000; display: flex; flex-direction: column; background: #0B0F14; color: #F1F4F7; }
        .deck-top { display: flex; align-items: center; gap: 12px; padding: max(10px, env(safe-area-inset-top)) 14px 6px; }
        .deck-bars { flex: 1; display: flex; gap: 4px; }
        .deck-bars button { flex: 1; height: 5px; padding: 0; border: 0; cursor: pointer; background: #2A3744; transition: background .3s; }
        .deck-bars button.on { background: #35D399; }
        .deck-close { background: none; border: 0; color: #9AA6B3; cursor: pointer; padding: 6px; }
        .deck-body { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 8px 16px 16px; }
        .deck-nav { display: flex; gap: 10px; width: 100%; max-width: 1040px; margin: 0 auto; padding: 10px 16px max(12px, env(safe-area-inset-bottom)); }
        .deck-center { width: 100%; max-width: 520px; margin: auto; text-align: center; }
        .deck-center .pf-row { text-align: left; }
        .deck-grid { display: grid; gap: 14px; width: 100%; max-width: 1040px; margin: auto; }
        .deck-title { font-size: clamp(34px, 9vw, 52px); margin: 4px 0 14px; }
        .deck-gold { display: inline-flex; align-items: center; gap: 5px; font-weight: 700; font-size: 18px; }
        .deck-heads { display: flex; flex-wrap: wrap; gap: 5px; }
        .deck-heads > span { display: flex; border-bottom: 3px solid; padding-bottom: 2px; }
        .deck-heads img, .deck-heads span > span { width: 36px !important; height: 36px !important; }
        .deck-facts { display: flex; flex-wrap: wrap; gap: 8px 20px; margin: 14px 0; }
        .deck-facts span { display: inline-flex; align-items: center; gap: 6px; }
        .deck-tiles { display: flex; flex-wrap: wrap; gap: 10px; }
        .deck-tile { margin: 0; width: 76px; text-align: center; }
        .deck-tile img, .deck-none { display: block; width: 60px; height: 60px; margin: 0 auto; object-fit: cover; box-shadow: 0 0 0 3px #F06B75; }
        .deck-tile.item img, .deck-tile.item .deck-none { width: 76px; height: 55px; }
        .deck-tile.used img, .deck-tile.used .deck-none { box-shadow: 0 0 0 3px #35D399; }
        .deck-none { display: flex; align-items: center; justify-content: center; background: #2A3744; font-size: 28px; }
        .deck-tile figcaption { margin-top: 9px; font-size: 13px; line-height: 1.25; color: #C9D2DB; overflow-wrap: anywhere; }
        .deck-tip { display: flex; gap: 12px; margin: 0 0 16px; padding: 14px 16px; background: #12332A; color: #35D399; } .deck-tip svg { flex-shrink: 0; }
        .deck-tip p { margin: 0; color: #F1F4F7; font-size: 17px; font-weight: 500; line-height: 1.4; }
        .deck-portrait > * { width: 100%; max-width: 420px; height: auto; margin: 0 auto; aspect-ratio: 16 / 10; }
        .deck-counts { display: flex; justify-content: center; gap: 28px; margin-top: 22px; }
        .deck-counts div { display: flex; flex-direction: column; align-items: center; gap: 2px; }
        .deck-counts b { font-size: 52px; }
        .deck-counts span { font-size: 13px; color: #9AA6B3; }
        .deck-habit { display: flex; align-items: center; gap: 16px; padding: 14px 0; border-bottom: 1px solid #2A3744; text-align: left; }
        .deck-habit b { font-size: 46px; color: #F06B75; flex: 0 0 64px; }
        .deck-habit span { font-weight: 600; }
        .deck-habit small { display: block; font-weight: 400; color: #9AA6B3; }
        .deck-in > * { animation: deckIn .45s cubic-bezier(.2, .7, .2, 1) both; }
        .deck-in > :nth-child(2) { animation-delay: .08s; }
        .deck-in > :nth-child(3) { animation-delay: .16s; }
        .deck-in > :nth-child(4) { animation-delay: .24s; }
        .deck-in > :nth-child(5) { animation-delay: .32s; }
        .deck-in > :nth-child(n+6) { animation-delay: .4s; }
        @keyframes deckIn { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        @keyframes deckPop { from { opacity: 0; transform: scale(1.35); } to { opacity: 1; transform: none; } }
        @media (min-width: 860px) {
          .deck-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 40px; align-items: start; }
        }
        @media (prefers-reduced-motion: reduce) {
            .deck-in > * { animation: none; }
        }

        .deck-lead { width: 100%; max-width: 1040px; margin: 0 auto; padding: 0 16px 4px; }
        .deck-lead-text { display: flex; flex-wrap: wrap; gap: 2px 10px; font-size: 14px; color: #9AA6B3; }
        .deck-lead-bar { position: relative; height: 6px; margin-top: 4px; background: #2A3744; }
        .deck-lead-bar i { position: absolute; top: 0; bottom: 0; transition: left .6s, width .6s, background .6s; }
        .deck-lead-bar::after { content: ""; position: absolute; left: 50%; top: -3px; bottom: -3px; width: 2px; background: #F1F4F7; }
        .deck-events { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
        .deck-events span { font-size: 13px; padding: 3px 8px; border-left: 3px solid; background: #202B36; }
        .deck-stars { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px; }
        .deck-star { border-top: 3px solid; padding-top: 6px; min-width: 0; }
        .deck-star img { width: 50px; height: 28px; }
        .deck-tiles.deck-used { gap: 14px 12px; }
        .sb-stars { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; text-align: center; }
        .sb-star { min-width: 0; }
        .sb-star img { width: 100%; max-width: 180px; height: auto; aspect-ratio: 16 / 9; object-fit: cover; }

        .dr h3 { margin: 16px 0 6px; font-size: 15px; font-weight: 600; }
        .dr-verdict { font-size: clamp(28px, 7vw, 40px); margin: 0 0 16px; }
        .dr-sides { display: grid; gap: 28px; }
        @media (min-width: 860px) { .dr-sides { grid-template-columns: 1fr 1fr; gap: 40px; } }
        .dr-sides section { min-width: 0; }
        .dr-team { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; margin-top: 10px; }
        .dr-team figure { margin: 0; text-align: center; }
        .dr-team figure > :first-child { display: block; width: 100% !important; height: auto !important; aspect-ratio: 16 / 9; object-fit: cover; }
        .dr-team figcaption { font-size: 18px; padding: 5px 0 3px; }
        .dr-point { display: flex; align-items: center; gap: 10px; padding: 7px 0 7px 10px; margin-bottom: 6px; border-left: 3px solid; }
        .dr-point > span:last-child { min-width: 0; }
        .dr-point b { display: block; font-weight: 600; }
        .dr-point small { color: #9AA6B3; font-size: 14px; }
        .dr-icons { display: flex; gap: 3px; flex-shrink: 0; }
        .dr-icons img, .dr-better img { width: 44px; height: 28px; }
        .dr-better { display: flex; flex-wrap: wrap; gap: 10px 22px; margin-bottom: 8px; }
        .dr-better > span { display: inline-flex; align-items: center; gap: 8px; }
        .dr-better b { color: #35D399; font-size: 20px; }

        .hc-top { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 18px 32px; margin-bottom: 14px; }
        .hc-art { flex: 1 1 280px; max-width: 460px; }
        .hc-art > * { display: block; width: 100% !important; height: auto !important; aspect-ratio: 16 / 9; object-fit: cover; }
        .hc-name { margin: 0; font-size: clamp(44px, 8vw, 68px); }
        .hc-wr { font-size: 88px; margin-top: 10px; }
        .score-col { width: 170px; }
        @media (max-width: 700px) { .score-col { width: 46px; } .score-bar { display: none; } }

        .ref-pick > div > button { flex-direction: row !important; align-items: center !important; gap: 14px !important; }
        .ref-pick > div > button > :first-child { width: 128px !important; flex-shrink: 0; }

        .pn-sec summary { display: flex; align-items: baseline; justify-content: space-between; min-height: 48px; padding-top: 10px; cursor: pointer; border-bottom: 1px solid #2A3744; list-style: none; }
        .pn-sec summary::-webkit-details-marker { display: none; }
        .pn-sec summary .pf-num { font-size: 28px; }
        .pn-sec summary .pf-num::before { content: "+"; display: inline-block; width: 22px; color: #35D399; }
        .pn-sec[open] summary .pf-num::before { content: "−"; }
        .pn-group { padding: 14px 0; border-bottom: 1px solid #2A3744; }
        .pn-group h3 { display: flex; align-items: center; gap: 12px; margin: 0 0 6px; font-size: 17px; font-weight: 600; }
        .pn-group h3 img { width: 64px; height: 36px; object-fit: cover; }
        .pn-group h4 { margin: 14px 0 4px; font-size: 15px; font-weight: 600; color: #35D399; }
        .pn-group p { margin: 0; padding: 4px 0; font-size: 15px; line-height: 1.5; max-width: 75ch; }
        .pn-group small { display: block; font-size: 14px; color: #9AA6B3; }

        .ld-board { position: sticky; top: 60px; z-index: 20; background: #0B0F14; padding: 6px 0 10px; box-shadow: 0 14px 16px -10px #0B0F14; }
        @media (min-width: 1001px) { .ld-board { top: 0; } }
        .ld-row { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
        .ld-side { width: 62px; flex-shrink: 0; min-height: 44px; padding: 0 0 0 8px; border: 0; border-left: 4px solid; background: none; font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
        .ld-slots { flex: 1; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 5px; max-width: 560px; }
        .ld-slots button { padding: 0; border: 0; background: none; aspect-ratio: 16 / 10; overflow: hidden; cursor: pointer; }
        .ld-slots button.empty { border: 2px solid; background: #202B36; }
        .ld-slots button > *, .ld-tiles button > :first-child { display: block; width: 100% !important; height: 100% !important; object-fit: cover; }
        .ld-picks { min-height: 104px; }
        .ld-tiles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 5px; max-width: 632px; margin-top: 8px; }
        .ld-tiles button { padding: 0 0 2px; border: 0; border-bottom: 3px solid transparent; background: #202B36; color: inherit; cursor: pointer; }
        .ld-tiles button[aria-pressed="true"] { border-bottom-color: #35D399; }
        .ld-tiles button > :first-child { height: auto !important; aspect-ratio: 16 / 9; }
        .ld-tiles b { display: block; padding-top: 5px; font-size: 21px; }
        .ld-why { margin-top: 6px; font-size: 14px; line-height: 1.4; }
        .ld-hint { margin: 10px 0; color: #9AA6B3; font-size: 15px; }
        .ld-roles { display: flex; gap: 6px; }
        .ld-roles button, .ld-tools button { flex-shrink: 0; min-width: 44px; min-height: 44px; padding: 0 12px; border: 0; border-radius: 6px; background: #202B36; color: #9AA6B3; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; }
        .ld-roles button[aria-pressed="true"], .ld-tools button[aria-pressed="true"] { background: #F1F4F7; color: #0B0F14; }
        .ld-tools { display: flex; flex-wrap: wrap; gap: 6px; }
        .ld-input { display: flex; gap: 8px; }
        .ld-mic { width: 52px; flex-shrink: 0; border: 0; border-radius: 6px; background: #2A3744; color: #35D399; cursor: pointer; }
        .ld-mic[aria-pressed="true"] { background: #F06B75; color: #0B0F14; }
        .ld-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); gap: 5px; }
        .ld-hero { padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; aspect-ratio: 16 / 10; }
        .ld-hero > :first-child { display: block; width: 100% !important; height: 100% !important; object-fit: cover; background: #202B36; }
        .ld-hero:disabled { opacity: 0.2; }
        .ld-found { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; }
        .ld-found .ld-hero { display: flex; align-items: center; gap: 10px; aspect-ratio: auto; min-height: 52px; background: #202B36; text-align: left; font-weight: 600; font-size: 15px; }
        .ld-found .ld-hero > :first-child { width: 84px !important; height: 52px !important; flex-shrink: 0; }

        .ld-stage { font-size: 15px; line-height: 1.45; color: #9AA6B3; }
        .ld-stage b { color: #F1F4F7; }
        .ld-parts { display: flex; flex-wrap: wrap; gap: 2px 14px; margin-top: 4px; font-size: 14px; color: #9AA6B3; }
        .ld-read { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
        .ld-read button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding: 0 16px; border: 0; border-radius: 6px; background: #2A3744; color: #35D399; font: inherit; font-weight: 600; cursor: pointer; }
        .ld-read button.on { background: #F06B75; color: #0B0F14; }
        .ld-read > button:only-child { flex: 1; }
        .ld-read span { font-size: 14px; color: #9AA6B3; }
        .ld-cam { position: relative; overflow: hidden; background: #000; aspect-ratio: 1.9; }
        .ld-cam video { position: absolute; left: 0; top: 34%; width: 100%; height: auto; }
        .ld-frame { position: absolute; left: 0; right: 0; top: 34%; }
        .ld-frame i { position: absolute; margin-top: 0.73%; aspect-ratio: 1.86; border: 2px solid #35D399; }
        .ld-cam p { position: absolute; left: 12px; right: 12px; bottom: 10px; margin: 0; text-align: center; font-size: 14px; font-weight: 600; color: #fff; text-shadow: 0 1px 4px #000; }
        .ld-confirm, .lb-row { scroll-margin-top: 260px; }
        .ld-confirm { min-height: 56px; border: 0; border-radius: 6px; background: linear-gradient(240deg, transparent 12px, #35D399 12.5px); color: #06130E; font: inherit; font-size: 18px; font-weight: 700; cursor: pointer; }
        .ld-confirm small { font-size: 14px; font-weight: 500; }
        .gp-order { list-style: none; margin: 0; padding: 0; }
        .gp-order li { display: flex; gap: 14px; padding: 12px 0; border-bottom: 1px solid #2A3744; }
        .gp-order li > .pf-num { width: 26px; font-size: 40px; color: #35D399; }
        .gp-order small, .gp-targets small { display: block; margin-bottom: 6px; font-size: 14px; color: #9AA6B3; }
        .gp-faces { display: flex; flex-wrap: wrap; gap: 8px 18px; }
        .gp-face { display: inline-flex; align-items: center; gap: 10px; }
        .gp-face > :first-child { width: 64px !important; height: 36px !important; object-fit: cover; }
        .gp-targets { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-top: 16px; }
        .gp-targets .gp-face { display: flex; margin-bottom: 6px; }
        .gp-steps { margin: 12px 0 0; padding: 0; list-style: none; }
        .gp-steps li { padding: 12px 0; border-bottom: 1px solid #2A3744; font-size: 16px; line-height: 1.5; max-width: 75ch; }
        .gp-lane { margin-bottom: 14px; padding: 4px 0 4px 12px; border-left: 4px solid; }
        .gp-lane .dr-icons { align-items: center; flex-wrap: wrap; margin: 6px 0; }
        .gp-lane .dr-icons span { margin: 0 6px; font-size: 14px; color: #9AA6B3; }
        .gp-lane p { margin: 0; line-height: 1.45; }
        .gp-card { padding: 18px 0; border-bottom: 1px solid #2A3744; }
        .gp-card header { display: flex; align-items: center; gap: 14px; margin-bottom: 10px; }
        .gp-card header > :first-child { width: 112px !important; height: 63px !important; object-fit: cover; flex-shrink: 0; }
        .gp-card h3 { margin: 0 0 4px; font-size: 30px; }
        .gp-card label { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 14px; color: #9AA6B3; }
        .gp-card select { min-height: 34px; padding: 0 6px; border: 0; border-radius: 6px; background: #2A3744; color: #F1F4F7; }
        .gp-card p { margin: 0 0 8px; line-height: 1.5; max-width: 75ch; }
        .gp-combo { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 6px; margin: 12px 0; }
        .gp-combo > span { padding-top: 12px; color: #9AA6B3; font-size: 20px; }
        .gp-combo .deck-tile { width: 70px; }
        .gp-combo .deck-tile img { box-shadow: 0 0 0 2px #3A4857; }
        .gp-items { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; margin-top: 12px; }
        .gp-items img { display: block; width: 62px; height: 45px; object-fit: cover; }
        .gp-items b { display: block; margin-top: 4px; font-size: 22px; color: #35D399; }
        .gp-items small { font-size: 14px; color: #9AA6B3; }

        .wc-main { display: flex; align-items: center; gap: 16px; }
        .wc-main > b { font-size: 72px; }
        .wc-main > div { flex: 1; min-width: 0; }
        .wc-main span { font-weight: 600; }
        .wc-main small { font-size: 14px; color: #9AA6B3; }
        .wc-bar { height: 8px; margin: 6px 0; background: #F06B75; }
        .wc-bar i { display: block; height: 100%; background: #35D399; transition: width .5s; }
        .wc-phases { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
        .wc-phases > div { border-top: 2px solid #3A4857; padding-top: 6px; }
        .wc-phases b { display: block; font-size: 38px; }
        .wc-phases span { font-size: 14px; line-height: 1.3; color: #9AA6B3; }
        .wc > p { margin: 10px 0 0; line-height: 1.45; }
        .wc-small { margin-top: 8px; padding-top: 8px; border-top: 1px solid #2A3744; max-width: 632px; }
        .wc-small .wc-main > b { font-size: 34px; }
        .wc-small .wc-main span { font-size: 14px; }
        .wc-small .wc-bar { height: 5px; margin: 3px 0 0; }
        .wc-small .wc-phases { margin-top: 6px; }
        .wc-small .wc-phases > div { display: flex; align-items: baseline; gap: 6px; border: 0; padding: 0; }
        .wc-small .wc-phases b { font-size: 21px; }
        .wc-small .wc-phases span { font-size: 13px; }

        .mh-main { padding: clamp(18px, 2.2vw, 28px); background: linear-gradient(240deg, transparent 21px, #12332A 21.5px); }
        .mh-main p { margin: 0 0 12px; max-width: 70ch; line-height: 1.5; }
        .mh-main .mh-big { font-size: 20px; font-weight: 600; line-height: 1.4; }
        .mh-dots { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; max-width: 420px; margin-bottom: 12px; }
        .mh-dots i { height: 14px; }
        .mh-cmp { display: grid; grid-template-columns: minmax(0, 200px) 1fr 58px; align-items: center; gap: 14px; min-height: 48px; border-bottom: 1px solid #2A3744; }
        .mh-cmp span { font-size: 14px; color: #9AA6B3; }
        .mh-cmp span b { display: block; font-size: 16px; color: #F1F4F7; }
        .mh-cmp div { height: 6px; background: #2A3744; }
        .mh-cmp div i { display: block; height: 100%; }
        .mh-cmp em { font-style: normal; font-size: 26px; text-align: right; }
        @media (max-width: 560px) { .mh-cmp { grid-template-columns: 124px 1fr 48px; gap: 10px; } }

        .ld-slots > div { min-width: 0; }
        .ld-slots > div button { display: block; width: 100%; }
        .ld-slots select { display: block; width: 100%; min-height: 30px; padding: 0 0 0 4px; border: 0; border-radius: 0; background: #2A3744; color: #F1F4F7; font-weight: 700; text-align: center; text-align-last: center; }
        .ld-slots button.empty { align-self: start; width: 100%; }
        .lb-row { display: grid; grid-template-columns: minmax(0, 1fr) 116px minmax(0, 1fr); align-items: center; gap: 10px; min-height: 60px; border-bottom: 1px solid #2A3744; max-width: 760px; }
        .lb-row > div { display: flex; gap: 5px; }
        .lb-row > div > * { flex: 0 1 72px; min-width: 0; width: auto !important; aspect-ratio: 16 / 9; object-fit: cover; }
        .lb-row > div > i { display: flex; align-items: center; justify-content: center; background: #202B36; color: #9AA6B3; font-style: normal; font-size: 14px; }
        .lb-row > .them { justify-content: flex-end; }
        .lb-row span { text-align: center; }
        .lb-row b { display: block; font-size: 14px; font-weight: 600; }
        .lb-row small { font-size: 14px; }

        .ls { margin: 12px 0 4px; background: #202B36; }
        .ls summary { padding: 13px 16px; min-height: 48px; font-weight: 600; color: #35D399; cursor: pointer; }
        .ls > *:not(summary) { margin: 0 16px 10px; max-width: 68ch; line-height: 1.5; font-size: 15px; color: #F1F4F7; }
        .ls h4 { font-size: 15px; font-weight: 700; margin-top: 14px !important; margin-bottom: 4px !important; }
        .ls ol { padding-left: 20px; }
        .ls li { margin-bottom: 6px; }
        .ls .pf-note { color: #9AA6B3; font-size: 14px; padding-bottom: 14px; }
        .hb-load { height: 6px; background: #2A3744; margin-top: 12px; max-width: 420px; }
        .hb-load i { display: block; height: 100%; background: #35D399; }
        .hb-ask { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; padding: 16px; background: #202B36; }
        .hb-ask p { margin: 0; flex: 1 1 260px; line-height: 1.5; }
        .hb-strip { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 6px; max-width: 480px; }
        @media (min-width: 760px) { .hb-strip { grid-template-columns: repeat(20, minmax(0, 1fr)); max-width: 860px; } }
        .hb-strip button { padding: 0 0 4px; border: 0; border-bottom: 5px solid #20A978; background: none; opacity: 0.55; cursor: pointer; aspect-ratio: auto; }
        .hb-strip button.hit { border-bottom-color: #F06B75; opacity: 1; }
        .hb-strip button > * { display: block; width: 100% !important; height: auto !important; aspect-ratio: 16 / 9; }
        .hb-row { padding: 16px 0; border-bottom: 1px solid #2A3744; }
        .hb-row h3 { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin: 0 0 6px; font-size: 18px; }
        .hb-row h3 .pf-num { font-size: 26px; white-space: nowrap; }
        .hb-small { display: flex; justify-content: space-between; align-items: center; min-height: 46px; border-bottom: 1px solid #2A3744; }
        .hb-small b { font-size: 22px; }
        .pt-pick { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 6px; }
        .pt-pick button { display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 8px 10px; border: 2px solid #2A3744; border-radius: 6px; background: none; color: #F1F4F7; font: inherit; text-align: left; cursor: pointer; min-width: 0; }
        .pt-pick button[aria-pressed="true"] { border-color: #35D399; background: #202B36; }
        .pt-pick img { width: 36px; height: 36px; }
        .pt-pick span { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 600; font-size: 14px; }
        .pt-pick small { display: block; font-weight: 400; color: #9AA6B3; font-size: 13px; }
        .pt-man { padding: 16px 0; border-bottom: 1px solid #2A3744; }
        .pt-man h3 { display: flex; justify-content: space-between; gap: 12px; margin: 0 0 6px; font-size: 19px; }
        .pt-man h3 span { font-size: 14px; font-weight: 400; color: #9AA6B3; white-space: nowrap; }
        .pt-man p { margin: 0 0 8px; line-height: 1.5; max-width: 70ch; }
        .pt-man .pt-line { color: #9AA6B3; } .pt-man .pt-line b { color: #F1F4F7; }
        .pt-best { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; color: #9AA6B3; font-size: 14px; }
        .pt-best i { display: flex; align-items: center; gap: 6px; font-style: normal; color: #F1F4F7; }
        .pt-best i > :first-child { width: 50px !important; height: 28px !important; }
        .nc-row { display: grid; grid-template-columns: minmax(0, 1fr) auto 118px; align-items: center; gap: 12px; min-height: 52px; border-bottom: 1px solid #2A3744; }
        .nc-row span { font-size: 15px; } .nc-row small { display: block; color: #9AA6B3; font-size: 14px; }
        .nc-row b { font-size: 26px; } .nc-row em { font-style: normal; font-size: 14px; text-align: right; }
        .pc-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; padding: 8px 0 8px 14px; margin-bottom: 8px; border-left: 4px solid; }
        .pc-row em { font-style: normal; font-size: 14px; } .pc-row p { grid-column: 1 / -1; margin: 0; color: #9AA6B3; font-size: 14px; line-height: 1.45; }
        .vw { display: grid; gap: 10px; }
        .vw button { background: none; cursor: pointer; }

        .db-top { display: flex; align-items: center; gap: 34px; }
        .db-top > b { font-size: 112px; line-height: 0.85; }
        .db-top > div { flex: 1; min-width: 0; }
        .db-top h1 { margin-bottom: 14px; }
        .db-phases { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; }
        .db-phases span { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; color: #9AA6B3; }
        .db-phases span b { font-size: 27px; }
        .db-names { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 27px; }
        .db-board { display: grid; gap: 8px; }
        .db-lane { display: grid; grid-template-columns: minmax(0, 1fr) 180px minmax(0, 1fr); background: #171F28; }
        .db-side { display: flex; gap: 4px; }
        .db-side > * { flex: 1; min-width: 0; height: 142px; }
        .db-hero { position: relative; overflow: hidden; background: #202B36; }
        .db-hero > button:first-child { display: block; width: 100%; height: 100%; padding: 0; border: 0; background: none; cursor: pointer; }
        .db-hero > button:first-child > * { display: flex; width: 100% !important; height: 100% !important; object-fit: cover; }
        .db-hero > i { position: absolute; left: 8px; top: 8px; display: flex; align-items: center; justify-content: center; width: 28px; height: 32px; background: #0B0F14; font-style: normal; font-size: 20px; pointer-events: none; }
        .db-hero > b { position: absolute; inset: auto 0 0; padding: 28px 12px 8px; background: linear-gradient(transparent, #0B0F14E8); pointer-events: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .db-x { position: absolute; right: 0; top: 0; display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; padding: 0; border: 0; background: #0B0F14B0; color: #F1F4F7; cursor: pointer; }
        .db-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 0; border: 3px solid transparent; background: #202B36; color: #9AA6B3; font: inherit; cursor: pointer; }
        .db-empty b { font-size: 30px; }
        .db-empty.on { border-color: #35D399; background: #12332A; color: #35D399; }
        .db-empty.foes.on { border-color: #F06B75; background: #3A2026; color: #F06B75; }
        .db-note { display: flex; flex-direction: column; justify-content: center; padding: 0 20px; background: #171F28; }
        .db-note span { font-size: 15px; color: #9AA6B3; }
        .db-mid { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; }
        .db-mid span { font-size: 15px; color: #9AA6B3; }
        .db-gauge { position: relative; width: 150px; height: 18px; background: #202B36; }
        .db-gauge i { position: absolute; top: 0; bottom: 0; transition: width .4s; }
        .db-gauge::after { content: ""; position: absolute; left: 50%; top: -4px; bottom: -4px; width: 3px; margin-left: -1px; background: #F1F4F7; }
        .db-ask { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 24px; margin-bottom: 14px; }
        .db-cands { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 10px; }
        .db-cands > button { display: grid; grid-template-columns: 128px minmax(0, 1fr); min-height: 116px; padding: 0; border: 3px solid transparent; background: #171F28; color: inherit; font: inherit; text-align: left; cursor: pointer; }
        .db-cands > button:hover { background: #202B36; }
        .db-cands > .best { border-color: #35D399; background: #12332A; }
        .db-cands > button > :first-child { display: flex; width: 100% !important; height: auto !important; aspect-ratio: 16 / 9; object-fit: cover; }
        .db-cands > button > span { padding: 12px 14px; }
        .db-cands span .pf-num { display: flex; justify-content: space-between; gap: 8px; font-size: 26px; }
        .db-cands small { display: block; margin-top: 7px; font-size: 15px; line-height: 1.4; color: #C9D2DB; }
        .db-point { display: flex; align-items: center; gap: 14px; min-height: 60px; }
        .db-point > span { display: flex; flex-shrink: 0; }
        .db-point > span > * { width: 60px !important; height: 38px !important; margin-right: 3px; }
        .db-point p { flex: 1; margin: 0; line-height: 1.4; }
        .db-point > b { font-size: 26px; }
        .db-pick { display: flex; align-items: center; gap: 12px; flex: 1; width: 100%; min-height: 46px; padding: 0; border: 0; background: none; color: #F1F4F7; font: inherit; text-align: left; cursor: pointer; }
        .db-pick > :first-child { width: 68px !important; height: 38px !important; object-fit: cover; }
        @media (max-width: 760px) {
          .db-top { gap: 14px; }
          .db-top > b { font-size: 76px; }
          .db-top { flex-wrap: wrap; }
          .db-top > div { flex: 1 1 100%; }
          .db-top h1 { font-size: 28px; }
          .db-phases { gap: 12px; }
          .db-phases span { display: block; font-size: 13px; }
          .db-phases span b { display: block; }
          .db-lane { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0 10px; background: none; }
          .db-mid { grid-row: 2; grid-column: 1 / -1; flex-direction: row; justify-content: space-between; padding: 6px 0 8px; }
          .db-mid span, .db-mid b { flex: 1; font-size: 14px; } .db-mid b { text-align: right; }
          .db-gauge { width: 76px; height: 12px; flex: none; }
          .db-side > * { height: 92px; }
          .db-note { display: none; }
          .db-hero > i { left: 4px; top: 4px; width: 24px; height: 27px; font-size: 17px; }
          .db-hero > b { padding: 22px 6px 5px; font-size: 13px; }
          .db-x { width: 34px; height: 34px; }
          .db-empty b { font-size: 21px; } .db-empty span { font-size: 13px; }
          .db-cands > button { grid-template-columns: 104px minmax(0, 1fr); min-height: 100px; }
        }

        .md-head { display: grid; grid-template-columns: minmax(200px, 340px) minmax(0, 1fr); background: linear-gradient(240deg, transparent 34px, #171F28 34.5px); }
        .md-head.bare { grid-template-columns: 1fr; }
        .md-art { position: relative; min-height: 230px; overflow: hidden; }
        .md-art > * { position: absolute; inset: 0; width: 100% !important; height: 100% !important; object-fit: cover; }
        .md-text { padding: 26px 32px 28px; }
        .md-title { display: flex; justify-content: space-between; gap: 16px; padding-right: 20px; }
        .md-title h1 { margin: 0 0 10px; font-size: clamp(56px, 7vw, 88px); }
        .md-title p { margin: 0; font-size: 17px; } .md-title .m { color: #9AA6B3; font-size: 15px; }
        .md-score { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 116px; height: 132px; color: #06130E; font-size: 68px; }
        .md-two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 20px; }
        .md-two > div { padding: 14px 16px; background: #202B36; }
        .md-two p { margin: 4px 0 0; font-size: 17px; line-height: 1.4; }
        .md-events { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px 20px; margin-top: 16px; }
        .md-events > div { display: flex; gap: 12px; }
        .md-events i { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 32px; height: 36px; color: #0B0F14; font-style: normal; font-size: 21px; }
        .md-events p { margin: 0; font-size: 15px; line-height: 1.4; color: #9AA6B3; } .md-events p b, .md-miss p b { display: block; font-size: 16px; color: #F1F4F7; }
        .md-miss { display: flex; gap: 16px; padding: 12px 0; border-bottom: 1px solid #2A3744; }
        .md-miss > b { width: 62px; flex-shrink: 0; font-size: 26px; color: #F06B75; } .md-miss p { margin: 0; color: #9AA6B3; line-height: 1.45; }
        .vw > .vw-teams { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; max-width: none; }
        .vw-team { padding: 14px 16px 10px; background: #171F28; }
        .vw-team > b { font-size: 24px; }
        .vw-team > div { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; margin-top: 10px; }
        .vw .vw-team button { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 0; border: 0; opacity: 1; color: inherit; }
        .vw .vw-team button > span { display: block; width: 96px; max-width: 100%; aspect-ratio: 1.6; padding: 2px; background: #3A4857; clip-path: polygon(13% 0, 87% 0, 100% 50%, 87% 100%, 13% 100%, 0 50%); }
        .vw .vw-team button[aria-pressed="true"] > span { background: #F1F4F7; }
        .vw .vw-team button > span > * { display: flex; width: 100% !important; height: 100% !important; object-fit: cover; clip-path: polygon(13% 0, 87% 0, 100% 50%, 87% 100%, 13% 100%, 0 50%); }
        .vw .vw-team button > b { width: auto !important; aspect-ratio: auto; font-size: 27px; }
        @media (max-width: 760px) {
          .md-head { grid-template-columns: 1fr; background: #171F28; }
          .md-art { min-height: 0; height: 150px; }
          .md-art::after { content: ""; position: absolute; inset: 0; background: linear-gradient(transparent 30%, #171F28); }
          .md-text { position: relative; margin-top: -44px; padding: 0 16px 18px; } .bare .md-text { margin-top: 0; padding-top: 18px; }
          .md-title { padding: 0; align-items: flex-end; } .md-title p { font-size: 15px; } .md-title h1 { margin-bottom: 6px; font-size: 54px; }
          .md-score { width: 82px; height: 94px; font-size: 48px; }
          .md-two { grid-template-columns: 1fr; gap: 8px; }
          .vw > .vw-teams { grid-template-columns: 1fr; }
        }

        .hero-band-pic { position: absolute; top: 0; right: 0; bottom: 0; width: 52%; clip-path: polygon(38% 0, 100% 0, 100% 100%, 0 100%); }
        .hero-band-pic > * { display: flex; width: 100% !important; height: 100% !important; object-fit: cover; }
        .hm-title { margin: 0 0 12px; font-size: clamp(56px, 6.6vw, 92px); text-wrap: balance; }
        .hm-fact { display: flex; gap: 10px; margin-bottom: 6px; font-size: 17px; line-height: 1.35; } .hm-fact svg { flex-shrink: 0; margin-top: 2px; }
        .home-inner { display: grid; gap: 22px; } .home-inner > * { min-width: 0; }
        .hm-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding-right: 24px; }
        .hm-prog { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 18px 44px; align-items: center; margin-top: 18px; }
        .hm-nums { display: grid; grid-template-columns: repeat(4, auto); justify-content: space-between; gap: 14px; }
        .hm-nums span { font-size: 15px; color: #9AA6B3; } .hm-nums p { margin: 4px 0 0; font-size: 42px; white-space: nowrap; } .hm-nums small { margin-right: 7px; font-size: 27px; color: #9AA6B3; }
        .hm-strip { display: grid; grid-template-columns: repeat(20, minmax(0, 1fr)); gap: 5px; } .hm-strip button { padding: 0; border: 0; aspect-ratio: 0.87; cursor: pointer; }
        .hm-cols { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 22px; align-items: start; }
        .hm-cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
        .hm-cards > button { display: flex; flex-direction: column; padding: 0; border: 0; background: #171F28; color: inherit; font: inherit; text-align: left; cursor: pointer; clip-path: polygon(0 0, calc(100% - 22px) 0, 100% 38px, 100% 100%, 0 100%); }
        .hm-cards > button:hover { background: #202B36; }
        .hm-cards > button > :first-child { display: flex; width: 100% !important; height: 190px !important; object-fit: cover; }
        .hm-cards > button > span { flex: 1; padding: 14px 16px 16px; } .hm-cards .pf-num { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 27px; }
        .hm-cards small { display: block; margin-top: 7px; font-size: 15px; line-height: 1.4; color: #9AA6B3; }
        @media (max-width: 1240px) { .hm-prog { grid-template-columns: 1fr; } .hm-cols { grid-template-columns: 1fr; } }
        @media (max-width: 700px) {
          .hero-band-pic { position: relative; width: 100%; height: 236px; clip-path: polygon(32% 0, 100% 0, 100% 100%, 5% 100%); }
          .hero-band-pic ~ .hero-band-text { padding-top: 0; margin-top: -24px; }
          .hero-band:has(.hero-band-pic) .hero-band-bg { height: 236px; }
          .hm-title { font-size: 56px; }
          .hero-band-text > div > div:last-child > * { flex: 1 1 140px; padding: 0 12px !important; }
          .hm-nums { grid-template-columns: 1fr 1fr; } .hm-strip { grid-template-columns: repeat(10, minmax(0, 1fr)); }
          .hm-cards { grid-template-columns: 1fr; } .hm-cards > button { flex-direction: row; } .hm-cards > button > :first-child { width: 124px !important; height: auto !important; min-height: 100px; flex-shrink: 0; }
        }

        .ct-head { position: relative; z-index: 5; display: grid; grid-template-columns: 300px minmax(0, 1fr) auto; align-items: center; gap: 28px; padding-right: 48px; background: linear-gradient(240deg, transparent 34px, #171F28 34.5px); }
        .ct-head > :first-child { display: flex; width: 100% !important; height: 168px !important; object-fit: cover; }
        .ct-head h1 { margin: 0 0 8px; font-size: clamp(44px, 5vw, 66px); } .ct-head p { margin: 0; font-size: 17px; line-height: 1.4; color: #C9D2DB; }
        .ct-head > button { margin: 0 !important; }
        .ct-pick { position: absolute; right: 16px; top: calc(100% - 40px); z-index: 45; width: min(340px, calc(100% - 32px)); background: #202B36; box-shadow: 0 16px 40px #000A; } .ct-pick .db-pick { padding: 0 12px; }
        .ct-row { display: grid; grid-template-columns: 34px 124px minmax(110px, 200px) minmax(0, 1fr) 190px; align-items: center; gap: 18px; width: 100%; min-height: 84px; margin-bottom: 6px; padding: 0 22px 0 0; border: 0; background: #171F28; color: inherit; font: inherit; text-align: left; cursor: pointer; }
        .ct-row:hover { background: #202B36; }
        .ct-row > :nth-child(2) { display: flex; width: 124px !important; height: 70px !important; object-fit: cover; }
        .ct-n { font-size: 28px; text-align: right; color: #9AA6B3; }
        .ct-name b { display: block; font-size: 18px; } .ct-row small { display: block; font-size: 15px; line-height: 1.4; color: #C9D2DB; } .ct-name small { color: #9AA6B3; }
        .ct-val b { font-size: 36px; } .ct-val i { display: block; height: 10px; margin-top: 5px; background: #2A3744; } .ct-val u { display: block; height: 100%; }
        @media (max-width: 860px) {
          .ct-head { grid-template-columns: 1fr; gap: 12px; padding: 0 0 16px; background: #171F28; } .ct-head > :first-child { height: 150px !important; }
          .ct-head > div:not(.ct-pick, .ha), .ct-head > button { margin: 0 16px !important; } .ct-pick { top: auto; bottom: auto; margin-top: 260px; }
          .ct-row { grid-template-columns: 86px minmax(0, 1fr) auto; gap: 4px 12px; padding: 0 12px 0 0; } .ct-n { display: none; }
          .ct-row > :nth-child(2) { grid-row: 1 / 3; align-self: start; margin-top: 12px; width: 86px !important; height: 49px !important; }
          .ct-name { grid-area: 1 / 2; align-self: end; padding-top: 10px; } .ct-why { grid-area: 2 / 2 / 3 / 4; align-self: start; padding-bottom: 12px; } .ct-why b { font-size: 15px; } .ct-why small { font-size: 14px; } .ct-name small { font-size: 13px; }
          .ct-val { grid-area: 1 / 3; align-self: end; } .ct-val b { font-size: 30px; } .ct-val i { display: none; }
        }
        .rank-scroll { overflow-x: auto; scrollbar-width: none; }
        .rank-scroll::-webkit-scrollbar { display: none; }
        @media (max-width: 480px) {
          .stats-grid { grid-template-columns: 1fr 1fr !important; }
          .checkpoint-row { grid-template-columns: 1fr !important; }
          .fight-summary { gap: 6px !important; }
        }
        @media (max-width: 860px) {
          .layout-cols { grid-template-columns: 1fr !important; }
          .hero-list { max-height: 210px !important; }
          .two-col { grid-template-columns: 1fr !important; }
          .role-grid { grid-template-columns: 1fr !important; }
          .toolbar { flex-direction: column !important; align-items: stretch !important; }
          .draft-grid { grid-template-columns: 1fr !important; }
          .two-col { grid-template-columns: 1fr !important; }
          .rank-scroll { overflow-x: auto; }
          .home-hero { flex-direction: column !important; gap: 20px !important; }
          .hero-portrait-wrap { margin: 0 !important; }
          .home-text-col { text-align: center !important; }
          .profile-header { flex-direction: column !important; text-align: center; }
          .profile-header > div:last-child { margin-left: 0 !important; }
          .home-text-col p { margin-left: auto !important; margin-right: auto !important; }
          .home-text-col button { margin-left: auto !important; margin-right: auto !important; }
        }
      `}</style>

      <SideNav tab={tab} setTab={setTab} />

      <header className="top-bar">
        <button className="nav-brand" onClick={() => setTab("home")}><BrandMark size={24} /> <span>DraftHex</span></button>
        <button className="top-user" onClick={() => { setMore(false); setTab("profile"); }} aria-label="Мой профиль"><User size={20} /></button>
      </header>

      <main id="main" className={`main${tab === "home" ? " main-bleed" : ""}`}>

      {loading && (
        <div style={styles.centerMsg}>
          <Loader2 className="spin" size={22} color="#35D399" />
          <span style={{ marginLeft: 10 }}>Загружаю данные OpenDota…</span>
        </div>
      )}

      {error && <div style={styles.errorBox}>{error}</div>}

      {!loading && !error && selected && (
        <div key={tab} className="tab-content">
          <SectionTabs tab={tab} setTab={setTab} />
          {tab === "home" && <HomeTab heroes={heroes} setTab={setTab} onOpenHero={(id) => { setSelectedId(id); setTab("card"); }} steamId={steamId} onOpenMatch={(id) => { setTab("matches"); setMatchToOpen(id); }} />}
          {tab === "card" && (
            <HeroCardTab
              heroes={heroes}
              selected={selected}
              selectedId={selectedId}
              setSelectedId={setSelectedId}
            />
          )}
          {tab === "table" && (
            <CounterTableTab
              heroes={heroes}
              selected={selected}
              selectedId={selectedId}
              setSelectedId={setSelectedId}
            />
          )}
          {tab === "roles" && <RolesTab heroes={heroes} onPick={(id) => { setSelectedId(id); setTab("card"); }} />}
          {tab === "draft" && <DraftTab heroes={heroes} onOpenCard={(id) => { setSelectedId(id); setTab("card"); }} />}
          {tab === "live" && <LiveDraftTab heroes={heroes} steamId={steamId} onOpenCard={(id) => { setSelectedId(id); setTab("card"); }} />}
          {tab === "captains" && <CaptainsModeTab heroes={heroes} />}
          {tab === "compare" && <CompareTab heroes={heroes} />}
          {tab === "reference" && <ReferenceTab heroes={heroes} />}
          {tab === "patches" && <PatchesTab />}
          {tab === "habits" && <HabitsTab heroes={heroes} steamId={steamId} onOpenMatch={(id) => { setTab("matches"); setMatchToOpen(id); }} />}
          {tab === "party" && <PartyTab heroes={heroes} steamId={steamId} />}
          {tab === "matches" && <MatchesTab heroes={heroes} steamId={steamId} shared={shared} initialMatch={matchToOpen} onOpenCard={(id) => { setSelectedId(id); setTab("card"); }} />}
          {tab === "profile" && <ProfileTab heroes={heroes} steamIdFromUrl={steamId} onSignOut={signOut} onOpenCard={(id) => { setSelectedId(id); setTab("card"); }} onOpenMyHero={(id) => { setMyHero(id); setTab("myhero"); }} />}
          {tab === "myhero" && <MyHeroTab key={`${steamId}_${myHero || ""}`} heroes={heroes} steamId={steamId} initialHero={myHero} onOpenMatch={(id) => { setTab("matches"); setMatchToOpen(id); }} onOpenCard={(id) => { setSelectedId(id); setTab("card"); }} />}
          {tab === "pricing" && <PricingTab onOpenLegal={setTab} />}
          {tab === "offer" && <LegalPage doc={LEGAL_OFFER} />}
          {tab === "privacy" && <LegalPage doc={LEGAL_PRIVACY} />}
        </div>
      )}

      <footer style={styles.footer}>
        <div style={styles.footerLinks}>
          <button style={styles.footerLink} onClick={() => setTab("offer")}>Оферта</button>
          <span style={styles.footerSep}>·</span>
          <button style={styles.footerLink} onClick={() => setTab("privacy")}>Обработка данных</button>
          <span style={styles.footerSep}>·</span>
          <button style={styles.footerLink} onClick={() => setTab("pricing")}>Тарифы</button>
        </div>
        <nav className="foot-nav" aria-label="Все разделы">
          {SECTIONS.filter((s) => s.name && s.tab !== "pricing").map((s) => <a key={s.path} href={s.path} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); setTab(s.tab); }}>{s.name}</a>)}
        </nav>
        <div style={{ marginTop: 8 }}>
          DraftHex не связан с Valve Corporation. Dota 2 — товарный знак Valve Corporation.
        </div>
      </footer>
      </main>

      {more && <AllSections tab={tab} onPick={(key) => { setMore(false); setTab(key); }} />}
      <BottomNav tab={tab} setTab={setTab} more={more} onMore={setMore} />
      <Toast message={toast} onClose={() => setToast(null)} />
      {showTour && <TourOverlay onClose={closeTour} onGo={(k) => { setTab(k); closeTour(); }} />}

    </div>
  );
}

/* ---------- правовые страницы ---------- */

function LegalPage({ doc }) {
  return (
    <div style={styles.body}>
      <div style={styles.panel}>
        <h2 style={styles.legalTitle}>{doc.title}</h2>
        <div style={styles.legalMeta}>Редакция от {doc.date}</div>

        {doc.draft && (
          <div style={styles.legalDraftNote}>
            Черновик. Перед приёмом платежей подставь свои реквизиты вместо полей в скобках
            и сверь текст с требованиями платёжного сервиса.
          </div>
        )}

        {doc.sections.map((s) => (
          <div key={s.heading} style={styles.legalSection}>
            <div style={styles.legalHeading}>{s.heading}</div>
            {s.items.map((item, i) => (
              <p key={i} style={styles.legalText}>{item}</p>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const LEGAL_OFFER = {
  title: "Публичная оферта",
  date: "[дата]",
  draft: true,
  sections: [
    {
      heading: "1. Общие положения",
      items: [
        "1.1. Настоящий документ является публичной офертой [ИП / самозанятого Фамилия Имя Отчество], ИНН [ИНН] (далее — Исполнитель), и содержит условия предоставления доступа к платным функциям сайта draft-hex-dota.ru (далее — Сервис).",
        "1.2. Оплата подписки означает полное согласие с условиями настоящей оферты.",
      ],
    },
    {
      heading: "2. Предмет",
      items: [
        "2.1. Исполнитель предоставляет доступ к расширенным функциям Сервиса на выбранный срок: углублённая статистика профиля, прогноз по ходу игры, сохранение драфтов и иные функции, отмеченные как Premium.",
        "2.2. Сервис предоставляется «как есть». Статистика носит справочный характер и не гарантирует какого-либо результата в игре.",
      ],
    },
    {
      heading: "3. Стоимость и оплата",
      items: [
        "3.1. Стоимость подписки: [сумма] рублей за [период].",
        "3.2. Оплата производится через платёжный сервис [название]. Исполнитель не хранит данные банковских карт.",
        "3.3. Доступ активируется автоматически после подтверждения оплаты.",
      ],
    },
    {
      heading: "4. Возврат средств",
      items: [
        "4.1. Пользователь вправе отказаться от подписки и запросить возврат в течение [N] дней с момента оплаты, если функции Premium не использовались.",
        "4.2. Запрос направляется на [email]. Срок рассмотрения — до [N] рабочих дней.",
      ],
    },
    {
      heading: "5. Ответственность",
      items: [
        "5.1. Исполнитель не несёт ответственности за перерывы в работе Сервиса, вызванные сбоями сторонних источников данных или хостинга.",
        "5.2. Сервис не связан с Valve Corporation и не является официальным продуктом Dota 2.",
      ],
    },
    {
      heading: "6. Реквизиты",
      items: ["[ИП / самозанятый Фамилия Имя Отчество]", "ИНН: [ИНН]", "Email: [email]"],
    },
  ],
};

const LEGAL_PRIVACY = {
  title: "Обработка персональных данных",
  date: "[дата]",
  draft: true,
  sections: [
    {
      heading: "1. Какие данные собираются",
      items: [
        "1.1. При входе через Steam: идентификатор Steam и открытые данные профиля — никнейм и аватар.",
        "1.2. Публичная игровая статистика, связанная с этим идентификатором. Она получается из открытых источников и изначально является общедоступной.",
        "1.3. При оплате подписки: факт и дата оплаты, срок действия. Данные банковских карт Сервисом не собираются.",
        "1.4. Настройки интерфейса, пул героев и сохранённые драфты хранятся в браузере и на сервер не передаются.",
        "1.5. Обезличенная статистика посещений собирается сервисом Яндекс.Метрика: страницы, которые открывались, источник перехода, тип устройства и браузера, приблизительный регион. Эти данные не позволяют определить личность и используются только для оценки посещаемости.",
      ],
    },
    {
      heading: "2. Зачем они нужны",
      items: [
        "2.1. Для отображения персональной статистики и работы функций Сервиса.",
        "2.2. Для определения наличия активной подписки.",
      ],
    },
    {
      heading: "3. Где хранятся",
      items: [
        "3.1. Данные о подписках хранятся у поставщика инфраструктуры.",
        "3.2. Игровая статистика Исполнителем не сохраняется — она запрашивается у источников по мере необходимости.",
      ],
    },
    {
      heading: "4. Передача третьим лицам",
      items: [
        "4.1. Персональные данные не передаются третьим лицам, за исключением платёжного сервиса в объёме, необходимом для проведения платежа.",
        "4.2. Чтобы подготовить разбор, Сервис автоматически передаёт OpenDota номера недавних матчей вошедшего пользователя. Номера матчей общедоступны.",
        "4.3. Обезличенные данные о посещениях обрабатываются сервисом Яндекс.Метрика в соответствии с его собственной политикой. Отказаться от сбора можно, отключив сбор данных в настройках браузера или установив блокировщик.",
      ],
    },
    {
      heading: "5. Права пользователя",
      items: [
        "5.1. Пользователь вправе запросить сведения об обрабатываемых данных, их исправление или удаление, направив запрос на [email].",
        "5.2. Запрос рассматривается в срок до [N] рабочих дней.",
      ],
    },
  ],
};

/* ---------- first-visit tour ---------- */

const TOUR_STEPS = [
  { icon: Users, title: "Драфт 5×5", text: "Собери обе команды: увидишь шанс победы, линии, слабые места и кого лучше взять.", go: "draft" },
  { icon: Lightbulb, title: "Драфт онлайн", text: "Во время пиков отмечай героев касанием, голосом или с экрана. Сайт сразу подскажет ответ на твою позицию.", go: "live" },
  { icon: Table2, title: "Контрпики", text: "Кто контрит героя, кого контрит он и с кем он хорош. Сила показана цветом, причина словами.", go: "table" },
  { icon: History, title: "Разбор матча", text: "Оценка, главная ошибка и ход игры сразу, подробности по вкладкам.", go: "matches" },
  { icon: Star, title: "Мои ошибки и пати", text: "Войди через Steam: сайт найдёт ошибки, которые повторяются, даст уроки и покажет, с кем из друзей ты побеждаешь чаще.", go: "habits" },
];

function TourOverlay({ onClose, onGo }) {
  const [step, setStep] = useState(0);
  const s = TOUR_STEPS[step];
  const Icon = s.icon;
  const isLast = step === TOUR_STEPS.length - 1;

  return (
    <div style={styles.tourBackdrop} onClick={onClose}>
      <div style={styles.tourCard} onClick={(e) => e.stopPropagation()}>
        <button style={styles.tourClose} onClick={onClose} aria-label="Закрыть"><X size={16} /></button>

        <div style={styles.tourIconBadge}><Icon size={22} color="#35D399" /></div>
        <div style={styles.tourTitle}>{s.title}</div>
        <div style={styles.tourText}>{s.text}</div>

        <div style={styles.tourDots}>
          {TOUR_STEPS.map((_, i) => (
            <span key={i} style={{ ...styles.tourDot, background: i === step ? "#35D399" : "#3A4857" }} />
          ))}
        </div>

        <div style={styles.tourBtnRow}>
          <button style={styles.tourSkip} onClick={onClose}>Пропустить</button>
          <button style={styles.tourGo} onClick={() => onGo(s.go)}>Открыть</button>
          {!isLast && (
            <button className="btn-lift" style={styles.homeCta} onClick={() => setStep((v) => v + 1)}>
              Далее <ArrowRight size={15} />
            </button>
          )}
          {isLast && (
            <button className="btn-lift" style={styles.homeCta} onClick={onClose}>
              Понятно <Check size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- tab 1: hero card ---------- */

/* ---------- page navigation dropdown ---------- */

/* Тринадцать пунктов подряд читать тяжело — раскладываем по смыслу. */
const MENU_GROUPS = [
  { title: "Главная", icon: Home, keys: ["home"] },
  { title: "Игра", icon: Swords, keys: ["live", "draft", "captains"] },
  { title: "Герои", icon: Users, keys: ["card", "table", "compare", "roles"] },
  { title: "Мои игры", icon: History, keys: ["matches", "habits", "myhero", "party", "profile"] },
  { title: "Справочник", icon: BookOpen, keys: ["reference", "patches", "pricing"] },
];
const tabLabel = (key) => TABS.find((t) => t.key === key)?.label;
const groupOf = (tab) => MENU_GROUPS.find((g) => g.keys.includes(tab));

/* На телефоне разделы одной группы переключаются вверху страницы, на компьютере они в меню слева. */
function SectionTabs({ tab, setTab }) {
  const group = groupOf(tab);
  const row = useRef(null);
  useEffect(() => {
    const on = row.current?.querySelector("[aria-current]");
    if (on) row.current.scrollLeft = on.offsetLeft - 40;
  }, [tab]);
  if (!group || group.keys.length < 2) return null;
  return (
    <div className="sec-tabs rank-scroll" ref={row}>
      {group.keys.map((key) => (
        <button key={key} aria-current={key === tab ? "page" : undefined} onClick={() => setTab(key)}>{tabLabel(key)}</button>
      ))}
    </div>
  );
}

/* Все разделы одним списком: открывается кнопкой «Ещё» на телефоне. */
function AllSections({ tab, onPick }) {
  return (
    <div className="all-sec" role="dialog" aria-label="Все разделы">
      <h2 className="pf-num">Все разделы</h2>
      {MENU_GROUPS.filter((g) => g.keys.length > 1).map((g) => (
        <section key={g.title}>
          <h3 className="pf-num">{g.title}</h3>
          <div>{g.keys.map((key) => <button key={key} className={key === tab ? "on" : ""} onClick={() => onPick(key)}>{tabLabel(key)}</button>)}</div>
        </section>
      ))}
    </div>
  );
}

/* ---------- home / landing tab ---------- */


/* ---------- навигация ---------- */

function BrandMark({ size = 28 }) {
  return (
    <svg width={size} height={size * 1.15} viewBox="4 1 40 46" aria-hidden="true">
      <path d="M24 1 44 12.5v23L24 47 4 35.5v-23Z" fill="#35D399" />
      <path fill="#0B0F14" fillRule="evenodd" d="M14 12h12l9 7.5v9L26 36H14Zm7 6.5v11h2.8l4.2-3.500v-4l-4.2-3.500Z" />
    </svg>
  );
}

function SideNav({ tab, setTab }) {
  const [patch, setPatch] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getPatchList().then((list) => list[0])
      .then((p) => { if (!cancelled) setPatch(p); })
      .catch(() => { /* без номера патча меню работает как обычно */ });
    return () => { cancelled = true; };
  }, []);

  return (
    <nav className="side-nav" aria-label="Разделы">
      <button className="nav-brand" onClick={() => setTab("home")}>
        <BrandMark /> <span>DraftHex</span>
      </button>
      {MENU_GROUPS.map((group) => {
        const Icon = group.icon, open = group.keys.includes(tab);
        return (
          <div key={group.title}>
            <button className={`nav-item${open ? " active" : ""}`} aria-current={open && group.keys.length === 1 ? "page" : undefined}
              aria-expanded={group.keys.length > 1 ? open : undefined} onClick={() => { if (!open) setTab(group.keys[0]); }}>
              <Icon size={20} /> {group.title}
            </button>
            {open && group.keys.length > 1 && (
              <div className="nav-sub">
                {group.keys.map((key) => (
                  <button key={key} className={key === tab ? "on" : ""} aria-current={key === tab ? "page" : undefined} onClick={() => setTab(key)}>{tabLabel(key)}</button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {patch && (
        <div className="nav-patch">
          Патч {patch.name}
          <button onClick={() => setTab("patches")}>Что изменилось</button>
        </div>
      )}
    </nav>
  );
}

function BottomNav({ tab, setTab, more, onMore }) {
  const groups = MENU_GROUPS.slice(0, 4);
  return (
    <nav className="bottom-nav" aria-label="Быстрые разделы">
      {groups.map(({ title, icon: Icon, keys }) => {
        const on = !more && keys.includes(tab);
        return (
          <button key={title} className={on ? "active" : ""} aria-current={on ? "page" : undefined}
            onClick={() => { onMore(false); if (!keys.includes(tab)) setTab(keys[0]); }}>
            <Icon size={21} />
            {title}
          </button>
        );
      })}
      <button className={more || groupOf(tab) === MENU_GROUPS[4] ? "active" : ""} aria-expanded={more} onClick={() => onMore(!more)}>
        <Menu size={21} />
        Ещё
      </button>
    </nav>
  );
}

/* ---------- главная ---------- */


function fightGoldSwing(tf) {
  return (tf.players || []).reduce((s, p, i) => s + (i < 5 ? 1 : -1) * ((p && p.gold_delta) || 0), 0);
}

/* Минута, после которой перевес по золоту сменил сторону и больше не возвращался.
   Мелкие колебания около нуля переломом не считаем. */
function findTurningMinute(goldAdv) {
  if (!Array.isArray(goldAdv) || goldAdv.length < 6) return null;
  const finalSign = Math.sign(goldAdv[goldAdv.length - 1]);
  if (!finalSign) return null;
  let last = -1;
  goldAdv.forEach((v, i) => { if (v * finalSign < 0) last = i; });
  if (last < 1) return null;
  const before = Math.max(...goldAdv.slice(0, last + 1).map((v) => -v * finalSign));
  return before >= 1500 ? last + 1 : null;
}

const PROGRESS_GAMES = 20;

/* Последние игры и детали самой свежей. */
/* Главная помнит прошлую игру: пока грузится свежая, показываем её, а не чужой экран. */
let homeMemory = null;
const readHome = (accountId) => {
  if (homeMemory?.accountId === accountId) return homeMemory.state;
  const saved = readStore("dw_home");
  return { loading: Boolean(accountId), list: null, detail: null, failed: false, saved: accountId && saved.accountId === accountId ? saved : null };
};

function useRecentGames(accountId) {
  const [state, setState] = useState(() => readHome(accountId));
  useEffect(() => { if (accountId && state.list) homeMemory = { accountId, state }; }, [accountId, state]);
  useEffect(() => {
    if (!accountId) { setState({ loading: false, list: null, detail: null, failed: false }); return undefined; }
    let cancelled = false;
    setState(readHome(accountId));
    (async () => {
      try {
        const list = await fetchMatchList(accountId, PROGRESS_GAMES * 2);
        if (cancelled) return;
        setState((s) => (s.list?.[0]?.match_id === list[0]?.match_id ? { ...s, list, loading: false } : { loading: false, list, detail: null, failed: false, saved: s.saved }));
        if (!list.length) return;
        const detail = await fetchMatchDetail(String(list[0].match_id)).catch(() => null);
        if (!cancelled) setState((s) => ({ loading: false, list, detail, failed: false, saved: s.saved }));
      } catch {
        if (!cancelled) setState((s) => ({ ...s, loading: false, failed: true }));
      }
    })();
    return () => { cancelled = true; };
  }, [accountId]);
  return state;
}

function ProgressBlock({ list, heroById, onOpenMatch, onHabits }) {
  const rows = (list || []).filter((m) => m.duration > 600 && m.radiant_win != null).map((m) => ({ ...m, won: (m.player_slot < 128) === m.radiant_win }));
  const now = rows.slice(0, PROGRESS_GAMES), before = rows.slice(PROGRESS_GAMES, PROGRESS_GAMES * 2);
  if (now.length < 5) return null;
  const sum = (l, k) => l.reduce((t, m) => t + (m[k] || 0), 0);
  const value = {
    win: (l) => (l.filter((m) => m.won).length / l.length) * 100, kda: (l) => (sum(l, "kills") + sum(l, "assists")) / Math.max(1, sum(l, "deaths")),
    deaths: (l) => sum(l, "deaths") / l.length, gpm: (l) => sum(l, "gold_per_min") / l.length,
  };
  const cell = (key, label, show, lower) => {
    const a = before.length >= 10 ? value[key](before) : null, b = value[key](now);
    const same = a == null || show(a) === show(b), good = lower ? b < a : b > a;
    return <div key={key}><span>{label}</span><p className="pf-num">{a != null && <small>{show(a)}</small>}<b style={{ color: same ? "#F1F4F7" : good ? "#35D399" : "#F06B75" }}>{show(b)}</b></p></div>;
  };
  const dec = (v) => v.toFixed(1).replace(".", ",");
  return (
    <section style={styles.panel}>
      <div className="hm-row"><h2 className="pf-h" style={{ margin: 0 }}>Прогресс за {gamesWord(now.length)}</h2><button style={styles.linkBtn} onClick={onHabits}>Мои ошибки</button></div>
      <div className="hm-prog">
        <div className="hm-nums">
          {cell("win", "Победы", (v) => `${Math.round(v)}%`)}{cell("kda", "KDA", dec)}{cell("deaths", "Смерти за игру", dec, true)}{cell("gpm", "Золото в минуту", (v) => String(Math.round(v)))}
        </div>
        <div className="hm-strip">
          {[...now].reverse().map((m, i) => <button key={m.match_id} className="hx" style={{ background: m.won ? "#35D399" : "#F06B75", opacity: 0.5 + (0.5 * i) / now.length }} onClick={() => onOpenMatch(String(m.match_id))}
            title={`${heroById(m.hero_id)?.localized_name || "Матч"}: ${m.won ? "победа" : "поражение"}`} aria-label={`${heroById(m.hero_id)?.localized_name || "Матч"}, ${m.won ? "победа" : "поражение"}`} />)}
        </div>
      </div>
      <p className="pf-note" style={{ margin: "12px 0 0" }}>{before.length >= 10 ? `Серым показано, как было в прошлых ${before.length} играх.` : "Когда игр станет больше, рядом появятся прошлые результаты."} Справа самая свежая игра.</p>
    </section>
  );
}

/* Кого взять дальше: свой винрейт на герое, подтянутый к общему, пока игр мало. */
function useMyPicks(accountId, heroes) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    if (!accountId) { setRows(null); return undefined; }
    let cancelled = false;
    cachedJson(`dw_ph_${accountId}`, `https://api.opendota.com/api/players/${accountId}/heroes?significant=0`).then((d) => { if (!cancelled) setRows(d); }).catch(() => {});
    return () => { cancelled = true; };
  }, [accountId]);
  return useMemo(() => {
    if (!Array.isArray(rows)) return [];
    const fresh = Date.now() / 1000 - 180 * 86400;
    return rows.map((r) => {
      const hero = heroes.find((h) => h.id === Number(r.hero_id));
      if (!hero || r.games < 5 || (r.last_played && r.last_played < fresh)) return null;
      const s = bracketStats(hero, BRACKETS[0]), meta = s.picks ? s.wins / s.picks : 0.5;
      return { hero, games: r.games, own: r.win / r.games, meta, score: (r.win + meta * 20) / (r.games + 20) };
    }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 3);
  }, [rows, heroes]);
}

function HomeTab({ heroes, setTab, onOpenHero, steamId, onOpenMatch }) {
  const [query, setQuery] = useState("");
  const [artFailed, setArtFailed] = useState(false);
  const accountId = useMemo(() => parseSteamAccountId(steamId || ""), [steamId]);
  const recent = useRecentGames(accountId);
  const mine = useMyPicks(accountId, heroes);
  const heroById = (id) => heroes.find((h) => h.id === id);
  const pct = (v) => `${(v * 100).toFixed(1).replace(".", ",")}%`;

  const q = query.trim().toLowerCase();
  const isMatchId = /^\d{8,}$/.test(q);
  const found = useMemo(() => {
    const w = normWord(q);
    return w && !isMatchId ? heroes.map((h) => ({ h, rank: matchHero(heroWords(h), w) })).filter((x) => x.rank != null).sort((a, b) => a.rank - b.rank).slice(0, 6).map((x) => x.h) : [];
  }, [heroes, q, isMatchId]);

  const ranked = useMemo(() => heroes.map((h) => { const s = bracketStats(h, BRACKETS[0]); return { hero: h, picks: s.picks, winRate: s.picks ? s.wins / s.picks : 0 }; }), [heroes]);
  const topMeta = useMemo(() => ranked.filter((x) => x.picks >= 5000).sort((a, b) => b.winRate - a.winRate).slice(0, 8), [ranked]);
  const topPicked = useMemo(() => [...ranked].sort((a, b) => b.picks - a.picks).slice(0, 5), [ranked]);
  const topBanned = useMemo(() => heroes.filter((h) => h.pro_ban).sort((a, b) => b.pro_ban - a.pro_ban).slice(0, 5), [heroes]);

  const row = recent.list ? recent.list[0] : recent.saved?.row, detail = recent.detail;
  const hero = row && heroById(row.hero_id), won = row && (row.player_slot < 128) === row.radiant_win;
  const me = detail ? (detail.players || []).findIndex((p) => p.player_slot === row?.player_slot) : -1;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fresh = useMemo(() => (me >= 0 && detail.teamfights?.length ? matchHighlights(detail, me, heroById) : null), [detail, me, heroes]);
  const best = fresh || (row && recent.saved?.row?.match_id === row.match_id ? recent.saved.best : null);
  useEffect(() => {
    if (!accountId || !recent.list?.[0]) return;
    const { match_id, hero_id, player_slot, radiant_win, kills, deaths, assists, duration, start_time } = recent.list[0];
    const facts = fresh && { good: fresh.good && { title: fresh.good.title, time: fresh.good.time }, bad: fresh.bad && { title: fresh.bad.title, times: fresh.bad.times } };
    if (!facts && recent.saved?.row?.match_id === match_id) return;
    try { localStorage.setItem("dw_home", JSON.stringify({ accountId, row: { match_id, hero_id, player_slot, radiant_win, kills, deaths, assists, duration, start_time }, best: facts })); } catch { /* не критично */ }
  }, [accountId, recent, fresh]);
  const cards = mine.length ? mine : topMeta.slice(0, 3);
  const waiting = Boolean(accountId) && !row && recent.loading;
  const axe = !waiting && !row;

  return (
    <div>
      <section className="hero-band">
        <svg className="hero-band-bg" aria-hidden="true" viewBox="0 0 1140 440" preserveAspectRatio="xMaxYMid slice">
          <path d="M620 0h520v440H366z" fill={hero ? { str: "#B8434D", int: "#2F6FB8", agi: "#20A978" }[hero.primary_attr] || "#B0852F" : "#20A978"} />
          <path d="M960 0h180v440H706z" fill="#17795A" />
        </svg>
        {axe ? !artFailed && <img className="hero-band-art" src="/axe.svg" alt="" onError={() => setArtFailed(true)} /> : hero && <div className="hero-band-pic"><HeroArt key={hero.id} hero={hero} /></div>}

        <div className="hero-band-text">
          <div style={{ position: "relative", maxWidth: 400 }}>
            <label style={styles.homeSearchWrap}>
              <Search size={18} color="#9AA6B3" />
              <input style={styles.homeSearchInput} aria-label="Поиск героя или матча" placeholder="Герой или номер матча" value={query} onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setQuery("");
                  if (e.key !== "Enter") return;
                  if (isMatchId) onOpenMatch(q);
                  else if (found.length) onOpenHero(found[0].id);
                }} />
            </label>
            {(found.length > 0 || isMatchId) && (
              <div style={styles.homeSearchResults}>
                {isMatchId && <button style={styles.searchHit} onClick={() => onOpenMatch(q)}>Открыть матч {q}</button>}
                {found.map((h) => <button key={h.id} style={styles.searchHit} onClick={() => onOpenHero(h.id)}><HeroIcon hero={h} style={styles.dropdownIcon} /> {h.localized_name}</button>)}
              </div>
            )}
          </div>

          {row ? (
            <div>
              <h1 className="pf-num hm-title">{won ? "Победа" : "Поражение"}<br />на {hero?.localized_name || "герое"}</h1>
              <p style={{ margin: "0 0 12px", color: "#C9D2DB" }}>{row.kills}/{row.deaths}/{row.assists}, {Math.round((row.duration || 0) / 60)} мин, {new Date(row.start_time * 1000).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}</p>
              {best?.good && <div className="hm-fact"><Check size={20} color="#35D399" />{best.good.title}, {fmtClock(best.good.time)}</div>}
              {best?.bad && <div className="hm-fact"><X size={20} color="#F06B75" />{best.bad.title}: {best.bad.times.slice(0, 3).map(fmtClock).join(", ")}</div>}
              <div style={styles.homeActions}>
                <button style={{ ...styles.homeCta, marginTop: 0 }} onClick={() => onOpenMatch(String(row.match_id))}>Разобрать игру</button>
                <button style={styles.homeSecondary} onClick={() => setTab("draft")}>Собрать драфт</button>
              </div>
            </div>
          ) : (
            <div>
              <h1 className="pf-num hm-title">{waiting ? "Твоя последняя игра" : "Узнай, где была проиграна игра"}</h1>
              <p style={styles.homeTagline}>{!accountId ? "Каждая драка, каждая смерть и каждый ненажатый скил из твоего матча." : recent.loading ? "Загружаю твою последнюю игру…" : recent.failed ? "История матчей не загрузилась. Обнови страницу чуть позже." : "Матчей не видно. Проверь, что в настройках Dota 2 включена открытая история матчей."}</p>
              <div style={styles.homeActions}>
                {accountId ? <button style={{ ...styles.homeCta, marginTop: 0 }} onClick={() => setTab("matches")}>Разобрать матч</button>
                  : <a href="/api/steam-login" style={{ ...styles.homeCta, marginTop: 0, textDecoration: "none" }}>Войти через Steam</a>}
                <button style={styles.homeSecondary} onClick={() => setTab("draft")}>Собрать драфт</button>
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="home-inner">
        <ProgressBlock list={recent.list} heroById={heroById} onOpenMatch={onOpenMatch} onHabits={() => setTab("habits")} />

        <div className="hm-cols">
          <section>
            <h2 className="pf-h" style={{ marginBottom: 14 }}>{mine.length ? "Кого взять в следующую игру" : "Лучшие герои сейчас"}</h2>
            <div className="hm-cards">
              {cards.map((x) => (
                <button key={x.hero.id} onClick={() => onOpenHero(x.hero.id)}>
                  <HeroArt key={x.hero.id} hero={x.hero} />
                  <span><span className="pf-num"><b>{x.hero.localized_name}</b><b style={{ color: "#35D399" }}>{x.own != null ? `${Math.round(x.own * 100)}%` : pct(x.winRate)}</b></span>
                    <small>{x.own != null ? `Твои ${gamesWord(x.games)}. ${x.meta >= 0.515 ? "И в патче он силён" : x.meta <= 0.485 ? "Но в патче он слаб" : "В патче он средний"}: ${pct(x.meta)}.` : `${Math.round(x.picks / 1000)} тыс. игр у всех рангов.`}</small></span>
                </button>
              ))}
            </div>
          </section>
          <section style={styles.panel}>
            <div style={styles.homeCardHead}><h2 className="pf-h" style={{ margin: 0 }}>{mine.length ? "Сильны сейчас" : "Тоже сильны"}</h2><button style={styles.linkBtn} onClick={() => setTab("roles")}>Все</button></div>
            {topMeta.slice(mine.length ? 0 : 3, mine.length ? 5 : 8).map(({ hero: h, winRate }) => (
              <button key={h.id} style={styles.metaRow} onClick={() => onOpenHero(h.id)}>
                <HeroIcon hero={h} style={styles.metaImg} /><span style={{ flex: 1, minWidth: 0 }}>{h.localized_name}</span><b className="pf-num" style={{ fontSize: 26, color: "#35D399" }}>{pct(winRate)}</b>
              </button>
            ))}
            <button style={{ ...styles.linkBtn, marginTop: 10 }} onClick={() => setTab("patches")}>Что изменилось в патче</button>
          </section>
        </div>

        <div style={{ ...styles.homeGrid, marginTop: 0 }}>
          <DashCard title="Чаще всего берут" rows={topPicked.map((x) => ({ hero: x.hero, value: x.picks > 1000 ? `${Math.round(x.picks / 1000)}к игр` : `${x.picks} игр` }))} onOpenHero={onOpenHero} />
          <DashCard title="Банят на про-сцене" rows={topBanned.map((h) => ({ hero: h, value: String(h.pro_ban) }))} onOpenHero={onOpenHero} />
        </div>
      </div>
    </div>
  );
}

function DashCard({ title, rows, onOpenHero }) {
  return (
    <section style={styles.panel}>
      <h2 className="pf-h">{title}</h2>
      {rows.length === 0 && <SkeletonRows count={4} />}
      {rows.map(({ hero, value }) => (
        <button key={hero.id} style={styles.metaRow} onClick={() => onOpenHero(hero.id)}>
          <HeroIcon hero={hero} style={styles.metaImg} />
          <span style={{ flex: 1, minWidth: 0 }}>{hero.localized_name}</span>
          <b style={{ color: "#9AA6B3" }}>{value}</b>
        </button>
      ))}
    </section>
  );
}

const MONTH_RU = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

/* Ранг приходит от OpenDota полем rank_tier: десятки — медаль, единицы — звёзды.
   Цвета подобраны близко к тому, как медали выглядят в игре. */
const RANK_TIERS = [
  { medal: 1, name: "Рекрут", color: "#C08552", glow: "rgba(192,133,82,0.40)" },
  { medal: 2, name: "Страж", color: "#5FCB8E", glow: "rgba(95,203,142,0.40)" },
  { medal: 3, name: "Рыцарь", color: "#8FB8E8", glow: "rgba(143,184,232,0.40)" },
  // индиго, а не сиреневый: иначе сливается с основным акцентом сайта
  { medal: 4, name: "Герой", color: "#6C5CE7", glow: "rgba(108,92,231,0.45)" },
  { medal: 5, name: "Легенда", color: "#E86BB0", glow: "rgba(232,107,176,0.40)" },
  { medal: 6, name: "Властелин", color: "#2FD4CB", glow: "rgba(47,212,203,0.40)" },
  { medal: 7, name: "Божество", color: "#4E9BFF", glow: "rgba(78,155,255,0.45)" },
  { medal: 8, name: "Титан", color: "#F0C044", glow: "rgba(240,192,68,0.50)" },
];

const DEFAULT_RANK_THEME = {
  name: null,
  color: "#35D399",
  glow: "rgba(53,214,138,0.35)",
  stars: 0,
  tint: "rgba(53,214,138,0.06)",
  tintStrong: "rgba(53,214,138,0.13)",
  border: "rgba(53,214,138,0.40)",
  glowSoft: "rgba(53,214,138,0.14)",
};

function hexToRgba(hex, alpha) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function withShades(base) {
  return {
    ...base,
    tint: hexToRgba(base.color, 0.06),
    tintStrong: hexToRgba(base.color, 0.13),
    border: hexToRgba(base.color, 0.4),
    glowSoft: hexToRgba(base.color, 0.14),
  };
}

function rankTheme(profile) {
  const tier = profile && profile.rank_tier;
  if (!tier) return withShades({ ...DEFAULT_RANK_THEME, stars: 0 });
  const medal = Math.floor(tier / 10);
  const stars = tier % 10;
  const found = RANK_TIERS.find((r) => r.medal === medal);
  if (!found) return withShades({ ...DEFAULT_RANK_THEME, stars: 0 });
  return withShades({ ...found, stars });
}

/* Картинка медали. Точный адрес официальных иконок подтвердить не удалось, поэтому
   пробуем несколько источников и при неудаче рисуем свою медаль — она не зависит
   ни от какого внешнего сервиса. */
const RANK_ICON_SOURCES = [
  (m) => `https://www.opendota.com/assets/images/dota2/rank_icons/rank_icon_${m}.png`,
  (m) => `https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/icons/ranks/rank_icon_${m}.png`,
];

function RankMedal({ theme, size = 72 }) {
  const [srcIndex, setSrcIndex] = useState(0);
  const medal = theme.medal;

  const drawn = (
    <svg width={size} height={size} viewBox="0 0 72 72" style={{ display: "block" }}>
      <defs>
        <radialGradient id={`medal-g-${medal || 0}`} cx="50%" cy="38%" r="65%">
          <stop offset="0%" stopColor={theme.color} stopOpacity="0.95" />
          <stop offset="100%" stopColor={theme.color} stopOpacity="0.25" />
        </radialGradient>
      </defs>
      <polygon
        points="36,4 62,18 62,48 36,66 10,48 10,18"
        fill={`url(#medal-g-${medal || 0})`}
        stroke={theme.color}
        strokeWidth="2.5"
      />
      <polygon
        points="36,14 53,24 53,44 36,55 19,44 19,24"
        fill="none"
        stroke={theme.color}
        strokeWidth="1"
        opacity="0.5"
      />
      <text
        x="36"
        y="42"
        textAnchor="middle"
        fill="#0B0F14"
        fontFamily="'Onest', sans-serif"
        fontWeight="700"
        fontSize="24"
      >
        {medal || "?"}
      </text>
    </svg>
  );

  if (!medal || srcIndex >= RANK_ICON_SOURCES.length) return drawn;

  return (
    <img
      src={RANK_ICON_SOURCES[srcIndex](medal)}
      alt={theme.name || "Ранг"}
      width={size}
      height={size}
      style={{ display: "block" }}
      onError={() => setSrcIndex((i) => i + 1)}
    />
  );
}




function ProfileTab({ heroes, steamIdFromUrl, onOpenCard, onSignOut, onOpenMyHero }) {
  const [premium] = usePremium();
  const [input, setInput] = useState("");
  const [accountId, setAccountId] = useState(null);
  const [parseError, setParseError] = useState(null);
  const [rankedOnly, setRankedOnly] = useState(true);
  const { loading, data, error } = usePlayerBundle(accountId, rankedOnly);
  const theme = useMemo(() => rankTheme(data && data.profile), [data]);

  useEffect(() => {
    if (!steamIdFromUrl) return;
    const id = parseSteamAccountId(steamIdFromUrl);
    if (id) {
      setAccountId(id);
      setInput(steamIdFromUrl);
    }
    checkServerPremium(steamIdFromUrl).then((res) => {
      if (!res) return;
      try {
        if (res.premium) localStorage.setItem("dw_premium_paid", "1");
        else localStorage.removeItem("dw_premium_paid");
      } catch {
        // storage unavailable — premium just won't persist between visits
      }
    });
  }, [steamIdFromUrl]);

  const heroById = (id) => heroes.find((h) => h.id === id);
  const stats = useMemo(() => profileStats(data?.matches), [data]);
  const total = data ? data.wl.win + data.wl.lose : 0;

  function handleSubmit(e) {
    e.preventDefault();
    const id = parseSteamAccountId(input);
    if (!id) {
      setParseError("Не удалось распознать ID. Вставь числовой Steam32 ID или ссылку вида steamcommunity.com/profiles/7656119...");
      setAccountId(null);
      return;
    }
    setParseError(null);
    setAccountId(id);
  }

  const topHeroes = useMemo(() => {
    if (!data?.heroesPlayed) return [];
    return [...data.heroesPlayed]
      .filter((h) => h.games >= 3)
      .sort((a, b) => b.games - a.games)
      .slice(0, 10)
      .map((h) => ({ ...h, hero: heroById(h.hero_id), winRate: h.games > 0 ? h.win / h.games : 0 }))
      .filter((h) => h.hero);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, heroes]);

  const monthlyTrend = useMemo(() => {
    if (!data?.matches) return [];
    const byMonth = {};
    data.matches.forEach((m) => {
      if (m.start_time == null || m.player_slot == null || m.radiant_win == null) return;
      const won = m.player_slot < 128 === m.radiant_win;
      const d = new Date(m.start_time * 1000);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      if (!byMonth[key]) byMonth[key] = { games: 0, wins: 0, year: d.getFullYear(), month: d.getMonth() };
      byMonth[key].games += 1;
      if (won) byMonth[key].wins += 1;
    });
    return Object.values(byMonth)
      .sort((a, b) => a.year - b.year || a.month - b.month)
      .map((v) => ({
        label: `${MONTH_RU[v.month]} ${String(v.year).slice(2)}`,
        winRate: Math.round((v.wins / v.games) * 1000) / 10,
        games: v.games,
      }));
  }, [data]);

  return (
    <div style={styles.body}>

      <form onSubmit={handleSubmit} style={styles.profileForm}>
        <input
          style={styles.profileInput}
          placeholder="Steam ID или ссылка на профиль"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" className="btn-lift" style={styles.homeCta}>
          Показать <ArrowRight size={16} />
        </button>
        {!steamIdFromUrl && <a href="/api/steam-login" className="btn-lift" style={styles.steamLoginBtn}>
          Войти через Steam
        </a>}
      </form>
      {parseError && <div style={styles.errorBox}>{parseError}</div>}

      {accountId && (
        <div style={styles.segment}>
          <button
            style={{ ...styles.segmentBtn, ...(rankedOnly ? styles.segmentBtnActive : {}) }}
            onClick={() => setRankedOnly(true)}
          >
            Только рейтинг
          </button>
          <button
            style={{ ...styles.segmentBtn, ...(!rankedOnly ? styles.segmentBtnActive : {}) }}
            onClick={() => setRankedOnly(false)}
          >
            Все матчи
          </button>
        </div>
      )}

      {loading && (
        <div style={styles.panel}>
          <SkeletonRows count={5} />
        </div>
      )}
      {error && <div style={styles.errorBox}>{error}</div>}

      {!loading && !error && data && (
        <>
          <div className="pf-head">
            {data.profile?.profile?.avatarfull && (
              <img src={data.profile.profile.avatarfull} alt="" style={{ width: 72, height: 72, border: `2px solid ${theme.color}` }} />
            )}
            {theme.name && <RankMedal theme={theme} size={72} />}
            <div style={{ flex: "1 1 160px", minWidth: 0 }}>
              <div className="pf-num" style={{ fontSize: 38 }}>{data.profile?.profile?.personaname || "Игрок"}</div>
              <div style={{ color: theme.color, fontWeight: 600 }}>
                {theme.name ? `${theme.name}${theme.stars > 0 ? `, ${theme.stars} ${plural(theme.stars, "звезда", "звезды", "звёзд")}` : ""}` : "Ранг скрыт"}
                {premium && <span style={{ color: "#D9AE55" }}> · Premium</span>}
              </div>
            </div>
            {onSignOut && steamIdFromUrl && (
              <button style={{ ...styles.signOutBtn, position: "static" }} onClick={onSignOut} title="Выйти">Выйти</button>
            )}
          </div>

          <div className="pf-hero">
            <div>
              <div className="pf-num pf-big">{total > 0 ? `${((data.wl.win / total) * 100).toFixed(1).replace(".", ",")}%` : "—"}</div>
              <div>побед за {gamesWord(total)}{rankedOnly ? " в рейтинге" : ""}</div>
              <div className="pf-note">{data.wl.win} побед, {data.wl.lose} поражений по данным OpenDota</div>
            </div>
            {stats && (
              <div className="pf-totals">
                <div><div className="pf-num">{stats.kda}</div><span>KDA</span></div>
                <div><div className="pf-num">{stats.gpm}</div><span>золота в минуту</span></div>
                <div><div className="pf-num">{stats.deaths}</div><span>смертей за игру</span></div>
              </div>
            )}
          </div>

          {stats && (
            <>
              <div>
                <div className="pf-form" role="img" aria-label="Последние матчи: вверх победы, вниз поражения">
                  {stats.recent.map((m) => {
                    const kda = ((m.kills || 0) + (m.assists || 0)) / Math.max(1, m.deaths || 0);
                    const bar = <b style={{ height: 8 + Math.min(kda, 8) * 4, background: m.won ? "#35D399" : "#F06B75" }} />;
                    return (
                      <i key={m.match_id} title={`${heroById(m.hero_id)?.localized_name || "Герой"} ${m.kills}/${m.deaths}/${m.assists}`}>
                        <span>{m.won && bar}</span><span>{!m.won && bar}</span>
                      </i>
                    );
                  })}
                </div>
                <div className="pf-note" style={{ marginTop: 6 }}>Последние игры, справа самые свежие. Высота показывает KDA.</div>
                <div className="pf-note">
                  В среднем {stats.kills} / {stats.deaths} / {stats.assists} · опыт в минуту {stats.xpm} · добито {stats.lastHits} · игра {stats.minutes} мин · лучшая серия побед {stats.bestWin}, поражений {stats.bestLose}. Посчитано по {stats.n} последним играм.
                </div>
              </div>

              <div className="pf-cols">
                <section className="wide">
                  <h2 className="pf-h">На ком ты играешь</h2>
                  {topHeroes.length === 0 && <div style={styles.mutedText}>Недостаточно данных.</div>}
                  {topHeroes.map((h) => (
                    <WinRow key={h.hero_id} label={h.hero.localized_name} games={h.games} wins={h.win}
                      lead={<HeroIcon hero={h.hero} />} onClick={() => (accountId === parseSteamAccountId(steamIdFromUrl || "") ? onOpenMyHero(h.hero.id) : onOpenCard(h.hero.id))} />
                  ))}
                  <p className="pf-note" style={{ marginTop: 8 }}>Нажми на героя, чтобы разобрать свои игры на нём.</p>
                </section>
                <section>
                  <h2 className="pf-h">Что мешает побеждать</h2>
                  {stats.issues.length === 0 && <p className="pf-note">Явных провалов по последним играм не видно.</p>}
                  {stats.issues.map((i) => (
                    <div className="pf-issue" key={i.title || i.heroId}>
                      <div className="pf-num">{i.num}</div>
                      <strong>{i.title || `побед на ${heroById(i.heroId)?.localized_name || "этом герое"}`}</strong>
                      <p>{i.text}</p>
                    </div>
                  ))}
                </section>
              </div>

              <div className="pf-cols">
                {[["День недели", stats.weekdays], ["Время суток", stats.hours], ["Длина игры", stats.lengths], ["С кем в группе", stats.parties]]
                  .filter(([, rows]) => rows.length > 0)
                  .map(([title, rows]) => (
                    <section key={title}>
                      <h2 className="pf-h">{title}</h2>
                      {rows.map((r) => <WinRow key={r.label} {...r} />)}
                    </section>
                  ))}
              </div>
            </>
          )}

          <div className="pf-cols">
            {monthlyTrend.length > 0 && (
              <section>
                <h2 className="pf-h">По месяцам</h2>
                {monthlyTrend.slice(-8).map((m) => (
                  <WinRow key={m.label} label={m.label} games={m.games} wins={Math.round((m.winRate / 100) * m.games)} />
                ))}
              </section>
            )}
            <PeersPanel peers={data.peers} />
          </div>

          {premium ? (
            <PremiumProfilePanels matches={data.matches} accountId={accountId} heroes={heroes} />
          ) : (
            <PremiumLock
              title="Разбор по линиям и форма"
              text="Винрейт и KDA по каждой линии, графики золота и опыта за минуту по последним матчам. Входит в Premium — включить демо можно на вкладке «Тарифы»."
            />
          )}
        </>
      )}
    </div>
  );
}

const WEEKDAY_RU = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b > 1 && b < 5) return few;
  return many;
}
const gamesWord = (n) => `${n} ${plural(n, "игра", "игры", "игр")}`;

function WinRow({ label, games, wins, lead, onClick }) {
  const wr = games ? wins / games : 0;
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className="pf-row" onClick={onClick}>
      {lead}
      <span className="pf-name">{label}</span>
      <span className="pf-games">{gamesWord(games)}</span>
      <span className="pf-bar" aria-hidden="true"><span style={{ width: `${wr * 100}%` }} /></span>
      <span className="pf-num pf-pct" style={{ color: wr >= 0.5 ? "#35D399" : "#F06B75" }}>{Math.round(wr * 100)}%</span>
    </Tag>
  );
}

/* Всё считается из последних матчей игрока. Выводы показываются только там,
   где набирается достаточно игр, чтобы разница не была случайностью одной-двух. */
function profileStats(matches) {
  const list = (Array.isArray(matches) ? matches : [])
    .filter((m) => m.player_slot != null && m.radiant_win != null)
    .map((m) => ({ ...m, won: (m.player_slot < 128) === m.radiant_win }))
    .sort((a, b) => (a.start_time || 0) - (b.start_time || 0));
  const n = list.length;
  if (!n) return null;

  const sum = (rows, key) => rows.reduce((t, m) => t + (m[key] || 0), 0);
  const group = (labels, pick) => {
    const rows = labels.map((label) => ({ label, games: 0, wins: 0 }));
    list.forEach((m) => {
      const i = pick(m);
      if (i == null) return;
      rows[i].games += 1;
      if (m.won) rows[i].wins += 1;
    });
    return rows.filter((r) => r.games >= 3);
  };

  let bestWin = 0, bestLose = 0, curWin = 0, curLose = 0;
  list.forEach((m) => {
    curWin = m.won ? curWin + 1 : 0;
    curLose = m.won ? 0 : curLose + 1;
    bestWin = Math.max(bestWin, curWin);
    bestLose = Math.max(bestLose, curLose);
  });

  const deaths = sum(list, "deaths");
  const hours = group(["Ночь 0–6", "Утро 6–12", "День 12–18", "Вечер 18–24"],
    (m) => (m.start_time ? Math.floor(new Date(m.start_time * 1000).getHours() / 6) : null));

  const issues = [];
  const wonList = list.filter((m) => m.won), lostList = list.filter((m) => !m.won);
  if (wonList.length >= 10 && lostList.length >= 10) {
    const dw = sum(wonList, "deaths") / wonList.length, dl = sum(lostList, "deaths") / lostList.length;
    if (dl - dw >= 1.5) issues.push({ num: dl.toFixed(1).replace(".", ","), title: "смертей в проигранных играх", text: `В победных ${dw.toFixed(1).replace(".", ",")}.` });
  }
  const byHero = {};
  list.forEach((m) => {
    if (!m.hero_id) return;
    const h = (byHero[m.hero_id] ||= { id: m.hero_id, games: 0, wins: 0 });
    h.games += 1;
    if (m.won) h.wins += 1;
  });
  const weak = Object.values(byHero).filter((h) => h.games >= 8 && h.wins / h.games < 0.45)
    .sort((a, b) => a.wins / a.games - b.wins / b.games)[0];
  if (weak) issues.push({ num: `${Math.round((weak.wins / weak.games) * 100)}%`, heroId: weak.id, text: `${gamesWord(weak.games)}. Самый слабый из частых героев.` });
  const slot = hours.filter((h) => h.games >= 15 && h.wins / h.games < 0.45).sort((a, b) => a.wins / a.games - b.wins / b.games)[0];
  if (slot) issues.push({ num: `${Math.round((slot.wins / slot.games) * 100)}%`, title: `побед: ${slot.label.toLowerCase()}`, text: `${gamesWord(slot.games)} в это время.` });

  return {
    n, issues, hours, bestWin, bestLose,
    kda: deaths > 0 ? ((sum(list, "kills") + sum(list, "assists")) / deaths).toFixed(2).replace(".", ",") : "—",
    kills: (sum(list, "kills") / n).toFixed(1).replace(".", ","),
    deaths: (deaths / n).toFixed(1).replace(".", ","),
    assists: (sum(list, "assists") / n).toFixed(1).replace(".", ","),
    gpm: Math.round(sum(list, "gold_per_min") / n),
    xpm: Math.round(sum(list, "xp_per_min") / n),
    lastHits: Math.round(sum(list, "last_hits") / n),
    minutes: Math.round(sum(list, "duration") / n / 60),
    recent: list.slice(-40),
    weekdays: group(WEEKDAY_RU, (m) => (m.start_time ? new Date(m.start_time * 1000).getDay() : null)),
    lengths: group(["Меньше 25 мин", "25–35 мин", "35–45 мин", "Дольше 45 мин"],
      (m) => { const d = (m.duration || 0) / 60; return d < 25 ? 0 : d < 35 ? 1 : d < 45 ? 2 : 3; }),
    parties: group(["Один", "Вдвоём", "Втроём-вчетвером", "Пятёркой"],
      (m) => (!m.party_size ? null : m.party_size >= 5 ? 3 : m.party_size >= 3 ? 2 : m.party_size === 2 ? 1 : 0)),
  };
}

function PeersPanel({ peers }) {
  const top = useMemo(() => {
    if (!Array.isArray(peers)) return [];
    return peers.filter((p) => p.games >= 5 && p.personaname).sort((a, b) => b.games - a.games).slice(0, 10);
  }, [peers]);

  if (top.length === 0) return null;

  return (
    <section>
      <h2 className="pf-h">С кем ты играешь</h2>
      {top.map((p) => (
        <WinRow key={p.account_id} label={p.personaname} games={p.games} wins={p.win}
          lead={p.avatar ? <img src={p.avatar} alt="" style={{ width: 36 }} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} /> : null} />
      ))}
    </section>
  );
}

function HeroCardTab({ heroes, selected, selectedId, setSelectedId }) {
  const [query, setQuery] = useState("");
  const [cardBracket, setCardBracket] = useState("all");
  const { data: matchups, loading: matchupsLoading } = useMatchups(
    selectedId,
    cardBracket === "pro" ? "pro" : "public"
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return heroes;
    return heroes.filter((h) => h.localized_name.toLowerCase().includes(q));
  }, [heroes, query]);

  const heroById = (id) => heroes.find((h) => h.id === id);

  const ranked = useMemo(() => {
    if (!matchups) return [];
    return matchups
      .filter((m) => m.games_played >= 30)
      .map((m) => ({ ...m, winRate: m.wins / m.games_played }))
      .sort((a, b) => a.winRate - b.winRate);
  }, [matchups]);

  const worst = ranked.slice(0, 5);
  const best = [...ranked].sort((a, b) => b.winRate - a.winRate).slice(0, 5);
  const bracket = BRACKETS.find((b) => b.key === cardBracket) || BRACKETS[0];
  const bStats = bracketStats(selected, bracket);
  const cardWinRate = bStats.picks ? (bStats.wins / bStats.picks) * 100 : null;
  const attr = ATTR[selected.primary_attr] || ATTR.all;

  return (
    <div className="layout-cols" style={styles.layout}>
      <div style={styles.sidebar}>
        <div style={styles.searchWrap}>
          <Search size={14} color="#9AA6B3" />
          <input
            style={styles.searchInput}
            placeholder="Найти героя…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="hero-list" style={styles.chipList}>
          {filtered.map((h) => {
            const isActive = h.id === selectedId;
            const a = ATTR[h.primary_attr] || ATTR.all;
            return (
              <button
                key={h.id}
                className="hero-chip"
                onClick={() => setSelectedId(h.id)}
                style={{
                  ...styles.heroChip,
                  borderLeftColor: isActive ? a.color : "transparent",
                  background: isActive ? "#2A3744" : "transparent",
                }}
              >
                <HeroIcon hero={h} style={styles.heroChipIcon} />
                <span style={styles.heroChipName}>{h.localized_name}</span>
                <span
                  style={{ ...styles.attrBadge, background: a.color }}
                  title={a.label}
                />
              </button>
            );
          })}
        </div>
      </div>

      <div style={styles.detail}>
        <div>
          <div className="hc-top">
            <div className="hc-art"><HeroArt key={selected.id} hero={selected} /></div>
            <div style={{ flex: "1 1 260px", minWidth: 0 }}>
              <h1 className="pf-num hc-name">{selected.localized_name}</h1>
              <div style={{ color: "#9AA6B3" }}>
                <b style={{ color: attr.color, fontWeight: 600 }}>{attr.label}</b>
                {selected.roles.slice(0, 3).map((r) => `, ${(ROLE_RU[r] || r).toLowerCase()}`)}
              </div>
              <div className="pf-num hc-wr" style={{ color: !cardWinRate ? "#9AA6B3" : cardWinRate >= 50 ? "#35D399" : "#F06B75" }}>
                {cardWinRate ? `${cardWinRate.toFixed(1).replace(".", ",")}%` : "—"}
              </div>
              <div className="pf-note">побед на выбранном ранге</div>
            </div>
          </div>

          <div className="rank-scroll" style={styles.segment}>
            {BRACKETS.map((b) => (
              <button
                key={b.key}
                style={{ ...styles.segmentBtn, ...(cardBracket === b.key ? styles.segmentBtnActive : {}) }}
                onClick={() => setCardBracket(b.key)}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div className="stats-grid" style={styles.statsGrid}>
            <Stat label="Матчей" value={bStats.picks ? bStats.picks.toLocaleString("ru-RU") : "—"} />
            <Stat label="Баны в про" value={selected.pro_ban ?? "—"} />
            <Stat label="Тип атаки" value={selected.attack_type === "Melee" ? "Ближний бой" : "Дальний бой"} />
          </div>
        </div>

        <PatchWinRateBadge heroId={selectedId} />

        <div className="two-col" style={styles.twoCol}>
          <MatchupPanel
            title="Худшие матчапы"
            accent="#F06B75"
            items={worst}
            loading={matchupsLoading}
            heroById={heroById}
            labelFor={(m) => `${(m.winRate * 100).toFixed(0)}%`}
          />
          <MatchupPanel
            title="Лучшие матчапы"
            accent="#35D399"
            items={best}
            loading={matchupsLoading}
            heroById={heroById}
            labelFor={(m) => `${(m.winRate * 100).toFixed(0)}%`}
          />
        </div>

        <div className="two-col" style={styles.twoCol}>
          <ItemsPanel heroId={selectedId} />
          <LaneRoleChart heroId={selectedId} />
        </div>

        <HeroMonthlyTrendChart heroId={selectedId} />
      </div>
    </div>
  );
}

const ITEM_CATEGORIES = [
  { key: "start_game_items", label: "Стартовые" },
  { key: "early_game_items", label: "Ранняя игра" },
  { key: "mid_game_items", label: "Середина игры" },
  { key: "late_game_items", label: "Поздняя игра" },
];

function PatchWinRateBadge({ heroId }) {
  const { loading, data, error } = usePatchWinRate(heroId);

  // fails silently and disappears — this is an experimental Explorer-based query,
  // rest of the hero card must never break because of it
  if (error) return null;
  if (!heroId) return null;

  return (
    <div style={styles.patchBadge}>
      <Sparkles size={14} color="#35D399" />
      {loading && <span style={styles.mutedText}>Считаю статистику с текущего патча…</span>}
      {!loading && data && (
        <span style={styles.mutedText}>
          С текущего патча{data.patchName ? ` (${data.patchName})` : ""}:{" "}
          <b style={{ color: "#F1F4F7" }}>
            {data.games > 0 ? `${((data.wins / data.games) * 100).toFixed(1).replace(".", ",")}% побед из ${data.games} игр` : "данных пока нет"}
          </b>
          {" "}<span style={{ fontSize: 13 }}>(экспериментально)</span>
        </span>
      )}
    </div>
  );
}

function HeroMonthlyTrendChart({ heroId }) {
  const { loading, rows, error } = useHeroMonthlyTrend(heroId);

  // experimental Explorer-based feature — hide entirely on failure, never break the page
  if (error) return null;
  if (!heroId) return null;

  const hasData = rows && rows.some((r) => r.games > 0);

  return (
    <div style={styles.panel}>
      <div style={styles.panelHeader}>
        <span style={styles.panelTitle}>Тренд по месяцам (все игроки)</span>
      </div>
      {loading && <div style={styles.mutedText}>Считаю тренд…</div>}
      {!loading && !hasData && <div style={styles.mutedText}>Недостаточно данных за последние месяцы.</div>}
      {!loading && hasData && (
        <div style={{ width: "100%", height: 200 }}>
          <ResponsiveContainer>
            <LineChart data={rows} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2A3744" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "#9AA6B3", fontSize: 13 }} axisLine={{ stroke: "#2A3744" }} tickLine={false} />
              <YAxis domain={[0, 100]} tick={{ fill: "#9AA6B3", fontSize: 13 }} axisLine={false} tickLine={false} unit="%" />
              <Tooltip isAnimationActive={false}
                contentStyle={{ background: "#202B36", border: "1px solid #2A3744", borderRadius: 10, fontSize: 14, padding: "8px 12px" }}
                    itemStyle={{ color: "#F1F4F7" }}
                    cursor={{ fill: "rgba(53,214,138,0.10)" }}
                labelStyle={{ color: "#F1F4F7" }}
                formatter={(value, name, props) => [`${value}% (${props.payload.games} игр)`, "Винрейт"]}
              />
              <Line isAnimationActive={false} type="monotone" dataKey="winRate" stroke="#35D399" strokeWidth={2} dot={{ fill: "#35D399", r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

function ItemsPanel({ heroId }) {
  const { loading, popularity, catalog, error } = useHeroItems(heroId);
  if (!heroId) return null;

  return (
    <div style={styles.panel}>
      <div style={styles.panelHeader}>
        <span style={styles.panelTitle}>Популярные предметы</span>
      </div>
      {loading && <SkeletonRows count={4} />}
      {error && <div style={styles.mutedText}>{error}</div>}
      {!loading && !error && popularity && catalog && (
        <div style={styles.itemCatGrid}>
          {ITEM_CATEGORIES.map((cat) => {
            const counts = popularity[cat.key] || {};
            const rows = Object.entries(counts)
              .map(([id, count]) => {
                const key = catalog.ids[id];
                const item = key ? catalog.items[key] : null;
                return item ? { item, count } : null;
              })
              .filter(Boolean)
              .sort((a, b) => b.count - a.count)
              .slice(0, 4);
            return (
              <div key={cat.key} style={styles.itemCatCol}>
                <div style={styles.itemCatLabel}>{cat.label}</div>
                {rows.length === 0 && <div style={{ ...styles.mutedText, fontSize: 13 }}>Нет данных</div>}
                {rows.map(({ item }) => (
                  <div key={item.dname} style={styles.itemRow}>
                    <img
                      src={img(item.img)}
                      alt=""
                      style={styles.itemIcon}
                      onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
                    />
                    <span style={styles.itemName}>{item.dname}</span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function LaneRoleChart({ heroId }) {
  const { loading, rows, error } = useLaneRoles(heroId);

  const chartData = useMemo(() => {
    if (!rows) return [];
    const byLane = {};
    rows
      .filter((r) => r.hero_id === heroId)
      .forEach((r) => {
        const key = r.lane_role;
        if (!byLane[key]) byLane[key] = { games: 0, wins: 0 };
        byLane[key].games += Number(r.games) || 0;
        byLane[key].wins += Number(r.wins) || 0;
      });
    return Object.entries(byLane)
      .map(([lane, v]) => ({
        lane: LANE_LABELS[lane] || `Роль ${lane}`,
        winRate: v.games > 0 ? Math.round((v.wins / v.games) * 1000) / 10 : 0,
        games: v.games,
      }))
      .filter((d) => d.games >= 20)
      .sort((a, b) => b.games - a.games);
  }, [rows, heroId]);

  if (!heroId) return null;

  return (
    <div style={styles.panel}>
      <div style={styles.panelHeader}>
        <span style={styles.panelTitle}>Винрейт по линиям</span>
      </div>
      {loading && <SkeletonRows count={4} />}
      {error && <div style={styles.mutedText}>{error}</div>}
      {!loading && !error && chartData.length === 0 && (
        <div style={styles.mutedText}>Недостаточно данных по линиям для этого героя.</div>
      )}
      {!loading && !error && chartData.length > 0 && (
        <div style={{ width: "100%", height: 220 }}>
          <ResponsiveContainer>
            <BarChart data={chartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2A3744" vertical={false} />
              <XAxis dataKey="lane" tick={{ fill: "#9AA6B3", fontSize: 13 }} axisLine={{ stroke: "#2A3744" }} tickLine={false} />
              <YAxis domain={[0, 100]} tick={{ fill: "#9AA6B3", fontSize: 13 }} axisLine={false} tickLine={false} unit="%" />
              <Tooltip isAnimationActive={false}
                contentStyle={{ background: "#202B36", border: "1px solid #2A3744", borderRadius: 10, fontSize: 14, padding: "8px 12px" }}
                    itemStyle={{ color: "#F1F4F7" }}
                    cursor={{ fill: "rgba(53,214,138,0.10)" }}
                labelStyle={{ color: "#F1F4F7" }}
                formatter={(value, name, props) => [`${value}% (${props.payload.games} игр)`, "Винрейт"]}
              />
              <Bar isAnimationActive={false} dataKey="winRate" fill="#35D399" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

/* Числа «докручиваются» от нуля при появлении. Нечисловые значения показываются как есть. */
function useCountUp(value, duration = 700) {
  const raw = String(value);
  const hasDigit = /\d/.test(raw);
  const numeric = typeof value === "number" ? value : Number(raw.replace(/[^\d.,-]/g, "").replace(",", "."));
  const isNumber = hasDigit && Number.isFinite(numeric);
  const [shown, setShown] = useState(isNumber ? 0 : null);

  useEffect(() => {
    if (!isNumber) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(numeric);
      return;
    }
    let raf;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(numeric * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [numeric, isNumber, duration]);

  if (!isNumber) return null;
  return shown;
}

function Stat({ label, value }) {
  const animated = useCountUp(value);
  let display = value;
  if (animated != null) {
    const raw = String(value);
    const decimals = (raw.split(".")[1] || "").replace(/[^\d]/g, "").length;
    const suffix = raw.replace(/^[\d\s.,-]+/, "");
    display = `${animated.toLocaleString("ru-RU", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}${suffix ? ` ${suffix}` : ""}`.trim();
  }
  return (
    <div className="stat-box" style={styles.statBox}>
      <div style={styles.statValue}>{display}</div>
      <div style={styles.statLabel}>{label}</div>
    </div>
  );
}


function MatchupPanel({ title, accent, items, loading, heroById, labelFor }) {
  return (
    <div style={styles.panel}>
      <div style={styles.panelHeader}>
        <span style={styles.panelTitle}>{title}</span>
      </div>
      {loading && <SkeletonRows count={4} />}
      {!loading && items.length === 0 && <div style={styles.emptyState}>Недостаточно данных про-матчей.</div>}
      {!loading &&
        items.map((m) => {
          const enemy = heroById(m.hero_id);
          if (!enemy) return null;
          return (
            <div key={m.hero_id} style={styles.matchupRow}>
              <HeroIcon hero={enemy} style={styles.matchupIcon} />
              <span style={styles.matchupName}>{enemy.localized_name}</span>
              <span style={{ ...styles.matchupPct, color: accent }}>{labelFor(m)}</span>
            </div>
          );
        })}
    </div>
  );
}

/* ---------- tab 2: counter table ---------- */

/* ---------- tab 4: top heroes by role ---------- */

const ROLE_ORDER = ["Carry", "Support", "Nuker", "Disabler", "Initiator", "Durable", "Escape", "Pusher", "Jungler"];

const BRACKETS = [
  { key: "all", label: "Все ранги", minPicks: 200 },
  { key: "1", label: "Рекрут", pickField: "1_pick", winField: "1_win", minPicks: 40 },
  { key: "2", label: "Страж", pickField: "2_pick", winField: "2_win", minPicks: 40 },
  { key: "3", label: "Рыцарь", pickField: "3_pick", winField: "3_win", minPicks: 40 },
  { key: "4", label: "Герой", pickField: "4_pick", winField: "4_win", minPicks: 40 },
  { key: "5", label: "Легенда", pickField: "5_pick", winField: "5_win", minPicks: 40 },
  { key: "6", label: "Властелин", pickField: "6_pick", winField: "6_win", minPicks: 40 },
  { key: "7", label: "Божество", pickField: "7_pick", winField: "7_win", minPicks: 40 },
  { key: "8", label: "Титан", pickField: "8_pick", winField: "8_win", minPicks: 40 },
  { key: "pro", label: "Про-сцена", pickField: "pro_pick", winField: "pro_win", minPicks: 5 },
];

const RANK_FIELDS = ["1", "2", "3", "4", "5", "6", "7", "8"];

/* "Все ранги" = sum of every public rank bracket. Public matches are what most players
   actually queue into, so this is the default rather than the tiny pro sample. */
function bracketStats(hero, bracket) {
  if (!hero) return { picks: 0, wins: 0 };
  if (bracket.key === "all") {
    let picks = 0;
    let wins = 0;
    RANK_FIELDS.forEach((n) => {
      picks += hero[`${n}_pick`] || 0;
      wins += hero[`${n}_win`] || 0;
    });
    return { picks, wins };
  }
  return { picks: hero[bracket.pickField] || 0, wins: hero[bracket.winField] || 0 };
}

/* ---------- hero pool (persisted in localStorage) ---------- */

function useHeroPool() {
  const [pool, setPool] = useState(() => {
    try {
      const raw = localStorage.getItem("dw_pool_v1");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const toggle = (id) => {
    setPool((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem("dw_pool_v1", JSON.stringify(next));
      } catch {
        // storage unavailable — pool just won't persist across reloads
      }
      return next;
    });
  };
  return [pool, toggle];
}

/* ---------- tab 5: draft 5x5 ---------- */

const POSITIONS = [
  { label: "Позиция 1", hint: "Керри" },
  { label: "Позиция 2", hint: "Мидлейнер" },
  { label: "Позиция 3", hint: "Оффлейнер" },
  { label: "Позиция 4", hint: "Саппорт" },
  { label: "Позиция 5", hint: "Хард-саппорт" },
];

/* Фазы драфта.

   До ~10 минуты герои встречаются не со всей вражеской командой, а только с теми,
   кто стоит против них на линии. Стандартная раскладка Dota:
     позиции 1 и 5 (сейф) стоят против позиций 3 и 4 (оффлейн) соперника,
     позиция 2 (мид) — против позиции 2,
     позиции 3 и 4 — против позиций 1 и 5 соперника.

   После линий команды дерутся всем составом, и тогда важны уже все пары.
   Поэтому считаем два числа отдельно, а не одно усреднённое. */
const LANE_LAYOUT = [
  { key: "safe", title: "Сейф-лейн Radiant", radiant: [0, 4], dire: [2, 3] },
  { key: "mid", title: "Мид", radiant: [1], dire: [1] },
  { key: "off", title: "Оффлейн Radiant", radiant: [2, 3], dire: [0, 4] },
];

function computeDraftPhases(radiant, dire, pairWinRate) {
  const lanes = LANE_LAYOUT.map((lane) => {
    const rates = [];
    lane.radiant.forEach((ri) => {
      const r = radiant[ri];
      if (!r) return;
      lane.dire.forEach((di) => {
        const d = dire[di];
        if (!d) return;
        const wr = pairWinRate(r, d);
        if (wr != null) rates.push(wr);
      });
    });
    const score = rates.length ? rates.reduce((s, v) => s + v, 0) / rates.length : null;
    return { ...lane, score, pairs: rates.length };
  });

  const laneRates = lanes.filter((l) => l.score != null);
  const laneScore = laneRates.length
    ? laneRates.reduce((s, l) => s + l.score, 0) / laneRates.length
    : null;

  const fightRates = [];
  radiant.forEach((r) => {
    if (!r) return;
    dire.forEach((d) => {
      if (!d) return;
      const wr = pairWinRate(r, d);
      if (wr != null) fightRates.push(wr);
    });
  });
  const fightScore = fightRates.length
    ? fightRates.reduce((s, v) => s + v, 0) / fightRates.length
    : null;

  let overall = null;
  if (laneScore != null && fightScore != null) overall = laneScore * 0.4 + fightScore * 0.6;
  else overall = laneScore != null ? laneScore : fightScore;

  return { lanes, laneScore, fightScore, fightPairs: fightRates.length, overall };
}

function PhaseVerdict({ phases, heroById, radiant, dire }) {
  if (!phases || phases.laneScore == null) return null;

  function sideLabel(score) {
    if (score == null) return { text: "нет данных", color: "#9AA6B3" };
    const diff = Math.abs(score - 0.5) * 200;
    if (diff < 3) return { text: "равно", color: "#9AA6B3" };
    const radiantAhead = score > 0.5;
    return {
      text: `${radiantAhead ? "Radiant" : "Dire"} ${Math.round((radiantAhead ? score : 1 - score) * 100)}%`,
      color: radiantAhead ? "#35D399" : "#F06B75",
    };
  }

  const lanePhase = sideLabel(phases.laneScore);
  const fightPhase = sideLabel(phases.fightScore);

  return (
    <div style={styles.panel}>
      <div style={styles.panelHeader}>
        <span style={styles.panelTitle}>Фазы игры</span>
      </div>

      <div style={styles.phaseRow}>
        <div style={styles.phaseCard}>
          <div style={styles.phaseName}>Линии, до 10 минуты</div>
          <div style={{ ...styles.phaseValue, color: lanePhase.color }}>{lanePhase.text}</div>
        </div>
        <div style={styles.phaseCard}>
          <div style={styles.phaseName}>Командная игра</div>
          <div style={{ ...styles.phaseValue, color: fightPhase.color }}>{fightPhase.text}</div>
        </div>
      </div>

      {phases.lanes.map((lane) => {
        if (lane.score == null) return null;
        const v = sideLabel(lane.score);
        return (
          <div key={lane.key} style={styles.laneMatchRow}>
            <div style={styles.laneMatchHeroes}>
              {lane.radiant.map((i) => {
                const h = radiant[i] ? heroById(radiant[i]) : null;
                return h ? <HeroIcon key={`r${i}`} hero={h} style={styles.laneIcon} /> : null;
              })}
              <span style={styles.laneVs}>против</span>
              {lane.dire.map((i) => {
                const h = dire[i] ? heroById(dire[i]) : null;
                return h ? <HeroIcon key={`d${i}`} hero={h} style={styles.laneIcon} /> : null;
              })}
            </div>
            <span style={{ ...styles.laneMatchVerdict, color: v.color }}>{v.text}</span>
            <span style={styles.laneMatchTitle}>{lane.title}</span>
          </div>
        );
      })}
    </div>
  );
}

const DRAFT5_KEY = "dw_draft5";
const readDraft5 = () => {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT5_KEY));
    if (Array.isArray(d?.mine) && d.mine.length === 5 && Array.isArray(d?.foes) && d.foes.length === 5) return d;
  } catch { /* начнём с пустого */ }
  return { mine: Array(5).fill(null), foes: Array(5).fill(null) };
};
const pp = (v) => (Math.abs(v) < 0.0005 ? "0,0" : `${v > 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1).replace(".", ",")}`);
const posOf = (slots) => Object.fromEntries(slots.map((id, i) => [id, i + 1]).filter(([id]) => id));

/* Главный вывод по составу одной строкой: строится только из посчитанных шансов. */
function draftHeadline(result) {
  if (!result) return "Собери обе команды";
  if (!result.full) return result.total >= 0.51 ? "Пока вы сильнее" : result.total <= 0.49 ? "Пока сильнее соперник" : "Пока примерно равны";
  const ph = result.phases;
  if (!ph) return result.total >= 0.5 ? "Ваш состав сильнее" : "Состав соперника сильнее";
  const best = [...ph].sort((a, b) => b.chance - a.chance)[0], worst = [...ph].sort((a, b) => a.chance - b.chance)[0];
  if (best.chance - worst.chance < 0.04) return result.total >= 0.51 ? "Вы сильнее на любой длине игры" : result.total <= 0.49 ? "Соперник сильнее на любой длине игры" : "Составы примерно равны";
  return { fast: "Вы сильнее в начале. Старайтесь закончить раньше", mid: "Ваше время с 30-й по 45-ю минуту", long: "Вы сильнее поздно. Не отдавайте лишнего и тяните игру" }[best.key];
}

/* Почему этот герой: только то, что дало ему очки. */
function pickReasons(x, heroById) {
  const name = (id) => heroById(id)?.localized_name;
  const last = x.foes[x.foes.length - 1];
  const helps = x.foes[0]?.value > 0.002 || x.friends[0]?.value > 0.002;
  return [
    !helps && x.parts.meta > 0.004 && "Силён сейчас в обычных матчах.",
    x.foes[0]?.value > 0.002 && `Хорош против ${name(x.foes[0].id)}.`,
    x.friends[0]?.value > 0.002 && `Сочетается с ${name(x.friends[0].id)}.`,
    x.rivals.length > 0 && x.parts.lane > 0.004 && `Силён на линии против ${x.rivals.map((h) => h.localized_name).join(" и ")}.`,
    x.rivals.length > 0 && x.parts.lane < -0.004 && `Линия против ${x.rivals.map((h) => h.localized_name).join(" и ")} тяжёлая.`,
    last?.value < -0.003 && `Тяжело против ${name(last.id)}.`,
  ].filter(Boolean).slice(0, 3);
}

function DraftTab({ heroes, onOpenCard }) {
  const [{ mine, foes }, setTeams] = useState(readDraft5);
  const [active, setActive] = useState({ side: "mine", index: 1 });
  const [filter, setFilter] = useState("all");
  const [pool, togglePool] = useHeroPool();
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState("");
  const [planOpen, setPlanOpen] = useState(false);
  const [stats, setStats] = useState(() => currentStats());
  const [failed, setFailed] = useState(false);
  const [premium] = usePremium();
  const [savedDrafts, setSavedDrafts] = useState(() => { try { return JSON.parse(localStorage.getItem("dw_saved_drafts") || "[]"); } catch { return []; } });
  const heroById = (id) => heroes.find((h) => h.id === id);
  const ally = mine.filter(Boolean), enemy = foes.filter(Boolean);

  useEffect(() => { try { sessionStorage.setItem(DRAFT5_KEY, JSON.stringify({ mine, foes })); } catch { /* не критично */ } }, [mine, foes]);
  useEffect(() => {
    const off = onStats(setStats);
    loadStats().then(setStats).catch(() => setFailed(true));
    return off;
  }, []);
  /* Свежая сводка не ответила: считаем по про-матчам, как и в «Драфте онлайн». */
  const enemyKey = enemy.join(",");
  useEffect(() => {
    if (!failed || !enemy.length) return undefined;
    let cancelled = false;
    proStats(enemy).then((x) => { if (!cancelled) setStats(x); }).catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed, enemyKey]);

  const durations = useDurations([...ally, ...enemy]);
  const result = useMemo(() => winChance({ ally, enemy, stats, durations }), [mine, foes, stats, durations]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeId = (active.side === "mine" ? mine : foes)[active.index];

  const picks = useMemo(() => {
    if (!stats || activeId || ally.length + enemy.length === 0) return [];
    const own = active.side === "mine";
    const list = recommend({
      heroes, stats, ally: own ? ally : enemy, enemy: own ? enemy : ally, banned: [], role: active.index + 1,
      only: filter === "pool" ? new Set(pool) : null, fixed: { ...posOf(mine), ...posOf(foes) },
    });
    if (filter === "foes") list.sort((a, b) => b.parts.foes - a.parts.foes);
    if (filter === "friends") list.sort((a, b) => b.parts.friends - a.parts.friends);
    return list.slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, mine, foes, active, filter, pool, heroes, activeId]);

  /* Сильные и слабые места: пары героев, которые заметно отличаются от ожидаемого. */
  const [strong, weak] = useMemo(() => {
    if (!stats || !ally.length || !enemy.length) return [[], []];
    const good = [], bad = [];
    const duos = (ids, cb) => ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => cb(a, b, stats.together(a, b))));
    const n = (id) => heroById(id)?.localized_name;
    if (!stats.pro) {
      duos(ally, (a, b, v) => { if (v > 0.004) good.push({ ids: [a, b], v, text: `${n(a)} и ${n(b)} усиливают друг друга` }); if (v < -0.006) bad.push({ ids: [a, b], v, text: `${n(a)} и ${n(b)} мешают друг другу` }); });
      duos(enemy, (a, b, v) => { if (v > 0.006) bad.push({ ids: [a, b], v: -v, text: `У соперника сочетаются ${n(a)} и ${n(b)}` }); });
    }
    ally.forEach((a) => enemy.forEach((e) => {
      const v = stats.vs(a, e);
      if (v > 0.005) good.push({ ids: [a, e], v, text: `${n(a)} хорош против ${n(e)}` });
      if (v < -0.005) bad.push({ ids: [a, e], v, text: `${n(a)} страдает от ${n(e)}` });
    }));
    return [good.sort((a, b) => b.v - a.v).slice(0, 3), bad.sort((a, b) => a.v - b.v).slice(0, 3)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, mine, foes, heroes]);

  function put(id) {
    const { side, index } = active;
    const next = { mine: mine.map((x) => (x === id ? null : x)), foes: foes.map((x) => (x === id ? null : x)) };
    next[side][index] = id;
    setTeams(next);
    setPicker(false); setQuery("");
    // дальше ведём на следующее пустое место: сначала у себя, потом у соперника
    const other = side === "mine" ? "foes" : "mine";
    for (const sideKey of [side, other]) {
      const i = next[sideKey].findIndex((x) => !x);
      if (i >= 0) { setActive({ side: sideKey, index: i }); return; }
    }
  }
  function clear(side, index) {
    setTeams((t) => ({ ...t, [side]: t[side].map((x, i) => (i === index ? null : x)) }));
    setActive({ side, index });
  }
  function persistDrafts(next) {
    setSavedDrafts(next);
    try { localStorage.setItem("dw_saved_drafts", JSON.stringify(next)); } catch { notify("Не удалось сохранить драфт: хранилище браузера переполнено."); }
  }

  if (planOpen) {
    return (
      <GamePlan heroes={heroes} draft={{ ally, enemy, ban: [], pos: { ...posOf(mine), ...posOf(foes) } }} stats={stats} role={0} onBack={() => setPlanOpen(false)}
        onPositions={(next) => setTeams((t) => {
          const slots = Array(5).fill(null);
          Object.entries(next).forEach(([id, pos]) => { slots[pos - 1] = Number(id); });
          return { ...t, mine: slots };
        })} />
    );
  }

  const slot = (side, index) => {
    const h = heroById((side === "mine" ? mine : foes)[index]);
    const on = active.side === side && active.index === index;
    if (!h) {
      return (
        <button key={index} className={`db-empty ${side}${on ? " on" : ""}`} aria-pressed={on} onClick={() => { if (on) setPicker(true); setActive({ side, index }); }}>
          <b className="pf-num">{on ? "Выбираем" : `+ ${index + 1}`}</b><span>{POSITION_NAMES[index + 1]}</span>
        </button>
      );
    }
    return (
      <div key={index} className="db-hero">
        <button onClick={() => onOpenCard(h.id)} aria-label={`Карточка: ${h.localized_name}`}><HeroIcon hero={h} /></button>
        <i className="hx pf-num">{index + 1}</i>
        <b>{h.localized_name}</b>
        <button className="db-x" onClick={() => clear(side, index)} aria-label={`Убрать ${h.localized_name}`}><X size={16} /></button>
      </div>
    );
  };
  const laneNote = (h) => {
    const v = lanePower(h);
    return <div className="db-note"><b style={{ color: v >= 4 ? "#F1F4F7" : "#9AA6B3" }}>{v >= 4 ? "Силён на линии" : v <= 2 ? "Слаб на линии" : "Обычная линия"}</b><span>{v >= 4 ? "Давит с первых уровней" : v <= 2 ? "Ему нужно время и фарм" : "Решит игра руками"}</span></div>;
  };
  const tone = { good: "#35D399", bad: "#F06B75", even: "#9AA6B3" }, word = { good: "Вы сильнее", bad: "Будет тяжело", even: "Линия равная" };
  const board = LANES.map(({ key, name, us, them }) => {
    const a = us.map((p) => heroById(mine[p - 1])).filter(Boolean), b = them.map((p) => heroById(foes[p - 1])).filter(Boolean);
    const m = laneMatch(a, b, stats);
    const width = m ? Math.min(50, Math.abs(m.value) * 1400) : 0;
    const solo = (h) => (us.length === 1 && h ? laneNote(h) : null);
    return (
      <div className="db-lane" key={key}>
        <div className="db-side">{us.map((p) => slot("mine", p - 1))}{solo(a[0])}</div>
        <div className="db-mid">
          <span>{name}</span>
          <div className="db-gauge"><i style={{ background: m ? tone[m.state] : "none", width: `${width}%`, ...(m?.value > 0 ? { right: "50%" } : { left: "50%" }) }} /></div>
          <b style={{ color: m ? tone[m.state] : "#9AA6B3" }}>{m ? word[m.state] : "Ещё не видно"}</b>
        </div>
        <div className="db-side them">{them.map((p) => slot("foes", p - 1))}{solo(b[0])}</div>
      </div>
    );
  });

  const q = normWord(query);
  const taken = new Set([...ally, ...enemy]);
  const found = heroes.filter((h) => !taken.has(h.id))
    .map((h) => ({ h, rank: q ? matchHero(heroWords(h), q) : 0 })).filter((x) => x.rank != null)
    .sort((a, b) => a.rank - b.rank || a.h.localized_name.localeCompare(b.h.localized_name)).map((x) => x.h);
  const color = (v) => (Math.round(v * 100) >= 51 ? "#35D399" : Math.round(v * 100) <= 49 ? "#F06B75" : "#F1F4F7");
  const points = (title, rows, c) => (
    <section style={styles.panel}>
      <h2 className="pf-h" style={{ color: c }}>{title}</h2>
      {rows.length === 0 && <p style={{ margin: 0, color: "#9AA6B3" }}>{ally.length && enemy.length ? "Ничего заметного." : "Появится, когда выберешь героев в обеих командах."}</p>}
      {rows.map((r) => (
        <div className="db-point" key={r.text}>
          <span>{r.ids.map((id) => <HeroIcon key={id} hero={heroById(id)} />)}</span><p>{r.text}</p><b className="pf-num" style={{ color: c }}>{pp(r.v)}</b>
        </div>
      ))}
    </section>
  );

  return (
    <div style={styles.body}>
      <section className="db-top">
        <b className="pf-num" style={{ color: result ? color(result.total) : "#9AA6B3" }}>{result ? `${Math.round(result.total * 100)}%` : "50%"}</b>
        <div>
          <h1 className="pf-h">{!result && ally.length && enemy.length ? (failed ? "Шанс победы сейчас не посчитать" : "Считаю шанс победы…") : draftHeadline(result)}</h1>
          {result?.phases ? (
            <div className="db-phases">
              {result.phases.map((x) => (
                <div key={x.key}><span>{x.title}<b className="pf-num" style={{ color: color(x.chance) }}>{Math.round(x.chance * 100)}%</b></span><div className="wc-bar"><i style={{ width: `${x.chance * 100}%` }} /></div></div>
              ))}
            </div>
          ) : <p style={{ margin: 0, color: "#9AA6B3" }}>{result ? "Считаю по длительности игры…" : failed && ally.length && enemy.length ? "Статистика обычных матчей не ответила. Советы ниже взяты из про-матчей." : stats || failed ? "Шанс победы появится, когда в каждой команде будет хотя бы один герой." : "Загружаю статистику обычных матчей…"}</p>}
        </div>
      </section>

      <section>
        <div className="db-names pf-num"><span style={{ color: "#35D399" }}>Твоя команда</span><span style={{ color: "#F06B75" }}>Соперник</span></div>
        <div className="db-board">{board}</div>
        {ally.length >= 2 && enemy.length >= 2 && (
          <button style={{ ...styles.homeCta, width: "100%" }} onClick={() => { savePlan({ ally, enemy }); setPlanOpen(true); window.scrollTo(0, 0); }}>Открыть тактику на игру</button>
        )}
      </section>

      {!activeId && (
        <section>
          <div className="db-ask">
            <h2 className="pf-h" style={{ margin: 0 }}>{active.side === "mine" ? "Кого взять" : "Кого возьмёт соперник"}: {POSITION_NAMES[active.index + 1].toLowerCase()}</h2>
            <div className="rank-scroll" style={styles.segment}>
              {[["all", "Все"], ["pool", "Мои герои"], ["foes", "Против врагов"], ["friends", "Со своими"]].map(([k, label]) => (
                <button key={k} aria-pressed={filter === k} style={{ ...styles.segmentBtn, ...(filter === k ? styles.segmentBtnActive : {}) }} onClick={() => setFilter(k)}>{label}</button>
              ))}
            </div>
          </div>
          {picks.length > 0 && (
            <div className="db-cands">
              {picks.map((x, i) => {
                const why = pickReasons(x, heroById);
                return (
                  <button key={x.hero.id} className={i === 0 ? "best" : ""} onClick={() => put(x.hero.id)} aria-label={`Взять: ${x.hero.localized_name}`}>
                    <HeroIcon hero={x.hero} />
                    <span><span className="pf-num"><b>{x.hero.localized_name}</b><b style={{ color: x.score >= 0 ? "#35D399" : "#F06B75" }}>{pp(x.score)}</b></span>
                      <small>{why.length ? why.join(" ") : "Просто силён в обычных матчах сейчас."}</small></span>
                  </button>
                );
              })}
            </div>
          )}
          {picks.length === 0 && (
            <p style={{ margin: "0 0 12px", color: "#9AA6B3" }}>
              {ally.length + enemy.length === 0 ? "Выбери первого героя, и здесь появятся советы." : filter === "pool" && !pool.length ? "Список твоих героев пуст. Открой выбор героя и отметь своих звёздочкой." : !stats ? "Загружаю статистику…" : "Под этот фильтр никто не подходит."}
            </p>
          )}
          <button style={{ ...styles.homeSecondary, width: "100%", marginTop: 10 }} onClick={() => setPicker(true)}>Выбрать из всех героев</button>
        </section>
      )}

      <div className="two-col" style={styles.twoCol}>
        {points("За вас", strong, "#35D399")}
        {points("Слабые места", weak, "#F06B75")}
      </div>

      {(ally.length > 0 || enemy.length > 0) && (
        <button style={{ ...styles.tourGo, alignSelf: "flex-start" }} onClick={() => { setTeams({ mine: Array(5).fill(null), foes: Array(5).fill(null) }); setActive({ side: "mine", index: 1 }); }}>Новый драфт</button>
      )}

      {premium ? (
        <section style={{ ...styles.panel, borderLeft: "4px solid #D9AE55" }}>
          <div style={styles.panelHeader}>
            <span style={{ ...styles.panelTitle, color: "#D9AE55" }}>История драфтов</span>
            <button style={{ ...styles.tourGo, marginLeft: "auto" }} disabled={!ally.length && !enemy.length}
              onClick={() => persistDrafts([{ id: Date.now(), radiant: mine, dire: foes }, ...savedDrafts].slice(0, 20))}>Сохранить текущий</button>
          </div>
          {savedDrafts.length === 0 && <div style={styles.emptyState}>Пока ничего не сохранено.</div>}
          {savedDrafts.map((entry) => (
            <div key={entry.id} style={styles.savedDraftRow}>
              <div style={styles.savedDraftIcons}>
                {entry.radiant.filter(Boolean).map((id) => <HeroIcon key={`r${id}`} hero={heroById(id)} style={styles.savedDraftIcon} />)}
                <span style={styles.savedVs}>против</span>
                {entry.dire.filter(Boolean).map((id) => <HeroIcon key={`d${id}`} hero={heroById(id)} style={styles.savedDraftIcon} />)}
              </div>
              <button style={styles.tourGo} onClick={() => { setTeams({ mine: entry.radiant, foes: entry.dire }); window.scrollTo(0, 0); }}>Открыть</button>
              <button style={styles.slotClear} aria-label="Удалить" onClick={() => persistDrafts(savedDrafts.filter((d) => d.id !== entry.id))}><X size={15} /></button>
            </div>
          ))}
        </section>
      ) : <PremiumLock title="История драфтов" text="Сохраняй составы и возвращайся к ним позже. Входит в Premium, включить демо можно на вкладке «Тарифы»." />}

      <p className="pf-note">
        Числа показывают, на сколько процентных пунктов выбор меняет шанс победы, по нашей оценке. Она учитывает силу героев, матчапы и сочетания{stats && !stats.pro ? ` по ${Math.round(stats.matches / 1000)} тыс. свежих обычных матчей` : ""}, но не умение игроков, и может ошибаться на несколько процентов. Сила на линии взята из знаний об игре.
      </p>

      {picker && (
        <div style={styles.pickerOverlay} onClick={() => setPicker(false)}>
          <div style={styles.pickerModal} role="dialog" aria-label="Выбор героя" onClick={(e) => e.stopPropagation()}>
            <div style={styles.pickerHeader}>
              <Search size={16} color="#9AA6B3" />
              <input autoFocus style={styles.dropdownInput} placeholder={`${POSITION_NAMES[active.index + 1]}: пудж, сф, па…`} value={query} onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && found.length) put(found[0].id); if (e.key === "Escape") setPicker(false); }} />
              <button style={styles.pickerClose} aria-label="Закрыть" onClick={() => setPicker(false)}><X size={20} /></button>
            </div>
            <div style={styles.pickerList}>
              {found.map((h) => (
                <div key={h.id} style={styles.pickerItem}>
                  <button className="db-pick" onClick={() => put(h.id)}><HeroIcon hero={h} />{h.localized_name}</button>
                  <button style={styles.starBtn} onClick={() => togglePool(h.id)} aria-label={pool.includes(h.id) ? "Убрать из моих героев" : "В мои герои"}>
                    <Star size={18} fill={pool.includes(h.id) ? "#35D399" : "none"} color="#35D399" />
                  </button>
                </div>
              ))}
              {found.length === 0 && <div style={{ ...styles.mutedText, padding: 16, textAlign: "center" }}>Никого не нашлось.</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


const POSITION_LABELS = {
  POSITION_1: "Позиция 1 — керри",
  POSITION_2: "Позиция 2 — мид",
  POSITION_3: "Позиция 3 — оффлейн",
  POSITION_4: "Позиция 4 — саппорт",
  POSITION_5: "Позиция 5 — хард-саппорт",
};
const POSITION_ORDER = ["POSITION_1", "POSITION_2", "POSITION_3", "POSITION_4", "POSITION_5"];
const MIN_MATCHES_POSITION = 500;

/* Real 1–5 positions come from STRATZ. OpenDota only has role tags (Carry/Support/...),
   which a hero can carry several of at once, so they never told you where a hero is
   actually played. */
function usePositionStats() {
  const [state, setState] = useState({ loading: true, rows: null, error: null, tried: null });

  useEffect(() => {
    let cancelled = false;
    const cached = readLocalCache("dw_positions_v1");
    if (cached) {
      setState({ loading: false, rows: cached, error: null, tried: null });
      return;
    }
    fetch("/api/stratz-positions")
      .then(async (r) => {
        const json = await r.json().catch(() => null);
        if (!r.ok || !json || !json.rows) {
          const detail = json && json.tried ? json.tried : [`HTTP ${r.status}`];
          throw Object.assign(new Error("positions failed"), { tried: detail });
        }
        try {
          writeLocalCache("dw_positions_v1", json.rows);
        } catch {
          // quota — server cache still helps
        }
        if (!cancelled) setState({ loading: false, rows: json.rows, error: null, tried: null });
      })
      .catch((e) => {
        if (!cancelled) {
          setState({ loading: false, rows: null, error: "Не удалось загрузить статистику по позициям", tried: e.tried });
        }
      });
    return () => { cancelled = true; };
  }, []);

  return state;
}

function RolesTab({ heroes, onPick }) {
  // позиции 1-5 требуют STRATZ, который сейчас недоступен — открываем на рабочем режиме
  const [mode, setMode] = useState("roles");
  const [bracketKey, setBracketKey] = useState("all");
  const bracket = BRACKETS.find((b) => b.key === bracketKey);
  const positions = usePositionStats();

  const heroById = (id) => heroes.find((h) => h.id === id);

  const byPosition = useMemo(() => {
    const map = {};
    POSITION_ORDER.forEach((pos) => (map[pos] = []));
    (positions.rows || []).forEach((row) => {
      const bucket = map[row.position];
      if (!bucket) return;
      if (!row.matchCount || row.matchCount < MIN_MATCHES_POSITION) return;
      const hero = heroById(row.heroId);
      if (!hero) return;
      bucket.push({ hero, winRate: row.winCount / row.matchCount, matches: row.matchCount });
    });
    Object.keys(map).forEach((pos) => map[pos].sort((a, b) => b.winRate - a.winRate));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions.rows, heroes]);

  const byRole = useMemo(() => {
    const map = {};
    ROLE_ORDER.forEach((r) => (map[r] = []));
    heroes.forEach((h) => {
      const { picks, wins } = bracketStats(h, bracket);
      if (!picks || picks < bracket.minPicks) return;
      const winRate = wins / picks;
      (h.roles || []).forEach((r) => {
        if (map[r]) map[r].push({ hero: h, winRate, picks });
      });
    });
    Object.keys(map).forEach((r) => map[r].sort((a, b) => b.winRate - a.winRate));
    return map;
  }, [heroes, bracket]);

  return (
    <div style={styles.body}>
      <div style={styles.segment}>
        <button
          style={{ ...styles.segmentBtn, ...(mode === "positions" ? styles.segmentBtnActive : {}) }}
          onClick={() => setMode("positions")}
        >
          Позиции 1–5
        </button>
        <button
          style={{ ...styles.segmentBtn, ...(mode === "roles" ? styles.segmentBtnActive : {}) }}
          onClick={() => setMode("roles")}
        >
          По ролям и рангам
        </button>
      </div>

      {mode === "positions" && (
        <>
          {positions.loading && (
            <div style={styles.roleGrid}>
              {POSITION_ORDER.map((pos) => (
                <div key={pos} style={styles.panel}><SkeletonRows count={5} /></div>
              ))}
            </div>
          )}

          {positions.error && (
            <div style={styles.localeError}>
              <div>{positions.error}</div>
              {positions.tried && (
                <div style={styles.localeTried}>
                  {positions.tried.map((t, i) => <div key={i}>{t}</div>)}
                </div>
              )}
            </div>
          )}

          {!positions.loading && !positions.error && (
            <div style={styles.roleGrid}>
              {POSITION_ORDER.map((pos) => {
                const list = byPosition[pos].slice(0, 5);
                return (
                  <div key={pos} style={styles.panel}>
                    <div style={styles.panelHeader}>
                      <span style={styles.panelTitle}>{POSITION_LABELS[pos]}</span>
                    </div>
                    {list.length === 0 && <div style={styles.emptyState}>Недостаточно данных.</div>}
                    {list.map(({ hero, winRate, matches }, i) => (
                      <div key={hero.id} className="role-row" style={styles.roleRow} onClick={() => onPick(hero.id)}>
                        <span style={styles.roleRank}>{i + 1}</span>
                        <HeroIcon hero={hero} style={styles.matchupIcon} />
                        <span style={styles.matchupName}>{hero.localized_name}</span>
                        <span style={{ ...styles.mutedText, fontSize: 13 }}>
                          {matches > 1000 ? `${Math.round(matches / 1000)}k` : matches}
                        </span>
                        <span style={{ ...styles.rolePct, color: winRate >= 0.5 ? "#35D399" : "#F06B75" }}>{(winRate * 100).toFixed(1).replace(".", ",")}%</span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {mode === "roles" && (
        <>
          <div className="rank-scroll" style={styles.segment}>
            {BRACKETS.map((b) => (
              <button
                key={b.key}
                style={{ ...styles.segmentBtn, ...(bracketKey === b.key ? styles.segmentBtnActive : {}) }}
                onClick={() => setBracketKey(b.key)}
              >
                {b.label}
              </button>
            ))}
          </div>

          {bracketKey === "pro" && <TopBansPanel heroes={heroes} onPick={onPick} />}

          <div style={styles.roleGrid}>
            {ROLE_ORDER.map((role) => {
              const list = byRole[role].slice(0, 5);
              return (
                <div key={role} style={styles.panel}>
                  <div style={styles.panelHeader}>
                    <span style={styles.panelTitle}>{ROLE_RU[role] || role}</span>
                  </div>
                  {list.length === 0 && <div style={styles.emptyState}>Недостаточно данных для этого ранга.</div>}
                  {list.map(({ hero, winRate }, i) => (
                    <div key={hero.id} className="role-row" style={styles.roleRow} onClick={() => onPick(hero.id)}>
                      <span style={styles.roleRank}>{i + 1}</span>
                      <HeroIcon hero={hero} style={styles.matchupIcon} />
                      <span style={styles.matchupName}>{hero.localized_name}</span>
                      <span style={{ ...styles.rolePct, color: winRate >= 0.5 ? "#35D399" : "#F06B75" }}>{(winRate * 100).toFixed(1).replace(".", ",")}%</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function TopBansPanel({ heroes, onPick }) {
  const topBanned = useMemo(() => {
    return [...heroes]
      .filter((h) => h.pro_ban)
      .sort((a, b) => b.pro_ban - a.pro_ban)
      .slice(0, 10);
  }, [heroes]);

  if (topBanned.length === 0) return null;

  return (
    <div style={styles.panel}>
      <div style={styles.panelHeader}>
        <span style={{ ...styles.panelTitle, color: "#F06B75" }}>Топ банов в про-сцене</span>
      </div>
      <div style={styles.banGrid}>
        {topBanned.map((h, i) => (
          <div key={h.id} className="role-row" style={styles.roleRow} onClick={() => onPick(h.id)}>
            <span style={styles.roleRank}>{i + 1}</span>
            <HeroIcon hero={h} style={styles.matchupIcon} />
            <span style={styles.matchupName}>{h.localized_name}</span>
            <span style={{ ...styles.rolePct, color: "#F06B75" }}>{h.pro_ban}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function CounterTableTab({ heroes, selected, selectedId, setSelectedId }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [heroQuery, setHeroQuery] = useState("");
  const [search, setSearch] = useState("");
  const [minGames, setMinGames] = useState(30);
  const [direction, setDirection] = useState("counters");
  const [source, setSource] = useState("public");
  const [refreshKey, setRefreshKey] = useState(0);
  const { data: matchups, loading, error, fellBack, fallbackReason, meta } = useMatchups(selectedId, source, refreshKey);

  const heroById = (id) => heroes.find((h) => h.id === id);

  function refreshMatchups() {
    publicMatchupsCache.delete(selectedId);
    matchupsCache.delete(selectedId);
    matchupsMeta.delete(selectedId);
    try {
      localStorage.removeItem(`dw_stratz_mu_${selectedId}`);
      localStorage.removeItem(`dw_matchups_${selectedId}`);
    } catch {
      // storage unavailable — in-memory reset is enough for this session
    }
    setRefreshKey((k) => k + 1);
  }

  const [stats, setStats] = useState(() => currentStats());
  useEffect(() => { const off = onStats(setStats); loadStats().then(setStats).catch(() => {}); return off; }, []);
  const [pos, setPos] = useState(0);
  const [full, setFull] = useState(false);
  const pro = source === "pro" || fellBack || (meta && meta.source === "pro");
  const mode = pro && direction === "with" ? "counters" : direction;

  /* Винрейт с точки зрения того, о ком строка. Пары с малым числом игр подтягиваем к середине,
     чтобы наверх не попадали случайные совпадения. */
  const rows = useMemo(() => {
    const smooth = pro ? 20 : 150;
    let list;
    if (mode === "with") {
      if (!stats || stats.pro) return [];
      list = heroes.filter((h) => h.id !== selectedId).map((h) => {
        const cell = stats.withRaw(selectedId, h.id);
        const extra = stats.together(selectedId, h.id);
        return { enemy: h, games: cell.games, rate: cell.games ? cell.wins / cell.games : 0, edge: extra, power: 0.5 + extra * 2 };
      }).filter((r) => r.edge > 0.002);
    } else {
      list = (matchups || []).map((m) => {
        const enemy = heroById(m.hero_id);
        const wins = mode === "counters" ? m.games_played - m.wins : m.wins;
        const edge = !pro && stats && !stats.pro ? (mode === "counters" ? stats.vs(m.hero_id, selectedId) : stats.vs(selectedId, m.hero_id)) : null;
        return { enemy, games: m.games_played, rate: m.games_played ? wins / m.games_played : 0, edge, power: (wins + smooth / 2) / (m.games_played + smooth) };
      }).filter((r) => r.enemy && r.power > 0.5);
    }
    list = list.filter((r) => r.games >= minGames && (!pos || roleShare(r.enemy, stats)[pos - 1] >= 0.1));
    const q = normWord(search);
    if (q) list = list.filter((r) => matchHero(heroWords(r.enemy), q) != null);
    return list.sort((x, y) => y.power - x.power);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchups, stats, minGames, mode, search, pos, pro, selectedId, heroes]);

  /* Словами: насколько сильно и почему. Причина считается, а не придумывается. */
  function explain(r) {
    const me = selected.localized_name, x = r.enemy.localized_name;
    if (mode === "with") return { level: r.edge > 0.012 ? 2 : r.edge > 0.006 ? 1 : 0, tag: r.edge > 0.012 ? "Сильная связка" : r.edge > 0.006 ? "Хорошая связка" : "Небольшой плюс", why: `Вместе побеждают на ${pp(r.edge).slice(1)} пункта чаще, чем ожидалось от двух таких героев` };
    const level = r.power >= 0.535 ? 2 : r.power >= 0.515 ? 1 : 0;
    const why = [];
    if (r.edge != null) {
      if (r.edge > 0.006) why.push(mode === "counters" ? `Именно против ${me} он лучше обычного на ${pp(r.edge).slice(1)} пункта` : `Именно против ${x} ${me} лучше обычного на ${pp(r.edge).slice(1)} пункта`);
      else why.push(mode === "counters" ? `Силён против многих, не только против ${me}` : `${x} сейчас слаб против многих`);
    } else why.push(`По ${r.games} про-матчам`);
    const d = (lanePower(r.enemy) - lanePower(selected)) * (mode === "counters" ? 1 : -1);
    if (d >= 1) why.push(mode === "counters" ? "на линии ему легче" : `на линии ${me} легче`);
    else if (d <= -1) why.push(mode === "counters" ? "но на линии ему тяжелее" : `но на линии ${me} тяжелее`);
    return { level, tag: ["Немного мешает", "Заметно мешает", "Сильный контрпик"][level], why: why.join(", ") };
  }

  const filteredHeroList = useMemo(() => {
    const q = heroQuery.trim().toLowerCase();
    if (!q) return heroes;
    return heroes.filter((h) => h.localized_name.toLowerCase().includes(q));
  }, [heroes, heroQuery]);

  const shown = full ? rows : rows.slice(0, 12);
  const color = (level) => (mode === "counters" ? ["#9AA6B3", "#D9AE55", "#F06B75"] : ["#9AA6B3", "#8ED9B8", "#35D399"])[level];
  const pickDirection = (v) => { setDirection(v); setFull(false); };

  return (
    <div style={styles.body}>
      <section className="ct-head">
        <HeroArt key={selected.id} hero={selected} />
        <div>
          <h1 className="pf-num">{selected.localized_name}</h1>
          <p>{!loading && mode === "counters" && rows.length > 0 && !search && !pos ? `Хуже всего ему против ${rows.slice(0, 3).map((r) => r.enemy.localized_name).join(", ")}` : "Кто его контрит, кого контрит он и с кем он хорош"}</p>
        </div>
        <button aria-label="Выбрать героя" style={styles.homeSecondary} onClick={() => setPickerOpen((v) => !v)}>Другой герой</button>
        {pickerOpen && (
          <div className="ct-pick">
            <div style={styles.dropdownSearch}>
              <Search size={16} color="#9AA6B3" />
              <input autoFocus style={styles.dropdownInput} placeholder="Найти героя…" value={heroQuery} onChange={(e) => setHeroQuery(e.target.value)} />
            </div>
            <div style={styles.dropdownList}>
              {filteredHeroList.map((h) => <button key={h.id} className="db-pick" onClick={() => { setSelectedId(h.id); setPickerOpen(false); setHeroQuery(""); setFull(false); }}><HeroIcon hero={h} />{h.localized_name}</button>)}
            </div>
          </div>
        )}
      </section>

      <div className="rank-scroll" style={styles.segment}>
        {[["counters", "Кто его контрит"], ["beaten", "Кого контрит он"], ["with", "С кем хорош"]].filter(([k]) => k !== "with" || !pro).map(([k, label]) => (
          <button key={k} aria-pressed={mode === k} style={{ ...styles.segmentBtn, ...(mode === k ? styles.segmentBtnActive : {}) }} onClick={() => pickDirection(k)}>{label}</button>
        ))}
      </div>

      <div className="pf-filters">
        <label>Позиция
          <select style={styles.filterInput} value={pos} onChange={(e) => setPos(Number(e.target.value))}>
            <option value={0}>Все позиции</option>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{POSITION_NAMES[n]}</option>)}
          </select>
        </label>
        <label>Матчи
          <select style={styles.filterInput} value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="public">Обычные, все ранги</option>
            <option value="pro">Про-сцена</option>
          </select>
        </label>
        <label>Найти в списке
          <input style={styles.filterInput} placeholder="пудж, сф, па…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label>Не меньше {minGames} игр
          <input type="range" min="10" max="500" step="10" value={minGames} onChange={(e) => setMinGames(Number(e.target.value))} style={{ ...styles.slider, height: 44 }} />
        </label>
      </div>

      <section>
        {loading && <SkeletonRows count={6} />}
        {error && <div style={styles.errorBox}>{error}</div>}
        {!loading && !error && rows.length === 0 && <div style={styles.emptyState}>{mode === "with" && !stats ? "Загружаю статистику сочетаний…" : "Никого не нашлось. Понизь порог игр или смени позицию."}</div>}
        {!loading && !error && shown.map((r, i) => {
          const e = explain(r), c = color(e.level);
          return (
            <button className="ct-row" key={r.enemy.id} onClick={() => { setSelectedId(r.enemy.id); setFull(false); window.scrollTo(0, 0); }} aria-label={`Открыть: ${r.enemy.localized_name}`}>
              <span className="pf-num ct-n">{i + 1}</span>
              <HeroIcon hero={r.enemy} />
              <span className="ct-name"><b>{r.enemy.localized_name}</b><small>{r.games.toLocaleString("ru-RU")} {plural(r.games, "игра", "игры", "игр")}</small></span>
              <span className="ct-why"><b style={{ color: c }}>{mode === "beaten" ? ["Немного легче", "Заметно легче", "Удобный соперник"][e.level] : e.tag}</b><small>{e.why}</small></span>
              <span className="ct-val"><b className="pf-num" style={{ color: c }}>{(r.rate * 100).toFixed(1).replace(".", ",")}%</b><i><u style={{ width: `${Math.min(100, Math.max(4, (r.power - 0.5) * 1100))}%`, background: c }} /></i></span>
            </button>
          );
        })}
        {!full && rows.length > shown.length && <button style={{ ...styles.homeSecondary, width: "100%", marginTop: 8 }} onClick={() => setFull(true)}>Показать всех: {rows.length}</button>}
      </section>

      <div style={styles.sourceBar}>
        <span>
          {fellBack ? `Обычные матчи недоступны, показаны данные про-сцены${fallbackReason ? `: ${fallbackReason}` : ""}.`
            : `Процент: как часто ${mode === "counters" ? "этот герой побеждает" : mode === "beaten" ? "побеждает" : "побеждает в паре"} ${selected.localized_name}${meta && meta.scope && !pro ? `, ${meta.scope} всех рангов` : ""}. Длина полосы учитывает число игр. Сила на линии взята из знаний об игре.`}
        </span>
        <button style={styles.sourceRefresh} onClick={refreshMatchups}>Обновить</button>
      </div>
    </div>
  );
}

/* ---------- мои игры на герое ---------- */

const heroGamesCache = new Map();
function loadHeroGames(accountId, heroId) {
  const key = `${accountId}_${heroId}`;
  if (!heroGamesCache.has(key)) {
    const fields = HERO_FIELDS.map((f) => `project=${f}`).join("&");
    const request = rateLimitedFetch(`https://api.opendota.com/api/players/${accountId}/matches?hero_id=${heroId}&significant=0&limit=500&${fields}`)
      .then((r) => { if (!r.ok) throw new Error("network"); return r.json(); })
      .then(prepareMatches);
    heroGamesCache.set(key, request);
    request.catch(() => heroGamesCache.delete(key));
  }
  return heroGamesCache.get(key);
}

// цель «драки» считалась неверно, старые такие цели не показываем
const readGoal = () => { try { const g = JSON.parse(localStorage.getItem("dw_goal") || "null"); return g?.key === "fights" ? null : g; } catch { return null; } };

function MyHeroTab({ heroes, steamId, initialHero, onOpenMatch, onOpenCard }) {
  const mineId = useMemo(() => parseSteamAccountId(steamId || ""), [steamId]);
  const [friendInput, setFriendInput] = useState("");
  const [friendId, setFriendId] = useState(null);
  const accountId = friendId || mineId;
  const { data: player, loading: playerLoading, error: playerError } = usePlayerBundle(accountId, false);
  const [heroId, setHeroId] = useState(initialHero || null);
  const [games, setGames] = useState({ key: null, list: null, error: false });
  const [bench, setBench] = useState({ key: null, data: null });
  const [pos, setPos] = useState(null);
  const [goal, setGoal] = useState(readGoal);
  const [query, setQuery] = useState("");
  const heroById = (id) => heroes.find((h) => h.id === Number(id));
  const hero = heroById(heroId);
  const tier = Math.floor((player?.profile?.rank_tier || 0) / 10);

  const played = useMemo(() => (player?.heroesPlayed || [])
    .map((h) => ({ hero: heroById(h.hero_id), games: h.games, wins: h.win }))
    .filter((x) => x.hero && x.games > 0)
    .sort((a, b) => b.games - a.games),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [player, heroes]);

  const key = accountId && heroId ? `${accountId}_${heroId}` : null;
  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    setGames({ key, list: null, error: false });
    setPos(null);
    loadHeroGames(accountId, heroId)
      .then((list) => { if (!cancelled) setGames({ key, list, error: false }); })
      .catch(() => { if (!cancelled) setGames({ key, list: null, error: true }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  /* Позиции: ручная правка, точные данные матча, потом признаки. Подсказка решает только спорные игры. */
  const [hints, setHints] = useState(() => readStore("dw_role_hint"));
  const [manual, setManual] = useState(() => readStore("dw_pos_manual"));
  const [known, setKnown] = useState(() => readStore(POS_KEY));
  const [check, setCheck] = useState(null);
  const [rowsShown, setRowsShown] = useState(15);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const hint = hints[key] || null;
  const save = (name, value, set) => { set(value); try { localStorage.setItem(name, JSON.stringify(value)); } catch { /* не критично */ } };
  const mineManual = useMemo(() => Object.fromEntries(Object.entries(manual).filter(([k]) => k.startsWith(`${accountId}_`)).map(([k, v]) => [k.slice(String(accountId).length + 1), v])), [manual, accountId]);
  const list = useMemo(() => {
    if (!games.list) return null;
    const guessOf = (m) => {
      const mates = Object.entries(m.heroes || {}).filter(([slot]) => (Number(slot) < 128) === (m.player_slot < 128)).map(([, h]) => heroById(h?.hero_id)).filter(Boolean);
      return mates.length === 5 ? assignPositions(mates, currentStats())[heroId] || null : null;
    };
    return withPositions(games.list, { manual: mineManual, known: (m) => knownPosition(known, m), guessOf, hint });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [games.list, mineManual, known, hint, heroId, heroes]);
  const unsure = (list || []).filter((m) => m.posBy !== "you" && m.posBy !== "match");

  const toCheck = (list || []).filter((m) => (known[m.match_id]?.length >= 61 ? known[m.match_id][0] === "p" && readLocalCache(`dw_hb3_${accountId}_${m.match_id}`, TAG_TTL_MS)?.build === undefined : true)); // старые записи без разменов и сборок тоже проверяем

  async function checkPositions() {
    const queue = [...toCheck].reverse().slice(0, 40);
    let abilities = null;
    for (let i = 0; i < queue.length && alive.current; i += 1) {
      setCheck({ done: i, all: queue.length });
      if (!abilities) { const [catalog, ids] = await Promise.all([getAbilitiesCatalog().catch(() => null), getAbilityIds().catch(() => null)]); abilities = { catalog: ids ? catalog : null, ids }; }
      try {
        const r = await rateLimitedFetch(`https://api.opendota.com/api/matches/${queue[i].match_id}`);
        if (r.ok) {
          const match = await r.json();
          rememberPositions(match);
          await loadMistakes(queue[i], accountId, heroes, abilities, match);
        }
      } catch { /* этот матч останется с прежней позицией */ }
      if (i % 5 === 4 && alive.current) setKnown(readStore(POS_KEY));
    }
    if (alive.current) { setKnown(readStore(POS_KEY)); setCheck(null); }
  }

  const result = useMemo(() => (list ? analyzeHero(list, pos) : null), [list, pos]);
  const counts = useMemo(() => [1, 2, 3, 4, 5].map((n) => [n, (list || []).filter((m) => m.pos === n).length]).filter(([, n]) => n > 0), [list]);
  const unknown = (list || []).filter((m) => !m.pos).length;

  /* Поддержку сравниваем с поддержкой, кора с кором, по возможности на том же ранге. */
  const supports = (result?.list || []).filter((m) => m.pos >= 4).length, cores = (result?.list || []).filter((m) => m.pos && m.pos <= 3).length;
  const role = pos ? (pos >= 4 ? "support" : "core") : supports > cores ? "support" : "core";
  const benchKey = heroId ? `${heroId}_${tier}` : null;
  useEffect(() => {
    if (!heroId || !player) return undefined;
    let cancelled = false;
    const url = (bracket, part) => `https://api.opendota.com/api/benchmarks?hero_id=${heroId}${bracket ? `&bracket=${bracket}` : ""}&role=${part}`;
    const ok = (d) => (Array.isArray(d?.result?.gold_per_min) && d.result.gold_per_min.some((r) => r.value) ? d.result : Promise.reject(new Error("пусто")));
    const load = (part) => (tier ? cachedJson(`dw_bench_${benchKey}_${part}`, url(tier, part)).then(ok).then((table) => ({ table, own: true })) : Promise.reject(new Error("нет ранга")))
      .catch(() => cachedJson(`dw_bench_${heroId}_0_${part}`, url(0, part)).then(ok).then((table) => ({ table, own: false })))
      .catch(() => ({ table: null, own: false }));
    Promise.all([load("core"), load("support")]).then(([core, support]) => { if (!cancelled) setBench({ key: benchKey, core, support }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [benchKey, Boolean(player)]);

  const num = (v, d = 1) => (v == null ? "—" : v.toFixed(d).replace(".", ","));
  const ready = result?.games > 0 && bench.key === benchKey;
  const own = ready ? bench[role].own : false, table = ready ? bench[role].table : null;
  const part = useMemo(() => (list ? analyzeHero(list.filter((m) => (pos ? m.pos === pos : m.pos && (m.pos >= 4) === (role === "support"))), pos) : null), [list, pos, role]);
  const compare = table && part?.games >= 3 ? [
    ["Золото в минуту", percentileOf(table.gold_per_min, part.gpm), num(part.gpm, 0)],
    ["Опыт в минуту", percentileOf(table.xp_per_min, part.xpm), num(part.xpm, 0)],
    ["Крипы в минуту", percentileOf(table.last_hits_per_min, part.farm), num(part.farm)],
    ["Урон по героям", percentileOf(table.hero_damage_per_min, part.damage), num(part.damage, 0)],
    ["Урон по башням", percentileOf(table.tower_damage, part.tower), num(part.tower, 0)],
  ].filter((x) => x[1] != null) : [];
  const [base, setBase] = useState({ id: null });
  useEffect(() => {
    if (!heroId) return undefined;
    let cancelled = false;
    Promise.all([loadBench(heroId, "core"), loadBench(heroId, "support")]).then(([core, support]) => { if (!cancelled) setBase({ id: heroId, core, support }); });
    return () => { cancelled = true; };
  }, [heroId]);
  const grade = useMemo(() => (result?.games > 0 && base.id === heroId ? scoreHero(result.list, base) : null), [result, base, heroId]);
  /* Те же проверки, что в разборе матча и в «Моих ошибках», но по всем проверенным играм на герое. */
  const reports = useMemo(() => (result?.list || []).map((m) => readLocalCache(`dw_hb3_${accountId}_${m.match_id}`, TAG_TTL_MS)).filter(Boolean), [result, known, accountId]);
  const repeated = useMemo(() => habitsOf(reports).repeated, [reports]);
  const [itemNames, setItemNames] = useState(null);
  useEffect(() => { let cancelled = false; getItemsCatalog().then((c) => { if (!cancelled) setItemNames(c.items); }).catch(() => {}); return () => { cancelled = true; }; }, []);
  const builds = useMemo(() => sumBuilds(reports.map((r) => r.build), (key) => itemNames?.[key]?.dname || key.replace(/_/g, " ")), [reports, itemNames]);
  const tone = (v) => (v >= 7 ? "#35D399" : v < 4.5 ? "#F06B75" : "#F1F4F7");

  function saveGoal(next) {
    setGoal(next);
    try { if (next) localStorage.setItem("dw_goal", JSON.stringify(next)); else localStorage.removeItem("dw_goal"); } catch { /* не критично */ }
  }
  const goalHere = goal && goal.account === accountId && goal.hero === heroId ? goal : null;
  const progress = goalHere && games.list ? goalProgress(goalHere, list) : null;

  function openFriend(e) {
    e.preventDefault();
    const id = parseSteamAccountId(friendInput);
    if (!id) { notify("Вставь Steam ID или ссылку steamcommunity.com/profiles/…"); return; }
    setFriendId(id); setHeroId(null);
  }

  const picker = (
    <form onSubmit={openFriend} style={styles.profileForm}>
      <input style={styles.profileInput} placeholder={mineId ? "Steam ID тиммейта" : "Steam ID или ссылка на профиль"} value={friendInput} onChange={(e) => setFriendInput(e.target.value)} />
      <button type="submit" style={{ ...styles.homeCta, marginTop: 0 }}>Показать</button>
      {friendId && mineId && <button type="button" style={styles.tourGo} onClick={() => { setFriendId(null); setHeroId(null); }}>Вернуться к себе</button>}
      {!mineId && <a href="/api/steam-login" style={styles.steamLoginBtn}>Войти через Steam</a>}
    </form>
  );

  if (!accountId) {
    return (
      <div style={styles.body}>
        <h1 className="pf-num" style={{ margin: 0, fontSize: "clamp(40px, 9vw, 64px)" }}>Мои игры на герое</h1>
        <p style={{ margin: 0, maxWidth: 620, lineHeight: 1.5 }}>Сайт разберёт все твои матчи на выбранном герое по позициям и найдёт, что мешает побеждать. Войди через Steam или вставь Steam ID.</p>
        {picker}
      </div>
    );
  }

  if (!hero) {
    const q = normWord(query);
    const list = q ? played.filter((x) => matchHero(heroWords(x.hero), q) != null) : played;
    return (
      <div style={styles.body}>
        <h1 className="pf-num" style={{ margin: 0, fontSize: "clamp(40px, 9vw, 64px)" }}>{friendId ? player?.profile?.profile?.personaname || "Тиммейт" : "Мои игры на герое"}</h1>
        {picker}
        <div style={styles.searchWrap}><Search size={18} color="#9AA6B3" /><input style={styles.searchInput} placeholder="Найти героя: пудж, сф, па…" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <div>
          {playerLoading && <SkeletonRows count={6} />}
          {playerError && <div style={styles.emptyState}>{playerError}</div>}
          {player && list.length === 0 && <div style={styles.emptyState}>Игр на этом герое не нашлось.</div>}
          {list.slice(0, 40).map((x) => <WinRow key={x.hero.id} label={x.hero.localized_name} games={x.games} wins={x.wins} lead={<HeroIcon hero={x.hero} />} onClick={() => { setHeroId(x.hero.id); window.scrollTo(0, 0); }} />)}
        </div>
      </div>
    );
  }

  const farmRank = result?.games >= 10 && pos != null && pos <= 3 && table ? percentileOf(table.last_hits_per_min, result.farm) : null;
  const problems = [...(result?.problems || []), farmProblem(result?.farm, farmRank, own)].filter(Boolean).sort((a, b) => b.gap - a.gap);
  const main = problems[0];
  const heroRows = (rows) => rows.map((r) => { const h = heroById(r.id); return h ? <WinRow key={r.id} label={h.localized_name} games={r.games} wins={r.wins} lead={<HeroIcon hero={h} style={{ width: 57, height: 32 }} />} onClick={() => onOpenCard(h.id)} /> : null; });

  return (
    <div style={styles.body}>
      <button style={{ ...styles.tourGo, alignSelf: "flex-start" }} onClick={() => setHeroId(null)}>← Другой герой</button>
      <div className="hc-top" style={{ margin: 0 }}>
        <div className="hc-art"><HeroArt key={hero.id} hero={hero} /></div>
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <h1 className="pf-num hc-name">{hero.localized_name}</h1>
          {friendId && <div style={{ color: "#9AA6B3" }}>{player?.profile?.profile?.personaname || "Тиммейт"}</div>}
          {result?.games > 0 && (
            <>
              <div className="pf-num hc-wr" style={{ color: result.rate >= 0.5 ? "#35D399" : "#F06B75" }}>{Math.round(result.rate * 100)}%</div>
              <div>побед за {gamesWord(result.games)}{pos ? ` на позиции ${pos}` : ""}</div>
            </>
          )}
        </div>
        {grade && <div className="md-score hx pf-num" title="Средняя оценка DraftHex из 10" style={{ background: tone(grade.score) }}>{num(grade.score)}</div>}
      </div>

      {!games.list && !games.error && <SkeletonRows count={6} />}
      {games.error && <div style={styles.emptyState}>Матчи не загрузились. Проверь, открыта ли история матчей в настройках Доты, и попробуй ещё раз.</div>}
      {games.list && games.list.length === 0 && <div style={styles.emptyState}>Матчей на этом герое нет или история закрыта в настройках Доты.</div>}

      {result?.games > 0 && (
        <>
          <div className="rank-scroll" style={styles.segment}>
            {[[null, games.list.length], ...counts].map(([n, c]) => (
              <button key={n || "all"} aria-pressed={pos === n} style={{ ...styles.segmentBtn, ...(pos === n ? styles.segmentBtnActive : {}) }} onClick={() => setPos(n)}>{n ? POSITION_NAMES[n] : "Все"} {c}</button>
            ))}
          </div>
          <section className="ps">
            <b>Как ты чаще играешь на {hero.localized_name}?</b>
            <div className="rank-scroll" style={styles.segment}>
              {[[null, "Определить самому"], ["core", "Кор"], ["support", "Поддержка"]].map(([v, label]) => (
                <button key={label} aria-pressed={hint === v} style={{ ...styles.segmentBtn, ...(hint === v ? styles.segmentBtnActive : {}) }} onClick={() => { save("dw_role_hint", { ...hints, [key]: v }, setHints); setPos(null); }}>{label}</button>
              ))}
            </div>
            <p>{unsure.length === 0 ? "Позиции всех игр проверены." : <>Точно известна позиция в {games.list.length - unsure.length} из {games.list.length} игр, в остальных сайт судит по вардам, фарму и составу{unknown > 0 ? `, а ${unknown} пока непонятны` : ""}. Ошибку можно исправить в списке последних игр внизу.</>}</p>
            {check ? <p role="status">Проверяю матчи: {check.done} из {check.all}</p>
              : toCheck.length > 0 && <button style={styles.tourGo} onClick={checkPositions}>Проверить {Math.min(40, toCheck.length)} {plural(Math.min(40, toCheck.length), "матч", "матча", "матчей")} точно</button>}
          </section>

          <div className="pf-totals">
            <div><div className="pf-num">{num(result.kda)}</div><span>KDA</span></div>
            <div><div className="pf-num">{num(result.deaths)}</div><span>смертей за игру</span></div>
            <div><div className="pf-num">{num(result.gpm, 0)}</div><span>золота в минуту</span></div>
            {result.support && result.wards != null ? <div><div className="pf-num">{num(result.wards)}</div><span>вардов за игру</span></div> : <div><div className="pf-num">{num(result.farm)}</div><span>крипов в минуту</span></div>}
          </div>

          {grade && (
            <section style={styles.panel}>
              <h2 className="pf-h">Оценка игры на {hero.localized_name}: {num(grade.score)} из 10</h2>
              {grade.parts.map(([label, v]) => (
                <div className="mh-cmp" key={label}>
                  <span>{label}</span>
                  <div><i style={{ width: `${v * 100}%`, background: v >= 0.6 ? "#35D399" : v >= 0.4 ? "#D9AE55" : "#F06B75" }} /></div>
                  <em className="pf-num">{num(v * 10)}</em>
                </div>
              ))}
              <div className="pf-totals" style={{ marginTop: 18 }}>
                {grade.recent != null && <div><div className="pf-num" style={{ color: tone(grade.recent) }}>{num(grade.recent)}</div><span>последние 10 игр, раньше {num(grade.before)}</span></div>}
                {grade.won != null && <div><div className="pf-num">{num(grade.won)}</div><span>в победах</span></div>}
                {grade.lost != null && <div><div className="pf-num">{num(grade.lost)}</div><span>в поражениях</span></div>}
              </div>
              <p className="pf-note">Формула та же, что в разборе матча, здесь среднее по {grade.games} {plural(grade.games, "игре", "играм", "играм")}: кор {grade.games - grade.supports}, поддержка {grade.supports}. Сравнение с другими игроками на этом герое в той же роли. {grade.full < grade.games ? `Участие в убийствах и удачные размены видны только в проверенных играх, их ${grade.full}: проверь остальные, и оценка станет точнее.` : "Все игры проверены."}</p>
            </section>
          )}

          <section className="mh-main">
            {goalHere && progress ? (
              <>
                <h2 className="pf-h">Твоя цель</h2>
                <p className="mh-big">{progress.text[0].toUpperCase() + progress.text.slice(1)}</p>
                <div className="mh-dots" role="img" aria-label={`Выполнено ${progress.done} из ${progress.played} сыгранных`}>
                  {[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ background: progress.results[i] == null ? "#2A3744" : progress.results[i] ? "#35D399" : "#F06B75" }} />)}
                </div>
                <p>{progress.played === 0 ? "Сыграй на этом герое, и здесь появится результат." : progress.played < 5 ? `Сыграно ${progress.played} из 5, цель выполнена ${progress.done} раз.` : progress.done >= 4 ? "Получилось! Закрепи и бери следующую цель." : `Выполнено ${progress.done} из 5. Попробуй ещё пять игр с этой же целью.`}</p>
                <button style={styles.tourGo} onClick={() => saveGoal(null)}>{progress.played >= 5 ? "Выбрать новую цель" : "Убрать цель"}</button>
              </>
            ) : main ? (
              <>
                <h2 className="pf-h">Чини это первым: {main.title.toLowerCase()}</h2>
                <p className="mh-big">{main.text}</p>
                <p>{main.action}</p>
                <Lesson id={main.key} />
                {accountId === mineId && (
                  <button style={{ ...styles.homeCta, marginTop: 6 }} onClick={() => saveGoal({ account: accountId, hero: heroId, pos, key: main.key, target: main.target, since: Math.floor(Date.now() / 1000) })}>Взять целью на 5 игр</button>
                )}
              </>
            ) : (
              <>
                <h2 className="pf-h">Явной ошибки не видно</h2>
                <p>{result.games < 10 ? `Для выводов нужно хотя бы 10 игр${pos ? " на этой позиции" : ""}, пока их ${result.games}.` : `Смерти и линия в норме.${pos ? "" : " Выбери позицию, тогда сайт проверит и фарм."} Смотри трудных врагов ниже и разбирай отдельные матчи.`}</p>
              </>
            )}
          </section>

          {builds && (
            <section style={styles.panel}>
              <h2 className="pf-h">Сборки на {hero.localized_name}: {oneDigit(builds.score)} из 10</h2>
              <BuildBars parts={builds.parts} />
              <div style={{ marginTop: 14 }}>
                {builds.items.map((x) => {
                  const w = whenWord(x);
                  return (
                    <div className="bl-row" key={x.key}>
                      <img src={itemPic(x.key)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
                      <div><b>{x.name}</b><span>{[`в ${x.games} из ${builds.games} игр`, x.minute && `обычно к ${x.minute}-й минуте`].filter(Boolean).join(", ")}</span></div>
                      <div><b className="pf-num">{x.clock}</b>{w && <span style={{ color: w[1] }}>{w[0]}</span>}</div>
                    </div>
                  );
                })}
              </div>
              <p className="pf-note" style={{ marginTop: 12 }}>Среднее по {builds.games} {plural(builds.games, "проверенной игре", "проверенным играм", "проверенным играм")} с разобранным реплеем, формула та же, что во вкладке «Сборка» матча. Время справа: в среднем у тебя.</p>
            </section>
          )}

          <ProPanel hero={hero} pos={pos || null} />

          {repeated.length > 0 && (
            <section style={styles.panel}>
              <h2 className="pf-h">Что повторяется в матчах</h2>
              {repeated.slice(0, 4).map((r) => (
                <div className="hb-row" key={r.key}>
                  <h3>{MISTAKES[r.key].title}<span className="pf-num">{r.hits} из {r.known}</span></h3>
                  <p style={{ margin: "0 0 10px", color: "#9AA6B3" }}>{MISTAKES[r.key].rule}</p>
                  <Lesson id={r.key} />
                </div>
              ))}
            </section>
          )}

          {problems.length > 1 && (
            <section style={styles.panel}>
              <h2 className="pf-h">Что ещё мешает</h2>
              {problems.slice(1, 4).map((x) => <div className="pf-issue" key={x.key}><strong style={{ marginTop: 0, fontSize: 17 }}>{x.title}</strong><p style={{ fontSize: 15 }}>{x.text}</p><p style={{ fontSize: 15, color: "#F1F4F7" }}>{x.action}</p><Lesson id={x.key} /></div>)}
            </section>
          )}

          {result.trend && (
            <section style={styles.panel}>
              <h2 className="pf-h">Растёшь ли ты</h2>
              <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5 }}>
                Последние 10 игр: <b style={{ color: result.trend.now >= result.trend.before ? "#35D399" : "#F06B75" }}>{Math.round(result.trend.now * 100)}%</b> побед и {num(result.trend.deathsNow)} смерти. Раньше: {Math.round(result.trend.before * 100)}% и {num(result.trend.deathsBefore)}. Десять игр легко качает удача, смотри прежде всего на смерти.
              </p>
            </section>
          )}

          {compare.length > 0 && (
            <section style={styles.panel}>
              <h2 className="pf-h">Против других на {hero.localized_name}</h2>
              {!pos && <p className="pf-note" style={{ marginTop: -6 }}>Только игры {role === "support" ? "на поддержке" : "на коре"}: {part.games}.</p>}
              {compare.map(([label, p, value]) => (
                <div className="mh-cmp" key={label}>
                  <span>{label}<b>{value}</b></span>
                  <div><i style={{ width: `${p * 100}%`, background: p >= 0.6 ? "#35D399" : p >= 0.35 ? "#D9AE55" : "#F06B75" }} /></div>
                  <em className="pf-num">{Math.round(p * 100)}%</em>
                </div>
              ))}
              <p className="pf-note">Процент показывает, сколько {own ? "игроков твоего ранга" : "игроков всех рангов"}{role === "support" ? " на поддержке" : role === "core" ? " на коре" : ""} ты обгоняешь.</p>
            </section>
          )}

          <div className="pf-cols" style={{ borderTop: 0, paddingTop: 0 }}>
            {result.hard.length > 0 && <section style={styles.panel}><h2 className="pf-h">Трудные враги</h2>{heroRows(result.hard)}</section>}
            {result.easy.length > 0 && <section style={styles.panel}><h2 className="pf-h">Удобные враги</h2>{heroRows(result.easy)}</section>}
            {result.partners.length > 0 && <section style={styles.panel}><h2 className="pf-h">Лучшие союзники</h2>{heroRows(result.partners)}</section>}
            {result.byLength.length > 0 && <section style={styles.panel}><h2 className="pf-h">Длина игры</h2>{result.byLength.map((x) => <WinRow key={x.label} {...x} />)}</section>}
          </div>

          <section style={styles.panel}>
            <h2 className="pf-h">Последние игры</h2>
            {[...result.list].reverse().slice(0, rowsShown).map((m) => (
              <div className="ps-row" key={m.match_id}><button className="pf-row pf-match" onClick={() => onOpenMatch(String(m.match_id))}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ color: m.won ? "#35D399" : "#F06B75" }}>{m.won ? "Победа" : "Поражение"}</b>
                  <span style={{ display: "block", fontSize: 14, color: "#9AA6B3" }}>{new Date(m.start_time * 1000).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}<br />{Math.round(m.duration / 60)} мин</span>
                </span>
                <span className="pf-num" style={{ fontSize: 24, whiteSpace: "nowrap" }}>{m.kills} / {m.deaths} / {m.assists}</span>
              </button>
                <select aria-label="Позиция в этой игре" value={m.pos || ""} style={m.posBy === "you" ? { color: "#35D399" } : undefined}
                  onChange={(e) => { const next = { ...manual }; if (e.target.value) next[`${accountId}_${m.match_id}`] = Number(e.target.value); else delete next[`${accountId}_${m.match_id}`]; save("dw_pos_manual", next, setManual); }}>
                  <option value="">{m.posBy === "you" ? "Сбросить" : "Позиция?"}</option>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{POSITION_NAMES[n]}</option>)}
                </select>
              </div>
            ))}
            {result.list.length > rowsShown && <button style={{ ...styles.homeSecondary, width: "100%", marginTop: 8 }} onClick={() => setRowsShown(rowsShown + 30)}>Показать ещё</button>}
          </section>
          <p className="pf-note">Ошибкой считается то, что повторяется хотя бы в каждой третьей игре. Границы выбраны правилами сайта, фарм сравнивается с другими игроками на этом герое. Позиция берётся из разбора матча, а если его нет, угадывается по вардам, фарму, линии и составу команды.</p>
        </>
      )}
    </div>
  );
}

/* ---------- учёба на своих матчах ---------- */

/* Урок раскрывается под найденной ошибкой. */
function Lesson({ id }) {
  const x = LESSONS[id];
  if (!x) return null;
  return (
    <details className="ls">
      <summary>{x.title}</summary>
      <p>{x.why}</p>
      <h4>В следующей игре</h4>
      <ol>{x.how.map((t) => <li key={t}>{t}</li>)}</ol>
      <h4>Тренировка</h4>
      <p>{x.drill}</p>
      <h4>Получилось, если</h4>
      <p>{x.check}</p>
      <p className="pf-note">Урок составлен по общим правилам игры и не знает деталей твоего матча.</p>
    </details>
  );
}

const MISTAKES = {
  deaths: { title: "Слишком много смертей", rule: "Смерть чаще, чем раз в пять минут, для поддержки раз в четыре." },
  fights: { title: "Мало участия в драках", rule: "Меньше 40% убийств команды прошли с тобой, для керри меньше 30%." },
  farm: { title: "Мало крипов", rule: "Кор добил меньше крипов, чем в 70% других игр на этом герое." },
  first: { title: "Умираешь первым в драке", rule: "Две драки и больше, где ты погиб первым и размен не окупился." },
  absent: { title: "Драки проиграны без тебя", rule: "Две проигранные драки и больше, где тебя не было." },
  skills: { title: "Способности не нажаты", rule: "Три способности и больше остались неиспользованными в драках. Часть могла быть на перезарядке." },
  bkb: { title: "BKB не нажат перед смертью", rule: "Предмет был, а в драке со смертью его не нажали." },
  solo: { title: "Ловят в одиночку", rule: "Четыре смерти и больше вне больших драк." },
  early: { title: "Смерти на линии", rule: "Две смерти и больше до десятой минуты." },
  lane: { title: "Слабая линия", rule: "Кор забрал меньше половины золота линии." },
  wards: { title: "Мало вардов", rule: "Поддержка ставит меньше одного варда за четыре минуты." },
  throw: { title: "Отданные перевесы", rule: "Команда вела на 8 тысяч золота и больше и проиграла." },
};

const HABIT_GAMES = 20;

/* Сводка по одному матчу. Весь матч весит много, поэтому храним только выводы. */
async function loadMistakes(row, accountId, heroes, abilities, given = null) {
  const key = `dw_hb3_${accountId}_${row.match_id}`;
  const saved = readLocalCache(key, TAG_TTL_MS);
  if (!given && saved && (saved.parsed || readLocalCache(key, 30 * 60 * 1000))) return saved;
  const known = matchDetailCache.has(String(row.match_id));
  const match = given || await fetchMatchDetail(row.match_id);
  if (!known) matchDetailCache.delete(String(row.match_id));
  const i = (match.players || []).findIndex((p) => String(p.account_id) === String(accountId) || p.player_slot === row.player_slot);
  if (i < 0 || !(match.duration > 600)) return null;
  const heroById = (id) => heroes.find((h) => h.id === id);
  const { raw } = buildSteps(match, i, heroById, abilities.catalog, abilities.ids);
  const result = matchMistakes(match, i, positionsOf(match)[i], raw, heroById(match.players[i].hero_id)?.name);
  if (Array.isArray(match.players[i].purchase_log)) { try { result.build = shortBuild(await loadBuild(match, i, heroById)); } catch { /* сборку посчитаем в другой раз */ } }
  else result.build = null;
  // без справочника способностей проверка кнопок неполная, такой вывод не запоминаем
  if (abilities.catalog) writeLocalCache(key, result);
  else delete result.checks.skills;
  return result;
}

function NeedSteam({ title, text }) {
  return (
    <div style={styles.body}>
      <h1 className="pf-num" style={{ margin: 0, fontSize: "clamp(40px, 9vw, 64px)" }}>{title}</h1>
      <p style={{ margin: 0, maxWidth: 620, lineHeight: 1.5 }}>{text}</p>
      <div style={styles.profileForm}><a href="/api/steam-login" style={styles.steamLoginBtn}>Войти через Steam</a></div>
    </div>
  );
}

function HabitsTab({ heroes, steamId, onOpenMatch }) {
  const accountId = useMemo(() => parseSteamAccountId(steamId || ""), [steamId]);
  const [state, setState] = useState({ list: [], total: 0, seen: 0, failed: 0, error: null });
  const [run, setRun] = useState(0);
  const heroById = (id) => heroes.find((h) => h.id === id);

  useEffect(() => {
    if (!accountId) return undefined;
    let cancelled = false;
    setState({ list: [], total: 0, seen: 0, failed: 0, error: null });
    (async () => {
      let rows;
      try { rows = await fetchMatchList(accountId, HABIT_GAMES); } catch {
        if (!cancelled) setState((x) => ({ ...x, error: "Матчи не загрузились. Проверь, открыта ли история матчей в настройках Доты." }));
        return;
      }
      if (cancelled) return;
      if (!rows.length) { setState((x) => ({ ...x, error: "Матчей не нашлось. Проверь, открыта ли история матчей в настройках Доты." })); return; }
      setState((x) => ({ ...x, total: rows.length }));
      const [catalog, ids] = await Promise.all([getAbilitiesCatalog().catch(() => null), getAbilityIds().catch(() => null)]);
      let cursor = 0;
      const worker = async () => {
        while (cursor < rows.length && !cancelled) {
          const row = rows[cursor++];
          let result = null, failed = 0;
          try { result = await loadMistakes(row, accountId, heroes, { catalog: ids ? catalog : null, ids }); } catch { failed = 1; }
          if (!cancelled) setState((x) => ({ ...x, seen: x.seen + 1, failed: x.failed + failed, list: result ? [...x.list, result] : x.list }));
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, run]);


  const { repeated, rare, good } = habitsOf(state.list);
  const done = state.total > 0 && state.seen >= state.total;
  const raw = state.list.filter((m) => !m.parsed);
  const wins = state.list.filter((m) => m.won).length;

  /* Свежие матчи сайт отправляет на разбор сам; реплеи старше двух недель уже удалены. */
  const fresh = raw.filter((m) => m.start > Date.now() / 1000 - 13 * 86400);
  const askedCount = useAskedCount(fresh.map((m) => m.id));
  if (!accountId) return <NeedSteam title="Мои ошибки" text="Сайт посмотрит твои последние 20 матчей и покажет ошибки, которые повторяются. Одна плохая игра ничего не значит, а привычка видна сразу." />;
  function refreshRaw() {
    raw.forEach((m) => { try { localStorage.removeItem(`dw_hb3_${accountId}_${m.id}`); } catch { /* не критично */ } });
    setRun((n) => n + 1);
  }

  const Strip = ({ row }) => (
    <div className="hb-strip" aria-label={`Ошибка в ${row.hits} из ${row.known}`}>
      {[...row.list].reverse().map((m) => (
        <button key={m.id} className={m.hit ? "hit" : ""} onClick={() => onOpenMatch(String(m.id))}
          title={`${heroById(m.hero)?.localized_name || "Матч"}, ${m.won ? "победа" : "поражение"}${m.at.length ? `, ${m.at.map(fmtClock).join(", ")}` : ""}`}
          aria-label={`${heroById(m.hero)?.localized_name || "Матч"}, ${m.won ? "победа" : "поражение"}, ${m.hit ? "ошибка была" : "без ошибки"}`}>
          <HeroIcon hero={heroById(m.hero)} />
        </button>
      ))}
    </div>
  );
  const main = repeated[0];
  const block = (r) => (
    <>
      <p style={{ margin: "0 0 10px" }}>
        {MISTAKES[r.key].rule} В {r.hits} из {r.known} {plural(r.known, "матча", "матчей", "матчей")}{r.losses ? `, ${r.losses === r.hits ? "все" : `из них ${r.losses}`} проиграны` : ", но все выиграны"}.
        {r.trend && Math.abs(r.trend.delta) >= 0.25 ? <b style={{ color: r.trend.delta < 0 ? "#35D399" : "#F06B75" }}> {r.trend.delta < 0 ? "Становится реже" : "Становится чаще"}: {r.trend.now} из последних 5.</b> : null}
      </p>
      <Strip row={r} />
      <Lesson id={r.key} />
    </>
  );

  return (
    <div style={styles.body}>
      <div>
        <h1 className="pf-num" style={{ margin: "0 0 8px", fontSize: "clamp(40px, 9vw, 64px)" }}>Мои ошибки</h1>
        {state.total > 0 && <p style={{ margin: 0 }}>{done ? `${gamesWord(state.list.length)}, ${wins} ${plural(wins, "победа", "победы", "побед")}.` : `Смотрю матчи: ${state.seen} из ${state.total}`}</p>}
        {!done && state.total > 0 && <div className="hb-load"><i style={{ width: `${(state.seen / state.total) * 100}%` }} /></div>}
      </div>
      {state.error && <div style={styles.emptyState}>{state.error} <button style={styles.tourGo} onClick={() => setRun((n) => n + 1)}>Попробовать ещё раз</button></div>}
      {!state.error && !done && <SkeletonRows count={5} />}

      {done && (
        <>
          {raw.length > 0 && (
            <div className="hb-ask">
              <p>
                {raw.length} из {state.list.length} {plural(state.list.length, "матча", "матчей", "матчей")} без разбора реплея. В них видны только смерти, фарм и участие в убийствах.
                {fresh.length > 0 ? ` Свежие сайт отправляет на разбор сам: ${askedCount} из ${fresh.length} уже в очереди. Обычно готово за 5–15 минут.` : " Реплеи старше двух недель уже удалены."}
              </p>
              {fresh.length > 0 && <button style={styles.tourGo} onClick={refreshRaw}>Обновить</button>}
            </div>
          )}

          <section className="mh-main">
            {main ? (
              <>
                <h2 className="pf-h">Главная привычка: {MISTAKES[main.key].title.toLowerCase()}</h2>
                {block(main)}
              </>
            ) : (
              <>
                <h2 className="pf-h">Повторяющихся ошибок не видно</h2>
                <p>{state.list.length < 5 ? "Матчей пока мало для выводов." : "Ни одна проверка не сработала хотя бы в каждом третьем матче."}</p>
              </>
            )}
          </section>

          {repeated.length > 1 && (
            <section style={styles.panel}>
              <h2 className="pf-h">Тоже повторяется</h2>
              {repeated.slice(1).map((r) => <div className="hb-row" key={r.key}><h3>{MISTAKES[r.key].title}<span className="pf-num">{r.hits} из {r.known}</span></h3>{block(r)}</div>)}
            </section>
          )}

          {rare.length > 0 && (
            <section style={styles.panel}>
              <h2 className="pf-h">Бывает иногда</h2>
              {rare.map((r) => <div className="hb-small" key={r.key}><span>{MISTAKES[r.key].title}</span><b className="pf-num">{r.hits} из {r.known}</b></div>)}
            </section>
          )}

          {good.length > 0 && (
            <section style={styles.panel}>
              <h2 className="pf-h">С этим порядок</h2>
              <p style={{ margin: 0, lineHeight: 1.5 }}>Почти не встречается: {good.map((k) => MISTAKES[k].title.toLowerCase()).join(", ")}.</p>
            </section>
          )}
          <p className="pf-note">Каждый квадрат это матч, свежие справа. Красная полоса значит, что ошибка была. Нажми, чтобы открыть разбор. Границы ошибок выбраны правилами сайта, а не официальной статистикой.{state.failed ? ` Не загрузилось матчей: ${state.failed}.` : ""}</p>
        </>
      )}
    </div>
  );
}

/* ---------- отчёт по пати ---------- */

const partyCache = new Map();
function loadShared(playerId, withId) {
  const key = `${playerId}_${withId}`;
  if (!partyCache.has(key)) {
    const request = rateLimitedFetch(`https://api.opendota.com/api/players/${playerId}/matches?included_account_id=${withId}&significant=0&limit=300&${HERO_FIELDS.filter((f) => f !== "heroes").map((f) => `project=${f}`).join("&")}`)
      .then((r) => { if (!r.ok) throw new Error("network"); return r.json(); })
      .then(prepareMatches);
    partyCache.set(key, request);
    request.catch(() => partyCache.delete(key));
  }
  return partyCache.get(key);
}

const PARTY_MAX = 4;

function PartyTab({ heroes, steamId }) {
  const accountId = useMemo(() => parseSteamAccountId(steamId || ""), [steamId]);
  const { data: player, loading, error } = usePlayerBundle(accountId, false);
  const [friends, setFriends] = useState([]);
  const [input, setInput] = useState("");
  const [state, setState] = useState({ key: null, report: null, error: false });
  const heroById = (id) => heroes.find((h) => h.id === Number(id));
  const myName = player?.profile?.profile?.personaname || "Ты";
  const peers = useMemo(() => (player?.peers || []).filter((p) => p.games >= 5 && p.personaname).sort((a, b) => b.games - a.games).slice(0, 12), [player]);
  const key = friends.map((f) => f.id).join(",");

  function toggle(friend) {
    setFriends((list) => {
      if (list.some((f) => f.id === friend.id)) return list.filter((f) => f.id !== friend.id);
      if (list.length >= PARTY_MAX) { notify("В пати не больше пяти человек вместе с тобой"); return list; }
      return [...list, friend];
    });
  }
  async function addById(e) {
    e.preventDefault();
    const id = parseSteamAccountId(input);
    if (!id || id === accountId) { notify("Вставь Steam ID тиммейта или ссылку steamcommunity.com/profiles/…"); return; }
    setInput("");
    if (friends.some((f) => f.id === id)) return;
    let name = `Игрок ${id}`;
    try { const r = await rateLimitedFetch(`https://api.opendota.com/api/players/${id}`); const d = await r.json(); name = d?.profile?.personaname || name; } catch { /* останется номер */ }
    toggle({ id, name });
  }

  useEffect(() => {
    if (!accountId || !friends.length) return undefined;
    let cancelled = false;
    setState({ key, report: null, error: false });
    (async () => {
      const mine = new Map(), rest = [];
      for (const f of friends) {
        const [a, b] = await Promise.all([loadShared(accountId, f.id), loadShared(f.id, accountId)]);
        a.forEach((m) => mine.set(m.match_id, m));
        rest.push({ ...f, matches: b });
      }
      const matches = [...mine.values()].sort((a, b) => a.start_time - b.start_time);
      if (!cancelled) setState({ key, report: partyReport([{ id: accountId, name: myName, matches }, ...rest]), error: false });
    })().catch(() => { if (!cancelled) setState({ key, report: null, error: true }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, key]);

  if (!accountId) return <NeedSteam title="Отчёт по пати" text="Выбери друзей, с которыми играешь. Сайт покажет, в каком составе вы побеждаете чаще и что чинить каждому." />;

  const r = state.key === key && friends.length ? state.report : null;
  const base = r?.games ? r.wins / r.games : 0;
  const most = r && r.people.filter((p) => p.games >= 10 && p.deaths != null).sort((a, b) => b.deaths - a.deaths);
  return (
    <div style={styles.body}>
      <div>
        <h1 className="pf-num" style={{ margin: "0 0 8px", fontSize: "clamp(40px, 9vw, 64px)" }}>Отчёт по пати</h1>
        <p style={{ margin: 0 }}>Отметь до четырёх друзей, с которыми играешь.</p>
      </div>
      {error && <div style={styles.emptyState}>{error}</div>}
      {loading && <SkeletonRows count={3} />}
      <div className="pt-pick">
        {peers.map((p) => { const on = friends.some((f) => f.id === String(p.account_id)); return (
          <button key={p.account_id} aria-pressed={on} onClick={() => toggle({ id: String(p.account_id), name: p.personaname })}>
            {p.avatar && <img src={p.avatar} alt="" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />}<span>{p.personaname}<small>{gamesWord(p.games)}</small></span>
          </button>); })}
        {friends.filter((f) => !peers.some((p) => String(p.account_id) === f.id)).map((f) => <button key={f.id} aria-pressed onClick={() => toggle(f)}><span>{f.name}<small>убрать</small></span></button>)}
      </div>
      <form onSubmit={addById} style={styles.profileForm}>
        <input style={styles.profileInput} placeholder="Или Steam ID тиммейта" value={input} onChange={(e) => setInput(e.target.value)} />
        <button type="submit" style={styles.tourGo}>Добавить</button>
      </form>

      {friends.length > 0 && !r && !state.error && <SkeletonRows count={5} />}
      {state.error && <div style={styles.emptyState}>Общие матчи не загрузились. У кого-то может быть закрыта история матчей.</div>}
      {r && r.games === 0 && <div style={styles.emptyState}>Общих матчей в одной команде не нашлось.</div>}

      {r?.games > 0 && (
        <>
          <div>
            <div className="pf-num hc-wr" style={{ color: base >= 0.5 ? "#35D399" : "#F06B75" }}>{Math.round(base * 100)}%</div>
            <div>побед за {gamesWord(r.games)} с этими друзьями</div>
          </div>

          {r.sizes.length > 1 && (
            <section style={styles.panel}>
              <h2 className="pf-h">Сколько вас в пати</h2>
              {r.sizes.map((x) => <WinRow key={x.size} label={`${["", "", "Вдвоём", "Втроём", "Вчетвером", "Впятером"][x.size]}`} games={x.games} wins={x.wins} />)}
              <p className="pf-note" style={{ marginTop: 8 }}>Считаются только отмеченные друзья.</p>
            </section>
          )}

          {r.pairs.length > 1 && (
            <section style={styles.panel}>
              <h2 className="pf-h">Кто с кем побеждает</h2>
              {r.pairs.map((x) => <WinRow key={`${x.a.id}_${x.b.id}`} label={`${x.a.name} и ${x.b.name}`} games={x.games} wins={x.wins} />)}
            </section>
          )}

          <section style={styles.panel}>
            <h2 className="pf-h">Что чинить каждому</h2>
            {r.people.map((p) => (
              <article className="pt-man" key={p.id}>
                <h3>{p.name}{p.me ? " (ты)" : ""}<span>{gamesWord(p.games)}</span></h3>
                {p.games > 0 && (
                  <>
                    <p className="pt-line">
                      KDA <b>{p.kda.toFixed(1).replace(".", ",")}</b>, смертей за игру <b>{p.deaths.toFixed(1).replace(".", ",")}</b>{p.positions[0] ? <>, чаще всего <b>{POSITION_NAMES[p.positions[0].id].toLowerCase()}</b></> : null}
                    </p>
                    {p.problem ? <><p><b>{p.problem.title}.</b> {p.problem.text}</p><Lesson id={p.problem.key} /></>
                      : most.length > 1 && most[0].id === p.id && most[0].deaths - most[most.length - 1].deaths >= 1
                        ? <><p>Умирает чаще всех в пати, хотя и в пределах нормы. Начать стоит отсюда.</p><Lesson id="deaths" /></>
                        : <p>{p.games < 10 ? "Для вывода нужно хотя бы 10 общих игр." : "Повторяющихся ошибок не видно."}</p>}
                    {p.best.length > 0 && <div className="pt-best"><span>Лучше всего с вами</span>{p.best.map((h) => <i key={h.id}><HeroIcon hero={heroById(h.id)} />{h.wins} из {h.games}</i>)}</div>}
                  </>
                )}
              </article>
            ))}
          </section>

          {r.duos.length > 0 && (
            <section style={styles.panel}>
              <h2 className="pf-h">Удачные связки</h2>
              {r.duos.map((x) => <WinRow key={`${x.mine}_${x.theirs}_${x.name}`} label={`Ты и ${x.name}`} games={x.games} wins={x.wins}
                lead={<span style={{ display: "flex", gap: 4 }}><HeroIcon hero={heroById(x.mine)} style={{ width: 57, height: 32 }} /><HeroIcon hero={heroById(x.theirs)} style={{ width: 57, height: 32 }} /></span>} />)}
            </section>
          )}
          <p className="pf-note">Берутся последние 300 общих матчей с каждым другом. Если игр меньше двадцати, на процент сильно влияет удача.</p>
        </>
      )}
    </div>
  );
}

/* ---------- матч против обычной игры ---------- */

function NormCompare({ match, player, hero, isOwn }) {
  const [state, setState] = useState({ list: null, error: false });
  const id = player.account_id, heroId = player.hero_id;
  useEffect(() => {
    let cancelled = false;
    loadHeroGames(id, heroId).then((list) => { if (!cancelled) setState({ list, error: false }); })
      .catch(() => { if (!cancelled) setState({ list: null, error: true }); });
    return () => { cancelled = true; };
  }, [id, heroId]);
  const result = useMemo(() => (state.list ? compareToNorm(state.list, match, player) : null), [state.list, match, player]);
  if (state.error || (state.list && !result)) return null;
  const show = (v, step) => (step ? v.toFixed(step).replace(".", ",") : Math.round(v).toLocaleString("ru-RU"));
  const tone = { good: "#35D399", bad: "#F06B75", same: "#9AA6B3" }, word = { good: "лучше обычного", bad: "хуже обычного", same: "как обычно" };
  const bad = result?.rows.filter((r) => r.state === "bad") || [], good = result?.rows.filter((r) => r.state === "good") || [];
  return (
    <div style={styles.panel}>
      <h2 className="pf-h">{isOwn ? "Эта игра и твоя обычная" : "Эта игра и его обычная"}</h2>
      {!result && <SkeletonRows count={3} />}
      {result && result.rows.length === 0 && <p style={{ margin: 0 }}>Для сравнения нужно хотя бы 5 других игр на {hero?.localized_name || "этом герое"}, сейчас их {result.games}.</p>}
      {result?.rows.length > 0 && (
        <>
          <p style={{ margin: "0 0 10px", lineHeight: 1.5 }}>
            {bad.length === 0 && good.length === 0 ? "Обычная игра, ничего не выделяется." : `${bad.length ? `Хуже обычного: ${bad.map((r) => r.label.toLowerCase()).join(", ")}.` : "Ничего хуже обычного."}${good.length ? ` Лучше: ${good.map((r) => r.label.toLowerCase()).join(", ")}.` : ""}`}
          </p>
          {result.rows.map((r) => (
            <div className="nc-row" key={r.key}>
              <span>{r.label}<small>обычно {show(r.usual, r.step)}</small></span>
              <b className="pf-num" style={{ color: r.state === "same" ? "#F1F4F7" : tone[r.state] }}>{show(r.value, r.step)}</b>
              <em style={{ color: tone[r.state] }}>{word[r.state]}</em>
            </div>
          ))}
          <p className="pf-note" style={{ marginTop: 8 }}>Сравнение с {result.games} {plural(result.games, "игрой", "играми", "играми")} на {hero?.localized_name}{result.pos ? ` на позиции ${result.pos}` : ""}. Отличием считается то, что вышло за середину этих игр.</p>
        </>
      )}
    </div>
  );
}

/* ---------- проверка плана ---------- */

const PLAN_KEY = "dw_plans";
function readPlans() { try { return JSON.parse(localStorage.getItem(PLAN_KEY) || "[]"); } catch { return []; } }
function savePlan(draft) {
  const same = (p) => p.ally.join() === draft.ally.join() && p.enemy.join() === draft.enemy.join();
  const next = [{ at: Math.floor(Date.now() / 1000), ally: draft.ally, enemy: draft.enemy }, ...readPlans().filter((p) => !same(p))].slice(0, 15);
  try { localStorage.setItem(PLAN_KEY, JSON.stringify(next)); } catch { /* не критично */ }
}

/* ---------- как играют про ----------
   Данные из нашей базы, её сервер пополняет каждую ночь. Пока игр мало, блок не показываем. */
const proCache = new Map();
function loadPro(heroId, pos) {
  const key = `${heroId}_${pos || 0}`;
  if (!proCache.has(key)) proCache.set(key, fetch(`/api/pro?hero=${heroId}${pos ? `&pos=${pos}` : ""}`).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => { if (!d) proCache.delete(key); return d; }));
  return proCache.get(key);
}
function ProPanel({ hero, pos, mine = {} }) {
  const [state, setState] = useState(null);
  const heroId = hero?.id;
  useEffect(() => {
    if (!heroId) return undefined;
    let cancelled = false;
    Promise.all([loadPro(heroId, pos), getItemsCatalog().catch(() => null)]).then(([data, catalog]) => { if (!cancelled) setState({ data, items: catalog?.items || null }); });
    return () => { cancelled = true; };
  }, [heroId, pos]);
  const d = state?.data;
  if (!d || d.hero !== heroId || (d.pos || null) !== (pos || null) || d.games < 5) return null;
  const items = state.items ? d.items.filter((x) => state.items[x.key]?.cost >= 1400 && !SKIP_ITEMS.test(x.key) && !/^(relic|oblivion_staff|sange|yasha|kaya)$/.test(x.key)).slice(0, 6).sort((a, b) => a.time - b.time) : [];
  const facts = [["lh10", "крипов к 10-й минуте"], ["gold10", "золота к 10-й минуте"], pos >= 4 ? ["obs", "вардов за игру"] : ["gpm", "золота в минуту"], ["deaths", "смертей за игру"]].filter(([k]) => d.middle[k] != null);
  return (
    <section style={styles.panel}>
      <h2 className="pf-h">Как играют про на {hero.localized_name}</h2>
      <p style={{ margin: "0 0 14px", color: "#9AA6B3" }}>{pos ? `${POSITION_NAMES[pos]}, ` : ""}{d.games} {plural(d.games, "матч", "матча", "матчей")} {d.scope === "patch" ? "на текущем патче" : "за четыре месяца"}, побед {Math.round((d.wins / d.games) * 100)}%.</p>
      <div className="pro-facts">{facts.map(([k, label]) => <div key={k}><b className="pf-num">{Math.round(d.middle[k])}</b><span>{label}{mine[k] != null && `, у тебя ${Math.round(mine[k])}`}</span></div>)}</div>
      {items.map((x) => (
        <div className="bl-row" key={x.key}>
          <img src={itemPic(x.key)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
          <div><b>{state.items[x.key].dname}</b><span>в {x.games} из {d.games} матчей</span></div>
          <div><b className="pf-num">{fmtClock(x.time)}</b></div>
        </div>
      ))}
      <h3 style={{ margin: "20px 0 4px", fontSize: 17 }}>Последние матчи</h3>
      {d.recent.slice(0, 4).map((r) => (
        <a className="pro-row" key={r.match_id} href={`/m/${r.match_id}`}>
          <div><b>{r.name || "Игрок"}</b><span>{[r.team, new Date(r.start * 1000).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })].filter(Boolean).join(", ")}</span></div>
          <em className="pf-num">{r.kills} / {r.deaths} / {r.assists}</em>
          <strong style={{ color: r.won ? "#35D399" : "#F06B75" }}>{r.won ? "Победа" : "Поражение"}</strong>
        </a>
      ))}
      <p className="pf-note" style={{ marginTop: 12 }}>Показано среднее по профессиональным матчам: половина игр выше, половина ниже. У про играет слаженная команда, поэтому это ориентир, а не обязательная норма.</p>
    </section>
  );
}

/* ---------- оценка сборки ---------- */
/* Драки игрока: какие активные предметы у него были и какие он нажал. */
function buildFights(match, me) {
  const player = match.players[me];
  return (match.teamfights || []).map((tf) => {
    const f = tf.players?.[me] || {}, used = Object.keys(f.item_uses || {});
    const took = (f.damage || 0) > 0 || (f.deaths || 0) > 0 || (f.healing || 0) > 0 || used.length > 0;
    return took ? { start: tf.start, owned: itemsOwnedAt(player, tf.start), used } : null;
  }).filter(Boolean);
}
async function loadBuild(match, me, heroById) {
  const heroId = match.players[me].hero_id;
  const [catalog, rows, popular] = await Promise.all([getItemsCatalog(), getTimings(heroId).catch(() => null), getItemPopularity(heroId).catch(() => null)]);
  if (!rows && !popular) throw new Error("нет данных о покупках");
  return rateBuild({ match, me, pos: positionsOf(match)[me], heroById, catalog: catalog.items, ids: catalog.ids, rows, popular, fights: buildFights(match, me) });
}
const BUILD_PARTS = [["time", "Время покупки"], ["choice", "Подходит герою"], ["use", "Нажатия в драках"], ["need", "Против этих врагов"]];
const buildTone = (v) => (v >= 7 ? "#35D399" : v < 4.5 ? "#F06B75" : "#F1F4F7");
const oneDigit = (v) => v.toFixed(1).replace(".", ",");
const itemPic = (key) => `${DOTA_ART}/items/${key}.png`;

function BuildBars({ parts }) {
  return BUILD_PARTS.filter(([k]) => parts[k] != null).map(([k, label]) => (
    <div className="mh-cmp" key={k}>
      <span>{label}</span>
      <div><i style={{ width: `${parts[k] * 100}%`, background: parts[k] >= 0.6 ? "#35D399" : parts[k] >= 0.4 ? "#D9AE55" : "#F06B75" }} /></div>
      <em className="pf-num">{oneDigit(parts[k] * 10)}</em>
    </div>
  ));
}
const whenWord = (x) => (x.early == null ? null : x.early >= 0.65 ? ["рано", "#35D399"] : x.early >= 0.3 ? ["вовремя", "#F1F4F7"] : ["поздно", "#F06B75"]);

function BuildPanel({ match, me, heroById, own }) {
  const [state, setState] = useState({ loading: true });
  const [run, setRun] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setState({ loading: true });
    loadBuild(match, me, heroById).then((data) => { if (!cancelled) setState({ data }); }).catch(() => { if (!cancelled) setState({ error: true }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match, me, run]);
  const b = state.data, hero = heroById(match.players[me].hero_id);
  if (state.loading) return <div style={styles.panel}><SkeletonRows count={5} /></div>;
  if (state.error) return <div style={styles.emptyState}>Данные о покупках не загрузились. <button style={styles.tourGo} onClick={() => setRun(run + 1)}>Попробовать ещё раз</button></div>;
  if (!b) return <div style={styles.emptyState}>Больших предметов в этой игре не было, оценивать нечего.</div>;
  return (
    <>
      <section style={styles.panel}>
        <div className="bl-head">
          <h2 className="pf-h">{own ? "Твоя сборка" : `Сборка: ${hero?.localized_name || "герой"}`}</h2>
          {b.score != null && <div className="md-score hx pf-num" title="Оценка сборки из 10" style={{ background: buildTone(b.score) }}>{oneDigit(b.score)}</div>}
        </div>
        <BuildBars parts={b.parts} />
        {b.score == null && <p>По этому герою мало данных о покупках, поэтому общей оценки нет.</p>}
      </section>
      {b.tips.length > 0 && (
        <section className="mh-main">
          <h2 className="pf-h">Что поправить в сборке</h2>
          {b.tips.map((t) => <div className="bl-tip" key={t.key + t.title}><img src={itemPic(t.key)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} /><p><b>{t.title}</b>{t.text}</p></div>)}
        </section>
      )}
      <section style={styles.panel}>
        <h2 className="pf-h">Покупки по порядку</h2>
        {b.items.map((x) => {
          const w = whenWord(x);
          return (
            <div className="bl-row" key={x.key}>
              <img src={itemPic(x.key)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
              <div><b>{x.name}</b><span>{[x.minute && `обычно к ${x.minute}-й минуте`, x.chances >= 2 && `нажат в ${x.used} из ${x.chances} драк`, x.choice != null && x.choice < 0.15 && "берут редко"].filter(Boolean).join(", ")}</span></div>
              <div><b className="pf-num">{x.clock}</b>{w && <span style={{ color: w[1] }}>{w[0]}</span>}</div>
            </div>
          );
        })}
        {b.needs.filter((n) => n.ok).map((n) => <p className="bl-ok" key={n.key}><Check size={18} />{n.why} Защита {n.team ? "у команды" : "у героя"} была.</p>)}
        <p className="pf-note" style={{ marginTop: 12 }}>Время и популярность сравниваются с другими игроками на этом герое по данным OpenDota. Время известно для покупок до 30-й минуты. Что нужно против врагов, решают правила сайта. Кнопки: предмет мог быть на перезарядке, поэтому нажатие в трёх драках из четырёх уже считается отличным.</p>
      </section>
      <ProPanel hero={hero} pos={positionsOf(match)[me]} mine={own ? { lh10: match.players[me].lh_t?.[10], gold10: match.players[me].gold_t?.[10], obs: match.players[me].obs_log?.length, gpm: match.players[me].gold_per_min, deaths: match.players[me].deaths } : {}} />
    </>
  );
}

function PlanCheck({ match, me, heroById, itemCatalog }) {
  const [stats, setStats] = useState(currentStats());
  const [timings, setTimings] = useState(null);
  const heroId = match.players[me].hero_id, mine = match.players[me].player_slot < 128;
  useEffect(() => { const off = onStats(setStats); loadStats().then(setStats).catch(() => {}); return off; }, []);
  useEffect(() => {
    let cancelled = false;
    getTimings(heroId)
      .then((rows) => { if (!cancelled) setTimings(rows); }).catch(() => { if (!cancelled) setTimings([]); });
    return () => { cancelled = true; };
  }, [heroId]);

  const checks = useMemo(() => {
    const positions = positionsOf(match);
    const side = (ours) => match.players.map((p, i) => ({ hero: heroById(p.hero_id), pos: positions[i], ours: (p.player_slot < 128) === mine })).filter((x) => x.hero && x.ours === ours).map(({ hero, pos }) => ({ hero, pos }));
    const allies = side(true), enemies = side(false);
    if (allies.length < 5 || enemies.length < 5) return [];
    const plan = buildPlan({ allies, enemies, stats });
    return checkPlan({ match, me, trades: tradesOf(match, (i) => heroById(match.players[i]?.hero_id)?.name)[me], plan, timings: timings || [], positions, heroById, itemName: (key) => itemCatalog?.items?.[key]?.dname || key.replace(/_/g, " ") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match, me, stats, timings, itemCatalog]);

  const saved = useMemo(() => {
    const ids = (ours) => match.players.filter((p) => (p.player_slot < 128) === ours).map((p) => p.hero_id);
    const a = ids(mine), b = ids(!mine);
    return readPlans().some((p) => p.ally.length >= 3 && p.ally.every((x) => a.includes(x)) && p.enemy.every((x) => b.includes(x)) && Math.abs(p.at - match.start_time) < 3 * 3600);
  }, [match, mine]);

  const counted = checks.filter((c) => c.state !== "skip");
  if (!counted.length) return null;
  const ok = counted.filter((c) => c.state === "ok").length;
  const lessons = [...new Set(counted.filter((c) => c.state === "bad").map((c) => c.lesson))].slice(0, 2);
  const mark = { ok: ["#35D399", "выполнено"], bad: ["#F06B75", "не вышло"], skip: ["#9AA6B3", "не считаем"] };
  return (
    <div style={styles.panel}>
      <h2 className="pf-h">Проверка плана: {ok} из {counted.length}</h2>
      <p style={{ margin: "0 0 10px", lineHeight: 1.5 }}>{saved ? "Ты открывал тактику для этого состава в драфте. Вот что из неё вышло." : "Сайт составил план по этим пикам и сверил его с игрой."}</p>
      {checks.map((c) => (
        <div className="pc-row" key={c.group + c.title} style={{ borderLeftColor: mark[c.state][0] }}>
          <b>{c.title}</b><em style={{ color: mark[c.state][0] }}>{mark[c.state][1]}</em>
          <p>{c.text}</p>
        </div>
      ))}
      {lessons.map((k) => <Lesson key={k} id={k} />)}
      <p className="pf-note" style={{ marginTop: 8 }}>Сроки предметов взяты из статистики OpenDota с запасом в две минуты. Роли в драке составлены по общим правилам, и отступить от плана иногда правильно.</p>
    </div>
  );
}

/* ---------- драфт онлайн ---------- */

/* Как героев называют вслух и в чате. Ключ — короткое имя героя у Valve. */
const HERO_ALIASES = {
  abaddon: "абаддон,абадон,аба", abyssal_underlord: "андерлорд,питлорд", alchemist: "алхимик,алх,алхим",
  ancient_apparition: "апарат,аппарат,аппаришн,аа", antimage: "антимаг,ам,антимаге", arc_warden: "арк,арк варден,зет",
  axe: "акс,топор", bane: "бейн,бэйн", batrider: "бэтрайдер,батрайдер,бэт", beastmaster: "бистмастер,бист",
  bloodseeker: "бладсикер,бс,блудсикер,сикер", bounty_hunter: "баунти,бх,баунти хантер,гондар", brewmaster: "брюмастер,пандарен,панда,брю",
  bristleback: "бристлбек,бристл,еж,брист", broodmother: "бруда,брудмазер,паучиха", centaur: "кентавр,кент,центавр",
  chaos_knight: "хаос найт,цк,хаос", chen: "чен,чэн", clinkz: "клинкз,клинкс,клинк", crystal_maiden: "цмка,кристалка,цм,кристал мейден,мейден",
  dark_seer: "дарк сир,дс,сир", dark_willow: "виллоу,вилоу,дарк виллоу", dawnbreaker: "даунбрейкер,донбрейкер,дб,валора", dazzle: "дазл,даззл",
  death_prophet: "дп,баньша,дез профет,крабелла,кробелус", disruptor: "дизраптор,дисраптор,траль", doom_bringer: "дум,думбрингер", dragon_knight: "дк,драгон найт,дракон",
  drow_ranger: "дровка,дроу,траксес,дров", earth_spirit: "ес,земеля,земля,ерс спирит", earthshaker: "шейкер,шекер,эс,ершейкер", elder_titan: "титан,элдер титан,ет",
  ember_spirit: "эмбер,ембер,ксин", enchantress: "энча,энчантресс,олениха,енча", enigma: "энигма,енигма", faceless_void: "войд,фейслес войд,воид",
  furion: "фурион,фура,нэйчер профет,профет", grimstroke: "гримстрок,грим,гримстроук", gyrocopter: "гирокоптер,гиро,гира,вертолет", hoodwink: "худвинк,белка,худ",
  huskar: "хускар,хуска", invoker: "инвокер,инвок,карл", jakiro: "джакиро,джаки,жакиро", juggernaut: "джаггернаут,джагер,джага,джаг,юрнеро",
  keeper_of_the_light: "котл,кипер,гендальф,дед", kez: "кез,кэз", kunkka: "кунка,адмирал", largo: "ларго,жаба", legion_commander: "легионка,легион,лк",
  leshrac: "лешрак,леший,леш", lich: "лич", life_stealer: "лайфстилер,гуля,найкс,лайф", lina: "лина", lion: "лион", lone_druid: "друид,лон друид,медведь",
  luna: "луна", lycan: "ликан,волк", magnataur: "магнус,маг,магнатавр", marci: "марси", mars: "марс", medusa: "медуза,дуза,горгона",
  meepo: "мипо,миппо", mirana: "мирана,потма", monkey_king: "манки кинг,манки,мк,обезьяна", morphling: "морфлинг,морф", muerta: "муэрта,муерта",
  naga_siren: "нага,сирена", necrolyte: "некрофос,некр,некролит", nevermore: "сф,шадоу финд,невермор,шедоу финд", night_stalker: "найт сталкер,баланар,нс,сталкер",
  nyx_assassin: "никс,никс ассасин", obsidian_destroyer: "од,аутворлд", ogre_magi: "огр,огр маги", omniknight: "омник,омнинайт,омни", oracle: "оракл,оракул",
  pangolier: "панго,панголин,панголиер", phantom_assassin: "фантомка,фантом ассасин,па,мортра,морта", phantom_lancer: "лансер,пл,фантом лансер", phoenix: "феникс,птица",
  primal_beast: "праймал бист,праймал,зверь", puck: "пак", pudge: "пудж,мясник,падж", pugna: "пугна", queenofpain: "квопа,квоп,королева боли,акаша",
  rattletrap: "клокверк,клок,часы", razor: "рейзор,разор,рэйзор", riki: "рики", ringmaster: "рингмастер,циркач,ринг", rubick: "рубик",
  sand_king: "санд кинг,ск,скорпион,песчаный король", shadow_demon: "шадоу демон,сд,шедоу демон", shadow_shaman: "шаман,раста,шадоу шаман", shredder: "тимбер,тимберсоу,пила",
  silencer: "сайленсер,сало,нортром", skeleton_king: "вк,врейс кинг,король скелетов,папич", skywrath_mage: "скаймаг,скай,скайврат", slardar: "слардар,сларда",
  slark: "сларк,рыба", snapfire: "снапфаер,снэпфайр,бабка,снапфайр,снап", sniper: "снайпер,кардел", spectre: "спектра,меркуриал", spirit_breaker: "бара,баратрум,спирит брейкер,бык",
  storm_spirit: "шторм,сторм,шторм спирит", sven: "свен", techies: "течис,минер,минеры,течи,текис", templar_assassin: "темпларка,та,ланая,темплар",
  terrorblade: "терроблейд,тб,террорблейд", tidehunter: "тайдхантер,тайд,арбуз", tinker: "тинкер,тинк", tiny: "тини,тайни,камень", treant: "трент,дерево,треант",
  troll_warlord: "тролль,троль,тролль варлорд", tusk: "таск,морж,туск", undying: "андаинг,зомби,андай", ursa: "урса,мишка", vengefulspirit: "венга,вс,венджфул",
  venomancer: "веномансер,веник,веномансёр", viper: "вайпер,випер", visage: "визаж,визажа", void_spirit: "войд спирит,инай,войдспирит", warlock: "варлок,гном,варлоцк",
  weaver: "вивер,ткач,жук", windrunner: "врка,виндренджер,вр,виндранер", winter_wyvern: "виверна,вв,винтер виверна", bex: "бекс,бэкс", wisp: "висп,ио,шарик", witch_doctor: "вич доктор,вд,доктор",
  zuus: "зевс,зус",
};
const ENEMY_WORDS = /^(враг|враж|против|соперн|они|них|чуж)/;
const ALLY_WORDS = /^(сво|наш|союзн|мы|нас|мо[йи])/;
const BAN_WORDS = /^(бан|забан)/;
const EN_KEYS = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const RU_KEYS = "йцукенгшщзхъфывапролджэячсмитьбю";

const normWord = (t) => String(t || "").toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9\s]/g, " ").replace(/\s+/g, " ").trim();
/* Имя, набранное не в той раскладке: «згвпу» → pudge, «gelo» → пудж. */
const swapKeys = (t) => [...t].map((c) => {
  const ru = RU_KEYS.indexOf(c);
  if (ru >= 0) return EN_KEYS[ru];
  const en = EN_KEYS.indexOf(c);
  return en >= 0 ? RU_KEYS[en] : c;
}).join("");

function heroWords(hero) {
  const short = String(hero.name || "").replace("npc_dota_hero_", "");
  const name = normWord(hero.localized_name);
  const parts = name.split(" ");
  const words = [name, ...(HERO_ALIASES[short] || "").split(",").filter(Boolean).map(normWord)];
  if (parts.length > 1) words.push(parts.map((x) => x[0]).join(""));
  return { name, parts, words };
}

/* Чем меньше число, тем точнее совпадение; null — не подходит. */
function matchHero(entry, query) {
  let best = null;
  [query, normWord(swapKeys(query))].filter(Boolean).forEach((q, swapped) => {
    entry.words.concat(entry.parts).forEach((w) => {
      const rank = w === q ? 0 : w.startsWith(q) ? 1 : q.length >= 3 && w.includes(q) ? 2 : null;
      if (rank != null && (best == null || rank + swapped * 0.5 < best)) best = rank + swapped * 0.5;
    });
  });
  return best;
}

function oneTypo(a, b) {
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0, j = 0, miss = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i += 1; j += 1; continue; }
    miss += 1;
    if (miss > 1) return false;
    if (a.length > b.length) i += 1;
    else if (a.length < b.length) j += 1;
    else { i += 1; j += 1; }
  }
  return miss + (a.length - i) + (b.length - j) <= 1;
}

/* «враги пудж лина свои акс» → список { side, id }. */
function parseSpeech(text, index, startSide) {
  const words = normWord(text).split(" ").filter(Boolean);
  const out = [];
  let side = startSide;
  /* Сначала точное имя, потом слова «враги / свои / баны» и только затем имя с опечаткой:
     иначе «баны» превращались бы в Бейна. */
  const lookup = (at, same) => {
    for (let n = Math.min(3, words.length - at); n > 0; n -= 1) {
      const joined = words.slice(at, at + n).join("");
      const hit = index.find((e) => e.words.some((w) => same(w.replace(/ /g, ""), joined)));
      if (hit) return { id: hit.hero.id, n };
    }
    return null;
  };
  for (let i = 0; i < words.length;) {
    let hit = lookup(i, (a, b) => a === b);
    if (!hit) {
      const next = ENEMY_WORDS.test(words[i]) ? "enemy" : ALLY_WORDS.test(words[i]) ? "ally" : BAN_WORDS.test(words[i]) ? "ban" : null;
      if (next) { side = next; i += 1; continue; }
      hit = lookup(i, oneTypo);
    }
    if (hit) out.push({ side, id: hit.id });
    i += hit ? hit.n : 1;
  }
  return { found: out, side };
}

/* Запасной путь, когда сводка обычных матчей недоступна: про-матчи только для отмеченных врагов. */
async function proStats(enemyIds) {
  const tables = await Promise.all(enemyIds.map((id) => getMatchups(id)));
  const ids = [...new Set([...enemyIds, ...tables.flatMap((rows) => rows.map((r) => r.hero_id))])].sort((a, b) => a - b);
  const n = ids.length, at = new Map(ids.map((id, i) => [id, i]));
  const size = (n * (n - 1)) / 2;
  const raw = { ids, matches: 0, vsGames: Array(size).fill(0), vsWins: Array(size).fill(0), withGames: Array(size).fill(0), withWins: Array(size).fill(0) };
  enemyIds.forEach((id, k) => tables[k].forEach((r) => {
    const i = at.get(id), j = at.get(r.hero_id);
    if (i === j) return;
    const [lo, hi] = i < j ? [i, j] : [j, i];
    const cell = (lo * (2 * n - lo - 1)) / 2 + (hi - lo - 1);
    raw.vsGames[cell] = r.games_played;
    raw.vsWins[cell] = i < j ? r.wins : r.games_played - r.wins;
  }));
  return { ...makeStats(raw, null, 40), pro: true };
}

/* Винрейт героев по длительности матча. Каждый герой запрашивается один раз и сохраняется. */
function useDurations(ids) {
  const [data, setData] = useState({});
  const key = ids.join(",");
  useEffect(() => {
    let cancelled = false;
    ids.filter((id) => !(id in data)).forEach((id) => cachedJson(`dw_dur_${id}`, `https://api.opendota.com/api/heroes/${id}/durations`)
      .then((rows) => { if (!cancelled) setData((x) => ({ ...x, [id]: durationProfile(rows) })); })
      .catch(() => {}));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return data;
}

/* Шанс победы по пику: общий и по стадиям, на которых может закончиться игра. */
function WinChance({ ally, enemy, stats, durations, ended = null, compact = false, names = ["вы", "враги"] }) {
  const result = useMemo(() => winChance({ ally, enemy, stats, durations }), [ally, enemy, stats, durations]);
  if (!result) return null;
  const pct = (v) => Math.round(v * 100);
  const color = (v) => (pct(v) >= 51 ? "#35D399" : pct(v) <= 49 ? "#F06B75" : "#F1F4F7");
  const points = (v) => (Math.abs(v) < 0.0005 ? "0,0" : `${v > 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1).replace(".", ",")}`);
  const best = result.phases && [...result.phases].sort((a, b) => b.chance - a.chance)[0];
  const worst = result.phases && [...result.phases].sort((a, b) => a.chance - b.chance)[0];
  return (
    <div className={`wc${compact ? " wc-small" : ""}`}>
      <div className="wc-main">
        <b className="pf-num" style={{ color: color(result.total) }}>{pct(result.total)}%</b>
        <div>
          <span>Шанс победы по пику{result.full ? "" : ", пока не все выбраны"}</span>
          <div className="wc-bar" role="img" aria-label={`${names[0]} ${pct(result.total)}%, ${names[1]} ${100 - pct(result.total)}%`}><i style={{ width: `${result.total * 100}%` }} /></div>
          {!compact && <small>Герои {points(result.parts.power)}, матчапы {points(result.parts.versus)}, сочетания {points(result.parts.duo)}</small>}
        </div>
      </div>
      {result.phases ? (
        <div className="wc-phases">
          {result.phases.map((x) => {
            const here = ended != null && ended >= x.from && ended < x.to;
            return (
              <div key={x.key} style={here ? { borderTopColor: "#F1F4F7" } : undefined}>
                <b className="pf-num" style={{ color: color(x.chance) }}>{pct(x.chance)}%</b>
                <span>{x.title}{here ? ", матч закончился здесь" : ""}</span>
              </div>
            );
          })}
        </div>
      ) : !compact && <SkeletonRows count={1} />}
      {!compact && best && (
        <p>{pct(best.chance) - pct(worst.chance) < 2
          ? "Длительность почти не меняет расклад."
          : ended != null ? `Лучшее время этого состава: ${best.title.toLowerCase()}.`
          : `Лучшее время вашего состава: ${best.title.toLowerCase()}. Хуже всего ${worst.title.toLowerCase()}.`}</p>
      )}
    </div>
  );
}

/* Кадр с камеры и рамка, в которую нужно поймать верхнюю панель Доты. */
function CameraView({ stream }) {
  const ref = useRef(null);
  const [ratio, setRatio] = useState(16 / 9);
  const measure = (e) => setRatio(e.currentTarget.videoHeight / (e.currentTarget.videoWidth || 1) || 16 / 9);
  useEffect(() => { if (ref.current) { ref.current.srcObject = stream; ref.current.play?.().catch(() => {}); } }, [stream]);
  const slot = (left) => ({ left: `${50 + (left / CAMERA_SPAN) * 100}%`, width: `${(0.0931 / CAMERA_SPAN) * 100}%` });
  return (
    <div className="ld-cam">
      {/* отступ в процентах считается от ширины, поэтому рамка совпадает с кадром при любом повороте телефона */}
      <video ref={ref} muted playsInline autoPlay onLoadedMetadata={measure} onResize={measure} style={{ marginTop: `${-CAMERA_TOP * ratio * 100}%` }} />
      <div className="ld-frame">
        {[0, 1, 2, 3, 4].map((i) => <i key={`l${i}`} style={slot(-0.6877 + i * 0.1144)} />)}
        {[0, 1, 2, 3, 4].map((i) => <i key={`r${i}`} style={slot(0.1345 + i * 0.1144)} />)}
      </div>
      <p>Поймай портреты сверху экрана в рамки и подержи пару секунд</p>
    </div>
  );
}

const PACE_TEXT = {
  early: "Ваш состав сильнее рано. Давите сразу, время работает против вас.",
  late: "Ваш состав сильнее поздно. Не отдавайте лишнего и тяните игру.",
  even: "По времени силы равны. Решат линии и первые драки.",
};

async function cachedJson(key, url) {
  const saved = readLocalCache(key);
  if (saved) return saved;
  const r = await rateLimitedFetch(url);
  if (!r.ok) throw new Error("network");
  const data = await r.json();
  writeLocalCache(key, data);
  return data;
}

const getTimings = (heroId) => cachedJson(`dw_timing_${heroId}`, `https://api.opendota.com/api/scenarios/itemTimings?hero_id=${heroId}`);

/* Тактика на игру: порядок входа в драку, кнопки, предметы и три сценария. */
function GamePlan({ heroes, draft, stats, role, onBack, onPositions }) {
  const byId = (id) => heroes.find((h) => h.id === id);
  const [fixed, setFixed] = useState(() => draft.pos || {});
  const [extra, setExtra] = useState({ items: {} });
  const durations = useDurations([...draft.ally, ...draft.enemy]);
  const [catalog, setCatalog] = useState({ items: null, abilities: null });
  const [scene, setScene] = useState("ahead");
  const allyKey = draft.ally.join(","), enemyKey = draft.enemy.join(",");

  useEffect(() => {
    let cancelled = false;
    getItemsCatalog().then((c) => { if (!cancelled) setCatalog((x) => ({ ...x, items: c.items })); }).catch(() => {});
    getAbilitiesCatalog().then((c) => { if (!cancelled) setCatalog((x) => ({ ...x, abilities: c.abilities })); }).catch(() => {});
    draft.ally.forEach((id) => getTimings(id)
      .then((rows) => { if (!cancelled) setExtra((x) => ({ ...x, items: { ...x.items, [id]: rows } })); })
      .catch(() => { if (!cancelled) setExtra((x) => ({ ...x, items: { ...x.items, [id]: [] } })); }));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allyKey, enemyKey]);

  const plan = useMemo(() => {
    const allies = draft.ally.map(byId).filter(Boolean), enemies = draft.enemy.map(byId).filter(Boolean);
    const a = assignPositions(allies, stats, cleanFixed(fixed, draft.ally)), e = assignPositions(enemies, stats, cleanFixed(draft.pos, draft.enemy));
    return buildPlan({
      allies: allies.map((hero) => ({ hero, pos: a[hero.id] })), enemies: enemies.map((hero) => ({ hero, pos: e[hero.id] })),
      stats, durations,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allyKey, enemyKey, stats, fixed, durations]);

  function move(id, pos) {
    const now = Object.fromEntries(plan.cards.map((c) => [c.hero.id, c.pos]));
    const other = Object.keys(now).map(Number).find((k) => now[k] === pos);
    const next = { ...now, [id]: pos, ...(other && other !== id ? { [other]: now[id] } : {}) };
    setFixed(next);
    onPositions(next);
  }
  const face = (h) => <span className="gp-face" key={h.id}><HeroIcon hero={h} /><b>{h.localized_name}</b></span>;
  const step = (n, title, list) => list.length > 0 && <li><span className="pf-num">{n}</span><div><small>{title}</small><div className="gp-faces">{list.map(face)}</div></div></li>;
  const order = [["Входит первым", [plan.first]], ["Сразу за ним", plan.second], ["Урон, когда враг потратил контроль", plan.damage], ["Сзади: контроль и спасение", plan.back]].filter(([, l]) => l.length > 0);
  const active = plan.scenarios.find((x) => x.key === scene);

  return (
    <div style={{ ...styles.body, gap: 28 }}>
      <div>
        <button style={styles.tourGo} onClick={onBack}>← Изменить состав</button>
        <h1 className="pf-num" style={{ fontSize: "clamp(40px, 9vw, 64px)", margin: "16px 0 6px" }}>Тактика на игру</h1>
        <p style={{ margin: 0, fontSize: 17 }}>{PACE_TEXT[plan.pace]}</p>
      </div>

      <WinChance ally={draft.ally} enemy={draft.enemy} stats={stats} durations={durations} />

      <section style={styles.panel}>
        <h2 className="pf-h">Драка</h2>
        <ol className="gp-order">{order.map(([title, list], i) => <React.Fragment key={title}>{step(i + 1, title, list)}</React.Fragment>)}</ol>
        <div className="gp-targets">
          {plan.target && <div><small style={{ color: "#35D399" }}>Бьём первым</small>{face(plan.target)}</div>}
          {plan.avoid && <div><small style={{ color: "#F06B75" }}>Не начинать с него</small>{face(plan.avoid)}</div>}
          {plan.danger.length > 0 && <div><small style={{ color: "#D9AE55" }}>Ждите входа от</small>{plan.danger.map(face)}</div>}
        </div>
      </section>

      <section style={styles.panel}>
        <h2 className="pf-h">Как пойдёт игра</h2>
        <div className="rank-scroll" style={styles.segment}>
          {[["ahead", "Мы давим"], ["behind", "Нас сносят"], ["long", "Затянулась"]].map(([key, label]) => (
            <button key={key} aria-pressed={scene === key} style={{ ...styles.segmentBtn, ...(scene === key ? styles.segmentBtnActive : {}) }} onClick={() => setScene(key)}>{label}</button>
          ))}
        </div>
        <ul className="gp-steps">{active.steps.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>

      <section style={styles.panel}>
        <h2 className="pf-h">Линии</h2>
        {plan.lanes.map((l) => (
          <div className="gp-lane" key={l.name} style={{ borderColor: l.state === "good" ? "#35D399" : l.state === "bad" ? "#F06B75" : "#9AA6B3" }}>
            <b>{l.name}</b>
            <div className="dr-icons">{l.us.map((h) => <HeroIcon key={h.id} hero={h} />)}<span>против</span>{l.them.map((h) => <HeroIcon key={h.id} hero={h} />)}</div>
            <p>{l.text}</p>
          </div>
        ))}
      </section>

      <section style={styles.panel}>
        <h2 className="pf-h">Что делает каждый</h2>
        {plan.cards.map((c) => {
          const items = itemPlan(extra.items[c.hero.id], c.pos <= 3 ? 5 : 3);
          return (
            <article className="gp-card" key={c.hero.id} style={role && c.pos === role ? { background: "#202B36" } : undefined}>
              <header>
                <HeroIcon hero={c.hero} />
                <div>
                  <h3 className="pf-num">{c.hero.localized_name}</h3>
                  <label>Позиция
                    <select value={c.pos} onChange={(e) => move(c.hero.id, Number(e.target.value))} aria-label={`Позиция: ${c.hero.localized_name}`}>
                      {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                    <span>{c.lane}{c.strong ? `, ${c.strong}` : ""}</span>
                  </label>
                </div>
              </header>
              <p>{c.phase}</p>
              <p><b>В драке:</b> {c.fight}{c.good ? ` Ищи ${c.good.localized_name}, против него ты сильнее всего.` : ""}{c.bad ? ` Держись дальше от ${c.bad.localized_name}.` : ""}</p>
              <div className="gp-combo">
                {comboOf(c.hero, catalog.abilities, catalog.items).map((k, i) => (
                  <React.Fragment key={k.key}>
                    {i > 0 && <span aria-hidden="true">›</span>}
                    <DeckTile src={`${DOTA_ART}/${k.kind}/${k.key}.png`} name={k.name} />
                  </React.Fragment>
                ))}
              </div>
              {!extra.items[c.hero.id] ? <SkeletonRows count={1} /> : items.length > 0 && (
                <div className="gp-items">
                  {items.map((x) => (
                    <div key={x.item}>
                      <img src={`${DOTA_ART}/items/${x.item}.png`} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
                      <b className="pf-num">до {x.minute} мин</b>
                      <small>{catalog.items?.[x.item]?.dname || x.item.replace(/_/g, " ")}{x.onTime != null && x.late != null && x.onTime > x.late ? `: ${Math.round(x.onTime * 100)}% побед, позже ${Math.round(x.late * 100)}%` : ""}</small>
                    </div>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </section>

      <p className="pf-note">
        Шанс победы считается только по героям: сила в обычных матчах, матчапы и сочетания. Поправка на длительность взята из профессиональных матчей. Умение игроков он не учитывает, а сама оценка может ошибаться на несколько процентов, поэтому 52% и 48% почти одно и то же. Из статистики также линии, цели, сроки предметов и сила по длительности. Сроки взяты у игроков, купивших предмет до 30-й минуты. Роли в драке, порядок кнопок и сценарии составлены по общим правилам игры и не знают, что происходит в твоём матче.
      </p>
    </div>
  );
}

const EMPTY_DRAFT = { enemy: [], ally: [], ban: [], pos: {} };

/* Кто против кого стоит на линиях прямо сейчас. */
function LaneBoard({ heroes, draft, positions, stats, role }) {
  const at = (ids, p) => heroes.find((h) => ids.includes(h.id) && positions[h.id] === p);
  const tone = { good: "#35D399", bad: "#F06B75", even: "#9AA6B3" };
  const word = { good: "ваша линия сильнее", bad: "линия тяжёлая", even: "линия равная" };
  return (
    <section>
      <h2 className="pf-h">Линии</h2>
      {LANES.map(({ key, name, us, them }) => {
        const a = us.map((p) => at(draft.ally, p)).filter(Boolean), b = them.map((p) => at(draft.enemy, p)).filter(Boolean);
        const m = laneMatch(a, b, stats);
        const cell = (p, list) => { const h = at(list, p); return h ? <HeroIcon key={p} hero={h} /> : <i key={p}>{list === draft.ally && p === role ? "ты" : p}</i>; };
        return (
          <div className="lb-row" key={key}>
            <div>{us.map((p) => cell(p, draft.ally))}</div>
            <span><b>{name}</b><small style={{ color: m ? tone[m.state] : "#9AA6B3" }}>{m ? word[m.state] : "ещё не видно"}</small></span>
            <div className="them">{them.map((p) => cell(p, draft.enemy))}</div>
          </div>
        );
      })}
      <p className="pf-note" style={{ marginTop: 8 }}>Если позиция угадана неверно, поменяй цифру под героем: линии и подсказки пересчитаются.</p>
    </section>
  );
}

function LiveDraftTab({ heroes, steamId, onOpenCard }) {
  const [draft, setDraft] = useState(() => {
    try {
      return { ...EMPTY_DRAFT, ...JSON.parse(sessionStorage.getItem("dw_live_draft") || "{}") };
    } catch {
      return EMPTY_DRAFT;
    }
  });
  const [side, setSide] = useState("enemy");
  const [role, setRole] = useState(() => {
    try { return Number(localStorage.getItem("dw_live_role")) || 0; } catch { return 0; }
  });
  const [mineOnly, setMineOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [stats, setStats] = useState(() => currentStats());
  const [statsFailed, setStatsFailed] = useState(false);
  const [mySide, setMySide] = useState("left");
  const [planOpen, setPlanOpen] = useState(false);
  useEffect(() => { if (planOpen) savePlan(draft); }, [planOpen, draft]);
  const [floating, setFloating] = useState(null);
  const removed = useRef(new Set());
  const [chosen, setChosen] = useState(null);
  const [voice, setVoice] = useState({ on: false, text: "" });
  const [pool] = useHeroPool();
  const accountId = useMemo(() => parseSteamAccountId(steamId || ""), [steamId]);
  const { data: player } = usePlayerBundle(accountId, true);
  const recognizer = useRef(null);
  const live = useRef({});

  const heroById = (id) => heroes.find((h) => h.id === id);
  const index = useMemo(() => heroes.map((hero) => ({ hero, ...heroWords(hero) })), [heroes]);
  const taken = [...draft.enemy, ...draft.ally, ...draft.ban];

  useEffect(() => {
    try { sessionStorage.setItem("dw_live_draft", JSON.stringify(draft)); } catch { /* не критично */ }
  }, [draft]);

  function add(target, id) {
    setDraft((d) => {
      if ([...d.enemy, ...d.ally, ...d.ban].includes(id)) return d;
      if (target !== "ban" && d[target].length >= 5) return d;
      return { ...d, [target]: [...d[target], id] };
    });
  }
  const enemyHeroes = draft.enemy.map(heroById).filter(Boolean), allyHeroes = draft.ally.map(heroById).filter(Boolean);
  const positions = useMemo(() => {
    const mineFixed = cleanFixed(draft.pos, draft.ally);
    // твоя позиция ждёт тебя, пока своих меньше пяти
    const waiting = role && draft.ally.length < 5 && !Object.values(mineFixed).includes(role);
    return { ...assignPositions(allyHeroes, stats, waiting ? { ...mineFixed, me: role } : mineFixed), ...assignPositions(enemyHeroes, stats, cleanFixed(draft.pos, draft.enemy)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, stats, role, heroes]);
  /* Меняем позицию: кто стоял на ней, получает прежнюю. Остальные остаются на местах. */
  function setPosition(target, id, pos) {
    const now = Object.fromEntries(draft[target].map((x) => [x, positions[x]]).filter(([, v]) => v));
    const other = Object.keys(now).map(Number).find((x) => x !== id && now[x] === pos);
    const next = { ...now, [id]: pos };
    if (other) next[other] = now[id] || [1, 2, 3, 4, 5].find((p) => !Object.values(next).includes(p));
    setDraft((d) => ({ ...d, pos: { ...d.pos, ...next } }));
  }
  function drop(target, id) {
    if (reader.mode) removed.current.add(id);
    setDraft((d) => { const pos = { ...d.pos }; delete pos[id]; return { ...d, pos, [target]: d[target].filter((x) => x !== id) }; });
  }
  function choose(id) {
    if (side !== "ban" && draft[side].length >= 5) {
      notify(side === "enemy" ? "У соперника уже пять героев." : "У твоей команды уже пять героев.");
      return;
    }
    add(side, id);
    setQuery("");
  }

  const enemyKey = draft.enemy.join(",");
  useEffect(() => {
    const off = onStats(setStats);
    loadStats().then(setStats).catch(() => setStatsFailed(true));
    return off;
  }, []);
  useEffect(() => {
    if (!statsFailed || (stats && !stats.pro) || draft.enemy.length === 0) return undefined;
    let cancelled = false;
    proStats(draft.enemy).then((x) => { if (!cancelled) setStats(x); }).catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsFailed, enemyKey]);

  /* Экран и камера: слева на панели всегда Radiant. Убранного руками героя не возвращаем. */
  const reader = useDraftReader(heroes, (slots) => {
    const left = slots.slice(0, 5).filter(Boolean), right = slots.slice(5).filter(Boolean);
    const seen = { ally: mySide === "left" ? left : right, enemy: mySide === "left" ? right : left };
    setDraft((d) => {
      let next = d;
      ["ally", "enemy"].forEach((target) => seen[target].forEach((id) => {
        if ([...next.enemy, ...next.ally, ...next.ban].includes(id) || removed.current.has(id) || next[target].length >= 5) return;
        next = { ...next, [target]: [...next[target], id] };
      }));
      return next;
    });
  });
  function swapSides() {
    setMySide((v) => (v === "left" ? "right" : "left"));
    setDraft((d) => ({ ...d, ally: d.enemy, enemy: d.ally }));
  }

  /* Маленькое окно поверх игры: работает в Chrome и Edge на компьютере. */
  async function openFloating() {
    try {
      const win = await window.documentPictureInPicture.requestWindow({ width: 460, height: 320 });
      document.querySelectorAll("style, link[rel=stylesheet]").forEach((el) => win.document.head.append(el.cloneNode(true)));
      win.document.body.style.padding = "8px 12px";
      win.addEventListener("pagehide", () => setFloating(null));
      setFloating(win);
    } catch {
      notify("Окно поверх игры открыть не удалось.");
    }
  }
  useEffect(() => () => floating?.close(), [floating]);

  const own = useMemo(
    () => new Map((player?.heroesPlayed || []).filter((h) => h.games > 0).map((h) => [Number(h.hero_id), h])),
    [player]
  );
  const mine = new Set([...pool, ...[...own.values()].filter((h) => h.games >= 5).map((h) => Number(h.hero_id))]);

  const durations = useDurations([...draft.ally, ...draft.enemy]);
  const picks = useMemo(
    () => (stats && (role === 4 || role === 5 || draft.enemy.length + draft.ally.length > 0)
      ? recommend({ heroes, stats, ally: draft.ally, enemy: draft.enemy, banned: draft.ban, role, only: mineOnly ? mine : null, fixed: draft.pos }).slice(0, 5)
      : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stats, heroes, draft, role, mineOnly, own, pool]
  );
  const shown = picks.find((x) => x.hero.id === chosen) || picks[0];
  const stage = role && draft.enemy.length + draft.ally.length === 0 ? { title: "Отметь героев", text: "Добавляй врагов и своих по мере пиков. Подсказки появятся после первого." } : STAGES[role];
  const points = (v) => Math.abs(v) < 0.0005 ? "0,0" : `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1).replace(".", ",")}`;
  const why = shown && [
    shown.friends[0]?.value > 0.002 && `Сочетается с ${heroById(shown.friends[0].id)?.localized_name}${shown.friends[0].lane ? ", он с тобой на линии" : ""}.`,
    shown.foes[0]?.value > 0.002 && `Хорош против ${heroById(shown.foes[0].id)?.localized_name}${shown.foes[0].lane ? ", он стоит против тебя" : ""}.`,
    shown.foes.length > 0 && shown.foes[shown.foes.length - 1].value < -0.003 && `Тяжело против ${heroById(shown.foes[shown.foes.length - 1].id)?.localized_name}.`,
    draft.enemy.length < 5 && shown.threats[0]?.value < -0.006 && `Могут ответить: ${heroById(shown.threats[0].id)?.localized_name}.`,
  ].filter(Boolean);

  /* Голос. Обработчик живёт дольше одного кадра, поэтому свежие значения берёт из ref. */
  live.current = { index, side, on: voice.on };
  const Speech = typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
  function toggleVoice() {
    if (voice.on) {
      live.current.on = false;
      setVoice({ on: false, text: "" });
      recognizer.current?.stop();
      return;
    }
    const rec = new Speech();
    rec.lang = "ru-RU";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        if (!e.results[i].isFinal) continue;
        const text = e.results[i][0].transcript;
        const { found, side: next } = parseSpeech(text, live.current.index, live.current.side);
        found.forEach((f) => add(f.side, f.id));
        live.current.side = next;
        setSide(next);
        setVoice((v) => ({ ...v, text: found.length ? text : `${text} (героя не понял)` }));
      }
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      live.current.on = false;
      setVoice({ on: false, text: "" });
      notify(e.error === "not-allowed" ? "Разреши сайту доступ к микрофону." : "Голосовой ввод не сработал, добавь героев касанием.");
    };
    // браузер сам останавливает запись после паузы — запускаем снова, пока включено
    rec.onend = () => { if (live.current.on) { try { rec.start(); } catch { /* уже запущен */ } } };
    recognizer.current = rec;
    live.current.on = true;
    setVoice({ on: true, text: "" });
    try { rec.start(); } catch { setVoice({ on: false, text: "" }); }
  }
  useEffect(() => () => { live.current.on = false; recognizer.current?.abort?.(); }, []);

  const q = normWord(query);
  const filtered = q
    ? index.map((e) => ({ hero: e.hero, rank: matchHero(e, q) })).filter((x) => x.rank != null && !taken.includes(x.hero.id)).sort((a, b) => a.rank - b.rank).map((x) => x.hero)
    : null;
  const cell = (h) => (
    <button key={h.id} className="ld-hero" disabled={taken.includes(h.id)} onClick={() => choose(h.id)} aria-label={h.localized_name} title={h.localized_name}>
      <HeroIcon hero={h} />
      {q && <span>{h.localized_name}</span>}
    </button>
  );
  const row = (target, label, color) => (
    <div className="ld-row">
      <button className="ld-side" aria-pressed={side === target} style={{ color: side === target ? color : "#9AA6B3", borderColor: side === target ? color : "transparent" }} onClick={() => setSide(target)}>{label}</button>
      <div className="ld-slots">
        {[0, 1, 2, 3, 4].map((i) => {
          const h = heroById(draft[target][i]);
          return h
            ? <div key={i}><button onClick={() => drop(target, h.id)} aria-label={`Убрать ${h.localized_name}`} title={`Убрать ${h.localized_name}`}><HeroIcon hero={h} /></button>
              <select value={positions[h.id] || ""} aria-label={`Позиция: ${h.localized_name}`} onChange={(e) => setPosition(target, h.id, Number(e.target.value))}>
                {!positions[h.id] && <option value="">?</option>}
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select></div>
            : <button key={i} className="empty" onClick={() => setSide(target)} aria-label={`Добавить: ${label}`} style={{ borderColor: side === target && i === draft[target].length ? color : "#2A3744" }} />;
        })}
      </div>
    </div>
  );

  const chanceBlock = <WinChance compact ally={draft.ally} enemy={draft.enemy} stats={stats} durations={durations} />;
  const picksBlock = (
    <div className="ld-picks" aria-live="polite">
      {picks.length > 0 ? (
        <>
          <div className="ld-tiles">
            {picks.map((x) => (
              <button key={x.hero.id} aria-pressed={shown?.hero.id === x.hero.id} aria-label={x.hero.localized_name} onClick={() => setChosen(x.hero.id)}>
                <HeroIcon hero={x.hero} />
                <b className="pf-num" style={{ color: x.score >= 0 ? "#35D399" : "#F06B75" }}>{points(x.score)}</b>
              </button>
            ))}
          </div>
          <div className="ld-why">
            <b>{shown.hero.localized_name}.</b> {why.length ? why.join(" ") : "Просто силён в обычных матчах сейчас."}
            {own.get(shown.hero.id) && <span style={{ color: "#9AA6B3" }}> У тебя {gamesWord(own.get(shown.hero.id).games)}, {Math.round((own.get(shown.hero.id).win / own.get(shown.hero.id).games) * 100)}% побед.</span>}
          </div>
          <div className="ld-parts">
            <span>Сила {points(shown.parts.meta)}</span>
            {draft.ally.length > 0 && <span>Свои {points(shown.parts.friends)}</span>}
            {draft.enemy.length > 0 && <span>Враги {points(shown.parts.foes)}</span>}
            {role > 0 && <span>Линия {points(shown.parts.lane)}{shown.rivals.length > 0 ? ` против ${shown.rivals.map((h) => h.localized_name).join(" и ")}` : ""}</span>}
            {draft.enemy.length < 5 && <span>Риск контрпика {points(shown.parts.risk)}</span>}
          </div>
        </>
      ) : (
        <p className="ld-hint">
          {!stats && !statsFailed ? "Загружаю статистику обычных матчей…"
            : !stats && draft.enemy.length === 0 ? "Свежая статистика не ответила. Отметь врага, посчитаю по про-матчам."
            : !stats ? "Считаю…"
            : draft.enemy.length + draft.ally.length === 0 ? (role ? "Пока никто не отмечен." : "Выбери позицию и отметь первого героя.")
            : "Под этот фильтр никто не подходит. Смени позицию."}
        </p>
      )}
    </div>
  );

  if (planOpen) {
    return (
      <GamePlan heroes={heroes} draft={draft} stats={stats} role={role} onPositions={(next) => setDraft((d) => ({ ...d, pos: { ...d.pos, ...next } }))} onBack={() => setPlanOpen(false)} />
    );
  }

  return (
    <div style={{ ...styles.body, gap: 16 }}>
      {reader.mode === "camera" && <CameraView stream={reader.stream} />}
      <div className="ld-stage"><b>{stage.title}.</b> {stage.text}</div>
      <div className="ld-board">
        {row("enemy", "Враги", "#F06B75")}
        {row("ally", "Свои", "#35D399")}

        {picksBlock}
        {chanceBlock}
      </div>
      {floating && createPortal(<div>{picksBlock}{chanceBlock}</div>, floating.document.body)}

      <div className="rank-scroll ld-roles">
        {[0, 1, 2, 3, 4, 5].map((r) => (
          <button key={r} aria-pressed={role === r} onClick={() => { setRole(r); try { localStorage.setItem("dw_live_role", String(r)); } catch { /* не критично */ } }}>
            {r === 0 ? "Любая" : ["", "1 керри", "2 мид", "3 оффлейн", "4 саппорт", "5 саппорт"][r]}
          </button>
        ))}
        {mine.size > 0 && <button aria-pressed={mineOnly} onClick={() => setMineOnly((v) => !v)}>Мои герои</button>}
      </div>

      {(canReadScreen() || canUseCamera()) && (
        <div className="ld-read">
          {!reader.mode ? (
            <>
              {canReadScreen() && <button onClick={() => { removed.current.clear(); reader.start("screen"); }}><Monitor size={20} /> Читать с экрана</button>}
              {canUseCamera() && <button onClick={() => { removed.current.clear(); reader.start("camera"); }}><Camera size={20} /> Навести камеру</button>}
            </>
          ) : (
            <>
              <button className="on" onClick={() => reader.stop()}><X size={20} /> Остановить</button>
              <button onClick={swapSides}>Мы {mySide === "left" ? "слева" : "справа"}</button>
              {reader.mode === "screen" && typeof window !== "undefined" && window.documentPictureInPicture && !floating && <button onClick={openFloating}>Поверх игры</button>}
              <span role="status">
                {reader.status === "loading" ? "Загружаю портреты…" : `Вижу героев: ${reader.seen}${reader.unsure ? `, не узнал: ${reader.unsure}` : ""}`}
              </span>
            </>
          )}
          {reader.message && <span role="status">{reader.message}</span>}
        </div>
      )}
      {reader.mode === "screen" && <p className="pf-note" style={{ margin: 0 }}>В окне выбора укажи экран или окно Доты. Нужен оконный режим без рамки. Картинка остаётся на твоём компьютере.</p>}

      <div className="ld-input">
        <div style={{ ...styles.searchWrap, flex: 1, minWidth: 0 }}>
          <Search size={18} color="#9AA6B3" />
          <input
            style={styles.searchInput}
            placeholder={side === "enemy" ? "Враг: пудж, сф, па…" : side === "ally" ? "Свой: пудж, сф, па…" : "Бан: пудж, сф, па…"}
            value={query}
            autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && filtered?.length) choose(filtered[0].id); }}
          />
        </div>
        {Speech && (
          <button className="ld-mic" aria-pressed={voice.on} onClick={toggleVoice} aria-label={voice.on ? "Выключить голосовой ввод" : "Добавлять героев голосом"}>
            <Mic size={22} />
          </button>
        )}
      </div>
      {voice.on && <p className="pf-note" role="status">{voice.text ? `Услышал: ${voice.text}` : "Говори: «враги пудж, лина, свои акс»."}</p>}

      {draft.ally.length >= 2 && draft.enemy.length >= 2 && (
        <button className="ld-confirm" onClick={() => { reader.stop(); setPlanOpen(true); window.scrollTo(0, 0); }}>
          Подтвердить состав <small>{draft.ally.length + draft.enemy.length === 10 ? "и открыть тактику" : `отмечено ${draft.ally.length + draft.enemy.length} из 10`}</small>
        </button>
      )}

      {taken.length > draft.ban.length && <LaneBoard heroes={heroes} draft={draft} positions={positions} stats={stats} role={draft.ally.length < 5 ? role : 0} />}

      <div className="ld-tools">
        <button aria-pressed={side === "ban"} onClick={() => setSide(side === "ban" ? "enemy" : "ban")}>
          {side === "ban" ? "Отмечаю баны" : "Отметить баны"}{draft.ban.length ? `: ${draft.ban.length}` : ""}
        </button>
        {taken.length > 0 && <button onClick={() => { setDraft(EMPTY_DRAFT); setSide("enemy"); setChosen(null); removed.current.clear(); }}>Новый драфт</button>}
        {shown && <button onClick={() => onOpenCard(shown.hero.id)}>Карточка {shown.hero.localized_name}</button>}
      </div>

      {filtered ? (
        <div className="ld-grid ld-found">
          {filtered.slice(0, 12).map(cell)}
          {filtered.length === 0 && <p className="ld-hint">Такого героя нет. Попробуй другое имя.</p>}
        </div>
      ) : (
        Object.entries(ATTR).map(([key, a]) => (
          <section key={key}>
            <h2 style={{ margin: "0 0 6px", fontSize: 14, fontWeight: 600, color: a.color }}>{a.label}</h2>
            <div className="ld-grid">
              {heroes.filter((h) => h.primary_attr === key).sort((x, y) => x.localized_name.localeCompare(y.localized_name)).map(cell)}
            </div>
          </section>
        ))
      )}
      <p className="pf-note">
        Число показывает, на сколько процентных пунктов пик поднимает шанс победить против среднего, по нашей оценке. В ней сила героя, сочетание с союзниками, ответ на врагов, линия и риск контрпика. Союзник и враги с твоей линии весят больше. Обычные позиции героев и сила на линии взяты из знаний об игре, а не из статистики.
        {stats?.pro ? " Сейчас считается по профессиональным матчам, без сочетаний: статистика обычных игр не ответила." : stats ? ` Основа: ${Math.round(stats.matches / 1000)} тыс. свежих обычных матчей всех рангов.` : ""}
      </p>
    </div>
  );
}

/* ---------- styles ---------- */

/* ---------- premium ---------- */

/* No payment provider is wired up yet, so this is a local demo flag: it lets the premium
   sections be built and reviewed without pretending a purchase happened. */
/* Server-checked subscription, tied to the Steam id from login. Falls back to the local
   demo flag while no payment provider is connected. */
async function checkServerPremium(steamId64) {
  if (!steamId64) return null;
  try {
    const r = await fetch(`/api/premium-status?steamid=${encodeURIComponent(steamId64)}`);
    if (!r.ok) return null;
    const data = await r.json();
    if (data.reason === "storage_not_configured") return null;
    return data;
  } catch {
    return null;
  }
}

function usePremium() {
  const [premium, setPremium] = useState(() => {
    try {
      return localStorage.getItem("dw_premium_demo") === "1" || localStorage.getItem("dw_premium_paid") === "1";
    } catch {
      return false;
    }
  });
  const toggle = (on) => {
    setPremium(on);
    try {
      if (on) localStorage.setItem("dw_premium_demo", "1");
      else localStorage.removeItem("dw_premium_demo");
    } catch {
      // storage unavailable — flag just won't persist
    }
  };
  return [premium, toggle];
}

function PremiumLock({ title, text }) {
  return (
    <div style={styles.premiumLockCard}>
      <div style={styles.premiumLockHead}>
        <Lock size={14} color="#D9AE55" />
        <span style={{ ...styles.panelTitle, color: "#D9AE55" }}>{title}</span>
        <span style={styles.premiumTag}>Premium</span>
      </div>
      <div style={{ ...styles.mutedText, fontSize: 14 }}>{text}</div>
    </div>
  );
}

const LANE_ROLE_LABELS = { 1: "Сейф-лейн", 2: "Мид", 3: "Оффлейн", 4: "Джунгли" };

/* Hero-pair synergy needs the full roster of each match, which the match-list endpoint
   doesn't include — so it pulls per-match details. That's one request per match, hence the
   explicit opt-in button, the progress bar and a cap on how many matches are analysed. */
const SYNERGY_MATCH_LIMIT = 40;

async function fetchAllySynergy(accountId, matches, onProgress) {
  const cacheKey = `dw_synergy_${accountId}`;
  const cached = readLocalCache(cacheKey, PLAYER_TTL_MS * 8);
  if (cached) return cached;

  const recent = [...matches]
    .filter((m) => m.match_id && m.player_slot != null && m.radiant_win != null)
    .sort((a, b) => (b.start_time || 0) - (a.start_time || 0))
    .slice(0, SYNERGY_MATCH_LIMIT);

  const acc = {};
  let analysed = 0;
  let failed = 0;

  for (let i = 0; i < recent.length; i++) {
    const m = recent[i];
    try {
      const r = await rateLimitedFetch(`https://api.opendota.com/api/matches/${m.match_id}`);
      if (!r.ok) throw new Error("network");
      const detail = await r.json();
      const players = detail.players || [];
      const me = players.find((p) => String(p.account_id) === String(accountId));
      const mySlot = me ? me.player_slot : m.player_slot;
      const iAmRadiant = mySlot < 128;
      const won = iAmRadiant === detail.radiant_win;

      players.forEach((p) => {
        if (!p.hero_id) return;
        const sameTeam = (p.player_slot < 128) === iAmRadiant;
        if (!sameTeam) return;
        if (p.player_slot === mySlot) return; // skip the player themselves
        if (!acc[p.hero_id]) acc[p.hero_id] = { games: 0, wins: 0 };
        acc[p.hero_id].games += 1;
        if (won) acc[p.hero_id].wins += 1;
      });
      analysed += 1;
    } catch {
      failed += 1;
    }
    onProgress(i + 1, recent.length);
  }

  const result = { acc, analysed, failed, total: recent.length };
  try {
    writeLocalCache(cacheKey, result);
  } catch {
    // quota — recalculated next time
  }
  return result;
}

function HeroSynergyPanel({ accountId, matches, heroes }) {
  const [state, setState] = useState({ status: "idle", data: null, progress: null });

  const heroById = (id) => heroes.find((h) => h.id === id);

  async function run() {
    setState({ status: "loading", data: null, progress: { done: 0, total: SYNERGY_MATCH_LIMIT } });
    try {
      const data = await fetchAllySynergy(accountId, matches, (done, total) =>
        setState((s) => ({ ...s, progress: { done, total } }))
      );
      setState({ status: "done", data, progress: null });
      if (data.failed > 0) notify(`${data.failed} матчей не удалось разобрать — показываю остальные.`);
    } catch {
      setState({ status: "error", data: null, progress: null });
      notify("Не удалось посчитать синергию по героям.");
    }
  }

  const rows = useMemo(() => {
    if (!state.data) return [];
    return Object.entries(state.data.acc)
      .map(([heroId, v]) => ({ hero: heroById(Number(heroId)), games: v.games, winRate: v.wins / v.games }))
      .filter((r) => r.hero && r.games >= 3)
      .sort((a, b) => b.winRate - a.winRate || b.games - a.games)
      .slice(0, 12);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.data, heroes]);

  return (
    <div style={{ ...styles.panel, borderLeft: "4px solid #D9AE55" }}>
      <div style={styles.panelHeader}>
        <span style={{ ...styles.panelTitle, color: "#D9AE55" }}>Синергия по героям союзников</span>
        {state.status === "idle" && (
          <button style={{ ...styles.tourGo, marginLeft: "auto" }} onClick={run}>Посчитать</button>
        )}
        {state.status === "done" && (
          <button style={{ ...styles.tourGo, marginLeft: "auto" }} onClick={run}>Пересчитать</button>
        )}
      </div>

      {state.status === "idle" && (
        <div style={{ ...styles.mutedText, fontSize: 14 }}>
          Разберём последние {SYNERGY_MATCH_LIMIT} матчей и посмотрим, с какими героями в союзниках
          ты выигрываешь чаще. Это по одному запросу на матч, поэтому займёт около минуты.
        </div>
      )}

      {state.status === "loading" && (
        <>
          <div style={{ ...styles.mutedText, fontSize: 14, marginBottom: 8 }}>
            Разбираю матчи: {state.progress?.done ?? 0} / {state.progress?.total ?? 0}
          </div>
          <div style={styles.progressTrack}>
            <div
              style={{
                ...styles.progressFill,
                width: `${((state.progress?.done ?? 0) / (state.progress?.total || 1)) * 100}%`,
              }}
            />
          </div>
        </>
      )}

      {state.status === "error" && <div style={styles.emptyState}>Не удалось посчитать. Попробуй позже.</div>}

      {state.status === "done" && rows.length === 0 && (
        <div style={styles.emptyState}>
          Нет героев, которые встречались в союзниках хотя бы 3 раза за последние {state.data.analysed} матчей.
        </div>
      )}

      {state.status === "done" && rows.map((r) => (
        <div key={r.hero.id} style={styles.roleRow}>
          <HeroIcon hero={r.hero} style={styles.matchupIcon} />
          <span style={styles.matchupName}>{r.hero.localized_name}</span>
          <span style={styles.mutedText}>{r.games} игр</span>
          <span style={{ ...styles.rolePct, color: r.winRate >= 0.5 ? "#35D399" : "#F06B75" }}>
            {(r.winRate * 100).toFixed(0)}%
          </span>
        </div>
      ))}
    </div>
  );
}

function PremiumProfilePanels({ matches, accountId, heroes }) {
  const byLane = useMemo(() => {
    if (!Array.isArray(matches)) return [];
    const acc = {};
    matches.forEach((m) => {
      if (!m.lane_role || m.player_slot == null || m.radiant_win == null) return;
      const won = (m.player_slot < 128) === m.radiant_win;
      const key = m.lane_role;
      if (!acc[key]) acc[key] = { games: 0, wins: 0, kills: 0, deaths: 0, assists: 0 };
      acc[key].games += 1;
      if (won) acc[key].wins += 1;
      acc[key].kills += m.kills || 0;
      acc[key].deaths += m.deaths || 0;
      acc[key].assists += m.assists || 0;
    });
    return Object.entries(acc)
      .filter(([, v]) => v.games >= 3)
      .map(([lane, v]) => ({
        lane: LANE_ROLE_LABELS[lane] || `Роль ${lane}`,
        games: v.games,
        winRate: Math.round((v.wins / v.games) * 1000) / 10,
        kda: v.deaths > 0 ? ((v.kills + v.assists) / v.deaths).toFixed(2).replace(".", ",") : "—",
      }))
      .sort((a, b) => b.games - a.games);
  }, [matches]);

  const form = useMemo(() => {
    if (!Array.isArray(matches)) return [];
    const recent = [...matches]
      .filter((m) => m.start_time)
      .sort((a, b) => a.start_time - b.start_time)
      .slice(-40);
    return recent.map((m, i) => ({
      idx: i + 1,
      gpm: m.gold_per_min || 0,
      xpm: m.xp_per_min || 0,
    }));
  }, [matches]);

  return (
    <>
      <div style={{ ...styles.panel, borderLeft: "4px solid #D9AE55" }}>
        <div style={styles.panelHeader}>
          <span style={{ ...styles.panelTitle, color: "#D9AE55" }}>Разбор по линиям</span>
        </div>
        {byLane.length === 0 && <div style={styles.emptyState}>Недостаточно матчей с определённой позицией.</div>}
        {byLane.map((l) => (
          <div key={l.lane} style={styles.roleRow}>
            <span style={styles.matchupName}>{l.lane}</span>
            <span style={styles.mutedText}>{l.games} игр</span>
            <span style={{ ...styles.mutedText, minWidth: 74, textAlign: "right" }}>KDA {l.kda}</span>
            <span style={{ ...styles.rolePct, color: l.winRate >= 50 ? "#35D399" : "#F06B75" }}>
              {l.winRate}%
            </span>
          </div>
        ))}
      </div>

      <HeroSynergyPanel accountId={accountId} matches={matches} heroes={heroes} />

      {form.length > 3 && (
        <div style={{ ...styles.panel, borderLeft: "4px solid #D9AE55" }}>
          <div style={styles.panelHeader}>
            <span style={{ ...styles.panelTitle, color: "#D9AE55" }}>Форма: золото и опыт в минуту</span>
          </div>
          <div style={{ width: "100%", height: 200 }}>
            <ResponsiveContainer>
              <LineChart data={form} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2A3744" vertical={false} />
                <XAxis dataKey="idx" tick={{ fill: "#9AA6B3", fontSize: 13 }} axisLine={{ stroke: "#2A3744" }} tickLine={false} />
                <YAxis tick={{ fill: "#9AA6B3", fontSize: 13 }} axisLine={false} tickLine={false} />
                <Tooltip isAnimationActive={false}
                  contentStyle={{ background: "#202B36", border: "1px solid #2A3744", borderRadius: 10, fontSize: 14, padding: "8px 12px" }}
                    itemStyle={{ color: "#F1F4F7" }}
                    cursor={{ fill: "rgba(53,214,138,0.10)" }}
                  labelStyle={{ color: "#F1F4F7" }}
                  labelFormatter={(v) => `Матч ${v}`}
                />
                <Line isAnimationActive={false} type="monotone" dataKey="gpm" name="GPM" stroke="#D9AE55" strokeWidth={2} dot={false} />
                <Line isAnimationActive={false} type="monotone" dataKey="xpm" name="XPM" stroke="#F1F4F7" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div style={{ ...styles.mutedText, fontSize: 13, marginTop: 6 }}>
            Золото (жёлтая) и опыт (фиолетовая) в минуту.
          </div>
        </div>
      )}
    </>
  );
}

/* ---------- tab: reference (abilities + items, from dotaconstants) ---------- */

function ReferenceTab({ heroes }) {
  const [mode, setMode] = useState("abilities");
  const [heroId, setHeroId] = useState(null);
  const [query, setQuery] = useState("");
  const [state, setState] = useState({ loading: true, abilities: null, items: null, error: null });
  const [lang, setLang] = useState("ru");
  const [locale, setLocale] = useState({ loading: false, data: null, failed: false });

  useEffect(() => {
    if (heroes.length && heroId == null) setHeroId(heroes[0].id);
  }, [heroes, heroId]);

  // Russian pack is a one-time download, fetched only when RU is actually selected
  useEffect(() => {
    if (lang !== "ru" || locale.loading || locale.failed || (locale.data && !locale.data.partial)) return;
    let cancelled = false;
    setLocale((s) => ({ ...s, loading: true }));
    getRuLocale()
      .then((data) => {
        if (!cancelled) setLocale({ loading: false, data, failed: false, tried: null });
      })
      .catch((e) => {
        if (!cancelled) setLocale({ loading: false, data: null, failed: true, tried: e && e.tried });
      });
    return () => { cancelled = true; };
  }, [lang, locale.data, locale.loading, locale.failed]);

  function selectRu() {
    setLang("ru");
    // clear a previous failure so pressing RU actually retries
    if (locale.failed) setLocale({ loading: false, data: null, failed: false, tried: null });
  }

  function resetLocale() {
    try {
      localStorage.removeItem("dw_ru_all_v2");
    } catch {
      // storage unavailable — the in-memory reset below still applies
    }
    resetRuLocale();
    setLocale({ loading: false, data: null, failed: false, tried: null });
    setLang("ru");
  }

  const ru = lang === "ru" ? locale.data : null;

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    Promise.all([getAbilitiesCatalog(), getItemsCatalog()])
      .then(([ab, it]) => {
        if (!cancelled) setState({ loading: false, abilities: ab, items: it, error: null });
      })
      .catch(() => {
        if (!cancelled) setState({ loading: false, abilities: null, items: null, error: "Не удалось загрузить справочник." });
        notify("Справочник не загрузился — проверь подключение.");
      });
    return () => { cancelled = true; };
  }, []);

  const hero = heroes.find((h) => h.id === heroId) || null;

  const heroAbilityList = useMemo(() => {
    if (!state.abilities || !hero) return [];
    const entry = state.abilities.heroAbilities[hero.name];
    if (!entry || !entry.abilities) return [];
    return entry.abilities
      .map((key) => ({ key, data: state.abilities.abilities[key] }))
      .filter((a) => a.data && a.data.dname);
  }, [state.abilities, hero]);

  const itemList = useMemo(() => {
    if (!state.items) return [];
    const q = query.trim().toLowerCase();
    return Object.entries(state.items.items)
      .map(([key, data]) => ({ key, data }))
      .filter((i) => i.data && i.data.dname && i.data.cost)
      .filter((i) => {
        if (!q) return true;
        const rn = ruName(ru, i.key, true);
        return i.data.dname.toLowerCase().includes(q) || (rn ? rn.toLowerCase().includes(q) : false);
      })
      .sort((a, b) => (b.data.cost || 0) - (a.data.cost || 0))
      .slice(0, 60);
  }, [state.items, query, ru]);

  return (
    <div style={styles.body}>
      <div style={styles.segment}>
        <button
          style={{ ...styles.segmentBtn, ...(mode === "abilities" ? styles.segmentBtnActive : {}) }}
          onClick={() => setMode("abilities")}
        >
          Способности
        </button>
        <button
          style={{ ...styles.segmentBtn, ...(mode === "items" ? styles.segmentBtnActive : {}) }}
          onClick={() => setMode("items")}
        >
          Предметы
        </button>
        <span style={styles.langDivider} />
        <button
          style={{ ...styles.segmentBtn, ...(lang === "ru" ? styles.segmentBtnActive : {}) }}
          onClick={selectRu}
        >
          RU
        </button>
        <button
          style={{ ...styles.segmentBtn, ...(lang === "en" ? styles.segmentBtnActive : {}) }}
          onClick={() => setLang("en")}
        >
          EN
        </button>
      </div>

      {lang === "ru" && (locale.loading || locale.failed) && (
        <div style={locale.failed ? styles.localeError : styles.localeStatus}>
          <div>
            {locale.loading && "Загружаю русские названия…"}
            {locale.failed && "Русские названия не загрузились — показаны оригинальные"}
          </div>
          {locale.data && locale.data.counts && (
            <div style={{ marginTop: 4 }}>
              Переведено: предметы {locale.data.counts.items || 0}, герои {locale.data.counts.heroes || 0}
            </div>
          )}
          {locale.data && locale.data.diagnostics && Object.keys(locale.data.diagnostics).length > 0 && (
            <div style={styles.localeTried}>
              {Object.entries(locale.data.diagnostics).map(([k, v]) => <div key={k}>{k}: {v}</div>)}
            </div>
          )}
          {locale.tried && locale.tried.length > 0 && (
            <div style={styles.localeTried}>
              {locale.tried.map((t, i) => <div key={i}>{t}</div>)}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            {locale.failed && (
              <button style={styles.tourGo} onClick={selectRu}>Повторить</button>
            )}
            <button style={styles.tourGo} onClick={resetLocale}>Сбросить кэш и загрузить заново</button>
          </div>
        </div>
      )}

      {state.loading && <SkeletonBlock height={260} />}
      {state.error && <div style={styles.emptyState}>{state.error}</div>}

      {!state.loading && !state.error && mode === "abilities" && hero && (
        <>
          <div className="ref-pick" style={styles.heroSelectWrap}>
            <ComparePicker heroes={heroes} selectedId={heroId} onSelect={setHeroId} align="left" />
          </div>

          <div style={styles.panel}>
            <div style={styles.panelHeader}>
              <span style={styles.panelTitle}>Способности {hero.localized_name}</span>
            </div>
            {lang === "ru" && (
              <div style={{ ...styles.mutedText, fontSize: 13, marginBottom: 8 }}>
                Официального русского перевода способностей в доступных источниках нет —
                названия и описания показаны на английском.
              </div>
            )}
            {heroAbilityList.length === 0 && <div style={styles.emptyState}>Нет данных по способностям этого героя.</div>}
            {heroAbilityList.map(({ key, data }) => (
              <div key={key} style={styles.abilityRow}>
                {data.img && (
                  <img
                    src={img(data.img)}
                    alt=""
                    style={styles.abilityIcon}
                    onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
                  />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={styles.abilityName}>{ruName(ru, key, false) || data.dname}</div>
                  {ruName(ru, key, false) && <div style={styles.origName}>{data.dname}</div>}
                  {(ruDesc(ru, key, false) || data.desc) && (
                    <div style={styles.abilityDesc}>{ruDesc(ru, key, false) || data.desc}</div>
                  )}
                  {data.dmg_type && <div style={styles.abilityMeta}>Тип урона: {data.dmg_type}</div>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {!state.loading && !state.error && mode === "items" && (
        <>
          <div style={styles.searchWrap}>
            <Search size={14} color="#9AA6B3" />
            <input
              style={styles.searchInput}
              placeholder="Найти предмет…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div style={styles.panel}>
            <div style={styles.panelHeader}>
              <span style={styles.panelTitle}>Предметы</span>
            </div>
            {itemList.length === 0 && <div style={styles.emptyState}>Ничего не нашлось.</div>}
            {itemList.map(({ key, data }) => (
              <div key={key} style={styles.abilityRow}>
                {data.img && (
                  <img
                    src={img(data.img)}
                    alt=""
                    style={styles.itemIconLg}
                    onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
                  />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={styles.abilityName}>
                    {ruName(ru, key, true) || data.dname}
                    <span style={styles.itemCost}>{data.cost} золота</span>
                  </div>
                  {ruName(ru, key, true) && <div style={styles.origName}>{data.dname}</div>}
                  {(ruDesc(ru, key, true) || data.desc || data.notes) && (
                    <div style={styles.abilityDesc}>{ruDesc(ru, key, true) || data.desc || data.notes}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- tab: patch history ---------- */

/* Список патчей от Valve знает и буквенные версии. Более старые патчи и запасной
   вариант берём из OpenDota. */
let patchListPromise = null;
function getPatchList() {
  if (patchListPromise) return patchListPromise;
  patchListPromise = (async () => {
    const [valve, dota] = await Promise.all([
      fetch("/api/patch-notes?list=1").then((r) => (r.ok ? r.json() : null)).then((d) => d?.patches || []).catch(() => []),
      fetch("https://api.opendota.com/api/constants/patch").then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]);
    const known = new Set(valve.map((p) => p.name));
    const list = [
      ...valve,
      ...dota.filter((p) => p && p.name && !known.has(p.name)).map((p) => ({ name: p.name, date: new Date(p.date || 0).getTime() })),
    ].sort((a, b) => b.date - a.date);
    if (!list.length) throw new Error("network");
    return list;
  })();
  patchListPromise.catch(() => { patchListPromise = null; });
  return patchListPromise;
}

/* Запасной источник, dotaconstants: тот же текст, но на английском и с разметкой. */
function patchLine(raw) {
  const source = String(raw).replace(/\\"/g, '"');
  const text = source.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  return text ? { text, sub: /class\s*=\s*["']?subtitle/i.test(source) } : null;
}

function sectionsFromConstants(d) {
  if (!d) return [];
  const lines = (value) => flattenPatchSection(value).map(patchLine).filter(Boolean);
  if (Array.isArray(d)) return [{ title: "Изменения", groups: [{ name: null, lines: lines(d) }] }];
  const out = [{ title: "Общие изменения", groups: [{ name: null, lines: lines(d.general) }] }];
  out.push({
    title: "Предметы",
    groups: Object.entries(d.items || {}).map(([key, val]) => ({ name: prettifyPatchKey(key), lines: lines(val) })),
  });
  out.push({
    title: "Герои",
    groups: Object.entries(d.heroes || {}).map(([key, val]) => ({
      name: prettifyPatchKey(key),
      lines: val && typeof val === "object" && !Array.isArray(val)
        ? Object.entries(val).flatMap(([part, notes]) => {
            const own = lines(notes);
            if (!own.length || part === "general") return own;
            return [{ text: part === "talents" ? "Таланты" : prettifyPatchKey(part), sub: true }, ...own];
          })
        : lines(val),
    })),
  });
  return out
    .map((sec) => ({ ...sec, groups: sec.groups.filter((g) => g.lines.length > 0) }))
    .filter((sec) => sec.groups.length > 0);
}

const patchNotesCache = new Map();
async function loadPatchNotes(version) {
  if (patchNotesCache.has(version)) return patchNotesCache.get(version);
  let result = null;
  try {
    const r = await fetch(`/api/patch-notes?version=${encodeURIComponent(version)}`);
    const json = r.ok ? await r.json() : null;
    if (json?.sections?.length) result = { sections: json.sections, russian: true };
  } catch {
    // ниже попробуем запасной источник
  }
  if (!result) {
    const all = await getPatchNotes();
    result = { sections: sectionsFromConstants(all[version.replace(/\./g, "_")]), russian: false };
  }
  if (result.sections.length) patchNotesCache.set(version, result);
  return result;
}

function PatchesTab() {
  const [state, setState] = useState({ list: null, error: false });

  useEffect(() => {
    let cancelled = false;
    getPatchList()
      .then((list) => { if (!cancelled) setState({ list: list.slice(0, 80), error: false }); })
      .catch(() => { if (!cancelled) setState({ list: null, error: true }); });
    return () => { cancelled = true; };
  }, []);

  return (
    <div style={styles.body}>
      <div style={styles.panel}>
        <div style={styles.panelHeader}>
          <span style={styles.panelTitle}>История патчей</span>
        </div>
        {!state.list && !state.error && <SkeletonRows count={6} />}
        {state.error && <div style={styles.emptyState}>Список патчей не загрузился. Проверь интернет и обнови страницу.</div>}
        {(state.list || []).map((p, i) => <PatchRow key={p.name} patch={p} isLatest={i === 0} />)}
      </div>
    </div>
  );
}

function PatchRow({ patch, isLatest }) {
  const [open, setOpen] = useState(isLatest);
  const [notes, setNotes] = useState({ data: null, error: false });
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open || notes.data) return undefined;
    let cancelled = false;
    setNotes({ data: null, error: false });
    loadPatchNotes(patch.name)
      .then((data) => { if (!cancelled) setNotes({ data, error: false }); })
      .catch(() => { if (!cancelled) setNotes({ data: null, error: true }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, patch.name]);

  const q = query.trim().toLowerCase();
  const sections = (notes.data?.sections || [])
    .map((sec) => (q ? { ...sec, groups: sec.groups.filter((g) => (g.name || "").toLowerCase().includes(q)) } : sec))
    .filter((sec) => sec.groups.length > 0);

  return (
    <div style={styles.patchBlock}>
      <button style={styles.patchRowBtn} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span style={{ ...styles.patchName, color: isLatest ? "#35D399" : "#F1F4F7" }}>{patch.name}</span>
        {isLatest && <span style={styles.patchCurrent}>текущий</span>}
        <span style={styles.patchDate}>
          {patch.date ? new Date(patch.date).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }) : "—"}
        </span>
        <ChevronDown
          size={18}
          color="#9AA6B3"
          style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.18s ease", flexShrink: 0 }}
        />
      </button>

      {open && (
        <div style={{ paddingBottom: 20 }}>
          {!notes.data && !notes.error && <SkeletonRows count={4} />}
          {notes.error && <div style={styles.emptyState}>Не удалось загрузить изменения. Закрой и открой патч ещё раз.</div>}
          {notes.data && notes.data.sections.length === 0 && (
            <div style={styles.emptyState}>Списка изменений для этого патча нет.</div>
          )}
          {notes.data && notes.data.sections.length > 0 && (
            <>
              {!notes.data.russian && <p className="pf-note">Русский текст Valve сейчас недоступен, показан английский.</p>}
              <div style={{ ...styles.searchWrap, marginBottom: 8 }}>
                <Search size={16} color="#9AA6B3" />
                <input style={styles.searchInput} placeholder="Найти героя или предмет" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              {sections.length === 0 && <div style={styles.emptyState}>В этом патче такого нет.</div>}
            </>
          )}
          {sections.map((sec, si) => (
            <details key={`${sec.title}${q ? "-q" : ""}`} className="pn-sec" open={q || si === 0 ? true : undefined}>
              <summary><span className="pf-num">{sec.title}</span><span className="pf-note">{sec.groups[0].name ? sec.groups.length : ""}</span></summary>
              {sec.groups.map((g, gi) => (
                <div key={gi} className="pn-group">
                  {g.name && (
                    <h3>
                      {g.icon && <img src={`${DOTA_ART}/${g.icon}.png`} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
                      {g.name}
                    </h3>
                  )}
                  {g.lines.map((line, li) => line.sub
                    ? <h4 key={li}>{line.text}</h4>
                    : (
                      <p key={li} style={line.indent ? { marginLeft: line.indent * 16, color: "#9AA6B3" } : undefined}>
                        {line.tag && <b>{line.tag}: </b>}{line.text}
                        {line.info && <small>{line.info}</small>}
                      </p>
                    ))}
                </div>
              ))}
            </details>
          ))}
        </div>
      )}
    </div>
  );
}

function prettifyPatchKey(key) {
  if (key === "general" || key === "generic") return "Общие изменения";
  if (key === "items") return "Предметы";
  if (key === "heroes") return "Герои";
  return key
    .replace(/^npc_dota_hero_/, "")
    .replace(/^item_/, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/* ---------- tab: pricing ---------- */

const FREE_FEATURES = [
  "Карточка героя: статы, роли, матчапы",
  "Таблица контрпиков с фильтрами",
  "Драфт онлайн: подсказки во время пиков, с экрана или камеры",
  "Тактика на игру по твоему составу",
  "Топ по ролям и топ банов",
  "Драфт 5×5: перевес и рекомендация пика",
  "Справочник способностей и предметов",
  "Разбор матча по шагам, оценки игроков и анализ пиков",
  "Мои ошибки: что повторяется в последних 20 матчах, с уроками",
  "Мои игры на герое: ошибки по позициям и цели",
  "Отчёт по пати: кто с кем побеждает и что чинить каждому",
  "Проверка плана и сравнение матча с обычной игрой",
  "Автоматический разбор новых матчей после входа через Steam",
  "Профиль по Steam",
];

const PRO_FEATURES = [
  "AI-разбор всего драфта целиком, а не одного пика",
  "Углублённый профиль: тренды по позициям и периодам",
  "Синергия с конкретными союзниками",
  "История сохранённых драфтов",
  "Помесячные тренды и статистика по патчам",
  "Безлимитный пул героев",
];

function PricingTab({ onOpenLegal }) {
  const [premium, setPremium] = usePremium();
  return (
    <div style={styles.body}>
      <div style={styles.pricingHead}>
        <h2 style={styles.pricingTitle}>Тарифы</h2>
        <p style={styles.mutedText}>
          Всё, что работает на открытых данных, остаётся бесплатным. Платное — то, что стоит
          вычислительных ресурсов: AI-разборы и тяжёлые запросы к базе.
        </p>
      </div>

      <div style={styles.pricingGrid}>
        <div style={styles.panel}>
          <div style={styles.panelHeader}>
            <span style={{ ...styles.panelTitle, color: "#35D399" }}>Бесплатно</span>
          </div>
          <div style={styles.pricingPrice}>0 ₽<span style={styles.pricingPer}> / навсегда</span></div>
          {FREE_FEATURES.map((f) => (
            <div key={f} style={styles.pricingRow}>
              <Check size={14} color="#35D399" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{f}</span>
            </div>
          ))}
        </div>

        <div style={{ ...styles.panel, borderLeft: "4px solid #D9AE55" }}>
          <div style={styles.panelHeader}>
            <span style={{ ...styles.panelTitle, color: "#D9AE55" }}>Premium</span>
          </div>
          <div style={styles.pricingPrice}>
            скоро<span style={styles.pricingPer}> / в разработке</span>
          </div>
          {PRO_FEATURES.map((f) => (
            <div key={f} style={styles.pricingRow}>
              <Gem size={13} color="#D9AE55" style={{ flexShrink: 0, marginTop: 3 }} />
              <span>{f}</span>
            </div>
          ))}
          {onOpenLegal && (
            <button
              style={{ ...styles.footerLink, display: "block", marginTop: 14 }}
              onClick={() => onOpenLegal("offer")}
            >
              Условия подписки (оферта)
            </button>
          )}
          <button
            style={{ ...styles.premiumBtn, marginLeft: 0, marginTop: 14 }}
            onClick={() => setPremium(!premium)}
          >
            {premium ? <><Check size={11} /> Демо включено — выключить</> : <><Gem size={11} /> Включить демо-режим</>}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- разбор матчей ---------- */

const MATCHES_PAGE = 20;

async function fetchMatchList(accountId, limit) {
  const r = await rateLimitedFetch(
    `https://api.opendota.com/api/players/${accountId}/matches?limit=${limit}&significant=0` +
      "&project=kills&project=deaths&project=assists&project=hero_id&project=start_time" +
      "&project=duration&project=radiant_win&project=player_slot&project=game_mode" +
      "&project=lobby_type&project=gold_per_min&project=xp_per_min&project=last_hits"
  );
  if (!r.ok) throw new Error("network");
  return r.json();
}

/* Классификация матча по кривой преимущества — то же, что показывает STRATZ:
   всухую, камбек, равная игра. Считается из radiant_gold_adv, ничего не выдумано. */
/* Исход матча определяем по трём признакам сразу, как и просили:
   золото, опыт и потерянные строения. Камбек — когда победитель заметно уступал
   хотя бы по двум из трёх и всё равно выиграл. */
function classifyMatch(detail) {
  if (!detail || detail.radiant_win == null) return null;

  const winnerIsRadiant = detail.radiant_win;
  const gold = Array.isArray(detail.radiant_gold_adv) ? detail.radiant_gold_adv : null;
  const xp = Array.isArray(detail.radiant_xp_adv) ? detail.radiant_xp_adv : null;

  /* Без разобранного реплея нет ни кривой золота, ни опыта, ни списка строений.
     По одному финальному счёту исход не определить — метку не ставим вовсе. */
  if (!gold || gold.length < 5) return null;

  // всё считаем с точки зрения победителя: положительные значения — его преимущество
  const goldCurve = gold.map((g) => (winnerIsRadiant ? g : -g));
  const xpCurve = xp && xp.length === gold.length ? xp.map((v) => (winnerIsRadiant ? v : -v)) : null;

  const goldDeficit = Math.min(...goldCurve);
  const xpDeficit = xpCurve ? Math.min(...xpCurve) : 0;
  const finalGold = goldCurve[goldCurve.length - 1];

  // строения: считаем, сколько башен потерял каждый по ходу игры
  let towersLostByWinner = 0;
  let towersLostByLoser = 0;
  if (Array.isArray(detail.objectives)) {
    detail.objectives.forEach((o) => {
      if (!o) return;
      const isTower = o.type === "building_kill"
        ? String(o.key || "").includes("tower")
        : o.type === "CHAT_MESSAGE_TOWER_KILL";
      if (!isTower) return;
      // строение принадлежит стороне, противоположной той, что его снесла
      const killerRadiant = o.team === 2 || o.player_slot < 128;
      const lostByRadiant = !killerRadiant;
      if (lostByRadiant === winnerIsRadiant) towersLostByWinner += 1;
      else towersLostByLoser += 1;
    });
  }

  /* Камбек — это не только глубина ямы, но и то, как долго в ней сидели.
     Отставание в 3к, которое держалось полматча, ощущается как камбек сильнее,
     чем разовый провал на 6к в начале. */
  const behindMinutes = goldCurve.filter((v) => v < 0).length;
  const behindShare = behindMinutes / goldCurve.length;
  const lastBehindIndex = goldCurve.reduce((acc, v, i) => (v < 0 ? i : acc), -1);

  const deepDeficit = goldDeficit < -6000;
  const longBehind = behindShare >= 0.2 && goldDeficit < -2000;
  const xpBehind = xpCurve ? xpDeficit < -4000 : false;
  const towerBehind = towersLostByWinner - towersLostByLoser >= 3;

  const fmtK = (v) => `${(Math.abs(v) / 1000).toFixed(1).replace(".", ",")}к`;

  if (deepDeficit || longBehind || (xpBehind && behindShare >= 0.15)) {
    const parts = [];
    if (goldDeficit < -500) parts.push(`уступал до ${fmtK(goldDeficit)} золота`);
    if (xpBehind) parts.push(`${fmtK(xpDeficit)} опыта`);
    if (towerBehind) parts.push(`потерял на ${towersLostByWinner - towersLostByLoser} башни больше`);
    const untilMin = lastBehindIndex > 0 ? `, отыгрался к ${lastBehindIndex}-й минуте` : "";
    return {
      key: "comeback",
      label: "Камбек",
      color: "#D9AE55",
      reason: `Победитель ${parts.join(", ")}${untilMin}`,
      behindShare,
    };
  }

  const neverBehind = behindShare < 0.06;
  if (neverBehind && finalGold > 15000) {
    return {
      key: "stomp",
      label: "Всухую",
      color: "#35D399",
      reason: `Победитель вёл почти всю игру, к концу ${fmtK(finalGold)} золота перевеса`,
    };
  }

  const leadChanges = goldCurve.reduce((acc, v, i) => {
    if (i === 0) return acc;
    const prev = goldCurve[i - 1];
    return acc + ((prev < 0 && v > 0) || (prev > 0 && v < 0) ? 1 : 0);
  }, 0);

  if (leadChanges >= 3 || (Math.abs(goldDeficit) < 3000 && finalGold < 12000)) {
    return {
      key: "close",
      label: "Равная игра",
      color: "#9AA6B3",
      reason: leadChanges >= 3
        ? `Преимущество переходило ${leadChanges} раз`
        : "Разрыв по золоту почти не менялся",
    };
  }

  return {
    key: "normal",
    label: "Обычная",
    color: "#9AA6B3",
    reason: `К концу ${fmtK(finalGold)} золота перевеса`,
  };
}

/* Полный матч весит сотни килобайт. Держим его только в памяти вкладки: в localStorage
   он быстро занимал всё место, и переставало кэшироваться вообще всё остальное. */
const matchDetailCache = new Map();

/* Убираем матчи, сохранённые прошлыми версиями сайта. */
try {
  Object.keys(localStorage)
    .filter((k) => k.startsWith("dw_match_"))
    .forEach((k) => localStorage.removeItem(k));
} catch {
  // хранилище недоступно
}

const TAG_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/* Точные позиции из открытых матчей храним в браузере: там видно всех десятерых, гадать не надо.
   "p" — матч разобран, известна позиция; "u" — реплея нет, верим только делению на коров и поддержку. */
const POS_KEY = "dw_match_pos";
const readStore = (key) => { try { return JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch { return {}; } };
function rememberPositions(match) {
  try {
    if (!match?.match_id || match.players?.length !== 10) return;
    const list = positionsOf(match);
    if (list.some((v) => !v)) return;
    const trades = tradesOf(match, (i) => knownHeroes.get(match.players[i]?.hero_id)?.name);
    const store = readStore(POS_KEY);
    const two = (v) => (v == null ? "--" : String(Math.max(0, Math.min(99, Math.round(v)))).padStart(2, "0"));
    const rows = match.players.map((p, i) => {
      const team = match.players.filter((x) => (x.player_slot < 128) === (p.player_slot < 128)).reduce((t, x) => t + (x.kills || 0), 0);
      return { slot: p.player_slot, pos: list[i], trades: Math.min(9, trades[i].length), part: two(partOf((p.kills || 0) + (p.assists || 0), team) * 99), wards: (p.obs_placed != null || p.sen_placed != null) ? two((p.obs_placed || 0) + (p.sen_placed || 0)) : "--" };
    }).sort((a, b) => a.slot - b.slot);
    store[match.match_id] = (match.players.every((p) => p.lane_role) ? "p" : "u") + ["pos", "trades", "part", "wards"].map((k) => rows.map((r) => r[k]).join("")).join("");
    const ids = Object.keys(store);
    if (ids.length > 1500) ids.slice(0, ids.length - 1500).forEach((id) => delete store[id]);
    localStorage.setItem(POS_KEY, JSON.stringify(store));
  } catch { /* не критично */ }
}
function knownPosition(store, m) {
  const row = store[m.match_id];
  const at = m.player_slot < 128 ? m.player_slot : m.player_slot - 123;
  const pos = row && Number(row[1 + at]);
  const pair = (from, div = 99) => { const v = row.slice(from + at * 2, from + at * 2 + 2); return /^\d\d$/.test(v) ? Number(v) / div : null; };
  return pos ? { pos: row[0] === "p" ? pos : null, support: pos >= 4, trades: Number(row[11 + at]) || 0, part: pair(21), wards: pair(41, 1) } : null;
}

function fetchMatchDetail(matchId) {
  const id = String(matchId);
  if (matchDetailCache.has(id)) return matchDetailCache.get(id);
  // кладём в кэш сам запрос, чтобы один и тот же матч не скачивался дважды
  const request = rateLimitedFetch(`https://api.opendota.com/api/matches/${id}`).then((r) => {
    if (!r.ok) throw new Error("network");
    return r.json();
  });
  matchDetailCache.set(id, request);
  request
    .then((data) => {
      rememberPositions(data);
      // неразобранный матч могут обработать позже — его не запоминаем
      if (!Array.isArray(data.radiant_gold_adv)) matchDetailCache.delete(id);
    })
    .catch(() => matchDetailCache.delete(id));
  return request;
}

/* Помним открытый матч до закрытия вкладки: после обновления страницы вернёмся к нему. */
function readOpenMatch() {
  try { return sessionStorage.getItem("dw_open_match"); } catch { return null; }
}
function saveOpenMatch(id) {
  try {
    if (id) sessionStorage.setItem("dw_open_match", id);
    else sessionStorage.removeItem("dw_open_match");
  } catch {
    // хранилище недоступно
  }
}

function MatchesTab({ heroes, steamId, onOpenCard, initialMatch = null, shared = null }) {
  const accountId = useMemo(() => parseSteamAccountId(steamId || ""), [steamId]);
  const [manualId, setManualId] = useState("");
  const [limit, setLimit] = useState(MATCHES_PAGE);
  const [state, setState] = useState({ loading: false, list: null, error: null });
  const [openMatch, setOpenMatch] = useState(() => initialMatch || readOpenMatch());
  useEffect(() => { saveOpenMatch(openMatch); }, [openMatch]);

  const [heroFilter, setHeroFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  useEffect(() => {
    if (!accountId) return;
    let cancelled = false;
    // список не обнуляем: иначе страница схлопывается и прокрутка улетает наверх
    setState((s) => ({ ...s, loading: true, error: null }));
    fetchMatchList(accountId, limit)
      .then((list) => {
        if (!cancelled) setState({ loading: false, list, error: null });
      })
      .catch(() => {
        if (!cancelled) setState({ loading: false, list: null, error: "Не удалось загрузить историю матчей." });
      });
    return () => { cancelled = true; };
  }, [accountId, limit]);

  const [tags, setTags] = useState({});

  /* Метки требуют деталей каждого матча — грузим их фоном по несколько штук,
     чтобы список появлялся сразу, а подписи подтягивались следом. */
  useEffect(() => {
    if (!state.list || state.list.length === 0) return;
    let cancelled = false;
    const queue = state.list.map((m) => m.match_id).filter((id) => id && !(id in tags));
    if (queue.length === 0) return;

    (async () => {
      let cursor = 0;
      async function worker() {
        while (cursor < queue.length && !cancelled) {
          const id = queue[cursor++];
          try {
            let tag = readLocalCache(`dw_tag_${id}`, TAG_TTL_MS);
            if (!tag) {
              tag = classifyMatch(await fetchMatchDetail(id));
              if (tag) writeLocalCache(`dw_tag_${id}`, tag);
            }
            if (!cancelled) setTags((t) => ({ ...t, [id]: tag }));
          } catch {
            if (!cancelled) setTags((t) => ({ ...t, [id]: null }));
          }
        }
      }
      await Promise.all([worker(), worker()]);
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.list]);

  const heroById = (id) => heroes.find((h) => h.id === id);

  const playedHeroes = useMemo(() => {
    if (!state.list) return [];
    const ids = [...new Set(state.list.map((m) => m.hero_id).filter(Boolean))];
    return ids
      .map((id) => heroById(id))
      .filter(Boolean)
      .sort((a, b) => a.localized_name.localeCompare(b.localized_name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.list, heroes]);

  const filtered = useMemo(() => {
    if (!state.list) return [];
    const fromTs = dateFrom ? new Date(dateFrom).getTime() / 1000 : null;
    const toTs = dateTo ? new Date(dateTo).getTime() / 1000 + 86400 : null;
    return state.list.filter((m) => {
      if (heroFilter !== "all" && String(m.hero_id) !== heroFilter) return false;
      if (fromTs && m.start_time < fromTs) return false;
      if (toTs && m.start_time > toTs) return false;
      return true;
    });
  }, [state.list, heroFilter, dateFrom, dateTo]);

  /* Картинки героев из первых матчей готовим заранее, чтобы разбор открывался сразу с ними. */
  useEffect(() => {
    if (!state.list || openMatch) return undefined;
    const timer = setTimeout(() => state.list.slice(0, 5).forEach((m) => warmArt(heroById(m.hero_id))), 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.list, openMatch]);

  const wins = filtered.filter((m) => (m.player_slot < 128) === m.radiant_win).length;
  const dayLabel = (m) => (m.start_time ? new Date(m.start_time * 1000).toLocaleDateString("ru-RU", { day: "numeric", month: "long" }) : "Без даты");

  if (!accountId) {
    return (
      <div style={styles.body}>
        {!openMatch && <div style={styles.panel}>
          <div style={styles.panelHeader}>
            <span style={styles.panelTitle}>Разбор матчей</span>
          </div>
          <p style={styles.legalText}>
            Войди через Steam — история матчей подтянется сама, вводить номера не придётся.
          </p>
          <div style={styles.profileForm}>
            <a href="/api/steam-login" className="btn-lift" style={styles.steamLoginBtn}>
              Войти через Steam
            </a>
          </div>

          <div style={{ ...styles.mutedText, fontSize: 14, marginTop: 16 }}>
            Или открой конкретный матч по номеру:
          </div>
          <div style={styles.profileForm}>
            <input
              style={styles.profileInput}
              placeholder="Номер матча"
              value={manualId}
              onChange={(e) => setManualId(e.target.value)}
            />
            <button
              className="btn-lift"
              style={styles.homeCta}
              onClick={() => manualId.trim() && setOpenMatch(manualId.trim())}
            >
              Открыть <ArrowRight size={16} />
            </button>
          </div>
        </div>}

        {openMatch && (
          <MatchDetail key={openMatch} matchId={openMatch} viewSlot={shared && shared.id === openMatch ? shared.slot : null} heroes={heroes} accountId={accountId} onClose={() => setOpenMatch(null)} onOpenCard={onOpenCard} />
        )}
      </div>
    );
  }

  return (
    <div style={styles.body}>
      {openMatch ? (
        <MatchDetail key={openMatch} matchId={openMatch} viewSlot={shared && shared.id === openMatch ? shared.slot : null} heroes={heroes} accountId={accountId} onClose={() => setOpenMatch(null)} onOpenCard={onOpenCard} />
      ) : (
        <>
          <div className="pf-hero">
            <div>
              <div className="pf-num pf-big">
                <span style={{ color: "#35D399" }}>{wins}</span>:<span style={{ color: "#F06B75" }}>{filtered.length - wins}</span>
              </div>
              <div>побед и поражений в {filtered.length} {plural(filtered.length, "матче", "матчах", "матчах")} из списка</div>
            </div>
          </div>

          <div className="pf-filters pf-dates">
            <label>Герой
              <select style={styles.filterInput} value={heroFilter} onChange={(e) => setHeroFilter(e.target.value)}>
                <option value="all">Все герои</option>
                {playedHeroes.map((h) => (
                  <option key={h.id} value={String(h.id)}>{h.localized_name}</option>
                ))}
              </select>
            </label>
            <label>С даты
              <input type="date" className={dateFrom ? "" : "empty"} style={styles.filterInput} value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </label>
            <label>По дату
              <input type="date" className={dateTo ? "" : "empty"} style={styles.filterInput} value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </label>
            {(heroFilter !== "all" || dateFrom || dateTo) && (
              <button style={styles.tourGo} onClick={() => { setHeroFilter("all"); setDateFrom(""); setDateTo(""); }}>
                Сбросить
              </button>
            )}
          </div>

          <div>
            {state.loading && !state.list && <SkeletonRows count={6} />}
            {state.error && <div style={styles.emptyState}>{state.error}</div>}
            {!state.loading && !state.error && state.list && filtered.length === 0 && (
              <div style={styles.emptyState}>Матчей по этим фильтрам нет.</div>
            )}

            {filtered.map((m, index) => {
              const hero = heroById(m.hero_id);
              const won = (m.player_slot < 128) === m.radiant_win;
              const day = dayLabel(m);
              const newDay = index === 0 || dayLabel(filtered[index - 1]) !== day;
              const tag = tags[m.match_id];
              return (
                <React.Fragment key={m.match_id}>
                  {newDay && <div className="pf-day"><span className="pf-num" style={{ fontSize: 26 }}>{day}</span></div>}
                  <button className="pf-row pf-match" onPointerDown={() => warmArt(hero)} onClick={() => setOpenMatch(String(m.match_id))}>
                    <HeroIcon hero={hero} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontWeight: 600 }}>{hero ? hero.localized_name : "Герой"}</span>
                      <span style={{ display: "block", color: "#9AA6B3", fontSize: 14 }}>
                        <span style={{ whiteSpace: "nowrap" }}>{Math.round((m.duration || 0) / 60)} мин</span>
                        {tag && <>{" "}<span style={{ color: tag.color, whiteSpace: "nowrap" }}>{tag.label}</span></>}
                      </span>
                    </span>
                    <span className="pf-num" style={{ fontSize: 24, whiteSpace: "nowrap" }}>{m.kills} / {m.deaths} / {m.assists}</span>
                    <span className="pf-num" style={{ flex: "0 0 74px", textAlign: "right", fontSize: 22, color: won ? "#35D399" : "#F06B75" }} title={won ? "Победа" : "Поражение"}>
                      {won ? "Победа" : "Пораж."}
                    </span>
                  </button>
                </React.Fragment>
              );
            })}

            {state.loading && state.list && (
              <div style={{ ...styles.mutedText, fontSize: 14, marginTop: 10 }}>Загружаю ещё…</div>
            )}

            {!state.loading && state.list && state.list.length >= limit && (
              <button style={{ ...styles.tourGo, marginTop: 12 }} onClick={() => setLimit((l) => l + MATCHES_PAGE)}>
                Показать ещё {MATCHES_PAGE}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* OpenDota разбирает реплеи не для всех матчей. Этот запрос ставит матч в очередь —
   после обработки появятся драки, полученный урон и кривая преимущества. */
async function requestMatchParse(matchId) {
  // разбор стоит у OpenDota как десять обычных обращений, учитываем это в общем лимите
  for (let i = 0; i < PARSE_COST; i += 1) rateTimestamps.push(Date.now());
  const r = await fetch(`https://api.opendota.com/api/request/${matchId}`, { method: "POST" });
  if (!r.ok) throw new Error("network");
  try { localStorage.setItem(`dw_parse_req_${matchId}`, String(Date.now())); } catch { /* не критично */ }
  window.dispatchEvent(new CustomEvent("dw-parse", { detail: String(matchId) }));
  return r.json().catch(() => ({}));
}

/* ---------- автоматический разбор ---------- */

const PARSE_COST = 10;
const AUTO_PARSE_MAX = 10;
const AUTO_PARSE_EVERY = 30 * 60 * 1000;

/* Находим свежие матчи без разбора и по одному ставим в очередь. Идём медленно и только
   когда лимит свободен, чтобы не мешать страницам. Реплеи старше двух недель уже удалены. */
async function autoParse(accountId, isStopped) {
  const r = await rateLimitedFetch(`https://api.opendota.com/api/players/${accountId}/matches?limit=20&significant=0&project=version&project=start_time&project=duration`);
  if (!r.ok) return;
  const rows = await r.json();
  const asked = (id) => { try { return Date.now() - Number(localStorage.getItem(`dw_parse_req_${id}`) || 0) < 24 * 3600 * 1000; } catch { return true; } };
  const queue = (Array.isArray(rows) ? rows : [])
    .filter((m) => "version" in m && m.version == null && m.duration > 600 && m.start_time > Date.now() / 1000 - 13 * 86400 && !asked(m.match_id))
    .slice(0, AUTO_PARSE_MAX);
  for (const m of queue) {
    for (;;) {
      if (isStopped()) return;
      const now = Date.now();
      while (rateTimestamps.length && now - rateTimestamps[0] > RATE_WINDOW_MS) rateTimestamps.shift();
      if (rateTimestamps.length <= 15) break;
      await new Promise((res) => setTimeout(res, 5000));
    }
    if (asked(m.match_id)) continue; // успела другая вкладка или сам игрок
    try { await requestMatchParse(m.match_id); } catch { return; } // лимит или сбой: продолжим в следующий раз
    await new Promise((res) => setTimeout(res, 3000));
  }
}

function useAutoParse(accountId) {
  useEffect(() => {
    if (!accountId) return undefined;
    let stopped = false, busy = false;
    const run = async () => {
      if (busy || stopped) return;
      busy = true;
      try { await autoParse(accountId, () => stopped); } catch { /* в следующий раз */ }
      busy = false;
    };
    const first = setTimeout(run, 8000); // сначала грузится страница
    const timer = setInterval(run, AUTO_PARSE_EVERY);
    return () => { stopped = true; clearTimeout(first); clearInterval(timer); };
  }, [accountId]);
}

/* Сколько матчей из списка уже стоит в очереди на разбор. */
function useAskedCount(ids) {
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump((n) => n + 1);
    window.addEventListener("dw-parse", on);
    return () => window.removeEventListener("dw-parse", on);
  }, []);
  return ids.filter((id) => { try { return localStorage.getItem(`dw_parse_req_${id}`); } catch { return false; } }).length;
}

function ParseRequestBlock({ matchId, startTime, onCheck }) {
  const storageKey = `dw_parse_req_${matchId}`;

  // запрос запоминаем: иначе после перезагрузки кнопка снова активна и кажется, что ничего не произошло
  const [state, setState] = useState(() => {
    try {
      const at = localStorage.getItem(storageKey);
      if (at) return { status: "queued", error: null, at: Number(at) };
    } catch {
      // хранилище недоступно
    }
    return { status: "idle", error: null };
  });

  async function run() {
    setState({ status: "loading", error: null });
    try {
      await requestMatchParse(matchId);
      const now = Date.now();
      try {
        localStorage.setItem(storageKey, String(now));
      } catch {
        // не критично
      }
      setState({ status: "queued", error: null, at: now });
    } catch {
      setState({ status: "error", error: "Не удалось поставить матч в очередь" });
    }
  }

  // матч мог попасть в очередь сам, пока страница открыта
  useEffect(() => {
    const on = (e) => { if (e.detail === String(matchId)) setState({ status: "queued", error: null, at: Date.now() }); };
    window.addEventListener("dw-parse", on);
    return () => window.removeEventListener("dw-parse", on);
  }, [matchId]);

  const [checking, setChecking] = useState(false);
  const [checkedAt, setCheckedAt] = useState(null);

  /* Проверяем на месте, без перезагрузки: матч остаётся открытым. */
  async function recheck() {
    setChecking(true);
    try {
      await onCheck();
    } catch {
      // сеть моргнула — попробуем при следующей проверке
    }
    setChecking(false);
    setCheckedAt(Date.now());
  }

  /* Пока матч в очереди, раз в 30 секунд проверяем сами, но не дольше 15 минут. */
  useEffect(() => {
    if (state.status !== "queued") return undefined;
    const timer = setInterval(() => {
      if (Date.now() - (state.at || 0) > 15 * 60 * 1000) return clearInterval(timer);
      if (!document.hidden) recheck();
    }, 30000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, state.at]);

  const bigButton = { ...styles.homeCta, width: "100%", minHeight: 52, marginTop: 14, justifyContent: "center", fontSize: 17 };

  /* Valve удаляет реплеи примерно через две недели — для старых матчей разбор
     невозможен в принципе, и предлагать его бессмысленно. */
  const REPLAY_LIFETIME_DAYS = 14;
  const ageDays = startTime ? (Date.now() / 1000 - startTime) / 86400 : null;
  const replayGone = ageDays != null && ageDays > REPLAY_LIFETIME_DAYS;

  if (replayGone) {
    return (
      <div style={styles.parseBlock}>
        <div style={{ ...styles.mutedText, fontSize: 14 }}>
          Подробных данных по этому матчу нет и уже не будет: Valve хранит реплеи около
          двух недель, а этому матчу {Math.round(ageDays)} дн. Доступны только счёт,
          герои и итоги игроков.
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: "#202B36", borderTop: "3px solid #35D399", padding: 20 }}>
      <h2 className="pf-h">{state.status === "queued" ? "Реплей разбирается" : "Открой полный разбор"}</h2>
      {state.status !== "queued" && (
        <div style={{ ...styles.mutedText, fontSize: 14 }}>
          Реплей ещё не разобран, поэтому драк, оценок и перевеса по золоту пока нет.
          Запроси разбор, обычно он занимает несколько минут.
        </div>
      )}
      {(state.status === "idle" || state.status === "error") && (
        <button style={bigButton} onClick={run}>Запросить разбор</button>
      )}
      {state.status === "loading" && (
        <div style={{ ...styles.mutedText, fontSize: 14, marginTop: 8 }}>Отправляю запрос…</div>
      )}
      {state.status === "queued" && (
        <>
          <div style={{ ...styles.mutedText, fontSize: 14, marginTop: 8, color: "#35D399" }}>
            Матч в очереди на разбор
            {state.at ? ` с ${new Date(state.at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}` : ""}.
            Страница проверяет готовность сама и покажет разбор, как только он появится.
          </div>
          <button style={bigButton} onClick={recheck} disabled={checking}>
            {checking ? "Проверяю…" : "Проверить готовность"}
          </button>
          {checkedAt && !checking && (
            <div role="status" style={{ ...styles.mutedText, fontSize: 14, marginTop: 6 }}>
              Пока не готов. Проверено в {new Date(checkedAt).toLocaleTimeString("ru-RU")}.
            </div>
          )}
          {Date.now() - (state.at || 0) > 15 * 60 * 1000 && (
            <button style={{ ...styles.tourGo, marginTop: 10 }} onClick={run}>Запросить ещё раз</button>
          )}
        </>
      )}
      {state.status === "error" && (
        <div style={{ ...styles.mutedText, fontSize: 14, marginTop: 8, color: "#F06B75" }}>{state.error}</div>
      )}
    </div>
  );
}

/* Главное из матча для одного игрока: лучший момент, главная ошибка и события для кривой. */
function matchHighlights(match, me, heroById) {
  const { steps, habits } = buildSteps(match, me, heroById, null, null);
  const byWeight = [...steps].sort((a, b) => b.weight - a.weight);
  const good = byWeight.find((x) => x.good), badStep = byWeight.find((x) => x.bad && !x.roshan);
  const habit = habits[0];
  return {
    good: good ? { title: good.verdict, time: good.time, tip: good.action } : null,
    bad: habit ? { title: habit.title, times: habit.at, lesson: habit.key } : badStep ? { title: badStep.verdict, times: [badStep.time], tip: badStep.action } : null,
    events: byWeight.slice(0, 4).sort((a, b) => a.time - b.time),
    habits, mistakes: steps.filter((x) => x.bad && !x.roshan),
  };
}

/* Перевес команды по золоту с пронумерованными событиями. */
function MatchCurve({ values, events, label }) {
  const box = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const measure = () => setW(box.current?.clientWidth || 0);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const h = w < 600 ? 170 : 270, n = values.length - 1;
  const top = Math.max(0, ...values), low = Math.min(0, ...values), span = Math.max(2000, top - low);
  const pad = 24, zero = pad + ((top + (span - (top - low)) / 2) / span) * (h - pad * 2);
  const x = (i) => 18 + (Math.min(i, n) / n) * (w - 36), y = (v) => zero - (v / span) * (h - pad * 2);
  const at = (min) => { const i = Math.min(n, Math.max(0, min)), k = Math.floor(i); return values[k] + ((values[k + 1] ?? values[k]) - values[k]) * (i - k); };
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const area = `${line}L${x(n)} ${zero}L${x(0)} ${zero}Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(t * n));
  return (
    <div ref={box}>
      {w > 0 && (
        <svg width={w} height={h + 22} role="img" aria-label={label} style={{ display: "block" }}>
          <clipPath id="mcUp"><rect width={w} height={Math.max(0, zero)} /></clipPath>
          <clipPath id="mcDown"><rect y={zero} width={w} height={h} /></clipPath>
          <path d={area} fill="#35D399" opacity="0.26" clipPath="url(#mcUp)" /><path d={area} fill="#F06B75" opacity="0.28" clipPath="url(#mcDown)" />
          <path d={`M18 ${zero}H${w - 18}`} stroke="#4A5866" strokeWidth="2" />
          <path d={line} fill="none" stroke="#35D399" strokeWidth="3.5" strokeLinejoin="round" clipPath="url(#mcUp)" /><path d={line} fill="none" stroke="#F06B75" strokeWidth="3.5" strokeLinejoin="round" clipPath="url(#mcDown)" />
          {events.map((e, i) => (
            <g key={e.time} transform={`translate(${x(e.time / 60)} ${y(at(e.time / 60))})`}>
              <path d="M0-17 14-8.500V8.500L0 17-14 8.500V-8.500Z" fill={e.good ? "#35D399" : e.bad ? "#F06B75" : "#F1F4F7"} stroke="#171F28" strokeWidth="3" />
              <text className="pf-num" textAnchor="middle" y="6" fontSize="19" fill="#0B0F14">{i + 1}</text>
            </g>
          ))}
          {ticks.map((t, i) => <text key={t} x={x(t)} y={h + 16} fontSize="14" fill="#9AA6B3" textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}>{t}{i === 4 ? " мин" : ""}</text>)}
        </svg>
      )}
    </div>
  );
}

const MATCH_PARTS = [["main", "Обзор"], ["draft", "Драфт"], ["time", "Хронология"], ["gold", "Экономика"], ["build", "Сборка"], ["people", "Игроки"], ["learn", "Ошибки и уроки"]];

function MatchDetail({ matchId, heroes, accountId: ownId, viewSlot = null, onClose, onOpenCard }) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [itemCatalog, setItemCatalog] = useState(null);
  const [stepMode, setStepMode] = useState(false);
  const [part, setPart] = useState("main");

  useEffect(() => {
    let cancelled = false;
    getItemsCatalog()
      .then((cat) => { if (!cancelled) setItemCatalog(cat); })
      .catch(() => { /* без каталога просто не покажем предметы */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setState({ loading: true, data: null, error: null });
    fetchMatchDetail(matchId)
      .then((data) => {
        if (!cancelled) setState({ loading: false, data, error: null });
      })
      .catch(() => {
        if (!cancelled) setState({ loading: false, data: null, error: "Не удалось загрузить матч." });
      });
    return () => { cancelled = true; };
  }, [matchId]);

  /* Тихо запрашиваем свежую версию матча. Экран меняется, только если разбор готов. */
  async function refresh() {
    const r = await fetch(`https://api.opendota.com/api/matches/${matchId}`, { cache: "no-store" });
    if (!r.ok) throw new Error("network");
    const data = await r.json();
    if (!Array.isArray(data.radiant_gold_adv)) return;
    matchDetailCache.set(String(matchId), Promise.resolve(data));
    setState({ loading: false, data, error: null });
    notify("Разбор матча готов");
  }

  const heroById = (id) => heroes.find((h) => h.id === id);
  /* У скрытых профилей нет номера. Даём им временный, чтобы посмотреть матч глазами любого игрока. */
  const m = useMemo(() => (state.data && Array.isArray(state.data.players)
    ? { ...state.data, players: state.data.players.map((p) => (p.account_id ? p : { ...p, account_id: `slot${p.player_slot}` })) }
    : state.data), [state.data]);
  const [picked, setPicked] = useState(viewSlot);
  const ownSlot = (m?.players || []).find((p) => ownId && String(p.account_id) === String(ownId))?.player_slot;
  const viewer = (m?.players || []).find((p) => p.player_slot === (picked ?? ownSlot)) || null;
  const accountId = viewer ? String(viewer.account_id) : ownId;
  const isOwn = viewer != null && viewer.player_slot === ownSlot;

  async function share() {
    const hero = viewer && heroById(viewer.hero_id);
    const url = `${window.location.origin}/m/${matchId}${viewer ? `?s=${viewer.player_slot}` : ""}`;
    const title = hero ? `Разбор матча: ${hero.localized_name}` : "Разбор матча Dota 2";
    if (navigator.share) {
      try { await navigator.share({ title, url }); return; } catch (e) { if (e?.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); notify("Ссылка на разбор скопирована"); } catch { window.prompt("Скопируй ссылку на разбор", url); }
  }

  const advantage = useMemo(() => {
    if (!m || !Array.isArray(m.radiant_gold_adv)) return [];
    return m.radiant_gold_adv.map((g, i) => ({
      minute: i,
      gold: g,
      xp: Array.isArray(m.radiant_xp_adv) ? m.radiant_xp_adv[i] : null,
    }));
  }, [m]);

  /* Срезы на ключевых минутах: сразу видно, кто вёл в начале, середине и в затяжной игре. */
  const checkpoints = useMemo(() => {
    if (advantage.length === 0) return [];
    return [10, 30, 60]
      .filter((min) => min < advantage.length)
      .map((min) => {
        const row = advantage[min];
        return { minute: min, gold: row.gold, xp: row.xp };
      });
  }, [advantage]);

  const draft = useDraftReview(m, heroes, accountId);
  const slotPositions = m && Array.isArray(m.radiant_gold_adv)
    ? Object.fromEntries(positionsOf(m).map((pos, i) => [m.players[i].player_slot, pos]))
    : {};
  const parsed = Array.isArray(m?.teamfights) && m.teamfights.length > 0;
  const replay = Array.isArray(m?.radiant_gold_adv);
  const me = viewer ? m.players.indexOf(viewer) : -1;
  const hero = viewer && heroById(viewer.hero_id);
  const ours = viewer ? viewer.player_slot < 128 : true;
  const won = m && m.radiant_win === ours;
  const tag = m && classifyMatch(m);
  const benchReady = useBenchFor(replay ? m : null);
  const scores = useMemo(() => (replay && benchReady && m.players.length === 10 ? rateMatch(m).map((r) => r.score) : null), [m, replay, benchReady]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const best = useMemo(() => (parsed && me >= 0 ? matchHighlights(m, me, heroById) : null), [m, me, parsed, heroes]);
  const tabs = MATCH_PARTS.filter(([key]) => (key === "time" || key === "gold" ? replay : key === "draft" ? draft.available || parsed : key === "learn" ? viewer : key === "build" ? viewer && Array.isArray(viewer.purchase_log) : true));
  const now = tabs.some(([key]) => key === part) ? part : "main";
  const clocks = (list) => [...new Set(list)].slice(0, 4).map(fmtClock).join(", ");
  const team = (radiant) => (
    <div className="vw-team">
      <b className="pf-num" style={{ color: radiant ? "#35D399" : "#F06B75" }}>{radiant ? "Radiant" : "Dire"}</b>
      <div>
        {m.players.map((p, i) => ((p.player_slot < 128) !== radiant ? null : (
          <button key={p.player_slot} aria-pressed={viewer?.player_slot === p.player_slot} title={heroById(p.hero_id)?.localized_name}
            aria-label={`Разобрать игру: ${heroById(p.hero_id)?.localized_name || i + 1}`} onClick={() => setPicked(p.player_slot)}>
            <span><HeroIcon hero={heroById(p.hero_id)} /></span>
            {scores && <b className="pf-num" style={{ color: scores[i] >= 7 ? "#35D399" : scores[i] < 4.5 ? "#F06B75" : "#F1F4F7" }}>{scores[i].toFixed(1).replace(".", ",")}</b>}
          </button>
        )))}
      </div>
    </div>
  );

  return (
    <>
      <div style={styles.matchTopBar}>
        <button style={styles.tourGo} onClick={onClose}>← К списку</button>
        <span style={{ ...styles.mutedText, whiteSpace: "nowrap" }}>№ {matchId}</span>
        {m && <button style={styles.tourGo} onClick={share}>Поделиться</button>}
      </div>

      {state.loading && <div style={styles.panel}><SkeletonRows count={8} /></div>}
      {state.error && <div style={styles.panel}><div style={styles.emptyState}>{state.error}</div></div>}

      {m && (
        <>
          <section className={`md-head${hero ? "" : " bare"}`}>
            {hero && <div className="md-art"><HeroArt key={hero.id} hero={hero} /></div>}
            <div className="md-text">
              <div className="md-title">
                <div>
                  <h1 className="pf-num" style={{ color: viewer ? (won ? "#35D399" : "#F06B75") : "#F1F4F7" }}>{viewer ? (won ? "Победа" : "Поражение") : `Победа ${m.radiant_win ? "Radiant" : "Dire"}`}</h1>
                  <p>{[hero && hero.localized_name, viewer && !isOwn && viewer.personaname, viewer && `${viewer.kills}/${viewer.deaths}/${viewer.assists}`, `${Math.round((m.duration || 0) / 60)} мин`, m.radiant_score != null && m.dire_score != null && `счёт ${m.radiant_score}:${m.dire_score}`].filter(Boolean).join(", ")}</p>
                  {m.start_time > 0 && <p className="m">{new Date(m.start_time * 1000).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>}
                </div>
                {scores && me >= 0 && <div className="md-score hx pf-num" title="Оценка DraftHex из 10" style={{ background: scores[me] >= 7 ? "#35D399" : scores[me] < 4.5 ? "#F06B75" : "#F1F4F7" }}>{scores[me].toFixed(1).replace(".", ",")}</div>}
              </div>
              {best && now === "main" && (
                <div className="md-two">
                  <div><b style={{ color: "#35D399" }}>Лучший момент</b><p>{best.good ? `${best.good.title}, ${fmtClock(best.good.time)}` : "Ярких моментов в данных нет"}</p></div>
                  <div><b style={{ color: "#F06B75" }}>Главная ошибка</b><p>{best.bad ? `${best.bad.title}: ${clocks(best.bad.times)}` : "Явных ошибок в данных нет"}</p></div>
                </div>
              )}
            </div>
          </section>

          {!replay && <ParseRequestBlock key={matchId} matchId={matchId} startTime={m.start_time} onCheck={refresh} />}

          <div className="rank-scroll" style={styles.segment}>
            {tabs.map(([key, label]) => (
              <button key={key} aria-pressed={now === key} style={{ ...styles.segmentBtn, ...(now === key ? styles.segmentBtnActive : {}) }} onClick={() => setPart(key)}>{label}</button>
            ))}
          </div>

          {(!viewer || ["main", "people", "learn", "build"].includes(now)) && <section className="vw">
            <span>{viewer ? <>Смотрим за игрока <b>{hero?.localized_name || "Герой"}</b>{isOwn ? " (это ты)" : viewer.personaname ? ` (${viewer.personaname})` : ""}. Нажми на другого, чтобы разобрать его игру.</> : "Выбери, чью игру разобрать"}</span>
            <div className="vw-teams">{team(true)}{team(false)}</div>
          </section>}

          {now === "main" && (
            <>
              {advantage.length > 3 && (
                <section style={styles.panel}>
                  <h2 className="pf-h">Как менялась игра</h2>
                  <p style={{ margin: "0 0 10px", color: "#9AA6B3" }}>Перевес по золоту: выше линии ведёт {viewer ? (isOwn ? "твоя команда" : "его команда") : "Radiant"}.{tag ? ` ${tag.label}: ${tag.reason[0].toLowerCase()}${tag.reason.slice(1)}.` : ""}</p>
                  <MatchCurve values={advantage.map((a) => (ours ? a.gold : -a.gold))} events={best ? best.events : []} label="Перевес по золоту в течение матча" />
                  {best && best.events.length > 0 && (
                    <div className="md-events">
                      {best.events.map((e, i) => (
                        <div key={e.time}><i className="hx pf-num" style={{ background: e.good ? "#35D399" : e.bad ? "#F06B75" : "#F1F4F7" }}>{i + 1}</i><p><b>{fmtClock(e.time)} {e.verdict}</b>{e.facts ? `${e.facts[0]} ${e.action}` : e.action}</p></div>
                      ))}
                    </div>
                  )}
                </section>
              )}
              {parsed && (
                <button style={{ ...styles.homeCta, marginTop: 0 }} onClick={() => setStepMode(true)}>
                  Разобрать по шагам <ArrowRight size={18} />
                </button>
              )}
              {best?.bad?.lesson && (
                <section className="mh-main">
                  <h2 className="pf-h">На следующую игру</h2>
                  <Lesson id={best.bad.lesson} />
                </section>
              )}
              {!replay && (
<div className="two-col" style={styles.twoCol}>
            <MatchTeam title="Radiant" color="#35D399" positions={slotPositions} players={(m.players || []).filter((p) => p.player_slot < 128)} heroById={heroById} onOpenCard={onOpenCard} itemCatalog={itemCatalog} />
            <MatchTeam title="Dire" color="#F06B75" positions={slotPositions} players={(m.players || []).filter((p) => p.player_slot >= 128)} heroById={heroById} onOpenCard={onOpenCard} itemCatalog={itemCatalog} />
          </div>
              )}
            </>
          )}

          {now === "draft" && (
            <>
              {draft.available && <div style={styles.panel}><h2 className="pf-h">Разбор пиков</h2><DraftReview draft={draft} match={m} /></div>}
              {parsed && viewer && <PlanCheck key={`plan${viewer.player_slot}`} match={m} me={me} heroById={heroById} itemCatalog={itemCatalog} />}
            </>
          )}

          {now === "time" && (
            <>
              <TeamfightsPanel key={matchId} match={m} heroById={heroById} itemCatalog={itemCatalog} />
              <TimelinePanel match={m} heroById={heroById} itemCatalog={itemCatalog} />
            </>
          )}

          {now === "build" && <BuildPanel key={`b${viewer.player_slot}`} match={m} me={me} heroById={heroById} own={isOwn} />}

          {now === "gold" && (
            <>
          {advantage.length > 3 && (
            <div style={styles.panel}>
              <div style={styles.panelHeader}>
                <span style={styles.panelTitle}>Преимущество Radiant по минутам</span>
              </div>
              {(() => {
                const last = advantage[advantage.length - 1] || {};
                const g = last.gold || 0;
                const x = last.xp || 0;
                return (
                  <div style={styles.advSummary}>
                    <span style={{ ...styles.advChip, color: "#D9AE55", borderColor: "#4A3D1E" }}>
                      {g >= 0 ? "+" : "−"}{Math.abs(Math.round(g / 100) / 10)}к золота
                    </span>
                    <span style={{ ...styles.advChip, color: "#F1F4F7", borderColor: "#3A4857" }}>
                      {x >= 0 ? "+" : "−"}{Math.abs(Math.round(x / 100) / 10)}к опыта
                    </span>
                    <span style={{ ...styles.mutedText, fontSize: 13 }}>
                      {g >= 0 ? "в пользу Radiant" : "в пользу Dire"}
                    </span>
                  </div>
                );
              })()}

              <div style={{ width: "100%", height: 220 }}>
                <ResponsiveContainer>
                  <ComposedChart data={advantage} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="advGold" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#35D399" stopOpacity="0.35" />
                        <stop offset="50%" stopColor="#35D399" stopOpacity="0.02" />
                        <stop offset="50%" stopColor="#F06B75" stopOpacity="0.02" />
                        <stop offset="100%" stopColor="#F06B75" stopOpacity="0.35" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2A3744" vertical={false} />
                    <XAxis dataKey="minute" tick={{ fill: "#9AA6B3", fontSize: 13 }} axisLine={{ stroke: "#2A3744" }} tickLine={false} />
                    <YAxis tick={{ fill: "#9AA6B3", fontSize: 13 }} axisLine={false} tickLine={false} />
                    <Tooltip isAnimationActive={false}
                      contentStyle={{ background: "#202B36", border: "1px solid #2A3744", borderRadius: 10, fontSize: 14, padding: "8px 12px" }}
                      itemStyle={{ color: "#F1F4F7" }}
                      labelStyle={{ color: "#F1F4F7" }}
                      labelFormatter={(v) => `${v} минута`}
                      formatter={(v, n) => [v > 0 ? `+${v}` : v, n === "gold" ? "Золото" : "Опыт"]}
                    />
                    <Area isAnimationActive={false} type="monotone" dataKey="gold" stroke="#D9AE55" strokeWidth={2} fill="url(#advGold)" dot={false} />
                    <Line isAnimationActive={false} type="monotone" dataKey="xp" stroke="#F1F4F7" strokeWidth={1.5} dot={false} strokeDasharray="4 3" />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <div style={{ ...styles.mutedText, fontSize: 13, marginTop: 6 }}>
                Выше нуля — впереди Radiant, ниже — Dire. Сплошная линия золото, пунктир опыт.
              </div>
            </div>
          )}
          {checkpoints.length > 0 && (
            <div style={styles.panel}>
              <div style={styles.panelHeader}>
                <span style={styles.panelTitle}>Ключевые минуты</span>
              </div>
              <div className="checkpoint-row" style={styles.checkpointRow}>
                {checkpoints.map((cp) => {
                  const leadRadiant = cp.gold >= 0;
                  const color = Math.abs(cp.gold) < 500 ? "#9AA6B3" : leadRadiant ? "#35D399" : "#F06B75";
                  return (
                    <div key={cp.minute} style={styles.checkpointCard}>
                      <div style={styles.checkpointMin}>{cp.minute} мин</div>
                      <div style={{ ...styles.checkpointLead, color }}>
                        {Math.abs(cp.gold) < 500 ? "Равно" : leadRadiant ? "Radiant" : "Dire"}
                      </div>
                      <div style={{ ...styles.mutedText, fontSize: 13 }}>
                        {Math.abs(cp.gold) >= 1000
                          ? `+${(Math.abs(cp.gold) / 1000).toFixed(1).replace(".", ",")}к золота`
                          : `+${Math.abs(cp.gold)} золота`}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
              <LaneOutcomes match={m} heroById={heroById} />
              <MacroPanel match={m} heroById={heroById} />
            </>
          )}

          {now === "people" && (
            <>
              {replay && <div style={styles.panel}><h2 className="pf-h">Оценки за матч</h2><ScoreBoard match={m} heroById={heroById} accountId={accountId} /></div>}
              <div className="two-col" style={styles.twoCol}>
            <MatchTeam title="Radiant" color="#35D399" positions={slotPositions} players={(m.players || []).filter((p) => p.player_slot < 128)} heroById={heroById} onOpenCard={onOpenCard} itemCatalog={itemCatalog} />
            <MatchTeam title="Dire" color="#F06B75" positions={slotPositions} players={(m.players || []).filter((p) => p.player_slot >= 128)} heroById={heroById} onOpenCard={onOpenCard} itemCatalog={itemCatalog} />
          </div>
              <KillMatrix match={m} heroById={heroById} />
            </>
          )}

          {now === "learn" && viewer && (
            <>
              {best && (
                <section style={styles.panel}>
                  <h2 className="pf-h">Ошибки в этом матче</h2>
                  {best.mistakes.length === 0 && best.habits.length === 0 && <p style={{ margin: 0 }}>Явных ошибок в данных нет.</p>}
                  {best.habits.map((x) => <div className="hb-row" key={x.key}><h3>{x.title}<span className="pf-num">{x.n}×</span></h3><p style={{ margin: 0, color: "#9AA6B3" }}>{x.at.map(fmtClock).join(", ")}</p><Lesson id={x.key} /></div>)}
                  {best.mistakes.map((x) => <div className="md-miss" key={x.time}><b className="pf-num">{fmtClock(x.time)}</b><p><b>{x.verdict}</b>{x.action}</p></div>)}
                  <p className="pf-note" style={{ marginTop: 10 }}>Время взято из реплея. Советы выведены по правилам и не знают, что происходило в игре.</p>
                </section>
              )}
              {!String(viewer.account_id).startsWith("slot") && <NormCompare key={`norm${viewer.player_slot}`} match={m} player={viewer} hero={hero} isOwn={isOwn} />}
              <PersonalReview match={m} accountId={accountId} isOwn={isOwn} heroById={heroById} itemCatalog={itemCatalog} />
            </>
          )}

          {stepMode && parsed && (
            <StepReview match={m} draft={draft} accountId={accountId} heroById={heroById} itemCatalog={itemCatalog} onClose={() => setStepMode(false)} />
          )}
        </>
      )}
    </>
  );
}

/* ===== Позиции, оценки и роли в драках ===== */
const POSITION_NAMES = { 1: "Керри", 2: "Мид", 3: "Оффлейн", 4: "Поддержка 4", 5: "Поддержка 5" };

const knownHeroes = new Map();

/* Расчёт в positions.js, здесь добавляем состав героев и ручную правку игрока. */
function positionsOf(match) {
  const players = match.players || [];
  const result = positionsFrom(match, (ids) => assignPositions(ids.map((id) => knownHeroes.get(id)).filter(Boolean), currentStats()));
  const manual = readStore("dw_pos_manual");
  players.forEach((p, i) => { const own = p.account_id && manual[`${p.account_id}_${match.match_id}`]; if (own) result[i] = own; });
  return result;
}

/* Оценка 1–10: сравнение с другими играми на этом герое, участие в убийствах,
   смерти, а для поддержки ещё и варды. Это формула сайта, а не официальный рейтинг. */
const benchTables = new Map();
/* Обычные показатели героя в роли: сначала наш сервер (ответ хранится сутки), потом OpenDota напрямую. */
async function loadBench(heroId, role) {
  const key = `${heroId}_${role}`;
  if (benchTables.has(key)) return benchTables.get(key);
  const saved = readLocalCache(`dw_bt_${key}`);
  let result = saved;
  if (!saved) {
    const good = (d) => (Array.isArray(d?.result?.gold_per_min) && d.result.gold_per_min.some((r) => r.value) ? d.result : Promise.reject(new Error("пусто")));
    const read = (r) => (r.ok ? r.json() : Promise.reject(new Error("network")));
    result = await fetch(`/api/pairs?part=bench&hero=${heroId}&role=${role}`).then(read).then(good)
      .catch(() => rateLimitedFetch(`https://api.opendota.com/api/benchmarks?hero_id=${heroId}&role=${role}`).then(read).then(good)).catch(() => null);
    if (result) {
      result = Object.fromEntries(["gold_per_min", "xp_per_min", "last_hits_per_min", "hero_damage_per_min", "kills_per_min", "tower_damage"].map((k) => [k, result[k]]));
      writeLocalCache(`dw_bt_${key}`, result);
    }
  }
  if (result) benchTables.set(key, result);
  return result;
}
/* Оценки показываем, когда таблицы готовы; если ответа долго нет, считаем по запасным данным матча. */
function useBenchFor(match) {
  const id = match?.players?.length === 10 ? match.match_id : null;
  const [ready, setReady] = useState(null);
  useEffect(() => {
    if (!id) return undefined;
    let cancelled = false;
    const positions = positionsOf(match);
    const all = Promise.all(match.players.map((p, i) => (p.hero_id ? loadBench(p.hero_id, positions[i] >= 4 ? "support" : "core") : null)));
    Promise.race([all, new Promise((res) => setTimeout(res, 6000))]).then(() => { if (!cancelled) setReady(id); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return ready === id && id != null;
}

function rateMatch(match) {
  const players = match.players || [];
  const positions = positionsOf(match);
  const trades = tradesOf(match, (i) => knownHeroes.get(players[i]?.hero_id)?.name);
  const minutes = Math.max(1, (match.duration || 0) / 60);
  return players.map((p, i) => {
    const radiant = p.player_slot < 128;
    const teamKills = players.filter((x) => (x.player_slot < 128) === radiant).reduce((t, x) => t + (x.kills || 0), 0);
    const support = positions[i] >= 4;
    const own = (p.kills || 0) + (p.assists || 0), part = teamKills ? own / teamKills : 0;
    const traded = trades[i]?.length || 0, lost = Math.max(0, (p.deaths || 0) - traded);
    const wards = (p.obs_placed || 0) + (p.sen_placed || 0);
    const g = gradeGame({
      support, minutes, gpm: p.gold_per_min, xpm: p.xp_per_min, lh: (p.last_hits || 0) / minutes, damage: (p.hero_damage || 0) / minutes,
      kills: p.kills || 0, tower: p.tower_damage, deaths: lost, part: partOf(own, teamKills), wards: p.obs_placed != null || p.sen_placed != null ? wards : null,
    }, benchTables.get(`${p.hero_id}_${support ? "support" : "core"}`), Object.fromEntries(Object.entries(p.benchmarks || {}).map(([k, v]) => [k, v?.pct])));
    const wardScore = g.wards ?? 0.5, bench = g.bench ?? 0.5;
    const facts = [
      { good: part >= 0.6 && teamKills >= 12, bad: part < 0.4 && teamKills >= 12, text: `участие в убийствах ${Math.round(part * 100)}%` },
      { good: lost <= minutes / 10, bad: lost >= minutes / 5, text: `смертей ${p.deaths || 0}${traded ? `, в удачных разменах ${traded}` : ""}` },
      support
        ? { good: wardScore >= 0.8, bad: wardScore < 0.35, text: `вардов ${wards}` }
        : { good: bench >= 0.65, bad: bench < 0.35, text: `фарм и урон лучше ${Math.round(bench * 100)}% игр` },
    ];
    return {
      i, p, radiant, position: positions[i],
      score: Math.round(g.score * 10) / 10,
      plus: facts.filter((f) => f.good).map((f) => f.text),
      minus: facts.filter((f) => f.bad).map((f) => f.text),
    };
  });
}

/* Кто вытащил драку и кто подвёл: по убийствам, смертям, урону и лечению в ней. */
function fightStars(match, tf) {
  const story = readFight(match, tf, (i) => knownHeroes.get(match.players[i]?.hero_id)?.name);
  const rows = (tf.players || []).map((f, i) => {
    const kills = Object.entries(f.killed || {}).filter(([k]) => k.startsWith("npc_dota_hero_")).reduce((t, [, n]) => t + n, 0);
    const took = (f.damage || 0) > 0 || (f.healing || 0) > 0 || (f.deaths || 0) > 0 || Object.keys(f.ability_uses || {}).some(isCombatKey);
    const value = kills * 3 + (f.damage || 0) * 0.0006 + (f.healing || 0) * 0.0006 - (f.deaths || 0) * (goodTrade(story, i) ? 1 : 3) + (f.gold_delta || 0) / 500;
    const note = took
      ? [kills && `убийств ${kills}`, f.deaths && "погиб", `урон ${fmtThousands(f.damage || 0)}`, f.healing > 300 && `лечение ${fmtThousands(f.healing)}`].filter(Boolean).join(", ")
      : "не участвовал";
    return { i, radiant: i < 5, value, note, took };
  });
  const swing = fightGoldSwing(tf);
  const even = Math.abs(swing) < 500;
  const winners = even ? rows : rows.filter((r) => r.radiant === swing > 0);
  const losers = even ? rows : rows.filter((r) => r.radiant !== swing > 0);
  const best = [...winners].filter((r) => r.took).sort((a, b) => b.value - a.value)[0];
  const worst = [...losers].sort((a, b) => a.value - b.value).find((r) => r !== best);
  return { best, worst, winnerRadiant: even ? null : swing > 0 };
}

/* Крупные кнопки выигравшей стороны: способности с долгой перезарядкой и важные
   предметы. Данные показывают, что их нажали, но не измеряют их вклад. */
function winningButtons(tf, winnerRadiant, abilityCatalog) {
  if (winnerRadiant == null) return [];
  const out = [];
  (tf.players || []).forEach((f, i) => {
    if ((i < 5) !== winnerRadiant) return;
    Object.keys(f.ability_uses || {}).forEach((key) => {
      const info = abilityCatalog?.abilities?.[key];
      const cd = abilityCooldown(info);
      if (info?.dname && cd >= 60 && isCombatKey(key)) out.push({ i, key, kind: "abilities", weight: cd + 100 });
    });
    Object.keys(f.item_uses || {}).forEach((key) => {
      if (FIGHT_ITEMS.includes(key)) out.push({ i, key, kind: "items", weight: key === "black_king_bar" || key === "refresher" || key === "sheepstick" ? 150 : 50 });
    });
  });
  return out.sort((a, b) => b.weight - a.weight).slice(0, 5);
}

/* Важные события из хронологии между двумя моментами, с твоей стороны. */
function eventsBetween(match, from, to, mine) {
  const out = [];
  (match.objectives || []).forEach((o) => {
    if (o.time <= from || o.time > to) return;
    if (o.type === "CHAT_MESSAGE_FIRSTBLOOD") out.push({ time: o.time, ours: (o.player_slot < 128) === mine, text: "первая кровь", weight: 2 });
    else if (o.type === "CHAT_MESSAGE_MINIBOSS_KILL") out.push({ time: o.time, ours: (o.team === 2) === mine, text: "Терзатель", weight: 3 });
    else if (o.type === "building_kill" && typeof o.key === "string") {
      const m = o.key.match(/(goodguys|badguys)_(tower(\d)|melee_rax|range_rax|fort)_?(top|mid|bot)?/);
      if (!m) return;
      const ours = (m[1] === "badguys") === mine;
      const lane = { top: " верх", mid: " мид", bot: " низ" }[m[4]] || "";
      const what = m[3] ? `башня T${m[3]}${lane}` : m[2] === "fort" ? "трон" : `казармы${lane}`;
      out.push({ time: o.time, ours, text: what, weight: m[3] ? Number(m[3]) : 6 });
    }
  });
  // казармы падают парой: ближний и дальний бой дают две одинаковые строки
  const seen = new Set();
  const unique = out.filter((e) => { const k = `${e.ours}${e.text}`; return !seen.has(k) && seen.add(k); });
  return unique.sort((a, b) => b.weight - a.weight).slice(0, 5).sort((a, b) => a.time - b.time);
}

/* ===== Разбор пиков в матче =====
   Матчапы берутся из статистики пар героев. На малых выборках процент подтягивается
   к 50%: без этого пара с тремя играми выглядела бы как сильнейший контрпик. */
const PAIR_MIN_GAMES = 10;
const PAIR_SMOOTH = 40;
const PAIR_NOTICE = 0.025;

async function loadDraftMatchups(ids) {
  /* Источник один на весь матч: смешивать обычные и про-матчи в одной оценке нельзя. */
  try {
    await getPublicMatchups(ids[0]);
    const rows = await Promise.all(ids.map((id) => getPublicMatchups(id)));
    return { source: "public", byId: Object.fromEntries(ids.map((id, i) => [id, rows[i]])) };
  } catch {
    const rows = await Promise.all(ids.map((id) => getMatchups(id).catch(() => null)));
    if (rows.filter(Boolean).length < 5) throw new Error("matchups");
    return { source: "pro", byId: Object.fromEntries(ids.map((id, i) => [id, rows[i]])) };
  }
}

function analyzeDraft(match, heroes, accountId, data) {
  const heroById = (id) => heroes.find((h) => h.id === id);
  const players = match.players || [];
  const positions = positionsOf(match);

  function pair(a, b) {
    const own = data.byId[a]?.find((m) => m.hero_id === b);
    const mirrored = own ? null : data.byId[b]?.find((m) => m.hero_id === a);
    const games = own ? own.games_played : mirrored ? mirrored.games_played : 0;
    if (!games || games < PAIR_MIN_GAMES) return null;
    const wins = own ? own.wins : games - mirrored.wins;
    return { games, wr: wins / games, edge: (wins + PAIR_SMOOTH / 2) / (games + PAIR_SMOOTH) - 0.5 };
  }
  const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

  const picks = players.map((p, i) => ({ i, id: p.hero_id, hero: heroById(p.hero_id), radiant: p.player_slot < 128, position: positions[i], me: Boolean(accountId) && String(p.account_id) === String(accountId) }))
    .filter((x) => x.hero);
  picks.forEach((x) => {
    x.pairs = picks.filter((y) => y.radiant !== x.radiant).map((y) => ({ enemy: y, ...pair(x.id, y.id) })).filter((r) => r.games);
    x.edge = x.pairs.length >= 3 ? mean(x.pairs.map((r) => r.edge)) : null;
  });

  /* Порядок пиков. В рейтинговом All Pick герои открываются волнами (2+2+1 от команды),
     поэтому внутри одной волны соперника ещё не видно. В остальных режимах порядок строгий. */
  const order = (match.picks_bans || []).filter((x) => x.is_pick).sort((a, b) => a.order - b.order);
  const waves = match.game_mode === 22;
  const turn = {};
  order.forEach((x, i) => { turn[x.hero_id] = waves ? (i < 4 ? 0 : i < 8 ? 1 : 2) : i; });
  const hasOrder = order.length === 10 && picks.every((x) => x.id in turn);

  const pct = (v) => `${Math.round(v * 100)}%`;
  const sides = [true, false].map((radiant) => {
    const team = picks.filter((x) => x.radiant === radiant);
    const strong = [];
    const weak = [];

    const all = team.flatMap((x) => x.pairs.map((r) => ({ ...r, mine: x })));
    const describe = (r) => `${r.mine.hero.localized_name} против ${r.enemy.hero.localized_name}: ${pct(r.wr)} побед, ${gamesWord(r.games)}`;
    all.filter((r) => r.edge >= PAIR_NOTICE).sort((a, b) => b.edge - a.edge).slice(0, 2)
      .forEach((r) => strong.push({ heroes: [r.mine.hero, r.enemy.hero], title: "Удачный матчап", text: describe(r) }));

    all.filter((r) => r.edge <= -PAIR_NOTICE).sort((a, b) => a.edge - b.edge).slice(0, 3).forEach((r) => {
      let title = "Тяжёлый матчап";
      if (hasOrder && turn[r.enemy.id] < turn[r.mine.id]) title = "Ошибка: взяли под видимый контрпик";
      else if (hasOrder && turn[r.enemy.id] > turn[r.mine.id]) title = "Соперник ответил контрпиком";
      weak.push({ heroes: [r.mine.hero, r.enemy.hero], title, text: describe(r), mistake: title.startsWith("Ошибка") });
    });

    const withRole = (role) => team.filter((x) => (x.hero.roles || []).includes(role));
    const names = (list) => list.map((x) => x.hero.localized_name).join(", ");
    const disable = withRole("Disabler"), start = withRole("Initiator"), tank = withRole("Durable"), push = withRole("Pusher");
    const melee = team.filter((x) => x.hero.attack_type === "Melee");
    const extra = (list, title, text) => list.push({ heroes: [], title, text });
    if (disable.length >= 3) extra(strong, "Много контроля", names(disable));
    if (start.length >= 2) extra(strong, "Есть кому начинать драку", names(start));
    if (push.length >= 2) extra(strong, "Быстро ломает башни", names(push));
    if (disable.length <= 1) extra(weak, "Мало контроля", disable.length ? `Только ${names(disable)}` : "Нет героев с надёжным контролем");
    if (start.length === 0) extra(weak, "Некому начинать драку", "В составе нет инициатора");
    if (tank.length === 0) extra(weak, "Некому стоять впереди", "В составе нет крепкого героя");
    if (push.length === 0) extra(weak, "Трудно ломать башни", "Преимущество сложнее превратить в победу");
    if (team.length === 5 && melee.length >= 4) extra(weak, "Почти все ближнего боя", `${melee.length} из 5 героев`);

    return { radiant, team, strong: strong.slice(0, 4), weak: weak.slice(0, 5), edge: mean(team.map((x) => x.edge).filter((v) => v != null)) };
  });

  /* Замены твоему герою: кто на той же роли лучше стоял против этих пяти соперников. */
  const me = picks.find((x) => x.me);
  let better = [];
  if (me && me.edge != null) {
    const gone = new Set([...picks.map((x) => x.id), ...(match.picks_bans || []).map((x) => x.hero_id)]);
    const roles = { 1: ["Carry"], 2: ["Nuker", "Carry"], 3: ["Durable", "Initiator"], 4: ["Support"], 5: ["Support"] }[me.position] || [];
    const enemies = picks.filter((x) => x.radiant !== me.radiant);
    better = heroes
      .filter((h) => !gone.has(h.id) && roles.some((r) => (h.roles || []).includes(r)))
      .map((h) => {
        const rows = enemies.map((e) => pair(e.id, h.id)).filter(Boolean);
        return { hero: h, count: rows.length, edge: rows.length ? -mean(rows.map((r) => r.edge)) : 0 };
      })
      .filter((x) => x.count >= 4 && x.edge > Math.max(0, me.edge) + 0.01)
      .sort((a, b) => b.edge - a.edge)
      .slice(0, 3);
  }

  const known = picks.filter((x) => x.radiant).reduce((t, x) => t + x.pairs.length, 0);
  return { sides, me, better, known, source: data.source, hasOrder, waves };
}

function useDraftReview(match, heroes, accountId) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const ids = (match?.players || []).map((p) => p.hero_id).filter(Boolean);
  const key = ids.join(",");
  useEffect(() => {
    if (ids.length !== 10) return undefined;
    let cancelled = false;
    setData(null);
    setFailed(false);
    loadDraftMatchups(ids)
      .then((d) => { if (!cancelled) setData(d); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const review = useMemo(
    () => (data && match ? analyzeDraft(match, heroes, accountId, data) : null),
    [data, match, heroes, accountId]
  );
  return { review, failed, available: ids.length === 10 };
}

function MatchChance({ ally, enemy, duration, names, describe, spare }) {
  const [stats, setStats] = useState(() => currentStats());
  const durations = useDurations([...ally, ...enemy]);
  useEffect(() => {
    const off = onStats(setStats);
    loadStats().then(setStats).catch(() => {});
    return off;
  }, []);
  const key = `${ally.join()}|${enemy.join()}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const teams = useMemo(() => ({ ally, enemy }), [key]);
  const total = winChance({ ally: teams.ally, enemy: teams.enemy, stats })?.total;
  const title = <h2 className="pf-num dr-verdict">{describe(total != null ? total - 0.5 : spare)}</h2>;
  if (total == null) return title;
  return (
    <div style={{ marginBottom: 20 }}>
      {title}
      <WinChance ally={teams.ally} enemy={teams.enemy} stats={stats} durations={durations} ended={duration} names={names} />
      <p className="pf-note" style={{ margin: "6px 0 0" }}>Шанс для: {names[0]}. Только по героям, по статистике последних дней: на момент матча она могла быть другой.</p>
    </div>
  );
}

function DraftReview({ draft, match }) {
  if (draft.failed) return <p className="pf-note">Не удалось загрузить статистику матчапов. Открой матч ещё раз чуть позже.</p>;
  if (!draft.review) return <SkeletonRows count={5} />;
  const { sides, me, better, known, source, hasOrder, waves } = draft.review;
  const left = me ? me.radiant : true;
  const idsOf = (radiant) => sides.find((x) => x.radiant === radiant).team.map((x) => x.id);
  const mineRadiant = me ? me.radiant : true;
  const ordered = [sides.find((x) => x.radiant === mineRadiant), sides.find((x) => x.radiant !== mineRadiant)];
  const title = (side) => (me ? (side.radiant === mineRadiant ? "Твоя команда" : "Соперник") : side.radiant ? "Radiant" : "Dire");
  const share = (edge) => `${((0.5 + edge) * 100).toFixed(1).replace(".", ",")}%`;
  const tone = (edge) => (edge == null ? "#9AA6B3" : edge >= 0.01 ? "#35D399" : edge <= -0.01 ? "#F06B75" : "#F1F4F7");

  const won = match.radiant_win === mineRadiant;
  const describe = (lead) => {
    if (lead == null) return "Мало данных о парах, перевес не посчитать";
    if (Math.abs(lead) < 0.01) return "Пики примерно равны";
    const start = `Пик ${me ? "твоей команды" : "Radiant"} ${lead > 0 ? "сильнее" : "слабее"}`;
    return start + ((lead > 0) === won ? ", и это подтвердилось" : won ? ", но матч выигран" : ", но матч проигран");
  };

  const point = (x, i, good) => (
    <div className="dr-point" key={i} style={{ borderColor: good ? "#35D399" : "#F06B75" }}>
      {x.heroes.length > 0 && <span className="dr-icons">{x.heroes.map((h) => <HeroIcon key={h.id} hero={h} />)}</span>}
      <span><b style={x.mistake ? { color: "#F06B75" } : undefined}>{x.title}</b><small>{x.text}</small></span>
    </div>
  );

  return (
    <div className="dr">
      <MatchChance describe={describe} spare={ordered[0].edge} ally={idsOf(left)} enemy={idsOf(!left)} duration={match.duration} names={me ? ["твоя команда", "соперник"] : ["Radiant", "Dire"]} />
      <div className="dr-sides">
        {ordered.map((side) => (
          <section key={String(side.radiant)}>
            <div className="pf-day" style={{ marginTop: 0 }}>
              <span className="pf-num" style={{ fontSize: 26 }}>{title(side)}</span>
              {side.edge != null && <span className="pf-num" style={{ fontSize: 26, color: tone(side.edge) }}>{share(side.edge)}</span>}
            </div>
            <div className="dr-team">
              {side.team.map((x) => (
                <figure key={x.id} style={x.me ? { outline: "2px solid #F1F4F7" } : undefined} title={x.hero.localized_name}>
                  <HeroIcon hero={x.hero} />
                  <figcaption className="pf-num" style={{ color: tone(x.edge) }}>{x.edge == null ? "—" : share(x.edge)}</figcaption>
                </figure>
              ))}
            </div>
            <h3>Сильные стороны</h3>
            {side.strong.length ? side.strong.map((x, i) => point(x, i, true)) : <p className="pf-note">Явных плюсов по данным нет.</p>}
            <h3>Ошибки и слабые места</h3>
            {side.weak.length ? side.weak.map((x, i) => point(x, i, false)) : <p className="pf-note">Явных проблем по данным нет.</p>}
          </section>
        ))}
      </div>
      {better.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <h3>Кто подошёл бы лучше вместо {me.hero.localized_name}</h3>
          <div className="dr-better">
            {better.map((x) => (
              <span key={x.hero.id}><HeroIcon hero={x.hero} /> {x.hero.localized_name} <b className="pf-num">{share(x.edge)}</b></span>
            ))}
          </div>
          <p className="pf-note">На твоей роли против этих пяти героев. Это взгляд после игры: во время пика весь состав соперника ещё не был виден.</p>
        </div>
      )}
      <p className="pf-note" style={{ marginTop: 14 }}>
        Процент под героем: его средний винрейт против пяти соперников. Источник: {source === "pro" ? "профессиональные матчи, в твоём рейтинге может быть иначе" : "обычные матчи"}. Известно пар: {known} из 25, на малых выборках процент сдвинут к 50%.
        {hasOrder ? (waves ? " Ошибкой считается герой, взятый после того, как контрпик уже открылся в прошлой волне." : "") : " Порядка пиков в данных матча нет, поэтому неизвестно, кто кого контрил."} Контроль, инициация и башни определены по ролям героев.
      </p>
    </div>
  );
}

function ScoreBoard({ match, heroById, accountId }) {
  const benchReady = useBenchFor(match);
  const rows = useMemo(() => (benchReady ? rateMatch(match) : []), [match, benchReady]);
  if (!benchReady && Array.isArray(match.radiant_gold_adv)) return <SkeletonRows count={5} />;
  if (!Array.isArray(match.radiant_gold_adv) || rows.length < 10) return null;
  const winners = rows.filter((r) => r.radiant === match.radiant_win).sort((a, b) => b.score - a.score);
  const losers = rows.filter((r) => r.radiant !== match.radiant_win).sort((a, b) => a.score - b.score);
  const star = winners[0], weak = losers[0];
  const name = (r) => heroById(r.p.hero_id)?.localized_name || "Герой";
  const color = (v) => (v >= 7 ? "#35D399" : v >= 4.5 ? "#F1F4F7" : "#F06B75");
  const hero = (label, r, tone, why) => (
    <div className="sb-star">
      <div style={{ color: tone, fontWeight: 600 }}>{label}</div>
      <HeroIcon hero={heroById(r.p.hero_id)} />
      <div className="pf-num" style={{ fontSize: 40, color: tone }}>{r.score.toFixed(1).replace(".", ",")}</div>
      <div style={{ fontWeight: 600 }}>{name(r)}</div>
      <div className="pf-note">{(why.length ? why : ["ровные показатели"]).join(", ")}</div>
    </div>
  );
  return (
    <div>
      <div className="sb-stars">
        {hero("Вытащил игру", star, "#35D399", star.plus)}
        {hero(weak.score < 4.5 ? "Заруинил" : "Слабее всех у проигравших", weak, "#F06B75", weak.minus)}
      </div>
      {[true, false].map((radiant) => (
        <div key={String(radiant)}>
          <div className="pf-day" style={{ color: radiant ? "#35D399" : "#F06B75" }}>
            <span className="pf-num" style={{ fontSize: 24 }}>{radiant ? "Radiant" : "Dire"}</span>
            <span className="pf-note">{match.radiant_win === radiant ? "победа" : "поражение"}</span>
          </div>
          {rows.filter((r) => r.radiant === radiant).sort((a, b) => a.position - b.position).map((r) => (
            <div className="pf-row" key={r.i}>
              <HeroIcon hero={heroById(r.p.hero_id)} />
              <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                <b style={{ display: "block" }}>{name(r)}{accountId && String(r.p.account_id) === String(accountId) ? " (ты)" : ""}</b>
                <span className="pf-note">{POSITION_NAMES[r.position]} · {r.p.kills}/{r.p.deaths}/{r.p.assists}</span>
              </span>
              <span className="pf-num" style={{ fontSize: 28, color: color(r.score) }}>{r.score.toFixed(1).replace(".", ",")}</span>
            </div>
          ))}
        </div>
      ))}
      <p className="pf-note" style={{ marginTop: 10 }}>Оценка DraftHex из 10: сравнение с другими играми на этом герое в той же роли, участие в убийствах, смерти, у поддержки ещё варды.</p>
    </div>
  );
}

/* ===== Пошаговый разбор =====
   Факты берутся из разобранного реплея. Советы выводятся из этих фактов по правилам,
   поэтому помечены «вероятно»: намерения и прицеливание в данных не записаны. */
function buildSteps(match, me, heroById, abilityCatalog, abilityIds) {
  const players = match.players || [];
  const player = players[me];
  if (!player) return { steps: [], habits: [], raw: null };
  const mine = player.player_slot < 128;
  const myName = heroById(player.hero_id)?.name;
  const heroByNpc = {};
  const sideByNpc = {};
  players.forEach((p) => {
    const h = heroById(p.hero_id);
    if (!h) return;
    heroByNpc[h.name] = h;
    sideByNpc[h.name] = p.player_slot < 128;
  });
  const deaths = players
    .flatMap((p) => (p.kills_log || []).map((k) => ({ time: k.time, victim: k.key, killer: heroById(p.hero_id) })))
    .filter((k) => k.victim in sideByNpc)
    .sort((a, b) => a.time - b.time);

  const npcOf = (i) => heroById(players[i]?.hero_id)?.name, nameOf = (i) => heroById(players[i]?.hero_id)?.localized_name || "Герой";
  const habit = { first: [], bkb: [], skills: [], absent: [], trades: [] };
  const steps = [];

  (match.teamfights || []).forEach((tf) => {
    const f = tf.players?.[me];
    if (!f || !(tf.deaths > 0)) return;

    const swing = fightGoldSwing(tf) * (mine ? 1 : -1);
    const inside = deaths.filter((d) => d.time >= tf.start && d.time <= tf.end + 1);
    const lost = inside.filter((d) => sideByNpc[d.victim] === mine).map((d) => heroByNpc[d.victim]);
    const got = inside.filter((d) => sideByNpc[d.victim] !== mine).map((d) => heroByNpc[d.victim]);
    const used = f.ability_uses || {};
    const items = f.item_uses || {};
    const took = (f.damage || 0) > 0 || (f.healing || 0) > 0 || (f.deaths || 0) > 0 || Object.keys(used).some(isCombatKey);
    const died = (f.deaths || 0) > 0;
    const first = died && inside.length > 0 && inside[0].victim === myName;
    const missedItems = took ? itemsOwnedAt(player, tf.start).filter((k) => !items[k]) : [];
    const level = XP_LEVELS.filter((x) => x <= (f.xp_start || 0)).length;
    const skills = took && myName && abilityCatalog && abilityIds
      ? learnedActives(player, myName, level, abilityCatalog, abilityIds).filter((k) => !used[k] && isCombatKey(k)
        && !(match.teamfights || []).some((prev) => prev.start < tf.start && prev.players?.[me]?.ability_uses?.[k] && tf.start - prev.end < abilityCooldown(abilityCatalog.abilities[k])))
        .sort((a, b) => abilityCooldown(abilityCatalog.abilities[b]) - abilityCooldown(abilityCatalog.abilities[a]))
      : [];
    const kills = Object.entries(f.killed || {}).filter(([k]) => k.startsWith("npc_dota_hero_")).reduce((t, [, n]) => t + n, 0);
    const noBkb = died && missedItems.includes("black_king_bar");
    const absent = !took && swing < -500;
    const story = readFight(match, tf, npcOf);
    const trade = goodTrade(story, me);
    if (trade) habit.trades.push({ start: tf.start, end: tf.end });
    if (first && !trade) habit.first.push(tf.start);
    if (noBkb && !trade) habit.bkb.push(tf.start);
    if (absent) habit.absent.push(tf.start);
    skills.forEach(() => habit.skills.push(tf.start));

    const judged = judgeFight(story, me, nameOf, { missedItems, skills, abilityName: abilityCatalog ? (k) => abilityCatalog.abilities?.[k]?.dname : null });
    const verdict = judged.title, action = judged.tip;

    const bad = !trade && (noBkb || first || absent || (died && swing < -500));
    steps.push({
      time: tf.start, end: tf.end, tf, points: story.points, story, judged, facts: judged.facts, verdict, action, bad, good: Boolean(trade) || (!bad && swing > 500),
      lost, got, swing, took, died, first, kills,
      killer: died ? inside.find((d) => d.victim === myName)?.killer : null,
      damage: f.damage || 0,
      missedItems, skills,
      weight: Math.abs(swing) / 1000 + (bad ? 4 : 0) + (died ? 1 : 0) + kills,
    });
  });

  (match.objectives || []).forEach((o) => {
    if (o.type !== "CHAT_MESSAGE_ROSHAN_KILL") return;
    if (o.time > (match.duration || Infinity) - 90) return; // под самый конец Рошан уже ничего не решает
    const ours = (o.team === 2) === mine;
    const before = deaths.filter((d) => d.time >= o.time - 60 && d.time <= o.time && sideByNpc[d.victim] === mine);
    steps.push({
      time: o.time, end: o.time, roshan: true, points: [], good: ours, bad: !ours,
      verdict: ours ? "Ваш Рошан" : "Рошана отдали",
      action: ours
        ? "С Аегисом идите на башню или хайграунд, пока он не пропал."
        : before.length
          ? "Вероятно, причина в этих смертях. Пока Рошан жив, не умирайте по одному."
          : "Вероятно, не было обзора. Ставьте вард у логова.",
      lost: before.map((d) => heroByNpc[d.victim]), got: [], missedItems: [], skills: [],
      died: before.some((d) => d.victim === myName),
      weight: ours ? 2 : 5,
    });
  });

  const picked = steps.sort((a, b) => b.weight - a.weight).slice(0, 7).sort((a, b) => a.time - b.time);
  const habits = [
    habit.bkb.length && { n: habit.bkb.length, key: "bkb", title: "BKB не нажат перед смертью", at: habit.bkb },
    habit.first.length && { n: habit.first.length, key: "first", title: "Ты умирал первым зря", at: habit.first },
    habit.absent.length && { n: habit.absent.length, key: "absent", title: "Проигранные драки без тебя", at: habit.absent },
    habit.skills.length && { n: habit.skills.length, key: "skills", title: "Способности не использованы", at: [...new Set(habit.skills)] },
  ].filter(Boolean).slice(0, 3);
  const hasBkb = (player.purchase_log || []).some((x) => x.key === "black_king_bar");
  return { steps: picked, habits, raw: { ...habit, hasBkb } };
}

const DOTA_ART = "https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react";

/* Камера над картой: при смене момента отъезжает, затем наезжает на новое место. */
/* Карта матча: игровая мини-карта, строения и варды на этот момент, портреты погибших. */
function MatchMap({ match, heroById, time, points = [], others = [], order = [], roshan = null, focus = false }) {
  const [cam, setCam] = useState({ zoom: 1, x: 0, y: 0 });
  const key = `${time}_${points.length}`;
  useEffect(() => {
    if (!focus) { setCam({ zoom: 1, x: 0, y: 0 }); return undefined; }
    setCam({ zoom: 1, x: 0, y: 0 });
    if (!points.length) return undefined;
    const timer = setTimeout(() => {
      const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
      const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      const zoom = Math.min(2.1, Math.max(1.2, 60 / (span + 16)));
      const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
      const clamp = (v) => Math.max(100 - 100 * zoom, Math.min(0, v));
      setCam({ zoom, x: clamp(50 - cx * zoom), y: clamp(50 - cy * zoom) });
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, focus]);
  const buildings = useMemo(() => buildingsAt(match, time), [match, time]);
  const wards = useMemo(() => wardsAt(match, time), [match, time]);

  /* Если несколько героев погибли рядом, раздвигаем портреты, чтобы видеть каждого. */
  const spread = useMemo(() => {
    const list = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y)).map((p) => ({ ...p, px: p.x, py: p.y }));
    const gap = 9 / (focus ? 1.5 : 1);
    for (let pass = 0; pass < 24; pass += 1) {
      list.forEach((a, i) => list.slice(i + 1).forEach((b, n) => {
        const dx = b.px - a.px || 0.01 * (n + 1), dy = b.py - a.py || 0.01, d = Math.hypot(dx / 1.55, dy);
        if (d >= gap) return;
        const push = (gap - d) / 2 / d;
        a.px -= dx * push; a.py -= dy * push; b.px += dx * push; b.py += dy * push;
      }));
    }
    return list.map((p) => ({ ...p, px: Math.max(7, Math.min(93, p.px)), py: Math.max(5, Math.min(95, p.py)) }));
  }, [points, focus]);
  const s = 1 / cam.zoom;
  return (
    <div className="mm" role="img" aria-label="Карта: места смертей, строения и варды в этот момент">
      <div className="mm-cam" style={{ transform: `translate(${cam.x}%, ${cam.y}%) scale(${cam.zoom})` }}>
        <img className="mm-img" src="/map-740.webp" alt="" decoding="async" />
        <svg viewBox="0 0 100 100" aria-hidden="true">
          {wards.map((w, i) => <circle key={`v${i}`} cx={w.x} cy={w.y} r="9.800" fill={w.radiant ? "#35D399" : "#F06B75"} opacity="0.13" />)}
          {wards.map((w, i) => <g key={`w${i}`} transform={`translate(${w.x} ${w.y}) scale(${s})`}><circle r="1.300" fill="#0B0F14" /><circle r="0.850" fill={w.radiant ? "#35D399" : "#F06B75"} /></g>)}
          {buildings.map((b, i) => {
            const c = b.side === "good" ? "#35D399" : "#F06B75", r = b.kind === "fort" ? 2.6 : b.kind.startsWith("tower") ? 1.7 : 1.15;
            return b.dead
              ? <path key={i} transform={`translate(${b.x} ${b.y})`} d="M-1-1 1 1M1-1-1 1" stroke="#0B0F14" strokeWidth="0.700" opacity="0.65" />
              : <path key={i} transform={`translate(${b.x} ${b.y}) scale(${r})`} d="M0-1 .87-.5V.5L0 1-.87.5V-.5Z" fill={c} stroke="#0B0F14" strokeWidth={0.45 / r} />;
          })}
          {others.map((p, i) => <circle key={`o${i}`} cx={p.x} cy={p.y} r="0.900" fill={p.radiant ? "#35D399" : "#F06B75"} stroke="#0B0F14" strokeWidth="0.300" opacity="0.7" />)}
          {spread.map((p, i) => Math.hypot(p.px - p.x, p.py - p.y) > 1.2 && <path key={`l${i}`} d={`M${p.x} ${p.y}L${p.px} ${p.py}`} stroke="#F1F4F7" strokeWidth={0.4 * s} opacity="0.8" />)}
          {roshan && <g transform="translate(0 0)">{[[31, 35], [66, 66.5]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="5.500" fill="none" stroke={roshan} strokeWidth="0.900" strokeDasharray="1.600 1.200" />)}</g>}
        </svg>
        {spread.map((p, i) => {
          const n = order.indexOf(p.i);
          return (
            <div className="mm-dead" key={i} title={heroById(match.players[p.i]?.hero_id)?.localized_name}
              style={{ left: `${p.px}%`, top: `${p.py}%`, background: p.radiant ? "#35D399" : "#F06B75", transform: `translate(-50%, -50%) scale(${s * (focus ? 1.15 : 1)})` }}>
              <HeroIcon hero={heroById(match.players[p.i]?.hero_id)} />
              {n >= 0 && <b className="pf-num">{n + 1}</b>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MapLegend({ others }) {
  return (
    <div className="mm-legend">
      <span>Портреты: кто погиб, цифра показывает порядок</span>
      <span><i style={{ background: "#35D399" }} />Radiant</span><span><i style={{ background: "#F06B75" }} />Dire</span>
      <span>Большие шестиугольники: целые строения, крестики: снесённые</span><span>Круги: обзор вардов</span>{others && <span>Мелкие точки: смерти в других драках</span>}
    </div>
  );
}

/* Способность квадратная, предмет широкий: показываем каждый в своей форме. */
function DeckTile({ src, name, used = false }) {
  const [failed, setFailed] = useState(false);
  const item = src.includes("/items/");
  return (
    <figure className={`deck-tile${item ? " item" : ""}${used ? " used" : ""}`}>
      {failed ? <span className="deck-none pf-num">{name[0]}</span> : <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />}
      <figcaption>{name}</figcaption>
    </figure>
  );
}

/* Кто дрался и сколько урона нанёс: две команды рядом. */
function FightTable({ story, mine, match, heroById, me = -1 }) {
  const top = Math.max(1, ...[...story.radiant.all, ...story.dire.all].map((r) => r.f.damage || 0));
  const dead = new Set(story.deaths.map((d) => d.victim));
  const side = (data, title, color) => (
    <div>
      <div className="ft-head" style={{ color }}><b>{title}</b><span>{fmtThousands(data.damage)} урона</span></div>
      {data.all.map((r) => (
        <div key={r.i} className={`ft-row${r.took ? "" : " off"}`}>
          <HeroIcon hero={heroById(match.players[r.i]?.hero_id)} />
          <div>
            <span>{r.i === me ? "ты" : r.took ? "" : "не был"}{dead.has(r.i) && <Skull size={14} color="#F06B75" />}{r.kills > 0 && <em>{r.kills}× убил</em>}{r.f.buybacks > 0 && <em style={{ color: "#D9AE55" }}>байбэк</em>}<b className="pf-num">{r.took ? fmtThousands(r.f.damage || 0) : "—"}</b></span>
            <i><u style={{ width: `${((r.f.damage || 0) / top) * 100}%`, background: color }} /></i>
          </div>
        </div>
      ))}
    </div>
  );
  const a = mine === false ? story.dire : story.radiant, b = mine === false ? story.radiant : story.dire;
  return <div className="ft">{side(a, mine == null ? "Radiant" : "Твоя команда", "#35D399")}{side(b, mine == null ? "Dire" : "Соперник", "#F06B75")}</div>;
}

function DeckFallen({ label, list, color }) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div className="pf-note" style={{ color }}>{label}</div>
      <div className="deck-heads">
        {list.length === 0 && <span className="pf-num" style={{ fontSize: 24, color: "#9AA6B3" }}>никто</span>}
        {list.map((h, i) => <span key={i} title={h.localized_name} style={{ borderColor: color }}><HeroIcon hero={h} /></span>)}
      </div>
    </div>
  );
}

function StepReview({ match, draft, accountId, heroById, itemCatalog, onClose }) {
  const players = match.players || [];
  const own = players.findIndex((p) => accountId && String(p.account_id) === String(accountId));
  const [me, setMe] = useState(own);
  const [slide, setSlide] = useState(0);
  const [abilities, setAbilities] = useState({ catalog: null, ids: null, done: false });
  const touch = useRef(null);
  const root = useRef(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getAbilitiesCatalog(), getAbilityIds()])
      .then(([catalog, ids]) => { if (!cancelled) setAbilities({ catalog, ids, done: true }); })
      .catch(() => { if (!cancelled) setAbilities({ catalog: null, ids: null, done: true }); });
    return () => { cancelled = true; };
  }, []);

  const { steps, habits } = useMemo(
    () => (me < 0 ? { steps: [], habits: [] } : buildSteps(match, me, heroById, abilities.catalog, abilities.ids)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [match, me, abilities]
  );
  const total = steps.length + 4; // вступление, пики, моменты, оценки, привычки
  const go = (n) => setSlide(Math.max(0, Math.min(total - 1, n)));

  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = before; };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "ArrowRight") setSlide((v) => Math.min(total - 1, v + 1));
      if (e.key === "ArrowLeft") setSlide((v) => Math.max(0, v - 1));
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [total, onClose]);

  useEffect(() => { if (root.current) root.current.scrollTop = 0; }, [slide]);

  const hero = heroById(players[me]?.hero_id);
  const won = me >= 0 && (players[me].player_slot < 128) === match.radiant_win;
  const step = slide > 1 && slide <= steps.length + 1 ? steps[slide - 2] : null;
  const before = slide > 2 ? steps[slide - 3] : null;
  const last = slide === total - 1;
  const scores = slide === steps.length + 2;
  const mine = me >= 0 && players[me].player_slot < 128;

  /* Перевес по золоту с твоей стороны на текущем моменте и его изменение с прошлого. */
  const goldAt = (time) => {
    const adv = match.radiant_gold_adv || [];
    const i = Math.max(0, Math.min(adv.length - 1, Math.ceil(time / 60)));
    return (adv[i] || 0) * (mine ? 1 : -1);
  };
  const lead = step ? goldAt(step.end) : slide > 1 ? goldAt(match.duration || 0) : 0;
  const previousLead = step && before ? goldAt(before.end) : null;
  const leadScale = Math.max(1000, ...(match.radiant_gold_adv || []).map(Math.abs));
  const events = step ? eventsBetween(match, before ? before.end : 0, step.end, mine) : [];
  const stars = step?.tf ? fightStars(match, step.tf) : null;
  const buttons = stars ? winningButtons(step.tf, stars.winnerRadiant, abilities.catalog) : [];
  const nameOf = (i) => heroById(players[i]?.hero_id)?.localized_name || "Герой";
  const starCard = (label, r, color) => r && (
    <div className="deck-star" style={{ borderColor: color }}>
      <div style={{ color, fontWeight: 600, fontSize: 14 }}>{label}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <HeroIcon hero={heroById(players[r.i]?.hero_id)} />
        <b>{nameOf(r.i)}{r.i === me ? " (ты)" : ""}</b>
      </div>
      <div className="pf-note">{r.note}</div>
    </div>
  );
  const tone = step ? (step.good ? "#35D399" : step.bad ? "#F06B75" : "#F1F4F7") : "#35D399";
  const abilityName = (k) => abilities.catalog?.abilities?.[k]?.dname || k.replace(/_/g, " ");
  const itemName = (k) => itemCatalog?.items?.[k]?.dname || k.replace(/_/g, " ");

  let body;
  if (me < 0) {
    body = (
      <div className="deck-center">
        <h2 className="pf-h">За кого разбирать?</h2>
        {players.map((p, i) => (
          <button key={p.player_slot} className="pf-row" onClick={() => setMe(i)}>
            <HeroIcon hero={heroById(p.hero_id)} />
            <span style={{ flex: 1 }}>{heroById(p.hero_id)?.localized_name || "Герой"}</span>
            <span style={{ color: p.player_slot < 128 ? "#35D399" : "#F06B75" }}>{p.player_slot < 128 ? "Radiant" : "Dire"}</span>
          </button>
        ))}
      </div>
    );
  } else if (!abilities.done) {
    body = <div className="deck-center"><SkeletonRows count={6} /></div>;
  } else if (slide === 0) {
    const mistakes = steps.filter((x) => x.bad).length;
    const good = steps.filter((x) => x.good).length;
    body = (
      <div className="deck-center deck-in" key="intro">
        <div className="deck-portrait"><HeroArt key={hero.id} hero={hero} /></div>
        <div className="pf-num" style={{ fontSize: 64, color: won ? "#35D399" : "#F06B75" }}>{won ? "Победа" : "Поражение"}</div>
        <div className="pf-note" style={{ fontSize: 15 }}>{hero?.localized_name}, {Math.round((match.duration || 0) / 60)} минут</div>
        <div className="deck-counts">
          <div><Swords size={22} /><b className="pf-num">{steps.length}</b><span>ключевых моментов</span></div>
          <div style={{ color: "#F06B75" }}><Skull size={22} /><b className="pf-num">{mistakes}</b><span>с ошибками</span></div>
          <div style={{ color: "#35D399" }}><Check size={22} /><b className="pf-num">{good}</b><span>удачных</span></div>
        </div>
      </div>
    );
  } else if (slide === 1) {
    body = (
      <div className="deck-in" key="draft" style={{ width: "100%", maxWidth: 1040, margin: "0 auto" }}>
        <DraftReview draft={draft} match={match} />
      </div>
    );
  } else if (step) {
    const missed = [
      ...step.missedItems.map((k) => ({ key: `i-${k}`, src: `${DOTA_ART}/items/${k}.png`, name: itemName(k) })),
      ...step.skills.map((k) => ({ key: `a-${k}`, src: `${DOTA_ART}/abilities/${k}.png`, name: abilityName(k) })),
    ];
    body = (
      <div className="deck-grid">
        <div>
          <MatchMap match={match} heroById={heroById} time={step.time} points={step.points} order={step.story ? step.story.deaths.map((d) => d.victim) : []} roshan={step.roshan ? tone : null} focus />
          <MapLegend />
        </div>
        <div className="deck-in" key={slide}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
            <span className="pf-num" style={{ fontSize: 48, color: tone }}>{fmtClock(step.time)}</span>
            {!step.roshan && Math.abs(step.swing) >= 100 && (
              <span className="deck-gold" style={{ color: step.swing > 0 ? "#35D399" : "#F06B75" }}>
                <Coins size={18} /> {step.swing > 0 ? "+" : "−"}{fmtThousands(Math.abs(step.swing))}
              </span>
            )}
          </div>
          <h2 className="pf-num deck-title">{step.verdict}</h2>
          {step.facts && <ul className="deck-story">{step.facts.map((x) => <li key={x}>{x}</li>)}</ul>}
          <div className="deck-tip"><Lightbulb size={22} /><p>{step.action}</p></div>
          {stars && (
            <div className="deck-stars">
              {starCard("Вытащил драку", stars.best, "#35D399")}
              {starCard("Подвёл", stars.worst, "#F06B75")}
            </div>
          )}
          {step.story ? <FightTable story={step.story} mine={mine} match={match} heroById={heroById} me={me} />
            : <DeckFallen label="Ваши смерти за минуту до" list={step.lost} color="#F06B75" />}
          {missed.length > 0 && (
            <>
              <h3 className="deck-h">Ты не нажал</h3>
              <div className="deck-tiles">{missed.map((m) => <DeckTile key={m.key} src={m.src} name={m.name} />)}</div>
            </>
          )}
          {buttons.length > 0 && (
            <>
              <h3 className="deck-h">Чем победили</h3>
              <div className="deck-tiles deck-used">
                {buttons.map((b) => (
                  <DeckTile used key={`${b.i}-${b.key}`} src={`${DOTA_ART}/${b.kind}/${b.key}.png`}
                    name={`${b.kind === "items" ? itemName(b.key) : abilityName(b.key)}: ${nameOf(b.i)}`} />
                ))}
              </div>
            </>
          )}
          {events.length > 0 && (
            <><h3 className="deck-h">{before ? "С прошлого момента" : "До этого момента"}</h3><div className="deck-events">
              {events.map((e, i) => (
                <span key={i} style={{ borderColor: e.ours ? "#35D399" : "#F06B75" }}>
                  {fmtClock(e.time)} {e.ours ? "вы" : "они"}: {e.text}
                </span>
              ))}
            </div></>
          )}
        </div>
      </div>
    );
  } else if (scores) {
    body = (
      <div className="deck-center deck-in" key="scores">
        <ScoreBoard match={match} heroById={heroById} accountId={accountId} />
      </div>
    );
  } else {
    body = (
      <div className="deck-center deck-in" key="final">
        <h2 className="pf-num deck-title">Возьми в следующую игру</h2>
        {habits.length === 0 && <p className="pf-note" style={{ fontSize: 15 }}>Повторяющихся ошибок по данным матча не нашлось.</p>}
        {habits.map((h) => (
          <div className="deck-habit" key={h.title}>
            <b className="pf-num">{h.n}×</b>
            <span>{h.title}<small>{h.at.map(fmtClock).join(", ")}</small></span>
          </div>
        ))}
        {habits[0] && <div style={{ width: "100%", textAlign: "left" }}><Lesson id={habits[0].key} /></div>}
        <p className="pf-note" style={{ marginTop: 16 }}>
          Факты взяты из реплея. Советы выведены по правилам из этих фактов и могут не учитывать, что происходило в игре.
        </p>
      </div>
    );
  }

  return (
    <div className="deck" role="dialog" aria-modal="true" aria-label="Пошаговый разбор матча"
      onTouchStart={(e) => { touch.current = [e.touches[0].clientX, e.touches[0].clientY]; }}
      onTouchEnd={(e) => {
        if (!touch.current || me < 0) return;
        const dx = e.changedTouches[0].clientX - touch.current[0];
        const dy = e.changedTouches[0].clientY - touch.current[1];
        touch.current = null;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(slide + (dx < 0 ? 1 : -1));
      }}>
      <div className="deck-top">
        <div className="deck-bars">
          {me >= 0 && Array.from({ length: total }).map((_, i) => (
            <button key={i} aria-label={`Шаг ${i + 1} из ${total}`} onClick={() => go(i)} className={i <= slide ? "on" : ""} />
          ))}
        </div>
        <button className="deck-close" onClick={onClose} aria-label="Закрыть разбор"><X size={22} /></button>
      </div>
      {me >= 0 && slide > 1 && Array.isArray(match.radiant_gold_adv) && (
        <div className="deck-lead">
          <div className="deck-lead-text">
            <span>{step ? "Золото после момента" : "Золото в конце"}</span>
            <b style={{ color: lead >= 0 ? "#35D399" : "#F06B75" }}>
              {Math.abs(lead) < 300 ? "поровну" : `${lead > 0 ? "ведёт твоя команда" : "ведёт соперник"} +${fmtThousands(Math.abs(lead))}`}
            </b>
            {previousLead != null && Math.abs(lead - previousLead) >= 300 && (
              <span style={{ color: lead > previousLead ? "#35D399" : "#F06B75" }}>
                {lead > previousLead ? "▲" : "▼"} {fmtThousands(Math.abs(lead - previousLead))}
              </span>
            )}
          </div>
          <div className="deck-lead-bar">
            <i style={{ left: lead >= 0 ? "50%" : `${50 - (Math.abs(lead) / leadScale) * 50}%`, width: `${(Math.abs(lead) / leadScale) * 50}%`, background: lead >= 0 ? "#35D399" : "#F06B75" }} />
          </div>
        </div>
      )}
      <div className="deck-body" ref={root}>{body}</div>
      {me >= 0 && abilities.done && (
        <div className="deck-nav">
          <button style={styles.tourGo} disabled={slide === 0} onClick={() => go(slide - 1)}>Назад</button>
          <button style={{ ...styles.homeCta, marginTop: 0, flex: 1, justifyContent: "center" }}
            onClick={() => (last ? onClose() : go(slide + 1))}>
            {slide === 0 ? "Начать разбор" : last ? "К полному отчёту" : "Далее"}
          </button>
        </div>
      )}
    </div>
  );
}


/* Предметы игрока: OpenDota отдаёт их номерами, названия и картинки берём из каталога. */
function PlayerItems({ player, catalog }) {
  if (!catalog) return null;
  const slots = ["item_0", "item_1", "item_2", "item_3", "item_4", "item_5"];
  const owned = slots
    .map((s) => player[s])
    .filter((id) => id && id > 0)
    .map((id) => {
      const key = catalog.ids[String(id)];
      return key ? { key, data: catalog.items[key] } : null;
    })
    .filter((x) => x && x.data);

  const neutralId = player.item_neutral;
  const neutralKey = neutralId ? catalog.ids[String(neutralId)] : null;
  const neutral = neutralKey ? catalog.items[neutralKey] : null;

  if (owned.length === 0 && !neutral) return null;

  return (
    <div style={styles.itemRowMatch}>
      {owned.map((it, i) => (
        <img
          key={`${it.key}-${i}`}
          src={img(it.data.img)}
          alt={it.data.dname || ""}
          title={it.data.dname || ""}
          style={styles.matchItemIcon}
          onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
        />
      ))}
      {neutral && (
        <img
          src={img(neutral.img)}
          alt={neutral.dname || ""}
          title={`${neutral.dname || ""} (нейтральный)`}
          style={{ ...styles.matchItemIcon, borderColor: "#D9AE55" }}
          onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
        />
      )}
    </div>
  );
}

/* Драки. OpenDota отдаёт их только для разобранных матчей — если разбора нет,
   массив пустой, и блок просто не показывается. Координаты смертей реальные. */
function TeamfightsPanel({ match, heroById, itemCatalog }) {
  const [abilityCatalog, setAbilityCatalog] = useState(null);
  const [abilityIds, setAbilityIds] = useState(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getAbilitiesCatalog(), getAbilityIds()])
      .then(([cat, ids]) => {
        if (!cancelled) { setAbilityCatalog(cat); setAbilityIds(ids); }
      })
      .catch(() => { /* без справочника не покажем неиспользованные способности */ });
    return () => { cancelled = true; };
  }, []);

  const fights = useMemo(() => {
    const raw = match && match.teamfights;
    if (!Array.isArray(raw) || raw.length === 0) return [];
    return raw
      .map((tf) => {
        const players = Array.isArray(tf.players) ? tf.players : [];
        let radiantGold = 0;
        let direGold = 0;
        let radiantDeaths = 0;
        let direDeaths = 0;
        const points = [];

        players.forEach((pl, idx) => {
          const isRadiant = idx < 5;
          const gold = pl && typeof pl.gold_delta === "number" ? pl.gold_delta : 0;
          if (isRadiant) radiantGold += gold;
          else direGold += gold;
          if (pl && pl.deaths > 0) {
            if (isRadiant) radiantDeaths += pl.deaths;
            else direDeaths += pl.deaths;
          }
          const dp = pl && pl.deaths_pos;
          if (dp && typeof dp === "object") {
            Object.entries(dp).forEach(([x, ys]) => {
              if (!ys || typeof ys !== "object") return;
              Object.keys(ys).forEach((y) => {
                points.push({ x: Number(x), y: Number(y), radiant: isRadiant });
              });
            });
          }
        });

        return {
          raw: tf,
          start: tf.start,
          end: tf.end,
          deaths: tf.deaths || radiantDeaths + direDeaths,
          radiantGold,
          direGold,
          radiantDeaths,
          direDeaths,
          points,
        };
      })
      .filter((f) => f.deaths > 0);
  }, [match]);

  /* Драка, после которой перевес перешёл к другой стороне и остался там. */
  const turningIndex = useMemo(() => {
    const turn = findTurningMinute(match && match.radiant_gold_adv);
    if (!turn) return -1;
    const adv = match.radiant_gold_adv;
    const radiantTook = adv[adv.length - 1] > 0;
    return fights.findIndex((f) => {
      const minute = f.start / 60;
      return minute >= turn - 2 && minute <= turn + 0.5 && f.radiantGold > f.direGold === radiantTook;
    });
  }, [match, fights]);

  const [openIndex, setOpenIndex] = useState(() => Math.max(0, turningIndex));

  if (fights.length === 0) {
    return (
      <div style={styles.panel}>
        <div style={styles.panelHeader}>
          <span style={styles.panelTitle}>Командные драки</span>
        </div>
        <div style={styles.emptyState}>
          Для этого матча нет подробного разбора — драки доступны только у обработанных игр.
        </div>
      </div>
    );
  }

  const index = Math.min(openIndex, fights.length - 1);
  const active = fights[index];
  const story = readFight(match, active.raw, (i) => heroById(match.players[i]?.hero_id)?.name);
  const facts = fightFacts(story, (i) => heroById(match.players[i]?.hero_id)?.localized_name || "Герой");
  const swing = active.radiantGold - active.direGold;
  const even = Math.abs(swing) < 500;
  const winner = swing > 0 ? "Radiant" : "Dire";
  const roshans = (match.objectives || []).filter((o) => o.type === "CHAT_MESSAGE_ROSHAN_KILL");

  return (
    <div style={styles.panel}>
      <div className="battle">
        <div className="battle-map">
          <h2 style={styles.battleTitle}>Матч на карте</h2>
          <MatchMap match={match} heroById={heroById} time={active.start} points={story.points} order={story.deaths.map((d) => d.victim)}
            others={fights.filter((f) => f !== active).flatMap((f) => f.points).map((p) => ({ x: mapX(p.x), y: mapY(p.y), radiant: p.radiant }))} />
          <MapLegend others />
          <FightTimeline fights={fights} active={active} duration={match.duration} roshans={roshans} />
          <div className="rank-scroll" style={styles.fightTabs}>
            {fights.map((f, i) => {
              const s = f.radiantGold - f.direGold;
              const color = Math.abs(s) < 500 ? "#9AA6B3" : s > 0 ? "#35D399" : "#F06B75";
              return (
                <button
                  key={i}
                  aria-pressed={i === index}
                  style={{
                    ...styles.fightTab,
                    background: i === index ? "#2A3744" : "transparent",
                    borderBottomColor: i === index ? color : "transparent",
                    color: i === index ? color : "#9AA6B3",
                  }}
                  onClick={() => setOpenIndex(i)}
                >
                  {fmtClock(f.start)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="battle-side">
          <h3 style={styles.battleHead}>
            {fmtClock(active.start)}. {index === turningIndex
              ? "Здесь перевернулась игра"
              : even ? "Равный размен" : `Драку выиграл ${winner}`}
          </h3>
          <ul className="deck-story">
            {facts.map((x) => <li key={x}>{x}</li>)}
            <li>{even ? "По золоту почти поровну." : `${winner} получил на ${fmtThousands(Math.abs(swing))} золота больше.`}{index === turningIndex && " После этого перевес больше не возвращался."}</li>
          </ul>
          <FightTable story={story} mine={null} match={match} heroById={heroById} />
          <button
            style={{ ...styles.homeCta, marginTop: 0, marginBottom: 14 }}
            disabled={fights.length < 2}
            onClick={() => setOpenIndex((index + 1) % fights.length)}
          >
            Следующая драка
          </button>
          {(() => {
            const st = fightStars(match, active.raw);
            const who = (i) => heroById(match.players?.[i]?.hero_id)?.localized_name || "Герой";
            return (
              <div style={{ marginBottom: 14 }}>
                {st.best && <div><b style={{ color: "#35D399" }}>Вытащил: {who(st.best.i)}</b> <span className="pf-note">{st.best.note}</span></div>}
                {st.worst && <div><b style={{ color: "#F06B75" }}>Подвёл: {who(st.worst.i)}</b> <span className="pf-note">{st.worst.note}</span></div>}
              </div>
            );
          })()}
          <details className="ls"><summary>Кто что нажал</summary><FightDetail
            match={match}
            fight={active}
            heroById={heroById}
            itemCatalog={itemCatalog}
            abilityCatalog={abilityCatalog}
            abilityIds={abilityIds}
          /></details>
        </div>
      </div>
    </div>
  );
}

/* Шкала матча: столбик вверх, если драку по золоту выиграл Radiant, вниз, если Dire. */
function FightTimeline({ fights, active, duration, roshans }) {
  const W = 800;
  const end = Math.max(duration || 0, ...fights.map((f) => f.start), 60);
  const x = (t) => 6 + (Math.max(0, t) / end) * (W - 12);
  const biggest = Math.max(1000, ...fights.map((f) => Math.abs(f.radiantGold - f.direGold)));
  return (
    <svg viewBox={`0 0 ${W} 92`} style={{ display: "block", width: "100%", height: "auto", marginTop: 14 }}
      role="img" aria-label="Шкала матча с драками и Рошаном">
      <path d={`M0 42H${W}`} stroke="#9AA6B3" strokeWidth="2" />
      <path d={`M0 42H${x(active.start)}`} stroke="#F1F4F7" strokeWidth="5" />
      {fights.map((f, i) => {
        const swing = f.radiantGold - f.direGold;
        const h = 7 + (Math.abs(swing) / biggest) * 25;
        return <rect key={i} x={x(f.start) - 4} y={swing >= 0 ? 42 - h : 42} width="8" height={h} fill={swing >= 0 ? "#35D399" : "#F06B75"} />;
      })}
      {roshans.map((r, i) => (
        <circle key={`r${i}`} cx={x(r.time)} cy="42" r="7" fill="#0B0F14" stroke={r.team === 2 ? "#35D399" : "#F06B75"} strokeWidth="3" />
      ))}
      <path d={`m${x(active.start)} 30 12 12-12 12-12-12z`} fill="#F1F4F7" />
      <text x="0" y="88" fill="#9AA6B3" fontSize="18">0:00</text>
      <text x={W} y="88" fill="#9AA6B3" fontSize="18" textAnchor="end">{fmtClock(end)}</text>
    </svg>
  );
}

/* ===== Подробный разбор матча =====
   Всё считается по разобранному матчу OpenDota. Чего в данных нет (позиции по
   ходу игры, перезарядки, мана) — того не утверждаем. */

/* Активные предметы, неиспользование которых в драке стоит отметить. */
const FIGHT_ITEMS = [
  "black_king_bar", "blink", "overwhelming_blink", "swift_blink", "arcane_blink",
  "glimmer_cape", "force_staff", "hurricane_pike", "ghost", "ethereal_blade",
  "sheepstick", "cyclone", "wind_waker", "lotus_orb", "mekansm", "guardian_greaves",
  "crimson_guard", "pipe", "shivas_guard", "satanic", "manta", "refresher", "orchid",
  "bloodthorn", "nullifier", "abyssal_blade", "heavens_halberd", "solar_crest",
];
/* Если куплено улучшение, исходного предмета у героя уже нет. */
const ITEM_UPGRADES = {
  blink: ["overwhelming_blink", "swift_blink", "arcane_blink"],
  force_staff: ["hurricane_pike"],
  cyclone: ["wind_waker"],
  orchid: ["bloodthorn"],
  mekansm: ["guardian_greaves"],
  ghost: ["ethereal_blade"],
};
/* Опыт, нужный для уровней 1..30. Используется только для оценки уровня. */
const XP_LEVELS = [
  0, 240, 640, 1160, 1760, 2440, 3200, 4000, 4900, 5900, 7000, 8200, 9500, 10900,
  12400, 14000, 15700, 17500, 19400, 21400, 23600, 26000, 28600, 31400, 34400,
  38400, 43400, 49400, 56400, 63900,
];

function fmtClock(sec) {
  const s = Math.abs(Math.round(sec || 0));
  return `${sec < 0 ? "-" : ""}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function abilityCooldown(info) {
  const cd = info && info.cd;
  const list = (Array.isArray(cd) ? cd : [cd]).map(Number).filter((v) => Number.isFinite(v) && v > 0);
  return list.length ? Math.min(...list) : 0;
}

/* Активные способности героя, которые к этой драке уже были изучены. */
function learnedActives(player, npcName, level, catalog, abilityIds) {
  const list = catalog?.heroAbilities?.[npcName]?.abilities;
  if (!Array.isArray(list)) return [];
  const upgrades = Array.isArray(player.ability_upgrades_arr) ? player.ability_upgrades_arr : [];
  const taken = new Set(upgrades.slice(0, level).map((id) => abilityIds?.[String(id)]));
  return list.filter((key) => {
    const info = catalog.abilities?.[key];
    if (!info || !info.dname || key === "generic_hidden") return false;
    const behavior = [].concat(info.behavior || []);
    if (behavior.some((b) => b === "Passive" || b === "Hidden" || b === "Autocast")) return false;
    if (!(abilityCooldown(info) > 1)) return false; // стрелы и переключатели по нажатиям не проверить
    return taken.has(key);
  });
}

function itemsOwnedAt(player, time) {
  const bought = new Set(
    (player.purchase_log || []).filter((p) => p.time <= time).map((p) => p.key)
  );
  return FIGHT_ITEMS.filter(
    (key) => bought.has(key) && !(ITEM_UPGRADES[key] || []).some((up) => bought.has(up))
  );
}

function FightDetail({ match, fight, heroById, itemCatalog, abilityCatalog, abilityIds }) {
  const players = match.players || [];
  const rows = (fight.raw.players || []).map((f, i) => {
    const player = players[i] || {};
    const hero = heroById(player.hero_id);
    const used = f.ability_uses || {};
    const items = f.item_uses || {};
    const took =
      (f.damage || 0) > 0 || (f.healing || 0) > 0 || (f.deaths || 0) > 0 ||
      Object.keys(used).length > 0;
    const level = XP_LEVELS.filter((x) => x <= (f.xp_start || 0)).length;
    const unused = took && hero && abilityCatalog && abilityIds
      ? learnedActives(player, hero.name, level, abilityCatalog, abilityIds)
          .filter((key) => !used[key])
          .map((key) => {
            const info = abilityCatalog.abilities[key];
            const cd = abilityCooldown(info);
            const maybeCooldown = (match.teamfights || []).some(
              (prev) =>
                prev.start < fight.raw.start &&
                prev.players?.[i]?.ability_uses?.[key] &&
                fight.raw.start - prev.end < cd
            );
            return { key, name: info.dname, maybeCooldown };
          })
      : [];
    const unusedItems = took
      ? itemsOwnedAt(player, fight.raw.start).filter((key) => !items[key])
      : [];
    return { i, player, hero, f, used, items, took, unused, unusedItems };
  });

  const abilityName = (key) => abilityCatalog?.abilities?.[key]?.dname || key.replace(/_/g, " ");
  const itemName = (key) => itemCatalog?.items?.[key]?.dname || key.replace(/_/g, " ");
  const uses = (obj, name) =>
    Object.entries(obj).filter(([k]) => isCombatKey(k)).map(([k, n]) => (n > 1 ? `${name(k)} ×${n}` : name(k))).join(", ");
  const victims = (killed) =>
    Object.keys(killed || {})
      .filter((k) => k.startsWith("npc_dota_hero_"))
      .map((k) => players.map((p) => heroById(p.hero_id)).find((h) => h && h.name === k)?.localized_name)
      .filter(Boolean)
      .join(", ");

  return (
    <div style={{ marginTop: 12 }}>
      <div style={styles.deepNote}>
        {fmtClock(fight.raw.start)} – {fmtClock(fight.raw.end)}
      </div>
      {rows.map((r) => (
        <div key={r.i} style={{ ...styles.deepRow, opacity: r.took ? 1 : 0.55 }}>
          <div style={styles.deepHead}>
            {r.hero && <HeroIcon hero={r.hero} style={styles.deepIcon} />}
            <span style={styles.deepName}>{r.hero?.localized_name || "Герой"}</span>
            <span style={{ fontSize: 13, color: r.i < 5 ? "#35D399" : "#F06B75" }}>{r.i < 5 ? "Radiant" : "Dire"}</span>
            {(r.f.deaths || 0) > 0 && <span style={{ ...styles.deepBadge, color: "#F06B75" }}>погиб</span>}
            {(r.f.buybacks || 0) > 0 && <span style={{ ...styles.deepBadge, color: "#D9AE55" }}>байбэк</span>}
          </div>
          {!r.took ? (
            <div style={styles.deepLine}>Не участвовал в драке</div>
          ) : (
            <>
              <div style={styles.deepLine}>
                Урон {fmtThousands(r.f.damage)} · лечение {fmtThousands(r.f.healing)} · золото {r.f.gold_delta > 0 ? "+" : ""}{r.f.gold_delta || 0}
              </div>
              {victims(r.f.killed) && <div style={styles.deepLine}>Убил: {victims(r.f.killed)}</div>}
              {Object.keys(r.used).length > 0 && <div style={styles.deepLine}>Способности: {uses(r.used, abilityName)}</div>}
              {Object.keys(r.items).length > 0 && <div style={styles.deepLine}>Предметы: {uses(r.items, itemName)}</div>}
              {(r.unused.length > 0 || r.unusedItems.length > 0) && (
                <div style={{ ...styles.deepLine, color: "#D9AE55" }}>
                  Не использовал:{" "}
                  {[
                    ...r.unused.map((u) => (u.maybeCooldown ? `${u.name} (возможно, перезарядка)` : u.name)),
                    ...r.unusedItems.map(itemName),
                  ].join(", ")}
                </div>
              )}
              {(r.f.deaths || 0) > 0 && r.unusedItems.includes("black_king_bar") && (
                <div style={{ ...styles.deepLine, color: "#F06B75" }}>Погиб, не нажав Black King Bar</div>
              )}
            </>
          )}
        </div>
      ))}
      <div style={styles.deepNote}>
        «Не использовал» не всегда ошибка: перезарядка и мана в данных не видны, а
        изученные способности определены по расчётному уровню героя.
      </div>
    </div>
  );
}

function buildTimeline(match, heroById, itemCatalog) {
  const events = [];
  const players = match.players || [];
  const heroOfSlot = (slot) =>
    heroById(players.find((p) => p.player_slot === slot)?.hero_id)?.localized_name || "игрок";
  const side = (radiant) => (radiant ? "Radiant" : "Dire");
  const push = (time, type, radiant, text) => events.push({ time, type, radiant, text });
  const lanes = { top: "верх", mid: "мид", bot: "низ" };

  (match.objectives || []).forEach((o) => {
    if (o.type === "CHAT_MESSAGE_ROSHAN_KILL") {
      push(o.time, "obj", o.team === 2, `${side(o.team === 2)} убили Рошана`);
    } else if (o.type === "CHAT_MESSAGE_MINIBOSS_KILL") {
      push(o.time, "obj", o.team === 2, `${side(o.team === 2)} убили Терзателя`);
    } else if (o.type === "CHAT_MESSAGE_AEGIS" || o.type === "CHAT_MESSAGE_AEGIS_STOLEN" || o.type === "CHAT_MESSAGE_DENIED_AEGIS") {
      const verb = o.type === "CHAT_MESSAGE_AEGIS" ? "подобрал" : o.type === "CHAT_MESSAGE_AEGIS_STOLEN" ? "украл" : "уничтожил";
      push(o.time, "obj", o.player_slot < 128, `${heroOfSlot(o.player_slot)} ${verb} аегис`);
    } else if (o.type === "CHAT_MESSAGE_FIRSTBLOOD") {
      push(o.time, "fight", o.player_slot < 128, `Первая кровь: ${heroOfSlot(o.player_slot)}`);
    } else if (o.type === "building_kill" && typeof o.key === "string") {
      const m = o.key.match(/(goodguys|badguys)_(tower(\d)|melee_rax|range_rax|fort)_?(top|mid|bot)?/);
      if (!m) return;
      const lost = m[1] === "goodguys";
      const what = m[3] ? `башню T${m[3]}` : m[2] === "fort" ? "древнего" : m[2] === "melee_rax" ? "казармы ближнего боя" : "казармы дальнего боя";
      push(o.time, "building", !lost, `${side(lost)} потеряли ${what}${m[4] ? ` (${lanes[m[4]]})` : ""}`);
    }
  });

  (match.teamfights || []).forEach((tf) => {
    if (!tf.deaths) return;
    const gold = (tf.players || []).reduce((s, p, i) => s + (i < 5 ? 1 : -1) * (p.gold_delta || 0), 0);
    push(tf.start, "fight", gold >= 0, `Драка: смертей ${tf.deaths}, перевес ${side(gold >= 0)} +${fmtThousands(Math.abs(gold))} золота`);
  });

  players.forEach((p) => {
    const name = heroById(p.hero_id)?.localized_name || "Герой";
    const radiant = p.player_slot < 128;
    (p.buyback_log || []).forEach((b) => push(b.time, "buyback", radiant, `${name}: байбэк`));
    const seen = new Set();
    (p.purchase_log || []).forEach((b) => {
      const info = itemCatalog?.items?.[b.key];
      if (!info || seen.has(b.key) || (info.cost || 0) < 2000 || b.key.startsWith("recipe")) return;
      seen.add(b.key);
      push(b.time, "item", radiant, `${name}: ${info.dname || b.key}`);
    });
  });

  return events.sort((a, b) => a.time - b.time);
}

const TIMELINE_FILTERS = [
  { key: "all", label: "Всё" },
  { key: "obj", label: "Рошан и Терзатель" },
  { key: "fight", label: "Драки" },
  { key: "building", label: "Строения" },
  { key: "item", label: "Предметы" },
  { key: "buyback", label: "Байбэки" },
];

function TimelinePanel({ match, heroById, itemCatalog }) {
  const [filter, setFilter] = useState("all");
  const events = useMemo(() => buildTimeline(match, heroById, itemCatalog), [match, itemCatalog]);
  if (!Array.isArray(match.radiant_gold_adv)) return null;
  const shown = filter === "all" ? events : events.filter((e) => e.type === filter);

  return (
    <div style={styles.panel}>
      <div style={styles.panelHeader}>
        <span style={styles.panelTitle}>Хронология матча</span>
      </div>
      <div style={styles.deepChips}>
        {TIMELINE_FILTERS.map((f) => (
          <button
            key={f.key}
            style={{ ...styles.fightTab, color: filter === f.key ? "#F1F4F7" : "#9AA6B3", borderColor: filter === f.key ? "#35D399" : "#2A3744" }}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div style={styles.deepScroll}>
        {shown.length === 0 && <div style={styles.deepLine}>Таких событий в матче нет.</div>}
        {shown.map((e, i) => (
          <div key={i} style={styles.deepEvent}>
            <span style={styles.deepTime}>{fmtClock(e.time)}</span>
            <span style={{ ...styles.deepDot, background: e.radiant ? "#35D399" : "#F06B75" }} />
            <span>{e.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MacroPanel({ match, heroById }) {
  if (!Array.isArray(match.radiant_gold_adv)) return null;
  const players = match.players || [];

  return (
    <div style={styles.panel}>
      <div style={styles.panelHeader}>
        <span style={styles.panelTitle}>Макро по игрокам</span>
      </div>
      {players.map((p, i) => {
        const hero = heroById(p.hero_id);
        const inFights = (match.teamfights || []).reduce((s, tf) => s + (tf.players?.[i]?.deaths || 0), 0);
        const outside = Math.max(0, (p.deaths || 0) - inFights);
        /* вард живёт около 6 минут: заметно меньше — значит, его сломали */
        const removed = (p.obs_left_log || []).filter((left) => {
          const placed = (p.obs_log || []).find((o) => o.ehandle === left.ehandle);
          return placed && left.time - placed.time < 350 && left.time < (match.duration || 0) - 5;
        }).length;
        return (
          <div key={p.player_slot} style={{ ...styles.deepRow }}>
            <div style={styles.deepHead}>
              {hero && <HeroIcon hero={hero} style={styles.deepIcon} />}
              <span style={styles.deepName}>{hero?.localized_name || "Герой"}</span>
              <span style={{ fontSize: 13, color: p.player_slot < 128 ? "#35D399" : "#F06B75" }}>{p.player_slot < 128 ? "Radiant" : "Dire"}</span>
            </div>
            <div style={styles.deepLine}>
              Смертей {p.deaths || 0}, из них вне командных драк {outside}
              {typeof p.teamfight_participation === "number" && ` · участие в драках ${Math.round(p.teamfight_participation * 100)}%`}
            </div>
            <div style={styles.deepLine}>
              {typeof p.lane_efficiency_pct === "number" && `Эффективность линии ${p.lane_efficiency_pct}% · `}
              стаков {p.camps_stacked || 0} · рун {p.rune_pickups || 0} · станов {Math.round(p.stuns || 0)} с
            </div>
            <div style={styles.deepLine}>
              Варды: обзорные {p.obs_placed || 0}{removed > 0 ? ` (сломано ${removed})` : ""}, сентри {p.sen_placed || 0} · байбэков {(p.buyback_log || []).length}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function fmtThousands(v) {
  if (typeof v !== "number") return "—";
  return v >= 1000 ? `${(v / 1000).toFixed(1).replace(".", ",")}к` : String(v);
}

/* Получено урона есть только у разобранных матчей, поэтому иконку рисуем сами,
   чтобы не тянуть лишнюю зависимость. */
function ShieldAlertIconLike() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#35D399" strokeWidth="2.5">
      <path d="M12 2 L20 6 V12 C20 17 16 21 12 22 C8 21 4 17 4 12 V6 Z" />
    </svg>
  );
}

/* Личный разбор. Процентили считает сам OpenDota: они показывают, как эта игра
   выглядит на фоне других игр на том же герое. Есть только у разобранных матчей. */
const BENCH_LABELS = {
  gold_per_min: "Золото в минуту",
  xp_per_min: "Опыт в минуту",
  kills_per_min: "Убийства",
  last_hits_per_min: "Добивание",
  hero_damage_per_min: "Урон по героям",
  tower_damage: "Урон по строениям",
  stuns_per_min: "Контроль",
  hero_healing_per_min: "Лечение",
};

function PersonalReview({ match, accountId, isOwn = true, heroById, itemCatalog }) {
  const me = useMemo(() => {
    if (!match || !accountId) return null;
    return (match.players || []).find((p) => String(p.account_id) === String(accountId)) || null;
  }, [match, accountId]);

  if (!me) return null;

  const hero = heroById(me.hero_id);
  const won = (me.player_slot < 128) === match.radiant_win;
  const kda = me.deaths > 0 ? ((me.kills + me.assists) / me.deaths).toFixed(2).replace(".", ",") : "∞";

  const marks = Object.entries(me.benchmarks || {})
    .map(([key, val]) => {
      const pct = val && typeof val.pct === "number" ? Math.round(val.pct * 100) : null;
      if (pct == null || !BENCH_LABELS[key]) return null;
      return { key, label: BENCH_LABELS[key], pct };
    })
    .filter(Boolean)
    .sort((a, b) => b.pct - a.pct);

  const best = marks[0];
  const worst = marks[marks.length - 1];

  return (
    <div style={{ ...styles.panel, borderLeft: `4px solid ${won ? "#35D399" : "#F06B75"}` }}>
      <div style={styles.panelHeader}>
        <span style={{ ...styles.panelTitle, color: won ? "#35D399" : "#F06B75" }}>
          {isOwn ? "Твоя игра" : me.personaname || "Игрок"}: {won ? "победа" : "поражение"}
        </span>
      </div>

      <div style={styles.personalTop}>
        <HeroIcon hero={hero} style={styles.personalPortrait} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={styles.personalHero}>{hero ? hero.localized_name : "Герой"}</div>
          <div style={styles.personalKda}>
            {me.kills}/{me.deaths}/{me.assists} · KDA {kda}
          </div>
          <div style={styles.playerStatsRow}>
            {typeof me.net_worth === "number" && (
              <span style={styles.playerStat}><Gem size={10} color="#D9AE55" /> {fmtThousands(me.net_worth)}</span>
            )}
            {typeof me.hero_damage === "number" && (
              <span style={styles.playerStat}><Swords size={10} color="#F06B75" /> {fmtThousands(me.hero_damage)}</span>
            )}
            {typeof me.last_hits === "number" && (
              <span style={styles.playerStat}>{me.last_hits} добито</span>
            )}
          </div>
        </div>
      </div>

      {marks.length === 0 ? (
        <div style={styles.emptyState}>
          Показателей в сравнении с другими играми нет — реплей матча не разобран.
        </div>
      ) : (
        <>
          <div style={styles.benchIntro}>
            Насколько эта игра лучше других игр на этом герое
          </div>

          {marks.map((mk) => (
            <div key={mk.key} style={styles.benchRow}>
              <span style={styles.benchLabel}>{mk.label}</span>
              <div style={styles.benchTrack}>
                <div
                  style={{
                    ...styles.benchFill,
                    width: `${mk.pct}%`,
                    background: mk.pct >= 60 ? "#35D399" : mk.pct >= 35 ? "#D9AE55" : "#F06B75",
                  }}
                />
              </div>
              <span
                style={{
                  ...styles.benchPct,
                  color: mk.pct >= 60 ? "#35D399" : mk.pct >= 35 ? "#D9AE55" : "#F06B75",
                }}
              >
                {mk.pct}%
              </span>
            </div>
          ))}

          {best && worst && best.key !== worst.key && (
            <div style={styles.benchSummary}>
              Сильнее всего — {best.label.toLowerCase()} (лучше {best.pct}% игр),
              слабее всего — {worst.label.toLowerCase()} (лучше {worst.pct}%).
            </div>
          )}
        </>
      )}

      <SkillBuild player={me} heroById={heroById} />
      <PurchaseTimeline player={me} catalog={itemCatalog} />
    </div>
  );
}

/* Порядок покупок с минутами — есть только у разобранных матчей.
   Мелочь вроде тангов и веток отсеиваем по цене, иначе список не читается. */
const TIMELINE_MIN_COST = 500;

function PurchaseTimeline({ player, catalog }) {
  const items = useMemo(() => {
    const log = player && player.purchase_log;
    if (!Array.isArray(log) || !catalog) return [];
    return log
      .map((entry) => {
        if (!entry || !entry.key) return null;
        const data = catalog.items[entry.key];
        if (!data || !data.cost || data.cost < TIMELINE_MIN_COST) return null;
        return {
          key: entry.key,
          name: data.dname || entry.key,
          img: data.img,
          cost: data.cost,
          minute: Math.max(0, Math.round((entry.time || 0) / 60)),
        };
      })
      .filter(Boolean);
  }, [player, catalog]);

  if (items.length === 0) return null;

  return (
    <div style={styles.timelineWrap}>
      <div style={styles.timelineTitle}>Порядок покупок</div>
      <div style={styles.timelineRow}>
        {items.map((it, i) => (
          <div key={`${it.key}-${i}`} style={styles.timelineItem} title={`${it.name} · ${it.cost} золота`}>
            <img
              src={img(it.img)}
              alt={it.name}
              style={styles.matchItemIcon}
              onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
            />
            <span style={styles.timelineMin}>{it.minute}′</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* Итоги линий: сравниваем золото команд на 10-й минуте внутри каждой линии.
   Данные поминутные, поэтому доступны только у разобранных матчей. */
const LANE_TITLES = { 1: "Нижняя линия", 2: "Центральная линия", 3: "Верхняя линия" };

function LaneOutcomes({ match, heroById }) {
  const lanes = useMemo(() => {
    const players = (match && match.players) || [];
    if (players.length === 0) return [];

    const byLane = {};
    players.forEach((p) => {
      /* lane — сторона карты (1 низ, 2 мид, 3 верх). lane_role у каждой команды свой:
         «лёгкая» Radiant снизу, а «лёгкая» Dire сверху, по нему пары получались неверными. */
      const radiant = p.player_slot < 128;
      const lane = p.lane || (p.lane_role === 1 ? (radiant ? 1 : 3) : p.lane_role === 3 ? (radiant ? 3 : 1) : p.lane_role);
      if (!lane || lane > 3 || p.lane_role === 4) return; // джунгли не сравниваем
      if (!byLane[lane]) byLane[lane] = { radiant: [], dire: [] };
      const side = p.player_slot < 128 ? "radiant" : "dire";
      byLane[lane][side].push(p);
    });

    return Object.entries(byLane)
      .map(([lane, sides]) => {
        function goldAt10(list) {
          let sum = 0;
          let known = false;
          list.forEach((p) => {
            const t = p.gold_t;
            if (Array.isArray(t) && t.length > 10) {
              sum += t[10];
              known = true;
            }
          });
          return known ? sum : null;
        }
        const r = goldAt10(sides.radiant);
        const d = goldAt10(sides.dire);
        if (r == null || d == null || sides.radiant.length === 0 || sides.dire.length === 0) return null;
        const diff = r - d;
        return {
          lane: Number(lane),
          title: LANE_TITLES[lane] || `Линия ${lane}`,
          radiant: sides.radiant,
          dire: sides.dire,
          diff,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.lane - b.lane);
  }, [match]);

  if (lanes.length === 0) return null;

  return (
    <div style={styles.panel}>
      <div style={styles.panelHeader}>
        <span style={styles.panelTitle}>Итоги линий на 10-й минуте</span>
      </div>

      {lanes.map((l) => {
        const draw = Math.abs(l.diff) < 500;
        const radiantWon = l.diff > 0;
        const color = draw ? "#9AA6B3" : radiantWon ? "#35D399" : "#F06B75";
        return (
          <div key={l.lane} style={styles.laneRow}>
            <div style={styles.laneHeroes}>
              {l.radiant.map((p) => (
                <HeroIcon key={`r${p.player_slot}`} hero={heroById(p.hero_id)} style={styles.laneIcon} />
              ))}
              <span style={styles.laneVs}>против</span>
              {l.dire.map((p) => (
                <HeroIcon key={`d${p.player_slot}`} hero={heroById(p.hero_id)} style={styles.laneIcon} />
              ))}
            </div>
            <div style={{ ...styles.laneVerdict, color }}>
              {draw ? "Ровная линия" : `Победа ${radiantWon ? "Radiant" : "Dire"}`}
              <span style={styles.laneDiff}>
                {draw ? "" : `+${Math.abs(Math.round(l.diff / 100) / 10)}к золота`}
              </span>
            </div>
            <div style={styles.laneTitle}>{l.title}</div>
          </div>
        );
      })}
    </div>
  );
}

/* Матрица убийств: OpenDota хранит у каждого игрока поле killed — сколько раз
   он убил каждого героя. Строим сетку «кто кого». */
function KillMatrix({ match, heroById }) {
  const data = useMemo(() => {
    const players = (match && match.players) || [];
    const radiant = players.filter((p) => p.player_slot < 128);
    const dire = players.filter((p) => p.player_slot >= 128);
    if (radiant.length === 0 || dire.length === 0) return null;

    const hasKills = players.some((p) => p.killed && Object.keys(p.killed).length > 0);
    if (!hasKills) return null;

    function rowFor(killer, victims) {
      return victims.map((v) => {
        const hero = heroById(v.hero_id);
        const key = hero ? hero.name : null;
        const n = key && killer.killed ? killer.killed[key] || 0 : 0;
        return { hero, count: n };
      });
    }

    return {
      radiant: radiant.map((p) => ({ player: p, hero: heroById(p.hero_id), cells: rowFor(p, dire) })),
      dire: dire.map((p) => ({ player: p, hero: heroById(p.hero_id), cells: rowFor(p, radiant) })),
      radiantHeroes: radiant.map((p) => heroById(p.hero_id)),
      direHeroes: dire.map((p) => heroById(p.hero_id)),
    };
  }, [match, heroById]);

  const [side, setSide] = useState("radiant");

  if (!data) return null;

  const rows = side === "radiant" ? data.radiant : data.dire;
  const columns = side === "radiant" ? data.direHeroes : data.radiantHeroes;

  return (
    <div style={styles.panel}>
      <div style={styles.panelHeader}>
        <span style={styles.panelTitle}>Разбор убийств</span>
      </div>

      <div style={styles.segment}>
        <button
          style={{ ...styles.segmentBtn, ...(side === "radiant" ? styles.segmentBtnActive : {}) }}
          onClick={() => setSide("radiant")}
        >
          Убийства Radiant
        </button>
        <button
          style={{ ...styles.segmentBtn, ...(side === "dire" ? styles.segmentBtnActive : {}) }}
          onClick={() => setSide("dire")}
        >
          Убийства Dire
        </button>
      </div>

      <div style={styles.killScroll}>
        <table style={styles.killTable}>
          <thead>
            <tr>
              <th style={styles.killCorner} />
              {columns.map((h, i) => (
                <th key={i} style={styles.killHeadCell}>
                  <HeroIcon hero={h} style={styles.killIcon} />
                </th>
              ))}
              <th style={styles.killHeadCell}><span style={styles.killTotalLabel}>всего</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => {
              const total = r.cells.reduce((s, x) => s + x.count, 0);
              return (
                <tr key={ri}>
                  <td style={styles.killRowHead}>
                    <HeroIcon hero={r.hero} style={styles.killIcon} />
                  </td>
                  {r.cells.map((cell, ci) => (
                    <td key={ci} style={styles.killCell}>
                      <span style={{ ...styles.killValue, opacity: cell.count ? 1 : 0.25 }}>
                        {cell.count}
                      </span>
                    </td>
                  ))}
                  <td style={styles.killCell}>
                    <span style={{ ...styles.killValue, color: "#F1F4F7" }}>{total}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* Порядок прокачки: у разобранных матчей есть последовательность выбранных
   способностей. Показываем её для игрока, чей матч смотрим. */
function SkillBuild({ player, heroById }) {
  const [maps, setMaps] = useState(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getAbilityIds(), getAbilitiesCatalog()])
      .then(([ids, cat]) => { if (!cancelled) setMaps({ ids, abilities: cat.abilities }); })
      .catch(() => { /* без каталога блок не показываем */ });
    return () => { cancelled = true; };
  }, []);

  const steps = useMemo(() => {
    const arr = player && player.ability_upgrades_arr;
    if (!Array.isArray(arr) || !maps) return [];
    return arr.map((id, i) => {
      const key = maps.ids[String(id)];
      const data = key ? maps.abilities[key] : null;
      return {
        level: i + 1,
        key,
        name: data && data.dname ? data.dname : key || "?",
        img: data && data.img ? data.img : null,
      };
    });
  }, [player, maps]);

  if (steps.length === 0) return null;

  return (
    <div style={styles.timelineWrap}>
      <div style={styles.timelineTitle}>Порядок прокачки</div>
      <div style={styles.timelineRow}>
        {steps.map((s) => (
          <div key={s.level} style={styles.timelineItem} title={`${s.level} уровень — ${s.name}`}>
            {s.img ? (
              <img
                src={img(s.img)}
                alt={s.name}
                style={styles.skillIcon}
                onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
              />
            ) : (
              <div style={{ ...styles.skillIcon, background: "#2A3744" }} />
            )}
            <span style={styles.timelineMin}>{s.level}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MatchTeam({ title, color, players, heroById, onOpenCard, itemCatalog, positions }) {
  return (
    <div style={{ ...styles.panel, borderLeft: `4px solid ${color}` }}>
      <div style={styles.panelHeader}>
        <span style={{ ...styles.panelTitle, color }}>{title}</span>
      </div>
      {players.map((p) => {
        const hero = heroById(p.hero_id);
        const kda = p.deaths > 0 ? ((p.kills + p.assists) / p.deaths).toFixed(1).replace(".", ",") : "∞";
        return (
          <div key={p.player_slot} style={styles.matchPlayer} onClick={() => hero && onOpenCard(hero.id)}>
            <HeroIcon hero={hero} style={styles.matchupIcon} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={styles.matchupName}>
                {hero ? hero.localized_name : "Герой"}
                {positions?.[p.player_slot] && (
                  <span style={styles.laneTag}>{POSITION_NAMES[positions[p.player_slot]]}</span>
                )}
              </div>

              <div style={styles.playerNick}>
                {p.personaname || (p.account_id && !String(p.account_id).startsWith("slot") ? `Игрок ${p.account_id}` : "Аноним")}
              </div>

              <div style={{ ...styles.mutedText, fontSize: 13 }}>
                {p.kills}/{p.deaths}/{p.assists} · KDA {kda} · {p.gold_per_min || 0} зол/мин · {p.last_hits || 0} добито
              </div>

              <div style={styles.playerStatsRow}>
                {typeof p.net_worth === "number" && (
                  <span style={styles.playerStat} title="Общая ценность">
                    <Gem size={10} color="#D9AE55" /> {fmtThousands(p.net_worth)}
                  </span>
                )}
                {typeof p.hero_damage === "number" && (
                  <span style={styles.playerStat} title="Урон по героям">
                    <Swords size={10} color="#F06B75" /> {fmtThousands(p.hero_damage)}
                  </span>
                )}
                {typeof p.damage_taken === "number" && (
                  <span style={styles.playerStat} title="Получено урона">
                    <ShieldAlertIconLike /> {fmtThousands(p.damage_taken)}
                  </span>
                )}
                {typeof p.tower_damage === "number" && p.tower_damage > 0 && (
                  <span style={styles.playerStat} title="Урон по строениям">
                    <Network size={10} color="#35D399" /> {fmtThousands(p.tower_damage)}
                  </span>
                )}
              </div>

              <PlayerItems player={p} catalog={itemCatalog} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- тренажёр драфта (Captain's Mode) ---------- */

/* Стандартная последовательность CM: 14 банов и 10 пиков, по 7 и 5 на команду.
   Схема у Valve менялась между патчами — здесь взята общепринятая современная. */
const CM_SEQUENCE = [
  ["radiant", "ban"], ["dire", "ban"], ["radiant", "ban"], ["dire", "ban"],
  ["radiant", "pick"], ["dire", "pick"], ["dire", "pick"], ["radiant", "pick"],
  ["radiant", "ban"], ["dire", "ban"], ["radiant", "ban"],
  ["dire", "ban"], ["radiant", "ban"], ["dire", "ban"],
  ["dire", "pick"], ["radiant", "pick"], ["radiant", "pick"], ["dire", "pick"],
  ["radiant", "ban"], ["dire", "ban"], ["radiant", "ban"], ["dire", "ban"],
  ["radiant", "pick"], ["dire", "pick"],
];

/* Кого команда ещё может взять: не больше трёх кор-героев и минимум два саппорта,
   иначе бот собирает пять керри. Роли берём из тегов OpenDota — других данных нет. */
function isCore(h) {
  return (h.roles || []).includes("Carry");
}
function isSupport(h) {
  return (h.roles || []).includes("Support");
}

/* Состав задаётся по слотам, а не «мягкими» пожеланиями: первые три пика — кор-герои,
   последние два — саппорты. Так команда гарантированно не окажется из пяти керри. */
const SLOT_ROLES = ["core", "core", "core", "support", "support"];

function slotRoleFor(teamHeroes) {
  return SLOT_ROLES[teamHeroes.length] || "core";
}

function roleAllowed(hero, teamHeroes) {
  const need = slotRoleFor(teamHeroes);

  if (need === "support") return isSupport(hero);

  // среди кор-слотов не больше двух чистых керри — третьим нужен мид или оффлейн
  const carries = teamHeroes.filter((h) => isCore(h) && !isSupport(h)).length;
  if (isCore(hero) && !isSupport(hero) && carries >= 2) return false;
  return true;
}

/* Если под нужную роль вообще ничего не осталось, лучше взять хоть кого-то,
   чем застрять на этом ходу. */
function applyRoleFilter(list, teamHeroes) {
  const filtered = list.filter((h) => roleAllowed(h, teamHeroes));
  return filtered.length > 0 ? filtered : list;
}

function CaptainsModeTab({ heroes }) {
  const [side, setSide] = useState("radiant");
  const [hints, setHints] = useState(true);
  const [started, setStarted] = useState(false);
  const [step, setStep] = useState(0);
  const [picks, setPicks] = useState({ radiant: [], dire: [] });
  const [bans, setBans] = useState([]);
  const [history, setHistory] = useState([]);
  const [query, setQuery] = useState("");
  const [, force] = useState(0);

  // выбирать можно любого героя; оценки считаются по тем, для кого загружены матчапы
  const pool = heroes;

  // порядок подгрузки: сначала популярные, они чаще всего и нужны для оценок
  const preloadOrder = useMemo(() => {
    return [...heroes]
      .map((h) => ({ hero: h, picks: bracketStats(h, BRACKETS[0]).picks }))
      .sort((a, b) => b.picks - a.picks)
      .map((x) => x.hero);
  }, [heroes]);

  const usedIds = useMemo(
    () => new Set([...picks.radiant, ...picks.dire, ...bans]),
    [picks, bans]
  );

  // подгружаем матчапы для пула, чтобы бот и подсказки могли считать
  useEffect(() => {
    if (!started) return;
    let cancelled = false;
    (async () => {
      for (const h of preloadOrder.slice(0, 60)) {
        if (publicMatchupsCache.has(h.id) || matchupsCache.has(h.id)) continue;
        try {
          await getPublicMatchups(h.id);
        } catch {
          try {
            await getMatchups(h.id);
          } catch {
            // герой останется без данных, оценка по нему будет неизвестна
          }
        }
        if (!cancelled) force((v) => v + 1);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started]);

  function matchupsFor(id) {
    return publicMatchupsCache.get(id) || matchupsCache.get(id) || null;
  }

  function pairWinRate(aId, bId) {
    const a = matchupsFor(aId);
    if (a) {
      const e = a.find((m) => m.hero_id === bId);
      if (e && e.games_played > 0) return e.wins / e.games_played;
    }
    const b = matchupsFor(bId);
    if (b) {
      const e = b.find((m) => m.hero_id === aId);
      if (e && e.games_played > 0) return 1 - e.wins / e.games_played;
    }
    return null;
  }

  /* Оценка героя: насколько он хорош против уже собранной команды соперника.
     Для бана считаем наоборот — насколько герой опасен для нас. */
  function scoreFor(heroId, forSide, action) {
    const enemy = forSide === "radiant" ? picks.dire : picks.radiant;
    const own = forSide === "radiant" ? picks.radiant : picks.dire;
    const against = action === "pick" ? enemy : own;
    if (against.length === 0) return null;
    const rates = against.map((id) => pairWinRate(heroId, id)).filter((v) => v != null);
    if (rates.length === 0) return null;
    return rates.reduce((s, v) => s + v, 0) / rates.length;
  }

  function rankCandidates(forSide, action) {
    const teamIds = forSide === "radiant" ? picks.radiant : picks.dire;
    const teamHeroes = teamIds.map((id) => heroes.find((h) => h.id === id)).filter(Boolean);

    let candidates = pool.filter((h) => !usedIds.has(h.id));
    // для пика соблюдаем состав команды; бан ролью не ограничен
    if (action === "pick") candidates = applyRoleFilter(candidates, teamHeroes);

    return candidates
      .map((h) => ({ hero: h, score: scoreFor(h.id, forSide, action) }))
      .filter((x) => x.score != null)
      .sort((a, b) => b.score - a.score);
  }

  const current = started && step < CM_SEQUENCE.length ? CM_SEQUENCE[step] : null;
  const currentSide = current ? current[0] : null;
  const currentAction = current ? current[1] : null;
  const isMyTurn = current && currentSide === side;
  const finished = started && step >= CM_SEQUENCE.length;

  const suggestions = useMemo(() => {
    if (!isMyTurn || !hints) return [];
    return rankCandidates(side, currentAction).slice(0, 5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMyTurn, hints, step, picks, bans, pool]);

  function applyChoice(heroId, byUser) {
    const best = rankCandidates(currentSide, currentAction);
    const chosenScore = scoreFor(heroId, currentSide, currentAction);
    const bestEntry = best[0] || null;

    setHistory((h) => [
      ...h,
      {
        step,
        side: currentSide,
        action: currentAction,
        heroId,
        byUser,
        chosenScore,
        bestHeroId: bestEntry ? bestEntry.hero.id : null,
        bestScore: bestEntry ? bestEntry.score : null,
      },
    ]);

    if (currentAction === "ban") setBans((b) => [...b, heroId]);
    else setPicks((p) => ({ ...p, [currentSide]: [...p[currentSide], heroId] }));

    setStep((s) => s + 1);
    setQuery("");
  }

  // ход соперника
  useEffect(() => {
    if (!started || !current || isMyTurn) return;
    const timer = setTimeout(() => {
      const ranked = rankCandidates(currentSide, currentAction);
      const pickFrom = ranked.length > 0 ? ranked.slice(0, 3) : null;
      let chosen;
      if (pickFrom && pickFrom.length) {
        chosen = pickFrom[Math.floor(Math.random() * pickFrom.length)].hero.id;
      } else {
        const teamIds = currentSide === "radiant" ? picks.radiant : picks.dire;
        const teamHeroes = teamIds.map((id) => heroes.find((h) => h.id === id)).filter(Boolean);
        let free = pool.filter((h) => !usedIds.has(h.id));
        if (currentAction === "pick") free = applyRoleFilter(free, teamHeroes);
        if (free.length === 0) return;
        chosen = free[Math.floor(Math.random() * free.length)].id;
      }
      applyChoice(chosen, false);
    }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, step, isMyTurn]);

  function reset() {
    setStarted(false);
    setStep(0);
    setPicks({ radiant: [], dire: [] });
    setBans([]);
    setHistory([]);
    setQuery("");
  }

  const heroById = (id) => heroes.find((h) => h.id === id);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    let free = pool.filter((h) => !usedIds.has(h.id));
    if (q) free = free.filter((h) => h.localized_name.toLowerCase().includes(q));

    // тот же состав действует и для игрока: показываем подходящих под текущий слот
    if (currentAction === "pick" && isMyTurn) {
      const teamIds = side === "radiant" ? picks.radiant : picks.dire;
      const teamHeroes = teamIds.map((id) => heroes.find((h) => h.id === id)).filter(Boolean);
      free = applyRoleFilter(free, teamHeroes);
    }

    const order = ["str", "agi", "int", "all"];
    return order
      .map((key) => ({
        key,
        label: (ATTR[key] || ATTR.all).label,
        color: (ATTR[key] || ATTR.all).color,
        list: free
          .filter((h) => (ATTR[h.primary_attr] ? h.primary_attr : "all") === key)
          .sort((a, b) => a.localized_name.localeCompare(b.localized_name)),
      }))
      .filter((g) => g.list.length > 0);
  }, [pool, usedIds, query, currentAction, isMyTurn, picks, side, heroes]);

  if (!started) {
    return (
      <div style={styles.body}>
        <div style={styles.panel}>
          <div style={styles.panelHeader}>
            <span style={styles.panelTitle}>Тренажёр драфта</span>
          </div>
          <p style={styles.legalText}>
            Полный Captain’s Mode против соперника: 14 банов и 10 пиков по очереди.
            Соперник выбирает по тем же данным, что и подсказки.
          </p>

          <div style={styles.cmSetupRow}>
            <span style={styles.cmSetupLabel}>Сторона</span>
            <div style={styles.segment}>
              <button
                style={{ ...styles.segmentBtn, ...(side === "radiant" ? styles.segmentBtnActive : {}) }}
                onClick={() => setSide("radiant")}
              >Radiant</button>
              <button
                style={{ ...styles.segmentBtn, ...(side === "dire" ? styles.segmentBtnActive : {}) }}
                onClick={() => setSide("dire")}
              >Dire</button>
            </div>
          </div>

          <div style={styles.cmSetupRow}>
            <span style={styles.cmSetupLabel}>Подсказки</span>
            <div style={styles.segment}>
              <button
                style={{ ...styles.segmentBtn, ...(hints ? styles.segmentBtnActive : {}) }}
                onClick={() => setHints(true)}
              >С подсказками</button>
              <button
                style={{ ...styles.segmentBtn, ...(!hints ? styles.segmentBtnActive : {}) }}
                onClick={() => setHints(false)}
              >Без подсказок</button>
            </div>
          </div>

          <p style={{ ...styles.mutedText, fontSize: 14 }}>
            {hints
              ? "На каждом ходу увидишь, кого стоит взять или забанить и почему."
              : "Подсказок не будет — разбор ошибок и удачных решений покажем в конце."}
          </p>

          <button className="btn-lift" style={{ ...styles.homeCta, marginTop: 14 }} onClick={() => setStarted(true)}>
            Начать драфт <ArrowRight size={16} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.body}>
      <div style={styles.cmHeader}>
        <div>
          <div style={styles.cmStepLabel}>
            {finished ? "Драфт завершён" : `Ход ${step + 1} из ${CM_SEQUENCE.length}`}
          </div>
          {!finished && (
            <div style={{ ...styles.cmTurn, color: isMyTurn ? "#35D399" : "#9AA6B3" }}>
              {isMyTurn ? "Твой ход" : "Ход соперника"} ·{" "}
              {currentAction === "ban" ? "бан" : "пик"} ·{" "}
              {currentSide === "radiant" ? "Radiant" : "Dire"}
              {currentAction === "pick" && (
                <span style={styles.cmNeedRole}>
                  нужен {slotRoleFor(
                    (currentSide === "radiant" ? picks.radiant : picks.dire)
                      .map((id) => heroes.find((h) => h.id === id))
                      .filter(Boolean)
                  ) === "support" ? "саппорт" : "кор"}
                </span>
              )}
            </div>
          )}
        </div>
        <button style={styles.tourGo} onClick={reset}>Заново</button>
      </div>

      <div className="two-col" style={styles.twoCol}>
        <CmTeamPanel title="Radiant" color="#35D399" ids={picks.radiant} heroById={heroById} mine={side === "radiant"} />
        <CmTeamPanel title="Dire" color="#F06B75" ids={picks.dire} heroById={heroById} mine={side === "dire"} />
      </div>

      {bans.length > 0 && (
        <div style={styles.panel}>
          <div style={styles.panelHeader}>
            <span style={{ ...styles.panelTitle, color: "#F06B75" }}>Забанены ({bans.length})</span>
          </div>
          <div style={styles.cmBanRow}>
            {bans.map((id) => {
              const h = heroById(id);
              return h ? (
                <div key={id} style={styles.cmBanned} title={h.localized_name}>
                  <HeroIcon hero={h} style={styles.matchupIcon} />
                </div>
              ) : null;
            })}
          </div>
        </div>
      )}

      {finished && (
        <>
          <CmVerdict
            radiant={picks.radiant}
            dire={picks.dire}
            side={side}
            pairWinRate={pairWinRate}
            heroById={heroById}
          />
          <PhaseVerdict
            phases={computeDraftPhases(picks.radiant, picks.dire, pairWinRate)}
            heroById={heroById}
            radiant={picks.radiant}
            dire={picks.dire}
          />
        </>
      )}

      {finished && <CmReview history={history} heroById={heroById} side={side} />}

      {!finished && isMyTurn && (
        <>
          {hints && suggestions.length > 0 && (
            <div style={styles.panel}>
              <div style={styles.panelHeader}>
                <span style={styles.panelTitle}>
                  {currentAction === "ban" ? "Кого стоит забанить" : "Кого стоит взять"}
                </span>
              </div>
              {suggestions.map(({ hero, score }) => (
                <div key={hero.id} className="role-row" style={styles.roleRow} onClick={() => applyChoice(hero.id, true)}>
                  <HeroIcon hero={hero} style={styles.matchupIcon} />
                  <span style={styles.matchupName}>{hero.localized_name}</span>
                  <span style={styles.rolePct}>{(score * 100).toFixed(0)}%</span>
                </div>
              ))}
            </div>
          )}

          <div style={styles.panel}>
            <div style={styles.searchWrap}>
              <Search size={14} color="#9AA6B3" />
              <input
                style={styles.searchInput}
                placeholder="Найти героя…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div style={styles.cmGroups}>
              {grouped.map((g) => (
                <div key={g.key}>
                  <div style={{ ...styles.cmGroupTitle, color: g.color, borderColor: g.color }}>
                    {g.label} · {g.list.length}
                  </div>
                  <div style={styles.cmGrid}>
                    {g.list.map((h) => (
                      <button
                        key={h.id}
                        style={{ ...styles.cmCell, borderColor: g.color + "55" }}
                        onClick={() => applyChoice(h.id, true)}
                        title={h.localized_name}
                      >
                        <HeroIcon hero={h} style={styles.cmCellIcon} />
                        <span style={styles.cmCellName}>{h.localized_name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* Итог драфта считается так же, как в разделе «Драфт 5×5»: среднее реальных винрейтов
   по всем парам героев из противоположных команд. */
function CmVerdict({ radiant, dire, side, pairWinRate, heroById }) {
  const phases = computeDraftPhases(radiant, dire, pairWinRate);

  if (phases.overall == null) {
    return (
      <div style={styles.panel}>
        <div style={styles.emptyState}>
          Не хватает данных по этим героям, чтобы оценить итог драфта.
        </div>
      </div>
    );
  }

  const radiantShare = phases.overall;
  const radiantFavoured = radiantShare >= 0.5;
  const pct = Math.round((radiantFavoured ? radiantShare : 1 - radiantShare) * 100);
  const margin = Math.abs(radiantShare - 0.5) * 200;
  const equal = margin < 3;
  const youWin = radiantFavoured === (side === "radiant");
  const color = equal ? "#9AA6B3" : youWin ? "#35D399" : "#F06B75";

  return (
    <div style={{ ...styles.panel, borderLeft: `4px solid ${color}` }}>
      <div style={styles.panelHeader}>
        <span style={{ ...styles.panelTitle, color }}>Итог драфта</span>
      </div>

      <div style={styles.cmVerdictRow}>
        <div>
          <div style={{ ...styles.vsPct, color }}>{equal ? "50%" : `${pct}%`}</div>
          <div style={{ ...styles.vsWinner, color }}>
            {equal
              ? "Составы примерно равны"
              : `Сильнее ${radiantFavoured ? "Radiant" : "Dire"}${youWin ? " — это ты" : ""}`}
          </div>
        </div>
        <div style={styles.cmVerdictBarWrap}>
          <div style={styles.cmVerdictBar}>
            <div style={{ ...styles.cmVerdictFill, width: `${Math.round(radiantShare * 100)}%` }} />
          </div>
          <div style={styles.cmVerdictLegend}>
            <span style={{ color: "#35D399" }}>Radiant {Math.round(radiantShare * 100)}%</span>
            <span style={{ color: "#F06B75" }}>Dire {100 - Math.round(radiantShare * 100)}%</span>
          </div>
        </div>
      </div>

      <div style={{ ...styles.mutedText, fontSize: 13, marginTop: 8 }}>
        По {phases.fightPairs} парам героев из {radiant.length * dire.length} возможных
      </div>

    </div>
  );
}

function CmTeamPanel({ title, color, ids, heroById, mine }) {
  return (
    <div style={{ ...styles.panel, borderLeft: `4px solid ${color}` }}>
      <div style={styles.panelHeader}>
        <span style={{ ...styles.panelTitle, color }}>{title}</span>
        {mine && <span style={styles.cmYou}>ты</span>}
      </div>
      {Array.from({ length: 5 }).map((_, i) => {
        const h = ids[i] ? heroById(ids[i]) : null;
        return (
          <div key={i} style={styles.slotRow}>
            <span style={styles.slotPos}>{POSITIONS[i].label}</span>
            {h ? (
              <>
                <HeroIcon hero={h} style={styles.matchupIcon} />
                <span style={styles.matchupName}>{h.localized_name}</span>
              </>
            ) : (
              <span style={{ ...styles.mutedText, fontSize: 14 }}>—</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* Разбор строится только на посчитанных данных: сравниваем выбор игрока с лучшим
   доступным вариантом на том же ходу. Ничего не додумываем. */
function CmReview({ history, heroById, side }) {
  const mine = history.filter((h) => h.byUser && h.chosenScore != null && h.bestScore != null);
  const mistakes = mine
    .map((h) => ({ ...h, loss: h.bestScore - h.chosenScore }))
    .filter((h) => h.loss > 0.02)
    .sort((a, b) => b.loss - a.loss)
    .slice(0, 4);
  const good = mine
    .map((h) => ({ ...h, loss: h.bestScore - h.chosenScore }))
    .filter((h) => h.loss <= 0.005)
    .slice(0, 4);

  return (
    <div style={styles.panel}>
      <div style={styles.panelHeader}>
        <span style={styles.panelTitle}>Разбор твоего драфта</span>
      </div>

      {mine.length === 0 && (
        <div style={styles.emptyState}>
          Недостаточно данных по выбранным героям, чтобы оценить решения.
        </div>
      )}

      {good.length > 0 && (
        <>
          <div style={styles.cmReviewHeading}>Удачные решения</div>
          {good.map((h) => {
            const hero = heroById(h.heroId);
            if (!hero) return null;
            return (
              <div key={h.step} style={styles.roleRow}>
                <HeroIcon hero={hero} style={styles.matchupIcon} />
                <span style={styles.matchupName}>
                  {h.action === "ban" ? "Бан" : "Пик"} {hero.localized_name}
                </span>
                <span style={{ ...styles.rolePct, color: "#35D399" }}>лучший вариант</span>
              </div>
            );
          })}
        </>
      )}

      {mistakes.length > 0 && (
        <>
          <div style={styles.cmReviewHeading}>Что можно было лучше</div>
          {mistakes.map((h) => {
            const hero = heroById(h.heroId);
            const best = heroById(h.bestHeroId);
            if (!hero || !best) return null;
            return (
              <div key={h.step} style={styles.cmMistake}>
                <div style={styles.roleRow}>
                  <HeroIcon hero={hero} style={styles.matchupIcon} />
                  <span style={styles.matchupName}>
                    {h.action === "ban" ? "Бан" : "Пик"} {hero.localized_name}
                  </span>
                  <span style={{ ...styles.rolePct, color: "#F06B75" }}>
                    −{Math.round(h.loss * 100)}%
                  </span>
                </div>
                <div style={styles.cmMistakeNote}>
                  Сильнее был бы {best.localized_name} — {Math.round(h.bestScore * 100)}% против{" "}
                  {Math.round(h.chosenScore * 100)}%
                </div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

/* ---------- tab: compare two heroes ---------- */

function CompareTab({ heroes }) {
  const [leftId, setLeftId] = useState(null);
  const [rightId, setRightId] = useState(null);

  useEffect(() => {
    if (heroes.length && leftId == null) {
      setLeftId(heroes[0].id);
      setRightId(heroes[1] ? heroes[1].id : heroes[0].id);
    }
  }, [heroes, leftId]);

  const left = heroes.find((h) => h.id === leftId) || null;
  const right = heroes.find((h) => h.id === rightId) || null;

  const [premium] = usePremium();
  const { data: leftMatchups, loading: leftLoading } = useMatchups(leftId);
  const { data: rightMatchups } = useMatchups(rightId);

  const headToHead = useMemo(() => {
    if (!leftMatchups || !rightId) return null;
    const m = leftMatchups.find((x) => x.hero_id === rightId);
    if (!m || !m.games_played) return null;
    return { winRate: m.wins / m.games_played, games: m.games_played };
  }, [leftMatchups, rightId]);

  function publicWr(h) {
    const s = bracketStats(h, BRACKETS[0]);
    return s.picks ? (s.wins / s.picks) * 100 : null;
  }
  function publicPicks(h) {
    return h ? bracketStats(h, BRACKETS[0]).picks || null : null;
  }

  const rows = [
    { label: "Винрейт (все ранги)", l: publicWr(left), r: publicWr(right), fmt: (v) => (v == null ? "—" : `${v.toFixed(1).replace(".", ",")}%`), higher: true },
    { label: "Матчей", l: publicPicks(left), r: publicPicks(right), fmt: (v) => (v == null ? "—" : v.toLocaleString("ru-RU")), higher: true },
    { label: "Баны в про", l: left?.pro_ban ?? null, r: right?.pro_ban ?? null, fmt: (v) => (v == null ? "—" : v), higher: true },
    { label: "Базовое здоровье", l: left?.base_health ?? null, r: right?.base_health ?? null, fmt: (v) => v ?? "—", higher: true },
    { label: "Базовая броня", l: left?.base_armor ?? null, r: right?.base_armor ?? null, fmt: (v) => v ?? "—", higher: true },
    { label: "Скорость передвижения", l: left?.move_speed ?? null, r: right?.move_speed ?? null, fmt: (v) => v ?? "—", higher: true },
    { label: "Дальность атаки", l: left?.attack_range ?? null, r: right?.attack_range ?? null, fmt: (v) => v ?? "—", higher: true },
  ];

  if (!left || !right) return null;

  return (
    <div style={styles.body}>
      <div style={styles.compareHeadRow}>
        <ComparePicker heroes={heroes} selectedId={leftId} onSelect={setLeftId} align="left" />
        <div style={styles.compareVs}>VS</div>
        <ComparePicker heroes={heroes} selectedId={rightId} onSelect={setRightId} align="right" />
      </div>

      <div style={styles.panel}>
        <div style={styles.panelHeader}>
          <span style={styles.panelTitle}>Прямой матчап</span>
        </div>
        {leftLoading && <SkeletonRows count={1} />}
        {!leftLoading && !headToHead && (
          <div style={styles.emptyState}>Нет данных по этой конкретной паре героев.</div>
        )}
        {!leftLoading && headToHead && (
          <div style={styles.h2hRow}>
            <span style={{ ...styles.h2hSide, color: headToHead.winRate >= 0.5 ? "#35D399" : "#9AA6B3" }}>
              {(headToHead.winRate * 100).toFixed(1).replace(".", ",")}%
            </span>
            <div style={styles.h2hBarTrack}>
              <div style={{ ...styles.h2hBarFill, width: `${headToHead.winRate * 100}%` }} />
            </div>
            <span style={{ ...styles.h2hSide, color: headToHead.winRate < 0.5 ? "#35D399" : "#9AA6B3" }}>
              {((1 - headToHead.winRate) * 100).toFixed(1).replace(".", ",")}%
            </span>
          </div>
        )}
        {headToHead && (
          <div style={{ ...styles.mutedText, fontSize: 13, textAlign: "center", marginTop: 6 }}>
            По {headToHead.games} проф. матчам, где герои встречались
          </div>
        )}
      </div>

      <div style={styles.panel}>
        <div style={styles.panelHeader}>
          <span style={styles.panelTitle}>Характеристики</span>
        </div>
        {rows.map((row) => {
          const lWins = row.l != null && row.r != null && row.l !== row.r && (row.higher ? row.l > row.r : row.l < row.r);
          const rWins = row.l != null && row.r != null && row.l !== row.r && !lWins;
          return (
            <div key={row.label} style={styles.compareRow}>
              <span style={{ ...styles.compareVal, color: lWins ? "#35D399" : "#F1F4F7" }}>
                {row.fmt(row.l)}
              </span>
              <span style={styles.compareLabel}>{row.label}</span>
              <span style={{ ...styles.compareVal, textAlign: "right", color: rWins ? "#35D399" : "#F1F4F7" }}>
                {row.fmt(row.r)}
              </span>
            </div>
          );
        })}
      </div>

      {premium ? (
        <DeepComparePanels
          left={left}
          right={right}
          leftMatchups={leftMatchups}
          rightMatchups={rightMatchups}
          heroes={heroes}
        />
      ) : (
        <PremiumLock
          title="Глубокое сравнение"
          text="Винрейт обоих героев по каждому рангу, общие уязвимости и общие жертвы — кого они оба обыгрывают и кому оба проигрывают. Входит в Premium — включить демо можно на вкладке «Тарифы»."
        />
      )}
    </div>
  );
}

function DeepComparePanels({ left, right, leftMatchups, rightMatchups, heroes }) {
  const heroById = (id) => heroes.find((h) => h.id === id);

  const rankData = useMemo(() => {
    return BRACKETS.filter((b) => b.key !== "all" && b.key !== "pro").map((b) => {
      const ls = bracketStats(left, b);
      const rs = bracketStats(right, b);
      return {
        rank: b.label,
        [left.localized_name]: ls.picks ? Math.round((ls.wins / ls.picks) * 1000) / 10 : 0,
        [right.localized_name]: rs.picks ? Math.round((rs.wins / rs.picks) * 1000) / 10 : 0,
      };
    });
  }, [left, right]);

  const { shared, victims } = useMemo(() => {
    if (!leftMatchups || !rightMatchups) return { shared: [], victims: [] };
    const rMap = new Map(rightMatchups.filter((m) => m.games_played >= 10).map((m) => [m.hero_id, m]));
    const bad = [];
    const good = [];
    leftMatchups
      .filter((m) => m.games_played >= 10)
      .forEach((lm) => {
        const rm = rMap.get(lm.hero_id);
        if (!rm) return;
        const lw = lm.wins / lm.games_played;
        const rw = rm.wins / rm.games_played;
        const enemy = heroById(lm.hero_id);
        if (!enemy || enemy.id === left.id || enemy.id === right.id) return;
        if (lw < 0.47 && rw < 0.47) bad.push({ enemy, lw, rw, avg: (lw + rw) / 2 });
        if (lw > 0.53 && rw > 0.53) good.push({ enemy, lw, rw, avg: (lw + rw) / 2 });
      });
    bad.sort((a, b) => a.avg - b.avg);
    good.sort((a, b) => b.avg - a.avg);
    return { shared: bad.slice(0, 8), victims: good.slice(0, 8) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leftMatchups, rightMatchups, left, right, heroes]);

  return (
    <>
      <div style={{ ...styles.panel, borderLeft: "4px solid #D9AE55" }}>
        <div style={styles.panelHeader}>
          <span style={{ ...styles.panelTitle, color: "#D9AE55" }}>Винрейт по рангам</span>
        </div>
        <div style={{ width: "100%", height: 240 }}>
          <ResponsiveContainer>
            <BarChart data={rankData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2A3744" vertical={false} />
              <XAxis dataKey="rank" tick={{ fill: "#9AA6B3", fontSize: 13 }} axisLine={{ stroke: "#2A3744" }} tickLine={false} />
              <YAxis domain={[0, 70]} tick={{ fill: "#9AA6B3", fontSize: 13 }} axisLine={false} tickLine={false} unit="%" />
              <Tooltip isAnimationActive={false}
                contentStyle={{ background: "#202B36", border: "1px solid #2A3744", borderRadius: 10, fontSize: 14, padding: "8px 12px" }}
                    itemStyle={{ color: "#F1F4F7" }}
                    cursor={{ fill: "rgba(53,214,138,0.10)" }}
                labelStyle={{ color: "#F1F4F7" }}
              />
              <Bar isAnimationActive={false} dataKey={left.localized_name} fill="#35D399" radius={[3, 3, 0, 0]} />
              <Bar isAnimationActive={false} dataKey={right.localized_name} fill="#D9AE55" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div style={styles.compareLegend}>
          <span style={styles.legendItem}><span style={{ ...styles.legendLine, background: "#35D399" }} /> {left.localized_name}</span>
          <span style={styles.legendItem}><span style={{ ...styles.legendLine, background: "#D9AE55" }} /> {right.localized_name}</span>
        </div>
      </div>

      <div className="two-col" style={styles.twoCol}>
        <div style={{ ...styles.panel, borderLeft: "4px solid #D9AE55" }}>
          <div style={styles.panelHeader}>
            <span style={{ ...styles.panelTitle, color: "#F06B75" }}>Общие проблемы</span>
          </div>
          {shared.length === 0 && <div style={styles.emptyState}>Общих сложных матчапов не нашлось.</div>}
          {shared.map((s) => (
            <div key={s.enemy.id} style={styles.roleRow}>
              <HeroIcon hero={s.enemy} style={styles.matchupIcon} />
              <span style={styles.matchupName}>{s.enemy.localized_name}</span>
              <span style={{ ...styles.matchupPct, color: "#F06B75" }}>
                {(s.lw * 100).toFixed(0)}% / {(s.rw * 100).toFixed(0)}%
              </span>
            </div>
          ))}
        </div>

        <div style={{ ...styles.panel, borderLeft: "4px solid #D9AE55" }}>
          <div style={styles.panelHeader}>
            <span style={{ ...styles.panelTitle, color: "#35D399" }}>Общие жертвы</span>
          </div>
          {victims.length === 0 && <div style={styles.emptyState}>Общих удобных матчапов не нашлось.</div>}
          {victims.map((s) => (
            <div key={s.enemy.id} style={styles.roleRow}>
              <HeroIcon hero={s.enemy} style={styles.matchupIcon} />
              <span style={styles.matchupName}>{s.enemy.localized_name}</span>
              <span style={{ ...styles.matchupPct, color: "#35D399" }}>
                {(s.lw * 100).toFixed(0)}% / {(s.rw * 100).toFixed(0)}%
              </span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function ComparePicker({ heroes, selectedId, onSelect, align }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const hero = heroes.find((h) => h.id === selectedId);
  const attr = hero ? ATTR[hero.primary_attr] || ATTR.all : ATTR.all;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return heroes;
    return heroes.filter((h) => h.localized_name.toLowerCase().includes(q));
  }, [heroes, query]);

  if (!hero) return null;

  return (
    <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
      <button
        style={{ ...styles.compareCard, borderColor: attr.color, alignItems: align === "right" ? "flex-end" : "flex-start" }}
        onClick={() => setOpen((v) => !v)}
      >
        <div style={styles.comparePortrait}><HeroArt key={hero.id} hero={hero} /></div>
        <span style={styles.compareName}>{hero.localized_name}</span>
        <span style={{ ...styles.tag, color: attr.color, borderColor: attr.color }}>{attr.label}</span>
      </button>

      {open && (
        <>
          <div style={styles.menuBackdrop} onClick={() => setOpen(false)} />
          <div style={{ ...styles.dropdown, left: align === "right" ? "auto" : 0, right: align === "right" ? 0 : "auto" }}>
            <div style={styles.dropdownSearch}>
              <Search size={14} color="#9AA6B3" />
              <input
                autoFocus
                style={styles.dropdownInput}
                placeholder="Найти героя…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div style={styles.dropdownList}>
              {filtered.map((h) => (
                <div
                  key={h.id}
                  style={styles.dropdownItem}
                  onClick={() => { onSelect(h.id); setOpen(false); setQuery(""); }}
                >
                  <HeroIcon hero={h} style={styles.dropdownIcon} />
                  <span style={{ fontSize: 14 }}>{h.localized_name}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* Единая шкала цвета текста — на все страницы:
   #F1F4F7  заголовки, значения, важные числа
   #F1F4F7  основной текст, описания
   #9AA6B3  подписи, второстепенное
   #35D399  акцент (заголовки разделов, иконки)
   #35D399 / #F06B75  положительное / отрицательное
   #D9AE55  премиум
   Цвета атрибутов героев (ATTR) — отдельная смысловая шкала, к тексту не относится. */
const styles = {
  menuBackdrop: { position: "fixed", inset: 0, zIndex: 40 },
  crashWrap: {
    minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
    padding: 20, background: "#0B0F14",
  },
  crashCard: {
    maxWidth: 560, width: "100%", background: "#202B36", border: "1px solid #5A2C30",
    borderRadius: 14, padding: 22, color: "#F1F4F7", fontFamily: "'Onest', sans-serif",
  },
  crashTitle: { fontFamily: "'Onest', sans-serif", fontWeight: 700, fontSize: 22, marginBottom: 8 },
  crashText: { fontSize: 14, color: "#F1F4F7", lineHeight: 1.5, marginBottom: 12 },
  crashPre: {
    background: "#0B0F14", border: "1px solid #2A3744", borderRadius: 8, padding: 12,
    fontSize: 14, color: "#F06B75", whiteSpace: "pre-wrap", wordBreak: "break-word",
    maxHeight: 200, overflow: "auto",
  },
  crashBtn: {
    marginTop: 14, background: "transparent", border: "1px solid #3A4857", color: "#F1F4F7",
    fontSize: 14, padding: "9px 16px", borderRadius: 10, cursor: "pointer",
  },
  /* toast */
  toast: {
    position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", zIndex: 200,
    display: "flex", alignItems: "center", gap: 10, background: "#24181B", border: "1px solid #5A2C30",
    color: "#F1F4F7", borderRadius: 10, padding: "11px 14px", fontSize: 14,
    boxShadow: "0 12px 30px rgba(0,0,0,0.55)", maxWidth: "min(420px, calc(100vw - 32px))",
    animation: "toastIn 0.2s ease-out",
  },
  toastClose: { background: "transparent", border: "none", color: "#9AA6B3", cursor: "pointer", display: "flex", padding: 2 },

  /* tour */
  tourBackdrop: {
    position: "fixed", inset: 0, background: "rgba(11,14,18,0.78)", zIndex: 150,
    display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
  },
  tourCard: {
    position: "relative", background: "#202B36", border: "1px solid #2A3744", borderRadius: 16,
    padding: "28px 26px 22px", width: "min(420px, 92vw)", textAlign: "center",
    boxShadow: "0 24px 60px rgba(0,0,0,0.6)",
  },
  tourClose: {
    position: "absolute", top: 12, right: 12, background: "transparent", border: "none",
    color: "#9AA6B3", cursor: "pointer", display: "flex", padding: 4,
  },
  tourIconBadge: {
    width: 52, height: 52, borderRadius: 14, margin: "0 auto 14px",
    display: "flex", alignItems: "center", justifyContent: "center",
    background: "#2A3744",
    border: "1px solid #3A4857",
  },
  tourTitle: { fontFamily: "'Onest', sans-serif", fontWeight: 700, fontSize: 20, marginBottom: 8 },
  tourText: { fontSize: 14, color: "#F1F4F7", lineHeight: 1.55 },
  tourDots: { display: "flex", gap: 6, justifyContent: "center", margin: "18px 0 16px" },
  tourDot: { width: 7, height: 7, borderRadius: "50%" },
  tourBtnRow: { display: "flex", alignItems: "center", justifyContent: "center", gap: 10, flexWrap: "wrap" },
  tourSkip: { background: "transparent", border: "none", color: "#9AA6B3", fontSize: 14, cursor: "pointer" },
  tourGo: { whiteSpace: "nowrap", background: "transparent", border: "1px solid #3A4857", color: "#F1F4F7", fontSize: 14, minHeight: 42, padding: "0 16px", borderRadius: 0, cursor: "pointer" },

  /* compare */
  compareHeadRow: { display: "flex", alignItems: "center", gap: 12 },
  compareLegend: { display: "flex", gap: 16, justifyContent: "center", fontSize: 13, color: "#9AA6B3", marginTop: 6, flexWrap: "wrap" },
  compareVs: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 28, color: "#9AA6B3", flexShrink: 0 },
  compareCard: { width: "100%", display: "flex", flexDirection: "column", gap: 8, padding: 0, background: "transparent", border: "none", cursor: "pointer", color: "#F1F4F7", textAlign: "left" },
  comparePortrait: { width: "100%", maxWidth: 420, height: "auto", aspectRatio: "16 / 9", objectFit: "cover" },
  compareName: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 34, lineHeight: 1 },
  compareRow: { display: "flex", alignItems: "center", gap: 10, minHeight: 48, borderBottom: "1px solid #2A3744" },
  compareVal: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 26, width: 96, flexShrink: 0 },
  compareLabel: { flex: 1, textAlign: "center", fontSize: 14, color: "#9AA6B3" },
  h2hRow: { display: "flex", alignItems: "center", gap: 12 },
  h2hSide: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 44, lineHeight: 1, flexShrink: 0 },
  h2hBarTrack: { flex: 1, height: 8, background: "#F06B75", overflow: "hidden", minWidth: 40 },
  h2hBarFill: { height: "100%", background: "#35D399" },

  /* reference */
  abilityRow: {
    display: "flex", gap: 12, padding: "12px 0", borderBottom: "1px solid #2A3744", alignItems: "flex-start",
  },
  abilityIcon: { width: 42, height: 42, borderRadius: 8, flexShrink: 0, background: "#0B0F14" },
  itemIconLg: { width: 48, height: 36, borderRadius: 6, objectFit: "cover", flexShrink: 0, background: "#0B0F14" },
  abilityName: { fontWeight: 600, fontSize: 17, marginBottom: 4 },
  abilityDesc: { fontSize: 14, color: "#9AA6B3", lineHeight: 1.5 },
  abilityMeta: { fontSize: 14, color: "#9AA6B3", marginTop: 4 },
  itemCost: { fontSize: 13, color: "#D9AE55", fontWeight: 600, marginLeft: 6 },

  /* patches */
  patchBlock: { borderBottom: "1px solid #2A3744" },
  patchRowBtn: {
    display: "flex", alignItems: "center", gap: 10, padding: "11px 0", width: "100%",
    background: "transparent", border: "none", color: "#F1F4F7", cursor: "pointer", textAlign: "left",
  },
  patchBullet: {
    width: 4, height: 4, borderRadius: "50%", background: "#5B6672", flexShrink: 0, marginTop: 7,
  },
  langDivider: { width: 1, background: "#2A3744", margin: "10px 0" },
  localeStatus: { fontSize: 14, color: "#9AA6B3" },
  localeError: { borderLeft: "3px solid #F06B75", padding: "4px 0 4px 12px", fontSize: 14, color: "#F1F4F7" },
  localeTried: { marginTop: 6, fontSize: 13, color: "#F1F4F7", wordBreak: "break-all", lineHeight: 1.5 },
  origName: { fontSize: 13, color: "#9AA6B3", marginBottom: 4 },

  /* premium */
  premiumLockCard: { background: "linear-gradient(240deg, transparent 21px, #171F28 21.5px)", borderLeft: "4px solid #D9AE55", padding: "20px 22px" },
  premiumLockHead: { display: "flex", alignItems: "center", gap: 8, marginBottom: 8 },
  savedDraftRow: { display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid #2A3744" },
  savedDraftIcons: { display: "flex", alignItems: "center", gap: 3, flex: 1, flexWrap: "wrap", minWidth: 0 },
  savedDraftIcon: { width: 39, height: 22, flexShrink: 0 },
  savedVs: { fontSize: 13, color: "#9AA6B3", margin: "0 4px" },

  /* patches (legacy row, kept for spacing) */
  patchName: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 30, lineHeight: 1 },
  patchCurrent: { fontSize: 14, color: "#35D399", fontWeight: 600 },
  patchDate: { marginLeft: "auto", fontSize: 14, color: "#9AA6B3" },

  /* pricing */
  pricingHead: { maxWidth: 620 },
  pricingTitle: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 64, lineHeight: 0.95, margin: "0 0 8px" },
  pricingGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: "28px 40px" },
  pricingPrice: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 72, lineHeight: 1, marginBottom: 14 },
  pricingPer: { fontFamily: "'Onest', sans-serif", fontSize: 15, color: "#9AA6B3", fontWeight: 400 },
  pricingRow: { display: "flex", gap: 10, alignItems: "flex-start", fontSize: 15, padding: "10px 0", lineHeight: 1.45, borderBottom: "1px solid #2A3744" },

  page: { minHeight: "100vh", width: "100%", overflowX: "clip", backgroundColor: "#0B0F14", color: "#F1F4F7", fontFamily: "'Onest', sans-serif" },


  centerMsg: { display: "flex", alignItems: "center", justifyContent: "center", padding: "60px 0", color: "#9AA6B3" },
  errorBox: { background: "#24181B", border: "1px solid #F06B75", color: "#F1F4F7", borderRadius: 8, padding: 16 },

  homeTitle: { margin: 0, fontWeight: 800, fontSize: "clamp(34px, 4.2vw, 54px)", lineHeight: 1.05, letterSpacing: "-0.028em", textWrap: "balance" },
  homeTagline: { maxWidth: 390, fontSize: 17, lineHeight: 1.45, color: "#F1F4F7", margin: "16px 0 0" },
  homeCta: {
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 20, minHeight: 50,
    background: "linear-gradient(240deg, transparent 10px, #35D399 10.5px)", border: "none", color: "#06130E", fontWeight: 700, fontSize: 16,
    padding: "0 26px", borderRadius: 0, cursor: "pointer",
  },
  homeGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 20, marginTop: 20 },
  homeSearchWrap: { display: "flex", alignItems: "center", gap: 10, height: 48, padding: "0 16px", borderRadius: 10, background: "#0B0F14" },
  homeSearchInput: { flex: 1, minWidth: 0, height: 44, background: "transparent", border: "none", color: "#F1F4F7", fontFamily: "inherit" },
  homeSearchResults: {
    position: "absolute", top: 54, left: 0, right: 0, zIndex: 20, padding: 6, borderRadius: 10,
    background: "#202B36", border: "1px solid #3A4857",
  },
  homeActions: { display: "flex", gap: 10, flexWrap: "wrap", marginTop: 20 },
  homeSecondary: {
    minHeight: 50, padding: "0 26px", border: "none", borderRadius: 0, background: "linear-gradient(240deg, transparent 10px, #2A3744 10.5px)", color: "#F1F4F7",
    fontWeight: 700, fontSize: 16, cursor: "pointer",
  },

  layout: { display: "grid", gridTemplateColumns: "260px minmax(0, 1fr)", gap: 20, alignItems: "start" },
  sidebar: { display: "flex", flexDirection: "column", gap: 8, minWidth: 0 },
  chipList: { display: "flex", flexDirection: "column", maxHeight: "min(640px, calc(100vh - 160px))", overflowY: "auto" },
  heroChip: { display: "flex", alignItems: "center", gap: 10, minHeight: 42, padding: "4px 8px", border: "none", borderBottom: "1px solid #2A3744", borderLeft: "3px solid transparent", borderRadius: 0, cursor: "pointer", textAlign: "left", color: "#F1F4F7", flexShrink: 0 },
  heroChipIcon: { width: 50, height: 28, flexShrink: 0 },
  heroChipName: { fontSize: 15, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  attrBadge: { width: 8, height: 8, borderRadius: "50%", flexShrink: 0 },
  detail: { display: "flex", flexDirection: "column", gap: 28, minWidth: 0 },
  tag: { fontSize: 14, fontWeight: 600 },
  statsGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: "16px 24px", marginTop: 18 },
  statBox: { minWidth: 0 },
  statValue: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 40, lineHeight: 1 },
  statLabel: { fontSize: 14, color: "#9AA6B3", marginTop: 2 },
  twoCol: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, minWidth: 0 },
  panel: { background: "linear-gradient(240deg, transparent 21px, #171F28 21.5px)", padding: "clamp(18px, 2.2vw, 26px) clamp(16px, 2.4vw, 28px)", minWidth: 0 },
  panelHeader: { display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" },
  panelTitle: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 32, lineHeight: 1, color: "#F1F4F7" },
  mutedText: { fontSize: 14, color: "#9AA6B3" },
  matchupRow: { display: "flex", alignItems: "center", gap: 12, minHeight: 46, padding: "4px 0", borderBottom: "1px solid #2A3744" },
  matchupIcon: { width: 64, height: 36, flexShrink: 0 },
  itemCatGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 16, marginTop: 4 },
  itemCatCol: { display: "flex", flexDirection: "column", gap: 6 },
  itemCatLabel: { fontSize: 13, color: "#9AA6B3", letterSpacing: "0.03em", marginBottom: 4 },
  itemRow: { display: "flex", alignItems: "center", gap: 8 },
  itemIcon: { width: 28, height: 21, borderRadius: 4, objectFit: "cover", flexShrink: 0, background: "#0B0F14" },
  itemName: { fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  matchupName: { fontSize: 15, fontWeight: 600, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  matchupPct: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 26, lineHeight: 1, whiteSpace: "nowrap", flexShrink: 0 },
  body: { maxWidth: 1180, margin: "0 auto", display: "flex", flexDirection: "column", gap: 22, minWidth: 0, width: "100%" },
  heroSelectWrap: { position: "relative", display: "flex", alignItems: "center", gap: 10 },
  heroSelectBtn: { display: "flex", alignItems: "center", gap: 12, background: "transparent", border: "none", padding: 0, cursor: "pointer", color: "#F1F4F7" },
  heroSelectIcon: { width: 71, height: 40, flexShrink: 0 },
  heroSelectName: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 40, lineHeight: 1 },
  dropdown: {
    position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 45, width: "min(280px, 90vw)", background: "#202B36",
    border: "1px solid #2A3744", borderRadius: 10, boxShadow: "0 12px 30px rgba(0,0,0,0.5)", overflow: "hidden",
  },
  dropdownSearch: { display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderBottom: "1px solid #2A3744" },
  dropdownInput: { background: "transparent", border: "none", outline: "none", color: "#F1F4F7", fontSize: 14, width: "100%" },
  dropdownList: { maxHeight: 260, overflowY: "auto" },
  dropdownItem: { display: "flex", alignItems: "center", gap: 8, padding: "7px 12px", cursor: "pointer" },
  dropdownIcon: { width: 50, height: 28, flexShrink: 0 },
  toolbar: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" },
  sourceBar: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 14, color: "#9AA6B3" },
  sourceDot: { width: 7, height: 7, borderRadius: "50%", background: "#35D399", flexShrink: 0 },
  sourceStale: { fontSize: 14, color: "#D9AE55" },
  sourceTime: { fontSize: 13, color: "#9AA6B3" },
  sourceRefresh: { marginLeft: "auto", background: "transparent", border: "none", color: "#35D399", fontSize: 14, minHeight: 40, padding: 0, cursor: "pointer" },
  segment: { display: "flex", gap: 8, overflowX: "auto", WebkitOverflowScrolling: "touch", maxWidth: "100%", minWidth: 0, scrollbarWidth: "none" },
  segmentBtn: { background: "#202B36", border: "none", borderRadius: 0, color: "#9AA6B3", fontSize: 15, fontWeight: 600, minHeight: 44, padding: "0 16px", cursor: "pointer", flexShrink: 0, whiteSpace: "nowrap" },
  segmentBtnActive: { background: "#F1F4F7", color: "#0B0F14" },
  controls: { display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" },
  searchWrap: { display: "flex", alignItems: "center", gap: 8, background: "#202B36", border: "none", borderRadius: 6, minHeight: 44, padding: "0 12px" },
  searchInput: { background: "transparent", border: "none", outline: "none", color: "#F1F4F7", fontSize: 16, width: "100%", minWidth: 0 },
  gamesLabel: { fontSize: 14, color: "#9AA6B3", display: "flex", alignItems: "center", gap: 8 },
  slider: { accentColor: "#35D399" },
  tableWrap: { minWidth: 0 },
  tableInner: { minWidth: 0 },
  tableHeader: { display: "flex", alignItems: "flex-end", gap: 10, paddingBottom: 8, borderBottom: "1px solid #3A4857", fontSize: 14, color: "#9AA6B3" },
  colGames: { width: 46, textAlign: "right", flexShrink: 0, color: "#9AA6B3", fontSize: 14 },
  colWinrate: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, width: 68, textAlign: "right", flexShrink: 0, fontSize: 26, lineHeight: 1 },
  colScoreHeader: { textAlign: "right", background: "transparent", border: "none", color: "#9AA6B3", fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 4, padding: 0, flexShrink: 0 },
  row: { display: "flex", alignItems: "center", gap: 10, minHeight: 50, borderBottom: "1px solid #2A3744" },
  enemyCell: { flex: 1, display: "flex", alignItems: "center", gap: 12, minWidth: 0 },
  enemyIcon: { width: 64, height: 36, flexShrink: 0 },
  enemyName: { fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  colScore: { display: "flex", alignItems: "center", gap: 10, justifyContent: "flex-end", flexShrink: 0 },
  scoreBarTrack: { flex: 1, height: 6, background: "#2A3744" },
  scoreBarFill: { height: "100%" },
  scoreNum: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 26, lineHeight: 1, width: 34, textAlign: "right" },
  emptyState: { padding: "10px 0", color: "#9AA6B3", fontSize: 14 },
  patchBadge: { display: "flex", alignItems: "center", gap: 8, fontSize: 14 },
  profileForm: { display: "flex", gap: 10, flexWrap: "wrap" },
  profileInput: { flex: 1, minWidth: 220, minHeight: 46, background: "#202B36", border: "none", borderRadius: 6, padding: "0 14px", color: "#F1F4F7", fontSize: 16 },
  steamLoginBtn: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 46, background: "#2A3744", border: "none", color: "#F1F4F7", fontWeight: 600, fontSize: 15, padding: "0 20px", borderRadius: 6, textDecoration: "none", cursor: "pointer" },
  signOutBtn: {
    position: "absolute", top: 12, right: 12, background: "transparent",
    border: "1px solid #3A4857", color: "#9AA6B3", fontSize: 13,
    padding: "4px 10px", borderRadius: 10, cursor: "pointer",
  },
  roleGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: 20 },
  banGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 4, columnGap: 24 },
  roleRow: { display: "flex", alignItems: "center", gap: 12, minHeight: 46, padding: "4px 0", borderBottom: "1px solid #2A3744", cursor: "pointer" },
  suggestionItem: { padding: "4px 0 10px", cursor: "pointer" },
  suggestionMeta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 6 },
  suggestionReason: { fontSize: 14, color: "#9AA6B3" },
  trustBadge: { fontSize: 14, fontWeight: 600, marginLeft: "auto" },
  premiumBtn: { display: "inline-flex", alignItems: "center", gap: 6, marginTop: 8, minHeight: 36, background: "transparent", border: "1px solid #4A3D1E", color: "#F1F4F7", fontSize: 14, padding: "0 12px", borderRadius: 6, cursor: "pointer" },
  premiumTag: { fontSize: 14, color: "#D9AE55" },
  premiumTeaser: { display: "flex", alignItems: "center", gap: 6, marginTop: 8, fontSize: 14, color: "#F1F4F7", borderLeft: "3px solid #D9AE55", padding: "4px 0 4px 10px", lineHeight: 1.4 },
  roleRank: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 24, color: "#9AA6B3", width: 18, flexShrink: 0 },
  rolePct: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 26, lineHeight: 1, color: "#35D399", marginLeft: "auto", whiteSpace: "nowrap", flexShrink: 0 },
  draftToolbar: { display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" },
  poolToggle: { display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "#9AA6B3", cursor: "pointer" },
  draftGrid: { display: "grid", gridTemplateColumns: "1fr 170px 1fr", gap: 28, alignItems: "start" },
  vsCol: { display: "flex", alignItems: "center", justifyContent: "center", height: "100%", paddingTop: 30 },
  vsGauge: { textAlign: "center", width: "100%" },
  vsPct: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 72, lineHeight: 0.95 },
  vsWinner: { fontWeight: 600, fontSize: 16, marginTop: 4 },
  forecastRow: { display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: "1px solid #2A3744" },
  forecastLabel: { fontSize: 14, color: "#F1F4F7", width: 96, flexShrink: 0 },
  forecastBarTrack: { flex: 1, height: 8, background: "#F06B75", overflow: "hidden", minWidth: 40 },
  forecastBarFill: { height: "100%", background: "#35D399" },
  forecastValue: {
    fontFamily: "'Onest', sans-serif", fontWeight: 700, fontSize: 14, width: 96,
    textAlign: "right", flexShrink: 0, whiteSpace: "nowrap",
  },
  filterInput: { flex: 1, minWidth: 0, width: "100%", minHeight: 44, background: "#202B36", border: "none", borderRadius: 6, padding: "0 12px", color: "#F1F4F7", fontSize: 16, fontFamily: "inherit" },
  matchTopBar: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "nowrap" },
  matchScore: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 },
  matchSide: { textAlign: "center", flex: 1, minWidth: 0 },
  matchSideName: { fontWeight: 600, fontSize: 16 },
  matchSideScore: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 84, lineHeight: 0.9 },
  matchWinTag: { fontSize: 14 },
  matchMeta: { textAlign: "center", flexShrink: 0, fontSize: 14, color: "#F1F4F7" },
  matchPlayer: {
    display: "flex", alignItems: "center", gap: 10, padding: "8px 0",
    borderBottom: "1px solid #2A3744", cursor: "pointer",
  },
  parseBlock: {
    background: "#1A1508", border: "1px solid #4A3D1E", borderRadius: 12, padding: 14,
  },
  matchTag: { display: "inline-block", fontSize: 14, fontWeight: 600 },
  deepRow: { background: "transparent", borderTop: "1px solid #2A3744", padding: "11px 0" },
  battleTitle: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, margin: "0 0 14px", fontSize: 40, lineHeight: 1 },
  battleHead: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, margin: 0, fontSize: 34, lineHeight: 1, textWrap: "balance" },
  battleText: { margin: "8px 0 16px", fontSize: 14, lineHeight: 1.5, color: "#9AA6B3" },
  homeRow: { display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" },
  homeMain: { flex: "3 1 440px", maxWidth: "100%" },
  homeAside: { flex: "2 1 280px", maxWidth: "100%" },
  homeCardHead: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 8 },
  homeH2: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, margin: 0, fontSize: 32, lineHeight: 1 },
  homeText: { margin: "8px 0 4px", fontSize: 15, lineHeight: 1.5, color: "#9AA6B3", maxWidth: 520 },
  linkBtn: { minHeight: 40, padding: 0, border: "none", background: "transparent", color: "#35D399", fontSize: 14, cursor: "pointer", whiteSpace: "nowrap" },
  lastMatchLine: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 14px" },
  lastMatchImg: { width: 71, height: 40, borderRadius: 6, objectFit: "cover" },
  momentRow: { display: "flex", gap: 16, padding: "12px 0", borderTop: "1px solid #2A3744", fontSize: 15, lineHeight: 1.4 },
  metaRow: {
    display: "flex", alignItems: "center", gap: 14, width: "100%", minHeight: 56, padding: 0, border: "none",
    borderTop: "1px solid #2A3744", background: "transparent", color: "#F1F4F7", fontSize: 15, textAlign: "left", cursor: "pointer",
  },
  metaImg: { width: 60, height: 34, borderRadius: 5, objectFit: "cover", flexShrink: 0 },
  searchHit: {
    display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 44, padding: "0 10px", border: "none",
    borderRadius: 6, background: "transparent", color: "#F1F4F7", fontSize: 15, textAlign: "left", cursor: "pointer",
  },
  deepHead: { display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" },
  deepIcon: { width: 57, height: 32, flexShrink: 0 },
  deepName: { fontWeight: 600, fontSize: 16, color: "#F1F4F7" },
  deepBadge: { fontSize: 14, marginLeft: 4 },
  deepLine: { fontSize: 14, lineHeight: 1.5, color: "#F1F4F7" },
  deepNote: { fontSize: 14, color: "#9AA6B3", margin: "6px 0 8px" },
  deepChips: { display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 },
  deepScroll: { maxHeight: 420, overflowY: "auto" },
  deepEvent: { display: "flex", alignItems: "baseline", gap: 10, padding: "8px 0", borderTop: "1px solid #2A3744", fontSize: 14, color: "#F1F4F7" },
  deepTime: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 20, color: "#F1F4F7", minWidth: 44 },
  deepDot: { width: 7, height: 7, borderRadius: 4, flexShrink: 0 },
  phaseRow: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24, marginBottom: 12 },
  phaseCard: { minWidth: 0 },
  phaseName: { fontSize: 14, color: "#9AA6B3" },
  phaseValue: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 30, lineHeight: 1, marginTop: 2 },
  laneMatchRow: {
    display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
    padding: "9px 0", borderTop: "1px solid #2A3744",
  },
  laneMatchHeroes: { display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" },
  laneMatchVerdict: {
    fontFamily: "'Onest', sans-serif", fontWeight: 700, fontSize: 14, marginLeft: "auto",
    whiteSpace: "nowrap",
  },
  laneMatchTitle: { fontSize: 14, color: "#9AA6B3", width: "100%" },
  laneRow: { padding: "12px 0", borderBottom: "1px solid #2A3744", textAlign: "center" },
  laneHeroes: { display: "flex", alignItems: "center", justifyContent: "center", gap: 5, flexWrap: "wrap" },
  laneIcon: { width: 50, height: 28, flexShrink: 0 },
  laneVs: { fontSize: 14, color: "#9AA6B3", margin: "0 6px" },
  laneVerdict: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 26, lineHeight: 1, marginTop: 8 },
  laneDiff: { fontFamily: "'Onest', sans-serif", fontSize: 14, color: "#9AA6B3", marginLeft: 8, fontWeight: 400 },
  laneTitle: { fontSize: 14, color: "#9AA6B3" },
  fightTabs: { display: "flex", gap: 6, overflowX: "auto", padding: "12px 0 4px" },
  fightTab: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, flexShrink: 0, minHeight: 42, padding: "0 12px", borderRadius: 0, border: "none", borderBottom: "3px solid transparent", background: "transparent", fontSize: 22, cursor: "pointer", whiteSpace: "nowrap" },
  fightMap: { width: "100%", height: "auto", display: "block", borderRadius: 8 },
  fightMapLegend: { display: "flex", flexWrap: "wrap", gap: "4px 16px", marginTop: 10, fontSize: 14, color: "#9AA6B3" },
  verdictHead: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" },
  verdictLabel: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 32, lineHeight: 1 },
  verdictReason: { fontSize: 15, color: "#F1F4F7", marginTop: 6, lineHeight: 1.5 },
  personalTop: { display: "flex", gap: 14, alignItems: "center", marginBottom: 14 },
  personalPortrait: { width: 128, height: 72, objectFit: "cover", flexShrink: 0 },
  personalHero: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 34, lineHeight: 1 },
  personalKda: { fontSize: 15, color: "#F1F4F7", marginTop: 4 },
  benchIntro: { fontSize: 14, color: "#9AA6B3", marginBottom: 8 },
  benchRow: { display: "flex", alignItems: "center", gap: 10, padding: "5px 0" },
  benchLabel: { fontSize: 14, color: "#F1F4F7", width: 138, flexShrink: 0 },
  benchTrack: { flex: 1, height: 6, background: "#2A3744", overflow: "hidden", minWidth: 40 },
  benchFill: { height: "100%" },
  benchPct: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 26, lineHeight: 1, width: 50, textAlign: "right", flexShrink: 0 },
  killScroll: { overflowX: "auto", marginTop: 12 },
  killTable: { borderCollapse: "separate", borderSpacing: 4, minWidth: "100%" },
  killCorner: { width: 38 },
  killHeadCell: { padding: 0, textAlign: "center" },
  killRowHead: { padding: 0 },
  killIcon: { width: 40, height: 40, display: "block" },
  killCell: { background: "#202B36", padding: "6px 10px", textAlign: "center", minWidth: 38 },
  killValue: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 20, color: "#F1F4F7" },
  killTotalLabel: { fontSize: 13, color: "#9AA6B3" },
  skillIcon: { width: 30, height: 30, borderRadius: 5, border: "1px solid #2A3744", background: "#0B0F14" },
  timelineWrap: { marginTop: 14, paddingTop: 14, borderTop: "1px solid #2A3744" },
  timelineTitle: { fontWeight: 600, fontSize: 15, marginBottom: 8 },
  timelineRow: { display: "flex", gap: 8, overflowX: "auto", paddingBottom: 6 },
  timelineItem: { display: "flex", flexDirection: "column", alignItems: "center", gap: 3, flexShrink: 0 },
  timelineMin: {
    fontSize: 13, color: "#9AA6B3", fontFamily: "'Onest', sans-serif", fontWeight: 600,
  },
  benchSummary: {
    fontSize: 14, color: "#F1F4F7", lineHeight: 1.5, marginTop: 12,
    paddingTop: 12, borderTop: "1px solid #2A3744",
  },
  playerNick: { fontSize: 14, color: "#9AA6B3", marginTop: 1 },
  playerStatsRow: { display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 },
  playerStat: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 14, color: "#9AA6B3" },
  itemRowMatch: { display: "flex", gap: 3, flexWrap: "wrap", marginTop: 5 },
  matchItemIcon: {
    width: 30, height: 22, borderRadius: 3, objectFit: "cover",
    border: "1px solid #2A3744", background: "#0B0F14",
  },
  advSummary: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 },
  advChip: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 26, lineHeight: 1 },
  checkpointRow: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(100px, 1fr))", gap: 10 },
  checkpointCard: { minWidth: 0 },
  checkpointMin: { fontSize: 14, color: "#9AA6B3" },
  checkpointLead: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 30, lineHeight: 1, margin: "2px 0" },
  laneTag: { marginLeft: 8, fontSize: 14, fontWeight: 400, color: "#9AA6B3" },
  cmSetupRow: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 14 },
  cmSetupLabel: { fontSize: 14, color: "#9AA6B3", width: 90, flexShrink: 0 },
  cmHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" },
  cmStepLabel: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 34, lineHeight: 1 },
  cmNeedRole: { fontSize: 14, color: "#35D399", marginLeft: 8 },
  cmTurn: { fontSize: 14, marginTop: 2 },
  cmYou: { fontSize: 14, color: "#35D399", marginLeft: "auto" },
  cmBanRow: { display: "flex", gap: 6, flexWrap: "wrap" },
  cmBanned: { opacity: 0.45, filter: "grayscale(70%)" },
  cmGrid: {
    display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(88px, 1fr))",
    gap: 8, marginTop: 12, maxHeight: 340, overflowY: "auto",
  },
  cmCell: { display: "flex", flexDirection: "column", alignItems: "center", gap: 5, padding: "8px 4px", background: "transparent", border: "none", borderRadius: 0, cursor: "pointer", color: "#F1F4F7" },
  cmCellIcon: { width: 78, height: 44, flexShrink: 0 },
  cmCellName: {
    fontSize: 13, textAlign: "center", lineHeight: 1.2, overflow: "hidden",
    display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
  },
  cmReviewHeading: { fontWeight: 600, fontSize: 15, color: "#F1F4F7", margin: "16px 0 6px" },
  cmGroups: { display: "flex", flexDirection: "column", gap: 14, marginTop: 12, maxHeight: 420, overflowY: "auto" },
  cmGroupTitle: { fontWeight: 600, fontSize: 15, borderLeft: "3px solid", paddingLeft: 8, marginBottom: 8 },
  cmVerdictRow: { display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" },
  cmVerdictBarWrap: { flex: 1, minWidth: 180 },
  cmVerdictBar: { height: 10, background: "#F06B75", overflow: "hidden" },
  cmVerdictFill: { height: "100%", background: "#35D399" },
  cmVerdictLegend: { display: "flex", justifyContent: "space-between", fontSize: 13, marginTop: 6 },
  cmMistake: { padding: "6px 0", borderBottom: "1px solid #2A3744" },
  cmMistakeNote: { fontSize: 14, color: "#F1F4F7", marginLeft: 30, marginTop: 2 },
  reasonRow: { display: "flex", gap: 10, fontSize: 15, color: "#F1F4F7", lineHeight: 1.5, padding: "8px 0", borderBottom: "1px solid #2A3744" },
  slotRow: { display: "flex", alignItems: "center", gap: 12, minHeight: 50, borderBottom: "1px solid #2A3744" },
  slotPos: { fontFamily: "'Sofia Sans Extra Condensed', 'Onest', sans-serif", fontWeight: 900, fontSize: 24, color: "#9AA6B3", width: 18, flexShrink: 0 },
  planLine: { padding: "10px 0", borderBottom: "1px solid #2A3744" },
  planLineHeader: { display: "flex", alignItems: "center", gap: 6, marginBottom: 6 },
  planLineLabel: { fontSize: 14, color: "#9AA6B3" },
  planLineRow: { display: "flex", alignItems: "center", gap: 8, cursor: "pointer" },
  planLineNote: { fontSize: 14, color: "#9AA6B3", marginTop: 4, marginLeft: 44 },
  slotEmpty: { display: "flex", alignItems: "center", gap: 10, background: "transparent", border: "none", color: "#9AA6B3", padding: 0, minHeight: 48, fontSize: 15, cursor: "pointer", width: "100%", textAlign: "left" },
  slotClear: { marginLeft: "auto", minWidth: 40, minHeight: 40, alignItems: "center", justifyContent: "center", background: "transparent", border: "none", color: "#9AA6B3", cursor: "pointer", display: "flex" },
  pickerOverlay: {
    position: "fixed", inset: 0, background: "rgba(11,14,18,0.7)", display: "flex",
    alignItems: "flex-start", justifyContent: "center", zIndex: 50, padding: "5vh 16px 16px",
  },
  pickerModal: {
    background: "#202B36", border: "1px solid #2A3744", borderRadius: 14, width: "min(360px, 92vw)",
    // фиксированная высота: список виден сразу, не нужно листать после открытия клавиатуры
    height: "min(560px, 78vh)",
    display: "flex", flexDirection: "column", boxShadow: "0 20px 60px rgba(0,0,0,0.6)",
  },
  pickerHeader: { display: "flex", alignItems: "center", gap: 8, padding: "12px 14px", borderBottom: "1px solid #2A3744" },
  pickerClose: { marginLeft: "auto", background: "transparent", border: "none", color: "#9AA6B3", cursor: "pointer", display: "flex" },
  pickerList: { overflowY: "auto", padding: 6, flex: 1, WebkitOverflowScrolling: "touch" },
  pickerItem: { display: "flex", alignItems: "center", gap: 6, padding: "4px 8px", borderRadius: 6 },
  pickerItemMain: { display: "flex", alignItems: "center", gap: 8, flex: 1, cursor: "pointer", padding: "5px 0" },
  starBtn: { background: "transparent", border: "none", cursor: "pointer", display: "flex", padding: 6 },
  progressTrack: { flex: 1, minWidth: 120, height: 6, background: "#2A3744", borderRadius: 3, overflow: "hidden" },
  progressFill: { height: "100%", background: "#35D399", transition: "width 0.2s ease" },
  legendItem: { display: "flex", alignItems: "center", gap: 6 },
  legendLine: { width: 16, height: 3, borderRadius: 2, display: "inline-block" },
  footer: { marginTop: 32, paddingTop: 20, borderTop: "1px solid #2A3744", fontSize: 13, color: "#9AA6B3", textAlign: "center" },
  footerLinks: { display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", alignItems: "center" },
  footerLink: {
    background: "transparent", border: "none", color: "#F1F4F7", fontSize: 14,
    cursor: "pointer", padding: 0, textDecoration: "underline", textUnderlineOffset: 3,
  },
  footerSep: { color: "#9AA6B3" },
  legalTitle: { fontFamily: "'Onest', sans-serif", fontWeight: 700, fontSize: 24, margin: "0 0 4px" },
  legalMeta: { fontSize: 14, color: "#9AA6B3", marginBottom: 16 },
  legalDraftNote: {
    background: "#1A1508", border: "1px solid #4A3D1E", borderRadius: 10, padding: 12,
    fontSize: 14, color: "#F1F4F7", marginBottom: 18, lineHeight: 1.5,
  },
  legalSection: { marginBottom: 18 },
  legalHeading: { fontFamily: "'Onest', sans-serif", fontWeight: 700, fontSize: 15, color: "#35D399", marginBottom: 6 },
  legalText: { fontSize: 14, color: "#F1F4F7", lineHeight: 1.6, margin: "0 0 8px" },
};
