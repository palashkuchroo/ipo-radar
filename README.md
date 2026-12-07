# IPO Radar

A live tracker for Indian IPOs (Mainboard + SME, NSE and BSE).

**Live:** https://ipo-radar-india.vercel.app

- **Home:** every open, upcoming, closed and recently listed IPO. GMP, **profit per lot**, price band, lot size, minimum investment, subscription. Charts for grey-market premium and listing gains.
- **Allotment chances:** for every open and closed issue, the chance of getting shares in each category, Retail first, then HNI, Employee, Shareholder, QIB. When a category is oversubscribed, Retail and HNI go by a draw, so the chance is about 1 ÷ times subscribed; QIB is shared in proportion. Shown as Retail chance + HNI chance columns in the Open and Closed tabs of the companies table (top of the home page), in the calculator (for the category your amount falls in) and on each IPO page. If the data has no category split yet, a rough figure from the overall subscription is shown and marked "rough".
- **Company health check (AI research):** `scripts/company-ai.mjs` asks an AI with web search to read the RHP/DRHP and public sources for each open, upcoming, closed and recently listed IPO: Groq `openai/gpt-oss-120b` with its built-in browser search (repo secret `GROQ_API_KEY`, free at console.groq.com), or Gemini with Google Search as backup (`GEMINI_API_KEY`; free keys may have no search quota, then Gemini is skipped). It saves profit or loss by year, what the company does, new projects, where the IPO money goes, strengths, risks and sources to `data/company/<slug>.json`, and checks the issue size against exchange data (a mismatch marks the data low confidence and shows a warning). The IPO page shows a profit/loss headline and a health check: each fact marked good, watch or weak. It never says apply, sell or hold.
- **Profit per lot:** GMP × lot size for live issues; real profit at listing and today for listed ones. A calculator on the home page (pick company + lots) and on each IPO page shows money needed and profit for any number of lots.
- **Live:** open pages re-check the data every 5 minutes and update by themselves.
- **IPO page** (`ipo.html?s=<slug>`): allotment chance per category, timeline, all issue numbers, profit calculator, GMP trend chart, subscription by category chart, 3-year financials chart + table, key ratios, strengths and risks, lot calculator.
- **Auto update:** a GitHub Action runs five times a day (9:47 AM to 6:47 PM IST), pulls fresh data, and commits it to `data/`. Each run waits for the next time and starts it (`scripts/next-run.mjs`), because GitHub's own schedule did not fire for this repo; the schedule stays only as a backup. If the IPO API gives nothing (free quota used up), the run reads GMP and overall subscription from a public live GMP table instead (`scripts/web-fallback.mjs`), so prices keep moving; the split by category waits for the API. The hosted site reads `data/` straight from this repo, so new data shows without a redeploy.

Data comes from the [IPO Guru API](https://www.ipoguru.in/ipo-gmp-details-developer-api). The site credits it on every page, as their terms ask.

## Stack

Plain HTML, CSS and JavaScript. Chart.js from a CDN. Node 20 script for the updater. No build step, no dependencies.

## Go live

1. Get a free API key: email info@ipoguru.in (subject "API Plan Request") or sign up at ipoguru.in/developer/login.
2. In the repo: **Settings → Secrets and variables → Actions → New repository secret**, name `IPOGURU_API_KEY`.
3. Host the folder on any static host (it is on Vercel: `vercel deploy --prod`). The page reads data from this repo on GitHub.
4. **Actions → Update IPO data → Run workflow** once. After that it runs on its own.

The first real run replaces the demo data. The yellow "Demo data" banner goes away by itself.

### Plans

| Plan | Cost | What you get here |
|---|---|---|
| Free | ₹0 | IPO list, dates, price, GMP, total subscription. 10 calls a day. |
| Basic | ₹99/month | + company financials, ratios, strengths/risks, lot calculator |
| Standard | ₹299/month | + more calls a day (set repo variable `MAX_CALLS`, e.g. 20) |

On the free plan each run uses 2 calls (1 list + 1 IPO detail, oldest detail first), so 5 runs a day (9:47, 11:47, 13:47, 15:47, 18:47 IST) fit the quota. The GMP trend chart is built by this site from its own runs, so it works on the free plan too.

## Run locally

```bash
python3 -m http.server 4900      # open http://localhost:4900
node scripts/demo.mjs            # rebuild the made-up demo data
node scripts/bump-version.mjs    # after editing assets/, so browsers load the new files
IPOGURU_API_KEY=xxx node scripts/update.mjs   # pull real data
```

Open it over http. Opening `index.html` as a file blocks the data fetch.

## Layout

```
index.html            home: board + charts
ipo.html              one IPO
assets/common.js      number/date helpers, chart theme
assets/home.js        home page
assets/detail.js      IPO page
assets/style.css
data/ipos.json        IPO list (written by the updater)
data/details/*.json   one file per IPO
data/history.json     GMP + subscription points, one per run
scripts/update.mjs    updater (runs in GitHub Actions)
scripts/demo.mjs      demo data
.github/workflows/update.yml
```

## Status

- Site, charts, updater and workflow done and tested with demo data.
- Real API not tested yet (needs a key). Field names follow the published v2 docs.
- GMP is unofficial grey-market data. Nothing here is investment advice.
