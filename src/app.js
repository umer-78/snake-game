// The page: menus, keys, touch, the clock, and the two boards further down. The rules are in
// game.js, the boards in world.js, the computer player in pilot.js and the drawing in view.js.
import { Game, follow, highScore, readRecord, record } from './game.js';
import { WORLDS, flat } from './world.js';
import { plan } from './pilot.js';
import { createView } from './view.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), params = new URLSearchParams(location.search);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches, narrow = matchMedia('(max-width: 860px)');
const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const KINDS = Object.keys(WORLDS), seedNow = () => (Date.now() ^ (Math.random() * 0x7fffffff)) % 0x7fffffff >>> 0;

// ------------------------------------------------------------------ the game on the stage
let view = null;
try { view = createView($('board'), { still, light: params.get('test') === 'light' }); } catch { /* no WebGL: say so below */ }

const state = { mode: 'title', kind: 'planet', pilot: true, helped: true, rec: null, way: [], trail: null, k: 1, wait: 0, hurt: 0 };
let game = null, clock = 0;

const choice = (name) => new FormData($('choices')).get(name);

for (const [kind, w] of Object.entries(WORLDS)) {
  const label = document.createElement('label'), input = document.createElement('input'), span = document.createElement('span');
  Object.assign(input, { type: 'radio', name: 'world', value: kind, checked: kind === 'planet' });
  span.textContent = w.label;
  label.append(input, span);
  $('worlds').append(label);
}

function begin(kind, { seed = seedNow(), speed = 'normal', pilot = false, mode = 'play', rec = null } = {}) {
  if (kind !== state.kind || !game) view?.setWorld(WORLDS[kind].make());
  game = new Game({ world: WORLDS[kind].make(), seed, speed, treats: true });
  Object.assign(state, { mode, kind, pilot, helped: pilot || !!rec, rec, way: [], trail: null, k: 1, wait: 0, hurt: 0 });
  show();
}

/** Which words are on the stage for the mode it is in. */
function show() {
  const { mode } = state, over = mode === 'over', live = ['play', 'paused', 'ready', 'replay'].includes(mode);
  stage.classList.toggle('playing', live);
  $('menu').hidden = mode !== 'title';
  $('after').hidden = !over;
  $('pilot').setAttribute('aria-pressed', String(state.pilot));
  $('pilot').hidden = mode === 'replay';
  $('pause').textContent = mode === 'paused' ? 'Go on' : mode === 'replay' ? 'Stop' : 'Pause';
  say(mode === 'paused' ? 'Paused' : mode === 'ready' ? 'Steer to go on' : mode === 'replay' ? 'Playing back a finished game' : '');
  // the words sit on the left, or above and below on a phone, so the board moves over
  view?.frame(live ? { room: 0.98, drop: touch ? -0.07 : 0.02 } : narrow.matches ? over ? { room: 0.84, drop: 0.27 } : { room: 0.95, drop: 0 } : { side: 0.2, room: 0.72 });
  tally();
}
const say = (text) => { $('say').textContent = text; $('say').hidden = !text; };
function tally() {
  $('score').textContent = game.score;
  $('length').textContent = game.body.length;
  $('best').textContent = highScore.read(storage, state.kind);
}

function tick() {
  if (state.rec) {
    if (game.steps >= state.rec.steps && !game.over) game.end('end');
    else { const was = game.body, { eaten } = game, { treat } = game; follow(game, state.rec); moved(was, eaten, treat); }
  } else {
    if (state.pilot) {
      const p = plan(game.world, game.body, game.foodId, game.dir);
      game.queued = [];
      game.turn(p.dir);
      state.way = p.why === 'fruit' ? p.way.slice(1) : [];
      state.helped = true;
    } else state.way = [];
    const was = game.body, { eaten, treat } = game;
    game.step();
    moved(was, eaten, treat);
  }
  if (game.over) finish();
}
function moved(was, eaten, treat) {
  if (game.over && !game.won) return;
  state.trail = game.body.length === was.length ? was[was.length - 1] : null;
  if (game.eaten > eaten) view?.ate(game, false);
  else if (treat && !game.treat && game.body[0] === treat.id) { view?.ate(game, true); state.trail = null; }
  if (game.score !== Number($('score').textContent)) tally();
}

