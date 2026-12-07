import { num, fmt, rupee, crore, times, pct, tone, date, when, todayIST, bucket, BUCKET_LABEL, esc, getJSON, logo, C, chartDefaults, demoBanner, money, issuePx, gmpLotProfit, listLotProfit, nowLotProfit, autoRefresh, fade, areaFill, valueLabels, glow, allotment, chanceText, oneIn, chanceTone, chanceNote } from "./common.js?v=202612070615";

import { snapshot, details as companyDetails, drawChart as drawCompanyChart } from "./company.js?v=202612070615";

const $ = (id) => document.getElementById(id);
const slug = new URLSearchParams(location.search).get("s");

const SUB_LABEL = { qib: "QIB", qib_ex_anchor: "QIB", nii: "NII", bnii: "bNII", snii: "sNII", retail: "Retail", rii: "Retail", employee: "Employee", shareholder: "Shareholder", total: "Total" };

async function main() {
  const main = $("main");
  if (!slug) { main.innerHTML = `<div class="loading">No IPO picked. <a href="./">See all IPOs</a></div>`; return; }

  // List and history at once; the detail file only when the updater saved one.
  const [l, h] = await Promise.allSettled([getJSON("data/ipos.json"), getJSON("data/history.json")]);
  if (l.status !== "fulfilled") { main.innerHTML = `<div class="loading">Could not load data. <a href="">Try again</a></div>`; return; }
  const list = l.value;
  const hist = h.status === "fulfilled" ? h.value : {};
  const listed = list.ipos.find((i) => i.slug === slug);
  // Detail file (IPO Guru) and AI company research, both only when saved.
  const [dr, cr] = await Promise.allSettled([
    listed && listed.has_details !== false ? getJSON(`data/details/${encodeURIComponent(slug)}.json`) : Promise.reject(),
    listed && listed.has_company ? getJSON(`data/company/${encodeURIComponent(slug)}.json`) : Promise.reject(),
  ]);
  const det = dr.status === "fulfilled" ? dr.value : null;
  const cdoc = cr.status === "fulfilled" ? cr.value : null;
  document.body.dataset.ready = "1";

  const row = list.ipos.find((i) => i.slug === slug);
  if (!row && !det) { main.innerHTML = `<div class="loading">This IPO is not in the last 3 months of data. <a href="./">See all IPOs</a></div>`; return; }

  // The list refreshes every run; details less often. Take live numbers from the list.
  const d = { ...(det?.data || {}), ...(row || {}) };
  const tl = { ...(det?.data?.timeline || {}), ...pick(row, ["open_date", "close_date", "allotment_date", "listing_date"]) };
  const issue = det?.data?.issue || {};
  const listing = { ...(det?.data?.listing || {}), ...pick(row, ["listing_price", "listing_gain_percent", "cmp", "current_gain_percent"]) };
  const company = det?.data?.company || null;
  const b = bucket(d);

  document.title = `${d.display_name || d.name} IPO · IPO Radar`;
  $("stamp").textContent = when(list.updated_at);
  if (list.demo) $("pulse").classList.add("off");

  const g = d.gmp || {};
  const priceBlock = b === "listed"
    ? `<label>Gain since issue</label><strong class="${tone(listing.current_gain_percent)}-t">${pct(listing.current_gain_percent)}</strong><small>Listed at ${rupee(listing.listing_price)} (${pct(listing.listing_gain_percent)}) · now ${rupee(listing.cmp)}</small><div class="lot-pill ${tone(nowLotProfit({ ...d, ...listing }))}">${money(nowLotProfit({ ...d, ...listing }))} <span>per lot now</span></div>`
    : g.price != null
      ? `<label>Grey-market premium</label><strong class="${tone(g.price)}-t">${rupee(g.price)} <span style="font-size:.5em">${pct(g.percentage)}</span></strong><small>Est. listing ${rupee(g.estimated_listing_price)} · ${esc(g.updated_at_label || when(g.updated_at))}</small><div class="lot-pill ${tone(gmpLotProfit(d))}">${money(gmpLotProfit(d))} <span>profit per lot · ${fmt(d.lot_size)} shares</span></div>`
      : `<label>Grey-market premium</label><strong style="color:var(--muted)">—</strong><small>No reading yet</small>`;

  main.innerHTML = `
    ${demoBanner(list)}
    <a class="back" href="./#${b}">← ${BUCKET_LABEL[b]}</a>
    <section class="d-hero">
      <div class="d-id">${logo(d)}<div>
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><span class="status ${b}">${BUCKET_LABEL[b]}</span><span class="tag ${d.type === "SME" ? "sme" : ""}" style="margin:0">${esc(d.type || "")}</span></div>
        <h1>${esc(d.display_name || d.name)}</h1>
        <div class="d-meta">${esc([d.sector, d.industry].filter(Boolean).join(" · ") || "Sector not classified yet")}</div>
      </div></div>
      <div class="d-price">${priceBlock}</div>
    </section>

    <aside class="edu-note" role="note"><b>For education only.</b> All numbers are based on market data and the unofficial grey-market premium. Profit shown is an estimate, not a tip or investment advice.</aside>

    ${chancePanel(d, det)}

    ${snapshot(cdoc, d, allotment(d, det))}

    ${steps(tl, d.dates_tba)}

    <section class="facts">${facts(d, issue, listing)}</section>

    ${calculator(d, listing, allotment(d, det))}

    <section class="grid2" style="margin-bottom:20px">
      <div class="panel"><h3>GMP trend</h3><p class="sub">Premium in ₹, each point is one update of this site</p><div class="chart" id="gmpWrap"><canvas id="gmpChart"></canvas></div></div>
      <div class="panel"><h3>Subscription</h3><p class="sub" id="subSub">Times subscribed, by investor category</p><div class="chart" id="subWrap"><canvas id="subChart"></canvas></div></div>
    </section>

    <section class="stack" id="company">${cdoc ? companyDetails(cdoc) : company ? companyBlocks(company, det) : companyPending(d)}</section>


    <p style="margin:24px 0 8px;font-size:14px;color:var(--muted)">Full page and RHP links: <a href="${esc(d.web_url || "https://www.ipoguru.in/")}" target="_blank" rel="noopener">${esc(d.name)} on IPO Guru ↗</a>${det ? ` · details fetched ${when(det.fetched_at)}` : ""}</p>
  `;

  wireCalc(d, listing);
  // Live: reload when the data file changes (GMP, subscription, prices).
  autoRefresh(() => list.updated_at, () => location.reload());

  if (!window.Chart) return;
  chartDefaults();
  gmpChart(hist[slug] || [], d);
  subChart(det?.data?.subscription_summary, d);
  if (cdoc) drawCompanyChart(cdoc);
  else if (company) finChart(company.financials);
}

