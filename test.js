// Contract tests: npm test
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');
const base = 'http://localhost:3999';

test('contract', async t => {
  const env = { ...process.env, PORT: '3999', DB_FILE: ':memory:', TICK_MS: '10000000', LLM_API_KEY: '', ADMIN_EMAIL: 'a@x.com', ADMIN_PASSWORD: 'secret1' };
  const server = spawn(process.execPath, ['server.js'], { env, cwd: __dirname });
  t.after(() => server.kill());
  await new Promise(r => server.stdout.once('data', r));
  const call = async (path, body, token) => {
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { code: res.status, ...(await res.json()) };
  };
  const m = '/api/matches/demo';
  assert.equal((await call('/api/health')).code, 200);
  const fan = (await call('/api/auth/signup', { email: 'f@x.com', password: 'secret1', name: 'Fan', role: 'admin' })).token;
  const admin = (await call('/api/auth/login', { email: 'a@x.com', password: 'secret1' })).token;
  assert.equal((await call(m + '/simulate', {}, fan)).code, 403);

  const p = { innings: 1, over: 1, bucket: '6-10' };
  assert.equal((await call(m + '/predictions', p, fan)).code, 200);
  assert.equal((await call(m + '/predictions', p, fan)).code, 409);
  let ball;
  do ball = (await call(m + '/simulate', {}, admin)).ball; while (ball.legalBalls < 6);
  assert.equal(ball.score.overs, '1.0');
  const { balls } = await call(m + '/balls?since=0');
  assert.equal(balls.reduce((s, b) => s + b.runs + (b.extra ? 1 : 0), 0), ball.score.runs);
  assert.equal((await call(m + '/predictions', p, fan)).code, 409);
  assert.ok([0, 3, 10].includes((await call(m + '/leaderboard')).leaderboard[0].points));

  const got = [];
  const ws = new WebSocket('ws://localhost:3999/ws?matchId=demo&since=2');
  ws.on('message', d => got.push(JSON.parse(d).seq));
  await new Promise(r => ws.on('open', r));
  await call(m + '/simulate', {}, admin);
  await new Promise(r => setTimeout(r, 200));
  assert.deepEqual(got, Array.from({ length: balls.length - 1 }, (_, i) => i + 3));
  ws.close();

  assert.equal((await call(m + '/chat', { text: 'you idiot' }, fan)).code, 422);
  for (let i = 0; i < 4; i++) assert.equal((await call(m + '/chat', { text: 'go!' }, fan)).code, 200);
  assert.equal((await call(m + '/chat', { text: 'go!' }, fan)).code, 429);
  assert.match((await call(m + '/ask', { question: 'who is the top scorer?' }, fan)).answer, /Top scorer/);
  assert.match((await call(m + '/ask', { question: 'who will win?' }, fan)).answer, /can't answer/);
});
