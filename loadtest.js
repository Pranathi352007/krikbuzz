// 50 clients: node loadtest.js wss://your-app.example.com
const WebSocket = require('ws');
const host = process.argv[2] || 'ws://localhost:3000';
const seen = new Map();
for (let i = 0; i < 50; i++) {
  const ws = new WebSocket(`${host}/ws?matchId=demo&since=999999999`);
  ws.on('message', d => {
    const m = JSON.parse(d);
    if (m.type !== 'ball') return;
    const s = seen.get(m.seq) || { n: 0, first: Date.now(), spread: 0 };
    s.n++; s.spread = Date.now() - s.first; seen.set(m.seq, s);
  });
}
setTimeout(() => {
  const all = [...seen.values()].slice(1, -1);
  console.log(`balls ${all.length}, delivered to all 50: ${all.filter(s => s.n === 50).length}, worst spread ${Math.max(...all.map(s => s.spread))} ms`);
  process.exit();
}, 20000);
