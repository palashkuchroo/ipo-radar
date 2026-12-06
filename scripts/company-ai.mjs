// Gathers company facts for each live IPO with an AI that can search the web,
// and writes them to data/company/<slug>.json.
//
//   GROQ_API_KEY=xxx   node scripts/company-ai.mjs     (Groq compound + web search, free tier)
//   GEMINI_API_KEY=xxx node scripts/company-ai.mjs     (Gemini + Google Search; needs a key with search quota)
//
// Both keys may be set: Groq is tried first, Gemini is the backup.
// MAX_AI caps companies per run (default 10). ONLY=<slug> does one company.
// The AI is told to use the RHP / DRHP and other public sources, to give
// sources, and to leave a field empty when it is not sure. The page says
// the facts were gathered by AI and should be checked in the RHP.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DATA = path.join(ROOT, "data");
const OUT = path.join(DATA, "company");
const GEMINI = process.env.GEMINI_API_KEY;
const GROQ = process.env.GROQ_API_KEY;
const MAX = Number(process.env.MAX_AI || 10);
const ONLY = process.env.ONLY || "";
const REFRESH_DAYS = 10;

if (!GEMINI && !GROQ) {
  console.log("No GEMINI_API_KEY or GROQ_API_KEY. Skipping company research.");
  process.exit(0);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJSON = async (f, d) => { try { return JSON.parse(await readFile(f, "utf8")); } catch { return d; } };
const write = (f, o) => writeFile(f, JSON.stringify(o, null, 1) + "\n");
const toNum = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/[,₹\s]/g, ""));
  return Number.isFinite(n) ? n : null;
};
const ageDays = (f) => (Date.now() - statSync(f).mtimeMs) / 864e5;

// ---------- prompt ----------

function prompt(i) {
  const facts = [
    `Company: ${i.name}`,
    `IPO type: ${i.type} (${i.type === "SME" ? "BSE SME / NSE Emerge" : "Mainboard, BSE + NSE"})`,
    i.price_band ? `Price band: ₹${i.price_band}` : "",
    i.issue_size ? `Issue size: ₹${i.issue_size} crore` : "",
    i.open_date ? `Bidding: ${i.open_date} to ${i.close_date}` : "",
    i.sector ? `Sector: ${i.sector}${i.industry ? " / " + i.industry : ""}` : "",
  ].filter(Boolean).join("\n");
  return `You are a careful research assistant. Search the web for this Indian IPO and collect facts
from its RHP or DRHP (SEBI, BSE, NSE, the registrar or the company website) and from reliable
financial news and IPO research pages. Use only what the sources say.

${facts}

Return ONLY one JSON object, no other text, in this shape:
{
  "about": "2 or 3 plain sentences: what the company does and for whom",
  "business": ["main products, services or segments, up to 5 short items"],
  "founded": "year or null",
  "location": "head office city and state, or null",
  "promoters": "promoter names, or null",
  "promoter_holding_pre": percent number or null,
  "promoter_holding_post": percent number or null,
  "issue": { "fresh_cr": number or null, "ofs_cr": number or null },
  "objects": [{ "purpose": "what the IPO money is for", "amount_cr": number or null }],
  "projects": ["new plants, expansions, big orders or plans named in the RHP or recent news, up to 6"],
  "financials": {
    "basis": "restated consolidated" or "restated standalone",
    "periods": [
      { "label": "FY23", "period_end": "2023-03-31", "revenue": number, "pat": number,
        "ebitda": number or null, "net_worth": number or null, "total_debt": number or null, "total_assets": number or null }
    ]
  },
  "market_cap_cr": post-issue market cap at the upper price band in crore, or null,
  "strengths": ["up to 5 short points the RHP or research notes give"],
  "risks": ["up to 5 short risk points from the RHP risk factors"],
  "sources": [{ "title": "page title", "url": "https://..." }],
  "confidence": "high" or "medium" or "low",
  "notes": "anything you were unsure about, or empty"
}

Rules:
- All money in Indian rupees crore (1 crore = 100 lakh; convert lakh to crore).
- revenue = total income or revenue from operations; pat = profit after tax (negative for a loss).
- financials.periods: oldest first; the last 3 full financial years, plus the latest part-year if the RHP has one (label it like "6M FY26").
- If you cannot find a number, use null. Never guess or invent numbers.
- Do not say whether to buy, apply, sell or hold. Facts only.
- Give at least 2 sources with real URLs.`;
}

