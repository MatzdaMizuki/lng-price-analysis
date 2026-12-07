// ORIGINAL: written by Mizuki Matsuda
// Express web application for the CM3010 midterm. Presents each research question as BOTH
// an accessible graph (inline SVG) and an HTML table, backed by the MySQL `lng` database.
// Order tells the story: Q1-Q2 the GLOBAL LNG trade (who exports / imports — the big
// players), Q3-Q4 the regional PRICE structure (gas vs oil).
const express = require('express');
const path = require('path');
const q = require('./queries');
const { lineChart, barChart, stackedBarChart } = require('./charts');

// Build a stacked series list from top-N country trends + an "Others" band so each
// bar equals the world total. totalsByYear maps year -> world total for that measure.
function stackWithOthers(xLabels, series, totalsByYear) {
  const others = xLabels.map((y, i) => {
    const t = totalsByYear[+y];
    if (t == null) return null;
    const named = series.reduce((acc, s) => acc + (Number.isFinite(s.values[i]) ? s.values[i] : 0), 0);
    return Math.max(0, +(t - named).toFixed(1));
  });
  return [...series, { label: 'Others', values: others, color: '#b8c0cc' }];
}

const app = express();
const PORT = process.env.PORT || 8088;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));

const num = v => (v === null || v === undefined || v === '' ? null : Number(v));

// Pivot long trend rows [{country_name, obs_year, <valKey>}] into {xLabels, series} for a line chart.
function pivotTrend(rows, valKey) {
  const years = [...new Set(rows.map(r => r.obs_year))].sort((a, b) => a - b);
  const names = [...new Set(rows.map(r => r.country_name))];
  const series = names.map(n => ({
    label: n,
    values: years.map(y => {
      const m = rows.find(r => r.country_name === n && r.obs_year === y);
      return m ? num(m[valKey]) : null;
    }),
  }));
  return { xLabels: years.map(String), series };
}

// Question catalogue — drives the nav bar and the home page cards.
const QUESTIONS = [
  { id: 'q1', title: "Q1 · Who exports the world's LNG?",
    desc: 'LNG exports by country over time — the rise of the US, Qatar and Australia.' },
  { id: 'q2', title: "Q2 · Who imports the world's LNG?",
    desc: 'LNG imports by country over time — Japan, Korea, Taiwan, China and India.' },
  { id: 'q3', title: 'Q3 · Is there a single gas price?',
    desc: 'Regional gas benchmarks (diverge) vs regional oil markers (one global price), per year.' },
  { id: 'q4', title: 'Q4 · Which regions are oil-linked?',
    desc: 'Monthly gas ÷ Brent ratio by region — Japan a stable oil-indexed band, US/Europe free.' },
  { id: 'q5', title: 'Q5 · Who produces the most gas?',
    desc: 'Gas production by country over time (EI, Bcm).' },
  { id: 'q6', title: 'Q6 · Who consumes the most gas?',
    desc: 'Gas consumption by country over time (EI, Bcm).' },
];

// Column definitions (key -> visible label) for the generic results table.
const COLUMNS = {
  q1: [['country_name','Country'],['lng_export_bcm','LNG exports (Bcm)'],['pct_of_world','% of world']],
  q2: [['country_name','Country'],['lng_import_bcm','LNG imports (Bcm)'],['pct_of_world','% of world']],
  q3: [['yr','Year'],['us_henryhub_mmbtu','US HH gas ($/mmbtu)'],
       ['europe_mmbtu','Europe gas ($/mmbtu)'],['japan_lng_mmbtu','Japan LNG ($/mmbtu)'],
       ['wti_bbl','WTI oil ($/bbl)'],['brent_bbl','Brent oil ($/bbl)'],['dubai_bbl','Dubai oil ($/bbl)']],
  q4: [['yr','Year'],['us_slope','US HH ÷ Brent'],['eu_slope','Europe ÷ Brent'],['japan_slope','Japan LNG ÷ Brent']],
  q5: [['country_name','Country'],['production_bcm','Production (Bcm)'],['pct_of_world','% of world']],
  q6: [['country_name','Country'],['consumption_bcm','Consumption (Bcm)'],['pct_of_world','% of world']],
};
const cols = id => COLUMNS[id].map(([key, label]) => ({ key, label }));

app.get('/', (req, res) => {
  res.render('index', { title: 'Home', active: 'home', questions: QUESTIONS });
});

