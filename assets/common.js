// Shared helpers for both pages.

export const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
export const fmt = (v, { prefix = "", suffix = "", dash = "—" } = {}) => {
  const n = num(v);
  return n === null ? dash : prefix + inr.format(n) + suffix;
};
export const rupee = (v) => fmt(v, { prefix: "₹" });
export const crore = (v) => fmt(v, { prefix: "₹", suffix: " Cr" });
export const times = (v) => fmt(v, { suffix: "×" });
export const pct = (v, sign = true) => {
  const n = num(v);
  if (n === null) return "—";
  return (sign && n > 0 ? "+" : "") + inr.format(n) + "%";
};

// Signed rupees: +₹1,240 / −₹350
export const money = (v) => {
  const n = num(v);
  if (n === null) return "—";
  return (n > 0 ? "+" : n < 0 ? "−" : "") + "₹" + inr.format(Math.abs(Math.round(n)));
};

// Price one share is bought at in the IPO.
export const issuePx = (i) => num(i.issue_price) ?? num(i.price_max);

// Expected profit for ONE lot if it lists at the grey-market price.
export const gmpLotProfit = (i) => {
  const g = num(i.gmp?.price), l = num(i.lot_size);
  return g === null || l === null ? null : g * l;
};
// Real profit for one lot, sold at the listing-day price.
export const listLotProfit = (i) => {
  const p = issuePx(i), pc = num(i.listing_gain_percent), l = num(i.lot_size);
  return p === null || pc === null || l === null ? null : (p * pc / 100) * l;
};
// Profit for one lot held till today (gain % already adjusts for bonus/splits).
export const nowLotProfit = (i) => {
  const p = issuePx(i), pc = num(i.current_gain_percent), l = num(i.lot_size);
  return p === null || pc === null || l === null ? null : (p * pc / 100) * l;
};

// Re-check the data file every few minutes and call onChange when it is new.
export function autoRefresh(getStamp, onChange, everyMs = 5 * 60e3) {
  setInterval(async () => {
    if (document.hidden) return;
    try {
      const fresh = await getJSON("data/ipos.json");
      if (fresh.updated_at !== getStamp()) onChange(fresh);
    } catch {}
  }, everyMs);
}

export const tone = (v) => {
  const n = num(v);
  if (n === null || n === 0) return "flat";
  return n > 0 ? "up" : "down";
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const date = (iso) => {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
};
export const dateLong = (iso) => {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
export const when = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) + " IST";
};

// Today in IST as YYYY-MM-DD.
export const todayIST = () =>
  new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

// Which bucket an issue sits in on the board.
export const bucket = (ipo) => {
  if (ipo.is_listed) return "listed";
  const s = (ipo.status || "").toLowerCase();
  if (s === "open") return "open";
  if (s === "closed") return "closed";
  return "upcoming";
};
export const BUCKET_LABEL = { open: "Open now", upcoming: "Upcoming", closed: "Closed · awaiting listing", listed: "Listed" };

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Data lives in the GitHub repo and the Action refreshes it five times a day.
// On the hosted site read it straight from the repo, so new data shows
// without a redeploy. Local preview reads the files next to the page.
const LOCAL = ["localhost", "127.0.0.1", ""].includes(location.hostname);
export const DATA = LOCAL ? "data/" : "https://raw.githubusercontent.com/palashkuchroo/ipo-radar/main/data/";

export async function getJSON(url) {
  if (url.startsWith("data/")) url = DATA + url.slice(5);
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(url + " " + res.status);
  return res.json();
}

export const initials = (name) =>
  String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export const logo = (ipo, cls = "logo") =>
  ipo.logo
    ? `<img class="${cls}" src="${esc(ipo.logo)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'${cls} mono-logo',textContent:'${esc(initials(ipo.name))}'}))">`
    : `<span class="${cls} mono-logo">${esc(initials(ipo.name))}</span>`;

// Chart.js look shared by every chart.
export const C = {
  ink: "#eeede8",
  muted: "#7e7d77",
  grid: "rgba(255,255,255,.07)",
  up: "#2ee07f",
  upSoft: "rgba(46,224,127,.16)",
  down: "#ff5c52",
  downSoft: "rgba(255,92,82,.16)",
  accent: "#f5b73b",
  series: ["#f5b73b", "#2ee07f", "#5aa9ff", "#c08bff", "#ff5c52", "#3fd5d0"],
};

