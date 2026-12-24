const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { WebSocketServer } = require('ws');
const db = require('./db');
const game = require('./game');
const ai = require('./ai');

const SECRET = process.env.SECRET || crypto.randomBytes(32).toString('hex');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

// ---------- auth ----------
const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => `${salt}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`;
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('hex');
const session = u => {
  const body = `${u.id}.${Date.now() + 7 * 864e5}`;
  return { token: `${body}.${sign(body)}`, user: { id: u.id, email: u.email, name: u.name, role: u.role } };
};
function userOf(req) {
  const [id, exp, sig] = (req.headers.authorization || '').replace('Bearer ', '').split('.');
  if (!sig || !same(sig, sign(`${id}.${exp}`)) || Date.now() > +exp) fail(401, 'Please log in');
  return db.prepare('SELECT * FROM users WHERE id=?').get(+id) || fail(401, 'Please log in');
}
const createUser = (email, pw, name, role) =>
  db.prepare('INSERT INTO users(email,name,hash,role) VALUES(?,?,?,?)').run(email, name, hashPw(pw), role);
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (ADMIN_EMAIL && ADMIN_PASSWORD && !db.prepare('SELECT 1 FROM users WHERE email=?').get(ADMIN_EMAIL.toLowerCase()))
  createUser(ADMIN_EMAIL.toLowerCase(), ADMIN_PASSWORD, 'Admin', 'admin');

// ---------- realtime ----------
const clients = new Set();
const broadcast = msg => {
  const data = JSON.stringify(msg); // serialise once for everyone
  for (const ws of clients) if (ws.readyState === 1) ws.send(data);
};

function bowl() {
  const ball = game.nextBall();
  ball.commentary = ai.template(ball);
  broadcast(ball); // never waits for the LLM
  ai.commentary(ball).then(text => {
    if (!text) return;
    db.prepare("UPDATE balls SET data=json_set(data,'$.commentary',?) WHERE seq=?").run(text, ball.seq);
    broadcast({ type: 'commentary', seq: ball.seq, text });
  }).catch(console.error);
  // store the template too, so replay has a line even without AI
  db.prepare("UPDATE balls SET data=json_set(data,'$.commentary',?) WHERE seq=?").run(ball.commentary, ball.seq);
  return ball;
}

// ---------- chat rate limit: 5 messages per 10 s ----------
const sent = new Map();
function limit(id) {
  const recent = (sent.get(id) || []).filter(t => t > Date.now() - 10000);
  if (recent.length >= 5) fail(429, 'Slow down: 5 messages per 10 seconds');
  sent.set(id, [...recent, Date.now()]);
}

