-- CM3010 Midterm — Stage 3.4 queries (reference; the web app's queries.js mirrors these)
-- ORIGINAL: written by Mizuki Matsuda
-- Each query answers one of the six research questions the app exposes (Q1–Q6).
-- All are joins/aggregations across the relations — none is a single-sheet sort.
USE lng;

-- =====================================================================
-- Q1 · Who exports the world's LNG?   (LngTrade)
--     Latest-year ranking with each country's share of world LNG exports.
-- =====================================================================
SELECT c.country_name,
       ROUND(t.lng_export_bcm, 1)                 AS lng_export_bcm,
       ROUND(100 * t.lng_export_bcm / w.total, 1) AS pct_of_world
FROM LngTrade t
JOIN Country c ON c.country_id = t.country_id
CROSS JOIN (SELECT SUM(lng_export_bcm) AS total FROM LngTrade
            WHERE obs_year = (SELECT MAX(obs_year) FROM LngTrade)) w
WHERE t.obs_year = (SELECT MAX(obs_year) FROM LngTrade) AND t.lng_export_bcm > 0
ORDER BY t.lng_export_bcm DESC;

-- =====================================================================
-- Q2 · Who imports the world's LNG?   (LngTrade)
-- =====================================================================
SELECT c.country_name,
       ROUND(t.lng_import_bcm, 1)                 AS lng_import_bcm,
       ROUND(100 * t.lng_import_bcm / w.total, 1) AS pct_of_world
FROM LngTrade t
JOIN Country c ON c.country_id = t.country_id
CROSS JOIN (SELECT SUM(lng_import_bcm) AS total FROM LngTrade
            WHERE obs_year = (SELECT MAX(obs_year) FROM LngTrade)) w
WHERE t.obs_year = (SELECT MAX(obs_year) FROM LngTrade) AND t.lng_import_bcm > 0
ORDER BY t.lng_import_bcm DESC;

-- =====================================================================
-- Q3 · Is there a single gas price?   (PriceObservation)
--     Per year: three regional GAS benchmarks (diverge) beside three regional
--     OIL markers (move together = one global price). Conditional-aggregate pivot.
-- =====================================================================
SELECT YEAR(obs_date) AS yr,
       ROUND(AVG(CASE WHEN benchmark_id='HH'    THEN price END), 2) AS us_henryhub_mmbtu,
       ROUND(AVG(CASE WHEN benchmark_id='EU'    THEN price END), 2) AS europe_mmbtu,
       ROUND(AVG(CASE WHEN benchmark_id='JPLNG' THEN price END), 2) AS japan_lng_mmbtu,
       ROUND(AVG(CASE WHEN benchmark_id='WTI'   THEN price END), 2) AS wti_bbl,
       ROUND(AVG(CASE WHEN benchmark_id='BRENT' THEN price END), 2) AS brent_bbl,
       ROUND(AVG(CASE WHEN benchmark_id='DUBAI' THEN price END), 2) AS dubai_bbl
FROM PriceObservation
WHERE YEAR(obs_date) >= 2000
GROUP BY YEAR(obs_date)
ORDER BY yr;

-- =====================================================================
-- Q4 · Which regions are oil-linked?   (PriceObservation self-join)
--     Monthly gas-to-Brent ratio per region: Japan holds a stable oil-indexed
--     band; US Henry Hub and Europe swing independently (gas-on-gas hubs).
-- =====================================================================
SELECT DATE_FORMAT(g.obs_date, '%Y-%m') AS month,
       g.benchmark_id                   AS region,
       ROUND(g.price / o.price, 4)      AS slope
FROM PriceObservation g
JOIN PriceObservation o ON o.benchmark_id = 'BRENT' AND o.obs_date = g.obs_date
WHERE g.benchmark_id IN ('HH','EU','JPLNG') AND g.price IS NOT NULL AND o.price > 0
  AND YEAR(g.obs_date) >= 2000
ORDER BY g.obs_date;

-- =====================================================================
-- Q5 · Who produces the most gas?   (GasAnnual)
-- =====================================================================
SELECT c.country_name,
       ROUND(g.production_bcm, 1)                 AS production_bcm,
       ROUND(100 * g.production_bcm / w.total, 1) AS pct_of_world
FROM GasAnnual g
JOIN Country c ON c.country_id = g.country_id
CROSS JOIN (SELECT SUM(production_bcm) AS total FROM GasAnnual
            WHERE obs_year = (SELECT MAX(obs_year) FROM GasAnnual)) w
WHERE g.obs_year = (SELECT MAX(obs_year) FROM GasAnnual) AND g.production_bcm > 0
ORDER BY g.production_bcm DESC;

-- =====================================================================
-- Q6 · Who consumes the most gas?   (GasAnnual)
-- =====================================================================
SELECT c.country_name,
       ROUND(g.consumption_bcm, 1)                 AS consumption_bcm,
       ROUND(100 * g.consumption_bcm / w.total, 1) AS pct_of_world
FROM GasAnnual g
JOIN Country c ON c.country_id = g.country_id
CROSS JOIN (SELECT SUM(consumption_bcm) AS total FROM GasAnnual
            WHERE obs_year = (SELECT MAX(obs_year) FROM GasAnnual)) w
WHERE g.obs_year = (SELECT MAX(obs_year) FROM GasAnnual) AND g.consumption_bcm > 0
ORDER BY g.consumption_bcm DESC;
