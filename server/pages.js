// Готовый текст страниц для поисковиков: у каждого раздела и героя свой адрес, заголовок и содержание.
// Показываем только то, что есть на самом сайте: те же контрпики, винрейт и предметы.
import { HERO_RU, SECTIONS, SITE, heroSlug, heroTitle, sectionAt } from "../src/routes.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const link = (path, text) => `<a href="${path}">${esc(text)}</a>`;
const heroLink = (h) => link(`/geroi/${heroSlug(h.localized_name)}`, h.localized_name);
const pct = (v) => `${(v * 100).toFixed(1).replace(".", ",")}%`;
const ruName = (h) => (HERO_RU[h.localized_name] ? ` (${HERO_RU[h.localized_name]})` : "");
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const TEXT = {
  "/razbor-matchey": `<p>Вставь ID матча или войди через Steam, и сайт разберёт игру. Реплей качать не нужно.</p>
<h2>Что показывает разбор матча</h2><ul><li>Оценку каждого игрока из 10: сравнение с другими играми на том же герое, участие в убийствах, смерти, варды поддержки.</li><li>Драки на карте по минутам: кто вытащил, кто подвёл, какие кнопки и предметы остались ненажатыми.</li><li>Перевес по золоту и моменты, когда игра перевернулась.</li><li>Разбор пиков: чей состав сильнее и кто взят под контрпик.</li><li>Оценку сборки: что куплено поздно и чего не хватило против этих врагов.</li></ul>
<h2>Где взять ID матча</h2><p>В Dota 2 открой профиль, затем последние матчи: номер стоит в карточке игры. После входа через Steam номер не нужен, матчи появятся сами.</p><p>Подробный разбор доступен, когда обработан реплей. Если он ещё не готов, сайт отправит запрос.</p>`,
  "/oshibki": `<p>Сайт смотрит последние 20 матчей и показывает ошибки, которые повторяются: лишние смерти, драки без тебя, мало крипов, отданные перевесы. К каждой есть короткий урок и номер матча, где она была.</p><h2>Как пользоваться</h2><p>Войди через Steam, выбери одну ошибку и следи за ней в следующих играх. Чинить всё сразу не нужно.</p>`,
  "/moy-geroy": `<p>Выбери героя, и сайт разберёт все твои матчи на нём отдельно по позициям: что чаще связано с поражениями, против кого трудно, какие предметы ты собираешь поздно и как смотришься рядом с игроками своего ранга.</p><p>Оценка по герою считается по той же формуле, что и в разборе одного матча, поэтому их можно сравнивать.</p>`,
  "/pati": `<p>Отчёт по пати показывает, с кем из друзей ты побеждаешь чаще, кто на какой роли полезнее и что исправить каждому. Нужен вход через Steam.</p>`,
  "/profil": `<p>После входа через Steam видны винрейт, последние игры, любимые герои и результаты по дням недели, времени суток, длине игры и составу группы.</p>`,
  "/sravnenie-geroev": `<p>Выбери двух героев и сравни винрейт, характеристики и результат их встреч друг против друга.</p>`,
  "/draft-onlayn": `<p>Подсказки во время выбора героев. Отметь пики вручную или голосом, покажи экран компьютера или наведи камеру телефона. Для каждой позиции сайт подберёт героев по силе, сочетанию с союзниками, ответу на врагов и риску контрпика.</p><h2>После пика</h2><p>Сайт покажет тактику: кто начинает драку, кого бить первым, сроки ключевых предметов и план на случай, если вы давите, отступаете или игра затянулась.</p>`,
  "/draft-5x5": `<p>Составь обе команды и увидишь, на чьей стороне перевес и почему: какие пары героев дали преимущество, где слабое место, кому выгодна долгая игра. Сайт подскажет следующий пик.</p>`,
  "/captains-mode": `<p>Полная последовательность Captain's Mode против компьютера: баны и пики по очереди, с подсказками на каждом ходу или без них.</p>`,
  "/sposobnosti-i-predmety": `<p>Описания способностей героев и предметов Dota 2 на русском и английском: урон, перезарядка, цена, характеристики и поиск по названию.</p>`,
  "/patchi": `<p>Список обновлений Dota 2 с изменениями героев, способностей и предметов. Каждый патч можно раскрыть и найти в нём своего героя.</p>`,
  "/tarify": `<p>Разбор матчей, контрпики, драфт и справочник доступны бесплатно.</p>`,
};

