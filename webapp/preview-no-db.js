// ORIGINAL — Mizuki Matsuda
// DEV CONVENIENCE ONLY (not part of the marked app): run the web app WITHOUT MySQL,
// reading the cleaned CSVs in data/clean/ directly. Handy for viewing the pages when the
// database isn't set up. The real submission runs against MySQL via db.js (see README).
//   Usage:  node preview-no-db.js      then open http://localhost:8088/
const path = require('path');
const fs = require('fs');

// ---- load the cleaned CSVs (simple parser; these files have no commas inside values) ----
const ROOT = path.join(__dirname, '..');
function csv(file) {
  const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').trim().split('\n');
  const head = lines[0].split(',');
  return lines.slice(1).map(l => {
    const c = l.split(',');
    const o = {}; head.forEach((k, i) => (o[k] = c[i]));
    return o;
  });
}
const num = v => (v === undefined || v === '' ? null : Number(v));
const country = Object.fromEntries(csv('data/clean/country.csv').map(r => [r.country_id, r.country_name]));
const price = csv('data/clean/price.csv').map(r => ({ b: r.benchmark_id, y: +r.obs_date.slice(0, 4), v: num(r.price) }));
const trade = csv('data/clean/lngtrade.csv').map(r => ({
  name: country[r.country_id], y: +r.obs_year, exp: num(r.lng_export_bcm), imp: num(r.lng_import_bcm),
}));
const maxTradeYear = Math.max(...trade.map(r => r.y));
const gas = csv('data/clean/gasannual.csv').map(r => ({
  name: country[r.country_id], y: +r.obs_year, production: num(r.production_bcm), consumption: num(r.consumption_bcm),
}));
const maxGasYear = Math.max(...gas.map(r => r.y));

// ---- yearly benchmark averages (for the price questions) ----
const yrs = [...new Set(price.map(p => p.y))].sort((a, b) => a - b);
const avg = {}; // avg[year][benchmark] = mean price
for (const y of yrs) {
  avg[y] = {};
  for (const b of ['HH', 'EU', 'JPLNG', 'BRENT', 'WTI', 'DUBAI']) {
    const xs = price.filter(p => p.y === y && p.b === b && p.v != null).map(p => p.v);
    avg[y][b] = xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
  }
}
const slope = (lo, hi, b) => {
  const rows = price.filter(p => p.y >= lo && p.y <= hi && (p.b === b || p.b === 'BRENT'));
  const byDate = {};
  for (const p of price) if (p.y >= lo && p.y <= hi) { byDate[p.b + '|' + p.y] = p.v; }
  // pair gas & brent by month via the raw rows
  return rows; // (unused; slope computed below from monthly pairs)
};

// monthly gas/brent pairs for the slope questions
const monthly = {}; // monthly[benchmark] = [{ym, v}]
{
  const raw = csv('data/clean/price.csv');
  for (const r of raw) {
    (monthly[r.benchmark_id] ||= []).push({ ym: r.obs_date.slice(0, 7), v: num(r.price) });
  }
}
function slopeRows(gas, lo, hi) {
  const b = Object.fromEntries((monthly.BRENT || []).map(x => [x.ym, x.v]));
  const pairs = (monthly[gas] || []).filter(x => +x.ym.slice(0, 4) >= lo && +x.ym.slice(0, 4) <= hi && x.v != null && b[x.ym] != null)
    .map(x => ({ g: x.v, o: b[x.ym] }));
  if (!pairs.length) return null;
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  return { gas: mean(pairs.map(p => p.g)), brent: mean(pairs.map(p => p.o)), slope: mean(pairs.map(p => p.g / p.o)) };
}