// ---------- providers ----------

let geminiModel = process.env.GEMINI_MODEL || null;
let geminiOff = false;
async function pickGeminiModel() {
  if (geminiModel) return geminiModel;
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": GEMINI } });
  if (!res.ok) throw new Error("Gemini models " + res.status + " " + (await res.text()).slice(0, 200));
  const { models = [] } = await res.json();
  const ver = (n) => Number((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  const ok = models
    .map((m) => m.name.replace("models/", ""))
    .filter((n) => /^gemini-[\d.]+-flash(-latest)?$/.test(n) || /^gemini-[\d.]+-flash-\d{3}$/.test(n));
  ok.sort((a, b) => ver(b) - ver(a));
  geminiModel = ok[0] || "gemini-2.5-flash";
  return geminiModel;
}

async function askGemini(text) {
  const model = await pickGeminiModel();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": GEMINI, "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0.1 },
    }),
  });
  if (res.status === 429) {
    // Free Gemini keys often have no Google Search quota at all. Without search
    // the model would guess, so stop using Gemini for this run.
    geminiOff = true;
    throw new Error("Gemini search quota (429): Gemini skipped for this run");
  }
  if (!res.ok) throw new Error("Gemini " + res.status + " " + (await res.text()).slice(0, 300));
  const j = await res.json();
  const c = j.candidates?.[0];
  const out = (c?.content?.parts || []).map((p) => p.text || "").join("");
  const web = (c?.groundingMetadata?.groundingChunks || []).map((g) => g.web).filter(Boolean)
    .map((w) => ({ title: w.title || w.domain || "source", url: w.uri }));
  return { text: out, sources: web, provider: "Gemini", model };
}

async function askGroq(text) {
  const model = process.env.GROQ_MODEL || "groq/compound";
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + GROQ, "Content-Type": "application/json" },
    body: JSON.stringify({ model, temperature: 0.1, messages: [{ role: "user", content: text }] }),
  });
  if (res.status === 429) throw Object.assign(new Error("Groq rate limit"), { stop: true });
  if (!res.ok) throw new Error("Groq " + res.status + " " + (await res.text()).slice(0, 300));
  const j = await res.json();
  return { text: j.choices?.[0]?.message?.content || "", sources: [], provider: "Groq", model };
}

// ---------- parse + check ----------

function parseJSON(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return JSON.parse(body);
}

const strList = (a, n) => (Array.isArray(a) ? a.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()).slice(0, n) : []);

