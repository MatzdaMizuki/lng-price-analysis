# Natural gas and LNG: a relational database and web app

A relational database and Node.js web app that join three open energy datasets to answer questions a single spreadsheet cannot. This was my CM3010 *Databases and Advanced Data Techniques* midterm project (University of London / Goldsmiths).

I chose the topic because I worked as an LNG strategy advisor from 2012 to 2016, when Japan replaced its nuclear power with LNG after Fukushima. I wanted to check with real data the market structure I worked with then.

![App home page](docs/img/app-home.png)

## What it does

- **Combines three sources:** World Bank gas and oil price benchmarks, Energy Institute global LNG trade, and national gas production and consumption.
- **Normalises wide spreadsheets:** a Python pipeline reshapes the three wide-format files into long form and reconciles inconsistent country names into one table.
- **Models the data in MySQL:** five tables in Boyce-Codd normal form, with keys and constraints.
- **Answers the research questions in SQL:** joins, a self-join and conditional-aggregate pivots.
- **Presents the results:** a Node.js app turns each question into an accessible chart and table.

## What the data shows

| Question | Finding |
|---|---|
| Who exports LNG? (2024) | The US (21.8% of world exports), Qatar (20.2%) and Australia (20.2%) are almost level. |
| Who imports LNG? (2024) | China is first (22.1%), ahead of Japan (18.7%). Japan imported 119.8 Bcm in 2012 and 89.0 Bcm in 2024, while China went from 20.1 to 105.2 Bcm. |
| Is there one gas price? | No. In 2022 Europe averaged $40.34/mmbtu, Japan LNG $18.43 and US Henry Hub $6.37. The three oil benchmarks (WTI, Brent, Dubai) stayed within a few dollars of each other. |
| Which regions are oil-linked? | Japan's gas-to-Brent ratio was 0.170 in 2012–2016 and 0.169 in 2021–2024, so it stayed steady. Europe's rose from 0.110 to 0.231, which reflects the 2022 gas crisis. US Henry Hub stayed near 0.04, consistent with gas-on-gas pricing. |

![Gas and oil prices by region](docs/img/app-q3.png)

## Database design

Two strong entities (`Country`, `Benchmark`) and three measurement tables that depend on them. Series metadata such as unit and region is kept out of the price rows, which is what gets the schema to BCNF.

![Entity-relationship diagram](docs/img/er-diagram.png)

![Relational schema](docs/img/schema-diagram.png)

## Repository layout

| Path | Contents |
|---|---|
| `sql/01_schema.sql` | Schema, keys and constraints |
| `sql/02_seed.sql` | Generated data (`INSERT` statements) |
| `sql/03_appuser.sql` | Read-only database user for the app (least privilege) |
| `sql/04_queries.sql` | The research queries |
| `webapp/` | Express, mysql2 and EJS app, with server-side SVG charts |
| `prep_data.py` | Reshapes the raw spreadsheets and writes `data/clean/*.csv` and the seed SQL |
| `data/clean/` | The cleaned tables as CSV |
| `docs/report.html` | The full written report (design decisions, normalisation, queries) |

## Run it

**Without MySQL** (reads the CSV files):

```bash
cd webapp
npm install
node preview-no-db.js      # then open http://localhost:8086
```

**With MySQL:**

```sql
source sql/01_schema.sql;
source sql/02_seed.sql;
source sql/03_appuser.sql;
```

```bash
cd webapp
npm install
node app.js                # then open http://localhost:8088
```

The app connects as a user that can only run `SELECT`. The `lng_pw` password in `03_appuser.sql` is a placeholder for a local demo database. Set `DB_PASSWORD` for anything else. The year filter uses bound parameters, so it is not open to SQL injection.

## Data sources

The raw spreadsheets are not included. Download them from the sources below and put them in `data/` if you want to re-run `prep_data.py`.

- World Bank, [Commodity Markets "Pink Sheet"](https://www.worldbank.org/en/research/commodity-markets), monthly prices (CC BY 4.0)
- Energy Institute, [Statistical Review of World Energy 2025](https://www.energyinst.org/statistical-review/resources-and-data-downloads) (free to use with acknowledgement)
- U.S. Energy Information Administration, [US Natural Gas Exports by Country](https://www.eia.gov/dnav/ng/ng_move_expc_s1_m.htm) (public domain)

## Notes

- This is university coursework. All code in this repository is my own, apart from the libraries listed in `webapp/package.json`.
- The study notes that go with this module are on my [portfolio site](https://matzdamizuki.github.io).
