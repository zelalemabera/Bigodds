// Best Selection picks for the Big Odds app.
// GET  /api/picks            -> public: today's and upcoming picks (UK time), used by the app.
// POST /api/picks            -> needs header x-admin-password = ADMIN_PASSWORD (Vercel env var).
//   { action: "list" }               all stored picks (incl. past ones)
//   { action: "add", pick: {...} }   add one pick
//   { action: "update", pick: {...} } replace the pick with the same id
//   { action: "delete", id }         remove one pick
//   { action: "fixtures", league }   upcoming matches for the form's match list
//   { action: "quote", pick }        preview the prediction label and odds
// A pick with event_id + code gets its date, UK kickoff, teams and odds filled in from the fixture feed.
// Picks are stored as one JSON file in Vercel Blob (BLOB_READ_WRITE_TOKEN is added when the store is connected).
import { get, put } from "@vercel/blob";
import { LEAGUES, fixture, fixtures } from "../lib/espn.js";
import { quote } from "../lib/markets.js";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";

const FILE = "best/picks.json";
const ACCESS = process.env.BLOB_ACCESS || "private";
const KEEP_DAYS = 3; // picks older than this are dropped on the next save

const ukDate = (offsetDays = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(Date.now() + offsetDays * 864e5));

async function readAll() {
  const r = await get(FILE, { access: ACCESS, useCache: false });
  if (!r || !r.stream) return [];
  const text = await new Response(r.stream).text();
  try {
    const d = JSON.parse(text);
    return Array.isArray(d.picks) ? d.picks : [];
  } catch {
    return [];
  }
}

async function writeAll(picks) {
  const cutoff = ukDate(-KEEP_DAYS);
  const kept = picks.filter((p) => p.date >= cutoff).sort(byKickoff);
  await put(FILE, JSON.stringify({ updated_at: new Date().toISOString(), picks: kept }), {
    access: ACCESS,
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });
  return kept;
}

const byKickoff = (a, b) => `${a.date} ${a.kickoff_local}`.localeCompare(`${b.date} ${b.kickoff_local}`);

const str = (v, max = 120) => String(v ?? "").trim().slice(0, max);

function clean(input, id, extra = {}) {
  const p = {
    id: id || str(input.id, 40) || randomUUID().slice(0, 8),
    sport: input.sport === "nba" ? "nba" : "soccer",
    league: str(input.league, 60),
    home_team: str(input.home_team, 60),
    away_team: str(input.away_team, 60),
    date: str(input.date, 10),
    kickoff_local: str(input.kickoff_local, 5),
    market: str(input.market, 60),
    pick: str(input.pick, 80),
    odds: str(input.odds, 10),
    analysis: str(input.analysis, 400),
  };
  if (extra.event_id) Object.assign(p, { event_id: extra.event_id, code: extra.code, ...(extra.line != null && extra.line !== "" ? { line: Number(extra.line) } : {}) });
  const conf = Number(input.confidence);
  if (input.confidence !== "" && input.confidence != null && Number.isFinite(conf)) p.confidence = Math.max(1, Math.min(100, Math.round(conf)));
  const names = { home_team: "home team", away_team: "away team", league: "league", pick: "prediction" };
  const missing = Object.keys(names).filter((k) => !p[k]).map((k) => names[k]);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date)) missing.push("date");
  if (!/^\d{2}:\d{2}$/.test(p.kickoff_local)) missing.push("kickoff time");
  if (p.odds && !/^\d+(\.\d+)?$/.test(p.odds)) missing.push("odds (number like 1.85)");
  if (missing.length) throw Object.assign(new Error(`Please fill in: ${missing.join(", ")}`), { status: 400 });
  return p;
}

// Fill teams, date, kickoff and odds from the fixture feed.
async function auto(input, id) {
  const fx = await fixture(str(input.league, 60), str(input.event_id, 20));
  if (!fx) throw Object.assign(new Error("That match is no longer listed (it may have started). Pick another or add it manually."), { status: 404 });
  const q = quote(fx, str(input.code, 10), input.line);
  return clean({
    ...input, id, sport: fx.sport, league: fx.league, home_team: fx.home_team, away_team: fx.away_team,
    date: fx.date, kickoff_local: fx.kickoff_local, market: q.market, pick: q.pick, odds: q.odds,
  }, id, { event_id: fx.id, code: str(input.code, 10), line: input.line });
}

const build = (input, id) => (input.event_id ? auto(input, id) : clean(input, id));

function passwordOk(given) {
  const want = process.env.ADMIN_PASSWORD;
  if (!want || !given) return false;
  const h = (s) => createHash("sha256").update(String(s)).digest();
  return timingSafeEqual(h(given), h(want));
}

async function body(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString() || "{}");
}

export default async function handler(req, res) {
  try {
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "content-type, x-admin-password");
      return res.status(204).end();
    }
    if (req.method === "GET") {
      const today = ukDate(0);
      const picks = (await readAll()).filter((p) => p.date >= today).sort(byKickoff);
      res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300, stale-while-revalidate=600");
      return res.status(200).json({ date: today, timezone: "Europe/London", picks });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

    res.setHeader("Cache-Control", "no-store");
    if (!process.env.ADMIN_PASSWORD) return res.status(500).json({ error: "ADMIN_PASSWORD is not set on the server." });
    if (!passwordOk(req.headers["x-admin-password"])) return res.status(401).json({ error: "Wrong password." });

    const b = await body(req);
    let picks = await readAll();
    switch (b.action) {
      case "list":
        return res.status(200).json({ picks: picks.sort(byKickoff) });
      case "leagues":
        return res.status(200).json({ leagues: Object.keys(LEAGUES) });
      case "fixtures":
        return res.status(200).json({ fixtures: await fixtures(str(b.league, 60)) });
      case "quote": {
        const p = await build(b.pick || {}, "preview");
        return res.status(200).json({ pick: p });
      }
      case "add":
        picks.push(await build(b.pick || {}, randomUUID().slice(0, 8)));
        break;
      case "update": {
        const p = await build(b.pick || {}, str(b.pick?.id, 40));
        if (!picks.some((x) => x.id === p.id)) return res.status(404).json({ error: "Pick not found." });
        picks = picks.map((x) => (x.id === p.id ? p : x));
        break;
      }
      case "delete":
        picks = picks.filter((x) => x.id !== String(b.id));
        break;
      default:
        return res.status(400).json({ error: "Unknown action." });
    }
    return res.status(200).json({ picks: await writeAll(picks) });
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.message || "Server error." });
  }
}
