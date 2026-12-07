// Turns a chosen market into a label and a price, using the bookmaker's 1X2 and main total line.
// Prices the bookmaker doesn't quote directly (other goal lines, double chance, both teams to score,
// result + total) are worked out from those prices with a standard Poisson goals model.

export const SOCCER_MARKETS = {
  "1": { market: "Match result", label: () => "Home win" },
  "X": { market: "Match result", label: () => "Draw" },
  "2": { market: "Match result", label: () => "Away win" },
  "1X": { market: "Double chance", label: () => "1X (home or draw)" },
  "X2": { market: "Double chance", label: () => "X2 (away or draw)" },
  "12": { market: "Double chance", label: () => "12 (no draw)" },
  "O": { market: "Total", label: (l) => `Over (${l})`, line: true },
  "U": { market: "Total", label: (l) => `Under (${l})`, line: true },
  "BTTS_Y": { market: "Both teams to score", label: () => "Yes" },
  "BTTS_N": { market: "Both teams to score", label: () => "No" },
  "1_O": { market: "Home result + total", label: (l) => `W1 And TO (${l})`, line: true },
  "1X_O": { market: "Home result + total", label: (l) => `1X And TO (${l})`, line: true },
  "1X_U": { market: "Home result + total", label: (l) => `1X And TU (${l})`, line: true },
  "2_O": { market: "Away result + total", label: (l) => `W2 And TO (${l})`, line: true },
  "X2_O": { market: "Away result + total", label: (l) => `X2 And TO (${l})`, line: true },
  "X2_U": { market: "Away result + total", label: (l) => `X2 And TU (${l})`, line: true },
};

export const NBA_MARKETS = {
  "1": { market: "Moneyline", label: () => "Home win" },
  "2": { market: "Moneyline", label: () => "Away win" },
  "O": { market: "Total points", label: (l) => `Over ${l}`, line: true },
  "U": { market: "Total points", label: (l) => `Under ${l}`, line: true },
  "H1": { market: "Handicap", label: (l, f) => `${f.home_team} ${l > 0 ? "+" : ""}${l}`, line: true },
  "H2": { market: "Handicap", label: (l, f) => `${f.away_team} ${l > 0 ? "+" : ""}${l}`, line: true },
};

const pois = (k, l) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };

function grid(lh, la, max = 10) {
  const g = [];
  for (let h = 0; h <= max; h++) for (let a = 0; a <= max; a++) g.push([h, a, pois(h, lh) * pois(a, la)]);
  return g;
}
const prob = (g, f) => g.reduce((s, [h, a, p]) => (f(h, a) ? s + p : s), 0);

// Fit home/away goal rates to the bookmaker's (margin-free) 1X2 and total prices.
function fit(o) {
  let pH = null, pD = null, pA = null;
  if (o.home && o.draw && o.away) {
    const s = 1 / o.home + 1 / o.draw + 1 / o.away;
    pH = 1 / o.home / s; pD = 1 / o.draw / s; pA = 1 / o.away / s;
  }
  let pOver = null, line = null;
  if (o.total?.over && o.total?.under) {
    const s = 1 / o.total.over + 1 / o.total.under;
    pOver = 1 / o.total.over / s; line = o.total.line;
  }
  if (pH == null && pOver == null) return null;
  let best = null;
  for (let tot = 0.6; tot <= 5.5; tot += 0.05) {
    for (let sh = 0.15; sh <= 0.85; sh += 0.01) {
      const g = grid(tot * sh, tot * (1 - sh));
      let err = 0;
      if (pH != null) err += (prob(g, (h, a) => h > a) - pH) ** 2 + (prob(g, (h, a) => h === a) - pD) ** 2;
      if (pOver != null) err += 2 * (prob(g, (h, a) => h + a > line) - pOver) ** 2;
      if (pH == null) err += (sh - 0.55) ** 2 * 0.01;
      if (!best || err < best.err) best = { err, lh: tot * sh, la: tot * (1 - sh) };
    }
  }
  return grid(best.lh, best.la);
}

const margin = 1.05; // typical bookmaker margin, applied to modelled prices
const price = (p) => (p > 0.01 ? Math.max(1.01, 1 / p / margin) : null);
const fmt = (x) => (x ? x.toFixed(2) : "");

export function quote(fx, code, lineIn) {
  const nba = fx.sport === "nba";
  const M = (nba ? NBA_MARKETS : SOCCER_MARKETS)[code];
  if (!M) throw Object.assign(new Error("Choose a prediction."), { status: 400 });
  const line = M.line ? Number(lineIn) : null;
  if (M.line && !Number.isFinite(line)) throw Object.assign(new Error("Enter the goal/points line, e.g. 2.5."), { status: 400 });
  const res = { market: M.market, pick: M.label(line, fx), odds: "" };
  const o = fx.odds;
  if (!o) return res;

  // Direct bookmaker prices first.
  if (code === "1" && o.home) return { ...res, odds: fmt(o.home) };
  if (code === "2" && o.away) return { ...res, odds: fmt(o.away) };
  if (code === "X" && o.draw) return { ...res, odds: fmt(o.draw) };
  if ((code === "O" || code === "U") && o.total && o.total.line === line) {
    const v = code === "O" ? o.total.over : o.total.under;
    if (v) return { ...res, odds: fmt(v) };
  }

  const ncdf = (z) => 0.5 * (1 + Math.tanh(0.7978845608 * (z + 0.044715 * z ** 3)));
  if (nba && (code === "H1" || code === "H2")) {
    const sp = o.spread;
    if (!sp) return res;
    const exact = code === "H1" ? sp.home_line === line && sp.home : sp.away_line === line && sp.away;
    if (exact) return { ...res, odds: fmt(exact) };
    // Home winning margin ~ Normal(-home_line, 12 points).
    const mu = -sp.home_line, sd = 12;
    const p = code === "H1" ? 1 - ncdf((-line - mu) / sd) : ncdf((line - mu) / sd);
    return { ...res, odds: fmt(price(p)) };
  }
  if (nba) {
    // Other NBA total lines: normal approximation around the bookmaker's line (sd about 18 points).
    if ((code === "O" || code === "U") && o.total?.line) {
      const z = (line - o.total.line) / 18;
      const cdf = ncdf(z);
      return { ...res, odds: fmt(price(code === "O" ? 1 - cdf : cdf)) };
    }
    return res;
  }

  const g = fit(o);
  if (!g) return res;
  const win1 = (h, a) => h > a, draw = (h, a) => h === a, win2 = (h, a) => h < a;
  const over = (h, a) => h + a > line, under = (h, a) => h + a < line;
  const f = {
    "1": win1, "X": draw, "2": win2,
    "1X": (h, a) => h >= a, "X2": (h, a) => h <= a, "12": (h, a) => h !== a,
    "O": over, "U": under,
    "BTTS_Y": (h, a) => h > 0 && a > 0, "BTTS_N": (h, a) => h === 0 || a === 0,
    "1_O": (h, a) => win1(h, a) && over(h, a),
    "1X_O": (h, a) => h >= a && over(h, a), "1X_U": (h, a) => h >= a && under(h, a),
    "2_O": (h, a) => win2(h, a) && over(h, a),
    "X2_O": (h, a) => h <= a && over(h, a), "X2_U": (h, a) => h <= a && under(h, a),
  }[code];
  return { ...res, odds: fmt(price(prob(g, f))) };
}
