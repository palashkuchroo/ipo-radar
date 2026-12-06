import { num, fmt, rupee, crore, times, pct, tone, date, when, bucket, BUCKET_LABEL, esc, getJSON, logo, C, chartDefaults, demoBanner, money, gmpLotProfit, listLotProfit, nowLotProfit, autoRefresh, fade, valueLabels, allotment, chanceText, oneIn, chanceTone, chanceNote } from "./common.js?v=202612062110";

const state = { data: null, tab: null, board: "all", q: "", det: {} };
const $ = (id) => document.getElementById(id);

const ORDER = ["open", "upcoming", "closed", "listed"];

const COLS = {
  live: [
    ["Company", (i) => company(i)],
    ["Dates", (i) => i.dates_tba ? "TBA" : `<span class="num">${date(i.open_date)} – ${date(i.close_date)}</span>`],
    ["Price band", (i) => i.price_band ? `<span class="num">₹${esc(i.price_band)}</span>` : "—", "r"],
    ["Min. invest", (i) => `<span class="num">${rupee(i.min_investment)}</span><br><small class="num" style="color:var(--muted)">${fmt(i.lot_size)} sh</small>`, "r"],
    ["GMP", (i) => gmpCell(i), "r"],
    ["Profit / lot", (i) => profitCell(gmpLotProfit(i), i), "r"],
    ["Subscribed", (i) => subCell(i), "r"],
  ],
  closed: [
    ["Company", (i) => company(i)],
    ["Lists on", (i) => `<span class="num">${date(i.listing_date)}</span>`],
    ["Issue price", (i) => `<span class="num">${rupee(i.issue_price ?? i.price_max)}</span>`, "r"],
    ["Size", (i) => `<span class="num">${crore(i.issue_size)}</span>`, "r"],
    ["GMP", (i) => gmpCell(i), "r"],
    ["Profit / lot", (i) => profitCell(gmpLotProfit(i), i), "r"],
    ["Subscribed", (i) => subCell(i), "r"],
  ],
  listed: [
    ["Company", (i) => company(i)],
    ["Listed", (i) => `<span class="num">${date(i.listing_date)}</span>`],
    ["Issue price", (i) => `<span class="num">${rupee(i.issue_price ?? i.price_max)}</span><br><small class="num" style="color:var(--muted)">${times(i.subscription_total)} subscribed</small>`, "r"],
    ["Listing day", (i) => `<span class="chip ${tone(i.listing_gain_percent)}">${pct(i.listing_gain_percent)}</span><br><small class="num" style="color:var(--muted)">at ${rupee(i.listing_price)}</small>`, "r"],
    ["Profit / lot", (i) => profitCell(listLotProfit(i), i, "at listing"), "r"],
    ["Today", (i) => `<span class="chip ${tone(i.current_gain_percent)}">${pct(i.current_gain_percent)}</span><br><small class="num" style="color:var(--muted)">at ${rupee(i.cmp)}</small>`, "r"],
    ["Profit / lot now", (i) => profitCell(nowLotProfit(i), i, "if held"), "r"],
  ],
};
COLS.open = COLS.upcoming = COLS.live;

function company(i) {
  const meta = [i.sector, i.industry].filter(Boolean).join(" · ");
  return `<div class="co">${logo(i)}<div><b>${esc(i.display_name || i.name)}<span class="tag ${i.type === "SME" ? "sme" : ""}">${esc(i.type)}</span></b><small>${esc(meta || "—")}</small></div></div>`;
}
function profitCell(v, i, note = "at GMP") {
  if (v === null) return `<span class="num" style="color:var(--muted)">—</span>`;
  return `<b class="num profit ${tone(v)}-t">${money(v)}</b><br><small class="num" style="color:var(--muted)">${fmt(i.lot_size)} sh ${note}</small>`;
}
function gmpCell(i) {
  const g = i.gmp || {};
  if (g.price === null || g.price === undefined) return `<span class="num" style="color:var(--muted)">—</span>`;
  return `<span class="chip ${tone(g.price)}">${rupee(g.price)} · ${pct(g.percentage, false)}</span>`;
}
let maxSub = 1;
function subCell(i) {
  const s = num(i.subscription_total);
  if (s === null) return `<span class="num" style="color:var(--muted)">—</span>`;
  const w = Math.max(3, Math.round((Math.log10(1 + s) / Math.log10(1 + maxSub)) * 60));
  return `<span class="bar" style="width:${w}px"></span><span class="num">${times(s)}</span>`;
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  return state.data.ipos.filter((i) =>
    (state.board === "all" || i.type === state.board) &&
    (!q || (i.name + " " + (i.display_name || "") + " " + (i.sector || "")).toLowerCase().includes(q)));
}

