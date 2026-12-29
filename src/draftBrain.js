/* Логика драфта: что взять на свою позицию и как потом играть этим составом.
   Проценты считаются из статистики пар героев. Роли в драке и порядок кнопок в FIGHT —
   знания об игре, а не статистика, поэтому на сайте они подписаны отдельно. */

/* ---------- статистика пар ---------- */

const CACHE_KEY = "dw_pairs_v2_";
const CACHE_MS = 2 * 24 * 3600 * 1000;
const cellOf = (n, i, j) => (i * (2 * n - i - 1)) / 2 + (j - i - 1);

function mergePairs(a, b) {
  if (!a) return b;
  if (a.ids.join() !== b.ids.join()) return a.matches >= b.matches ? a : b;
  const sum = (key) => a[key].map((v, i) => v + b[key][i]);
  return { ids: a.ids, matches: a.matches + b.matches, since: Math.min(a.since || Infinity, b.since || Infinity) || null, patch: a.patch || b.patch || 0, vsGames: sum("vsGames"), vsWins: sum("vsWins"), withGames: sum("withGames"), withWins: sum("withWins") };
}

/* smooth — сколько «средних» матчей подмешать к каждой паре. Подобрано на модели с шумом:
   при меньших значениях случайные отклонения выглядят как сильные контрпики. */
/* prior — статистика всех рангов: ею дополняем пары, которых на выбранном ранге мало. */
export function makeStats(raw, roles, smooth = 1200, prior = null) {
  const n = raw.ids.length;
  const at = new Map(raw.ids.map((id, i) => [id, i]));
  const total = raw.ids.map(() => [0, 0]);
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const k = cellOf(n, i, j), g = raw.vsGames[k], w = raw.vsWins[k];
      total[i][0] += g; total[i][1] += w; total[j][0] += g; total[j][1] += g - w;
    }
  }
  const read = (games, wins, mirror) => (a, b) => {
    const i = at.get(a), j = at.get(b);
    if (i == null || j == null || i === j) return { games: 0, wins: 0 };
    const k = i < j ? cellOf(n, i, j) : cellOf(n, j, i);
    return { games: games[k], wins: mirror && i > j ? games[k] - wins[k] : wins[k] };
  };
  const base = (id) => { const t = total[at.get(id)]; const usual = prior ? prior.base(id) : 0.5; return t && t[0] ? (t[1] + usual * 1000) / (t[0] + 1000) : usual; };
  const vsRaw = read(raw.vsGames, raw.vsWins, true), withRaw = read(raw.withGames, raw.withWins, false);
  // насколько результат пары отличается от того, что ждёшь от двух героев по отдельности
  const extra = (cell, expected, usual = 0) => (cell.games ? (cell.wins - expected * cell.games + usual * smooth) / (cell.games + smooth) : usual);
  const popular = raw.ids.map((id, i) => [id, total[i][0]]).sort((a, b) => b[1] - a[1]);
  return {
    ids: raw.ids, matches: raw.matches, since: Number.isFinite(raw.since) ? raw.since : null, patchOnly: Boolean(raw.patch), base, vsRaw, withRaw, roles: roles || {},
    games: (id) => (total[at.get(id)]?.[0] || 0) / 5, // каждый матч учтён пять раз, по числу соперников
    share: new Map(popular.map(([id, g]) => [id, g / (popular.reduce((t, x) => t + x[1], 0) || 1)])),
    vs: (a, b) => extra(vsRaw(a, b), 0.5 + base(a) - base(b), prior?.vs(a, b)),
    together: (a, b) => extra(withRaw(a, b), Math.min(0.8, Math.max(0.2, base(a) + base(b) - 0.5)), prior?.together(a, b)),
  };
}

/* Группы рангов: по одному рангу пар героев не хватает, поэтому соседние считаем вместе. */
export const RANK_GROUPS = { all: "все ранги", low: "Рекрут, Страж и Рыцарь", mid: "Герой и Легенда", high: "Властелин, Божество и Титан" };
export const groupOfMedal = (medal) => (!medal ? "all" : medal <= 3 ? "low" : medal <= 5 ? "mid" : "high");

try { localStorage.removeItem("dw_pairs_v1"); } catch { /* сервер или закрытое хранилище */ }
const stores = {};
const storeOf = (group) => (stores[group] ||= { promise: null, current: null, listeners: new Set() });
export const onStats = (fn, group = "all") => { const { listeners } = storeOf(group); listeners.add(fn); return () => listeners.delete(fn); };
export const currentStats = (group = "all") => storeOf(group).current;