const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// Bar fill that fades in from the zero line to the bar's end.
export function fade(color, { horizontal = false, faint = 0.18, strong = 1 } = {}) {
  return (ctx) => {
    const chart = ctx.chart, a = chart.chartArea;
    const scale = horizontal ? chart.scales.x : chart.scales.y;
    if (!a || !scale) return color;
    const v = ctx.raw;
    const g = horizontal
      ? chart.ctx.createLinearGradient(a.left, 0, a.right, 0)
      : chart.ctx.createLinearGradient(0, a.bottom, 0, a.top);
    const span = horizontal ? a.right - a.left : a.bottom - a.top;
    const zeroPx = scale.getPixelForValue(0);
    let z = horizontal ? (zeroPx - a.left) / span : (a.bottom - zeroPx) / span;
    z = Math.min(1, Math.max(0, z));
    if (v < 0) { g.addColorStop(0, rgba(color, strong)); g.addColorStop(z, rgba(color, faint)); g.addColorStop(1, rgba(color, faint)); }
    else { g.addColorStop(0, rgba(color, faint)); g.addColorStop(z, rgba(color, faint)); g.addColorStop(1, rgba(color, strong)); }
    return g;
  };
}

// Area fill under a line: color at the top, clear at the bottom.
export function areaFill(color, top = 0.35) {
  return (ctx) => {
    const a = ctx.chart.chartArea;
    if (!a) return rgba(color, 0.1);
    const g = ctx.chart.ctx.createLinearGradient(0, a.top, 0, a.bottom);
    g.addColorStop(0, rgba(color, top));
    g.addColorStop(1, rgba(color, 0));
    return g;
  };
}

// Writes each bar's value at its tip. options.plugins.valueLabels.format(v, i, di) -> text
export const valueLabels = {
  id: "valueLabels",
  afterDatasetsDraw(chart, _args, opts) {
    if (!opts || !opts.format) return;
    const { ctx } = chart;
    const horiz = chart.options.indexAxis === "y";
    ctx.save();
    ctx.font = `700 ${opts.size || 11}px 'JetBrains Mono', monospace`;
    chart.data.datasets.forEach((ds, di) => {
      const meta = chart.getDatasetMeta(di);
      if (meta.hidden) return;
      meta.data.forEach((el, i) => {
        const v = ds.data[i];
        if (v === null || v === undefined) return;
        const txt = opts.format(v, i, di);
        if (!txt) return;
        ctx.fillStyle = opts.color ? opts.color(v, i, di) : C.ink;
        if (horiz) {
          ctx.textBaseline = "middle";
          ctx.textAlign = v < 0 ? "right" : "left";
          ctx.fillText(txt, el.x + (v < 0 ? -7 : 7), el.y);
        } else {
          ctx.textAlign = "center";
          ctx.textBaseline = v < 0 ? "top" : "bottom";
          ctx.fillText(txt, el.x, el.y + (v < 0 ? 6 : -6));
        }
      });
    });
    ctx.restore();
  },
};

// Soft glow behind line charts.
export const glow = {
  id: "glow",
  beforeDatasetDraw(chart, args, opts) {
    if (!opts || !opts.color) return;
    chart.ctx.save();
    chart.ctx.shadowColor = opts.color;
    chart.ctx.shadowBlur = opts.blur ?? 14;
    chart.ctx.shadowOffsetY = 4;
  },
  afterDatasetDraw(chart, args, opts) {
    if (!opts || !opts.color) return;
    chart.ctx.restore();
  },
};

export function chartDefaults() {
  const Chart = window.Chart;
  Chart.defaults.font.family = "'JetBrains Mono', ui-monospace, monospace";
  Chart.defaults.font.weight = "600";
  Chart.defaults.font.size = 11;
  Chart.defaults.color = C.muted;
  Chart.defaults.borderColor = C.grid;
  Chart.defaults.plugins.legend.labels.boxWidth = 10;
  Chart.defaults.plugins.legend.labels.boxHeight = 10;
  Chart.defaults.plugins.tooltip.backgroundColor = "#1f1f24";
  Chart.defaults.plugins.tooltip.borderColor = "#34343a";
  Chart.defaults.plugins.tooltip.borderWidth = 1;
  Chart.defaults.plugins.tooltip.padding = 12;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.plugins.tooltip.titleFont = { family: "'Inter', sans-serif", size: 13, weight: "600" };
  Chart.defaults.plugins.tooltip.bodyFont = { family: "'JetBrains Mono', monospace", size: 12 };
  Chart.defaults.plugins.tooltip.displayColors = false;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.pointStyle = "circle";
  Chart.defaults.plugins.legend.labels.padding = 14;
  Chart.defaults.scale.border.display = false;
  Chart.defaults.scale.border.dash = [3, 5];
  Chart.defaults.scale.grid.color = C.grid;
  Chart.defaults.scale.grid.drawTicks = false;
  Chart.defaults.scale.ticks.padding = 8;
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.animation.duration = 500;
}

