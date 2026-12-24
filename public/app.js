const $ = id => document.getElementById(id);
let token = localStorage.getItem('token'), lastSeq = 0, open = null, current = '';

async function call(path, body) {
  const res = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) },
    body: body && JSON.stringify(body),
  }).catch(() => { throw new Error('No network. Try again.'); });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}
function add(list, text, id, top, cls) {
  list.querySelector('.empty')?.remove();
  const li = document.createElement('li');
  li.textContent = text; // textContent, never innerHTML: chat is untrusted
  if (id) li.id = id;
  if (cls) li.className = cls;
  top ? list.prepend(li) : list.append(li);
  while (list.children.length > 60) (top ? list.lastChild : list.firstChild).remove();
}
const mark = b => b.wicket ? 'W' : b.extra ? (b.extra === 'wide' ? 'Wd' : 'Nb') : String(b.runs);

function onBall(b) {
  if (b.seq <= lastSeq) return;
  lastSeq = b.seq;
  const key = `${b.cycle}-${b.innings}-${b.over}`;
  if (key !== current) { current = key; for (const x of $('buckets').children) x.removeAttribute('aria-pressed'); $('thisOver').textContent = ''; refresh(); }
  $('team').textContent = `${b.team}, innings ${b.innings}`;
  $('score').textContent = `${b.score.runs}/${b.score.wickets}`;
  $('detail').textContent = `${b.score.overs} overs, run rate ${b.score.runRate}` + (b.score.target ? `, target ${b.score.target}` : '');
  const kind = b.wicket ? 'wkt' : !b.extra && b.runs >= 4 ? 'bound' : '';
  add($('thisOver'), mark(b), null, false, kind);
  add($('feed'), `${b.over}: ${mark(b)}. ${b.commentary}`, 'ball' + b.seq, true, kind);
  if (Date.now() - b.at < 5000) {
    $('flash').textContent = b.wicket ? `Wicket! ${b.batter} is out` : kind ? (b.runs === 6 ? 'Six!' : 'Four!') : '';
    $('flash').className = kind;
    loadSquads();
  }
}

