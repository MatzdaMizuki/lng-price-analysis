-- CM3010 Midterm — MySQL schema
-- ORIGINAL: written by Mizuki Matsuda
-- Implements the Stage 2 relational model (all relations in BCNF).
-- Scope: global LNG trade + gas production/consumption (EI),
--        and gas/oil price benchmarks (World Bank Pink Sheet).

CREATE DATABASE IF NOT EXISTS lng CHARACTER SET utf8mb4;
USE lng;

-- Drop in reverse-dependency order so the script is re-runnable
DROP TABLE IF EXISTS PriceObservation;
DROP TABLE IF EXISTS LngTrade;
DROP TABLE IF EXISTS GasAnnual;
DROP TABLE IF EXISTS Benchmark;
DROP TABLE IF EXISTS Country;

-- ---------- Dimension: Country ----------
-- Canonical list that reconciles the different country names across the EI source tabs.
CREATE TABLE Country (
  country_id   INT AUTO_INCREMENT PRIMARY KEY,
  country_name VARCHAR(100) NOT NULL,
  region       VARCHAR(50),               -- Europe / Asia / Americas ... (query-time link to Benchmark.region)
  iso_code     CHAR(3),
  UNIQUE KEY uq_country_name (country_name)
);

-- ---------- Dimension: Benchmark ----------
-- Per-series metadata kept OUT of the price rows (this is what earns BCNF).
CREATE TABLE Benchmark (
  benchmark_id VARCHAR(10) PRIMARY KEY,    -- 'HH', 'EU', 'JPLNG', 'BRENT'
  name         VARCHAR(100) NOT NULL,
  commodity    ENUM('gas','oil') NOT NULL,
  unit         VARCHAR(20)  NOT NULL,      -- '$/mmbtu', '$/bbl'
  region       VARCHAR(50),
  notes        VARCHAR(255)
);

-- ---------- Fact: PriceObservation (World Bank Pink Sheet, long form) ----------
CREATE TABLE PriceObservation (
  benchmark_id VARCHAR(10) NOT NULL,
  obs_date     DATE        NOT NULL,       -- first day of the month
  price        DECIMAL(12,4),
  PRIMARY KEY (benchmark_id, obs_date),
  FOREIGN KEY (benchmark_id) REFERENCES Benchmark(benchmark_id),
  CHECK (price IS NULL OR price >= 0)
);

-- ---------- Fact: GasAnnual (EI production + consumption, same grain) ----------
CREATE TABLE GasAnnual (
  country_id      INT      NOT NULL,
  obs_year        SMALLINT NOT NULL,
  production_bcm  DECIMAL(12,3),           -- billion cubic metres
  consumption_bcm DECIMAL(12,3),
  PRIMARY KEY (country_id, obs_year),
  FOREIGN KEY (country_id) REFERENCES Country(country_id)
);

-- ---------- Fact: LngTrade (EI GLOBAL LNG exports + imports by country) ----------
-- The whole market: every exporter (Australia, Qatar, US, …) and importer (Japan, Korea,
-- Taiwan, China, India, …), annual, in Bcm — from the EI "LNG exports/imports bcm" tabs.
CREATE TABLE LngTrade (
  country_id      INT      NOT NULL,
  obs_year        SMALLINT NOT NULL,
  lng_export_bcm  DECIMAL(12,3),           -- LNG exported by this country that year
  lng_import_bcm  DECIMAL(12,3),           -- LNG imported by this country that year
  PRIMARY KEY (country_id, obs_year),
  FOREIGN KEY (country_id) REFERENCES Country(country_id),
  CHECK (lng_export_bcm IS NULL OR lng_export_bcm >= 0),
  CHECK (lng_import_bcm IS NULL OR lng_import_bcm >= 0)
);
