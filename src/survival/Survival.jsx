import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MAX, PERKS, POWERS, RUN, TIERS, WEAPONS, choose, need, newRun, perkCost, reroll, tick } from "./engine.js";
import { SKINS, draw, feed, loadArt, newFx } from "./draw.js";
import { play, wake } from "./sound.js";

const KEY = "dh_last_hex";
const FRESH = { gold: 0, perks: {}, skins: ["storm"], skin: "storm", open: 0, best: {}, runs: 0, sound: true };
const read = () => { try { return { ...FRESH, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return FRESH; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* без памяти браузера прогресс не сохранится */ } };
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const num = (n) => Math.round(n).toLocaleString("ru-RU");
const ICON = {
  bolt: "M27 4 12 27h11l-4 17 17-25H25z", chain: "M5 30l9-14 8 10 9-16 12 12M31 10h12v12", blades: "M24 4l5 14-5 6-5-6zM24 44l-5-14 5-6 5 6zM4 24l14-5 6 5-6 5zM44 24l-14 5-6-5 6-5z", storm: "M14 26a9 9 0 0 1 1-18 11 11 0 0 1 21 3 8 8 0 0 1-2 15M25 20l-6 11h9l-5 12", frost: "M24 4v40M7 14l34 20M41 14 7 34M18 8l6 5 6-5M18 40l6-5 6 5", ball: "M24 5l16 9v20l-16 9-16-9V14zM24 16l7 4v8l-7 4-7-4v-8z",
  power: "M10 38 34 14l6-7 1 8-6 6L15 43M12 31l8 8", charm: "M24 5 40 24 24 43 8 24zM24 5v38M8 24h32", boots: "M16 6v22l-6 8v5h30v-6l-14-7V6z", magnet: "M10 6v18a14 14 0 0 0 28 0V6h-9v18a5 5 0 0 1-10 0V6zM10 14h9M29 14h9", heart: "M24 41C10 31 6 24 6 17a9 9 0 0 1 18-3 9 9 0 0 1 18 3c0 7-4 14-18 24z", armor: "M24 5l15 6v12c0 10-6 17-15 20C15 40 9 33 9 23V11z",
  heal: "M24 8v32M8 24h32", gold: "M24 5l16 9v20l-16 9-16-9V14z",
};
const Icon = ({ k, size = 28 }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"><path d={ICON[k]} /></svg>;

export default function Survival() {
  const [me, setMe] = useState(read), [tier, setTier] = useState(() => read().open), [run, setRun] = useState(null);
  const save = (v) => { write(v); setMe(v); };
  const finish = (s) => {
    const old = read(), b = old.best[s.tier] || {}, better = s.win ? !b.win || s.t < b.t : !b.win && s.t > (b.t || 0);
    const next = { ...old, gold: old.gold + Math.round(s.gold), runs: old.runs + 1, open: s.win ? Math.max(old.open, Math.min(TIERS.length - 1, s.tier + 1)) : old.open, best: { ...old.best, [s.tier]: { t: better ? s.t : b.t, win: b.win || s.win, kills: Math.max(b.kills || 0, s.kills) } } };
    save(next); return { better, opened: next.open > old.open };
  };
  const buyPerk = (k) => { const l = me.perks[k] || 0, c = perkCost(k, l); if (l < PERKS[k].max && me.gold >= c) save({ ...me, gold: me.gold - c, perks: { ...me.perks, [k]: l + 1 } }); };
  const wear = (k) => { if (me.skins.includes(k)) save({ ...me, skin: k }); else if (me.gold >= SKINS[k].price) save({ ...me, gold: me.gold - SKINS[k].price, skins: [...me.skins, k], skin: k }); };
  const best = me.best[tier], go = () => { if (me.sound) wake(); setRun({ id: Date.now(), s: newRun({ tier, perks: me.perks }) }); };
  return (
    <div className="lh">
      <style>{CSS}</style>
      <div className="lh-hero">
        <img src={`/game/s/${me.skin}.svg`} alt="Буревестник" />
        <div><h1>Последняя сота</h1><p>Веди Буревестника, молнии он бросает сам. Собирай опыт, выбирай усиления и доживи до Каменного владыки.</p></div>
      </div>
      <h2>Сложность</h2>
      <div className="lh-tiers" role="group" aria-label="Сложность">{TIERS.map((x, i) => <button key={x.name} aria-pressed={i === tier} disabled={i > me.open} onClick={() => setTier(i)}><b>{i + 1}</b><span>{x.name}</span></button>)}</div>
      <p className="lh-note">{best ? `${best.win ? "Пройдено за" : "Рекорд"} ${clock(best.t)}, врагов побеждено: ${num(best.kills)}.` : "Здесь ты ещё не играл."}{me.open < TIERS.length - 1 ? ` Победи на уровне ${me.open + 1}, чтобы открыть следующий.` : ""}</p>
      <button className="lh-btn" onClick={go}>Играть</button>
      <div className="lh-head"><h2>Улучшения</h2><b className="lh-gold">{num(me.gold)}<small> золота</small></b></div>
      <div className="lh-perks">{Object.entries(PERKS).map(([k, x]) => { const l = me.perks[k] || 0, full = l >= x.max, c = perkCost(k, l); return <button key={k} disabled={full || me.gold < c} onClick={() => buyPerk(k)}><span><b>{x.name}</b>{x.text}</span><i aria-label={`${l} из ${x.max}`}>{Array.from({ length: x.max }, (_, n) => <em key={n} className={n < l ? "on" : ""} />)}</i><strong>{full ? "готово" : num(c)}</strong></button>; })}</div>
      <h2>Скины</h2>
      <div className="lh-skins">{Object.entries(SKINS).map(([k, x]) => { const has = me.skins.includes(k); return <button key={k} aria-pressed={me.skin === k} disabled={!has && me.gold < x.price} onClick={() => wear(k)}><img src={`/game/s/${k}.svg`} alt="" /><b>{x.name}</b><span>{me.skin === k ? "надет" : has ? "надеть" : `${num(x.price)} золота`}</span></button>; })}</div>
      <h2>Как играть</h2>
      <ul className="lh-rules">
        <li><b>Управление.</b> На телефоне веди пальцем в любом месте экрана, на компьютере жми WASD или стрелки.</li>
        <li><b>Новый уровень</b> даёт выбор из трёх карт. С собой помещается четыре приёма и четыре силы.</li>
        <li><b>Высшая форма.</b> Доведи приём до 5-го уровня и возьми парную ему силу. Пара написана на карте.</li>
        <li><b>Вожаки</b> приходят на 1:30, 3:15, 5:00 и 6:40 и оставляют сундук с усилением.</li>
        <li><b>Владыка</b> появляется на {clock(RUN)}. Красные круги и полосы показывают, куда он ударит.</li>
      </ul>
      {run && createPortal(<Run key={run.id} s={run.s} skin={me.skin} sound={me.sound} onSound={(v) => save({ ...read(), sound: v })} onEnd={finish} onAgain={() => setRun({ id: Date.now(), s: newRun({ tier: run.s.tier, perks: read().perks }) })} onLeave={() => { setTier(read().open >= tier ? tier : 0); setRun(null); }} />, document.body)}
    </div>
  );
}

function Run({ s, skin, sound, onSound, onEnd, onAgain, onLeave }) {
  const root = useRef(null), cv = useRef(null), keys = useRef({}), touch = useRef(null), stick = useRef(null), paused = useRef(false), loud = useRef(sound), ended = useRef(null);
  const [hud, setHud] = useState({ t: 0, hp: 1, xp: 0, lvl: 1, gold: 0, kills: 0 }), [pick, setPick] = useState(null), [pause, setPause] = useState(false), [over, setOver] = useState(null), [ready, setReady] = useState(false), [note, setNote] = useState(null);
  const hold = (v) => { paused.current = v; keys.current = {}; touch.current = null; if (stick.current) stick.current.style.opacity = 0; setPause(v); };
  useEffect(() => { loud.current = sound; }, [sound]);

  useEffect(() => {
    const c = cv.current, g = c.getContext("2d", { alpha: false }), fx = newFx(), calm = matchMedia("(prefers-reduced-motion: reduce)").matches; let art = null, raf = 0, last = 0, acc = 0, stop = false, shown = 0, view = {};
    const size = () => { const w = c.clientWidth, h = c.clientHeight, z = Math.max(w / 980, Math.min(w / 400, h / 620)), d = Math.min(2, window.devicePixelRatio || 1); c.width = Math.round(w * d); c.height = Math.round(h * d); view = { W: w / z, H: h / z, k: z * d }; };
    size(); loadArt(skin, Math.min(3, view.k)).then((a) => { if (!stop) { art = a; setReady(true); } });
    const loop = (now) => {
      raf = requestAnimationFrame(loop); if (!art) return;
      const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
      const live = !paused.current && !s.choice && !s.over;
      if (live) {
        let x = 0, y = 0; const k = keys.current; if (k.l) x--; if (k.r) x++; if (k.u) y--; if (k.d) y++; if (x && y) { x *= 0.707; y *= 0.707; } if (touch.current) { x = touch.current.x; y = touch.current.y; }
        acc += dt; while (acc >= 1 / 60) { acc -= 1 / 60; tick(s, 1 / 60, x, y); if (s.ev.length) { feed(fx, s.ev, calm); if (loud.current) play(s.ev); const w = s.ev.find((e) => e.t === "elite" || e.t === "boss"); if (w) setNote({ id: s.t, text: w.t === "boss" ? "Каменный владыка" : w.name }); } if (s.choice || s.over) { acc = 0; break; } }
      }
      draw(g, s, art, fx, view, paused.current || s.choice ? 0 : dt);
      if (now - shown > 120 || s.choice || s.over) { shown = now; setHud((o) => { const b = s.boss ? Math.ceil((s.boss.hp / s.boss.max) * 200) / 200 : null, n = { t: Math.floor(s.t), xp: s.xp / need(s.lvl), lvl: s.lvl, gold: Math.floor(s.gold), kills: s.kills, boss: b }; return Object.keys(n).every((q) => n[q] === o[q]) ? o : n; }); }
      if (s.choice) setPick((o) => (o === s.choice ? o : s.choice));
      if (s.over && !ended.current) { ended.current = onEnd(s); const r = ended.current; setTimeout(() => !stop && setOver(r), 900); }
    };
    raf = requestAnimationFrame(loop);
    const map = { KeyW: "u", ArrowUp: "u", KeyS: "d", ArrowDown: "d", KeyA: "l", ArrowLeft: "l", KeyD: "r", ArrowRight: "r" };
    const down = (e) => { if (map[e.code] && !s.choice && !paused.current) { keys.current[map[e.code]] = true; e.preventDefault(); } if (e.code === "Escape" && !s.over && !s.choice) hold(!paused.current); if (s.choice && /^Digit[1-3]$/.test(e.code)) take(+e.code.slice(5) - 1); };
    const up = (e) => { if (map[e.code]) keys.current[map[e.code]] = false; }, hide = () => { if (document.hidden && !s.over) hold(true); }, blur = () => { keys.current = {}; };
    addEventListener("keydown", down); addEventListener("keyup", up); addEventListener("resize", size); addEventListener("blur", blur); document.addEventListener("visibilitychange", hide);
    const was = document.body.style.overflow; document.body.style.overflow = "hidden"; root.current.focus();
    return () => { stop = true; cancelAnimationFrame(raf); removeEventListener("keydown", down); removeEventListener("keyup", up); removeEventListener("resize", size); removeEventListener("blur", blur); document.removeEventListener("visibilitychange", hide); document.body.style.overflow = was; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const take = (i) => { choose(s, i); setPick(null); root.current?.focus(); };
  const press = (e) => { if (loud.current) wake(); if (s.choice || paused.current) return; e.currentTarget.setPointerCapture?.(e.pointerId); touch.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: 0, y: 0 }; const q = stick.current; q.style.opacity = 1; q.style.left = `${e.clientX}px`; q.style.top = `${e.clientY}px`; q.firstChild.style.transform = "translate(-50%,-50%)"; };
  const drag = (e) => { const q = touch.current; if (!q || q.id !== e.pointerId) return; let x = e.clientX - q.sx, y = e.clientY - q.sy; const l = Math.hypot(x, y), R = 52; if (l > R * 1.6) { q.sx = e.clientX - (x / l) * R * 1.6; q.sy = e.clientY - (y / l) * R * 1.6; stick.current.style.left = `${q.sx}px`; stick.current.style.top = `${q.sy}px`; } const m = Math.min(1, l / 26); q.x = l < 6 ? 0 : (x / l) * m; q.y = l < 6 ? 0 : (y / l) * m; stick.current.firstChild.style.transform = `translate(calc(-50% + ${q.x * R}px),calc(-50% + ${q.y * R}px))`; };
  const lift = (e) => { if (touch.current?.id === e.pointerId) { touch.current = null; stick.current.style.opacity = 0; } };
  const have = <div className="lh-have" aria-label="Что взято">{Object.entries(s.w).map(([k, l]) => <span key={k} className={l > MAX ? "top" : ""}><Icon k={k} size={19} /><b>{l > MAX ? "★" : l}</b></span>)}{Object.entries(s.pow).map(([k, l]) => <span key={k} className="p"><Icon k={k} size={19} /><b>{l}</b></span>)}</div>;
  return (
    <div className="lh-run" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Последняя сота">
      <canvas ref={cv} onPointerDown={press} onPointerMove={drag} onPointerUp={lift} onPointerCancel={lift} />
      <div className="lh-stick" ref={stick}><i /></div>
      <div className="lh-xp"><i style={{ width: `${Math.min(100, hud.xp * 100)}%` }} /></div>
      <div className="lh-hud"><span className="l"><b>{hud.lvl}</b> уровень</span><strong>{clock(hud.t)}</strong><span className="r"><b>{num(hud.kills)}</b> <small className="gold">{num(hud.gold)} зол.</small></span><button aria-label="Пауза" onClick={() => !s.over && hold(true)}><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor" /></svg></button></div>
      {hud.boss != null && !over && <div className="lh-boss"><b>Каменный владыка</b><i><em style={{ width: `${Math.max(0, hud.boss * 100)}%` }} /></i></div>}
      {note && <p key={note.id} className="lh-warn" role="status">{note.text}</p>}
      {!ready && <p className="lh-load">Загружаю…</p>}
      {ready && hud.t < 4 && !pick && !pause && <p className="lh-tip">Веди пальцем по экрану или жми WASD</p>}
      {pick && <div className="lh-over"><div className="lh-pick">
        <h2>{pick.chest ? "Сундук вожака" : `Уровень ${s.lvl}`}</h2>
        {pick.cards.map((c, i) => <Card key={`${c.type}${c.k}${i}`} c={c} s={s} first={i === 0} onTake={() => take(i)} />)}
        {have}
        {s.rerolls > 0 && <button className="lh-link" onClick={() => { reroll(s); setPick(s.choice); }}>Другие карты, осталось: {s.rerolls}</button>}
      </div></div>}
      {pause && !over && <div className="lh-over"><div className="lh-pick"><h2>Пауза</h2>{have}<button className="lh-btn" autoFocus onClick={() => { if (sound) wake(); hold(false); root.current?.focus(); }}>Продолжить</button><button className="lh-btn second" role="switch" aria-checked={sound} onClick={() => { if (!sound) wake(); onSound(!sound); }}>Звук: {sound ? "включён" : "выключен"}</button><button className="lh-btn second" onClick={() => { if (!ended.current) ended.current = onEnd(s); onLeave(); }}>Закончить забег</button><p>Собранное золото останется у тебя.</p></div></div>}
      {over && <div className="lh-over"><div className="lh-pick end">
        <h2 className={s.win ? "win" : "lose"}>{s.win ? "Победа" : "Забег окончен"}</h2>
        <p>{over.opened ? `Открыт уровень ${s.tier + 2}: ${TIERS[s.tier + 1].name}.` : over.better ? "Это новый рекорд." : s.win ? "Каменный владыка повержен." : s.boss ? "Владыка был уже близко к поражению." : "Купи улучшение за золото и попробуй ещё раз."}</p>
        <dl><div><dt>Время</dt><dd>{clock(s.t)}</dd></div><div><dt>Врагов</dt><dd>{num(s.kills)}</dd></div><div><dt>Золото</dt><dd className="gold">+{num(s.gold)}</dd></div></dl>
        <Dealt s={s} />
        <button className="lh-btn" autoFocus onClick={onAgain}>Ещё забег</button><button className="lh-btn second" onClick={onLeave}>Улучшения и скины</button>
      </div></div>}
    </div>
  );
}
function Card({ c, s, first, onTake }) {
  const w = c.type === "w" ? WEAPONS[c.k] : null, p = c.type === "p" ? POWERS[c.k] : null, top = c.lvl === 6;
  const pair = w && !top ? `Пара: ${POWERS[w.pair].name}${s.pow[w.pair] ? ", уже есть" : ""}` : p ? (() => { const q = Object.values(WEAPONS).find((x) => x.pair === c.k); return `Пара: ${q.name}`; })() : null;
  return <button className={`lh-card${top ? " top" : ""}${p ? " p" : ""}`} autoFocus={first} onClick={onTake}><i><Icon k={c.k || c.type} size={32} /></i><span><b>{top ? w.up : (w || p)?.name || (c.type === "heal" ? "Лечение" : "Золото")}</b>{w ? w.text[c.lvl - 1] : p ? p.text : c.type === "heal" ? "+40 здоровья" : "+25 золота"}{pair && <small>{pair}</small>}</span><em>{top ? "высшая" : c.lvl === 1 ? "новое" : c.lvl ? `${c.lvl} ур.` : ""}</em></button>;
}
function Dealt({ s }) {
  const list = Object.entries(s.dealt).sort((a, b) => b[1] - a[1]), max = list[0]?.[1] || 1; if (!list.length) return null;
  return <div className="lh-dealt"><h3>Кто сколько нанёс</h3>{list.map(([k, v]) => <div key={k}><span>{s.w[k] > MAX ? WEAPONS[k].up : WEAPONS[k].name}</span><i><em style={{ width: `${(v / max) * 100}%` }} /></i><b>{num(v)}</b></div>)}</div>;
}

const HEX = "polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%)";
const CSS = `
.lh,.lh-run{--g:#35D399;--gold:#E9C46A;--num:"Sofia Sans Extra Condensed",Sofia,Impact,sans-serif;color:#F1F4F7;text-align:left;letter-spacing:0;font-size:16px;line-height:1.45}
.lh button,.lh-run button{font-family:inherit;color:inherit;letter-spacing:0;cursor:pointer}.lh button:focus-visible,.lh-run button:focus-visible{outline:3px solid #F1F4F7;outline-offset:2px}
.lh h1,.lh h2,.lh-run h2{font-family:var(--num);font-weight:900;line-height:.9;letter-spacing:0;color:#F1F4F7;margin:0}
.lh{max-width:760px;margin:0 auto;padding:8px 0 40px}.lh h1{font-size:clamp(54px,15vw,92px)}.lh h2{font-size:36px;margin:28px 0 12px}
.lh-hero{display:flex;align-items:center;gap:12px}.lh-hero img{width:38%;max-width:220px;margin-left:-8px}.lh-hero p{color:#C3CDD6;margin:12px 0 0}
.lh-tiers{display:flex;gap:6px}.lh-tiers button{flex:1;min-width:0;border:0;background:#171F28;padding:8px 2px;min-height:68px}.lh-tiers b{display:block;font-family:var(--num);font-weight:900;font-size:32px;line-height:.9}.lh-tiers span{font-size:12.5px;color:#A6B2BE}.lh-tiers [aria-pressed=true]{background:#12332A;box-shadow:inset 0 -4px 0 var(--g)}.lh-tiers button:disabled{cursor:default}.lh-tiers button:disabled b{color:#6B7A88}
.lh-note{color:#C3CDD6;font-size:15px;margin:10px 0 14px}
.lh-btn{display:block;width:100%;min-height:56px;border:0;background:var(--g);color:#06130E!important;font-size:18px;font-weight:800;clip-path:polygon(0 0,calc(100% - 16px) 0,100% 16px,100% 100%,0 100%)}.lh-btn:hover{background:#4FE0AC}.lh-btn.second{background:#202B36;color:#F1F4F7!important;font-weight:600}.lh-btn.second:hover{background:#2A3744}
.lh-head{display:flex;justify-content:space-between;align-items:flex-end;margin:28px 0 12px}.lh-head h2{margin:0}.lh-gold{font-family:var(--num);font-weight:900;font-size:34px;line-height:.9;color:var(--gold)}.lh-gold small{font:400 14px Onest,sans-serif;color:#C3CDD6}
.lh-perks{display:grid;gap:6px}.lh-perks button{display:grid;grid-template-columns:1fr auto 62px;align-items:center;gap:12px;border:0;background:#171F28;padding:10px 14px;text-align:left;min-height:60px}.lh-perks button:hover:enabled{background:#202B36}.lh-perks button:disabled{cursor:default}.lh-perks span{font-size:14px;color:#C3CDD6}.lh-perks span b{display:block;font-size:16px;color:#F1F4F7}.lh-perks i{display:flex;gap:2px}.lh-perks em{width:8px;height:14px;background:#2A3744;transform:skewX(-14deg)}.lh-perks em.on{background:var(--g)}.lh-perks strong{font-family:var(--num);font-weight:900;font-size:25px;color:var(--gold);text-align:right;line-height:1}.lh-perks button:disabled strong{color:#8895A1}
.lh-skins{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.lh-skins button{border:0;background:#171F28;padding:8px 2px 10px;display:flex;flex-direction:column;align-items:center;min-width:0}.lh-skins img{width:min(100%,104px)}.lh-skins b{font-size:14.5px}.lh-skins span{font-size:12.5px;color:var(--gold)}.lh-skins [aria-pressed=true]{background:#12332A;box-shadow:inset 0 -4px 0 var(--g)}.lh-skins [aria-pressed=true] span{color:var(--g)}.lh-skins button:disabled{cursor:default}.lh-skins button:disabled span{color:#A6B2BE}
.lh-rules{margin:0;padding-left:20px;display:grid;gap:8px;color:#C3CDD6}.lh-rules b{color:#F1F4F7}
.lh-run{position:fixed;inset:0;z-index:4000;background:#071712;font-family:Onest,system-ui,sans-serif;outline:0;overflow:hidden;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:none}
.lh-run canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
.lh-stick{position:absolute;width:116px;height:116px;transform:translate(-50%,-50%);border-radius:50%;background:rgba(241,244,247,.1);box-shadow:inset 0 0 0 2px rgba(241,244,247,.35);opacity:0;pointer-events:none}.lh-stick i{position:absolute;left:50%;top:50%;width:46px;height:52px;background:rgba(241,244,247,.75);clip-path:${HEX};transform:translate(-50%,-50%)}
.lh-xp{position:absolute;left:0;right:0;top:0;height:calc(8px + env(safe-area-inset-top));background:#05080B;display:flex;align-items:flex-end}.lh-xp i{height:8px;background:var(--gold)}
.lh-hud{position:absolute;left:12px;right:4px;top:calc(12px + env(safe-area-inset-top));display:grid;grid-template-columns:1fr auto 1fr 44px;align-items:center;gap:8px;pointer-events:none;text-shadow:0 1px 4px #000,0 0 2px #000;font-size:14px}.lh-hud strong{font-family:var(--num);font-weight:900;font-size:42px;line-height:1}.lh-hud b{font-family:var(--num);font-weight:900;font-size:27px;line-height:1}.lh-hud .r{text-align:right;line-height:1.1}.lh-hud .r b,.lh-hud .r small{display:block}.lh-hud small{font-size:13px}.gold{color:var(--gold)}.lh-hud button{width:44px;height:44px;border:0;background:rgba(5,8,11,.55);display:grid;place-items:center;pointer-events:auto}
.lh-boss{position:absolute;left:50%;top:calc(66px + env(safe-area-inset-top));transform:translateX(-50%);width:min(88%,520px);text-align:center;pointer-events:none;text-shadow:0 1px 3px #000}.lh-boss i{display:block;height:12px;background:#05080B;padding:2px;margin-top:3px}.lh-boss em{display:block;height:8px;background:#F06B75}
.lh-warn{position:absolute;left:0;right:0;top:24%;margin:0;text-align:center;font-family:var(--num);font-weight:900;font-size:clamp(44px,12vw,76px);line-height:.9;color:#FFB4BB;text-shadow:0 2px 12px #000;pointer-events:none;animation:lhwarn 2.6s both}@keyframes lhwarn{0%,100%{opacity:0}15%,75%{opacity:1}}
.lh-tip,.lh-load{position:absolute;left:0;right:0;bottom:18%;margin:0;text-align:center;font-size:16px;text-shadow:0 1px 4px #000;pointer-events:none}
.lh-over{position:absolute;inset:0;background:rgba(5,8,11,.72);display:grid;place-items:center;padding:14px;overflow:auto;touch-action:pan-y}.lh-pick{width:100%;max-width:440px;display:grid;gap:9px}.lh-pick h2{font-size:60px;text-align:center;margin-bottom:4px}.lh-pick p{margin:0;text-align:center;color:#D5DDE4}
.lh-card{display:flex;align-items:center;gap:12px;border:0;background:#1B252F;min-height:92px;padding:10px 14px 10px 12px;text-align:left}.lh-card:hover{background:#263440}.lh-card i{flex:0 0 56px;height:63px;display:grid;place-items:center;background:#1B5F49;color:#DFFFF3;clip-path:${HEX}}.lh-card.p i{background:#33424F;color:#F1F4F7}.lh-card span{flex:1;font-size:15px;line-height:1.35;color:#D5DDE4}.lh-card span b{display:block;font-size:18px;color:#F1F4F7}.lh-card small{display:block;font-size:13px;color:#A6B2BE}.lh-card em{font-style:normal;font-size:14px;font-weight:700;color:var(--g);white-space:nowrap}.lh-card.top{background:#4A3712}.lh-card.top:hover{background:#5B4416}.lh-card.top i{background:var(--gold);color:#0B0F14}.lh-card.top em{color:var(--gold)}
.lh-have{display:flex;flex-wrap:wrap;gap:5px;justify-content:center;margin:4px 0}.lh-have span{display:flex;align-items:center;gap:3px;background:#12332A;padding:4px 7px;font-size:13px}.lh-have .p{background:#202B36}.lh-have .top{background:var(--gold);color:#0B0F14}
.lh-link{border:0;background:none;min-height:44px;text-decoration:underline;text-underline-offset:3px;font-size:15px}
.lh-pick.end{background:#171F28;padding:20px 16px}.lh-pick .win{color:var(--g)}.lh-pick .lose{color:#F48C95}.lh-pick dl{display:flex;margin:4px 0;text-align:center}.lh-pick dl div{flex:1}.lh-pick dt{font-size:14px;color:#A6B2BE}.lh-pick dd{margin:0;font-family:var(--num);font-weight:900;font-size:38px;line-height:1}
.lh-dealt{display:grid;gap:7px;margin-bottom:6px}.lh-dealt h3{font-size:15px;margin:0;color:#C3CDD6;font-weight:600}.lh-dealt div{display:grid;grid-template-columns:112px 1fr 62px;gap:10px;align-items:center;font-size:14.5px}.lh-dealt i{height:9px;background:#2A3744}.lh-dealt em{display:block;height:9px;background:var(--g)}.lh-dealt b{text-align:right}
@media(min-width:700px){.lh-perks{grid-template-columns:1fr 1fr}.lh-hero{gap:28px}}
@media(prefers-reduced-motion:reduce){.lh-warn{animation-duration:2.6s}}
`;
