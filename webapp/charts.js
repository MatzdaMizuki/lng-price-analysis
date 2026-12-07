// ORIGINAL: written by Mizuki Matsuda
// Dependency-free, server-side SVG charts. Every research question renders a GRAPH
// as well as a table, so the app answers the Stage 1.4 questions visually — not just
// as numbers. No client-side JavaScript and no external/CDN libraries, so the charts
// work offline in the Coursera lab. Each chart is an accessible inline <svg> with a
// <title>/<desc> and role="img".

const PALETTE = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2'];

function esc(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Round an axis maximum up to a "nice" 1/2/5 × 10^n value.
function niceMax(v) {
  if (!(v > 0)) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

function fmt(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const a = Math.abs(v);
  if (a >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (a >= 10)   return v.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function axes(m, iw, ih, maxY, yLabel) {
  const ticks = 4;
  let g = '';
  for (let t = 0; t <= ticks; t++) {
    const val = (maxY * t) / ticks;
    const yy = m.t + ih - (ih * t) / ticks;
    g += `<line x1="${m.l}" y1="${yy}" x2="${m.l + iw}" y2="${yy}" class="grid"/>`;
    g += `<text x="${m.l - 8}" y="${yy + 4}" class="ytick" text-anchor="end">${esc(fmt(val))}</text>`;
  }
  if (yLabel) {
    const cy = m.t + ih / 2;
    g += `<text x="14" y="${cy}" class="axis-label" text-anchor="middle" transform="rotate(-90 14 ${cy})">${esc(yLabel)}</text>`;
  }
  return g;
}

function xlabels(m, iw, ih, labels) {
  const n = labels.length;
  const rotate = n > 8;
  const step = Math.ceil(n / 14); // show ~14 labels max, so dense (monthly) axes stay readable
  let g = '';
  labels.forEach((lb, i) => {
    if (n > 14 && i % step !== 0 && i !== n - 1) return; // thin out labels
    const x = n <= 1 ? m.l + iw / 2 : m.l + (iw * i) / (n - 1);
    if (rotate) {
      g += `<text x="${x}" y="${m.t + ih + 14}" class="xtick" text-anchor="end" transform="rotate(-40 ${x} ${m.t + ih + 14})">${esc(lb)}</text>`;
    } else {
      g += `<text x="${x}" y="${m.t + ih + 18}" class="xtick" text-anchor="middle">${esc(lb)}</text>`;
    }
  });
  return g;
}

function legend(series, W) {
  if (series.length <= 1) return '';
  let x = 56, y = 13, g = '';
  series.forEach((s, i) => {
    const col = s.color || PALETTE[i % PALETTE.length];
    const w = 16 + String(s.label).length * 6.6 + 14;
    if (x + w > W - 12) { x = 56; y += 16; } // wrap to next line
    g += `<rect x="${x}" y="${y - 9}" width="11" height="11" rx="2" fill="${col}"/>`;
    g += `<text x="${x + 16}" y="${y}" class="legend">${esc(s.label)}</text>`;
    x += w;
  });
  return g;
}

function frame(inner, W, H, title, desc) {
  return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" preserveAspectRatio="xMidYMid meet" aria-label="${esc(title)}">`
    + `<title>${esc(title)}</title><desc>${esc(desc || title)}</desc>${inner}</svg>`;
}

// Multi-series line chart. series = [{ label, values: [y,…] }] aligned to xLabels.
function lineChart({ xLabels, series, yLabel = '', title = '', desc = '' }) {
  const W = 760, H = 340, m = { t: 32, r: 18, b: 60, l: 60 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const n = xLabels.length;
  const all = series.flatMap(s => s.values).filter(Number.isFinite);
  const maxY = niceMax(Math.max(0, ...all));
  const px = i => (n <= 1 ? m.l + iw / 2 : m.l + (iw * i) / (n - 1));
  const py = v => m.t + ih - ih * (v / maxY);
  let g = axes(m, iw, ih, maxY, yLabel);
  series.forEach((s, si) => {
    const col = PALETTE[si % PALETTE.length];
    const pts = s.values.map((v, i) => (Number.isFinite(v) ? `${px(i)},${py(v)}` : null)).filter(Boolean);
    g += `<polyline class="line" fill="none" stroke="${col}" points="${pts.join(' ')}"/>`;
    if (n <= 40) s.values.forEach((v, i) => { if (Number.isFinite(v)) g += `<circle cx="${px(i)}" cy="${py(v)}" r="3" fill="${col}"/>`; });
  });
  g += xlabels(m, iw, ih, xLabels);
  g += legend(series, W);
  return frame(g, W, H, title, desc);
}

// Grouped bar chart. series = [{ label, values: [y,…] }] aligned to xLabels.
// A single series renders as plain bars.
function barChart({ xLabels, series, yLabel = '', title = '', desc = '' }) {
  const W = 760, H = 340, m = { t: 32, r: 18, b: 70, l: 60 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const n = xLabels.length, k = series.length;
  const all = series.flatMap(s => s.values).filter(Number.isFinite);
  const maxY = niceMax(Math.max(0, ...all));
  const py = v => m.t + ih - ih * (v / maxY);
  const band = iw / Math.max(n, 1);
  const pad = band * 0.18;
  const bw = (band - 2 * pad) / k;
  let g = axes(m, iw, ih, maxY, yLabel);
  xLabels.forEach((lb, i) => {
    const x0 = m.l + i * band + pad;
    series.forEach((s, si) => {
      const v = s.values[i];
      if (!Number.isFinite(v)) return;
      const h = ih - (py(v) - m.t);
      const x = x0 + si * bw;
      g += `<rect x="${x}" y="${py(v)}" width="${Math.max(bw - 2, 1)}" height="${Math.max(h, 0)}" fill="${PALETTE[si % PALETTE.length]}" rx="2"><title>${esc(lb)}: ${esc(fmt(v))}</title></rect>`;
    });
    const cx = m.l + i * band + band / 2;
    const rotate = n > 8;
    if (rotate) {
      g += `<text x="${cx}" y="${m.t + ih + 14}" class="xtick" text-anchor="end" transform="rotate(-40 ${cx} ${m.t + ih + 14})">${esc(lb)}</text>`;
    } else {
      g += `<text x="${cx}" y="${m.t + ih + 18}" class="xtick" text-anchor="middle">${esc(lb)}</text>`;
    }
  });
  g += legend(series, W);
  return frame(g, W, H, title, desc);
}

// Stacked bar chart — one bar per xLabel; series are stacked so the total bar height is
// the sum (e.g. world LNG total per year). Each series may set its own `color`.
function stackedBarChart({ xLabels, series, yLabel = '', title = '', desc = '' }) {
  const W = 760, H = 360, m = { t: 46, r: 18, b: 70, l: 60 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const n = xLabels.length;
  const totals = xLabels.map((_, i) =>
    series.reduce((s, ser) => s + (Number.isFinite(ser.values[i]) ? ser.values[i] : 0), 0));
  const maxY = niceMax(Math.max(0, ...totals));
  const yPix = v => ih * (v / maxY);
  const band = iw / Math.max(n, 1);
  const bw = Math.min(band * 0.74, 32);
  let g = axes(m, iw, ih, maxY, yLabel);
  xLabels.forEach((lb, i) => {
    let acc = 0;
    const x = m.l + i * band + (band - bw) / 2;
    series.forEach((ser, si) => {
      const v = ser.values[i];
      if (!Number.isFinite(v) || v <= 0) return;
      const h = yPix(v);
      const y = m.t + ih - yPix(acc) - h;
      const col = ser.color || PALETTE[si % PALETTE.length];
      g += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" fill="${col}"><title>${esc(lb)} — ${esc(ser.label)}: ${esc(fmt(v))}</title></rect>`;
      acc += v;
    });
    const cx = m.l + i * band + band / 2;
    if (n > 8) g += `<text x="${cx}" y="${m.t + ih + 14}" class="xtick" text-anchor="end" transform="rotate(-40 ${cx} ${m.t + ih + 14})">${esc(lb)}</text>`;
    else g += `<text x="${cx}" y="${m.t + ih + 18}" class="xtick" text-anchor="middle">${esc(lb)}</text>`;
  });
  g += legend(series, W);
  return frame(g, W, H, title, desc);
}

module.exports = { lineChart, barChart, stackedBarChart };