/* Первый кусок показываем сразу, остальные досчитываются в фоне и уточняют цифры. */
export function loadStats(group = "all") {
  const store = storeOf(group);
  if (store.promise) return store.promise;
  let prior = null, last = null;
  const publish = (raw, roles) => {
    last = [raw, roles];
    store.current = Object.assign(makeStats(raw, roles || prior?.roles, 1200, prior), { group });
    store.listeners.forEach((fn) => fn(store.current));
    return store.current;
  };
  // статистика всех рангов приходит отдельно и уточняет выбранный
  const wide = group === "all" ? Promise.resolve(null) : loadStats("all").catch(() => null);
  if (group !== "all") onStats((x) => { prior = x; if (last) publish(...last); });
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY + group) || "null");
    if (saved && Date.now() - saved.at < CACHE_MS) {
      store.promise = wide.then((x) => { prior = x; return publish(saved.raw, saved.roles); });
      return store.promise;
    }
  } catch { /* нет сохранённой копии */ }

  const part = async (p) => {
    const r = await fetch(`/api/pairs?part=${p}${group === "all" || p === "roles" ? "" : `&rank=${group}`}`);
    if (!r.ok) throw new Error(`pairs ${r.status}`);
    return r.json();
  };
  store.promise = (async () => {
    const rolesWait = group === "all" ? part("roles").then((x) => x.roles).catch(() => null) : Promise.resolve(null);
    prior = await wide;
    let raw = await part(0).catch(() => part(1));
    let roles = null;
    const first = publish(raw, null);
    (async () => {
      roles = await rolesWait;
      publish(raw, roles);
      for (const p of [1, 2, 3]) {
        try { raw = mergePairs(raw, await part(p)); publish(raw, roles); } catch { /* хватит того, что есть */ }
      }
      try { localStorage.setItem(CACHE_KEY + group, JSON.stringify({ at: Date.now(), raw, roles })); } catch { /* место кончилось */ }
    })();
    return first;
  })();
  store.promise.catch(() => { store.promise = null; });
  return store.promise;
}

/* ---------- позиции ---------- */

/* имя:позиции:линия. Позиции — от самой частой к редкой, линия — сила в первые десять минут
   от 1 до 5. Это знания об игре: статистики позиций по обычным матчам в открытом доступе нет. */
const LANING = Object.fromEntries(`
abaddon:354:3 abyssal_underlord:3:4 alchemist:12:2 ancient_apparition:54:3 antimage:1:2 arc_warden:21:2 axe:3:4 bane:54:4 batrider:243:4
beastmaster:3:3 bex:425:3 bloodseeker:12:3 bounty_hunter:43:3 brewmaster:3:3 bristleback:31:4 broodmother:23:4 centaur:3:3 chaos_knight:13:3 chen:54:3 clinkz:124:3
crystal_maiden:54:3 dark_seer:3:4 dark_willow:45:4 dawnbreaker:34:3 dazzle:524:3 death_prophet:23:3 disruptor:54:3 doom_bringer:3:2 dragon_knight:231:3
drow_ranger:1:3 earth_spirit:42:3 earthshaker:423:2 elder_titan:453:3 ember_spirit:2:3 enchantress:453:4 enigma:34:2 faceless_void:13:2 furion:4132:3
grimstroke:54:4 gyrocopter:145:3 hoodwink:45:3 huskar:213:5 invoker:24:3 jakiro:54:4 juggernaut:1:4 keeper_of_the_light:245:4 kez:12:3 kunkka:234:3
largo:354:3 legion_commander:3:3 leshrac:2:4 lich:54:4 life_stealer:1:3 lina:241:4 lion:54:3 lone_druid:231:4 luna:1:3 lycan:32:3 magnataur:324:3 marci:43:4
mars:3:4 medusa:12:2 meepo:21:2 mirana:4125:3 monkey_king:124:4 morphling:12:3 muerta:15:3 naga_siren:15:2 necrolyte:23:3 nevermore:21:3 night_stalker:3:3
nyx_assassin:4:3 obsidian_destroyer:2:4 ogre_magi:354:4 omniknight:35:4 oracle:5:3 pangolier:234:3 phantom_assassin:1:3 phantom_lancer:1:2 phoenix:435:4
primal_beast:32:3 puck:2:3 pudge:4325:3 pugna:452:3 queenofpain:2:4 rattletrap:4:4 razor:321:5 riki:41:2 ringmaster:54:3 rubick:42:3 sand_king:34:3
shadow_demon:54:3 shadow_shaman:54:3 shredder:32:4 silencer:542:3 skeleton_king:13:3 skywrath_mage:45:4 slardar:3:3 slark:1:3 snapfire:45:4 sniper:214:3 spectre:1:2
spirit_breaker:43:3 storm_spirit:2:3 sven:14:3 techies:45:3 templar_assassin:21:4 terrorblade:1:3 tidehunter:3:3 tinker:245:4 tiny:421:3 treant:54:4
troll_warlord:1:3 tusk:4:4 undying:54:5 ursa:13:4 vengefulspirit:54:4 venomancer:453:4 viper:23:5 visage:32:4 void_spirit:2:3 warlock:54:4 weaver:142:4
windrunner:4231:3 winter_wyvern:542:3 wisp:54:3 witch_doctor:54:4 zuus:24:3`.trim().split(/\s+/).map((x) => { const [name, pos, lane] = x.split(":"); return [name, { pos: [...pos].map(Number), lane: Number(lane) }]; }));

export const shortName = (hero) => String(hero.name || "").replace("npc_dota_hero_", "");
export const lanePower = (hero) => LANING[shortName(hero)]?.lane || 3;

/* Доля игр героя на каждой из пяти позиций. */
export function roleShare(hero, stats) {
  const usual = LANING[shortName(hero)]?.pos;
  const guess = [0, 0, 0, 0, 0];
  if (usual) [0.62, 0.24, 0.1, 0.04].forEach((v, i) => { if (usual[i]) guess[usual[i] - 1] = v; });
  else (hero.roles || []).includes("Support") ? guess.splice(3, 2, 0.5, 0.5) : guess.splice(0, 3, 0.34, 0.33, 0.33);
  const sum = guess.reduce((a, b) => a + b, 0) || 1;
  const known = stats?.roles?.[hero.id];
  const games = known ? known.reduce((a, b) => a + b, 0) : 0;
  // про-матчи уточняют обычные позиции, но не отменяют их: в рейтинге играют иначе
  const weight = Math.min(0.5, games / 200);
  return guess.map((v, i) => (1 - weight) * (v / sum) + (games ? weight * (known[i] / games) : 0));
}