function renderTabs() {
  const all = filtered();
  $("tabs").innerHTML = ORDER.map((b) => {
    const c = all.filter((i) => bucket(i) === b).length;
    return `<button class="tab" role="tab" aria-selected="${state.tab === b}" data-b="${b}">${BUCKET_LABEL[b]}<span class="c">${c}</span></button>`;
  }).join("");
}

function renderTable() {
  const rows = filtered().filter((i) => bucket(i) === state.tab);
  if (state.tab === "upcoming") rows.sort((a, b) => (a.open_date || "9999").localeCompare(b.open_date || "9999"));
  if (state.tab === "open") rows.sort((a, b) => (num(b.gmp?.percentage) ?? -99) - (num(a.gmp?.percentage) ?? -99));
  maxSub = Math.max(1, ...rows.map((i) => num(i.subscription_total) || 0));
  const cols = COLS[state.tab];
  const head = `<thead><tr>${cols.map(([h, , c]) => `<th class="${c || ""}">${h}</th>`).join("")}</tr></thead>`;
  const body = rows.length
    ? rows.map((i) => `<tr class="row" tabindex="0" data-s="${esc(i.slug)}">${cols.map(([, f, c]) => `<td class="${c || ""}">${f(i)}</td>`).join("")}</tr>`).join("")
    : `<tr><td colspan="${cols.length}" class="empty">No ${BUCKET_LABEL[state.tab].toLowerCase()} issues${state.q ? " match your search" : ""}.</td></tr>`;
  $("table").innerHTML = head + `<tbody>${body}</tbody>`;
}

function renderKPIs() {
  const ipos = state.data.ipos;
  const by = (b) => ipos.filter((i) => bucket(i) === b);
  const live = ipos.filter((i) => !i.is_listed && num(i.gmp?.percentage) !== null);
  const avg = live.length ? live.reduce((s, i) => s + num(i.gmp.percentage), 0) / live.length : null;
  const top = [...live].sort((a, b) => num(b.gmp.percentage) - num(a.gmp.percentage))[0];
  const best = [...live].filter((i) => gmpLotProfit(i) !== null).sort((a, b) => gmpLotProfit(b) - gmpLotProfit(a))[0];
  const listed = by("listed").filter((i) => num(i.listing_gain_percent) !== null);
  const pos = listed.filter((i) => num(i.listing_gain_percent) > 0).length;
  const open = by("open");
  const openMoney = open.reduce((s, i) => s + (num(i.issue_size) || 0), 0);
  const k = [
    ["Open now", open.length, open.length ? `${crore(openMoney)} raising` : "No issue open today"],
    ["Upcoming", by("upcoming").length, (() => { const n = by("upcoming").filter((i) => i.open_date).sort((a, b) => a.open_date.localeCompare(b.open_date))[0]; return n ? `Next: ${n.display_name || n.name}, ${date(n.open_date)}` : "None scheduled"; })()],
    ["Best profit / lot", best ? money(gmpLotProfit(best)) : "—", best ? `${best.display_name || best.name} · avg GMP ${avg === null ? "—" : pct(avg)}` : "No GMP readings"],
    ["Listed in profit", listed.length ? `${pos}/${listed.length}` : "—", "Last 3 months, on listing day"],
  ];
  $("kpis").innerHTML = k.map(([l, v, s]) => `<div class="kpi"><label>${l}</label><strong>${v}</strong><small title="${esc(s)}">${esc(s)}</small></div>`).join("");
}

