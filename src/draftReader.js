/* Узнаёт героев по верхней панели Доты: на снимке экрана или в кадре с камеры телефона.
   Модуль работает только с пикселями { data, width, height } и ничего никуда не отправляет.

   Панель стоит по центру и растёт вместе с высотой экрана, поэтому все размеры заданы
   в долях высоты и отсчитываются от середины. */

const SLOT_W = 0.0931;
const SLOT_H = 0.05;
const SLOT_TOP = 0.0111;
const PITCH = 0.1144;
const LEFT_FIRST = -0.6877; // левый край первого слота Radiant
const RIGHT_FIRST = 0.1345; // левый край первого слота Dire
export const BAR_HALF = 0.7; // половина ширины панели
export const BAR_BOTTOM = 0.064;

/* Игра показывает портрет увеличенным примерно в 1,2 раза, со срезанными краями. */
const ART = { x: 22 / 256, y: 12 / 144, w: 218 / 256, h: 120 / 144 };

const COARSE = [16, 9];
const FINE = [32, 18];

/* Уменьшает участок до маленькой цветной картинки и выравнивает яркость и контраст. */
function patch(px, x, y, w, h, [cols, rows]) {
  const out = new Float32Array(cols * rows * 3);
  const { data, width, height } = px;
  for (let r = 0; r < rows; r += 1) {
    const y0 = Math.max(0, Math.floor(y + (r * h) / rows));
    const y1 = Math.min(height, Math.max(y0 + 1, Math.floor(y + ((r + 1) * h) / rows)));
    for (let c = 0; c < cols; c += 1) {
      const x0 = Math.max(0, Math.floor(x + (c * w) / cols));
      const x1 = Math.min(width, Math.max(x0 + 1, Math.floor(x + ((c + 1) * w) / cols)));
      // на больших кадрах хватает каждого второго пикселя
      const sx = x1 - x0 > 6 ? 2 : 1;
      const sy = y1 - y0 > 6 ? 2 : 1;
      let red = 0, green = 0, blue = 0, n = 0;
      for (let yy = y0; yy < y1; yy += sy) {
        for (let xx = x0; xx < x1; xx += sx) {
          const i = (yy * width + xx) * 4;
          red += data[i]; green += data[i + 1]; blue += data[i + 2]; n += 1;
        }
      }
      const o = (r * cols + c) * 3;
      if (n) { out[o] = red / n; out[o + 1] = green / n; out[o + 2] = blue / n; }
    }
  }
  let spread = 0;
  for (let ch = 0; ch < 3; ch += 1) {
    let mean = 0;
    for (let i = ch; i < out.length; i += 3) mean += out[i];
    mean /= out.length / 3;
    for (let i = ch; i < out.length; i += 3) { out[i] -= mean; spread += out[i] * out[i]; }
  }
  const norm = Math.sqrt(spread) || 1;
  for (let i = 0; i < out.length; i += 1) out[i] /= norm;
  out.contrast = Math.sqrt(spread / out.length);
  return out;
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i += 1) s += a[i] * b[i];
  return s;
}

/* portraits: [{ id, pixels }] — обычные портреты героев 16:9. */
export function buildReader(portraits) {
  return portraits.map(({ id, pixels }) => {
    const { width: w, height: h } = pixels;
    const box = [ART.x * w, ART.y * h, ART.w * w, ART.h * h];
    return { id, coarse: patch(pixels, ...box, COARSE), fine: patch(pixels, ...box, FINE) };
  });
}

/* Прямоугольники десяти слотов: пять слева, пять справа. */
export function slotRects(centerX, top, unit) {
  const rects = [];
  [LEFT_FIRST, RIGHT_FIRST].forEach((first) => {
    for (let i = 0; i < 5; i += 1) {
      rects.push({ x: centerX + (first + i * PITCH) * unit, y: top + SLOT_TOP * unit, w: SLOT_W * unit, h: SLOT_H * unit });
    }
  });
  return rects;
}

/* Насколько можно ошибиться с положением: экран читается точно, камеру держат рукой. */
const SEARCH = {
  screen: { scale: [0.94, 1, 1.06], dx: [-0.06, 0, 0.06], dy: [-0.08, 0, 0.08], score: 0.55, margin: 0.1, contrast: 14 },
  camera: { scale: [0.86, 0.93, 1, 1.07, 1.14], dx: [-0.24, -0.16, -0.08, 0, 0.08, 0.16, 0.24], dy: [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3], score: 0.6, margin: 0.13, contrast: 10 },
};

function readSlot(px, rect, reader, cfg) {
  const middle = patch(px, rect.x, rect.y, rect.w, rect.h, COARSE);
  if (middle.contrast < cfg.contrast) return { id: null, empty: true, score: 0 };

  const best = new Map();
  cfg.scale.forEach((k) => cfg.dx.forEach((dx) => cfg.dy.forEach((dy) => {
    const w = rect.w * k, h = rect.h * k;
    const x = rect.x + (rect.w - w) / 2 + dx * rect.w;
    const y = rect.y + (rect.h - h) / 2 + dy * rect.h;
    if (x < -w * 0.1 || y < -h * 0.25) return;
    const p = patch(px, x, y, w, h, COARSE);
    reader.forEach((t) => {
      const s = dot(p, t.coarse);
      const old = best.get(t);
      if (!old || s > old.s) best.set(t, { s, x, y, w, h });
    });
  })));

  const top = [...best.entries()].sort((a, b) => b[1].s - a[1].s).slice(0, 6);
  const ranked = top.map(([t, b]) => {
    let score = -1;
    [0.97, 1, 1.03].forEach((k) => [-0.03, 0, 0.03].forEach((dx) => [-0.05, 0, 0.05].forEach((dy) => {
      const w = b.w * k, h = b.h * k;
      score = Math.max(score, dot(patch(px, b.x + (b.w - w) / 2 + dx * w, b.y + (b.h - h) / 2 + dy * h, w, h, FINE), t.fine));
    })));
    return { id: t.id, score };
  }).sort((a, b) => b.score - a.score);

  const margin = ranked[0].score - (ranked[1]?.score ?? 0);
  const sure = ranked[0].score >= cfg.score && margin >= cfg.margin;
  return { id: sure ? ranked[0].id : null, guess: ranked[0].id, score: ranked[0].score, margin };
}

/* mode: "screen" или "camera". Возвращает десять слотов слева направо. */
export function readBar(px, reader, { centerX, top, unit, mode }) {
  const slots = slotRects(centerX, top, unit).map((rect) => readSlot(px, rect, reader, SEARCH[mode]));
  // один герой не может стоять в двух слотах: оставляем более уверенный
  slots.forEach((slot, i) => {
    if (slot.id != null && slots.some((other, k) => k !== i && other.id === slot.id && other.score > slot.score)) slot.id = null;
  });
  return slots;
}

/* Герой засчитывается, когда его увидели в одном слоте несколько раз подряд. */
export function createVotes(need) {
  let seen = Array(10).fill(null);
  return (slots) => {
    seen = slots.map((slot, i) => {
      if (slot.id == null) return slot.empty ? null : seen[i] && { ...seen[i], n: Math.max(0, seen[i].n - 0.5) };
      return seen[i]?.id === slot.id ? { id: slot.id, n: seen[i].n + 1 } : { id: slot.id, n: 1 };
    });
    return seen.map((s) => (s && s.n >= need ? s.id : null));
  };
}