/* Раздаёт героям разные позиции так, чтобы вместе получилось правдоподобнее всего. */
export function assignPositions(heroes, stats, fixed = {}) {
  const free = [1, 2, 3, 4, 5].filter((p) => !Object.values(fixed).includes(p));
  const open = heroes.filter((h) => !fixed[h.id]).slice(0, free.length);
  const share = new Map(open.map((h) => [h.id, roleShare(h, stats)]));
  let best = null;
  const walk = (i, left, score, map) => {
    if (i === open.length || !left.length) { if (!best || score > best.score) best = { score, map }; return; }
    left.forEach((p) => walk(i + 1, left.filter((x) => x !== p), score + Math.log(share.get(open[i].id)[p - 1] + 0.01), { ...map, [open[i].id]: p }));
  };
  walk(0, free, 0, {});
  return { ...fixed, ...(best?.map || {}) };
}

/* Можно ли разложить этих героев по разным позициям так, чтобы каждый играл там, где его берут. */
export function fitsTeam(heroes, stats) {
  const rows = heroes.map((h) => roleShare(h, stats));
  const walk = (i, used) => i === rows.length || rows[i].some((v, p) => v >= 0.08 && !used.includes(p) && walk(i + 1, [...used, p]));
  return walk(0, []);
}

/* Правки игрока, которые относятся к этим героям и не спорят друг с другом. */
export function cleanFixed(fixed, ids) {
  const used = new Set(), out = {};
  Object.entries(fixed || {}).forEach(([id, pos]) => { if (ids.includes(Number(id)) && !used.has(pos)) { used.add(pos); out[id] = pos; } });
  return out;
}

/* ---------- линии ---------- */

export const LANES = [
  { key: "safe", name: "Лёгкая линия", us: [1, 5], them: [3, 4] },
  { key: "mid", name: "Центр", us: [2], them: [2] },
  { key: "off", name: "Сложная линия", us: [3, 4], them: [1, 5] },
];
const ranged = (h) => h.attack_type === "Ranged";

/* Один герой против одного на линии: сила в начале игры, дальний бой против ближнего
   и то, как эта пара вообще играет друг против друга. */
function laneDuel(a, b, stats) {
  const reach = (ranged(a) ? 1 : 0) - (ranged(b) ? 1 : 0);
  return (lanePower(a) - lanePower(b)) * 0.011 + reach * 0.006 + (stats ? stats.vs(a.id, b.id) : 0);
}

export function laneMatch(us, them, stats) {
  if (!us.length || !them.length) return null;
  const value = us.reduce((t, a) => t + them.reduce((u, b) => u + laneDuel(a, b, stats), 0), 0) / (us.length * them.length);
  const best = us.flatMap((a) => them.map((b) => ({ a, b, v: laneDuel(a, b, stats) }))).sort((x, y) => y.v - x.v);
  return { value, state: value > 0.007 ? "good" : value < -0.007 ? "bad" : "even", strong: best[0], weak: best[best.length - 1] };
}

/* ---------- выбор героя ---------- */

const LANE_ALLY = { 1: [5], 2: [], 3: [4], 4: [3], 5: [1] };
const LANE_ENEMY = { 1: [3, 4], 2: [2], 3: [1, 5], 4: [1, 5], 5: [3, 4] };

export const STAGES = {
  0: { title: "Отмечай в любом порядке", text: "Кто куда идёт, решишь после пиков. Выбери свою позицию ниже, если нужны подсказки только под неё." },
  5: { title: "Первая волна, вслепую", text: "Врагов ещё не видно. Важнее всего сила героя в обычных матчах и то, как трудно его законтрить." },
  4: { title: "Первая волна, вслепую", text: "Врагов ещё не видно. Важнее всего сила героя в обычных матчах и то, как трудно его законтрить." },
  3: { title: "Вторая волна", text: "Видны саппорты. Считаем сочетание со своими, ответ на врагов и риск, что тебя законтрят коры врага." },
  2: { title: "Вторая волна", text: "Видны саппорты. Считаем сочетание со своими, ответ на врагов и риск, что тебя законтрят коры врага." },
  1: { title: "Последний пик", text: "Видны почти все. Больше всего весят твой саппорт на линии, враги на твоей линии и их главные коры." },
};

/* Оценка в процентных пунктах: насколько герой меняет шанс победить против среднего пика.
   Складывается из силы героя, сочетания с союзниками, ответа на врагов и риска контрпика. */
