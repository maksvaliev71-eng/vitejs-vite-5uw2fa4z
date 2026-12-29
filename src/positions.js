/* Общий расчёт позиций: им пользуются и сайт, и сервер с базой матчей. */

/* Позиции 1–5. Свежие матчи приходят с готовой оценкой OpenDota (position_est). Для
   остальных повторяем тот же расчёт: трое с лучшим ранним фармом коры, двое поддержка,
   дальше роль уточняет линия. */
export function positionsFrom(match, usualOf = () => ({})) {
  const players = match.players || [];
  const result = players.map(() => null);
  const early = (list, p, fallback) => {
    if (!Array.isArray(list) || list.length < 11) return fallback;
    const part = list.slice(10, 13);
    return part.reduce((a, b) => a + b, 0) / part.length;
  };
  [true, false].forEach((radiant) => {
    const team = players.map((p, i) => ({ p, i })).filter(({ p }) => (p.player_slot < 128) === radiant);
    const given = team.map(({ p }) => p.position_est);
    if (team.length === 5 && new Set(given.filter((v) => v >= 1 && v <= 5)).size === 5) {
      team.forEach(({ p, i }) => { result[i] = p.position_est; });
      return;
    }
    const rows = team.map(({ p, i }) => ({
      p, i,
      gold: early(p.gold_t, p, p.gold_per_min || 0),
      lh: early(p.lh_t, p, p.last_hits || 0),
      wards: (p.purchase_log || []).filter((e) => (e.key === "ward_observer" || e.key === "ward_sentry") && e.time <= 720).length,
      rank: 0,
    }));
    ["gold", "lh"].forEach((key) => {
      const sorted = [...rows].sort((a, b) => b[key] - a[key]);
      rows.forEach((r) => { r.rank += sorted.indexOf(r); });
    });
    rows.sort((a, b) => a.rank - b.rank || a.wards - b.wards);
    const usual = team.some(({ p }) => p.lane_role) ? {} : usualOf(team.map(({ p }) => p.hero_id));
    const assign = (group, wanted, prefer) => {
      const free = [...wanted];
      const rest = group.filter((r) => {
        const want = prefer(r.p.lane_role) ?? usual[r.p.hero_id];
        if (!free.includes(want)) return true;
        result[r.i] = want;
        free.splice(free.indexOf(want), 1);
        return false;
      });
      rest.forEach((r, k) => { result[r.i] = free[k]; });
    };
    assign(rows.slice(0, 3), [1, 2, 3], (role) => role);
    assign(rows.slice(3), [4, 5], (role) => (role === 1 ? 5 : role === 2 || role === 3 ? 4 : null));
  });
  return result;
}
