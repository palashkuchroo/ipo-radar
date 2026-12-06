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

export async function getJSON(url) {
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

export function chartDefaults() {
  const Chart = window.Chart;
  Chart.defaults.font.family = "'JetBrains Mono', ui-monospace, monospace";
  Chart.defaults.font.size = 11;
  Chart.defaults.color = C.muted;
  Chart.defaults.borderColor = C.grid;
  Chart.defaults.plugins.legend.labels.boxWidth = 10;
  Chart.defaults.plugins.legend.labels.boxHeight = 10;
  Chart.defaults.plugins.tooltip.backgroundColor = "#1f1f24";
  Chart.defaults.plugins.tooltip.borderColor = "#34343a";
  Chart.defaults.plugins.tooltip.borderWidth = 1;
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 4;
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.animation.duration = 500;
}

export function demoBanner(data) {
  if (!data.demo) return "";
  return `<div class="demo-banner" role="note"><strong>Demo data.</strong> These companies are made up. Live IPOs show here once the <code>IPOGURU_API_KEY</code> secret is added to the repo.</div>`;
}