export function recommend({ heroes, stats, ally, enemy, banned, role, only, fixed = {}, loose = false }) {
  const byId = new Map(heroes.map((h) => [h.id, h]));
  const taken = new Set([...ally, ...enemy, ...banned]);
  const pick = (ids) => ids.map((id) => byId.get(id)).filter(Boolean);
  // пока твой герой не выбран, твоя позиция свободна для тебя, а союзники делят остальные
  const allyFixed = cleanFixed(fixed, ally);
  const waiting = role && ally.length < 5 && !Object.values(allyFixed).includes(role);
  const allyPos = assignPositions(pick(ally), stats, waiting ? { ...allyFixed, me: role } : allyFixed);
  const enemyPos = assignPositions(pick(enemy), stats, cleanFixed(fixed, enemy));
  const rivals = role ? pick(enemy).filter((h) => LANE_ENEMY[role].includes(enemyPos[h.id])) : [];
  const enemyOpen = [1, 2, 3, 4, 5].filter((p) => !Object.values(enemyPos).includes(p));
  const shares = new Map(heroes.map((h) => [h.id, roleShare(h, stats)]));

  // кого враги ещё могут взять: популярные герои на незанятые у них позиции
  const likely = enemy.length >= 5 ? [] : heroes
    .filter((h) => !taken.has(h.id))
    .map((h) => ({ id: h.id, p: (stats.share.get(h.id) || 0) * enemyOpen.reduce((t, p) => t + shares.get(h.id)[p - 1], 0) }))
    .sort((a, b) => b.p - a.p)
    .slice(0, 50);

  return heroes
    .filter((h) => !taken.has(h.id) && (!only || only.has(h.id)) && stats.ids.includes(h.id))
    .filter((h) => (role ? shares.get(h.id)[role - 1] >= 0.05 : ally.length === 0 || ally.length >= 5 || loose || fitsTeam([...pick(ally), h], stats)))
    .map((h) => {
      const meta = stats.base(h.id) - 0.5;
      const friends = ally.map((id) => {
        const lane = role && LANE_ALLY[role].includes(allyPos[id]);
        return { id, lane, value: stats.together(h.id, id) * (lane ? 1.6 : 1) };
      });
      const foes = enemy.map((id) => {
        const pos = enemyPos[id];
        const lane = role && LANE_ENEMY[role].includes(pos);
        return { id, pos, lane, value: stats.vs(h.id, id) * (lane ? 1.5 : 1) * (pos <= 2 ? 1.25 : 1) };
      });
      const threats = likely.filter((x) => x.id !== h.id).map((x) => ({ id: x.id, value: stats.vs(h.id, x.id) })).sort((a, b) => a.value - b.value).slice(0, 5);
      const risk = threats.length ? (threats.reduce((t, x) => t + x.value, 0) / threats.length) * 0.5 * Math.min(1, (5 - enemy.length) / 3) : 0;
      const sum = (list) => list.reduce((t, x) => t + x.value, 0);
      // линия важна, но игру целиком не решает, поэтому берём часть её перевеса
      const lane = rivals.length ? rivals.reduce((t, e) => t + (lanePower(h) - lanePower(e)) * 0.011 + ((ranged(h) ? 1 : 0) - (ranged(e) ? 1 : 0)) * 0.006, 0) / rivals.length * 0.5
        : role ? (lanePower(h) - 3) * 0.003 : 0;
      const parts = { meta, friends: sum(friends), foes: sum(foes), lane, risk };
      return { hero: h, friends: friends.sort((a, b) => b.value - a.value), foes: foes.sort((a, b) => b.value - a.value), threats, rivals, parts, score: meta + parts.friends + parts.foes + lane + risk };
    })
    .sort((a, b) => b.score - a.score);
}

/* ---------- роли в драке ---------- */

/* имя: роль | когда силён | порядок кнопок | особенности
   роль: i входит первым, f сразу следом, c бьёт после чужого контроля, b держится сзади, s спасает
   время: e рано, m середина, l поздно
   кнопки: @ — предмет, остальное — способности героя
   особенности: w чистит волны, t ломает башни, a один ловит одиночек, g держит хайграунд */