const pick = (o, keys) => (o ? Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== null).map((k) => [k, o[k]])) : {});

function steps(tl, tba) {
  if (tba) return `<div class="panel" style="margin:24px 0">Dates not announced yet. They come out when the RHP is filed or the price band is set.</div>`;
  const today = todayIST();
  const list = [
    ["Opens", tl.open_date],
    ["Closes", tl.close_date],
    ["Allotment", tl.allotment_date],
    ["Shares in demat", tl.credit_to_demat_date || tl.refund_date],
    ["Listing", tl.listing_date],
  ];
  let nowIdx = -1;
  list.forEach(([, dt], i) => { if (dt && dt <= today) nowIdx = i; });
  return `<section class="steps">${list.map(([l, dt], i) => `<div class="step ${i < nowIdx ? "done" : ""} ${i === nowIdx ? "now" : ""}"><label>${l}</label><b>${dt ? date(dt) : "—"}</b></div>`).join("")}</section>`;
}

function facts(d, issue, listing) {
  const f = [
    ["Price band", d.price_band ? "₹" + d.price_band : "—"],
    ["Issue price", rupee(d.issue_price ?? issue.issue_price)],
    ["Lot size", d.lot_size ? fmt(d.lot_size) + " shares" : "—"],
    ["Min. investment", rupee(d.min_investment ?? issue.min_investment)],
    ["Issue size", crore(d.issue_size ?? issue.issue_size)],
    d.is_listed ? ["Profit / lot (listing)", money(listLotProfit({ ...d, ...listing }))] : ["Profit / lot (GMP)", money(gmpLotProfit(d))],
    ["Issue type", esc(issue.sale_type || "—")],
    ["Lists on", esc(issue.listing_on || (d.type === "SME" ? "SME platform" : "BSE, NSE"))],
    ["Subscribed", times(d.subscription_total)],
    ["Est. listing", rupee(d.gmp?.estimated_listing_price)],
    ["Listing price", rupee(listing.listing_price)],
    ["Price now", rupee(listing.cmp)],
  ];
  return f.map(([l, v]) => `<div class="fact"><label>${l}</label><b>${v}</b></div>`).join("");
}