// ---- fake db.query: match the SQL text and return the right rows ----
function rank(key, year) {
  const y = year || maxTradeYear;
  const rows = trade.filter(r => r.y === y && r[key] > 0);
  const total = rows.reduce((s, r) => s + r[key], 0);
  const kk = key === 'exp' ? 'lng_export_bcm' : 'lng_import_bcm';
  return rows.sort((a, b) => b[key] - a[key]).slice(0, 10).map(r => ({
    country_name: r.name, [kk]: +r[key].toFixed(1), pct_of_world: +(100 * r[key] / total).toFixed(1),
  }));
}
function trend(key) {
  const kk = key === 'exp' ? 'lng_export_bcm' : 'lng_import_bcm';
  const names = trade.filter(r => r.y === maxTradeYear && r[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, 6).map(r => r.name);
  return trade.filter(r => names.includes(r.name) && r[key] != null && r.y >= 2000)
    .sort((a, b) => a.name.localeCompare(b.name) || a.y - b.y)
    .map(r => ({ country_name: r.name, obs_year: r.y, [kk]: +r[key].toFixed(1) }));
}
function gasRank(measure, year) {
  const y = year || maxGasYear;
  const rows = gas.filter(r => r.y === y && r[measure] > 0);
  const total = rows.reduce((s, r) => s + r[measure], 0);
  const kk = measure === 'production' ? 'production_bcm' : 'consumption_bcm';
  return rows.sort((a, b) => b[measure] - a[measure]).slice(0, 10).map(r => ({
    country_name: r.name, [kk]: +r[measure].toFixed(1), pct_of_world: +(100 * r[measure] / total).toFixed(1),
  }));
}
function gasTrend(measure) {
  const kk = measure === 'production' ? 'production_bcm' : 'consumption_bcm';
  const names = gas.filter(r => r.y === maxGasYear && r[measure] > 0).sort((a, b) => b[measure] - a[measure]).slice(0, 6).map(r => r.name);
  return gas.filter(r => names.includes(r.name) && r[measure] != null && r.y >= 2000)
    .sort((a, b) => a.name.localeCompare(b.name) || a.y - b.y)
    .map(r => ({ country_name: r.name, obs_year: r.y, [kk]: +r[measure].toFixed(1) }));
}
const REG = { HH: 'US', EU: 'Europe', JPLNG: 'Asia' };
const fake = {
  query: async (sql, params = []) => {
    const s = String(sql);
    if (s.includes('g.price / o.price')) { // monthly gas ÷ Brent by region (Q5)
      const brent = Object.fromEntries((monthly.BRENT || []).map(x => [x.ym, x.v]));
      const out = [];
      for (const bid of ['HH', 'EU', 'JPLNG']) {
        for (const x of (monthly[bid] || [])) {
          if (x.v == null || brent[x.ym] == null || brent[x.ym] <= 0 || +x.ym.slice(0, 4) < 2000) continue;
          out.push({ month: x.ym, region: bid, slope: +(x.v / brent[x.ym]).toFixed(4) });
        }
      }
      out.sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0));
      return [out];
    }
    if (s.includes('DISTINCT obs_year') && s.includes('LngTrade')) return [[...new Set(trade.map(r => r.y))].sort((a, b) => b - a).map(y => ({ y }))];
    if (s.includes('DISTINCT obs_year') && s.includes('GasAnnual')) return [[...new Set(gas.map(r => r.y))].sort((a, b) => b - a).map(y => ({ y }))];
    if (s.includes('prod_total') && s.includes('cons_total')) {
      const ys = [...new Set(gas.filter(r => r.y >= 2000).map(r => r.y))].sort((a, b) => a - b);
      return [ys.map(y => ({
        obs_year: y,
        prod_total: r2(gas.filter(r => r.y === y && r.production != null).reduce((s2, r) => s2 + r.production, 0)),
        cons_total: r2(gas.filter(r => r.y === y && r.consumption != null).reduce((s2, r) => s2 + r.consumption, 0)),
      }))];
    }
    if (s.includes('exp_total') && s.includes('imp_total')) {
      const ys = [...new Set(trade.filter(r => r.y >= 2000).map(r => r.y))].sort((a, b) => a - b);
      return [ys.map(y => ({
        obs_year: y,
        exp_total: r2(trade.filter(r => r.y === y && r.exp != null).reduce((s2, r) => s2 + r.exp, 0)),
        imp_total: r2(trade.filter(r => r.y === y && r.imp != null).reduce((s2, r) => s2 + r.imp, 0)),
      }))];
    }
    if (s.includes('pct_of_world') && s.includes('production_bcm')) return [gasRank('production', params[0])];
    if (s.includes('pct_of_world') && s.includes('consumption_bcm')) return [gasRank('consumption', params[0])];
    if (s.includes('pct_of_world') && s.includes('lng_export_bcm')) return [rank('exp', params[0])];
    if (s.includes('pct_of_world') && s.includes('lng_import_bcm')) return [rank('imp', params[0])];
    if (s.includes('production_bcm') && s.includes('g.obs_year')) return [gasTrend('production')];
    if (s.includes('consumption_bcm') && s.includes('g.obs_year')) return [gasTrend('consumption')];
    if (s.includes('lng_export_bcm') && s.includes('t.obs_year')) return [trend('exp')];
    if (s.includes('lng_import_bcm') && s.includes('t.obs_year')) return [trend('imp')];
    if (s.includes('us_henryhub_mmbtu')) {
      return [yrs.filter(y => y >= 2000).map(y => ({
        yr: y, us_henryhub_mmbtu: r2(avg[y].HH), europe_mmbtu: r2(avg[y].EU),
        japan_lng_mmbtu: r2(avg[y].JPLNG), wti_bbl: r2(avg[y].WTI),
        brent_bbl: r2(avg[y].BRENT), dubai_bbl: r2(avg[y].DUBAI),
      }))];
    }
    if (s.includes("g.benchmark_id = 'JPLNG'")) { // P3 — Japan slope by year
      const out = [];
      for (const y of yrs) {
        if (!((y >= 2012 && y <= 2016) || (y >= 2021 && y <= 2024))) continue;
        const sr = slopeRows('JPLNG', y, y); if (!sr) continue;
        out.push({ yr: y, japan_lng_mmbtu: r2(sr.gas), brent_bbl: r2(sr.brent), gas_to_brent_slope: r4(sr.slope) });
      }
      return [out];
    }
    if (s.includes('gas_to_brent_slope') && s.includes('b.region')) { // P2 — slope by region & period
      const out = [];
      for (const [lo, hi, lbl] of [[2012, 2016, '2012-2016 (post-Fukushima)'], [2021, 2024, '2021-2024 (post-crisis)']]) {
        for (const [b, region] of Object.entries(REG)) {
          const sr = slopeRows(b, lo, hi); if (!sr) continue;
          out.push({ region, period: lbl, avg_gas_mmbtu: r2(sr.gas), avg_brent_bbl: r2(sr.brent), gas_to_brent_slope: r4(sr.slope) });
        }
      }
      return [out];
    }
    return [[]];
  },
};
const r2 = v => (v == null ? null : +v.toFixed(2));
const r4 = v => (v == null ? null : +v.toFixed(4));

// inject the fake db in place of ./db, then start the real app unchanged
const dbPath = path.join(__dirname, 'db.js');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fake };
console.log('[preview-no-db] serving the app from data/clean/*.csv — no MySQL needed');
require(path.join(__dirname, 'app.js'));