const RAW = `
abaddon:s|m|aphotic_shield death_coil borrowed_time|
abyssal_underlord:i|m|pit_of_malice firestorm dark_portal|wg
alchemist:c|m|unstable_concoction acid_spray chemical_rage @black_king_bar|w
ancient_apparition:b|m|ice_blast cold_feet ice_vortex|g
antimage:c|l|blink @manta mana_void|wt
arc_warden:c|l|tempest_double magnetic_field spark_wraith flux|wtg
axe:i|m|@blink berserkers_call @blade_mail battle_hunger culling_blade|w
bane:b|e|nightmare enfeeble brain_sap fiends_grip|a
batrider:i|m|sticky_napalm @blink firefly flaming_lasso|a
beastmaster:i|e|@blink primal_roar wild_axes summon_razorback|ta
bex:f|m|cosmic_horrors eldritch_grasp shriek howling_mass|
bloodseeker:c|e|bloodrage blood_bath rupture|a
bounty_hunter:f|e|wind_walk track shuriken_toss|a
brewmaster:i|m|@blink thunder_clap cinder_brew primal_split|
bristleback:c|m|viscous_nasal_goo quill_spray|w
broodmother:c|e|spin_web spawn_spiderlings insatiable_hunger|wt
centaur:i|m|@blink hoof_stomp double_edge stampede|
chaos_knight:c|m|phantasm reality_rift chaos_bolt armageddon|t
chen:s|e|holy_persuasion penitence divine_favor hand_of_god|t
clinkz:c|m|wind_walk burning_barrage strafe burning_army|ta
crystal_maiden:b|e|frostbite crystal_nova @black_king_bar freezing_field|
dark_seer:i|m|ion_shell surge vacuum wall_of_replica|w
dark_willow:b|m|cursed_crown bramble_maze shadow_realm bedlam terrorize|g
dawnbreaker:f|m|celestial_hammer fire_wreath solar_guardian|
dazzle:s|e|poison_touch shallow_grave shadow_wave|
death_prophet:c|e|exorcism silence spirit_siphon carrion_swarm|wt
disruptor:b|m|glimpse thunder_strike kinetic_field static_storm|g
doom_bringer:f|m|@blink doom infernal_blade scorched_earth|w
dragon_knight:c|m|elder_dragon_form dragon_tail breathe_fire|wtg
drow_ranger:c|m|wave_of_silence multishot glacier|t
earth_spirit:i|e|boulder_smash rolling_boulder geomagnetic_grip magnetize|a
earthshaker:i|m|fissure @blink enchant_totem echo_slam|wg
elder_titan:b|m|ancestral_spirit echo_stomp earth_splitter|g
ember_spirit:c|m|searing_chains sleight_of_fist flame_guard fire_remnant|w
enchantress:c|e|enchant natures_attendants impetus|t
enigma:i|m|demonic_conversion @blink @black_king_bar black_hole midnight_pulse|tg
faceless_void:i|l|time_walk chronosphere time_dilation|
furion:c|m|sprout teleportation force_of_nature wrath_of_nature|wt
grimstroke:b|m|soul_chain ink_creature dark_artistry spirit_walk|
gyrocopter:c|m|homing_missile rocket_barrage flak_cannon call_down|w
hoodwink:b|m|bushwhack acorn_shot sharpshooter scurry|
huskar:c|e|life_break burning_spear inner_fire|a
invoker:b|l|invoke quas wex exort|wg
jakiro:b|m|ice_path dual_breath macropyre liquid_fire|wtg
juggernaut:c|m|blade_fury healing_ward omni_slash|wt
keeper_of_the_light:b|m|illuminate blinding_light chakra_magic|wg
kez:c|m|grappling_claw echo_slash raptor_dance switch_weapons|
kunkka:f|m|x_marks_the_spot torrent ghostship tidebringer|wg
largo:s|m|catchy_lick frogstomp croak_of_genius amphibian_rhapsody|
legion_commander:i|m|@blink press_the_attack @blade_mail duel overwhelming_odds|a
leshrac:c|e|split_earth lightning_storm pulse_nova diabolic_edict|wt
lich:b|m|sinister_gaze frost_nova chain_frost frost_shield|g
life_stealer:c|m|open_wounds rage infest|
lina:c|m|light_strike_array dragon_slave laguna_blade flame_cloak|wt
lion:b|m|@blink impale voodoo finger_of_death mana_drain|a
lone_druid:c|m|spirit_bear savage_roar true_form|t
luna:c|m|lucent_beam eclipse lunar_orbit|wt
lycan:c|e|howl shapeshift summon_wolves|t
magnataur:i|l|empower @blink reverse_polarity skewer shockwave|wg
marci:f|m|companion_run grapple unleash|a
mars:i|m|@blink arena_of_blood spear gods_rebuke bulwark|w
medusa:c|l|mystic_snake split_shot gorgon_grasp stone_gaze|wg
meepo:c|m|earthbind poof @blink|w
mirana:f|m|starfall arrow leap invis|a
monkey_king:c|m|tree_dance primal_spring boundless_strike wukongs_command|
morphling:c|l|waveform adaptive_strike_agi replicate|w
muerta:c|m|the_calling dead_shot gunslinger pierce_the_veil|
naga_siren:c|l|song_of_the_siren ensnare mirror_image|wtg
necrolyte:c|m|death_pulse ghost_shroud reapers_scythe|w
nevermore:c|m|shadowraze1 shadowraze2 @black_king_bar requiem|wg
night_stalker:i|e|void crippling_fear darkness|a
nyx_assassin:f|m|vendetta impale spiked_carapace jolt|a
obsidian_destroyer:c|m|astral_imprisonment arcane_orb sanity_eclipse|
ogre_magi:f|e|ignite fireblast bloodlust|
omniknight:s|m|purification martyr guardian_angel|
oracle:s|m|fortunes_end fates_edict purifying_flames false_promise|
pangolier:i|m|swashbuckle shield_crash gyroshell|w
phantom_assassin:c|m|blur stifling_dagger phantom_strike @black_king_bar|
phantom_lancer:c|l|spirit_lance doppelwalk phantom_edge|wt
phoenix:f|m|icarus_dive fire_spirits sun_ray supernova|g
primal_beast:i|m|onslaught trample uproar pulverize|
puck:i|m|illusory_orb waning_rift dream_coil phase_shift|w
pudge:i|m|meat_hook rot dismember|a
pugna:b|e|decrepify nether_blast nether_ward life_drain|wt
queenofpain:f|m|blink shadow_strike scream_of_pain sonic_wave|w
rattletrap:i|e|hookshot power_cogs battery_assault rocket_flare|a
razor:c|e|static_link plasma_field eye_of_the_storm|wt
riki:f|m|smoke_screen blink_strike tricks_of_the_trade|a
ringmaster:b|m|tame_the_beasts the_box impalement wheel|
rubick:b|m|telekinesis fade_bolt spell_steal|g
sand_king:i|m|@blink sandking_burrowstrike sandking_epicenter sandking_sand_storm|wg
shadow_demon:s|m|disruption shadow_poison disseminate demonic_purge|a
shadow_shaman:b|m|@blink voodoo shackles mass_serpent_ward|ta
shredder:c|m|whirling_death timber_chain chakram|wg
silencer:b|m|global_silence curse_of_the_silent last_word|
skeleton_king:c|m|hellfire_blast bone_guard @blink|t
skywrath_mage:b|e|ancient_seal concussive_shot arcane_bolt mystic_flare|a
slardar:i|m|@blink slithereen_crush amplify_damage sprint|a
slark:c|m|dark_pact pounce shadow_dance|a
snapfire:b|m|firesnap_cookie scatterblast lil_shredder mortimer_kisses|tg
sniper:c|m|shrapnel concussive_grenade take_aim assassinate|tg
spectre:c|l|spectral_dagger haunt reality|
spirit_breaker:i|e|charge_of_darkness bulldoze nether_strike|a
storm_spirit:f|m|ball_lightning electric_vortex static_remnant|a
sven:c|m|@blink gods_strength warcry storm_bolt|w
techies:b|m|sticky_bomb reactive_tazer suicide land_mines|g
templar_assassin:c|e|refraction @blink meld psionic_trap|t
terrorblade:c|l|metamorphosis reflection conjure_image sunder|t
tidehunter:i|m|@blink gush ravage anchor_smash|g
tinker:b|m|laser march_of_the_machines deploy_turrets rearm|wg
tiny:i|m|@blink avalanche toss tree_grab|t
treant:s|m|natures_grasp leech_seed overgrowth living_armor|g
troll_warlord:c|m|whirling_axes_ranged battle_trance whirling_axes_melee|t
tusk:i|e|snowball ice_shards walrus_punch|a
undying:f|e|tombstone decay flesh_golem soul_rip|
ursa:c|e|@blink earthshock overpower enrage|a
vengefulspirit:s|e|magic_missile wave_of_terror nether_swap|a
venomancer:b|e|venomous_gale plague_ward noxious_plague|t
viper:c|e|nethertoxin viper_strike nose_dive poison_attack|t
visage:c|e|summon_familiars grave_chill soul_assumption|t
void_spirit:f|m|dissimilate astral_step aether_remnant resonant_pulse|w
warlock:b|m|upheaval rain_of_chaos fatal_bonds shadow_word|tg
weaver:c|m|shukuchi the_swarm geminate_attack time_lapse|a
windrunner:f|m|shackleshot focusfire windrun powershot|t
winter_wyvern:s|m|splinter_blast winters_curse cold_embrace arctic_burn|wg
wisp:s|m|tether overcharge spirits relocate|
witch_doctor:b|e|paralyzing_cask maledict voodoo_restoration death_ward|
zuus:b|m|lightning_bolt arc_lightning heavenly_jump thundergods_wrath|wg`;

