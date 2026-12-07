#!/usr/bin/env python3
# CM3010 Midterm — data preparation pipeline
# ORIGINAL: written by Mizuki Matsuda
#
# Reads the two raw (wide-format) spreadsheets, pivots them to long form,
# reconciles country names into one canonical dimension, and writes:
#   - data/clean/*.csv          (one file per table, for inspection / local load)
#   - sql/02_seed.sql           (multi-row INSERTs to `source` in the Coursera lab)
#
# Unit note: 1 Bcm = 35,314.7 MMcf (conversion is done at query time, not stored).

import os
import pandas as pd

RAW = "data"
CLEAN = "data/clean"
os.makedirs(CLEAN, exist_ok=True)
MISSING = {"…", "", "nan", "n/a", "na", "-", "None"}

# ---------------------------------------------------------------- country reconciliation
# Map raw source labels (lower-cased) -> one canonical spelling shared by EIA and EI.
ALIASES = {
    "us": "United States", "usa": "United States",
    "korea, south": "South Korea", "south korea": "South Korea", "republic of korea": "South Korea",
    "trinidad & tobago": "Trinidad and Tobago", "trinidad and tobago": "Trinidad and Tobago",
    "china hong kong sar": "Hong Kong", "hong kong": "Hong Kong",
    "turkey": "Turkey", "türkiye": "Turkey", "turkiye": "Turkey",
    "czechia": "Czech Republic", "czech republic": "Czech Republic",
    "russian federation": "Russia", "russia": "Russia",
    "united arab emirates": "United Arab Emirates", "uae": "United Arab Emirates",
    "viet nam": "Vietnam", "vietnam": "Vietnam",
}
REGION = {
    # Europe
    "United Kingdom": "Europe", "France": "Europe", "Netherlands": "Europe", "Spain": "Europe",
    "Germany": "Europe", "Italy": "Europe", "Belgium": "Europe", "Poland": "Europe",
    "Portugal": "Europe", "Greece": "Europe", "Croatia": "Europe", "Lithuania": "Europe",
    "Finland": "Europe", "Turkey": "Europe", "Ireland": "Europe", "Sweden": "Europe",
    "Malta": "Europe",
    # Asia
    "Japan": "Asia", "South Korea": "Asia", "China": "Asia", "India": "Asia", "Taiwan": "Asia",
    "Thailand": "Asia", "Singapore": "Asia", "Indonesia": "Asia", "Pakistan": "Asia",
    "Bangladesh": "Asia", "Hong Kong": "Asia", "Philippines": "Asia", "Vietnam": "Asia",
    "Malaysia": "Asia",
    # Americas
    "Brazil": "Americas", "Argentina": "Americas", "Chile": "Americas", "Mexico": "Americas",
    "Colombia": "Americas", "Dominican Republic": "Americas", "Jamaica": "Americas",
    "Panama": "Americas", "Canada": "Americas", "United States": "Americas",
    "Peru": "Americas", "Trinidad and Tobago": "Americas",
    # Middle East / Africa
    "United Arab Emirates": "Middle East", "Kuwait": "Middle East", "Bahrain": "Middle East",
    "Jordan": "Middle East", "Israel": "Middle East", "Egypt": "Africa",
    "Qatar": "Middle East", "Oman": "Middle East", "Yemen": "Middle East",
    "Algeria": "Africa", "Angola": "Africa", "Nigeria": "Africa",
    # additional LNG exporters
    "Norway": "Europe", "Russia": "Europe",
    "Australia": "Asia", "Brunei": "Asia", "Papua New Guinea": "Asia",
}
# EI aggregate / non-country rows to skip
AGG_PREFIX = ("total", "of which", "other ", "oecd", "non-oecd", "european union",
              "cis", "world", "rest of", "note", "growth", "source", "w ", "n/a",
              "*", "less than", "^", "this does")
# exact non-country labels EI uses (sub-regions, defunct/aggregate entities)
AGG_EXACT = {"central america", "eastern africa", "middle africa", "western africa",
             "northern africa", "southern africa", "ussr", "european union #",
             "s. & cent. america"}

def canon(raw):
    k = str(raw).strip().rstrip("*").strip().lower()
    return ALIASES.get(k, str(raw).strip().rstrip("*").strip())

def is_aggregate(name):
    n = str(name).strip().lower()
    return (not n) or n in AGG_EXACT or n.startswith(AGG_PREFIX)

def num(v):
    if v is None: return None
    s = str(v).strip()
    if s in MISSING: return None
    try: return float(s)
    except ValueError: return None

