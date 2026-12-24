// The ball simulator, scoreboard and prediction scoring.
const crypto = require('node:crypto');
const db = require('./db');

const MATCH = 'demo';
const TEAMS = ['Chennai Comets', 'Mumbai Mavericks'];
const XI = [
  ['Arjun', 'Kabir', 'Rohan', 'Vikram', 'Sai', 'Imran', 'Dev', 'Nikhil', 'Harsh', 'Manoj', 'Yash'],
  ['Aditya', 'Karan', 'Pranav', 'Farhan', 'Gokul', 'Ishan', 'Tarun', 'Varun', 'Zaid', 'Mohit', 'Ravi'],
];
// Matches the simulator: players 6-10 are the ones who bowl.
const ROLES = ['Batter', 'Batter', 'Batter', 'Batter', 'Wicket-keeper', 'All-rounder', 'All-rounder', 'Bowler', 'Bowler', 'Bowler', 'Bowler'];
function squads() {
  const b = last();
  const balls = b ? [...inningsBalls(b.cycle, 1), ...inningsBalls(b.cycle, 2)] : [];
  return TEAMS.map((team, t) => ({ team, players: XI[t].map((name, i) => {
    const faced = balls.filter(x => x.batter === name), bowled = balls.filter(x => x.bowler === name);
    return { name, role: ROLES[i], runs: faced.reduce((s, x) => s + x.runs, 0),
      balls: faced.filter(x => !x.extra).length, fours: faced.filter(x => x.runs === 4).length,
      sixes: faced.filter(x => x.runs === 6).length, wickets: bowled.filter(x => x.wicket).length,
      conceded: bowled.reduce((s, x) => s + x.runs + (x.extra ? 1 : 0), 0),
      batting: b?.batter === name, bowling: b?.bowler === name };
  }) }));
}

const BUCKETS = ['0-5', '6-10', '11+'];

const parse = r => ({ type: 'ball', seq: r.seq, ...JSON.parse(r.data) });
const since = (seq) => db.prepare('SELECT seq,data FROM balls WHERE match=? AND seq>? ORDER BY seq').all(MATCH, seq).map(parse);
const last = () => { const r = db.prepare('SELECT seq,data FROM balls WHERE match=? ORDER BY seq DESC LIMIT 1').get(MATCH); return r && parse(r); };
const inningsBalls = (cycle, innings) =>
  db.prepare('SELECT seq,data FROM balls WHERE match=? AND cycle=? AND innings=? ORDER BY seq').all(MATCH, cycle, innings).map(parse);

const over = (b) => b.legalBalls >= 120 || b.score.wickets >= 10 || (b.score.target && b.score.runs >= b.score.target);

// The next over that has not started. This is the only over open for predictions.
function openOver() {
  const b = last();
  if (!b) return { cycle: 1, innings: 1, over: 1 };
  if (!over(b) && b.over < 20) return { cycle: b.cycle, innings: b.innings, over: b.over + 1 };
  return b.innings === 1 ? { cycle: b.cycle, innings: 2, over: 1 } : { cycle: b.cycle + 1, innings: 1, over: 1 };
}

// Deterministic "random": every loop replays the same match, so AI commentary can be cached.
const roll = (key) => crypto.createHash('sha256').update(key).digest().readUInt16BE(0) % 100;

function nextBall() {
  const prev = last();
  let cycle = prev?.cycle ?? 1, innings = prev?.innings ?? 1, p = prev;
  if (prev && over(prev)) { p = null; if (innings === 1) innings = 2; else { innings = 1; cycle++; } }

  const history = p ? inningsBalls(cycle, innings) : [];
  const n = history.length;
  const legal = p?.legalBalls ?? 0;
  const r = roll(`${innings}:${n}`);
  const extra = r < 3 ? 'wide' : r < 5 ? 'noball' : null;
  const wicket = !extra && r >= 95;
  const runs = extra || wicket ? 0 : r < 35 ? 0 : r < 65 ? 1 : r < 75 ? 2 : r < 77 ? 3 : r < 88 ? 4 : 6;

  // Strike: odd runs swap ends, and so does the end of an over. A new batter replaces the one out.
  let [striker, other, nextMan] = p?.ends ?? [0, 1, 2];
  const batting = innings - 1, fielding = 1 - batting;
  const batter = XI[batting][striker], bowler = XI[fielding][10 - (Math.floor(legal / 6) % 5)];
  const total = (p?.score.runs ?? 0) + runs + (extra ? 1 : 0);
  const wickets = (p?.score.wickets ?? 0) + (wicket ? 1 : 0);
  const legalBalls = legal + (extra ? 0 : 1);
  const overNo = Math.floor(legal / 6) + 1;
  if (wicket) striker = nextMan++;
  if (runs % 2) [striker, other] = [other, striker];
  if (!extra && legalBalls % 6 === 0) [striker, other] = [other, striker];

  const target = innings === 2 ? (p?.score.target ?? last().score.runs + 1) : null;
  const ball = {
    cycle, innings, over: overNo, legalBalls, batter, bowler, runs, extra, wicket,
    team: TEAMS[batting], ends: [striker, other, nextMan], at: Date.now(),
    score: { runs: total, wickets, overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
      runRate: legalBalls ? +(total * 6 / legalBalls).toFixed(2) : 0, target },
  };
  const { lastInsertRowid } = db.prepare('INSERT INTO balls(match,cycle,innings,over,data) VALUES(?,?,?,?,?)')
    .run(MATCH, cycle, innings, overNo, JSON.stringify(ball));
  const saved = { type: 'ball', seq: Number(lastInsertRowid), ...ball };
  if ((!extra && legalBalls % 6 === 0) || over(saved)) settle(saved);
  db.prepare('DELETE FROM balls WHERE cycle < ?').run(cycle - 2); // keep 3 loops
  return saved;
}

function settle({ cycle, innings, over: o }) {
  const runs = inningsBalls(cycle, innings).filter(b => b.over === o)
    .reduce((s, b) => s + b.runs + (b.extra ? 1 : 0), 0);
  const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2;
  const where = 'match=? AND cycle=? AND innings=? AND over=?';
  db.prepare(`UPDATE predictions SET points = CASE abs((CASE bucket WHEN '0-5' THEN 0 WHEN '6-10' THEN 1 ELSE 2 END) - ?)
    WHEN 0 THEN 10 WHEN 1 THEN 3 ELSE 0 END WHERE ${where}`).run(actual, MATCH, cycle, innings, o);
}

module.exports = { MATCH, TEAMS, XI, BUCKETS, since, last, nextBall, openOver, inningsBalls, squads };