export const FIGHT = Object.fromEntries(RAW.trim().split("\n").map((line) => {
  const [name, rest] = line.split(":");
  const [role, time, combo, flags] = rest.split("|");
  return [name, { role, time, combo: combo.split(" "), flags }];
}));
export function comboOf(hero, abilities, items) {
  const short = shortName(hero);
  return (FIGHT[short]?.combo || []).map((key) => {
    if (key.startsWith("@")) return { kind: "items", key: key.slice(1), name: items?.[key.slice(1)]?.dname || key.slice(1).replace(/_/g, " ") };
    const full = key.startsWith("sandking_") ? key : `${short}_${key}`; // у Санд Кинга свои ключи
    // способность могли убрать в новом патче — тогда просто не показываем её
    return abilities && !abilities[full] ? null : { kind: "abilities", key: full, name: abilities?.[full]?.dname || key.replace(/_/g, " ") };
  }).filter(Boolean);
}

/* ---------- предметы и длительность ---------- */

export const SKIP_ITEMS = /boots|treads|travel|recipe|ward|aegis|cheese|refresher_shard|ultimate_orb|mystic_staff|reaver|sacred_relic|demon_edge|eagle|hyperstone|point_booster|platemail|talisman_of_evasion|broadsword|claymore|mithril|javelin|ogre_axe|staff_of_wizardry|blade_of_alacrity|energy_booster|vitality_booster|void_stone|cornucopia|tiara|perseverance|soul_booster|diadem/;

/* rows — ответ OpenDota: { item, time, games, wins }, time — до какой секунды куплено. */
export function itemPlan(rows, limit) {
  const byItem = new Map();
  (rows || []).forEach((r) => {
    if (SKIP_ITEMS.test(r.item)) return;
    const list = byItem.get(r.item) || [];
    list.push({ time: Number(r.time), games: Number(r.games), wins: Number(r.wins) });
    byItem.set(r.item, list);
  });
  return [...byItem.entries()].map(([item, list]) => {
    list.sort((a, b) => a.time - b.time);
    const games = list.reduce((t, x) => t + x.games, 0);
    let seen = 0;
    const typical = list.find((x) => { seen += x.games; return seen >= games / 2; });
    const rate = (part) => { const g = part.reduce((t, x) => t + x.games, 0); return g >= 30 ? part.reduce((t, x) => t + x.wins, 0) / g : null; };
    return { item, games, minute: typical ? Math.round(typical.time / 60) : null, onTime: rate(list.filter((x) => x.time <= typical.time)), late: rate(list.filter((x) => x.time > typical.time)) };
  }).filter((x) => x.games >= 40 && x.minute).sort((a, b) => b.games - a.games).slice(0, limit).sort((a, b) => a.minute - b.minute);
}

export const PHASES = [
  { key: "fast", title: "До 30 минут", from: 0, to: 1800 },
  { key: "mid", title: "30–45 минут", from: 1800, to: 2700 },
  { key: "long", title: "После 45 минут", from: 2700, to: 1e9 },
];

