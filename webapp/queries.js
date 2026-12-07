// ORIGINAL: written by Mizuki Matsuda
// One function per Stage 1.4 research question (mirrors sql/04_queries.sql). User-supplied
// values (year) are passed as bound parameters (?) to prevent SQL injection; the fixed
// unit constant and the sanitised integer LIMIT are inlined.
const db = require('./db');
const BCM = 35314.7; // 1 Bcm = 35,314.7 MMcf

function clampInt(v, def, lo, hi) {
  const n = parseInt(v, 10);
  if (Number.isNaN(n)) return def;
  return Math.max(lo, Math.min(hi, n));
}

// ============================================================================
// PRIMARY questions — regional gas-vs-oil price structure (price data only)
// ============================================================================

// P1 — Is there a single gas price? Per year, the three regional gas benchmarks
//      side by side with the single global Brent oil price (conditional-aggregate pivot).
async function p1() {
  const [rows] = await db.query(
    `SELECT YEAR(obs_date) AS yr,
            ROUND(AVG(CASE WHEN benchmark_id = 'HH'    THEN price END), 2) AS us_henryhub_mmbtu,
            ROUND(AVG(CASE WHEN benchmark_id = 'EU'    THEN price END), 2) AS europe_mmbtu,
            ROUND(AVG(CASE WHEN benchmark_id = 'JPLNG' THEN price END), 2) AS japan_lng_mmbtu,
            ROUND(AVG(CASE WHEN benchmark_id = 'WTI'   THEN price END), 2) AS wti_bbl,
            ROUND(AVG(CASE WHEN benchmark_id = 'BRENT' THEN price END), 2) AS brent_bbl,
            ROUND(AVG(CASE WHEN benchmark_id = 'DUBAI' THEN price END), 2) AS dubai_bbl
     FROM PriceObservation
     WHERE YEAR(obs_date) >= 2000
     GROUP BY YEAR(obs_date)
     ORDER BY yr`);
  return rows;
}

// P2 — How oil-linked is each region? Implied oil-indexation slope (gas $/mmbtu ÷ Brent
//      $/bbl) by region and period. Self-joins each regional gas series to Brent on month.
async function p2() {
  const [rows] = await db.query(
    `SELECT b.region,
            CASE WHEN YEAR(g.obs_date) BETWEEN 2012 AND 2016 THEN '2012-2016 (post-Fukushima)'
                 WHEN YEAR(g.obs_date) BETWEEN 2021 AND 2024 THEN '2021-2024 (post-crisis)' END AS period,
            ROUND(AVG(g.price), 2)                 AS avg_gas_mmbtu,
            ROUND(AVG(o.price), 2)                 AS avg_brent_bbl,
            ROUND(AVG(g.price) / AVG(o.price), 4)  AS gas_to_brent_slope
     FROM PriceObservation g
     JOIN Benchmark        b ON b.benchmark_id = g.benchmark_id AND b.commodity = 'gas'
     JOIN PriceObservation o ON o.benchmark_id = 'BRENT' AND o.obs_date = g.obs_date
     WHERE YEAR(g.obs_date) BETWEEN 2012 AND 2016 OR YEAR(g.obs_date) BETWEEN 2021 AND 2024
     GROUP BY b.region, period
     ORDER BY b.region, period`);
  return rows;
}

// P3 — Has Asia's oil link weakened over time? The Japan-LNG oil-indexation slope, year
//      by year across the two eras (2012-2016 vs 2021-2024). Same self-join as P2, Japan only.
async function p3() {
  const [rows] = await db.query(
    `SELECT YEAR(g.obs_date)                       AS yr,
            ROUND(AVG(g.price), 2)                 AS japan_lng_mmbtu,
            ROUND(AVG(o.price), 2)                 AS brent_bbl,
            ROUND(AVG(g.price) / AVG(o.price), 4)  AS gas_to_brent_slope
     FROM PriceObservation g
     JOIN PriceObservation o ON o.benchmark_id = 'BRENT' AND o.obs_date = g.obs_date
     WHERE g.benchmark_id = 'JPLNG'
       AND (YEAR(g.obs_date) BETWEEN 2012 AND 2016 OR YEAR(g.obs_date) BETWEEN 2021 AND 2024)
     GROUP BY YEAR(g.obs_date)
     ORDER BY yr`);
  return rows;
}

// ============================================================================
// SECONDARY questions — physical trade & national balances (EIA + EI)
// ============================================================================

