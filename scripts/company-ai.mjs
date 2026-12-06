// Gathers company facts for each live IPO with an AI that can search the web,
// and writes them to data/company/<slug>.json.
//
//   GROQ_API_KEY=xxx   node scripts/company-ai.mjs     (Groq compound + web search, free tier)
//   OPENAI_API_KEY=xxx node scripts/company-ai.mjs     (ChatGPT + web search, paid)
//   GEMINI_API_KEY=xxx node scripts/company-ai.mjs     (Gemini + Google Search; needs a key with search quota)
//
// Any mix of keys may be set: Groq first, then ChatGPT, then Gemini. A provider
// that runs out of quota is skipped for the rest of the run.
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
const OPENAI = process.env.OPENAI_API_KEY;
const MAX = Number(process.env.MAX_AI || 10);
const ONLY = process.env.ONLY || "";
const REFRESH_DAYS = 10;

if (!GEMINI && !GROQ && !OPENAI) {
  console.log("No GROQ_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY. Skipping company research.");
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

How to search: open at most 3 web pages. Do not open the full RHP or DRHP PDF (it is too long);
the abridged prospectus, the exchange IPO notice, and IPO summary or news pages are fine.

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
// Groq models to use, in order. Each has its own daily token limit on the free tier.
const groqModels = (process.env.GROQ_MODEL ? [process.env.GROQ_MODEL] : ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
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
  // gpt-oss on Groq has a built-in web search tool; groq/compound searches on its own.
  const model = groqModels[0];
  if (!model) throw Object.assign(new Error("Groq daily limits used up"), { stop: true });
  let content = text;
  let res, errText = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const body = { model, temperature: 0.1, max_completion_tokens: 4000, messages: [{ role: "user", content }] };
    if (model.startsWith("openai/gpt-oss")) Object.assign(body, { tools: [{ type: "browser_search" }] });
    res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + GROQ, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) break;
    errText = await res.text();
    if (res.status === 429) {
      // Free tier: 8,000 tokens a minute. A long wait means the daily limit is used up.
      const wait = Number(res.headers.get("retry-after")) || 60;
      console.log("  Groq 429: " + ((errText.match(/"message":"([^"]+)"/) || [])[1] || "").slice(0, 200));
      if (wait > 900) {
        // This model's daily tokens are used up: move to the next model, if any.
        groqModels.shift();
        if (!groqModels.length) throw Object.assign(new Error(`Groq daily limit reached (retry in ${Math.round(wait / 60)} min)`), { stop: true });
        console.log("  switching to " + groqModels[0]);
        return askGroq(text);
      }
      console.log(`  Groq busy, waiting ${wait + 2}s`);
      await sleep((wait + 2) * 1000);
      continue;
    }
    if (res.status === 400 && /context_length_exceeded|output_parse_failed|tool_use_failed/.test(errText)) {
      console.log("  Groq: " + (errText.match(/"code":"([a-z_]+)"/) || [])[1] + ", trying again with a shorter search");
      content = text + "\n\nKeep it short: open only 1 or 2 small web pages, no PDF files.";
      await sleep(30000);
      continue;
    }
    break;
  }
  if (!res.ok) throw new Error("Groq " + res.status + " " + errText.slice(0, 200));
  const j = await res.json();
  if (j.usage) console.log(`  tokens: ${j.usage.total_tokens}`);
  const msg = j.choices?.[0]?.message || {};
  // URLs the search tool opened, as extra sources.
  const seen = new Set();
  const sources = [];
  for (const t of msg.executed_tools || []) {
    for (const u of String(t.output || "").match(/https?:\/\/[^\s"'<>)\]]+/g) || []) {
      const url = u.replace(/[.,;]+$/, "");
      if (!seen.has(url) && !/groq\.com|bing\.com|google\.com\/search|exa\.ai\/search/.test(url)) { seen.add(url); sources.push({ title: new URL(url).hostname, url }); }
    }
  }
  return { text: msg.content || "", sources: sources.slice(0, 6), provider: "Groq", model };
}

async function askOpenAI(text) {
  const model = process.env.OPENAI_MODEL || "gpt-5-mini";
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: "Bearer " + OPENAI, "Content-Type": "application/json" },
    body: JSON.stringify({ model, tools: [{ type: "web_search" }], input: text }),
  });
  if (res.status === 429 || res.status === 401) {
    const t = await res.text();
    throw Object.assign(new Error("OpenAI " + res.status + " " + ((t.match(/"code":\s*"([a-z_]+)"/) || [])[1] || "")), { stop: true });
  }
  if (!res.ok) throw new Error("OpenAI " + res.status + " " + (await res.text()).slice(0, 200));
  const j = await res.json();
  let out = j.output_text || "";
  const sources = [];
  for (const o of j.output || []) {
    if (o.type !== "message") continue;
    for (const c of o.content || []) {
      if (!j.output_text && c.text) out += c.text;
      for (const a of c.annotations || []) if (a.type === "url_citation" && a.url && !sources.some((x) => x.url === a.url)) sources.push({ title: a.title || new URL(a.url).hostname, url: a.url.replace(/[?&]utm_source=openai/, "") });
    }
  }
  if (j.usage) console.log(`  tokens: ${j.usage.total_tokens}`);
  return { text: out, sources: sources.slice(0, 6), provider: "ChatGPT", model };
}

