import { useEffect, useRef, useState } from "react";
import { BAR_BOTTOM, BAR_HALF, buildReader, createVotes, readBar } from "./draftReader.js";

/* Ширина кадра камеры соответствует этой доле высоты экрана Доты: панель и немного запаса. */
export const CAMERA_SPAN = 1.52;
/* Где в кадре камеры лежит верх экрана: чуть выше середины, под рамкой-подсказкой. */
export const CAMERA_TOP = 0.42;

let readerPromise = null;

async function portraitPixels(hero) {
  const file = String(hero.name).replace("npc_dota_hero_", "");
  // картинки идут через наш адрес: сервер Steam не даёт сайтам читать пиксели напрямую
  const r = await fetch(`/steam/heroes/${file}.png`);
  if (!r.ok) throw new Error("portrait");
  const bitmap = await createImageBitmap(await r.blob());
  const canvas = document.createElement("canvas");
  canvas.width = 128; canvas.height = 72;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, 128, 72);
  bitmap.close?.();
  return ctx.getImageData(0, 0, 128, 72);
}

export function loadReader(heroes) {
  if (readerPromise) return readerPromise;
  readerPromise = (async () => {
    const done = [];
    const queue = [...heroes];
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (queue.length) {
        const hero = queue.shift();
        try { done.push({ id: hero.id, pixels: await portraitPixels(hero) }); } catch { /* без одного портрета обойдёмся */ }
      }
    }));
    if (done.length < heroes.length * 0.8) throw new Error("portraits");
    return buildReader(done);
  })();
  readerPromise.catch(() => { readerPromise = null; });
  return readerPromise;
}

export const canReadScreen = () => Boolean(navigator.mediaDevices?.getDisplayMedia);
export const canUseCamera = () => Boolean(navigator.mediaDevices?.getUserMedia) && window.matchMedia?.("(pointer: coarse)").matches;

/* onSlots получает десять значений: герой или null, слева направо. */
export function useDraftReader(heroes, onSlots) {
  const [state, setState] = useState({ mode: null, status: "off", unsure: 0, seen: 0 });
  const [stream, setStream] = useState(null);
  const callback = useRef(onSlots);
  callback.current = onSlots;
  const run = useRef(0);
  const streamRef = useRef(null);

  function stop(message) {
    run.current += 1;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setStream(null);
    setState({ mode: null, status: "off", unsure: 0, seen: 0, message });
  }

  async function start(mode) {
    const id = run.current + 1;
    run.current = id;
    let media;
    try {
      // запрос разрешения должен идти сразу после нажатия, поэтому портреты грузим потом
      media = mode === "screen"
        ? await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false })
        : await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    } catch (e) {
      if (run.current === id) setState({ mode: null, status: "off", unsure: 0, seen: 0, message: e?.name === "NotAllowedError" ? (mode === "screen" ? "Показ экрана не разрешён." : "Разреши сайту доступ к камере.") : "Не получилось открыть изображение." });
      return;
    }
    if (run.current !== id) { media.getTracks().forEach((t) => t.stop()); return; }
    streamRef.current = media;
    setStream(media);
    setState({ mode, status: "loading", unsure: 0, seen: 0 });
    media.getVideoTracks()[0].addEventListener("ended", () => { if (run.current === id) stop(); });

    let reader;
    try {
      reader = await loadReader(heroes);
    } catch {
      if (run.current === id) stop("Портреты героев не загрузились. Проверь интернет и включи ещё раз.");
      return;
    }
    if (run.current !== id) return;

    const video = document.createElement("video");
    video.srcObject = media; video.muted = true; video.playsInline = true;
    await video.play().catch(() => {});
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const vote = createVotes(mode === "screen" ? 2 : 3);

    const tick = () => {
      if (run.current !== id) return;
      const w = video.videoWidth, h = video.videoHeight;
      if (w && h) {
        let geometry;
        if (mode === "screen") {
          // читаем только верхнюю полосу: остальной экран сайту не нужен
          canvas.width = w; canvas.height = Math.ceil(h * (BAR_BOTTOM + 0.015));
          ctx.drawImage(video, 0, 0);
          geometry = { centerX: w / 2, top: 0, unit: h, mode };
        } else {
          const unit = w / CAMERA_SPAN;
          const from = Math.floor(h * CAMERA_TOP - unit * 0.03);
          canvas.width = w; canvas.height = Math.ceil(unit * (BAR_BOTTOM + 0.06));
          ctx.drawImage(video, 0, -from);
          geometry = { centerX: w / 2, top: h * CAMERA_TOP - from, unit, mode };
        }
        const slots = readBar(ctx.getImageData(0, 0, canvas.width, canvas.height), reader, geometry);
        const stable = vote(slots);
        const seen = stable.filter(Boolean).length;
        setState((s) => (s.mode === mode ? { mode, status: "on", seen, unsure: slots.filter((x) => !x.empty && x.id == null).length } : s));
        if (seen) callback.current(stable);
      }
      setTimeout(tick, mode === "screen" ? 700 : 450);
    };
    tick();
  }

  useEffect(() => () => { run.current += 1; streamRef.current?.getTracks().forEach((t) => t.stop()); }, []);
  return { ...state, stream, start, stop };
}
export { BAR_HALF };
