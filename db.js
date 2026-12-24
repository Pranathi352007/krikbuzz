const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DB_FILE || 'krikbuzz.db');
db.exec(`
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT, hash TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY AUTOINCREMENT, match TEXT, cycle INT, innings INT, over INT, data TEXT);
CREATE TABLE IF NOT EXISTS predictions(user INT, match TEXT, cycle INT, innings INT, over INT, bucket TEXT, points INT,
  UNIQUE(user, match, cycle, innings, over));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY, match TEXT, user INT, name TEXT, text TEXT, at INT);
CREATE TABLE IF NOT EXISTS commentary(key TEXT PRIMARY KEY, text TEXT);
`);
module.exports = db;