// ---------- parse + check ----------

function parseJSON(text) {
  text = text.replace(/【[^】]*】/g, "");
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
    .map((s) => (s && typeof s.url === "string" ? { ...s, url: s.url.replace(/\\/g, "").trim() } : s))
    .filter((s) => s && /^https?:\/\//.test(s.url || ""))
    // Search-engine result pages are not sources.
    .filter((s) => !/(exa\.ai\/search|bing\.com\/search|google\.[a-z.]+\/search|duckduckgo\.com)/.test(s.url))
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

// Cross-check against the exchange data we already have. A big gap in issue
// size usually means the AI read about a different company or issue.
export function verify(i, data) {
  const warn = [];
  const size = toNum(i.issue_size);
  const ai = (toNum(data.issue?.fresh_cr) ?? 0) + (toNum(data.issue?.ofs_cr) ?? 0);
  if (size && ai && Math.abs(ai - size) / size > 0.1) warn.push(`Issue size from AI (₹${ai} Cr) does not match exchange data (₹${size} Cr).`);
  // Market cap must be bigger than the issue and not wildly so; else it is a unit slip.
  const mc = toNum(data.market_cap_cr);
  const pat = toNum(data.financials.periods.filter((p) => /^FY/i.test(p.label) && !/M/i.test(p.label)).at(-1)?.pat);
  if (mc !== null && ((size && (mc < size || mc > size * 25)) || (pat > 0 && (mc / pat < 2 || mc / pat > 150)))) {
    data.market_cap_cr = null;
    data.notes = [data.notes, "Market cap from the AI looked wrong and was left out."].filter(Boolean).join(" ");
  }
  if (!data.financials.periods.length) warn.push("No yearly figures found.");
  if (!data.sources.length) warn.push("No sources given.");
  if (warn.length) {
    data.confidence = "low";
    data.checks = warn;
  } else data.checks = [];
  return data;
}

// ---------- run ----------

const offProviders = new Set();

async function research(i) {
  const text = prompt(i);
  // Groq first when its key is set (its free tier includes web search), then Gemini.
  const tries = [GROQ && askGroq, OPENAI && askOpenAI, GEMINI && !geminiOff && askGemini].filter((f) => f && !offProviders.has(f.name));
  if (!tries.length) throw Object.assign(new Error("no AI with web search left for this run"), { stop: true });
  let lastErr;
  for (const ask of tries) {
    try {
      const r = await ask(text);
      const data = verify(i, clean(parseJSON(r.text), r.sources));
      if (!data.about && !data.financials.periods.length) throw new Error("empty answer");
      return { fetched_at: new Date().toISOString(), provider: r.provider, model: r.model, data };
    } catch (e) {
      lastErr = e;
      console.log(`  ${ask.name}: ${e.message}`);
      // Out of quota: skip this provider for the rest of the run, try the next one.
      if (e.stop) offProviders.add(ask.name);
    }
  }
  if ([GROQ && "askGroq", OPENAI && "askOpenAI", GEMINI && "askGemini"].filter(Boolean).every((n) => offProviders.has(n) || (n === "askGemini" && geminiOff)))
    throw Object.assign(lastErr || new Error("no AI left"), { stop: true });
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
    // Groq's free tier allows 8,000 tokens a minute, and one company uses more,
    // so give the limit time to refill between companies.
    await sleep(Number(process.env.AI_GAP_MS || (GROQ ? 60000 : 7000)));
  }

  // Tell the pages which issues have a company file.
  for (const i of list.ipos) i.has_company = existsSync(path.join(OUT, i.slug + ".json"));
  await write(listFile, list);
  console.log(`Done. ${done} companies researched.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