/* stats — из makeStats: base(id), vs(a, b), vsRaw(a, b). */
function rivals(stats, id) {
  if (!stats) return null;
  const rows = stats.ids.filter((x) => x !== id && stats.vsRaw(id, x).games >= 100).map((x) => ({ id: x, edge: stats.vs(id, x), ...stats.vsRaw(id, x) }));
  if (rows.length < 30) return null;
  rows.sort((a, b) => a.edge - b.edge);
  return { hard: rows.slice(0, 8), easy: rows.slice(-8).reverse() };
}
const table = (rows, byId, head) => `<table><thead><tr><th>${head}</th><th>Винрейт в этой паре</th><th>Матчей</th></tr></thead><tbody>${rows.filter((r) => byId.get(r.id)).map((r) => `<tr><td>${heroLink(byId.get(r.id))}</td><td>${pct(r.wins / r.games)}</td><td>${r.games}</td></tr>`).join("")}</tbody></table>`;

function heroPage(h, d) {
  const byId = new Map(d.heroes.map((x) => [x.id, x])), r = rivals(d.stats, h.id), name = esc(h.localized_name);
  const pro = d.pro?.(h.id), games = [1, 2, 3, 4, 5, 6, 7, 8].reduce((t, k) => t + (h[`${k}_pick`] || 0), 0), wins = [1, 2, 3, 4, 5, 6, 7, 8].reduce((t, k) => t + (h[`${k}_win`] || 0), 0);
  let body = games ? `<p>${name}${esc(ruName(h))} побеждает в ${pct(wins / games)} рейтинговых матчей. Посчитано по ${games.toLocaleString("ru-RU")} играм на всех рангах.</p>` : "";
  if (r) {
    body += `<h2>Контрпики ${name}</h2><p>Кем контрить ${name}: против этих героев он выступает хуже обычного. В таблице винрейт самого ${name}.</p>${table(r.hard, byId, "Против кого")}
<h2>Против кого ${name} силён</h2>${table(r.easy, byId, "Против кого")}`;
  }
  const items = (pro?.games >= 5 ? pro.items : []).filter((x) => d.items?.[x.key]?.cost >= 1400 && (d.items[x.key].components?.length || x.key === "blink") && !/^(oblivion_staff|sange|yasha|kaya)$|boots|treads/.test(x.key)).slice(0, 8).sort((a, b) => a.time - b.time);
  if (items.length) body += `<h2>Сборка ${name} у про-игроков</h2><p>По ${pro.games} профессиональным матчам, среднее время покупки.</p><ul>${items.map((x) => `<li>${esc(d.items[x.key].dname)}: ${clock(x.time)}, в ${x.games} из ${pro.games} матчей</li>`).join("")}</ul>`;
  return { body: body + `<p>${link("/kontrpiki", "Контрпики всех героев")}, ${link("/draft-onlayn", "подбор героя во время пика")}, ${link("/razbor-matchey", "разбор твоего матча")}</p>`, full: Boolean(r) };
}
function countersPage(d) {
  const byId = new Map(d.heroes.map((x) => [x.id, x]));
  const rows = d.heroes.map((h) => ({ h, r: rivals(d.stats, h.id) })).filter((x) => x.r);
  return `<p>Кто кого обыгрывает в свежих рейтинговых матчах${d.stats ? `: посчитано ${d.stats.matches.toLocaleString("ru-RU")} игр` : ""}. Случайные пары с малым числом встреч не учитываются. Нажми на героя, чтобы увидеть полный список и проценты.</p>
${rows.length ? `<table><thead><tr><th>Герой</th><th>Контрпики</th><th>Удобные соперники</th></tr></thead><tbody>${rows.map(({ h, r }) => `<tr><td>${heroLink(h)}${esc(ruName(h))}</td><td>${r.hard.slice(0, 5).map((x) => esc(byId.get(x.id)?.localized_name)).join(", ")}</td><td>${r.easy.slice(0, 5).map((x) => esc(byId.get(x.id)?.localized_name)).join(", ")}</td></tr>`).join("")}</tbody></table>` : ""}`;
}
function topPage(d) {
  const all = d.heroes.map((h) => { const g = [1, 2, 3, 4, 5, 6, 7, 8].reduce((t, k) => t + (h[`${k}_pick`] || 0), 0), w = [1, 2, 3, 4, 5, 6, 7, 8].reduce((t, k) => t + (h[`${k}_win`] || 0), 0); return { h, g, r: g ? w / g : 0 }; });
  const mid = all.map((x) => x.g).sort((a, b) => a - b)[Math.floor(all.length / 4)] || 0;
  const best = all.filter((x) => x.g >= Math.max(1, mid)).sort((a, b) => b.r - a.r).slice(0, 20);
  return `<p>Герои с лучшим винрейтом в рейтинговых матчах. На сайте список делится по ролям и рангам, отдельно показаны частые баны профессиональной сцены.</p>${best.length ? `<ol>${best.map((x) => `<li>${heroLink(x.h)}: ${pct(x.r)}</li>`).join("")}</ol>` : ""}`;
}

