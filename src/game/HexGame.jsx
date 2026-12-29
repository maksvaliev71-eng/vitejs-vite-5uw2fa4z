import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HEROES, ITEMS, LAST_ROUND, LEVELS, SIEGE, ULT_LEVEL, act, advise, alive, approach, canHit, covered, dist, endTurn, get, hitPreview, needXp, newGame, reach, ready, step, targets, throneOpen, titleOf } from "./engine.js";
import { BH, BW, Creeps, Ground, ITEM_ICON, Icon, SKILL_ICON, Tower, posX, posY } from "./art.jsx";

const SAVE = "dh_hex_game", WINS = "dh_hex_wins";
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* без памяти браузера игра просто не сохранится */ } };
const face = (hero, team) => `/game/${hero}-${team}.svg`;
const turns = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "ход" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "хода" : "ходов"}`;
const px = (c) => `${(posX(c) / BW) * 100}%`, py = (c) => `${(posY(c) / BH) * 100}%`;

export default function HexGame() {
  const [saved, setSaved] = useState(() => { const s = read(SAVE); return s?.v === 2 && !s.winner ? s : null; });
  const [hero, setHero] = useState(saved?.me?.slice(2) || "sword"), [level, setLevel] = useState("easy"), [all, setAll] = useState(saved?.all ?? true), [game, setGame] = useState(null);
  const wins = read(WINS) || {}, h = HEROES[hero];
  const start = (s) => { write(SAVE, s); setGame(s); };
  const leave = (s) => { const keep = s && !s.winner ? s : null; write(SAVE, keep); setSaved(keep); setGame(null); };
  return (
    <div className="bz">
      <style>{CSS}</style>
      <h1 className="bz-title">Битва за соты</h1>
      <p className="bz-lead">Пять на пять, три линии и один трон. Ты ходишь своей командой, за врагов играет компьютер. Партия идёт 10–15 минут.</p>
      {saved && <div className="bz-saved"><img src={face(saved.me.slice(2), "g")} alt="" /><span><b>Есть незаконченная партия</b>{saved.all ? "Вся команда" : HEROES[saved.me.slice(2)].name}, ход {saved.round}</span><button className="bz-btn small" onClick={() => setGame(saved)}>Продолжить</button></div>}
      <h2 className="bz-h">Кем играешь</h2>
      <div className="bz-levels" role="group" aria-label="Кем играешь">{[[true, "Всей командой", "ходишь пятью фигурами"], [false, "Одним героем", "союзники ходят сами"]].map(([k, t, d]) => <button key={t} aria-pressed={k === all} onClick={() => setAll(k)}><b>{t}</b><span>{d}</span></button>)}</div>
      <h2 className="bz-h">{all ? "Твоя команда" : "Выбери героя"}</h2>
      <div className="bz-heroes" role="group" aria-label="Герои">
        {Object.entries(HEROES).map(([k, x]) => <button key={k} aria-pressed={k === hero} onClick={() => setHero(k)}><i /><img src={face(k, "g")} alt="" /><b>{x.name}</b><span>{x.role}</span></button>)}
      </div>
      <div className="bz-card">
        <div>
          <h3>{h.name}</h3><p>{h.text}</p>
          {[["Начало игры", h.early], ["Конец игры", h.late], ["Контроль", h.control]].map(([t, v]) => <div className="bz-bar" key={t}><span>{t}</span><div role="img" aria-label={`${v} из 5`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= v ? "on" : ""} />)}</div></div>)}
        </div>
        <ul>{h.skills.map((s) => <li key={s.id}><em className={s.ult ? "ult" : ""}><Icon d={SKILL_ICON[s.id]} /></em><span><b>{s.name}</b>{s.text}{s.ult ? `. Откроется на ${ULT_LEVEL}-м уровне` : ""}</span></li>)}</ul>
      </div>
      <h2 className="bz-h">Соперник</h2>
      <div className="bz-levels" role="group" aria-label="Сложность">{Object.entries(LEVELS).map(([k, x]) => <button key={k} aria-pressed={k === level} onClick={() => setLevel(k)}><b>{x.name}</b><span>{wins[k] ? `побед: ${wins[k]}` : "побед пока нет"}</span></button>)}</div>
      <button className="bz-btn" onClick={() => start(newGame({ hero, level, all }))}>В бой</button>
      <h2 className="bz-h">Как победить</h2>
      <ol className="bz-rules">
        <li><b>Сломай трон.</b> Он открывается, когда упала хотя бы одна из трёх башен.</li>
        <li><b>Ходи с крипами.</b> Пока рядом с башней нет твоих крипов, она получает половину урона, а бьёт по тебе.</li>
        <li><b>Добивай сам.</b> За последний удар дают золото, а опыт получают все, кто рядом. На {ULT_LEVEL}-м уровне открывается ульта.</li>
        <li><b>Трать золото.</b> Лавка работает в любом месте поля.</li>
        <li><b>Отступай.</b> У своего трона здоровье быстро растёт, а смерть отнимает несколько ходов.</li>
        <li><b>С {SIEGE}-го хода начинается осада:</b> башни и троны ломаются быстрее. После {LAST_ROUND}-го хода побеждает тот, чьи строения целее.</li>
      </ol>
      {game && createPortal(<Battle key={game.seed0 || game.seed} first={game} onLeave={leave} onAgain={() => start(newGame({ hero: game.me.slice(2), level: game.level, all: game.all }))} />, document.body)}
    </div>
  );
}

function Battle({ first, onLeave, onAgain }) {
  const [s, setS] = useState(first), [ev, setEv] = useState({ n: 0, list: [] }), [mode, setMode] = useState(null), [shop, setShop] = useState(false), [undo, setUndo] = useState(null), [tip, setTip] = useState(null), [fast, setFast] = useState(() => read("dh_hex_fast") === true), [asking, setAsking] = useState(false);
  const root = useRef(null), me = get(s, s.me), free = ready(s), mine = free.includes(s.me), sk = mode != null ? HEROES[me.hero].skills[mode] : null;
  const show = (list) => setEv((o) => ({ n: o.n + 1, list }));

  useEffect(() => { const was = document.activeElement, over = document.body.style.overflow; document.body.style.overflow = "hidden"; root.current?.focus(); return () => { document.body.style.overflow = over; was?.focus?.(); }; }, []);
  useEffect(() => { write("dh_hex_fast", fast); }, [fast]);
  useEffect(() => { write(SAVE, s.winner ? null : s); if (s.winner === "g") { const w = read(WINS) || {}; write(WINS, { ...w, [s.level]: (w[s.level] || 0) + 1 }); } }, [s.winner, s.round]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ходы компьютера: по одному, с паузой, чтобы было видно, кто что сделал
  useEffect(() => {
    if (s.winner || mine) return;
    const big = ev.list.some((e) => e.t === "skill"), any = ev.list.some((e) => ["move", "hit", "heal", "skill"].includes(e.t)), wait = (big ? 850 : any ? 430 : 60) * (fast ? 0.45 : 1);
    const timer = setTimeout(() => {
      const next = structuredClone(s); let list = [];
      for (let i = 0; i < 40 && !list.length; i++) { const r = step(next); list = r.ev; if (r.wait || r.over) break; }
      setMode(null); setTip(null); setUndo(null); setS(next); show(list);
    }, wait);
    return () => clearTimeout(timer);
  }, [s, mine, fast]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = (...all) => {
    const actions = all.filter(Boolean);
    const next = structuredClone(s), list = [];
    for (const a of actions) { const r = act(next, next.me, a); if (!r) return; list.push(...r); }
    const u = get(next, next.me), onlyMove = actions.length === 1 && actions[0].type === "move";
    if (actions[0].type !== "buy") setUndo(onlyMove ? s : null);
    if (u.moved && u.acted && !next.winner) endTurn(next);
    setMode(null); setTip(null); setS(next); show(list);
  };
  const end = () => { const next = structuredClone(s); endTurn(next); setMode(null); setTip(null); setUndo(null); setS(next); show([]); };

  // Что можно нажать на поле
  const marks = useMemo(() => {
    if (!mine) return [];
    if (tip) return [];
    if (sk) return sk.aim === "self" ? [] : targets(s, me, mode).map((a) => typeof a === "string" ? { c: get(s, a).c, kind: sk.aim === "ally" ? "ally" : "foe", name: titleOf(get(s, a)), go: [{ type: "skill", k: mode, aim: a }] } : { c: a, kind: "cell", name: "сота", go: [{ type: "skill", k: mode, aim: a }] });
    const list = me.moved ? [] : [...reach(s, me).cost.keys()].filter((c) => c !== me.c).map((c) => ({ c, kind: "step", name: "пойти сюда", go: [{ type: "move", to: c }] }));
    if (!me.acted) for (const x of s.u.filter((q) => alive(q) && q.team !== me.team && !q.hidden)) {
      const hit = { type: "hit", target: x.id }, n = hitPreview(s, me, x);
      if (canHit(s, me, x)) list.push({ c: x.c, kind: "foe", name: `ударить: ${titleOf(x)}`, n, go: [hit] });
      else { const c = approach(s, me, x); if (c != null) list.push({ c: x.c, kind: "foe far", name: `подойти и ударить: ${titleOf(x)}`, n, go: [{ type: "move", to: c }, hit] }); }
    }
    for (const id of free) if (id !== s.me) list.push({ c: get(s, id).c, kind: "pick", name: `выбрать: ${titleOf(get(s, id))}`, pick: id });
    return list;
  }, [s, mine, mode, tip]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = free.length < 2, pickHero = (id) => { if (!free.includes(id) || id === s.me) return; setMode(null); setTip(null); setS({ ...s, me: id }); };
  const selfReady = sk?.aim === "self" && targets(s, me, mode).length > 0;
  const advice = () => { const b = advise(structuredClone(s), s.me); if (!b) return; setMode(null); const x = b.a?.type === "hit" ? titleOf(get(s, b.a.target)) : null; setTip({ ...b, text: [b.step && "перейди на отмеченную соту", b.a?.type === "hit" && `ударь: ${x.toLowerCase()}`, b.a?.type === "skill" && `приём «${HEROES[me.hero].skills[b.a.k].name}»`].filter(Boolean).join(", затем ") || "останься на месте и закончи ход" }); };

  const left = LAST_ROUND - s.round, shieldTower = mine && !me.acted && marks.some((m) => m.kind.startsWith("foe") && covered(s, s.u.find((x) => x.c === m.c) || {}));
  const hint = s.winner ? "" : tip ? `Совет: ${tip.text}` : !s.all && !alive(me) ? `Ты погиб. Вернёшься через ${turns(me.back)}` : !s.all && me.stun && s.queue[0] === s.me ? "Тебя остановили, ход пропущен" : !mine ? (s.feed.at(-1)?.round >= s.round - 1 ? s.feed.at(-1).text : "Ходят остальные") : sk ? (sk.aim === "self" ? (selfReady ? sk.text : `${sk.text}. Сейчас рядом никого`) : marks.length ? `${sk.text}. Выбери цель` : `${sk.text}. Целей пока нет, подойди ближе`) : !throneOpen(s, "r") && dist(me.c, get(s, "r-throne").c) <= 3 ? "Трон закрыт: сначала сломай любую башню" : shieldTower ? "Башня без твоих крипов рядом получает половину урона" : !me.moved && !me.acted ? `${HEROES[me.hero].name}: нажми на соту или на врага` : me.moved ? `${HEROES[me.hero].name}: ударь, выбери приём или жми «${last ? "Конец хода" : "Дальше"}»` : "Можно ещё пойти или закончить ход";
  const towers = (t) => s.u.filter((x) => x.kind === "tower" && x.team === t && alive(x)).length;
  const hurt = new Set(ev.list.filter((e) => e.t === "hit").map((e) => e.id)), from = ev.list.find((e) => e.t === "hit")?.from, canBuy = Object.keys(ITEMS).some((k) => !me.items.includes(k) && me.gold >= ITEMS[k].cost);
  const size = { hero: 14.6, tower: 16, throne: 19, creep: 12.5 };
  return (
    <div className={`bz-play${fast ? " fast" : ""}`} ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Битва за соты" onKeyDown={(e) => { if (e.key === "Escape") { if (shop) setShop(false); else if (mode != null) setMode(null); else setAsking(true); } }}>
      <header className="bz-top">
        <button className="bz-x" aria-label="Выйти из партии" onClick={() => (s.winner ? onLeave(null) : setAsking(true))}>×</button>
        <div className="bz-score g"><b>{s.kills.g}</b><span>башен {towers("g")}</span></div>
        <div className="bz-round"><b>Ход {Math.min(s.round, LAST_ROUND)}</b><span>{s.round < SIEGE ? `осада с ${SIEGE}-го` : left > 0 ? `осада, ещё ${turns(left)}` : "последний ход"}</span></div>
        <div className="bz-score r"><b>{s.kills.r}</b><span>башен {towers("r")}</span></div>
        <button className="bz-x" aria-pressed={fast} aria-label="Быстрые ходы компьютера" onClick={() => setFast(!fast)}><Icon d="M8 12l14 12L8 36zM25 12l14 12-14 12z" size={22} /></button>
      </header>
      <div className="bz-stage"><div className="bz-board">
        <Ground />
        {alive(me) && <i className="bz-ring" style={{ left: px(me.c), top: py(me.c) }} />}
        {sk && <Zone c={me.c} r={sk.range} />}
        {s.u.filter((u) => u.c >= 0).map((u) => {
          const p = (u.hp / u.max) * 100;
          return (
            <div key={u.id} className={`bz-u ${u.kind} ${u.team}${hurt.has(u.id) ? ` hurt${ev.n % 2}` : ""}${from === u.id ? ` hits${ev.n % 2}` : ""}${u.hidden ? " hid" : ""}${u.stun ? " stun" : ""}`} style={{ left: px(u.c), top: py(u.c), width: `${size[u.kind]}%`, zIndex: u.id === s.me && mine ? 600 : 10 + Math.round(posY(u.c)) }}>
              {u.kind === "hero" ? <img src={face(u.hero, u.team)} alt={`${titleOf(u)}, ${u.team === "g" ? "твоя команда" : "враг"}`} /> : u.kind === "creep" ? <Creeps p={u.team} /> : <Tower p={u.team} throne={u.kind === "throne"} />}
              <span className="bz-hp">{u.kind === "hero" && <b>{u.lvl}</b>}<i><em style={{ width: `${p}%` }} />{u.shield > 0 && <u style={{ width: `${Math.min(100, (u.shield / u.max) * 100)}%` }} />}</i></span>
              {u.stun > 0 && <span className="bz-st">стоит</span>}
            </div>
          );
        })}
        {marks.map((m) => <button key={`${m.kind}${m.c}`} className={`bz-m ${m.kind}`} style={{ left: px(m.c), top: py(m.c) }} aria-label={m.name} onClick={() => (m.pick ? pickHero(m.pick) : run(...m.go))}>{m.n != null && <span>−{m.n}</span>}</button>)}
        {tip?.step && <i className="bz-m step tip" style={{ left: px(tip.step.to), top: py(tip.step.to) }} />}
        {tip?.a && <i className="bz-m foe" style={{ left: px(typeof (tip.a.target || tip.a.aim) === "string" ? get(s, tip.a.target || tip.a.aim).c : tip.a.aim), top: py(typeof (tip.a.target || tip.a.aim) === "string" ? get(s, tip.a.target || tip.a.aim).c : tip.a.aim) }} />}
        <Effects key={ev.n} list={ev.list} s={s} />
      </div></div>
      <div className="bz-panel">
        <ul className="bz-feed" aria-label="События">{[...s.feed].reverse().map((f) => <li key={f.n} className={f.team}><span>{f.round}</span>{f.text}</li>)}</ul>
        <p className="bz-hint" role="status">{hint}</p>
        <div className="bz-me">
          <div className="bz-team" role="group" aria-label="Твоя команда">{s.u.filter((u) => u.kind === "hero" && u.team === "g").map((u) => <button key={u.id} aria-pressed={u.id === s.me} disabled={!free.includes(u.id)} aria-label={`${titleOf(u)}, здоровье ${Math.max(0, Math.round(u.hp))} из ${u.max}, уровень ${u.lvl}`} onClick={() => pickHero(u.id)}><img src={face(u.hero, "g")} alt="" />{!alive(u) && <b>{u.back}</b>}<i><em style={{ width: `${Math.max(0, (u.hp / u.max) * 100)}%` }} /></i><i className="xp"><em style={{ width: `${(u.xp / needXp(u.lvl)) * 100}%` }} /></i></button>)}</div>
          <button className="bz-mini" disabled={!mine} onClick={advice} aria-label="Подсказка"><Icon d="M17 34c0-6-7-8-7-17a14 14 0 0 1 28 0c0 9-7 11-7 17zM18 41h12" size={22} /></button>
          <button className={`bz-mini gold${canBuy ? " can" : ""}`} onClick={() => setShop(true)} aria-label={`Лавка, золота ${me.gold}`}>Лавка <b>{me.gold}</b></button>
        </div>
        <div className="bz-acts">
          {HEROES[me.hero].skills.map((q, k) => { const lock = q.ult && me.lvl < ULT_LEVEL; return <button key={q.id} className={`bz-sk${q.ult ? " ult" : ""}${mode === k ? " on" : ""}`} disabled={!mine || me.acted || lock || me.cd[k] > 0} aria-pressed={mode === k} onClick={() => { setTip(null); setMode(mode === k ? null : k); }}><em>{lock ? <small>{ULT_LEVEL} ур.</small> : me.cd[k] > 0 ? me.cd[k] : <Icon d={SKILL_ICON[q.id]} />}</em>{q.short || q.name}</button>; })}
          <div className="bz-end">
            {tip ? <button className="bz-btn" onClick={() => (tip.step || tip.a ? run(tip.step, tip.a) : end())}>Сделать так</button> : selfReady ? <button className="bz-btn ult" onClick={() => run({ type: "skill", k: mode, aim: me.id })}>Применить</button> : <button className="bz-btn" disabled={!mine} onClick={end}>{!mine ? "Ждём" : last ? "Конец хода" : "Дальше"}</button>}
            {(sk || tip) ? <button className="bz-link" onClick={() => { setMode(null); setTip(null); }}>Отмена</button> : undo && mine ? <button className="bz-link" onClick={() => { setS(undo); setUndo(null); show([]); }}>Вернуть шаг</button> : s.all && mine ? <button className="bz-link" onClick={() => { setUndo(null); setS({ ...s, rest: s.round }); show([]); }}>Остальные сами</button> : null}
          </div>
        </div>
      </div>
      {shop && <Shop me={me} auto={s.buy} onAuto={s.all ? () => setS({ ...s, buy: !s.buy }) : null} onBuy={(item) => run({ type: "buy", item })} onClose={() => setShop(false)} />}
      {asking && <div className="bz-over"><div className="bz-box" role="alertdialog" aria-label="Выйти из партии?"><h2>Выйти?</h2><p>Партия сохранится, её можно продолжить на этом же устройстве.</p><button className="bz-btn" autoFocus onClick={() => setAsking(false)}>Играть дальше</button><button className="bz-btn second" onClick={() => onLeave(s)}>Выйти</button></div></div>}
      {s.winner && <Result s={s} onAgain={onAgain} onLeave={() => onLeave(null)} />}
    </div>
  );
}
const Zone = ({ c, r }) => r > 0 ? <svg className="bz-zone" viewBox={`0 0 ${BW} ${BH}`} aria-hidden="true"><ellipse cx={posX(c)} cy={posY(c)} rx={r * 43.6 + 20} ry={r * 32.5 + 18} /></svg> : null;

function Effects({ list, s }) {
  const lines = list.filter((e) => e.t === "hit").map((e) => ({ e, a: get(s, e.from) })).filter(({ e, a }) => a && a.c >= 0 && dist(a.c, e.c) > 1), sk = list.find((e) => e.t === "skill"), who = sk && get(s, sk.id), seen = {};
  const texts = list.filter((e) => ["hit", "heal", "level", "stun", "shield"].includes(e.t)).map((e) => { const c = e.c ?? get(s, e.id)?.c ?? -1, k = (seen[c] = (seen[c] || 0) + 1); return { c, k, cls: e.t, text: e.t === "hit" ? (e.n ? `−${e.n}` : "щит") : e.t === "heal" ? `+${e.n}` : e.t === "shield" ? `щит ${e.n}` : e.t === "level" ? `${e.lvl} уровень` : "оглушён" }; }).filter((x) => x.c >= 0);
  return (
    <>
      <svg className="bz-fx" viewBox={`0 0 ${BW} ${BH}`} aria-hidden="true">
        {sk?.r > 0 && <ellipse cx={posX(sk.aim)} cy={posY(sk.aim)} rx={sk.r * 43.6 + 20} ry={sk.r * 32.5 + 18} className={who?.team} />}
        {lines.map(({ e, a }, i) => <line key={i} x1={posX(a.c)} y1={posY(a.c) - 22} x2={posX(e.c)} y2={posY(e.c) - 12} className={a.team} />)}
      </svg>
      {sk && who?.c >= 0 && <span className={`bz-say ${who.team}`} style={{ left: `clamp(17%, ${px(who.c)}, 83%)`, top: `calc(${py(who.c)} - 16%)` }}>{sk.name}</span>}
      {texts.map((x, i) => <span key={i} className={`bz-t ${x.cls}`} style={{ left: px(x.c), top: `calc(${py(x.c)} - ${7 + x.k * 3.4}%)` }}>{x.text}</span>)}
    </>
  );
}
function Shop({ me, auto, onAuto, onBuy, onClose }) {
  const next = HEROES[me.hero].buy.find((k) => !me.items.includes(k));
  return (
    <div className="bz-over" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bz-box shop" role="dialog" aria-label="Лавка">
        <header><h2>Лавка</h2><b>{me.gold}<small> золота</small></b></header>
        <p>{HEROES[me.hero].name}: здоровье {me.max}, урон {Math.round(me.dmg)}, шагов {me.move}.</p>
        {onAuto && <button className="bz-auto" role="switch" aria-checked={auto} onClick={onAuto}><span>Команда покупает сама</span><i /></button>}
        {Object.entries(ITEMS).map(([k, x]) => { const has = me.items.includes(k); return <button key={k} className={`bz-item${has ? " has" : ""}`} disabled={has || me.gold < x.cost} onClick={() => onBuy(k)}><em><Icon d={ITEM_ICON[k]} /></em><span><b>{x.name}{k === next && <small>советуем</small>}</b>{x.text}</span><strong>{has ? "есть" : x.cost}</strong></button>; })}
        <button className="bz-btn second" autoFocus onClick={onClose}>Вернуться в бой</button>
      </div>
    </div>
  );
}
function Result({ s, onAgain, onLeave }) {
  const won = s.winner === "g", me = get(s, s.me), team = (t) => s.u.filter((x) => x.kind === "hero" && x.team === t), score = (x) => x.k * 3 + x.a * 1.5 - x.d * 1.5 + (x.dealt + x.healed) / 90, mvp = team(s.winner).sort((a, b) => score(b) - score(a))[0];
  return (
    <div className="bz-over"><div className="bz-box end" role="dialog" aria-label={won ? "Победа" : "Поражение"}>
      <img src={face(mvp.hero, mvp.team)} alt="" />
      <h2 className={won ? "g" : "r"}>{won ? "Победа" : "Поражение"}</h2>
      <p>{s.byTime ? "Ходы закончились, решили целые башни и трон." : won ? `Трон врага сломан на ${s.round}-м ходу.` : `Твой трон сломан на ${s.round}-м ходу.`} Лучший в партии: {HEROES[mvp.hero].name}{!s.all && mvp.id === me.id ? ", это ты" : mvp.team === "g" ? ", твоя команда" : ", команда врага"}.</p>
      <table><thead><tr><th>Герой</th><th>У / С / П</th><th>Урон</th><th>Золото</th></tr></thead>
        {["g", "r"].map((t) => <tbody key={t} className={t}>{team(t).map((x) => <tr key={x.id} className={x.id === (s.all ? mvp.id : me.id) ? "me" : ""}><td>{HEROES[x.hero].name}</td><td>{x.k} / {x.d} / {x.a}</td><td>{x.dealt}</td><td>{x.earned}</td></tr>)}</tbody>)}
      </table>
      <button className="bz-btn" autoFocus onClick={onAgain}>Ещё партия</button><button className="bz-btn second" onClick={onLeave}>Сменить героя</button>
    </div></div>
  );
}

const HEX = "polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%)";
const CSS = `
.bz,.bz-play{--g:#35D399;--r:#F06B75;--gold:#E9C46A;--num:"Sofia Sans Extra Condensed",Sofia,Impact,sans-serif;color:#F1F4F7;text-align:left;letter-spacing:0}
.bz button,.bz-play button{font-family:inherit;color:inherit;letter-spacing:0;cursor:pointer}
.bz button:focus-visible,.bz-play button:focus-visible{outline:3px solid #F1F4F7;outline-offset:2px}
.bz{max-width:760px;margin:0 auto;padding:8px 0 40px;font-size:16px;line-height:1.45}
.bz-title,.bz-h,.bz-card h3,.bz-box h2{font-family:var(--num);font-weight:900;color:#F1F4F7;letter-spacing:0;line-height:.9}
.bz-title{font-size:clamp(60px,17vw,92px);margin:10px 0 10px}.bz-lead{color:#C3CDD6;margin:0 0 18px;max-width:56ch}
.bz-h{font-size:36px;margin:26px 0 12px}
.bz-saved{display:flex;align-items:center;gap:12px;background:#12332A;padding:10px 12px;margin-bottom:8px}.bz-saved img{width:46px}.bz-saved span{flex:1;font-size:14px;color:#C3CDD6}.bz-saved b{display:block;font-size:16px;color:#F1F4F7}
.bz-btn{display:block;width:100%;min-height:54px;border:0;background:var(--g);color:#06130E!important;font-size:18px;font-weight:800;clip-path:polygon(0 0,calc(100% - 16px) 0,100% 16px,100% 100%,0 100%)}
.bz-btn:hover{background:#4FE0AC}.bz-btn:disabled{background:#202B36;color:#A6B2BE!important;cursor:default}.bz-btn.second{background:#202B36;color:#F1F4F7!important;font-weight:600}.bz-btn.second:hover{background:#2A3744}.bz-btn.ult{background:var(--gold)}.bz-btn.small{width:auto;min-height:46px;padding:0 20px 0 16px;font-size:16px}.bz>.bz-btn{margin-top:18px}
.bz-heroes{display:flex;flex-wrap:wrap;justify-content:center;gap:10px 2%}
.bz-heroes button{position:relative;width:31%;max-width:132px;border:0;background:none;padding:0;display:flex;flex-direction:column;align-items:center;font-size:15px}
.bz-heroes i{position:absolute;top:10px;width:min(100%,112px);aspect-ratio:.88;background:#1B252F;clip-path:${HEX}}.bz-heroes button:hover i{background:#263440}.bz-heroes [aria-pressed=true] i{background:#1F7A5B}
.bz-heroes img{position:relative;width:min(100%,116px);filter:drop-shadow(0 6px 5px rgba(0,0,0,.5))}.bz-heroes span{font-size:14px;color:#A6B2BE}.bz-heroes [aria-pressed=true] span{color:var(--g)}
.bz-card{display:grid;gap:16px;background:#171F28;padding:16px;margin-top:16px}.bz-card h3{font-size:40px;margin:0 0 6px;color:var(--g)}.bz-card p{margin:0 0 12px}
.bz-bar{display:grid;grid-template-columns:112px 1fr;gap:10px;align-items:center;font-size:15px;margin-top:7px}.bz-bar div{display:flex;gap:4px}.bz-bar i{flex:1;height:11px;background:#2A3744;clip-path:polygon(5px 0,100% 0,calc(100% - 5px) 100%,0 100%)}.bz-bar i.on{background:var(--g)}
.bz-card ul{list-style:none;margin:0;padding:0;display:grid;gap:12px}.bz-card li{display:flex;gap:12px;align-items:center;font-size:15px;color:#C3CDD6}.bz-card li b{display:block;font-size:16px;color:#F1F4F7}
.bz-card em,.bz-item em,.bz-sk em{flex:0 0 auto;width:48px;height:54px;display:grid;place-items:center;background:#1B5F49;color:#DFFFF3;clip-path:${HEX};font-style:normal}.bz-card em.ult{background:var(--gold);color:#0B0F14}
.bz-levels{display:flex;gap:8px}.bz-levels button{flex:1;min-height:62px;border:0;background:#171F28;padding:8px 4px;font-size:16px}.bz-levels b,.bz-levels span{display:block}.bz-levels span{font-size:13px;color:#A6B2BE}.bz-levels [aria-pressed=true]{background:#12332A;box-shadow:inset 0 -4px 0 var(--g)}
.bz-rules{margin:0;padding-left:22px;display:grid;gap:8px;color:#C3CDD6;max-width:62ch}.bz-rules b{color:#F1F4F7}
@media(min-width:700px){.bz-card{grid-template-columns:1fr 1fr;gap:28px;padding:22px}.bz-heroes button{width:18%}}

.bz-play{position:fixed;inset:0;z-index:4000;background:#0B0F14;font-family:Onest,system-ui,sans-serif;font-size:15px;line-height:1.3;display:grid;grid-template-rows:auto minmax(0,1fr) auto;padding:max(6px,env(safe-area-inset-top)) 0 max(10px,env(safe-area-inset-bottom));outline:0;user-select:none;-webkit-user-select:none;touch-action:manipulation}
.bz-top{display:flex;align-items:center;gap:6px;padding:0 8px;width:100%;max-width:620px;margin:0 auto;box-sizing:border-box}
.bz-x{width:44px;height:44px;border:0;background:none;font-size:32px;line-height:1;display:grid;place-items:center;color:#A6B2BE!important}.bz-x[aria-pressed=true]{color:var(--gold)!important}
.bz-score{flex:1;display:flex;align-items:center;gap:8px;font-size:13px;color:#C3CDD6}.bz-score span,.bz-round span{white-space:nowrap}.bz-score b{font-family:var(--num);font-weight:900;font-size:40px;line-height:.9;color:var(--g)}.bz-score.r{flex-direction:row-reverse}.bz-score.r b{color:#F48C95}
.bz-round{text-align:center;font-size:13px;color:#C3CDD6}.bz-round b{display:block;font-family:var(--num);font-weight:900;font-size:28px;line-height:.95;color:#F1F4F7}
.bz-stage{container-type:size;display:grid;place-items:center;min-height:0}
.bz-board{position:relative;width:min(100cqw - 18px,calc(100cqh * ${BW / BH}),760px);aspect-ratio:${BW}/${BH}}
.bz-ground,.bz-fx,.bz-zone{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
.bz-u{position:absolute;pointer-events:none;transform:translate(-50%,-84%);transition:left .32s ease,top .32s ease}.bz-u img,.bz-u svg{display:block;width:100%;filter:drop-shadow(0 3px 3px rgba(0,0,0,.55))}.bz-u.hero{transform:translate(-50%,-86%)}.bz-u.tower,.bz-u.throne,.bz-u.creep{transform:translate(-50%,-78%)}
.bz-u.hid{opacity:.45}.bz-u.stun img,.bz-u.stun svg{filter:grayscale(.8) brightness(.8)}
.bz-hp{position:absolute;left:50%;bottom:-3%;transform:translateX(-50%);display:flex;align-items:center;width:78%}.bz-hp i{position:relative;flex:1;height:5px;background:#05080B;box-shadow:0 0 0 1px #05080B;overflow:hidden}.bz-hp em{position:absolute;inset:0 auto 0 0;background:var(--g);transition:width .25s}.r .bz-hp em{background:var(--r)}.bz-hp u{position:absolute;left:0;bottom:0;height:2px;background:#fff}
.bz-hp b{font-size:10px;line-height:14px;min-width:14px;text-align:center;background:#05080B;color:#fff;font-weight:700}
.bz-st{position:absolute;left:50%;top:-4%;transform:translateX(-50%);font-size:11px;font-weight:700;background:var(--gold);color:#0B0F14;padding:0 4px;white-space:nowrap}.bz-st.lock{background:#0B0F14;color:#C3CDD6;top:auto;bottom:-20%}
.bz-ring{position:absolute;width:12.4%;aspect-ratio:2.2;border-radius:50%;transform:translate(-50%,-38%);box-shadow:0 0 0 2.5px #F1F4F7,0 0 16px 5px var(--g);z-index:9;transition:left .32s ease,top .32s ease}
.bz-m{position:absolute;width:10.6%;aspect-ratio:1.0;transform:translate(-50%,-50%);border:0;background:none;padding:0;z-index:700}
.bz-m::before{content:"";position:absolute;inset:2%;background:rgba(255,255,255,.2);clip-path:${HEX}}.bz-m::after{content:"";position:absolute;left:50%;top:50%;width:26%;aspect-ratio:1;background:#fff;clip-path:${HEX};transform:translate(-50%,-50%)}
.bz-m.step:hover::before{background:rgba(255,255,255,.42)}.bz-m.tip::before{background:rgba(233,196,106,.75)}.bz-m.cell::before{background:rgba(233,196,106,.4)}
.bz-m.foe,.bz-m.ally{z-index:710;width:11.6%;aspect-ratio:.8;transform:translate(-50%,-72%)}.bz-m.foe::before,.bz-m.ally::before{inset:auto 0 -14% 0;height:46%;background:none;clip-path:none;border-radius:50%;box-shadow:0 0 0 2.5px #FFB4BB,0 0 12px 3px var(--r)}.bz-m.ally::before{box-shadow:0 0 0 2.5px #fff,0 0 12px 3px var(--g)}.bz-m.foe::after,.bz-m.ally::after{display:none}.bz-m.far::before{box-shadow:0 0 0 2px rgba(255,180,187,.75)}
.bz-m span{position:absolute;left:50%;top:-14%;transform:translateX(-50%);background:#0B0F14;color:#FFB4BB;font-size:12px;font-weight:700;padding:1px 4px}
.bz-zone{z-index:8}.bz-zone ellipse{fill:rgba(255,255,255,.07);stroke:#fff;stroke-opacity:.5;stroke-dasharray:6 5}
.bz-fx{z-index:720}.bz-fx line{stroke-width:4;stroke-linecap:round;animation:bzo .45s both}.bz-fx .g{stroke:#8DFFD5}.bz-fx .r{stroke:#FFB4BB}.bz-fx ellipse{fill:rgba(255,255,255,.16);stroke-width:3;animation:bzo .7s both}
.bz-t,.bz-say{position:absolute;transform:translate(-50%,-50%);z-index:730;pointer-events:none;font-family:var(--num);font-weight:900;font-size:25px;line-height:1;white-space:nowrap;color:#fff;text-shadow:0 0 3px #000,0 1px 4px #000,0 0 2px #000;animation:bzup .95s both}.bz-t.heal,.bz-t.level{color:#8DFFD5}.bz-t.stun,.bz-t.level,.bz-t.shield{font-size:19px}.bz-t.stun{color:var(--gold)}
.bz-say{font-size:21px;background:#0F6B4E;padding:3px 8px;text-shadow:none}.bz-say.r{background:#8F2C38}
@keyframes bzup{0%{opacity:0;margin-top:14px}20%{opacity:1;margin-top:0}75%{opacity:1}100%{opacity:0;margin-top:-10px}}@keyframes bzo{0%{opacity:0}25%{opacity:1}100%{opacity:0}}
@keyframes bz-h0{40%{margin-left:5px;filter:brightness(1.8)}}@keyframes bz-h1{40%{margin-left:5px;filter:brightness(1.8)}}.hurt0{animation:bz-h0 .3s .1s}.hurt1{animation:bz-h1 .3s .1s}@keyframes bz-a0{45%{margin-top:-9px}}@keyframes bz-a1{45%{margin-top:-9px}}.hits0{animation:bz-a0 .25s}.hits1{animation:bz-a1 .25s}
.bz-panel{width:100%;max-width:620px;margin:0 auto;padding:0 12px;box-sizing:border-box;display:grid;gap:8px}
.bz-feed{display:none}
.bz-hint{margin:0;min-height:20px;text-align:center;font-size:14px;color:#D5DDE4}
.bz-m.pick{z-index:705;width:11%;aspect-ratio:.8;transform:translate(-50%,-72%)}.bz-m.pick::before{inset:auto 6% -12% 6%;height:40%;background:none;clip-path:none;border-radius:50%;box-shadow:0 0 0 2px rgba(241,244,247,.8)}.bz-m.pick::after{display:none}
.bz-team{display:flex;gap:4px;min-width:0}.bz-team button{position:relative;flex:1;min-width:0;max-width:52px;height:56px;padding:0 0 9px;border:0;background:#171F28;display:grid;place-items:center;overflow:hidden}.bz-team img{height:46px;max-width:100%;object-fit:contain}.bz-team button:disabled{cursor:default}.bz-team button:disabled img{opacity:.35}.bz-team [aria-pressed=true]:not(:disabled){background:#1F7A5B;box-shadow:inset 0 0 0 2px #F1F4F7}.bz-team i{position:absolute;left:0;right:0;bottom:4px;height:4px;background:#05080B}.bz-team i.xp{bottom:0;height:3px}.bz-team em{display:block;height:100%;background:var(--g)}.bz-team .xp em{background:var(--gold)}.bz-team b{position:absolute;top:8px;font-family:var(--num);font-weight:900;font-size:30px!important}
.bz-auto{display:flex;justify-content:space-between;align-items:center;min-height:48px;border:0;background:#12332A;padding:0 14px;font-size:16px;font-weight:600}.bz-auto i{position:relative;width:46px;height:26px;background:#33424F;border-radius:13px}.bz-auto i::after{content:"";position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#F1F4F7;transition:left .15s}.bz-auto[aria-checked=true] i{background:var(--g)}.bz-auto[aria-checked=true] i::after{left:23px}
.bz-me{display:flex;align-items:center;gap:6px}.bz-me>img{width:34px}.bz-me>div{flex:1;min-width:0}.bz-me>.bz-mini{height:56px}.bz-me b{display:block;font-size:15px;white-space:nowrap}.bz-me span{font-size:13px;color:#C3CDD6;white-space:nowrap}.bz-xp{display:block;height:4px;background:#2A3744;margin-top:3px}.bz-xp em{display:block;height:4px;background:var(--gold)}
.bz-mini{height:44px;padding:0 10px;border:0;background:#202B36;font-size:14px;font-weight:600;white-space:nowrap}.bz-mini:disabled{color:#8895A1!important}.bz-mini.gold b{display:inline;color:var(--gold)}.bz-mini.can{background:var(--gold);color:#0B0F14!important}.bz-mini.can b{color:#0B0F14}
.bz-acts{display:grid;grid-template-columns:repeat(3,minmax(58px,1fr)) 1.9fr;gap:6px;align-items:start}
.bz-sk{border:0;background:none;padding:0;font-size:12.5px;display:flex;flex-direction:column;align-items:center;gap:3px;white-space:nowrap}.bz-sk em{width:50px;height:56px;font-family:var(--num);font-weight:900;font-size:28px}.bz-sk small{font-size:17px}.bz-sk.ult em{background:var(--gold);color:#0B0F14}.bz-sk:disabled em{background:#1A232C;color:#A6B2BE}.bz-sk:disabled{cursor:default;color:#A6B2BE}.bz-sk.on em{background:#F1F4F7;color:#0B0F14}
.bz-end .bz-btn{min-height:56px;font-size:17px}.bz-link{display:block;width:100%;min-height:24px;border:0;background:none;font-size:13.5px;text-decoration:underline;text-underline-offset:3px;color:#C3CDD6!important}
.bz-over{position:absolute;inset:0;z-index:900;background:rgba(5,8,11,.78);display:grid;place-items:center;padding:14px;overflow:auto}.bz-box{width:100%;max-width:440px;background:#171F28;padding:18px 16px;box-sizing:border-box;display:grid;gap:10px;font-size:16px}.bz-box h2{font-size:52px;margin:0}.bz-box h2.g{color:var(--g)}.bz-box h2.r{color:#F48C95}.bz-box p{margin:0;color:#C3CDD6;line-height:1.45}
.bz-box header{display:flex;justify-content:space-between;align-items:flex-end}.bz-box header b{font-family:var(--num);font-weight:900;font-size:40px;line-height:.9;color:var(--gold)}.bz-box header small{font:400 14px Onest,sans-serif;color:#C3CDD6}
.bz-item{display:flex;gap:12px;align-items:center;min-height:68px;border:0;background:#202B36;padding:6px 14px 6px 10px;text-align:left}.bz-item em{background:#33424F;color:var(--gold)}.bz-item span{flex:1;font-size:14px;color:#C3CDD6}.bz-item span b{display:block;font-size:16px;color:#F1F4F7}.bz-item span small{font-size:12.5px;font-weight:500;color:var(--g);margin-left:8px}.bz-item strong{font-family:var(--num);font-weight:900;font-size:27px;color:var(--gold)}.bz-item:disabled{cursor:default}.bz-item:disabled:not(.has) strong{color:#A6B2BE}.bz-item.has{background:#12332A}.bz-item.has strong{color:var(--g)}
.bz-box.end{text-align:center;justify-items:center}.bz-box.end img{width:92px;margin:-8px 0 -8px}.bz-box.end h2{font-size:68px}.bz-box table{width:100%;border-collapse:collapse;font-size:14px;text-align:right}.bz-box th{font-weight:500;color:#A6B2BE;padding:4px}.bz-box td{padding:4px;border-top:1px solid #2A3744}.bz-box td:first-child,.bz-box th:first-child{text-align:left}.bz-box tbody.g td:first-child{color:#6BF0BE}.bz-box tbody.r td:first-child{color:#F48C95}.bz-box tr.me{background:#12332A;font-weight:700}
@media(min-width:900px){.bz-feed{display:grid;gap:8px;list-style:none;margin:0 0 10px;padding:0;font-size:15px;color:#C3CDD6}.bz-feed li{display:flex;gap:10px;border-top:1px solid #2A3744;padding-top:8px}.bz-feed span{font-family:var(--num);font-weight:900;font-size:21px;line-height:.95;min-width:22px;color:var(--g)}.bz-feed .r span{color:#F48C95}.bz-play{grid-template-columns:minmax(0,1fr) 400px;grid-template-rows:auto 1fr;padding:18px 24px;gap:0 24px;font-size:16px}.bz-top{grid-column:2;max-width:none;padding:0}.bz-stage{grid-column:1;grid-row:1/3}.bz-panel{grid-column:2;align-self:end;padding:0;gap:16px}.bz-hint{font-size:17px;text-align:left;min-height:46px}.bz-hp b{font-size:13px;line-height:17px;min-width:17px}.bz-hp i{height:7px}.bz-t{font-size:36px}.bz-say{font-size:28px}.bz-st{font-size:14px}.bz-m span{font-size:15px}}
@media(prefers-reduced-motion:reduce){.bz-u,.bz-ring{transition:none}.hurt0,.hurt1,.hits0,.hits1{animation:none}.bz-t,.bz-say{animation:bzo 1.1s both}}
`;