/* Винрейт героя по длительности матча и shift — насколько стадия меняет его обычный результат. */
export function durationProfile(rows) {
  const count = (from, to) => (rows || []).reduce((t, r) => (
    Number(r.duration_bin) >= from && Number(r.duration_bin) < to ? [t[0] + Number(r.games_played), t[1] + Number(r.wins)] : t), [0, 0]);
  const [games, wins] = count(0, 1e9);
  if (games < 100) return null;
  const profile = { shift: {} };
  PHASES.forEach(({ key, from, to }) => {
    const [g, w] = count(from, to);
    profile[key] = g >= 50 ? w / g : null;
    profile.shift[key] = (w - (wins / games) * g) / (g + 200); // малые выборки тянем к нулю
  });
  return profile;
}

/* Шанс победы только по составам: сила героев, пары против врагов и сочетания внутри команд.
   Эффекты пар складываются, но берутся с запасом: они частично повторяют друг друга. */
const PAIR_TRUST = 0.7;
export function winChance({ ally, enemy, stats, durations = {} }) {
  if (!stats || stats.pro || !ally.length || !enemy.length) return null;
  const duos = (ids) => ids.reduce((t, a, i) => t + ids.slice(i + 1).reduce((u, b) => u + stats.together(a, b), 0), 0);
  // пока составы неполные, пустой слот считаем средним героем
  const power = (ids) => ids.reduce((t, id) => t + stats.base(id) - 0.5, 0);
  const versus = ally.reduce((t, a) => t + enemy.reduce((u, e) => u + stats.vs(a, e), 0), 0);
  const parts = { power: power(ally) - power(enemy), versus: versus * PAIR_TRUST, duo: (duos(ally) - duos(enemy)) * PAIR_TRUST };
  const edge = parts.power + parts.versus + parts.duo;
  const chance = (x) => 1 / (1 + Math.exp(-4 * x)); // около середины 0,01 перевеса = 1%
  const everyone = [...ally, ...enemy];
  const known = everyone.filter((id) => durations[id]).length;
  const shift = (ids, key) => ids.reduce((t, id) => t + (durations[id]?.shift[key] || 0), 0) * PAIR_TRUST;
  return {
    total: chance(edge), parts, full: everyone.length === 10,
    phases: known >= everyone.length * 0.7 ? PHASES.map((p) => ({ ...p, chance: chance(edge + shift(ally, p.key) - shift(enemy, p.key)) })) : null,
  };
}

/* ---------- план на игру ---------- */

const TIME_WORDS = { e: 1, m: 2, l: 3 };
const list = (heroes) => heroes.map((h) => h.localized_name).join(", ");