// ---- Q1 / Q2: global trade — trend line chart + latest-year ranking table ----
app.get('/q1', async (req, res, next) => {
  try {
    const year = req.query.year || '';
    const [ranking, trends, totals, yearList] = await Promise.all(
      [q.topExporters({ year: year || null }), q.exporterTrends(), q.worldTotals(), q.tradeYears()]);
    const { xLabels, series } = pivotTrend(trends, 'lng_export_bcm');
    const totByYear = Object.fromEntries(totals.map(r => [r.obs_year, num(r.exp_total)]));
    res.render('question', {
      title: "Q1 · Who exports the world's LNG?", active: 'q1', questions: QUESTIONS,
      description: 'LNG exports by country (EI, Bcm), stacked so each bar is the world total. The six biggest exporters ' +
                   'are shown individually (US, Qatar and Australia dominate, rising strongly since ~2016) with everyone else as "Others"; the table ranks the chosen year (default: latest) with each share of world exports.',
      columns: cols('q1'), rows: ranking,
      filter: { name: 'year', label: 'Rank year', options: yearList, selected: year },
      chart: series.length ? stackedBarChart({ xLabels, series: stackWithOthers(xLabels, series, totByYear),
        yLabel: 'Bcm', title: 'Global LNG exports by country (stacked = world total), 2000→latest',
        desc: 'Stacked bars of LNG exports by country per year; total height is world exports, the US/Qatar/Australia bands dominate.' }) : null,
    });
  } catch (e) { next(e); }
});

app.get('/q2', async (req, res, next) => {
  try {
    const year = req.query.year || '';
    const [ranking, trends, totals, yearList] = await Promise.all(
      [q.topImporters({ year: year || null }), q.importerTrends(), q.worldTotals(), q.tradeYears()]);
    const { xLabels, series } = pivotTrend(trends, 'lng_import_bcm');
    const totByYear = Object.fromEntries(totals.map(r => [r.obs_year, num(r.imp_total)]));
    res.render('question', {
      title: "Q2 · Who imports the world's LNG?", active: 'q2', questions: QUESTIONS,
      description: 'LNG imports by country (EI, Bcm), stacked so each bar is the world total. The six biggest importers ' +
                   "are shown individually — Japan leads through 2012–2016 while China's band grows to overtake it by ~2021 — with everyone else as \"Others\"; the table ranks the chosen year (default: latest) with each share of world imports.",
      columns: cols('q2'), rows: ranking,
      filter: { name: 'year', label: 'Rank year', options: yearList, selected: year },
      chart: series.length ? stackedBarChart({ xLabels, series: stackWithOthers(xLabels, series, totByYear),
        yLabel: 'Bcm', title: 'Global LNG imports by country (stacked = world total), 2000→latest',
        desc: 'Stacked bars of LNG imports by country per year; total height is world imports, with Asia dominant.' }) : null,
    });
  } catch (e) { next(e); }
});

// ---- Q5 / Q6: gas production & consumption per country — stacked like Q1/Q2 ----
app.get('/q5', async (req, res, next) => {
  try {
    const year = req.query.year || '';
    const [ranking, trends, totals, yearList] = await Promise.all(
      [q.topGas('production', { year: year || null }), q.gasTrends('production'), q.gasWorldTotals(), q.gasYears()]);
    const { xLabels, series } = pivotTrend(trends, 'production_bcm');
    const totByYear = Object.fromEntries(totals.map(r => [r.obs_year, num(r.prod_total)]));
    res.render('question', {
      title: 'Q5 · Who produces the most gas?', active: 'q5', questions: QUESTIONS,
      description: 'Gas production by country (EI, Bcm), stacked so each bar is the world total. The six biggest producers ' +
                   'are shown individually with everyone else as "Others"; the table ranks the chosen year (default: latest) with each share of world production.',
      columns: cols('q5'), rows: ranking,
      filter: { name: 'year', label: 'Rank year', options: yearList, selected: year },
      chart: series.length ? stackedBarChart({ xLabels, series: stackWithOthers(xLabels, series, totByYear),
        yLabel: 'Bcm', title: 'Gas production by country (stacked = world total), 2000→latest',
        desc: 'Stacked bars of gas production by country per year; total height is world production.' }) : null,
    });
  } catch (e) { next(e); }
});

app.get('/q6', async (req, res, next) => {
  try {
    const year = req.query.year || '';
    const [ranking, trends, totals, yearList] = await Promise.all(
      [q.topGas('consumption', { year: year || null }), q.gasTrends('consumption'), q.gasWorldTotals(), q.gasYears()]);
    const { xLabels, series } = pivotTrend(trends, 'consumption_bcm');
    const totByYear = Object.fromEntries(totals.map(r => [r.obs_year, num(r.cons_total)]));
    res.render('question', {
      title: 'Q6 · Who consumes the most gas?', active: 'q6', questions: QUESTIONS,
      description: 'Gas consumption by country (EI, Bcm), stacked so each bar is the world total. The six biggest consumers ' +
                   'are shown individually with everyone else as "Others"; the table ranks the chosen year (default: latest) with each share of world consumption.',
      columns: cols('q6'), rows: ranking,
      filter: { name: 'year', label: 'Rank year', options: yearList, selected: year },
      chart: series.length ? stackedBarChart({ xLabels, series: stackWithOthers(xLabels, series, totByYear),
        yLabel: 'Bcm', title: 'Gas consumption by country (stacked = world total), 2000→latest',
        desc: 'Stacked bars of gas consumption by country per year; total height is world consumption.' }) : null,
    });
  } catch (e) { next(e); }
});