let charts = [];
function renderCharts() {
  if (!window.Chart) return;
  charts.forEach((c) => c.destroy());
  charts = [];
  chartDefaults();
  const short = (s) => (s.length > 20 ? s.slice(0, 19) + "…" : s);
  const nameTicks = { color: C.ink, font: { family: "'Inter', sans-serif", size: 12, weight: "500" } };

  // 1. GMP of issues not listed yet: horizontal, fading bars, % + profit per lot at the tip.
  const live = state.data.ipos
    .filter((i) => !i.is_listed && num(i.gmp?.percentage) !== null)
    .sort((a, b) => num(b.gmp.percentage) - num(a.gmp.percentage))
    .slice(0, 12);
  if (!live.length) $("gmpWrap").innerHTML = `<div class="empty">No GMP readings for live issues yet.</div>`;
  else {
    $("gmpWrap").style.height = Math.max(220, live.length * 34 + 30) + "px";
    charts.push(new Chart($("gmpChart"), {
      type: "bar",
      plugins: [valueLabels],
      data: {
        labels: live.map((i) => short(i.display_name || i.name)),
        datasets: [{
          data: live.map((i) => num(i.gmp.percentage)),
          backgroundColor: (ctx) => fade(ctx.raw >= 0 ? C.up : C.down, { horizontal: true, faint: 0.12 })(ctx),
          hoverBackgroundColor: live.map((i) => (num(i.gmp.percentage) >= 0 ? C.up : C.down)),
          borderRadius: 999, borderSkipped: false, barThickness: 14,
        }],
      },
      options: {
        indexAxis: "y",
        layout: { padding: { right: 118 } },
        plugins: {
          legend: { display: false },
          valueLabels: {
            format: (v, i) => `${pct(v)}  ${money(gmpLotProfit(live[i]))}/lot`,
            color: (v) => (v > 0 ? C.up : v < 0 ? C.down : C.muted),
          },
          tooltip: { callbacks: {
            title: (c) => live[c[0].dataIndex].display_name || live[c[0].dataIndex].name,
            label: (c) => { const i = live[c.dataIndex]; return [`GMP ₹${i.gmp.price} · ${pct(i.gmp.percentage)}`, `Est. listing ₹${fmt(i.gmp.estimated_listing_price)}`, `Profit / lot ${money(gmpLotProfit(i))}`]; },
          } },
        },
        scales: {
          x: { display: false, beginAtZero: true },
          y: { grid: { display: false }, ticks: nameTicks },
        },
        onHover: (e, el) => (e.native.target.style.cursor = el.length ? "pointer" : "default"),
        onClick: (e, el) => el[0] && go(live[el[0].index].slug),
      },
    }));
  }

  // 2. Recent listings: listing-day gain vs today, horizontal pairs around a zero line.
  const listed = state.data.ipos
    .filter((i) => i.is_listed && num(i.listing_gain_percent) !== null)
    .sort((a, b) => (b.listing_date || "").localeCompare(a.listing_date || ""))
    .slice(0, 10);
  if (!listed.length) $("listWrap").innerHTML = `<div class="empty">No listings in the last 3 months.</div>`;
  else {
    $("listWrap").style.height = Math.max(280, listed.length * 54 + 60) + "px";
    charts.push(new Chart($("listChart"), {
      type: "bar",
      plugins: [valueLabels],
      data: {
        labels: listed.map((i) => short(i.display_name || i.name)),
        datasets: [
          { label: "Listing day", data: listed.map((i) => num(i.listing_gain_percent)), backgroundColor: fade(C.accent, { horizontal: true, faint: 0.15 }), hoverBackgroundColor: C.accent, borderRadius: 999, borderSkipped: false, barThickness: 10, categoryPercentage: 0.78, barPercentage: 1 },
          { label: "Today", data: listed.map((i) => num(i.current_gain_percent)), backgroundColor: (ctx) => fade(ctx.raw >= 0 ? C.up : C.down, { horizontal: true, faint: 0.15 })(ctx), borderRadius: 999, borderSkipped: false, barThickness: 10, categoryPercentage: 0.78, barPercentage: 1 },
        ],
      },
      options: {
        indexAxis: "y",
        layout: { padding: { right: 8, left: 4 } },
        plugins: {
          legend: { position: "top", align: "end", labels: { generateLabels: (ch) => Chart.defaults.plugins.legend.labels.generateLabels(ch).map((l, k) => ({ ...l, fillStyle: k === 0 ? C.accent : C.up, strokeStyle: "transparent" })) } },
          valueLabels: { size: 10, format: (v) => (Math.abs(v) < 0.05 ? "" : pct(v)), color: (v, i, di) => (di === 0 ? C.accent : v >= 0 ? C.up : C.down) },
          tooltip: { callbacks: {
            title: (c) => listed[c[0].dataIndex].display_name || listed[c[0].dataIndex].name,
            label: (c) => { const i = listed[c.dataIndex]; return c.datasetIndex === 0 ? `Listing day ${pct(c.raw)} · ${money(listLotProfit(i))}/lot` : `Today ${pct(c.raw)} · ${money(nowLotProfit(i))}/lot`; },
          } },
        },
        scales: {
          x: { grace: "22%", ticks: { display: false }, grid: { color: (c) => (c.tick.value === 0 ? "rgba(255,255,255,.28)" : "transparent"), lineWidth: (c) => (c.tick.value === 0 ? 1.5 : 0) }, border: { display: false, dash: [] } },
          y: { grid: { display: false }, ticks: nameTicks },
        },
        onHover: (e, el) => (e.native.target.style.cursor = el.length ? "pointer" : "default"),
        onClick: (e, el) => el[0] && go(listed[el[0].index].slug),
      },
    }));
  }
}

