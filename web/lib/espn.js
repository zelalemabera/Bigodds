// Fixtures and bookmaker odds from ESPN's public scoreboard feed (no key needed).
export const LEAGUES = {
  "Premier League": "soccer/eng.1",
  "Championship": "soccer/eng.2",
  "FA Cup": "soccer/eng.fa",
  "La Liga": "soccer/esp.1",
  "Serie A": "soccer/ita.1",
  "Bundesliga": "soccer/ger.1",
  "Ligue 1": "soccer/fra.1",
  "Eredivisie": "soccer/ned.1",
  "Primeira Liga": "soccer/por.1",
  "Scottish Premiership": "soccer/sco.1",
  "Belgian Pro League": "soccer/bel.1",
  "Super Lig": "soccer/tur.1",
  "Champions League": "soccer/uefa.champions",
  "Europa League": "soccer/uefa.europa",
  "Conference League": "soccer/uefa.europa.conf",
  "MLS": "soccer/usa.1",
  "NBA": "basketball/nba",
};

const ukParts = (iso) => {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};

const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");

// American odds string/number -> decimal number
export function dec(american) {
  const a = Number(String(american ?? "").replace("+", ""));
  if (!Number.isFinite(a) || a === 0) return null;
  return a > 0 ? 1 + a / 100 : 1 + 100 / -a;
}

function oddsOf(comp) {
  const o = comp.odds?.[0];
  if (!o) return null;
  const ml = o.moneyline || {};
  const pick = (side) => dec(side?.close?.odds ?? side?.open?.odds);
  const home = pick(ml.home) ?? dec(o.homeTeamOdds?.moneyLine);
  const away = pick(ml.away) ?? dec(o.awayTeamOdds?.moneyLine);
  const draw = pick(ml.draw) ?? dec(o.drawOdds?.moneyLine);
  const line = Number(o.overUnder);
  const over = dec(o.total?.over?.close?.odds ?? o.total?.over?.open?.odds ?? o.overOdds);
  const under = dec(o.total?.under?.close?.odds ?? o.total?.under?.open?.odds ?? o.underOdds);
  const ps = o.pointSpread || {};
  const hl = Number(ps.home?.close?.line ?? ps.home?.open?.line);
  const spread = Number.isFinite(hl)
    ? { home_line: hl, home: dec(ps.home?.close?.odds ?? ps.home?.open?.odds), away_line: Number(ps.away?.close?.line ?? ps.away?.open?.line ?? -hl), away: dec(ps.away?.close?.odds ?? ps.away?.open?.odds) }
    : null;
  const out = { home, away, draw, total: Number.isFinite(line) ? { line, over, under } : null, spread };
  return out.home || out.away || out.total ? out : null;
}

async function day(slug, date) {
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${slug}/scoreboard?dates=${ymd(date)}`);
  if (!r.ok) return [];
  const d = await r.json();
  return d.events || [];
}

// Upcoming fixtures for a league over the next `days` days.
export async function fixtures(league, days = 8) {
  const slug = LEAGUES[league];
  if (!slug) throw Object.assign(new Error("Unknown league."), { status: 400 });
  const now = Date.now();
  const lists = await Promise.all([...Array(days)].map((_, i) => day(slug, new Date(now + i * 864e5)).catch(() => [])));
  const seen = new Set();
  const out = [];
  for (const e of lists.flat()) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    if (e.status?.type?.state !== "pre") continue;
    const c = e.competitions?.[0];
    const home = c?.competitors?.find((t) => t.homeAway === "home")?.team?.displayName;
    const away = c?.competitors?.find((t) => t.homeAway === "away")?.team?.displayName;
    if (!home || !away) continue;
    const { date, time } = ukParts(e.date);
    out.push({ id: e.id, league, sport: slug.startsWith("basketball") ? "nba" : "soccer", home_team: home, away_team: away, start: e.date, date, kickoff_local: time, odds: oddsOf(c) });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export async function fixture(league, id) {
  const list = await fixtures(league);
  return list.find((f) => f.id === String(id)) || null;
}