# ---------------------------------------------------------------- 1) prices (Pink Sheet)
def parse_prices():
    raw = pd.read_excel(f"{RAW}/CMO-Historical-Data-Monthly.xlsx",
                        sheet_name="Monthly Prices", header=None)
    names = raw.iloc[4]
    wanted = {"Crude oil, Brent": "BRENT", "Crude oil, WTI": "WTI", "Crude oil, Dubai": "DUBAI",
              "Natural gas, US": "HH", "Natural gas, Europe": "EU",
              "Liquefied natural gas, Japan": "JPLNG"}
    col_bid = {}
    for j, val in names.items():
        if val is None: continue
        v = str(val).strip()
        for key, bid in wanted.items():
            if v.startswith(key):
                col_bid[j] = bid
    recs = []
    for i in range(6, len(raw)):
        period = raw.iloc[i, 0]
        if period is None: continue
        s = str(period).strip()
        if "M" not in s: continue
        y, m = s.split("M")
        date = f"{int(y):04d}-{int(m):02d}-01"
        for j, bid in col_bid.items():
            val = num(raw.iloc[i, j])
            if val is None: continue
            recs.append((bid, date, val))
    return pd.DataFrame(recs, columns=["benchmark_id", "obs_date", "price"])

# ---------------------------------------------------------------- 3) gas annual (EI)
def parse_ei(sheet, valname):
    raw = pd.read_excel(f"{RAW}/EI-Stats-Review-ALL-data.xlsx", sheet_name=sheet, header=None)
    years = raw.iloc[2]
    year_cols = {}
    seen = set()  # EI repeats the latest year for 'share' and 'growth' columns — keep only the first
    for j in years.index:
        if j == 0: continue
        yv = years[j]
        if yv is None: continue
        try: yr = int(float(yv))
        except (ValueError, TypeError): continue
        if 1900 <= yr <= 2025 and yr not in seen:
            year_cols[j] = yr
            seen.add(yr)
    recs = []
    for i in range(4, len(raw)):
        name = raw.iloc[i, 0]
        if is_aggregate(name): continue
        c = canon(name)
        for j, yr in year_cols.items():
            v = num(raw.iloc[i, j])
            if v is None: continue
            recs.append((c, yr, v))
    return pd.DataFrame(recs, columns=["country", "obs_year", valname])

def parse_gas_annual():
    prod = parse_ei("Gas Production - Bcm", "production_bcm")
    cons = parse_ei("Gas Consumption - Bcm", "consumption_bcm")
    return prod.merge(cons, on=["country", "obs_year"], how="outer")

# --------------------------------------------------- 4) global LNG trade (EI, by country)
# The EI review also publishes LNG exports and imports by country (annual, Bcm). Unlike the
# US-only EIA file, these tabs cover every exporter (Australia, Qatar, US, …) and importer
# (Japan, Korea, Taiwan, China, India, …), giving a GLOBAL view of the LNG market.
# NB: these tabs put the first country at row-index 3 (not 4 as the production/consumption
# tabs), so we use a dedicated reader and let is_aggregate() drop the Total/Other/Rest rows.
def parse_ei_trade(sheet, valname):
    raw = pd.read_excel(f"{RAW}/EI-Stats-Review-ALL-data.xlsx", sheet_name=sheet, header=None)
    years = raw.iloc[2]
    year_cols, seen = {}, set()
    for j in years.index:
        if j == 0: continue
        yv = years[j]
        if yv is None: continue
        try: yr = int(float(yv))
        except (ValueError, TypeError): continue
        if 1900 <= yr <= 2025 and yr not in seen:
            year_cols[j] = yr; seen.add(yr)
    recs = []
    for i in range(3, len(raw)):                 # start right after the year-header row
        name = raw.iloc[i, 0]
        if is_aggregate(name): continue
        c = canon(name)
        for j, yr in year_cols.items():
            v = num(raw.iloc[i, j])
            if v is None: continue
            recs.append((c, yr, v))
    return pd.DataFrame(recs, columns=["country", "obs_year", valname])

def parse_lng_trade():
    exp = parse_ei_trade("Gas - LNG exports bcm", "lng_export_bcm")
    imp = parse_ei_trade("Gas - LNG imports bcm", "lng_import_bcm")
    return exp.merge(imp, on=["country", "obs_year"], how="outer")