// ---- Allotment chances (top panel) ----
const live = () => state.data.ipos.filter((i) => ["open", "closed"].includes(bucket(i)));

// Detail files carry the split by category. Fetch them for live issues only.
async function loadDetails() {
  const want = state.data.ipos.filter((i) => !i.is_listed && i.has_details !== false && !state.det[i.slug]);
  await Promise.allSettled(want.map(async (i) => { state.det[i.slug] = await getJSON(`data/details/${encodeURIComponent(i.slug)}.json`); }));
}

function chanceCell(r, i) {
  if (!r) {
    const b = bucket(i);
    if (num(i.subscription_total) !== null) return `<span class="ch-none" title="The data has only the overall figure for this issue so far">Split not in data</span>`;
    return `<span class="ch-none">${b === "open" ? "No bids yet" : "—"}</span>`;
  }
  const t = r.kind === "prop" ? `<small>gets ~${chanceText(r.p)} of a bid</small>` : `<small>${oneIn(r.x)}${r.kind === "rough" ? ' <span class="rough" title="Split by category not in the data yet: from overall subscription">rough</span>' : ""}</small>`;
  return `<b class="ch-pct ch-${chanceTone(r.p)}">${chanceText(r.p)}</b>${t}`;
}

function renderChances() {
  const rank = { open: 0, closed: 1 };
  const rows = live().map((i) => ({ i, a: allotment(i, state.det[i.slug]) }))
    .sort((x, y) => rank[bucket(x.i)] - rank[bucket(y.i)] || (y.a.retail?.p ?? -1) - (x.a.retail?.p ?? -1));
  const up = state.data.ipos.filter((i) => bucket(i) === "upcoming").length;
  if (!rows.length) {
    $("chTable").innerHTML = `<tbody><tr><td class="empty">No IPO is open right now.${up ? ` ${up} upcoming: chances show once they open.` : ""}</td></tr></tbody>`;
  } else {
    $("chTable").innerHTML = `<thead><tr><th>Company</th><th class="r ch-retail-h">Retail</th><th class="r">HNI / NII</th><th class="r hide-sm">QIB</th><th class="r hide-sm">Subscribed</th></tr></thead><tbody>` +
      rows.map(({ i, a }) => `<tr class="row" data-s="${esc(i.slug)}" tabindex="0">
        <td><div class="ch-co">${logo(i)}<div><b>${esc(i.display_name || i.name)}</b><small><span class="status ${bucket(i)}">${bucket(i) === "open" ? "Open" : "Closed"}</span> ${esc(i.type)}${a.at ? `<span class="hide-sm">· ${esc(a.at)}</span>` : ""}</small></div></div></td>
        <td class="r ch-retail">${chanceCell(a.retail, i)}</td>
        <td class="r">${chanceCell(a.nii, i)}</td>
        <td class="r hide-sm">${chanceCell(a.rows.find((r) => r.key === "qib"), i)}</td>
        <td class="r hide-sm num">${times(i.subscription_total)}</td>
      </tr>`).join("") + "</tbody>";
  }
  $("chFoot").innerHTML = `<b>How it is worked out:</b> when a category gets more bids than shares, Retail and HNI shares go by a draw, so the chance is about 1 ÷ times subscribed. In Retail, more lots do not raise the chance; each PAN is one entry. Open issues can still change before bidding closes.${up ? ` ${up} upcoming issues show chances once they open.` : ""} An estimate for education only: the registrar's draw decides.`;
}

