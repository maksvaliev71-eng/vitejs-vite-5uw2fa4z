import { memo } from "react";
import { CELLS, LAND, NEAR, sideOf } from "./engine.js";
/* Рисунок поля: соты, река, лес, башни, крипы. */
export const BW = 390, BH = 470, R = 25.2, SX = R * Math.sqrt(3), SY = R * 1.5 * 0.86;
export const posX = (c) => 195 + (CELLS[c].x - 4) * SX, posY = (c) => 50 + CELLS[c].j * SY + (LAND[c] === "river" ? 3 : 0);
const PAL = { g: [[4, 22, 17], [12, 74, 56], [32, 169, 120], [86, 232, 180], [206, 255, 234]], r: [[28, 6, 10], [92, 22, 34], [196, 62, 76], [250, 140, 146], [255, 226, 226]], b: [[10, 14, 19], [30, 42, 53], [62, 82, 99], [122, 146, 166], [200, 216, 228]] };
const AT = [0, 0.3, 0.6, 0.85, 1];
export const col = (v, p) => { const i = v <= 0.3 ? 1 : v <= 0.6 ? 2 : v <= 0.85 ? 3 : 4, t = Math.min(1, (v - AT[i - 1]) / (AT[i] - AT[i - 1])), a = PAL[p][i - 1], b = PAL[p][i]; return `rgb(${a.map((x, k) => Math.round(x + (b[k] - x) * t)).join()})`; };
const hex = (x, y, r) => [[0, -1], [0.866, -0.5], [0.866, 0.5], [0, 1], [-0.866, 0.5], [-0.866, -0.5]].map(([a, b]) => [x + a * r, y + b * r * 0.86]);
const pts = (a) => a.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
const Crystal = ({ x, y, h, w, p, v = 0.8 }) => <><polygon points={pts([[x - w, y - w * 0.4], [x, y - h], [x, y + w * 0.3]])} fill={col(v, p)} /><polygon points={pts([[x + w, y - w * 0.4], [x, y - h], [x, y + w * 0.3]])} fill={col(v - 0.32, p)} /></>;
export const Ground = memo(function Ground() {
  return (
    <svg className="bz-ground" viewBox={`0 0 ${BW} ${BH}`} aria-hidden="true">
      {CELLS.map(({ c, i, j }) => {
        const x = posX(c), y = posY(c), side = sideOf(c), kind = LAND[c], n = ((i * 7 + j * 5) % 5) * 0.02, river = kind === "river";
        const top = river ? ["#1C6E8C", "#2384A6", "#1F789A"][(i + j) % 3] : col((kind === "lane" ? 0.54 : 0.28) + n, side), t = hex(x, y, R - 1.4), low = [t[1], t[2], t[3], t[4], t[5]];
        return (
          <g key={c}>
            <polygon points={`${pts([...low].reverse())} ${pts(low.map(([a, b]) => [a, b + 11]))}`} fill={river ? "#0F3C4D" : col(0.2, side)} />
            <polygon points={pts(t)} fill={top} stroke={river ? "#fff" : side === "g" ? "#6BF0BE" : "#FF9AA3"} strokeOpacity=".2" strokeWidth="1.2" />
            {kind === "wood" && [[-8, 3, 15], [7, 4, 19], [0, 9, 11]].map(([a, b, h]) => <Crystal key={a} x={x + a} y={y + b} h={h} w={5} p={side} v={0.52} />)}
          </g>
        );
      })}
    </svg>
  );
});
export function Tower({ p, throne }) {
  return throne ? (
    <svg viewBox="-32 -62 64 80" aria-hidden="true"><ellipse cy="5" rx="25" ry="11" opacity=".45" /><Crystal x={-13} y={3} h={30} w={9} p={p} v={0.55} /><Crystal x={13} y={3} h={32} w={9} p={p} v={0.55} /><Crystal x={0} y={8} h={62} w={15} p={p} v={0.98} /></svg>
  ) : (
    <svg viewBox="-32 -62 64 80" aria-hidden="true"><ellipse cy="5" rx="16" ry="8" opacity=".45" /><polygon points="-12,3 -7,-30 0,-30 0,9" fill={col(0.62, "b")} /><polygon points="12,3 7,-30 0,-30 0,9" fill={col(0.38, "b")} /><Crystal x={0} y={-30} h={24} w={10} p={p} v={0.92} /></svg>
  );
}
export const Creeps = ({ p }) => <svg viewBox="-32 -62 64 80" aria-hidden="true"><ellipse cy="6" rx="17" ry="8" opacity=".35" />{[[-10, 3], [10, 2], [0, 10]].map(([a, b]) => <g key={a}><Crystal x={a} y={b} h={21} w={6.5} p={p} v={0.95} /><circle cx={a - 2} cy={b - 7} r="1.3" fill="#0B0F14" /><circle cx={a + 2} cy={b - 7} r="1.3" fill="#0B0F14" /></g>)}</svg>;
export const SKILL_ICON = {
  dash: "M6 12l12 12L6 36M22 12l12 12-12 12", whirl: "M24 8a16 16 0 1 1-15 11M9 8v11h11", execute: "M10 38 34 14l6-7 1 8-6 6L15 43M12 31l8 8", bolt: "M27 4 12 27h11l-4 17 17-25H25z", blink: "M6 34c4-20 28-24 34-10M40 10v14H26", storm: "M14 30a9 9 0 0 1 1-18 11 11 0 0 1 21 3 8 8 0 0 1-2 15M25 22l-6 11h9l-5 11",
  ram: "M6 24h24M22 14l10 10-10 10M40 10v28", skin: "M24 5l15 6v12c0 10-6 17-15 20C15 40 9 33 9 23V11z", quake: "M4 30h9l5-14 7 22 6-16 4 8h9", hook: "M24 4v22a10 10 0 1 1-18 6M24 4h10", ambush: "M4 24c10-16 30-16 40 0-10 16-30 16-40 0zM8 40 40 8", net: "M8 8h32v32H8zM8 19h32M8 29h32M19 8v32M29 8v32",
  heal: "M24 8v32M8 24h32", ward: "M24 5l15 6v12c0 10-6 17-15 20C15 40 9 33 9 23V11zM24 15v16M16 23h16", spring: "M24 6c8 10 12 16 12 22a12 12 0 0 1-24 0c0-6 4-12 12-22z",
};
export const ITEM_ICON = { blade: SKILL_ICON.execute, shield: SKILL_ICON.skin, boots: "M16 6v22l-6 8v5h30v-6l-14-7V6z", charm: "M24 5 40 24 24 43 8 24zM24 5v38M8 24h32", crown: "M7 37 5 14l11 9 8-14 8 14 11-9-2 23z" };
export const Icon = ({ d, size = 26 }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
export { NEAR };