// ---- Q3: gas vs oil side by side — the key comparison ----
app.get('/q3', async (req, res, next) => {
  try {
    const rows = await q.p1();
    const yrs = rows.map(r => String(r.yr));
    const gas = lineChart({
      xLabels: yrs, yLabel: '$/mmbtu', title: 'Regional GAS prices',
      series: [
        { label: 'US (Henry Hub)',  values: rows.map(r => num(r.us_henryhub_mmbtu)) },
        { label: 'Europe (TTF)',    values: rows.map(r => num(r.europe_mmbtu)) },
        { label: 'Asia (Japan LNG)', values: rows.map(r => num(r.japan_lng_mmbtu)) },
      ],
      desc: 'Three regional gas benchmarks per year; they diverge sharply — Japan high after Fukushima, Europe spiking in 2022.',
    });
    const oil = lineChart({
      xLabels: yrs, yLabel: '$/bbl', title: 'Regional OIL prices',
      series: [
        { label: 'US (WTI)',     values: rows.map(r => num(r.wti_bbl)) },
        { label: 'Europe (Brent)', values: rows.map(r => num(r.brent_bbl)) },
        { label: 'Asia (Dubai)', values: rows.map(r => num(r.dubai_bbl)) },
      ],
      desc: 'The three regional crude markers per year; the lines sit almost on top of each other — a single global oil price.',
    });
    res.render('question', {
      title: 'Q3 · Is there a single gas price?', active: 'q3', questions: QUESTIONS,
      description: 'Same colours = same region (US blue, Europe red, Asia green). On the left the three regional ' +
                   'gas benchmarks diverge sharply — Japan LNG high after Fukushima (2012–2016), Europe spiking during the 2022 energy crisis. ' +
                   'On the right the three regional oil markers (WTI, Brent, Dubai) move almost identically: oil is one global price, gas is not.',
      columns: cols('q3'), rows, filter: null,
      chart: [
        { svg: gas, label: 'Gas — three regional benchmarks ($/mmbtu): prices diverge sharply by region.' },
        { svg: oil, label: 'Oil — three regional markers ($/bbl): the lines overlap — one global price.' },
      ],
    });
  } catch (e) { next(e); }
});

// ---- Q4: monthly gas ÷ Brent ratio by region — who is oil-linked, and is it stable? ----
app.get('/q4', async (req, res, next) => {
  try {
    const rows = await q.slopeMonthly();
    const months = [...new Set(rows.map(r => r.month))]; // already ordered by date
    const idx = {}; // (month|region) -> slope
    for (const r of rows) idx[r.month + '|' + r.region] = num(r.slope);
    const REGI = [['HH', 'US (Henry Hub)'], ['EU', 'Europe'], ['JPLNG', 'Asia (Japan LNG)']];
    const series = REGI.map(([bid, label]) => ({ label, values: months.map(mo => idx[mo + '|' + bid] ?? null) }));
    const chart = lineChart({
      xLabels: months, series, yLabel: 'gas ÷ Brent',
      title: 'Monthly gas-to-oil ratio by region',
      desc: 'Monthly gas price divided by Brent for each region; Japan holds a stable oil-indexed band while US and Europe swing freely.',
    });
    // compact table: yearly average of the monthly ratio per region
    const years = [...new Set(months.map(m => +m.slice(0, 4)))];
    const avg = (bid, y) => {
      const xs = months.filter(m => +m.slice(0, 4) === y).map(m => idx[m + '|' + bid]).filter(v => v != null);
      return xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(3) : null;
    };
    const trows = years.map(y => ({ yr: y, us_slope: avg('HH', y), eu_slope: avg('EU', y), japan_slope: avg('JPLNG', y) }));
    res.render('question', {
      title: "Q4 · Which regions are oil-linked, and is it stable?", active: 'q4', questions: QUESTIONS,
      description: 'The gas ÷ Brent ratio, monthly, for each region. Japan LNG holds a fairly stable band (~0.13–0.25) — the ' +
                   'signature of oil-indexed long-term contracts — while US Henry Hub and Europe swing widely and independently, because they are gas-on-gas ' +
                   'hub markets, not oil-linked. Watch whether Japan\'s band drifts as Asian contracts gradually add hub indices. (Table: yearly average of the monthly ratio.)',
      columns: cols('q4'), rows: trows, chart, filter: null,
    });
  } catch (e) { next(e); }
});

// 404 + error handlers (DB failures render a friendly page, not a stack trace).
app.use((req, res) => res.status(404).render('error', {
  title: 'Not found', questions: QUESTIONS, message: 'Page not found.' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('error', {
    title: 'Error', questions: QUESTIONS,
    message: 'Database error — is MySQL running and is the lngapp user set up? (' + err.code + ')' });
});

app.listen(PORT, () => console.log('LNG app listening on http://localhost:' + PORT));