const go = (slug) => (location.href = "ipo.html?s=" + encodeURIComponent(slug));

// Home calculator: company + lots -> money needed and profit.
function calcList() {
  return state.data.ipos
    .filter((i) => !i.is_listed && num(i.lot_size) !== null && (num(i.issue_price) ?? num(i.price_max)) !== null)
    .sort((a, b) => (gmpLotProfit(b) ?? -1e9) - (gmpLotProfit(a) ?? -1e9));
}
function renderCalcOptions() {
  const sel = $("cIpo");
  const keep = sel.value;
  const list = calcList();
  sel.innerHTML = list.map((i) => `<option value="${esc(i.slug)}">${esc(i.display_name || i.name)} · ${esc(i.type)} · ${BUCKET_LABEL[bucket(i)]}</option>`).join("")
    || `<option value="">No live IPOs right now</option>`;
  if (keep && list.some((i) => i.slug === keep)) sel.value = keep;
  renderCalc();
}
function renderCalc() {
  const i = state.data.ipos.find((x) => x.slug === $("cIpo").value);
  if (!i) { $("cOut").innerHTML = ""; $("cChance").innerHTML = ""; $("cNote").textContent = ""; return; }
  const n = Math.max(1, Math.min(500, Math.floor(num($("cLots").value) || 1)));
  const px = num(i.issue_price) ?? num(i.price_max);
  const lot = num(i.lot_size);
  const shares = lot * n;
  const need = px * shares;
  const g = num(i.gmp?.price);
  const profit = g === null ? null : g * shares;
  const value = g === null ? null : (px + g) * shares;
  const box = (label, val, cls = "", sub = "") => `<div class="calc-box"><span>${label}</span><b class="num ${cls}">${val}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
  $("cOut").innerHTML = [
    box("Money needed", rupee(need), "", `${fmt(n)} lots × ${fmt(lot)} shares × ${rupee(px)}`),
    box("Shares", fmt(shares), "", `${fmt(lot)} per lot`),
    box("Expected profit", money(profit), profit === null ? "" : tone(profit) + "-t", g === null ? "No GMP yet" : `GMP ${rupee(g)} per share (${pct(i.gmp.percentage)})`),
    box("Value at listing", rupee(value), "", g === null ? "—" : `Est. listing ${rupee(i.gmp.estimated_listing_price)} per share`),
  ].join("");
  const warn = i.type !== "SME" && need > 200000 && need <= 1000000 ? "Above ₹2 L: this is a Small HNI (sNII) application, not retail. "
    : i.type !== "SME" && need > 1000000 ? "Above ₹10 L: this is a Big HNI (bNII) application. " : "";
  // Which category this application falls in, and its chance.
  const a = allotment(i, state.det[i.slug]);
  const sme = i.type === "SME";
  const isRetail = sme ? n <= 2 : need <= 200000;
  const r = isRetail ? a.retail : a.nii;
  const cat = isRetail ? (sme ? "Individual (retail)" : "Retail") : sme ? "HNI / NII" : need > 1000000 ? "Big HNI" : "Small HNI";
  $("cChance").innerHTML = r
    ? `<span>Allotment chance</span><b class="ch-pct ch-${chanceTone(r.p)}">${chanceText(r.p)}</b><em>${cat} · ${oneIn(r.x)}${r.kind === "rough" ? " · rough, from overall subscription" : ""}</em><small>${chanceNote(i)}</small>`
    : `<span>Allotment chance</span><b class="ch-pct ch-flat">—</b><em>${cat}</em><small>${chanceNote(i)}</small>`;
  $("cNote").innerHTML = `${warn}Estimate from today's market value (GMP). You profit only if shares are allotted. For education only, not a tip or advice. <a href="ipo.html?s=${encodeURIComponent(i.slug)}">Full details →</a>`;
}

