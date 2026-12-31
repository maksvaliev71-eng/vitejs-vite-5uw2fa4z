/* Адреса разделов. Ими пользуются и сайт, и сервер, который отдаёт поисковикам готовый текст страницы. */
export const SITE = "https://www.draft-hex-dota.ru";
export const SECTIONS = [
  { path: "/", tab: "home", title: "DraftHex: разбор матчей, контрпики и драфт Dota 2", desc: "Разбор матчей Dota 2 по шагам: драки на карте, ошибки, оценки игроков из 10 и анализ пиков. Контрпики, подбор героя, драфт 5×5 и статистика героев по рангам." },
  { path: "/razbor-matchey", tab: "matches", name: "Разбор матча", title: "Разбор матча Dota 2 по ID: ошибки, драки и оценка игроков", desc: "Бесплатный анализ матча Доты 2 по ID или через Steam: кто вытащил и кто проиграл игру, драки на карте, ошибки, сборка и оценка каждого игрока из 10." },
  { path: "/oshibki", tab: "habits", name: "Мои ошибки", title: "Мои ошибки в Dota 2: анализ последних 20 матчей", desc: "Почему ты проигрываешь в Доте 2: сайт проверяет последние 20 матчей, находит повторяющиеся ошибки и даёт короткий урок по каждой." },
  { path: "/moy-geroy", tab: "myhero", name: "Мои игры на герое", title: "Анализ своих игр на герое Dota 2: винрейт, ошибки, сборки", desc: "Все твои матчи на одном герое Доты 2: оценка игры, ошибки, сборки, трудные враги и сравнение с игроками твоего ранга." },
  { path: "/pati", tab: "party", name: "Отчёт по пати", title: "Статистика пати в Dota 2: с кем из друзей ты побеждаешь", desc: "Винрейт с друзьями в Доте 2, роли и ошибки каждого в пати. Сайт показывает, с кем играть выгоднее и что исправить." },
  { path: "/profil", tab: "profile", name: "Статистика игрока", title: "Статистика игрока Dota 2 по Steam: винрейт, герои, матчи", desc: "Профиль игрока Доты 2: винрейт, любимые герои, результаты по дням, времени суток и длине игры. Вход через Steam." },
  { path: "/kontrpiki", tab: "table", name: "Контрпики", title: "Контрпики Dota 2: таблица контрпиков всех героев", desc: "Кем контрить любого героя Доты 2: таблица контрпиков по свежим рейтинговым матчам, с преимуществом в процентах и числом игр." },
  { path: "/geroi", tab: "card", name: "Герои", title: "Герои Dota 2: винрейт, контрпики и сборки каждого героя", desc: "Все герои Доты 2: винрейт по рангам, контрпики, удобные соперники, популярные предметы и как играют про." },
  { path: "/top-geroev", tab: "roles", name: "Топ героев", title: "Лучшие герои Dota 2 сейчас: топ по ролям и рангам", desc: "Кого брать в Доте 2 на текущем патче: герои с лучшим винрейтом для керри, мида, оффлейна и поддержки по рангам, плюс частые баны про-сцены." },
  { path: "/sravnenie-geroev", tab: "compare", name: "Сравнение героев", title: "Сравнение героев Dota 2: кто сильнее в паре", desc: "Сравни двух героев Доты 2: винрейт, характеристики и результат личных встреч." },
  { path: "/draft-onlayn", tab: "live", name: "Подбор героя", title: "Подбор героя Dota 2 во время пика: кого взять против врагов", desc: "Помощник пика Доты 2: отметь героев вручную, голосом, с экрана или камерой телефона, и сайт подскажет, кого взять на твою позицию и как играть." },
  { path: "/draft-5x5", tab: "draft", name: "Драфт 5×5", title: "Драфт Dota 2 5×5: калькулятор пиков и шанс на победу", desc: "Собери обе команды и узнай, чей драфт сильнее: шанс на победу, удачные пары, слабые места состава и план на игру." },
  { path: "/captains-mode", tab: "captains", name: "Тренажёр драфта", title: "Тренажёр Captain's Mode Dota 2: пики и баны онлайн", desc: "Потренируй пики и баны Captain's Mode против компьютера: полная последовательность Доты 2 с подсказками на каждом ходу." },
  { path: "/sposobnosti-i-predmety", tab: "reference", name: "Способности и предметы", title: "Способности и предметы Dota 2: описания на русском", desc: "Справочник Доты 2: способности героев и предметы с описаниями на русском, ценой и характеристиками." },
  { path: "/patchi", tab: "patches", name: "Патчи", title: "Патчи Dota 2: что изменилось у героев и предметов", desc: "История обновлений Доты 2 на русском: изменения героев, способностей и предметов в каждом патче." },
  /* Пробная игра: открывается только по прямому адресу, в меню и поиске её пока нет. */
  { path: "/bitva-za-soty", tab: "hexgame", hidden: true, title: "Битва за соты: игра DraftHex", desc: "Пошаговая игра пять на пять: три линии, крипы, башни и трон. Против компьютера, прямо в браузере." },
  { path: "/poslednyaya-sota", tab: "lasthex", hidden: true, title: "Последняя сота: игра DraftHex", desc: "Забег на выживание: веди героя, выбирай усиления и победи Каменного владыку. Прямо в браузере, на телефоне и компьютере." },
  { path: "/tarify", tab: "pricing", name: "Тарифы", title: "Тарифы DraftHex", desc: "Что доступно на DraftHex бесплатно и что появится в подписке." },
];