function clean(raw, extraSources) {
  const fin = raw.financials || {};
  const periods = (Array.isArray(fin.periods) ? fin.periods : [])
    .map((p) => ({
      label: String(p.label || "").trim(),
      period_end: p.period_end || null,
      revenue: toNum(p.revenue), pat: toNum(p.pat), ebitda: toNum(p.ebitda),
      net_worth: toNum(p.net_worth), total_debt: toNum(p.total_debt), total_assets: toNum(p.total_assets),
    }))
    .filter((p) => p.label && (p.revenue !== null || p.pat !== null))
    // A profit bigger than twice the revenue is almost surely a unit slip: drop the row.
    .filter((p) => p.revenue === null || p.pat === null || Math.abs(p.pat) <= Math.max(5, Math.abs(p.revenue) * 2))
    .slice(-5);
  const seen = new Set();
  const sources = [...(Array.isArray(raw.sources) ? raw.sources : []), ...extraSources]
    .filter((s) => s && /^https?:\/\//.test(s.url || ""))
    .filter((s) => (seen.has(s.url) ? false : seen.add(s.url)))
    .map((s) => ({ title: String(s.title || new URL(s.url).hostname).slice(0, 120), url: s.url }))
    .slice(0, 10);
  return {
    about: typeof raw.about === "string" ? raw.about.trim() : "",
    business: strList(raw.business, 5),
    founded: raw.founded ? String(raw.founded) : null,
    location: raw.location || null,
    promoters: raw.promoters || null,
    promoter_holding_pre: toNum(raw.promoter_holding_pre),
    promoter_holding_post: toNum(raw.promoter_holding_post),
    issue: { fresh_cr: toNum(raw.issue?.fresh_cr), ofs_cr: toNum(raw.issue?.ofs_cr) },
    objects: (Array.isArray(raw.objects) ? raw.objects : [])
      .map((o) => ({ purpose: String(o.purpose || "").trim(), amount_cr: toNum(o.amount_cr) }))
      .filter((o) => o.purpose).slice(0, 8),
    projects: strList(raw.projects, 6),
    financials: { unit: "₹ crore", basis: fin.basis || null, periods },
    market_cap_cr: toNum(raw.market_cap_cr),
    strengths: strList(raw.strengths, 5),
    risks: strList(raw.risks, 5),
    sources,
    confidence: ["high", "medium", "low"].includes(raw.confidence) ? raw.confidence : "low",
    notes: typeof raw.notes === "string" ? raw.notes.trim() : "",
  };
}

// ---------- run ----------

async function research(i) {
  const text = prompt(i);
  // Groq first when its key is set (its free tier includes web search), then Gemini.
  const tries = [GROQ && askGroq, GEMINI && !geminiOff && askGemini].filter(Boolean);
  if (!tries.length) throw Object.assign(new Error("no AI with web search left for this run"), { stop: true });
  let lastErr;
  for (const ask of tries) {
    try {
      const r = await ask(text);
      const data = clean(parseJSON(r.text), r.sources);
      if (!data.about && !data.financials.periods.length) throw new Error("empty answer");
      return { fetched_at: new Date().toISOString(), provider: r.provider, model: r.model, data };
    } catch (e) {
      lastErr = e;
      console.log(`  ${ask.name}: ${e.message}`);
      if (e.stop) throw e;
    }
  }
  throw lastErr;
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const listFile = path.join(DATA, "ipos.json");
  const list = await readJSON(listFile, null);
  if (!list) return console.log("No data/ipos.json");
  const rank = { Open: 0, Upcoming: 1, Closed: 2 };
  const recentListed = (i) => i.is_listed && i.listing_date && (Date.now() - new Date(i.listing_date)) / 864e5 <= 30;
  const queue = list.ipos
    .filter((i) => (ONLY ? i.slug === ONLY : !i.is_listed || recentListed(i)))
    .filter((i) => {
      const f = path.join(OUT, i.slug + ".json");
      return ONLY || !existsSync(f) || (!i.is_listed && ageDays(f) > REFRESH_DAYS);
    })
    .sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3));

  let done = 0;
  for (const i of queue) {
    if (done >= MAX) break;
    console.log("research:", i.slug);
    try {
      const doc = await research(i);
      await write(path.join(OUT, i.slug + ".json"), { slug: i.slug, ...doc });
      console.log(`  ok (${doc.provider}, ${doc.data.financials.periods.length} periods, ${doc.data.sources.length} sources)`);
      done++;
    } catch (e) {
      console.log("  failed:", e.message);
      if (e.stop) break;
    }
    await sleep(7000); // free tiers allow about 10 calls a minute
  }

  // Tell the pages which issues have a company file.
  for (const i of list.ipos) i.has_company = existsSync(path.join(OUT, i.slug + ".json"));
  await write(listFile, list);
  console.log(`Done. ${done} companies researched.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
