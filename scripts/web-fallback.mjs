// Backup for days when the IPO API gives nothing (quota used up, key missing,
// API down). Reads the public live GMP table and updates GMP and overall
// subscription for the IPOs we already list. Category-wise subscription and
// new IPOs still need the API.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const URL_GMP = "https://www.investorgain.com/report/live-ipo-gmp/331/";
const IST = 330 * 60_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const HISTORY_POINTS = 80;

const text = (html) =>
  html.replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "").replace(/&#8377;/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// "tmc-transformers-india-sme-ipo" -> "tmc-transformers"
const key = (slug) => slug.toLowerCase().split("-").filter((w) => w && w !== "ipo" && w !== "sme").slice(0, 2).join("-");

// "7-Dec 14:02" (IST) -> Date
function parseUpdated(s, now) {
  const m = /(\d{1,2})-([A-Za-z]{3})\s+(\d{1,2}):(\d{2})/.exec(s || "");
  if (!m) return null;
  const mon = MONTHS.indexOf(m[2]);
  if (mon < 0) return null;
  let year = new Date(now + IST).getUTCFullYear();
  let t = Date.UTC(year, mon, +m[1], +m[3], +m[4]) - IST;
  if (t > now + 2 * 86_400_000) t = Date.UTC(year - 1, mon, +m[1], +m[3], +m[4]) - IST; // Dec row read in Jan
  return new Date(t);
}

function label(d) {
  const ist = new Date(d.getTime() + IST);
  const h = ist.getUTCHours();
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(ist.getUTCDate())} ${MONTHS[ist.getUTCMonth()]} ${ist.getUTCFullYear()}, ${pad(h % 12 || 12)}:${pad(ist.getUTCMinutes())} ${h < 12 ? "AM" : "PM"} IST`;
}

export function parseRows(html, now = Date.now()) {
  const rows = [];
  for (const tr of html.split(/<tr[\s>]/).slice(1)) {
    const cell = (name) => {
      const m = new RegExp(`data-label="${name}"[^>]*>([\\s\\S]*?)</td>`).exec(tr);
      return m ? m[1] : null;
    };
    const nameCell = cell("Name");
    const href = nameCell && /href="\/gmp\/([^/"]+)\//.exec(nameCell);
    const gmpCell = cell("GMP");
    if (!href || !gmpCell) continue;
    const g = /(-?[\d.]+|--)\s*\((-?[\d.]+)%\)/.exec(text(gmpCell));
    if (!g) continue;
    const sub = /([\d.]+)x/.exec(text(cell("Sub") || ""));
    const price = Number(text(cell("Price \\(₹\\)") || "").replace(/,/g, ""));
    rows.push({
      slug: href[1],
      gmp: g[1] === "--" ? 0 : Number(g[1]),
      pct: Number(g[2]),
      sub: sub ? Number(sub[1]) : null,
      price: Number.isFinite(price) && price > 0 ? price : null,
      updated: parseUpdated(text(cell("Updated-On") || ""), now),
    });
  }
  return rows;
}

const num = (v) => {
  const n = Number(String(v ?? "").replace(/,/g, ""));
  return v === null || v === undefined || v === "" || !Number.isFinite(n) ? null : n;
};
const fmt = (n) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));

export async function webFallback(DATA) {
  const file = path.join(DATA, "ipos.json");
  const doc = JSON.parse(await readFile(file, "utf8"));
  let html;
  try {
    const res = await fetch(URL_GMP, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    html = await res.text();
  } catch (e) {
    console.log("Backup source failed:", e.message);
    return 0;
  }
  const now = Date.now();
  const rows = parseRows(html, now);
  console.log(`Backup source: ${rows.length} rows.`);

  const live = doc.ipos.filter((i) => !i.is_listed);
  const byKey = new Map();
  for (const i of live) byKey.set(key(i.slug), byKey.has(key(i.slug)) ? null : i); // null = not unique
  const history = JSON.parse(await readFile(path.join(DATA, "history.json"), "utf8").catch(() => "{}"));

  let changed = 0;
  let latest = 0;
  for (const r of rows) {
    const ipo = byKey.get(key(r.slug));
    if (!ipo || !r.updated) continue;
    const ourPrice = num(ipo.issue_price) ?? num(ipo.price_max);
    if (r.price && ourPrice && Math.abs(r.price - ourPrice) > 0.5) continue; // not the same issue
    const g = ipo.gmp || {};
    if (g.updated_at && Date.parse(g.updated_at) >= r.updated.getTime()) continue; // ours is newer
    ipo.gmp = {
      ...g,
      price: fmt(r.gmp),
      percentage: r.pct.toFixed(2),
      estimated_listing_price: ourPrice ? +(ourPrice + r.gmp).toFixed(2) : g.estimated_listing_price ?? null,
      updated_at: r.updated.toISOString(),
      updated_at_label: label(r.updated),
    };
    // Subscription only goes up while bidding; never step back to an older figure.
    const oldSub = num(ipo.subscription_total);
    if (r.sub !== null && (oldSub === null || r.sub > oldSub)) ipo.subscription_total = r.sub.toFixed(2);
    const arr = (history[ipo.slug] ||= []);
    const point = { t: ipo.gmp.updated_at, gmp: r.gmp, pct: r.pct, sub: num(ipo.subscription_total) };
    const last = arr[arr.length - 1];
    if (!last || last.t !== point.t) arr.push(point);
    if (arr.length > HISTORY_POINTS) arr.splice(0, arr.length - HISTORY_POINTS);
    latest = Math.max(latest, r.updated.getTime());
    changed++;
  }
  if (!changed) {
    console.log("Backup source: nothing newer than what we have.");
    return 0;
  }
  if (latest > Date.parse(doc.updated_at || 0)) doc.updated_at = new Date(latest).toISOString();
  await writeFile(file, JSON.stringify(doc, null, 1) + "\n");
  await writeFile(path.join(DATA, "history.json"), JSON.stringify(history, null, 1) + "\n");
  console.log(`Backup source: updated GMP for ${changed} IPOs.`);
  return changed;
}