/* template — собранный index.html. Возвращает null, если такого адреса нет. */
export function renderPage(template, pathname, d) {
  const at = sectionAt(pathname);
  if (!at) return null;
  const { section, slug } = at;
  if (section.path === "/") return { html: template.replace("</main>", `${menu()}</main>`), full: true };
  let { title, desc } = section, h1 = section.title, path = section.path, body, full = true;
  if (slug) {
    const h = d.heroes.find((x) => heroSlug(x.localized_name) === slug);
    if (!h) { if (d.heroes.length) return null; body = `<p>${esc(desc)}</p>`; full = false; } else {
      ({ title, desc } = heroTitle(h.localized_name)); h1 = title; ({ body, full } = heroPage(h, d));
    }
    path = `/geroi/${slug}`;
  } else if (path === "/kontrpiki") { body = countersPage(d); full = Boolean(d.stats); }
  else if (path === "/geroi") { body = `<p>${esc(desc)}</p><ul>${[...d.heroes].sort((a, b) => a.localized_name.localeCompare(b.localized_name)).map((h) => `<li>${heroLink(h)}${esc(ruName(h))}</li>`).join("")}</ul>`; full = d.heroes.length > 0; }
  else if (path === "/top-geroev") { body = topPage(d); full = d.heroes.length > 0; }
  else body = TEXT[path] || `<p>${esc(desc)}</p>`;
  const url = SITE + path, swap = (html, re, value) => html.replace(re, () => value);
  let html = swap(template, /<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  html = swap(html, /<meta\s+name="description"[\s\S]*?\/>/, `<meta name="description" content="${esc(desc)}" />`);
  html = swap(html, /<meta\s+property="og:title"[\s\S]*?\/>/, `<meta property="og:title" content="${esc(title)}" />`);
  html = swap(html, /<meta\s+property="og:description"[\s\S]*?\/>/, `<meta property="og:description" content="${esc(desc)}" />`);
  html = swap(html, /<meta\s+property="og:url"[\s\S]*?\/>/, `<meta property="og:url" content="${url}" />`);
  html = swap(html, /<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}" />`);
  if (section.hidden) html = swap(html, /<meta\s+name="robots"[^>]*>/, `<meta name="robots" content="noindex" />`);
  const crumbs = [["DraftHex", `${SITE}/`], ...(slug ? [["Герои", `${SITE}/geroi`]] : []), [h1.split(":")[0], url]];
  html = swap(html, /<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) }).replace(/</g, "\\u003c")}</script>`);
  html = swap(html, /<main>[\s\S]*?<\/main>/, `<main><h1>${esc(h1)}</h1>${body}${menu()}</main>`);
  return { html, full };
}
const menu = () => `<nav><h2>Разделы сайта</h2><ul>${SECTIONS.filter((s) => !s.hidden).map((s) => `<li>${link(s.path, s.name || "Главная")}</li>`).join("")}</ul></nav>`;

export function sitemap(heroes) {
  const urls = [...SECTIONS.filter((s) => !s.hidden).map((s) => [s.path, s.path === "/" || s.path === "/kontrpiki" ? "1.0" : "0.8"]), ...heroes.map((h) => [`/geroi/${heroSlug(h.localized_name)}`, "0.7"])];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([p, w]) => `  <url><loc>${SITE}${p}</loc><changefreq>daily</changefreq><priority>${w}</priority></url>`).join("\n")}\n</urlset>\n`;
}