const HOW = { wall: 'You hit the fence.', self: 'You bit yourself.', 'board full': 'You filled the board!', end: 'That was the whole game.' };
function finish() {
  if (state.mode === 'title') { begin(state.kind, { pilot: true, mode: 'title' }); return; }   // the show behind the menu goes on
  const { score } = game, before = highScore.read(storage, state.kind), mine = !state.helped;
  if (mine) highScore.write(storage, score, state.kind);
  state.mode = 'over';
  state.hurt = game.won ? 0 : 1;
  const replayed = !!state.rec;
  $('afterTitle').textContent = replayed ? 'And that was it.' : state.pilot && !game.won ? 'It got stuck.' : HOW[game.cause];
  const t = $('afterText');
  t.innerHTML = '<b></b> <span></span>';
  t.firstChild.textContent = `${score} points.`;
  t.lastChild.textContent = replayed ? `It took ${game.steps} steps in the ${WORLDS[state.kind].label.toLowerCase()} world. Can you do better on the same board?`
    : mine ? (score > before ? (before ? `Your best yet, it was ${before}.` : 'That is the score to beat.') : `Your best here is ${before}.`)
      : 'The computer helped, so this one does not count as your best.';
  $('again').textContent = replayed ? 'Try this board' : 'Play again';
  $('rewind').hidden = $('rewindNote').hidden = replayed || state.pilot || game.won || !game.spare;
  $('share').hidden = replayed;
  show();
  setTimeout(() => { if (state.mode === 'over') $('again').focus({ preventScroll: true }); }, 350);
}

// ------------------------------------------------------------------ the clock
let before = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - before) / 1000);
  before = now;
  if (!onStage || document.hidden) return;
  clock += dt;
  if (state.mode === 'play' || state.mode === 'replay' || (state.mode === 'title' && !still)) {
    const every = state.mode === 'title' ? 190 : state.rec ? Math.min(90, game.interval) : game.interval;
    state.wait += dt * 1000;
    while (state.wait >= every && !game.over) { state.wait -= every; tick(); if (state.mode === 'over') break; }
    state.k = game.over ? 1 : state.wait / every;
  } else state.k = 1;
  state.hurt = Math.max(0, state.hurt - dt * 1.6);
  view.draw(game, { k: still ? 1 : state.k, trail: state.trail, way: state.way, now: clock, dt, hurt: state.hurt });
}
let onStage = true;
new IntersectionObserver(([e]) => { onStage = e.isIntersecting; if (!onStage) pause(); }).observe(stage);

// ------------------------------------------------------------------ steering
/** `screen` is 0 up, 1 right, 2 down, 3 left as you see it; on the planet the lawn may lie another way. */
function steer(screen) {
  if (state.mode === 'ready' || state.mode === 'paused') { state.mode = 'play'; state.wait = 0; show(); }
  if (state.mode !== 'play') return;
  if (state.pilot) takeOver(false);
  game.turn(game.world.kind === 'planet' && view ? view.onScreen(game, screen) : screen);
}
function takeOver(on) {
  state.pilot = on;
  if (on) state.helped = true;
  $('pilot').setAttribute('aria-pressed', String(on));
  say(on ? 'The computer is steering' : 'You are steering');
  setTimeout(() => { if (state.mode === 'play') say(''); }, 1400);
}
function pause() { if (state.mode === 'play') { state.mode = 'paused'; show(); } }
function pauseOrGo() {
  if (state.mode === 'play') pause();
  else if (state.mode === 'paused' || state.mode === 'ready') { state.mode = 'play'; state.wait = 0; show(); }
  else if (state.mode === 'replay') game.end('end'), finish();
}
const play = () => { begin(choice('world'), { speed: choice('speed') }); $('board').focus({ preventScroll: true }); };