export function demoBanner(data) {
  if (!data.demo) return "";
  return `<div class="demo-banner" role="note"><strong>Demo data.</strong> These companies are made up. Live IPOs show here once the <code>IPOGURU_API_KEY</code> secret is added to the repo.</div>`;
}

// ---- Allotment chance ----
// When a category gets more bids than shares, Retail and HNI shares go by a
// draw: each winner gets the minimum application. So the chance is about
// 1 in "times subscribed". QIB has no draw: everyone gets about 1/x of the bid.
export const chanceOf = (x) => {
  const n = num(x);
  if (n === null || n < 0) return null;
  return n <= 1 ? 1 : 1 / n;
};
export const chanceText = (p) =>
  p === null || p === undefined ? "—"
    : p >= 0.995 ? "100%"
    : p >= 0.1 ? Math.round(p * 100) + "%"
    : p >= 0.01 ? (p * 100).toFixed(1) + "%"
    : p >= 0.001 ? (p * 100).toFixed(2) + "%"
    : "<0.1%";
export const oneIn = (x) => {
  const n = num(x);
  if (n === null) return "";
  if (n <= 1) return "full allotment";
  return "about 1 in " + (n < 10 ? n.toFixed(1).replace(/\.0$/, "") : inr.format(Math.round(n)));
};
export const chanceTone = (p) => (p === null || p === undefined ? "flat" : p >= 0.5 ? "up" : p >= 0.1 ? "mid" : "down");

// Rows per investor category, Retail first. det = the issue's detail file (may be null).
export function allotment(i, det) {
  const s = det?.data?.subscription_summary || null;
  const sme = i.type === "SME";
  const v = (k) => num(s?.[k]);
  const rows = [];
  const add = (key, label, range, x, how, kind = "draw") => {
    if (x === null) return;
    rows.push({ key, label, range, x, p: chanceOf(x), how, kind });
  };
  const hasCat = !!s && [s.retail, s.nii, s.qib].some((x) => num(x) !== null);
  if (hasCat) {
    add("retail", sme ? "Individual (retail)" : "Retail", sme ? "Minimum application (2 lots)" : "Up to ₹2 L",
      v("retail"), "Draw. Each winning PAN gets one minimum application. More lots do not raise the chance.");
    add("nii", "HNI / NII", sme ? "Above the minimum application" : "Above ₹2 L", v("nii"),
      sme ? "Shares go by draw or in proportion, as the issue rules say. The figure is a rough share."
        : "Separate draws for Small HNI (₹2–10 L) and Big HNI (above ₹10 L). The data has one HNI figure for both.");
    if ((v("employee") ?? 0) > 0) add("employee", "Employee", "Company staff only", v("employee"), "Only for the company's own employees.");
    if ((v("shareholder") ?? 0) > 0) add("shareholder", "Shareholder", "Parent-company shareholders", v("shareholder"), "Only for shareholders of the parent company.");
    add("qib", "QIB", "Institutions only", v("qib"), "No draw. Each bid gets a share in proportion.", "prop");
  } else if (num(i.subscription_total) !== null) {
    add("retail", sme ? "Individual (retail)" : "Retail", sme ? "Minimum application (2 lots)" : "Up to ₹2 L",
      num(i.subscription_total), "Rough: the split by category is not in the data yet, so this uses the overall figure.", "rough");
  }
  return {
    rows,
    rough: !hasCat && rows.length > 0,
    at: hasCat ? s.updated_at_label || s.updated_at : null,
    retail: rows.find((r) => r.key === "retail") || null,
    nii: rows.find((r) => r.key === "nii") || null,
  };
}

export function chanceNote(i) {
  const b = bucket(i);
  if (b === "upcoming") return i.open_date ? `Bidding opens ${date(i.open_date)}. Chances show once people start to apply.` : "Bidding has not opened. Chances show once people start to apply.";
  if (b === "open") return `Bidding is live${i.close_date ? ` till ${date(i.close_date)}` : ""}. Chances usually fall as more people apply.`;
  if (b === "closed") return `Bidding closed: these are final figures.${i.allotment_date ? ` Allotment on ${date(i.allotment_date)}.` : ""}`;
  return `Allotment was done${i.allotment_date ? ` on ${date(i.allotment_date)}` : ""}. Shown for reference.`;
}