// ---------- routes ----------
async function api(req, url, body) {
  const route = `${req.method} ${url.pathname.replace(/^\/api\/matches\/demo\//, '/m/')}`;
  switch (route) {
    case 'GET /api/health': return { status: 'ok' };
    case 'POST /api/auth/signup': {
      const email = String(body.email || '').trim().toLowerCase(), name = String(body.name || '').trim().slice(0, 40);
      const password = String(body.password || '');
      if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 6 || !name) fail(400, 'Need a valid email, a name and a password of 6+ characters');
      if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) fail(409, 'Email already registered');
      const { lastInsertRowid } = createUser(email, password, name, 'fan'); // role is never taken from the client
      return session({ id: Number(lastInsertRowid), email, name, role: 'fan' });
    }
    case 'POST /api/auth/login': {
      const u = db.prepare('SELECT * FROM users WHERE email=?').get(String(body.email || '').trim().toLowerCase());
      if (!u || !same(hashPw(String(body.password || ''), u.hash.split(':')[0]), u.hash)) fail(401, 'Wrong email or password');
      return session(u);
    }
    case 'GET /api/matches': {
      const b = game.last();
      return { matches: [{ id: game.MATCH, teams: game.TEAMS, status: 'live', team: b?.team, score: b?.score, lastSeq: b?.seq || 0, open: game.openOver() }] };
    }
    case 'GET /m/squads': return { squads: game.squads() };
    case 'GET /m/balls': return { balls: game.since(Number(url.searchParams.get('since')) || 0) };
    case 'GET /m/leaderboard': return { leaderboard: db.prepare(`SELECT u.name, SUM(COALESCE(p.points,0)) points FROM predictions p
      JOIN users u ON u.id=p.user WHERE p.match=? GROUP BY u.id ORDER BY points DESC LIMIT 20`).all(game.MATCH) };
    case 'GET /m/chat': return { messages: db.prepare('SELECT name,text,at FROM chat WHERE match=? ORDER BY id DESC LIMIT 50').all(game.MATCH).reverse() };
    case 'POST /m/predictions': {
      const u = userOf(req), open = game.openOver();
      if (!game.BUCKETS.includes(body.bucket)) fail(400, 'Bucket must be 0-5, 6-10 or 11+');
      if (body.innings !== open.innings || body.over !== open.over) fail(409, `Locked. Open now: innings ${open.innings}, over ${open.over}`);
      try {
        db.prepare('INSERT INTO predictions(user,match,cycle,innings,over,bucket) VALUES(?,?,?,?,?,?)')
          .run(u.id, game.MATCH, open.cycle, open.innings, open.over, body.bucket);
      } catch { fail(409, 'You already predicted this over'); }
      return { ok: true };
    }
    case 'POST /m/chat': {
      const u = userOf(req), text = String(body.text || '').trim();
      if (!text || text.length > 200) fail(400, 'Message must be 1 to 200 characters');
      limit(u.id);
      if (await ai.isAbusive(text)) fail(422, 'Message blocked by moderation');
      const msg = { name: u.name, text, at: Date.now() };
      db.prepare('INSERT INTO chat(match,user,name,text,at) VALUES(?,?,?,?,?)').run(game.MATCH, u.id, u.name, text, msg.at);
      broadcast({ type: 'chat', ...msg });
      return { ok: true };
    }
    case 'POST /m/ask': {
      userOf(req);
      const q = String(body.question || '').trim();
      if (!q || q.length > 200) fail(400, 'Ask a question of up to 200 characters');
      return { answer: await ai.ask(q) };
    }
    case 'POST /m/simulate':
      if (userOf(req).role !== 'admin') fail(403, 'Admins only');
      return { ball: bowl() };
    default: fail(404, 'Not found');
  }
}

const FILES = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
const server = http.createServer(async (req, res) => {
  const reply = (code, data, type = 'application/json') => { res.writeHead(code, { 'content-type': `${type}; charset=utf-8` }); res.end(data); };
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && FILES[url.pathname]) {
      const [file, type] = FILES[url.pathname];
      return reply(200, fs.readFileSync(path.join(__dirname, 'public', file)), type);
    }
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 10000) fail(413, 'Too large'); }
    let body = {};
    try { if (raw) body = JSON.parse(raw) || {}; } catch { fail(400, 'Invalid JSON'); }
    reply(200, JSON.stringify(await api(req, url, body)));
  } catch (e) {
    if (!e.status) console.error(e);
    reply(e.status || 500, JSON.stringify({ error: e.status ? e.message : 'Server error' }));
  }
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname !== '/ws' || url.searchParams.get('matchId') !== game.MATCH) return socket.destroy();
  wss.handleUpgrade(req, socket, head, ws => {
    // Replay and subscribe run in one synchronous block, so no ball can slip in between.
    for (const b of game.since(Number(url.searchParams.get('since')) || 0)) ws.send(JSON.stringify(b));
    clients.add(ws);
    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => clients.delete(ws));
  });
});

setInterval(bowl, Number(process.env.TICK_MS) || 2500);
server.listen(process.env.PORT || 3000, () => console.log(`Krikbuzz on http://localhost:${server.address().port}`));