const KEYS = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, w: 0, d: 1, s: 2, a: 3 };
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const live = stage.classList.contains('playing'), dir = KEYS[e.key] ?? KEYS[e.key.toLowerCase()];
  if (dir !== undefined && live) { e.preventDefault(); steer(dir); return; }
  if (e.key === ' ' && live && e.target.tagName !== 'BUTTON') { e.preventDefault(); pauseOrGo(); }
  if (e.key.toLowerCase() === 'c' && ['play', 'paused'].includes(state.mode)) takeOver(!state.pilot);
});
for (const b of document.querySelectorAll('.pad button')) b.addEventListener('pointerdown', (e) => { e.preventDefault(); steer(Number(b.dataset.dir)); });
for (const b of document.querySelectorAll('.pad button')) b.addEventListener('click', (e) => { if (e.detail === 0) steer(Number(b.dataset.dir)); });

let from = null;
$('board').addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY }; });
$('board').addEventListener('pointermove', (e) => {   // a swipe counts as soon as it is long enough, so one drag can hold several turns
  if (!from) return;
  const dx = e.clientX - from.x, dy = e.clientY - from.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
  from = { x: e.clientX, y: e.clientY };
  if (stage.classList.contains('playing')) steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);
});
for (const t of ['pointerup', 'pointercancel']) $('board').addEventListener(t, () => { from = null; });

$('play').addEventListener('click', play);
$('watch').addEventListener('click', () => begin(choice('world'), { speed: 'fast', pilot: true }));
$('pilot').addEventListener('click', () => { takeOver(!state.pilot); $('board').focus({ preventScroll: true }); });
$('pause').addEventListener('click', () => { pauseOrGo(); $('board').focus({ preventScroll: true }); });
$('again').addEventListener('click', () => { const same = state.rec; if (same) begin(same.kind, { seed: same.seed, speed: same.speed }); else begin(state.kind, { speed: game.speed }); $('board').focus({ preventScroll: true }); });
$('back').addEventListener('click', () => { begin(state.kind, { pilot: true, mode: 'title' }); $('play').focus({ preventScroll: true }); });
$('rewind').addEventListener('click', () => { if (game.rewind()) { Object.assign(state, { mode: 'ready', trail: null, k: 1, wait: 0 }); show(); $('board').focus({ preventScroll: true }); } });
$('replay').addEventListener('click', () => { const rec = state.rec || readRecord(record(game, state.kind), KINDS); if (rec) begin(rec.kind, { seed: rec.seed, speed: rec.speed, mode: 'replay', rec }); });
$('share').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}#g=${record(game, state.kind)}`, b = $('share');
  try { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; } catch { prompt('Copy this link', url); }
  setTimeout(() => { b.textContent = 'Copy as a link'; }, 1800);
});
$('choices').addEventListener('change', (e) => { if (e.target.name === 'world') { begin(e.target.value, { pilot: true, mode: 'title' }); } about(); });
const about = () => { const k = choice('world'), best = highScore.read(storage, k); $('about').textContent = `${WORLDS[k].about}${best ? ` Your best is ${best}.` : ''}`; };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
if (touch) $('how').textContent = 'Swipe anywhere, or use the arrows.';