async function connect() {
  try {
    if (!lastSeq) lastSeq = Math.max(0, (await call('matches')).matches[0].lastSeq - 30);
  } catch { return setTimeout(connect, 2000); }
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=demo&since=${lastSeq}`);
  ws.onopen = () => { $('conn').textContent = 'Live'; chatHistory(); };
  ws.onclose = () => { $('conn').textContent = 'Offline, reconnecting…'; setTimeout(connect, 1500); };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'ball') onBall(m);
    if (m.type === 'chat') add($('chat'), `${m.name}: ${m.text}`);
    if (m.type === 'commentary') { const li = $('ball' + m.seq); if (li) li.textContent = li.textContent.split('. ')[0] + '. ' + m.text; }
  };
}
async function chatHistory() {
  try {
    const { messages } = await call('matches/demo/chat');
    $('chat').textContent = '';
    if (!messages.length) $('chat').innerHTML = '<li class="empty">No messages yet. Say something.</li>';
    messages.forEach(m => add($('chat'), `${m.name}: ${m.text}`));
  } catch (e) { $('chatMsg').textContent = e.message; }
}
async function refresh() {
  try {
    open = (await call('matches')).matches[0].open;
    $('openOver').textContent = `Innings ${open.innings}, over ${open.over} is open.`;
    const { leaderboard } = await call('matches/demo/leaderboard');
    if (leaderboard.length) { $('board').textContent = ''; leaderboard.forEach(r => add($('board'), `${r.name}: ${r.points} points`)); }
  } catch (e) { $('openOver').textContent = e.message; }
}
$('buckets').onclick = async e => {
  const bucket = e.target.dataset.b;
  if (!bucket || !open) return;
  try {
    await call('matches/demo/predictions', { innings: open.innings, over: open.over, bucket });
    $('predMsg').textContent = `Saved ${bucket} for over ${open.over}.`;
    for (const x of $('buckets').children) x.setAttribute('aria-pressed', x === e.target);
    refresh();
  } catch (err) { $('predMsg').textContent = err.message; }
};
function submit(form, out, run) {
  $(form).onsubmit = async e => {
    e.preventDefault();
    const f = e.target, data = Object.fromEntries(new FormData(f)), btn = e.submitter || f.querySelector('button');
    btn.disabled = true; $(out).textContent = 'Working…';
    try { await run(data, f, btn); } catch (err) { $(out).textContent = err.message; }
    btn.disabled = false;
  };
}
submit('chatForm', 'chatMsg', async (d, f) => { await call('matches/demo/chat', d); f.reset(); $('chatMsg').textContent = ''; });
submit('askForm', 'answer', async d => { $('answer').textContent = (await call('matches/demo/ask', d)).answer; });
submit('auth', 'who', async (d, f, btn) => {
  const r = await call('auth/' + (btn.value || 'login'), d);
  token = r.token; localStorage.setItem('token', token); f.reset();
  showUser(`Logged in as ${r.user.name} (${r.user.role}).`);
});
function showUser(text) {
  $('who').textContent = text;
  $('auth').hidden = $('authTabs').hidden = !!token;
  $('logout').hidden = !token;
}
if (token) showUser('You are logged in.');
$('logout').onclick = () => { token = null; localStorage.removeItem('token'); showUser('Log in to predict, chat and ask.'); };

// One handler for each row of toggle buttons.
function tabs(id, pick) {
  $(id).onclick = e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    for (const x of $(id).children) x.setAttribute('aria-pressed', x === btn);
    pick(btn);
  };
}
tabs('authTabs', btn => {
  const signup = btn.dataset.mode === 'signup', name = $('auth').elements.namedItem('name');
  name.hidden = !signup; name.required = signup;
  $('authBtn').value = btn.dataset.mode; $('authBtn').textContent = btn.textContent;
});
tabs('filters', btn => { $('feed').dataset.filter = btn.dataset.f; });
$('chips').onclick = e => {
  if (e.target.tagName !== 'BUTTON') return;
  $('askForm').elements.namedItem('question').value = e.target.textContent;
  $('askForm').requestSubmit();
};

let squads = [], team = 0, chosen = '';
function drawSquad() {
  $('squad').textContent = '';
  for (const p of squads[team].players) {
    const li = document.createElement('li'), btn = document.createElement('button');
    const now = p.batting ? ', batting now' : p.bowling ? ', bowling now' : '';
    btn.type = 'button';
    btn.textContent = `${p.name} · ${p.role}${now}`;
    btn.setAttribute('aria-expanded', chosen === p.name);
    btn.onclick = () => { chosen = chosen === p.name ? '' : p.name; drawSquad(); $('squad').querySelector(`[data-n="${p.name}"]`).focus(); };
    btn.dataset.n = p.name;
    li.append(btn);
    if (now) li.className = 'on';
    if (chosen === p.name) {
      const stats = document.createElement('p');
      stats.textContent = `Batting: ${p.runs} runs off ${p.balls} balls, ${p.fours} fours, ${p.sixes} sixes. Bowling: ${p.wickets} wickets, ${p.conceded} runs given.`;
      li.append(stats);
    }
    $('squad').append(li);
  }
}
let loading = false;
async function loadSquads() {
  if (loading) return;
  loading = true;
  try {
    squads = (await call('matches/demo/squads')).squads;
    if (!$('teams').children.length) squads.forEach((s, i) => {
      const btn = document.createElement('button');
      btn.textContent = s.team; btn.dataset.i = i; btn.setAttribute('aria-pressed', i === team);
      $('teams').append(btn);
    });
    const focused = document.activeElement?.dataset?.n;
    drawSquad();
    if (focused) $('squad').querySelector(`[data-n="${focused}"]`)?.focus();
  } catch (e) { $('squad').textContent = e.message; }
  loading = false;
}
tabs('teams', btn => { team = +btn.dataset.i; chosen = ''; drawSquad(); });
loadSquads();
connect();
