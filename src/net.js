/* Запасной путь к данным. У части провайдеров зарубежные серверы обрываются на полпути:
   ответ начинает грузиться и зависает. Сначала идём напрямую (у каждого игрока свой лимит OpenDota),
   а если ответ не пришёл целиком, берём его через наш сервер. */
const ROUTES = [["https://api.opendota.com/api/", "/proxy/od/"], ["https://unpkg.com/", "/proxy/npm/"]];
const real = window.fetch.bind(window);
/* адрес сервера → сколько раз подряд не ответил; помним до закрытия вкладки */
const memory = (from, value) => {
  const key = `dw_net_${from}`;
  try {
    if (value == null) return Number(sessionStorage.getItem(key)) || 0;
    sessionStorage.setItem(key, String(value));
  } catch { /* не критично */ }
  return value || 0;
};

async function direct(url, options) {
  const stop = new AbortController();
  let timer;
  const wait = (ms) => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), ms); };
  try {
    wait(url.includes("/explorer") ? 45000 : 12000);
    const r = await real(url, { ...options, signal: stop.signal });
    const reader = r.body?.getReader(), parts = [];
    // медленная сеть присылает понемногу, оборванная молчит: ждём, только пока что-то приходит
    while (reader) {
      wait(6000);
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
    }
    return new Response([204, 205, 304].includes(r.status) ? null : new Blob(parts), { status: r.status, statusText: r.statusText, headers: r.headers });
  } finally { clearTimeout(timer); }
}

window.fetch = async (input, options) => {
  const url = typeof input === "string" ? input : null;
  const found = url && ROUTES.find(([from]) => url.startsWith(from));
  if (!found || options?.signal) return real(input, options);
  const [from, to] = found, spare = () => real(to + url.slice(from.length), options);
  if (memory(from) >= 2) return spare();
  try {
    const r = await direct(url, options);
    memory(from, 0);
    return r;
  } catch (error) {
    memory(from, memory(from) + 1);
    const r = await spare().catch(() => null);
    // на старом хостинге запасного пути нет: вместо данных придёт 404 или страница сайта
    if (r && r.status !== 404 && /json/.test(r.headers.get("content-type") || "")) return r;
    throw error;
  }
};