// ------------------------------------------------------------------ the small board: what the computer sees
const mini = $('mini'), mg = mini.getContext('2d');
let small = null, running = 0;
function miniNew() { small = new Game({ world: flat(12, 12), seed: seedNow() }); for (let i = 0; i < 170; i++) miniMove(); if (small.over) return miniNew(); return miniDraw(); }
function miniMove() { const p = plan(small.world, small.body, small.foodId, small.dir); small.dir = p.dir; small.step(); }
function miniDraw() {
  const { world } = small, c = mini.width / world.w, p = plan(world, small.body, small.foodId, small.dir), taken = new Set(small.body);
  const dist = new Map([[small.body[0], 0]]), queue = [small.body[0]];
  for (const id of queue) for (let d = 0; d < 4; d++) { const n = world.step(id, d); if (n && !dist.has(n.id) && !taken.has(n.id)) { dist.set(n.id, dist.get(id) + 1); queue.push(n.id); } }
  const far = Math.max(1, ...dist.values()), xy = (id) => [(id % world.w) * c, Math.floor(id / world.w) * c];
  mg.fillStyle = '#2b1b52';
  mg.fillRect(0, 0, mini.width, mini.height);
  mg.textAlign = 'center';
  mg.textBaseline = 'middle';
  mg.font = `600 ${c * 0.3}px "Albert Sans", system-ui, sans-serif`;
  for (let id = 0; id < world.size; id++) {
    const [x, y] = xy(id), d = dist.get(id);
    if (taken.has(id)) continue;
    const near = d === undefined ? 0 : 1 - d / far;
    mg.fillStyle = d === undefined ? '#3a2968' : `hsl(${258 + near * 4} ${46 + near * 40}% ${33 + near * 45}%)`;
    mg.beginPath();
    mg.roundRect(x + 4, y + 4, c - 8, c - 8, 14);
    mg.fill();
    if (d !== undefined) { mg.fillStyle = near > 0.66 ? '#2b1b52' : '#ffffff'; mg.fillText(d, x + c / 2, y + c / 2 + 2); }
  }
  const mid = (id) => { const [x, y] = xy(id); return [x + c / 2, y + c / 2]; };
  mg.lineCap = mg.lineJoin = 'round';
  if (p.why === 'fruit') {
    mg.strokeStyle = '#ffffff';
    mg.lineWidth = c * 0.12;
    mg.setLineDash([c * 0.02, c * 0.28]);
    mg.beginPath();
    [small.body[0], ...p.way].forEach((id) => mg.lineTo(...mid(id)));
    mg.stroke();
    mg.setLineDash([]);
  }
  mg.strokeStyle = '#ff4f6d';
  mg.lineWidth = c * 0.66;
  mg.beginPath();
  small.body.forEach((id) => mg.lineTo(...mid(id)));
  mg.stroke();
  const [hx, hy] = mid(small.body[0]), [tx, ty] = mid(small.body[small.body.length - 1]);
  mg.fillStyle = '#ffffff';
  for (const s of [-1, 1]) { mg.beginPath(); const along = small.dir % 2 ? [0, s] : [s, 0]; mg.arc(hx + along[0] * c * 0.16, hy + along[1] * c * 0.16, c * 0.09, 0, 7); mg.fill(); }
  mg.fillStyle = '#fff0d4';
  mg.beginPath();
  mg.arc(tx, ty, c * 0.16, 0, 7);
  mg.fill();
  if (small.foodId !== null) { mg.fillStyle = '#ff9d1c'; mg.beginPath(); mg.arc(...mid(small.foodId), c * 0.34, 0, 7); mg.fill(); }
  for (const li of $('ways').children) li.toggleAttribute('data-on', li.dataset.why === p.why);
  $('miniSay').textContent = `${small.body.length} of ${world.size} cells filled`;
}
function miniStep() { if (small.over) miniNew(); else { miniMove(); miniDraw(); } }
function miniRun(on) {
  clearInterval(running);
  running = on ? setInterval(miniStep, 90) : 0;
  $('miniRun').textContent = on ? 'Stop' : 'Run';
  $('miniRun').setAttribute('aria-pressed', String(on));
}
$('miniStep').addEventListener('click', () => { miniRun(false); miniStep(); });
$('miniRun').addEventListener('click', () => miniRun(!running));
$('miniNew').addEventListener('click', miniNew);
new IntersectionObserver(([e]) => { if (!e.isIntersecting) miniRun(false); }).observe(mini);