function companyPending(d) {
  const recent = d.is_listed && d.listing_date && (Date.now() - new Date(d.listing_date)) / 864e5 <= 30;
  return `<div class="locked"><b>Company profit or loss, projects and health check.</b> ${!d.is_listed || recent
    ? "AI research for this IPO is not done yet. It runs with each data update (11:30 AM and 6:30 PM IST) and fills this page in."
    : "AI company research covers open, upcoming, closed and recently listed IPOs only."}</div>`;
}

function companyBlocks(company, det) {
  if (!det) return `<div class="locked">Company profile, financials and ratios for this issue are not on the free data plan. Dates, price, GMP, subscription and profit per lot above are live.</div>`;
  if (!company) return `<div class="locked"><b>Company financials, KPIs, strengths and risks</b> need the IPO Guru <b>Basic</b> plan (₹99/month). On the free plan this page shows dates, price, GMP and subscription only.</div>`;

  const kpis = (company.kpis || []).map(kpiPair).filter(Boolean);
  const fin = company.financials;
  const finRows = fin?.rows?.length
    ? `<div class="table-wrap"><table class="mini"><thead><tr><th>${esc(fin.unit || "₹ Crore")}</th>${fin.headers.map((h) => `<th class="r">${esc(h)}</th>`).join("")}</tr></thead><tbody>${fin.rows.map((r) => `<tr><td>${esc(r.metric)}</td>${r.data.map((v) => `<td class="r num">${esc(v ?? "—")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
    : fin?.text ? `<p>${esc(fin.text)}</p>` : `<div class="empty">No financials published.</div>`;

  const objects = company.objects_of_issue;
  const objList = objects?.items?.length
    ? `<ul style="margin:8px 0 0;padding-left:18px;color:var(--ink-2);font-size:14px">${objects.items.map((o) => `<li>${esc(typeof o === "string" ? o : o.text || o.name || Object.values(o).join(" — "))}</li>`).join("")}</ul>`
    : objects?.text ? `<p>${esc(objects.text)}</p>` : "";

  return `
    <div class="panel">
      <h3>Financials</h3><p class="sub">Restated, from the offer document. ${esc(fin?.unit || "₹ crore")}</p>
      <div class="chart tall" id="finWrap"><canvas id="finChart"></canvas></div>
      <div style="margin-top:14px">${finRows}</div>
    </div>
    <div class="grid2">
      <div class="panel prose"><h3>About the company</h3><p class="sub"></p>${(company.about || company.description || "").split(/\n+/).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join("") || "<p>—</p>"}${objList ? `<h3 style="margin-top:16px">Money will be used for</h3>${objList}` : ""}</div>
      <div class="panel"><h3>Key ratios</h3><p class="sub">As given in the offer document</p>${kpis.length ? `<table class="mini"><tbody>${kpis.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r num">${esc(v)}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">No KPIs published${"" }.</div>`}</div>
    </div>
    ${company.strengths?.length || company.risks?.length ? `<div class="lists">
      <div class="panel good"><h3>Strengths</h3><ul>${(company.strengths || []).map((s) => `<li>${esc(s)}</li>`).join("") || "<li>—</li>"}</ul></div>
      <div class="panel bad"><h3>Risks</h3><ul>${(company.risks || []).map((s) => `<li>${esc(s)}</li>`).join("") || "<li>—</li>"}</ul></div>
    </div>` : ""}`;
}

function kpiPair(k) {
  if (!k || typeof k !== "object") return null;
  const key = k.kpi ?? k.name ?? k.label ?? k.metric;
  const val = k.value ?? k.data ?? k.val;
  if (key != null && val != null) return [String(key), Array.isArray(val) ? val.join(" / ") : String(val)];
  const vals = Object.values(k).filter((v) => v != null);
  return vals.length >= 2 ? [String(vals[0]), String(vals[1])] : null;
}

// Profit calculator. Works on the free plan: lot size, price and GMP are enough.
function chancePanel(d, det) {
  const a = allotment(d, det);
  const cards = a.rows.map((r, n) => `<div class="ch-card${n === 0 ? " main" : ""}">
      <div class="ch-top"><span>${esc(r.label)}</span><small>${esc(r.range)}</small></div>
      <b class="ch-pct ch-${chanceTone(r.p)}">${chanceText(r.p)}</b>
      <em>${r.kind === "prop" ? `gets ~${chanceText(r.p)} of a bid` : oneIn(r.x)}${r.kind === "rough" ? ' · <span class="rough">rough</span>' : ""}</em>
      <div class="meter ch-${chanceTone(r.p)}"><i style="width:${Math.max(2, Math.round(r.p * 100))}%"></i></div>
      <p>${r.x === null ? "" : `<span class="num">${fmt(r.x)}×</span> subscribed. `}${esc(r.how)}</p>
    </div>`).join("");
  return `<section class="panel chance-panel" style="margin-bottom:20px" aria-labelledby="chT">
    <div class="ch-head"><div><h3 id="chT">Allotment chances</h3>
      <p class="sub">${esc(chanceNote(d))}${a.at ? ` · figures from ${esc(a.at)}` : ""}</p></div>
      <p class="ch-key"><span class="dot up"></span>50%+ <span class="dot mid"></span>10–50% <span class="dot down"></span>under 10%</p></div>
    ${cards ? `<div class="ch-grid">${cards}</div>` : `<div class="empty" style="padding:18px 0">${bucket(d) === "upcoming" ? esc(chanceNote(d)) : "No subscription figures yet."}</div>`}
    <p class="sub ch-how"><b>How it is worked out:</b> when a category gets more bids than shares, Retail and HNI shares go by a draw, so the chance is about 1 ÷ times subscribed. An estimate for education only: the registrar's draw decides.</p>
  </section>`;
}

function calculator(d, listing, a) {
  const px = issuePx(d), lot = num(d.lot_size);
  if (px === null || lot === null) return "";
  const listed = d.is_listed;
  const perShare = listed ? null : num(d.gmp?.price);
  const lotAmt = px * lot;
  const rows = [["1 lot", 1, "r"]];
  if (d.type === "SME") rows.push(["2 lots (SME min. retail)", 2, "r"]);
  else {
    const rMax = Math.max(1, Math.floor(200000 / lotAmt));
    const sMax = Math.max(rMax + 1, Math.floor(1000000 / lotAmt));
    rows.push(["Retail max (≤ ₹2 L)", rMax, "r"], ["Small HNI min", rMax + 1, "h"], ["Big HNI min (> ₹10 L)", sMax + 1, "h"]);
  }
  const chanceTd = (k) => {
    const r = k === "r" ? a.retail : a.nii;
    return `<td class="r num">${r ? `<b class="ch-${chanceTone(r.p)}">${chanceText(r.p)}</b>` : "—"}</td>`;
  };
  const head = listed
    ? `<th class="r">At listing</th><th class="r">If held till now</th>`
    : `<th class="r">Profit at GMP</th><th class="r hide-sm">Return</th>`;
  const cells = (n) => {
    if (listed) {
      const a = listLotProfit({ ...d, ...listing }), b = nowLotProfit({ ...d, ...listing });
      return `<td class="r num ${tone(a)}-t">${a === null ? "—" : money(a * n)}</td><td class="r num ${tone(b)}-t">${b === null ? "—" : money(b * n)}</td>`;
    }
    return perShare === null
      ? `<td class="r num">—</td><td class="r num hide-sm">—</td>`
      : `<td class="r num ${tone(perShare)}-t"><b>${money(perShare * lot * n)}</b></td><td class="r num hide-sm">${pct((perShare / px) * 100)}</td>`;
  };
  return `<section class="panel calc" style="margin-bottom:20px">
    <h3>Profit per lot</h3>
    <p class="sub">${listed ? "Real profit at the listing price and at today's price" : "If the share lists at today's grey-market price. Updates with every GMP change."} · 1 lot = ${fmt(lot)} shares × ${rupee(px)} = ${rupee(lotAmt)}</p>
    <div class="calc-in">
      <label for="lots">Lots you apply for</label>
      <input id="lots" type="number" min="1" max="500" value="1" inputmode="numeric">
      <div class="calc-out"><span>Invest</span><b class="num" id="cInv">${rupee(lotAmt)}</b></div>
      <div class="calc-out"><span>${listed ? "Profit if held" : "Expected profit"}</span><b class="num" id="cPro"></b></div>
    </div>
    <div class="table-wrap"><table class="mini"><thead><tr><th>Application</th><th class="r hide-sm">Lots</th><th class="r">Amount</th>${head}<th class="r">Chance</th></tr></thead>
    <tbody>${rows.map(([l, n, k]) => `<tr><td>${l}</td><td class="r num hide-sm">${n}</td><td class="r num">${rupee(lotAmt * n)}</td>${cells(n)}${chanceTd(k)}</tr>`).join("")}</tbody></table></div>
    <p class="sub" style="margin:10px 0 0">Based on today's market value. You get shares only if allotted, and GMP can change before listing. For education only, not a tip or advice.</p>
  </section>`;
}

function wireCalc(d, listing) {
  const inp = $("lots");
  if (!inp) return;
  const px = issuePx(d), lot = num(d.lot_size);
  const per = d.is_listed ? nowLotProfit({ ...d, ...listing }) : gmpLotProfit(d);
  const draw = () => {
    const n = Math.max(1, Math.min(500, Math.floor(num(inp.value) || 1)));
    $("cInv").textContent = rupee(px * lot * n);
    const p = $("cPro");
    p.textContent = per === null ? "—" : money(per * n);
    p.className = "num " + tone(per) + "-t";
  };
  inp.addEventListener("input", draw);
  draw();
}

function lotTable(lots) {
  if (!lots?.length) return "";
  return `<section class="panel" style="margin-bottom:20px"><h3>How much to apply</h3><p class="sub">Application size by category at the upper price band</p>
    <table class="mini"><thead><tr><th>Category</th><th class="r">Lots</th><th class="r">Shares</th><th class="r">Amount</th></tr></thead>
    <tbody>${lots.map((l) => `<tr><td>${esc(l.label)}</td><td class="r num">${fmt(l.lots)}</td><td class="r num">${fmt(l.shares)}</td><td class="r num">${rupee(l.amount)}</td></tr>`).join("")}</tbody></table></section>`;
}

function gmpChart(points, d) {
  const pts = points.filter((p) => p.gmp !== null);
  if (pts.length < 2) {
    const one = pts[0] || (d.gmp?.price != null ? { gmp: num(d.gmp.price) } : null);
    $("gmpWrap").innerHTML = `<div class="empty">${one ? `Only one reading so far: ${rupee(one.gmp)}. The trend line builds up with every update.` : "No grey-market readings for this issue."}</div>`;
    return;
  }
  const lab = (t) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", timeZone: "Asia/Kolkata" });
  const last = pts.length - 1;
  const col = pts[last].gmp >= pts[0].gmp ? C.up : C.down;
  new Chart($("gmpChart"), {
    type: "line",
    plugins: [glow, valueLabels],
    data: {
      labels: pts.map((p) => lab(p.t)),
      datasets: [{
        data: pts.map((p) => p.gmp), borderColor: col, backgroundColor: areaFill(col, 0.32),
        fill: true, tension: 0.38, borderWidth: 2.5, cubicInterpolationMode: "monotone",
        pointRadius: pts.map((_, i) => (i === last ? 5 : 0)), pointHoverRadius: 6,
        pointBackgroundColor: col, pointBorderColor: "#09090b", pointBorderWidth: 2,
      }],
    },
    options: {
      layout: { padding: { top: 22, right: 46 } },
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        glow: { color: col.replace(/^#/, "#") + "88", blur: 16 },
        valueLabels: { format: (v, i) => (i === last ? `₹${fmt(v)}` : ""), color: () => col },
        tooltip: { callbacks: { label: (c) => [`GMP ₹${c.raw} (${pct(pts[c.dataIndex].pct)})`, `Profit / lot ${money(c.raw * (num(d.lot_size) || 0))}`] } },
      },
      scales: {
        y: { beginAtZero: false, grace: "15%", ticks: { callback: (v) => "₹" + v, maxTicksLimit: 5 } },
        x: { grid: { display: false }, ticks: { maxTicksLimit: 5, maxRotation: 0 } },
      },
    },
  });
}

function subChart(sum, d) {
  const rows = [];
  if (sum && typeof sum === "object") {
    for (const [k, v] of Object.entries(sum)) {
      const key = k.toLowerCase();
      if (!SUB_LABEL[key]) continue;
      const val = num(v && typeof v === "object" ? v.times_value ?? v.times : v);
      if (val !== null) rows.push([SUB_LABEL[key], val]);
    }
    if (sum.updated_at_label) $("subSub").textContent = `Times subscribed, by investor category · ${sum.updated_at_label}`;
  }
  if (!rows.length && num(d.subscription_total) !== null) rows.push(["Total", num(d.subscription_total)]);
  if (!rows.length) { $("subWrap").innerHTML = `<div class="empty">Bidding has not started yet.</div>`; return; }
  const colOf = (r) => (r[0] === "Total" ? C.accent : r[1] >= 1 ? C.up : C.down);
  $("subWrap").style.height = Math.max(150, rows.length * 44 + 30) + "px";
  new Chart($("subChart"), {
    type: "bar",
    plugins: [valueLabels],
    data: {
      labels: rows.map((r) => r[0]),
      datasets: [{
        data: rows.map((r) => r[1]),
        backgroundColor: (ctx) => fade(colOf(rows[ctx.dataIndex]), { horizontal: true, faint: 0.15 })(ctx),
        hoverBackgroundColor: rows.map(colOf),
        borderRadius: 999, borderSkipped: false, barThickness: 16,
      }],
    },
    options: {
      indexAxis: "y",
      layout: { padding: { right: 64 } },
      plugins: {
        legend: { display: false },
        valueLabels: { format: (v) => `${fmt(v)}×`, color: (v, i) => colOf(rows[i]) },
        tooltip: { callbacks: { label: (c) => `${fmt(c.raw)}× subscribed` } },
      },
      scales: {
        x: { display: false, beginAtZero: true },
        y: { grid: { display: false }, ticks: { color: C.ink, font: { family: "'Inter', sans-serif", size: 13, weight: "500" } } },
      },
    },
  });
}

function finChart(fin) {
  if (!fin?.rows?.length) { const w = $("finWrap"); if (w) w.remove(); return; }
  const want = [/revenue|total income|income/i, /profit after tax|^pat|net profit/i, /net worth|equity/i, /borrow|debt/i, /asset/i];
  const picked = [];
  for (const re of want) {
    const r = fin.rows.find((x) => re.test(x.metric) && !picked.includes(x));
    if (r) picked.push(r);
  }
  if (!picked.length) { $("finWrap").remove(); return; }
  // Headers usually come newest first. Plot oldest to newest.
  const flip = fin.headers.length > 1 && yearOf(fin.headers[0]) > yearOf(fin.headers[fin.headers.length - 1]);
  const order = (a) => (flip ? [...a].reverse() : a);
  new Chart($("finChart"), {
    type: "bar",
    data: {
      labels: order(fin.headers).map((h) => "FY" + String(yearOf(h) || h).slice(-2)),
      datasets: picked.map((r, i) => {
        const col = C.series[i % C.series.length];
        return { label: r.metric, data: order(r.data).map(num), backgroundColor: fade(col, { faint: 0.25 }), hoverBackgroundColor: col, borderRadius: 6, borderSkipped: false, maxBarThickness: 34, categoryPercentage: 0.72, barPercentage: 0.86 };
      }),
    },
    options: {
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "top", align: "start" }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ₹${fmt(c.raw)} Cr` } } },
      scales: { y: { ticks: { callback: (v) => "₹" + fmt(v), maxTicksLimit: 6 } }, x: { grid: { display: false }, ticks: { color: C.ink, font: { size: 12, weight: "600" } } } },
    },
  });
}

const yearOf = (h) => { const m = String(h).match(/(19|20)\d\d/); return m ? Number(m[0]) : 0; };

main();