export function buildPlan({ allies, enemies, stats, durations = {} }) {
  const f = (h) => FIGHT[shortName(h)] || { role: "f", time: "m", combo: [], flags: "" };
  const has = (h, flag) => f(h).flags.includes(flag);
  const at = (team, pos) => team.find((x) => x.pos === pos)?.hero;
  const edge = (a, b) => (stats ? stats.vs(a.id, b.id) : 0);
  const mine = allies.map((x) => x.hero), theirs = enemies.map((x) => x.hero);

  // когда силён состав: сначала статистика длительности, без неё — характер героев
  const lateness = (team) => {
    const known = team.map((h) => durations[h.id]).filter((d) => d && d.fast != null && d.long != null);
    if (known.length >= 4) return known.reduce((t, d) => t + (d.long - d.fast), 0) / known.length / 0.05;
    return team.reduce((t, h) => t + TIME_WORDS[f(h).time] - 2, 0) / Math.max(1, team.length) * 2;
  };
  const tempo = lateness(mine) - lateness(theirs);
  const pace = tempo > 0.35 ? "late" : tempo < -0.35 ? "early" : "even";

  const byRole = (role) => mine.filter((h) => f(h).role === role);
  // первым входит инициатор, который лучше других стоит против этих врагов
  const first = byRole("i").sort((a, b) => theirs.reduce((t, e) => t + edge(b, e) - edge(a, e), 0))[0] || byRole("f")[0] || at(allies, 3) || mine[0];
  const second = [...byRole("i").filter((h) => h !== first), ...byRole("f").filter((h) => h !== first)].slice(0, 2);
  const damage = allies.filter((x) => (f(x.hero).role === "c" || x.pos <= 2) && x.hero !== first && !second.includes(x.hero)).map((x) => x.hero);
  const back = mine.filter((h) => h !== first && !second.includes(h) && !damage.includes(h));

  // цель: важный вражеский кор, против которого вся команда в сумме сильнее
  const targets = enemies.map((x) => ({
    ...x, value: mine.reduce((t, h) => t + edge(h, x.hero), 0) + (x.pos === 1 ? 0.03 : x.pos === 2 ? 0.025 : x.pos === 5 ? 0.01 : 0) - (f(x.hero).role === "i" ? 0.02 : 0),
  })).sort((a, b) => b.value - a.value);
  const target = targets[0]?.hero, avoid = targets.length > 2 ? targets[targets.length - 1].hero : null;
  const danger = theirs.filter((h) => f(h).role === "i").slice(0, 2);

  const lanes = LANES.map(({ name, us, them }) => {
    const a = us.map((p) => at(allies, p)).filter(Boolean), b = them.map((p) => at(enemies, p)).filter(Boolean);
    const m = laneMatch(a, b, stats);
    if (!m) return null;
    const kill = a.find((h) => has(h, "a"));
    return {
      name, us: a, them: b, state: m.state,
      text: m.state === "good" ? `Давите с первых уровней: ${m.strong.a.localized_name} сильнее ${m.strong.b.localized_name} в начале${kill ? `, ${kill.localized_name} ищет убийство` : ""}. Забирайте башню и помогайте соседней линии.`
        : m.state === "bad" ? `Не разменивайтесь, особенно ${m.weak.a.localized_name} против ${m.weak.b.localized_name}. Главное получать опыт и не умирать, добивать можно под башней.`
        : "Равная линия. Решат стаки, руны и помощь с соседней линии.",
    };
  }).filter(Boolean);

  const push = mine.filter((h) => has(h, "t")), clear = mine.filter((h) => has(h, "w")), hold = mine.filter((h) => has(h, "g")), hunters = mine.filter((h) => has(h, "a"));
  const theirPush = theirs.filter((h) => has(h, "t"));
  const carry = at(allies, 1), mid = at(allies, 2);
  const lateMine = [...allies].filter((x) => x.pos <= 3).sort((a, b) => TIME_WORDS[f(b.hero).time] - TIME_WORDS[f(a.hero).time] || a.pos - b.pos)[0]?.hero || carry;

  const scenarios = [
    {
      key: "ahead", title: "Мы давим и быстро сносим",
      steps: [
        push.length ? `Башни ломают ${list(push)}. Остальные стоят между ними и врагами.` : "Быстрых сносчиков нет, поэтому башню бейте только после выигранной драки.",
        hunters.length ? `Между башнями ловите одиночек: ${list(hunters.slice(0, 2))} ищет цель, вардите лес врага.` : "Вардите лес врага и не отпускайте их фармить.",
        "После выигранной драки: сначала Рошан, если он жив, потом хайграунд с Аегисом. Без Аегиса на базу не лезьте.",
        pace === "late" ? "Ваш состав сильнее поздно, так что спешить на базу не нужно: копите перевес." : "Ваше время сейчас: чем дольше игра, тем меньше ваш перевес. Старайтесь закончить до 35-й минуты.",
      ],
    },
    {
      key: "behind", title: "Нас быстро сносят",
      steps: [
        clear.length ? `Волны чистят ${list(clear.slice(0, 3))}, издалека и не выходя за башню.` : "Быстрой зачистки волн нет: отбивайте крипов вместе и заранее, пока они не дошли до башни.",
        hold.length ? `Хайграунд держат ${list(hold.slice(0, 3))}. Дерётесь только под своими башнями, когда враг зашёл.` : "Не деритесь на открытом месте впятером. Ждите ошибку и бейте того, кто зашёл слишком далеко.",
        theirPush.length ? `Башни у них ломают ${list(theirPush.slice(0, 2))}. Начинайте драку с них, и пуш закончится.` : `Ловите ${target ? target.localized_name : "вражеского кора"} из смока, пока он фармит один.`,
        `Свободный фарм отдавайте ${lateMine ? lateMine.localized_name : "керри"}. Коры держат золото на байбэк с 25-й минуты.`,
      ],
    },
    {
      key: "long", title: "Игра затянулась",
      steps: [
        pace === "late" ? "Это ваша игра: поздно ваш состав сильнее. Не рискуйте и не отдавайте Рошана." : pace === "early" ? "Поздно враги сильнее. Не ждите полной сборки: ищите одну хорошую драку и сразу идите на базу." : "Поздно силы равны. Выиграет тот, кто первым поймает вражеского кора без байбэка.",
        `Главный урон: ${list([carry, mid].filter(Boolean))}. Они не показываются на линиях первыми и не ходят без команды.`,
        `Драку начинает ${first.localized_name}, но только когда видно ${danger.length ? list(danger) : "вражеских инициаторов"}.`,
        "Байбэк есть у всех коров, иначе не деритесь. Рошан и Терзатель важнее любого крипа.",
      ],
    },
  ];

  const PLACES = { 1: "лёгкая линия", 2: "центр", 3: "сложная линия", 4: "сложная линия и помощь", 5: "лёгкая линия с керри" };
  const cards = allies.map(({ hero, pos }) => {
    const rows = theirs.map((e) => ({ e, v: edge(hero, e) })).sort((a, b) => b.v - a.v);
    const role = f(hero).role;
    const fight = hero === first ? "Входишь первым."
      : second.includes(hero) ? `Входишь сразу за ${first.localized_name}, не раньше.`
      : role === "s" ? `Стоишь рядом с ${(carry && carry !== hero ? carry : mid || first).localized_name} и спасаешь, сам не начинаешь.`
      : role === "b" ? "Стоишь сзади и жмёшь кнопки, когда враги уже потратили контроль."
      : `Входишь, когда ${first.localized_name} уже начал и враги потратили контроль.`;
    const phase = pos === 1 ? "До 20-й минуты фарм важнее драк. Выходи с командой, когда готов ключевой предмет."
      : pos === 2 ? "С 6-й минуты забирай руны и помогай линиям, но не бросай волны."
      : pos === 3 ? "Мешай вражескому керри фармить и первым собирай предмет для команды."
      : pos === 4 ? "С 4-й минуты ходи между линиями, стакай и ставь варды там, куда идёте."
      : "Держи керри живым на линии, потом варды и дым. Твоя смерть дешевле смерти кора.";
    return {
      hero, pos, lane: PLACES[pos], fight, phase,
      good: rows[0] && rows[0].v > 0.002 ? rows[0].e : null,
      bad: rows.length && rows[rows.length - 1].v < -0.002 ? rows[rows.length - 1].e : null,
      strong: { e: "силён рано", m: "силён в середине", l: "силён поздно" }[f(hero).time],
    };
  }).sort((a, b) => a.pos - b.pos);

  return { pace, first, second, damage, back, target, avoid, danger, lanes, scenarios, cards };
}
