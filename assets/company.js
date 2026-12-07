// Company facts gathered by AI (data/company/<slug>.json) and a plain health check.
// The health check shows facts with a colour each. It never says buy, apply, sell or hold.
import { num, fmt, esc, dateLong, C, valueLabels } from "./common.js?v=202612070615";

const cr = (v) => (num(v) === null ? "—" : `${num(v) < 0 ? "−" : ""}₹${fmt(Math.abs(Math.round(num(v) * 100) / 100))} Cr`);
const pc = (v, d = 1) => (v === null || !Number.isFinite(v) ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(d)}%`);
const plain = (v, d = 1) => (v === null || !Number.isFinite(v) ? "—" : `${v.toFixed(d)}%`);
const isFull = (p) => /^FY\s?'?\d{2,4}$/i.test(p.label.trim());

function years(c) {
  const all = c?.financials?.periods || [];
  return { all, full: all.filter(isFull) };
}

// ---------- health check ----------

function check(name, value, tone, why) { return { name, value, tone, why }; }
const band = (v, good, ok) => (v === null ? "flat" : v >= good ? "up" : v >= ok ? "mid" : "down");
const cagr = (a, b, n) => (a > 0 && b > 0 && n > 0 ? (Math.pow(b / a, 1 / n) - 1) * 100 : null);

export function healthChecks(c, d, alloc) {
  const { full } = years(c);
  const last = full.at(-1), prev = full.at(-2), first = full[0];
  const now = [], long = [];

  if (last && num(last.pat) !== null) {
    const p = num(last.pat);
    now.push(check("Profit or loss", `${p >= 0 ? "Profit" : "Loss"} ${cr(Math.abs(p))} in ${last.label}`, p > 0 ? "up" : "down",
      p > 0 ? "The company made money in its last full year." : "The company lost money in its last full year."));
  }
  // A newer part-year (like "6M FY26") after the last full year.
  const { all } = years(c);
  const stub = all.at(-1) && !isFull(all.at(-1)) ? all.at(-1) : null;
  if (stub && num(stub.pat) !== null) {
    const p = num(stub.pat);
    now.push(check(`Latest part-year (${stub.label})`, `${p >= 0 ? "Profit" : "Loss"} ${cr(Math.abs(p))}`, p >= 0 ? "flat" : "down",
      p >= 0 ? "Profit in the months after the last full year." : "The company lost money in the most recent months the RHP covers."));
  }
  const pats = full.map((p) => num(p.pat)).filter((x) => x !== null);
  if (pats.length >= 2) {
    const rising = pats.every((v, i) => i === 0 || v > pats[i - 1]);
    const fell = pats.at(-1) < pats.at(-2);
    now.push(check("Profit trend", pats.map((v) => fmt(Math.round(v))).join(" → ") + " Cr", rising ? "up" : fell ? "down" : "mid",
      rising ? "Profit went up every year." : fell ? "Profit fell in the last year." : "Profit went up and down."));
  }
  if (last && prev && num(prev.revenue) > 0 && num(last.revenue) !== null) {
    const g = (num(last.revenue) / num(prev.revenue) - 1) * 100;
    now.push(check("Sales growth", `${pc(g)} in ${last.label}`, g >= 15 ? "up" : g >= 0 ? "mid" : "down", "Change in revenue from the year before."));
  }
  if (last && num(last.revenue) > 0 && num(last.pat) !== null) {
    const m = (num(last.pat) / num(last.revenue)) * 100;
    now.push(check("Profit margin", `${plain(m)} of sales`, band(m, 10, 3), "How much of each ₹100 of sales is left as profit."));
  }
  if (last && num(last.net_worth) > 0 && num(last.total_debt) !== null) {
    const de = num(last.total_debt) / num(last.net_worth);
    now.push(check("Debt", de === 0 ? "No debt" : `${de.toFixed(2)}× of net worth`, de <= 0.5 ? "up" : de <= 1.5 ? "mid" : "down",
      "Loans compared with the owners' money. Lower is safer."));
  }
  if (last && num(last.net_worth) > 0 && num(last.pat) !== null) {
    const roe = (num(last.pat) / num(last.net_worth)) * 100;
    now.push(check("Return on equity (ROE)", plain(roe), band(roe, 15, 8), "Profit for each ₹100 of the owners' money."));
  }
  const mc = num(c.market_cap_cr), size = num(d.issue_size);
  const mcOk = mc > 0 && (!size || (mc >= size && mc <= size * 25));
  if (mcOk && last && num(last.pat) > 0 && mc / num(last.pat) >= 2 && mc / num(last.pat) <= 150) {
    const pe = mc / num(last.pat);
    now.push(check("Price vs profit (P/E)", `${pe.toFixed(1)}× at the upper price band`, "flat",
      "What you pay for each ₹1 of yearly profit. Compare it with listed companies in the same business."));
  }

  const fresh = num(c.issue?.fresh_cr) ?? 0, ofs = num(c.issue?.ofs_cr) ?? 0;
  if (fresh + ofs > 0) {
    const share = (ofs / (fresh + ofs)) * 100;
    now.push(check("Where the IPO money goes", ofs === 0 ? "All new money into the company" : `${share.toFixed(0)}% to existing owners (OFS)`,
      share === 0 ? "up" : share <= 50 ? "mid" : "down",
      "Fresh issue money goes into the company. OFS money goes to the people selling their shares."));
  }
  const qib = num(alloc?.rows?.find((r) => r.key === "qib")?.x);
  if (qib !== null) {
    const open = (d.status || "").toLowerCase() === "open";
    now.push(check("Big investors (QIB)", `${fmt(qib)}× subscribed${open ? " so far" : ""}`, open ? (qib >= 1 ? "mid" : "flat") : band(qib, 10, 1),
      "How much mutual funds, banks and other institutions bid. They usually bid most on the last day."));
  }
  const g = num(d.gmp?.percentage);
  if (g !== null && !d.is_listed) {
    now.push(check("Grey market (GMP)", `${pc(g, 2)}`, g >= 10 ? "up" : g >= 0 ? "mid" : "down", "Unofficial premium traders pay before listing. It changes often."));
  }
  const ph = num(c.promoter_holding_post);
  if (ph !== null) {
    now.push(check("Promoter holding after IPO", `${fmt(ph)}%`, band(ph, 50, 35), "How much the founders keep. A big share means they stay invested."));
  }

  // Long term
  if (first && last && first !== last) {
    const n = full.length - 1;
    const sg = cagr(num(first.revenue), num(last.revenue), n);
    if (sg !== null) long.push(check(`Sales growth, ${first.label}–${last.label}`, `${pc(sg)} a year`, band(sg, 15, 5), "Average yearly growth of revenue."));
    const a = num(first.pat), b = num(last.pat);
    if (a !== null && b !== null) {
      const pg = cagr(a, b, n);
      long.push(pg !== null
        ? check(`Profit growth, ${first.label}–${last.label}`, `${pc(pg)} a year`, band(pg, 15, 5), "Average yearly growth of profit.")
        : check(`Profit, ${first.label}–${last.label}`, `${cr(a)} → ${cr(b)}`, b > 0 && a <= 0 ? "mid" : b <= 0 ? "down" : "flat",
          b > 0 && a <= 0 ? "Moved from loss to profit." : "Not in profit at the end of the period."));
    }
  }
  if (c.projects?.length) long.push(check("New projects and plans", `${c.projects.length} named`, "flat", c.projects.join(" · ")));
  const growthObj = (c.objects || []).filter((o) => /plant|capacity|expan|capex|machin|facility|factory|unit|acqui|setting up|new /i.test(o.purpose));
  if (c.objects?.length) long.push(check("IPO money for growth", growthObj.length ? `${growthObj.length} of ${c.objects.length} uses are for growth` : "No growth spending named",
    growthObj.length ? "up" : "mid", "Money spent on new capacity can grow the business; money for debt or general use does less for growth."));

  return { now, long };
}

const TONE_WORD = { up: "Good sign", mid: "Watch", down: "Weak", flat: "Info" };

function checkRows(list) {
  return list.map((k) => `<div class="hc-row hc-${k.tone}">
      <span class="hc-dot" aria-label="${TONE_WORD[k.tone]}"></span>
      <div class="hc-name"><b>${esc(k.name)}</b><small>${esc(k.why)}</small></div>
      <div class="hc-val num">${esc(k.value)}</div>
      <span class="hc-tag">${TONE_WORD[k.tone]}</span>
    </div>`).join("");
}

// Profit headline + health check: shown high on the IPO page.
export function snapshot(doc, d, alloc) {
  if (!doc) return "";
  const c = doc.data;
  const { full, all } = years(c);
  const last = full.at(-1) || all.at(-1), prev = full.at(-2);
  const { now, long } = healthChecks(c, d, alloc);
  const count = (t) => [...now, ...long].filter((k) => k.tone === t).length;
  let head = `<div class="pl pl-flat"><span>Profit or loss</span><b>Not found</b><small>The AI found no profit figures. Check the RHP.</small></div>`;
  if (last && num(last.pat) !== null) {
    const p = num(last.pat);
    const q = prev ? num(prev.pat) : null;
    let vs = "";
    if (q !== null && q > 0 && p > 0) { const ch = ((p - q) / q) * 100; vs = `${ch >= 0 ? "Up" : "Down"} ${Math.abs(ch).toFixed(0)}% from ${esc(prev.label)}`; }
    else if (q !== null && q > 0 && p <= 0) vs = `Was a profit of ${cr(q)} in ${esc(prev.label)}`;
    else if (q !== null && q < 0 && p > 0) vs = `Was a loss of ${cr(Math.abs(q))} in ${esc(prev.label)}`;
    else if (q !== null && q < 0 && p < 0) vs = `Loss ${Math.abs(p) > Math.abs(q) ? "grew" : "shrank"} from ${cr(Math.abs(q))} in ${esc(prev.label)}`;
    head = `<div class="pl ${p >= 0 ? "pl-up" : "pl-down"}"><span>${p >= 0 ? "In profit" : "In loss"} · ${esc(last.label)}</span>
      <b class="num">${cr(p)}</b>
      <small>${vs ? vs + " · " : ""}sales ${cr(last.revenue)}</small></div>`;
  }
  return `<section class="panel hc-panel" aria-labelledby="hcT">
    <div class="ch-head"><div><h3 id="hcT">Company health check</h3>
      <p class="sub">Facts from the offer document, each marked good, watch or weak. ${aiLine(doc)}</p></div>
      <p class="ch-key"><span class="dot up"></span>${count("up")} good <span class="dot mid"></span>${count("mid")} watch <span class="dot down"></span>${count("down")} weak</p></div>
    ${c.checks?.length ? `<div class="hc-warn"><b>Check this data:</b> ${c.checks.map(esc).join(" ")}</div>` : ""}
    <div class="hc-top">${head}</div>
    ${now.length ? `<h4 class="hc-h">Right now</h4><div class="hc-list">${checkRows(now)}</div>` : ""}
    ${long.length ? `<h4 class="hc-h">For the long term</h4><div class="hc-list">${checkRows(long)}</div>` : ""}
    <p class="hc-note"><b>Not advice.</b> This page does not tell you to apply, sell or hold. It lists facts and simple rules of thumb so you can judge for yourself. Read the RHP, and talk to a SEBI-registered adviser if you want advice.</p>
  </section>`;
}

function aiLine(doc) {
  return `Gathered by AI (${esc(doc.provider || "AI")}) from public sources on ${dateLong(doc.fetched_at)}${doc.data.confidence ? `, ${esc(doc.data.confidence)} confidence` : ""}. AI can make mistakes: check the numbers in the RHP.`;
}

// Full company details: about, projects, use of money, financials, strengths and risks, sources.
export function details(doc) {
  const c = doc.data;
  const { all } = years(c);
  const metrics = [["Revenue", "revenue"], ["EBITDA", "ebitda"], ["Profit after tax", "pat"], ["Net worth", "net_worth"], ["Total debt", "total_debt"], ["Total assets", "total_assets"]]
    .filter(([, k]) => all.some((p) => num(p[k]) !== null));
  const table = all.length ? `<div class="table-wrap"><table class="mini"><thead><tr><th>₹ crore</th>${all.map((p) => `<th class="r">${esc(p.label)}</th>`).join("")}</tr></thead>
    <tbody>${metrics.map(([n, k]) => `<tr><td>${n}</td>${all.map((p) => `<td class="r num ${k === "pat" && num(p[k]) < 0 ? "down-t" : ""}">${num(p[k]) === null ? "—" : fmt(Math.round(num(p[k]) * 100) / 100)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : "";
  const facts = [["Founded", c.founded], ["Head office", c.location], ["Promoters", c.promoters],
    ["Promoter holding", c.promoter_holding_pre !== null || c.promoter_holding_post !== null ? `${c.promoter_holding_pre ?? "—"}% before → ${c.promoter_holding_post ?? "—"}% after` : null],
    ["Fresh issue", c.issue?.fresh_cr !== null ? cr(c.issue.fresh_cr) : null], ["Offer for sale", c.issue?.ofs_cr !== null ? cr(c.issue.ofs_cr) : null],
    ["Market cap (upper band)", c.market_cap_cr !== null ? cr(c.market_cap_cr) : null]].filter(([, v]) => v);
  const ul = (a) => `<ul>${a.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`;
  return `
    <div class="ai-badge">AI research · ${aiLine(doc)}</div>
    <div class="grid2">
      <div class="panel prose"><h3>What the company does</h3><p class="sub"></p>
        ${c.about ? `<p>${esc(c.about)}</p>` : "<p>—</p>"}
        ${c.business?.length ? `<div class="pills">${c.business.map((b) => `<span>${esc(b)}</span>`).join("")}</div>` : ""}
        ${facts.length ? `<table class="mini kv" style="margin-top:12px"><tbody>${facts.map(([k, v]) => `<tr><td>${k}</td><td class="r">${esc(v)}</td></tr>`).join("")}</tbody></table>` : ""}
      </div>
      <div class="panel"><h3>New projects and plans</h3><p class="sub">From the RHP and recent news</p>
        ${c.projects?.length ? `<div class="lists plain">${ul(c.projects)}</div>` : `<div class="empty">No new projects found.</div>`}
        <h3 style="margin-top:18px">IPO money will be used for</h3>
        ${c.objects?.length ? `<table class="mini kv" style="margin-top:8px"><tbody>${c.objects.map((o) => `<tr><td style="white-space:normal">${esc(o.purpose)}</td><td class="r num">${o.amount_cr === null ? "—" : cr(o.amount_cr)}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">Not found.</div>`}
      </div>
    </div>
    <div class="panel">
      <h3>Profit and sales by year</h3><p class="sub">${esc(c.financials.basis || "From the offer document")} · ₹ crore</p>
      ${all.length ? `<div class="chart tall" id="coWrap"><canvas id="coChart" aria-label="Revenue and profit by year"></canvas></div><div style="margin-top:14px">${table}</div>` : `<div class="empty">No financial figures found.</div>`}
    </div>
    ${c.strengths?.length || c.risks?.length ? `<div class="lists">
      <div class="panel good"><h3>Strengths</h3>${ul(c.strengths.length ? c.strengths : ["—"])}</div>
      <div class="panel bad"><h3>Risks</h3>${ul(c.risks.length ? c.risks : ["—"])}</div>
    </div>` : ""}
    ${c.sources?.length ? `<div class="panel"><h3>Sources the AI used</h3><ol class="src">${c.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener nofollow">${esc(s.title)}</a></li>`).join("")}</ol>${c.notes ? `<p class="sub" style="margin-top:8px">AI note: ${esc(c.notes)}</p>` : ""}</div>` : ""}`;
}

export function drawChart(doc) {
  const el = document.getElementById("coChart");
  const { all } = years(doc?.data);
  if (!el || !all.length || !window.Chart) return;
  const pat = all.map((p) => num(p.pat));
  new Chart(el, {
    type: "bar",
    plugins: [valueLabels],
    data: {
      labels: all.map((p) => p.label),
      datasets: [
        { label: "Revenue", data: all.map((p) => num(p.revenue)), backgroundColor: "rgba(90,169,255,.75)", hoverBackgroundColor: C.series[2], borderRadius: 6, borderSkipped: false, maxBarThickness: 40, categoryPercentage: 0.7, barPercentage: 0.85 },
        { label: "Profit after tax", data: pat, backgroundColor: pat.map((v) => (v < 0 ? C.down : C.up)), borderRadius: 6, borderSkipped: false, maxBarThickness: 40, categoryPercentage: 0.7, barPercentage: 0.85 },
      ],
    },
    options: {
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "top", align: "start" },
        tooltip: { callbacks: { label: (x) => `${x.dataset.label}: ₹${fmt(x.raw)} Cr` } },
        valueLabels: { size: 10, format: (v) => fmt(Math.round(v)), color: (v, i, di) => (di === 1 ? (v < 0 ? C.down : C.up) : C.muted) },
      },
      scales: { y: { grace: "6%", ticks: { callback: (v) => "₹" + fmt(v), maxTicksLimit: 6 } }, x: { grid: { display: false }, ticks: { color: C.ink, font: { size: 12, weight: "600" } } } },
    },
  });
}