# ---------------------------------------------------------------- build & write
def main():
    prices = parse_prices()
    gas = parse_gas_annual()
    lngtrade = parse_lng_trade()

    benchmarks = pd.DataFrame([
        ("HH",    "Natural gas, US (Henry Hub)",       "gas", "$/mmbtu", "US",     "World Bank Pink Sheet"),
        ("EU",    "Natural gas, Europe",               "gas", "$/mmbtu", "Europe", "World Bank Pink Sheet"),
        ("JPLNG", "Liquefied natural gas, Japan (cif)", "gas", "$/mmbtu", "Asia",   "World Bank Pink Sheet"),
        ("BRENT", "Crude oil, Brent",                  "oil", "$/bbl",   "Europe", "World Bank Pink Sheet"),
        ("WTI",   "Crude oil, WTI",                    "oil", "$/bbl",   "US",     "World Bank Pink Sheet"),
        ("DUBAI", "Crude oil, Dubai",                  "oil", "$/bbl",   "Asia",   "World Bank Pink Sheet"),
    ], columns=["benchmark_id", "name", "commodity", "unit", "region", "notes"])

    # canonical country dimension = union of EI gas countries + LNG-trade countries
    names = sorted(set(gas["country"]) | set(lngtrade["country"]))
    country = pd.DataFrame({"country_id": range(1, len(names) + 1), "country_name": names})
    country["region"] = country["country_name"].map(REGION)
    country["iso_code"] = None
    cid = dict(zip(country["country_name"], country["country_id"]))

    gas["country_id"] = gas["country"].map(cid)
    lngtrade["country_id"] = lngtrade["country"].map(cid)
    gas = gas[["country_id", "obs_year", "production_bcm", "consumption_bcm"]]
    lngtrade = lngtrade[["country_id", "obs_year", "lng_export_bcm", "lng_import_bcm"]]

    for name, df in [("country", country), ("benchmark", benchmarks),
                     ("price", prices), ("gasannual", gas),
                     ("lngtrade", lngtrade)]:
        df.to_csv(f"{CLEAN}/{name}.csv", index=False)

    # --- summary ---
    print(f"prices:     {len(prices):>6} rows, benchmarks used: {prices.benchmark_id.nunique()}")
    print(f"gas annual: {len(gas):>6} rows, countries: {gas.country_id.nunique()}")
    print(f"lng trade:  {len(lngtrade):>6} rows, countries: {lngtrade.country_id.nunique()} "
          f"(exporters+importers, EI global tabs)")
    print(f"countries:  {len(country):>6} canonical")

    # --- SQL seed ---
    write_seed(country, benchmarks, prices, gas, lngtrade)
    print("wrote data/clean/*.csv and sql/02_seed.sql")

def esc(v):
    if v is None or (isinstance(v, float) and pd.isna(v)): return "NULL"
    if isinstance(v, (int,)): return str(v)
    if isinstance(v, float): return f"{v:.4f}"
    return "'" + str(v).replace("\\", "\\\\").replace("'", "''") + "'"

def insert_block(f, table, cols, rows, batch=500):
    if not rows: return
    collist = "(" + ", ".join(cols) + ")"
    for k in range(0, len(rows), batch):
        chunk = rows[k:k+batch]
        f.write(f"INSERT INTO {table} {collist} VALUES\n")
        f.write(",\n".join("(" + ", ".join(esc(v) for v in r) + ")" for r in chunk))
        f.write(";\n")

def _coerce(x):
    if x is None: return None
    if hasattr(x, "item"):        # numpy scalar -> native python
        x = x.item()
    if isinstance(x, float) and pd.isna(x): return None
    return x

def rows_of(df):
    return [tuple(_coerce(x) for x in r) for r in df.itertuples(index=False, name=None)]

def write_seed(country, bench, prices, gas, lngtrade):
    with open("sql/02_seed.sql", "w") as f:
        f.write("-- CM3010 Midterm — instance data (generated by prep_data.py)\n")
        f.write("-- ORIGINAL pipeline by Mizuki Matsuda; run after 01_schema.sql\nUSE lng;\n\n")
        insert_block(f, "Country", ["country_id","country_name","region","iso_code"], rows_of(country))
        insert_block(f, "Benchmark", ["benchmark_id","name","commodity","unit","region","notes"], rows_of(bench))
        insert_block(f, "PriceObservation", ["benchmark_id","obs_date","price"], rows_of(prices))
        insert_block(f, "GasAnnual", ["country_id","obs_year","production_bcm","consumption_bcm"], rows_of(gas))
        insert_block(f, "LngTrade", ["country_id","obs_year","lng_export_bcm","lng_import_bcm"], rows_of(lngtrade))

if __name__ == "__main__":
    main()