// ------------------------------------------------------------------ three rules, drawn from real games
const RULES = {
  tail() { const g = new Game({ width: 9, height: 5, seed: 5 }); g.foodId = null; g.snake = [[4, 1], [3, 1], [3, 2], [4, 2]].map(([x, y]) => ({ x, y })); g.direction = 'down'; const was = g.snake; g.step(); return { g, was, note: [4, 2] }; },
  queue() { const g = new Game({ width: 9, height: 5, seed: 5 }); g.foodId = null; g.snake = [[5, 3], [4, 3], [3, 3], [2, 3], [1, 3]].map(([x, y]) => ({ x, y })); const was = g.snake; g.turn('up'); g.turn('left'); g.step(); g.step(); g.step(); return { g, was, note: null }; },
  food() { const g = new Game({ width: 9, height: 5, seed: 5 }); const all = []; for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) all.push({ x: y % 2 ? 8 - x : x, y }); const gap = all.splice(-1, 1); g.snake = all; g.placeFood(); return { g, was: null, note: [gap[0].x, gap[0].y] }; },
};
function drawRules() {
  for (const canvas of document.querySelectorAll('[data-rule]')) {
    const { g, was, note } = RULES[canvas.dataset.rule](), c = canvas.width / 9, x = canvas.getContext('2d'), mid = ({ x: a, y: b }) => [(a + 0.5) * c, (b + 0.5) * c];
    for (let j = 0; j < 5; j++) for (let i = 0; i < 9; i++) { x.fillStyle = (i + j) % 2 ? '#7fc742' : '#93d553'; x.fillRect(i * c, j * c, c, c); }
    x.lineCap = x.lineJoin = 'round';
    const line = (cells, color, width) => { x.strokeStyle = color; x.lineWidth = c * width; x.beginPath(); cells.forEach((p) => x.lineTo(...mid(p))); x.stroke(); };
    if (was) line(was, 'rgba(43,27,82,.22)', 0.72);
    line(g.snake, '#ff4f6d', 0.62);
    const [hx, hy] = mid(g.head);
    x.fillStyle = '#fff';
    for (const s of [-1, 1]) { x.beginPath(); x.arc(hx + (g.dir % 2 ? 0 : s * c * 0.15), hy + (g.dir % 2 ? s * c * 0.15 : 0), c * 0.1, 0, 7); x.fill(); }
    if (g.food) { x.fillStyle = '#ff9d1c'; x.beginPath(); x.arc(...mid(g.food), c * 0.34, 0, 7); x.fill(); }
    if (note) { x.strokeStyle = '#2b1b52'; x.lineWidth = c * 0.07; x.strokeRect(note[0] * c + 4, note[1] * c + 4, c - 8, c - 8); }
  }
}

// ------------------------------------------------------------------ go
function openLink() {
  const rec = location.hash.startsWith('#g=') ? readRecord(decodeURIComponent(location.hash.slice(3)), KINDS) : null;
  if (rec && view) begin(rec.kind, { seed: rec.seed, speed: rec.speed, mode: 'replay', rec });
  return !!rec;
}
if (view) {
  if (!openLink()) { begin('planet', { pilot: true, mode: 'title', seed: 11 }); for (let i = 0; i < 260 && !game.over; i++) tick(); }
  requestAnimationFrame((t) => { before = t; frame(t); });
} else {
  begin('garden', { pilot: true, mode: 'title' });
  $('play').disabled = $('watch').disabled = true;
  $('how').textContent = 'This browser cannot draw in 3D (WebGL is off), so the game cannot run here.';
}
addEventListener('hashchange', openLink);
about();
miniNew();
drawRules();
document.fonts?.ready.then(miniDraw);
if (params.has('test')) window.__snake = { game: () => game, state, tick, begin, record: () => record(game, state.kind) };
