// Pulls live IPO data from the IPO Guru API and writes it into data/.
// Runs in GitHub Actions on a schedule. Needs the IPOGURU_API_KEY secret.
//
//   IPOGURU_API_KEY=xxx node scripts/update.mjs
//
// Free plan = 10 calls a day, 1 per minute. MAX_CALLS caps calls per run
// (default 2: 1 list + 1 detail, so five runs a day fit the free quota).

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { webFallback } from "./web-fallback.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DATA = path.join(ROOT, "data");
const BASE = "https://www.ipoguru.in/api/v2";
const KEY = process.env.IPOGURU_API_KEY;
const MAX_CALLS = Number(process.env.MAX_CALLS || 2);
const HISTORY_POINTS = 80;


let calls = 0;
let remaining = Infinity;
let plan = "free";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(p) {
  if (calls >= MAX_CALLS || remaining <= 0) return null;
  calls++;
  const res = await fetch(BASE + p, {
    headers: { "X-API-KEY": KEY, Accept: "application/json", "User-Agent": "ipo-radar-updater" },
  });
  const left = res.headers.get("x-ratelimit-remaining");
  if (left !== null) remaining = Number(left);
  plan = res.headers.get("x-plan") || plan;
  if (res.status === 429) {
    // Log when the quota comes back, so a stale day is easy to explain.
    const h = (k) => res.headers.get(k);
    console.log(`Rate limited, stopping. limit=${h("x-ratelimit-limit")} remaining=${h("x-ratelimit-remaining")} reset=${h("x-ratelimit-reset")} retry-after=${h("retry-after")}`);
    remaining = 0;
    return null;
  }
  if (!res.ok) {
    console.log(`GET ${p} -> ${res.status}`);
    return null;
  }
  return res.json();
}

async function readJSON(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

const write = (file, obj) => writeFile(file, JSON.stringify(obj, null, 1) + "\n");
const toNum = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

async function main() {
  await mkdir(path.join(DATA, "details"), { recursive: true });
  if (!KEY) {
    console.log("IPOGURU_API_KEY not set. Using the backup source.");
    await webFallback(DATA);
    return;
  }

  // 1. The calendar: every Mainboard + SME issue from the last 3 months.
  const list = await api("/ipos?months=3");
  if (!list || !list.success) {
    console.log("Could not read /ipos. Using the backup source.");
    await webFallback(DATA);
    return;
  }
  const ipos = list.data;
  const now = new Date().toISOString();
  await write(path.join(DATA, "ipos.json"), { demo: false, plan, updated_at: now, ipos });
  console.log(`ipos.json: ${ipos.length} issues (plan ${plan})`);

  // 2. Our own GMP + subscription history, one point per run.
  //    Free plan has no history endpoint, so we build the trend ourselves.
  const historyFile = path.join(DATA, "history.json");
  const history = await readJSON(historyFile, {});
  for (const ipo of ipos) {
    if (ipo.is_listed) continue;
    const g = ipo.gmp || {};
    const point = {
      t: g.updated_at || now,
      gmp: toNum(g.price),
      pct: toNum(g.percentage),
      sub: toNum(ipo.subscription_total),
    };
    if (point.gmp === null && point.sub === null) continue;
    const arr = (history[ipo.slug] ||= []);
    const last = arr[arr.length - 1];
    if (last && last.t === point.t && last.sub === point.sub) continue;
    arr.push(point);
    if (arr.length > HISTORY_POINTS) arr.splice(0, arr.length - HISTORY_POINTS);
  }
  // Drop history of issues no longer in the 3-month window.
  const live = new Set(ipos.map((i) => i.slug));
  for (const slug of Object.keys(history)) if (!live.has(slug)) delete history[slug];
  await write(historyFile, history);

  // 3. Detail documents. Missing ones first, then open issues, then oldest.
  const rank = (ipo) => {
    const file = path.join(DATA, "details", ipo.slug + ".json");
    const have = existsSync(file);
    const s = (ipo.status || "").toLowerCase();
    // Live issues first (missing, then stale), old listed ones last.
    let score = 0;
    if (!ipo.is_listed) score = (have ? 40 : 100) + (s === "open" ? 20 : s === "upcoming" ? 10 : 5);
    else if (!have) score = 10;
    return { ipo, file, have, score };
  };
  const ranked = ipos.map(rank);
  // Same score: the detail file fetched longest ago goes first, so every
  // live IPO gets its turn even when a run has only one or two calls.
  for (const r of ranked) r.age = r.have ? Date.parse((await readJSON(r.file, {})).fetched_at || 0) || 0 : 0;
  const queue = ranked.sort((a, b) => b.score - a.score || a.age - b.age);
  const gap = plan === "free" ? 61_000 : 7_000;

  for (const item of queue) {
    if (calls >= MAX_CALLS || remaining <= 0) break;
    if (item.have && item.ipo.is_listed) continue; // listed + cached: stable
    await sleep(gap);
    const res = await api("/ipos/" + encodeURIComponent(item.ipo.slug));
    if (!res || !res.success) continue;
    await write(item.file, { fetched_at: new Date().toISOString(), plan, data: res.data });
    console.log("detail:", item.ipo.slug);
  }

  // Mark which issues have a detail file, so the page only asks for those.
  for (const ipo of ipos) {
    ipo.has_details = existsSync(path.join(DATA, "details", ipo.slug + ".json"));
    ipo.has_company = existsSync(path.join(DATA, "company", ipo.slug + ".json"));
  }
  await write(path.join(DATA, "ipos.json"), { demo: false, plan, updated_at: now, ipos });

  console.log(`Done. ${calls} calls this run, ${remaining} left today.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
