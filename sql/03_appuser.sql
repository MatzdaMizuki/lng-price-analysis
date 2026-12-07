-- CM3010 Midterm — application database user
-- ORIGINAL: written by Mizuki Matsuda
-- The web app connects as this user, which can ONLY read (SELECT) the lng database.
-- It cannot INSERT/UPDATE/DELETE or touch any other schema — appropriate least privilege.
--
-- Notes for the lab (same issues as the Movies lab):
--   * created as '%' so node's default TCP connection is accepted
--     (a 'localhost' user would need socketPath in db.js);
--   * mysql_native_password so the older mysql/mysql2 driver can authenticate.

CREATE USER IF NOT EXISTS 'lngapp'@'%'
  IDENTIFIED WITH mysql_native_password BY 'lng_pw';

GRANT SELECT ON lng.* TO 'lngapp'@'%';

FLUSH PRIVILEGES;