/* Как героев называют и ищут по-русски. */
export const HERO_RU = {
  "Anti-Mage": "Антимаг", Axe: "Акс", Bane: "Бейн", Bloodseeker: "Бладсикер", "Crystal Maiden": "Кристалка", "Drow Ranger": "Дровка", Earthshaker: "Шейкер", Juggernaut: "Джаггернаут", Mirana: "Мирана", Morphling: "Морф",
  "Shadow Fiend": "СФ, Шадоу Финд", "Phantom Lancer": "Фантом Лансер", Puck: "Пак", Pudge: "Пудж", Razor: "Разор", "Sand King": "Санд Кинг", "Storm Spirit": "Шторм", Sven: "Свен", Tiny: "Тини", "Vengeful Spirit": "Венга", Windranger: "Виндрейнджер", Zeus: "Зевс",
  Kunkka: "Кункка", Lina: "Лина", Lion: "Лион", "Shadow Shaman": "Шадоу Шаман", Slardar: "Слардар", Tidehunter: "Тайдхантер", "Witch Doctor": "Вич Доктор", Lich: "Лич", Riki: "Рики", Enigma: "Энигма", Tinker: "Тинкер", Sniper: "Снайпер", Necrophos: "Некрофос", Warlock: "Варлок",
  Beastmaster: "Бистмастер", "Queen of Pain": "Квопа", Venomancer: "Веномансер", "Faceless Void": "Войд", "Wraith King": "Врейс Кинг", "Death Prophet": "Дес Профет", "Phantom Assassin": "Фантомка", Pugna: "Пугна", "Templar Assassin": "Темпларка", Viper: "Вайпер", Luna: "Луна",
  "Dragon Knight": "Драгон Найт", Dazzle: "Даззл", Clockwerk: "Клокверк", Leshrac: "Лешрак", "Nature's Prophet": "Фурион", Lifestealer: "Лайфстилер, Гуля", "Dark Seer": "Дарк Сир", Clinkz: "Клинкз", Omniknight: "Омник", Enchantress: "Энчантресс", Huskar: "Хускар",
  "Night Stalker": "Найт Сталкер", Broodmother: "Бруда", "Bounty Hunter": "Баунти Хантер", Weaver: "Вивер", Jakiro: "Джакиро", Batrider: "Батрайдер", Chen: "Чен", Spectre: "Спектра", "Ancient Apparition": "Аппарат", Doom: "Дум", Ursa: "Урса", "Spirit Breaker": "Бара",
  Gyrocopter: "Гирокоптер", Alchemist: "Алхимик", Invoker: "Инвокер", Silencer: "Сайленсер", "Outworld Destroyer": "ОД", "Outworld Devourer": "ОД", Lycan: "Ликан", Brewmaster: "Брюмастер", "Shadow Demon": "Шадоу Демон", "Lone Druid": "Лон Друид", "Chaos Knight": "Хаос Найт", Meepo: "Мипо",
  "Treant Protector": "Трент", "Ogre Magi": "Огр Маг", Undying: "Андаинг", Rubick: "Рубик", Disruptor: "Дизраптор", "Nyx Assassin": "Никс", "Naga Siren": "Нага", "Keeper of the Light": "Котл", Io: "Висп", Visage: "Визаж", Slark: "Сларк", Medusa: "Медуза", "Troll Warlord": "Тролль",
  "Centaur Warrunner": "Кентавр", Magnus: "Магнус", Timbersaw: "Тимберсо", Bristleback: "Бристлбек", Tusk: "Таск", "Skywrath Mage": "Скаймаг", Abaddon: "Абаддон", "Elder Titan": "Элдер Титан", "Legion Commander": "Легионка", Techies: "Минёр", "Ember Spirit": "Эмбер", "Earth Spirit": "Земеля",
  Underlord: "Андерлорд", Terrorblade: "Террорблейд", Phoenix: "Феникс", Oracle: "Оракл", "Winter Wyvern": "Виверна", "Arc Warden": "Арк Варден", "Monkey King": "Манки Кинг", "Dark Willow": "Дарк Виллоу", Pangolier: "Панголин", Grimstroke: "Гримстроук", Hoodwink: "Худвинк", "Void Spirit": "Войд Спирит",
  Snapfire: "Снапфаер, Бабка", Mars: "Марс", Ringmaster: "Рингмастер", "Ring Master": "Рингмастер", Dawnbreaker: "Давнбрейкер", Marci: "Марси", "Primal Beast": "Праймал Бист", Muerta: "Муэрта", Kez: "Кез", Largo: "Ларго",
};
export const heroSlug = (name) => String(name || "").toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const heroTitle = (name) => { const ru = HERO_RU[name]?.split(",")[0]; return { title: `${name}${ru ? ` (${ru})` : ""}: контрпики, сборка и винрейт в Dota 2`, desc: `Кем контрить ${name}${HERO_RU[name] ? ` (${HERO_RU[name]})` : ""} в Доте 2, против кого герой силён, винрейт и какие предметы собирают. Данные по свежим матчам.` }; };

export function sectionAt(pathname) {
  const path = String(pathname || "/").replace(/\/+$/, "") || "/";
  const hero = path.match(/^\/geroi\/([a-z0-9-]+)$/);
  if (hero) return { section: SECTIONS.find((s) => s.path === "/geroi"), slug: hero[1] };
  const section = SECTIONS.find((s) => s.path === path);
  return section ? { section, slug: null } : null;
}
export const pathOf = (tab) => SECTIONS.find((s) => s.tab === tab)?.path || null;
