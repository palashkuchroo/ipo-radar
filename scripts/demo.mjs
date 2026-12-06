// Writes made-up sample data into data/ so the site works before the
// API key is added. Every company here is fictional and the site shows
// a "demo data" banner while data/ipos.json has demo: true.
//
//   node scripts/demo.mjs

import { writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DATA = path.join(ROOT, "data");

// Dates in IST, the exchanges' clock.
const day = (n) => new Date(Date.now() + 5.5 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);

// name, type, sector, industry, status offset (days from today for open), band, lot, size, gmp, sub, listed gain
const SPEC = [
  ["Sample Granite Works", "Mainboard", "Consumer Durables", "Ceramics", -1, [210, 222], 67, "1,140.50", 31, "4.82"],
  ["Demo Agro Foods", "Mainboard", "FMCG", "Packaged Foods", 0, [96, 101], 148, "612.00", 6.5, "1.15"],
  ["Example Solar Cells", "SME", "Power", "Solar Equipment", -2, [118, 124], 1000, "48.36", 22, "38.70"],
  ["Placeholder Logistics", "Mainboard", "Services", "Logistics", 4, [340, 358], 41, "2,350.00", 18, null],
  ["Mock Fintech Systems", "Mainboard", "Financial Services", "Fintech", 7, [512, 540], 27, "3,800.00", 45, null],
  ["Dummy Textiles", "SME", "Textiles", "Fabrics", 5, [62, 65], 2000, "21.12", 2, null],
  ["Test Pharma Labs", "Mainboard", "Healthcare", "Pharmaceuticals", -4, [402, 423], 35, "1,725.00", 12, "26.40"],
  ["Sample EV Parts", "Mainboard", "Automobile", "Auto Components", -14, [255, 268], 55, "950.00", 0, "71.25", 8.4, 11.2],
  ["Demo Cement", "Mainboard", "Construction Materials", "Cement", -20, [145, 152], 98, "1,980.00", -4, "0.86", -6.1, -9.3],
  ["Example Data Centres", "SME", "IT", "Data Centres", -18, [180, 190], 600, "62.00", 40, "212.4", 89.5, 120.8],
];

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-ipo";

function build([name, type, sector, industry, off, [lo, hi], lot, size, gmp, sub, listGain, curGain]) {
  const slug = slugify(name);
  const open = day(off);
  const close = day(off + 2);
  const allot = day(off + 3);
  const listing = day(off + 5);
  const today = day(0);
  let status = "Upcoming";
  if (open <= today && close >= today) status = "Open";
  else if (close < today) status = "Closed";
  const is_listed = listing < today;
  const listing_price = listGain != null ? (hi * (1 + listGain / 100)).toFixed(2) : null;
  const cmp = curGain != null ? (hi * (1 + curGain / 100)).toFixed(2) : null;
  const gmpBlock = is_listed
    ? { price: null, percentage: null, estimated_listing_price: null, updated_at: null, updated_at_label: null }
    : {
        price: String(gmp),
        percentage: ((gmp / hi) * 100).toFixed(2),
        kostak: null,
        subject_to_sauda: null,
        estimated_listing_price: hi + gmp,
        updated_at: new Date().toISOString(),
        updated_at_label: "Demo reading",
      };
  const row = {
    slug, name, display_name: name, type, sub_type: "Equity", sector, industry, status,
    stage: "live", dates_tba: false, is_listed, logo: null,
    open_date: open, close_date: close, allotment_date: allot, listing_date: listing,
    price_band: `${lo}-${hi}`, price_min: lo, price_max: hi, issue_price: status === "Upcoming" ? null : String(hi),
    issue_size: size, lot_size: lot, min_investment: lot * hi, gmp: gmpBlock,
    subscription_total: status === "Upcoming" ? null : sub,
    listing_price, listing_gain_percent: listGain ?? null, cmp, current_gain_percent: curGain ?? null,
    web_url: "https://www.ipoguru.in/",
  };

  const subN = Number(sub) || 0;
  const rev = 200 + (slug.length * 37) % 900;
  const grow = 1.12 + (slug.length % 5) * 0.06;
  const yrs = [2, 1, 0].map((k) => rev / Math.pow(grow, k));
  const f = (x) => x.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const detail = {
    ...row,
    timeline: { open_date: open, close_date: close, allotment_date: allot, refund_date: allot, credit_to_demat_date: listing, listing_date: listing },
    issue: {
      issue_size: size, issue_price: row.issue_price, price_band: row.price_band, price_min: lo, price_max: hi,
      face_value: type === "SME" ? "10" : "2", lot_size: lot, min_investment: lot * hi,
      sale_type: "Fresh capital cum OFS", listing_on: type === "SME" ? "NSE SME" : "BSE, NSE",
    },
    subscription_summary: status === "Upcoming" ? null : {
      qib: (subN * 1.9).toFixed(2), nii: (subN * 1.3).toFixed(2), retail: (subN * 0.6).toFixed(2),
      employee: (subN * 0.4).toFixed(2), total: String(sub), applications: String(Math.round(subN * 41000 + 9000)),
      updated_at_label: "Demo reading",
    },
    listing: { listing_price, listing_gain_percent: row.listing_gain_percent, cmp, cmp_adjust_factor: 1, current_gain_percent: row.current_gain_percent },
    lot_calculator: [
      { label: "Retail (Min)", lots: 1, shares: lot, amount: lot * hi },
      { label: "Retail (Max)", lots: Math.floor(200000 / (lot * hi)), shares: Math.floor(200000 / (lot * hi)) * lot, amount: Math.floor(200000 / (lot * hi)) * lot * hi },
      { label: "S-HNI (Min)", lots: Math.floor(200000 / (lot * hi)) + 1, shares: (Math.floor(200000 / (lot * hi)) + 1) * lot, amount: (Math.floor(200000 / (lot * hi)) + 1) * lot * hi },
    ],
    company: {
      about: `${name} is a fictional company used as sample data. It shows how a real ${industry.toLowerCase()} IPO will look on this page once live data is connected.`,
      strengths: ["Revenue has grown every year for three years.", "Low debt compared with peers.", "Wide customer base, no single client above 10% of sales."],
      risks: ["Margins depend on raw material prices.", "Part of the issue is an offer for sale, so not all money goes to the company.", "Sample data only. Not a real company."],
      financials: {
        headers: ["31 Mar 2024", "31 Mar 2025", "31 Mar 2026"].reverse(),
        unit: "Rs. Crore",
        rows: [
          { metric: "Assets", data: yrs.map((r) => f(r * 1.35)).reverse() },
          { metric: "Total Income", data: yrs.map((r) => f(r)).reverse() },
          { metric: "Profit After Tax", data: yrs.map((r, i) => f(r * (0.07 + i * 0.015))).reverse() },
          { metric: "Net Worth", data: yrs.map((r) => f(r * 0.55)).reverse() },
          { metric: "Total Borrowing", data: yrs.map((r, i) => f(r * (0.32 - i * 0.05))).reverse() },
        ],
      },
      kpis: [
        { kpi: "ROE", value: `${(14 + (slug.length % 9)).toFixed(2)}%` },
        { kpi: "ROCE", value: `${(17 + (slug.length % 7)).toFixed(2)}%` },
        { kpi: "Debt/Equity", value: (0.2 + (slug.length % 4) / 10).toFixed(2) },
        { kpi: "PAT Margin", value: `${(9 + (slug.length % 6)).toFixed(2)}%` },
        { kpi: "P/E (post issue)", value: (22 + (slug.length % 15)).toFixed(2) },
      ],
    },
  };
  return { row, detail };
}

await rm(path.join(DATA, "details"), { recursive: true, force: true });
await mkdir(path.join(DATA, "details"), { recursive: true });
const built = SPEC.map(build);
const ipos = built.map((b) => b.row).sort((a, b) => b.open_date.localeCompare(a.open_date));
await writeFile(path.join(DATA, "ipos.json"), JSON.stringify({ demo: true, plan: "demo", updated_at: new Date().toISOString(), ipos }, null, 1) + "\n");

const history = {};
for (const { row, detail } of built) {
  await writeFile(path.join(DATA, "details", row.slug + ".json"), JSON.stringify({ fetched_at: new Date().toISOString(), plan: "demo", data: detail }, null, 1) + "\n");
  if (row.is_listed || row.gmp.price == null) continue;
  const g = Number(row.gmp.price);
  const pts = [];
  for (let i = 9; i >= 0; i--) {
    const t = new Date(Date.now() - i * 12 * 3600e3).toISOString();
    const wiggle = Math.round((Math.sin(i * 1.7 + g) * 0.25 + (9 - i) * 0.04) * g * 10) / 10;
    const v = Math.max(0, Math.round((g * 0.7 + wiggle) * 2) / 2);
    pts.push({ t, gmp: i === 0 ? g : v, pct: +(((i === 0 ? g : v) / row.price_max) * 100).toFixed(2), sub: row.subscription_total ? +(Number(row.subscription_total) * (1 - i / 10)).toFixed(2) : null });
  }
  history[row.slug] = pts;
}
await writeFile(path.join(DATA, "history.json"), JSON.stringify(history, null, 1) + "\n");
console.log(`Demo data written: ${ipos.length} fictional IPOs.`);
