# Stage 4 — Node.js web application

Express + `mysql2` app that presents each Stage 1.4 research question as an accessible
HTML table, backed by the `lng` MySQL database. The brief requires the app to be Node.js.

## Files (all ORIGINAL unless noted)
```
webapp/
  app.js            # Express server: routes -> queries -> render
  db.js             # mysql2 connection pool (connects as the read-only lngapp user)
  queries.js        # one function per research question (parameterised where user input is used)
  views/
    partials/header.ejs, footer.ejs
    index.ejs        # home: motivation + question cards
    question.ejs     # generic results table (+ optional filter)
    error.ejs        # friendly DB/404 error page
  public/style.css   # accessible styling
```

## Run it (in the Coursera lab)
1. Build the database first (from the repo root, in `mysql`):
   ```sql
   source sql/01_schema.sql;
   source sql/02_seed.sql;
   source sql/03_appuser.sql;   -- creates the read-only lngapp user
   ```
2. Install dependencies and start the server:
   ```bash
   cd webapp
   npm install
   node app.js
   ```
3. Open the built-in browser at **http://localhost:8088/**

## Design notes (for the report)
- **Least privilege:** the app connects as `lngapp`, which has only `SELECT` on `lng`
  (see `sql/03_appuser.sql`) — a bug or injection cannot modify data.
- **Safe queries:** user input (the Q1 year filter) is passed as a bound `?` parameter;
  the LIMIT is a sanitised integer.
- **Accessibility:** semantic `<main>/<nav>/<table>`, a skip link, `<th scope="col">`,
  `<caption>`, `aria-current` on the active nav item, labelled form control.
- **Config via env:** `DB_HOST/DB_USER/DB_PASSWORD/DB_NAME` and `PORT` override the defaults.