// P4 — monthly gas-to-Brent ratio for each region (US HH, Europe, Japan LNG). Shows, at
// correlation resolution, that Japan tracks oil (stable band) while US/Europe do not.
async function slopeMonthly() {
  const [rows] = await db.query(
    `SELECT DATE_FORMAT(g.obs_date, '%Y-%m') AS month,
            g.benchmark_id                   AS region,
            ROUND(g.price / o.price, 4)      AS slope
     FROM PriceObservation g
     JOIN PriceObservation o ON o.benchmark_id = 'BRENT' AND o.obs_date = g.obs_date
     WHERE g.benchmark_id IN ('HH','EU','JPLNG') AND g.price IS NOT NULL AND o.price > 0
       AND YEAR(g.obs_date) >= 2000
     ORDER BY g.obs_date`);
  return rows;
}

// ============================================================================
// GLOBAL LNG trade — the big picture (EI LngTrade: all exporters & importers)
// ============================================================================

// G1a — ranking of LNG EXPORTERS for a year (default: latest), with share of world exports.
// The optional year is passed as a bound ? parameter (the app's interactive control).
async function topExporters({ year = null, limit = 10 } = {}) {
  limit = clampInt(limit, 10, 1, 40);
  const params = [];
  const yv = year ? clampInt(year, 0, 1900, 2100) : null;
  const yexpr = yv ? '?' : '(SELECT MAX(obs_year) FROM LngTrade)';
  if (yv) params.push(yv, yv); // used in the CROSS JOIN and the WHERE
  const [rows] = await db.query(
    `SELECT c.country_name,
            ROUND(t.lng_export_bcm, 1)                       AS lng_export_bcm,
            ROUND(100 * t.lng_export_bcm / w.total, 1)       AS pct_of_world
     FROM LngTrade t
     JOIN Country c ON c.country_id = t.country_id
     CROSS JOIN (SELECT SUM(lng_export_bcm) AS total FROM LngTrade WHERE obs_year = ${yexpr}) w
     WHERE t.obs_year = ${yexpr} AND t.lng_export_bcm > 0
     ORDER BY t.lng_export_bcm DESC
     LIMIT ${limit}`, params);
  return rows;
}

// G1b — time series (2000→latest) for the current top-6 exporters, for the trend chart.
async function exporterTrends() {
  // Uses a JOIN to a derived table (not `IN (… LIMIT n)`) so it works on older MySQL/MariaDB
  // that reject "LIMIT & IN/ALL/ANY/SOME subquery" (ER_NOT_SUPPORTED_YET).
  const [rows] = await db.query(
    `SELECT c.country_name, t.obs_year, ROUND(t.lng_export_bcm, 1) AS lng_export_bcm
     FROM LngTrade t
     JOIN Country c ON c.country_id = t.country_id
     JOIN (SELECT country_id FROM LngTrade
           WHERE obs_year = (SELECT MAX(obs_year) FROM LngTrade) AND lng_export_bcm IS NOT NULL
           ORDER BY lng_export_bcm DESC LIMIT 6) top ON top.country_id = t.country_id
     WHERE t.lng_export_bcm IS NOT NULL AND t.obs_year >= 2000
     ORDER BY c.country_name, t.obs_year`);
  return rows;
}

// G2a — ranking of LNG IMPORTERS for a year (default: latest), with share of world imports.
async function topImporters({ year = null, limit = 10 } = {}) {
  limit = clampInt(limit, 10, 1, 40);
  const params = [];
  const yv = year ? clampInt(year, 0, 1900, 2100) : null;
  const yexpr = yv ? '?' : '(SELECT MAX(obs_year) FROM LngTrade)';
  if (yv) params.push(yv, yv);
  const [rows] = await db.query(
    `SELECT c.country_name,
            ROUND(t.lng_import_bcm, 1)                       AS lng_import_bcm,
            ROUND(100 * t.lng_import_bcm / w.total, 1)       AS pct_of_world
     FROM LngTrade t
     JOIN Country c ON c.country_id = t.country_id
     CROSS JOIN (SELECT SUM(lng_import_bcm) AS total FROM LngTrade WHERE obs_year = ${yexpr}) w
     WHERE t.obs_year = ${yexpr} AND t.lng_import_bcm > 0
     ORDER BY t.lng_import_bcm DESC
     LIMIT ${limit}`, params);
  return rows;
}