function wire() {
  $("cIpo").addEventListener("change", renderCalc);
  $("cLots").addEventListener("input", renderCalc);
  $("tabs").addEventListener("click", (e) => {
    const b = e.target.closest(".tab");
    if (!b) return;
    state.tab = b.dataset.b;
    history.replaceState(null, "", "#" + state.tab);
    renderTabs(); renderTable();
  });
  $("board").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    state.board = b.dataset.v;
    [...$("board").children].forEach((x) => x.setAttribute("aria-pressed", x === b));
    renderTabs(); renderTable();
  });
  $("q").addEventListener("input", (e) => { state.q = e.target.value; renderTabs(); renderTable(); });
  $("chTable").addEventListener("click", (e) => { const r = e.target.closest("tr.row"); if (r) go(r.dataset.s); });
  $("chTable").addEventListener("keydown", (e) => { const r = e.target.closest("tr.row"); if (r && e.key === "Enter") go(r.dataset.s); });
  $("table").addEventListener("click", (e) => { const r = e.target.closest("tr.row"); if (r) go(r.dataset.s); });
  $("table").addEventListener("keydown", (e) => { const r = e.target.closest("tr.row"); if (r && e.key === "Enter") go(r.dataset.s); });
}

async function main() {
  try {
    state.data = await getJSON("data/ipos.json");
  } catch (e) {
    $("table").innerHTML = `<tr><td class="empty">Could not load data/ipos.json. Serve the folder over http, not file://.</td></tr>`;
    return;
  }
  const d = state.data;
  document.body.dataset.ready = "1";
  $("banner").innerHTML = demoBanner(d);
  $("stamp").textContent = when(d.updated_at);
  const ageH = (Date.now() - new Date(d.updated_at)) / 3600e3;
  if (d.demo || ageH > 26) $("pulse").classList.add("off");

  const counts = Object.fromEntries(ORDER.map((b) => [b, d.ipos.filter((i) => bucket(i) === b).length]));
  const hash = location.hash.slice(1);
  state.tab = ORDER.includes(hash) ? hash : ORDER.find((b) => counts[b]) || "open";

  renderChances(); renderKPIs(); renderCharts(); renderTabs(); renderTable(); renderCalcOptions(); wire();
  // Category split comes from the detail files; redraw once they are in.
  loadDetails().then(() => { renderChances(); renderCalc(); });

  // Live: pick up new data without a page reload.
  autoRefresh(() => state.data.updated_at, (fresh) => {
    state.data = fresh;
    $("stamp").textContent = when(fresh.updated_at);
    state.det = {};
    renderChances(); renderKPIs(); renderCharts(); renderTabs(); renderTable(); renderCalcOptions();
    loadDetails().then(() => { renderChances(); renderCalc(); });
  });
}
main();
