// ORIGINAL: written by Mizuki Matsuda
// MySQL connection pool (mysql2). The app connects as a LIMITED-PRIVILEGE user
// (SELECT only — see sql/03_appuser.sql), so a bug or injection cannot modify data.
const mysql = require('mysql2');

const cfg = {
  host:     process.env.DB_HOST     || 'localhost',
  port:     process.env.DB_PORT     || 3306,
  user:     process.env.DB_USER     || 'lngapp',
  password: process.env.DB_PASSWORD || 'lng_pw',
  database: process.env.DB_NAME     || 'lng',
  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 0,
};
// If the lab refuses TCP for a localhost user (see lab note), set DB_SOCKET
// (e.g. /var/run/mysqld/mysqld.sock) to connect over the UNIX socket instead.
if (process.env.DB_SOCKET) cfg.socketPath = process.env.DB_SOCKET;

const pool = mysql.createPool(cfg);

// Export the promise-based API so routes can use async/await.
module.exports = pool.promise();