// G3 — world LNG totals per year, so a stacked chart's top-N bars can add an "Others" band
// that makes each bar equal the true global sum.
async function worldTotals() {
  const [rows] = await db.query(
    `SELECT obs_year,
            ROUND(SUM(lng_export_bcm), 1) AS exp_total,
            ROUND(SUM(lng_import_bcm), 1) AS imp_total
     FROM LngTrade WHERE obs_year >= 2000
     GROUP BY obs_year ORDER BY obs_year`);
  return rows;
}

// Distinct LngTrade years, newest first — populates the Q1/Q2 year filter dropdown.
async function tradeYears() {
  const [rows] = await db.query('SELECT DISTINCT obs_year AS y FROM LngTrade ORDER BY y DESC');
  return rows.map(r => r.y);
}

// G2b — time series (2000→latest) for the current top-6 importers, for the trend chart.
async function importerTrends() {
  // JOIN to a derived table (not `IN (… LIMIT n)`) — see exporterTrends note.
  const [rows] = await db.query(
    `SELECT c.country_name, t.obs_year, ROUND(t.lng_import_bcm, 1) AS lng_import_bcm
     FROM LngTrade t
     JOIN Country c ON c.country_id = t.country_id
     JOIN (SELECT country_id FROM LngTrade
           WHERE obs_year = (SELECT MAX(obs_year) FROM LngTrade) AND lng_import_bcm IS NOT NULL
           ORDER BY lng_import_bcm DESC LIMIT 6) top ON top.country_id = t.country_id
     WHERE t.lng_import_bcm IS NOT NULL AND t.obs_year >= 2000
     ORDER BY c.country_name, t.obs_year`);
  return rows;
}

// ============================================================================
// GAS production / consumption per country (GasAnnual) — Q5 / Q6
// ============================================================================
const GAS_COL = { production: 'production_bcm', consumption: 'consumption_bcm' }; // whitelist (no injection)

// ranking of countries by production/consumption for a year (default: latest), with world share.
async function topGas(measure, { year = null, limit = 10 } = {}) {
  const col = GAS_COL[measure];
  limit = clampInt(limit, 10, 1, 40);
  const params = [];
  const yv = year ? clampInt(year, 0, 1900, 2100) : null;
  const yexpr = yv ? '?' : '(SELECT MAX(obs_year) FROM GasAnnual)';
  if (yv) params.push(yv, yv);
  const [rows] = await db.query(
    `SELECT c.country_name,
            ROUND(g.${col}, 1)                   AS ${col},
            ROUND(100 * g.${col} / w.total, 1)   AS pct_of_world
     FROM GasAnnual g
     JOIN Country c ON c.country_id = g.country_id
     CROSS JOIN (SELECT SUM(${col}) AS total FROM GasAnnual WHERE obs_year = ${yexpr}) w
     WHERE g.obs_year = ${yexpr} AND g.${col} > 0
     ORDER BY g.${col} DESC
     LIMIT ${limit}`, params);
  return rows;
}

// time series (2000→latest) for the current top-6 countries by that measure, for the trend chart.
async function gasTrends(measure) {
  const col = GAS_COL[measure];
  const [rows] = await db.query(
    `SELECT c.country_name, g.obs_year, ROUND(g.${col}, 1) AS ${col}
     FROM GasAnnual g
     JOIN Country c ON c.country_id = g.country_id
     JOIN (SELECT country_id FROM GasAnnual
           WHERE obs_year = (SELECT MAX(obs_year) FROM GasAnnual) AND ${col} IS NOT NULL
           ORDER BY ${col} DESC LIMIT 6) top ON top.country_id = g.country_id
     WHERE g.${col} IS NOT NULL AND g.obs_year >= 2000
     ORDER BY c.country_name, g.obs_year`);
  return rows;
}

// world production & consumption totals per year (for the stacked "Others" band).
async function gasWorldTotals() {
  const [rows] = await db.query(
    `SELECT obs_year,
            ROUND(SUM(production_bcm), 1)  AS prod_total,
            ROUND(SUM(consumption_bcm), 1) AS cons_total
     FROM GasAnnual WHERE obs_year >= 2000
     GROUP BY obs_year ORDER BY obs_year`);
  return rows;
}

// distinct GasAnnual years, newest first — populates the Q5/Q6 year filter.
async function gasYears() {
  const [rows] = await db.query('SELECT DISTINCT obs_year AS y FROM GasAnnual ORDER BY y DESC');
  return rows.map(r => r.y);
}

module.exports = {
  p1, p2, p3, slopeMonthly,
  topGas, gasTrends, gasWorldTotals, gasYears,
  topExporters, exporterTrends, topImporters, importerTrends, worldTotals, tradeYears,
};
