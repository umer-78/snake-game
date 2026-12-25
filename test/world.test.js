// The boards, the computer player, second chances and games in a link.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, follow, highScore, readRecord, record } from '../src/game.js';
import { WORLDS, flat, planet, vector } from '../src/world.js';
import { plan } from '../src/pilot.js';

const away = (d) => (d + 2) % 4;

test('on the planet every cell has four neighbours, and turning round takes you back', () => {
  for (const n of [5, 6, 11]) {
    const world = planet(n);
    for (let id = 0; id < world.size; id++) {
      const seen = new Set();
      for (let d = 0; d < 4; d++) {
        const next = world.step(id, d), back = world.step(next.id, away(next.dir));
        seen.add(next.id);
        assert.deepEqual(back, { id, dir: away(d) });
      }
      assert.equal(seen.size, 4);
    }
  }
});

test('walking straight on goes round the planet over four faces and comes home', () => {
  const world = planet(7);
  for (const from of [0, 24, 100, 250]) {
    for (let d = 0; d < 4; d++) {
      let at = { id: from, dir: d };
      const faces = new Set();
      for (let i = 0; i < 28; i++) { at = world.step(at.id, at.dir); faces.add(world.cell(at.id).f); }
      assert.deepEqual(at, { id: from, dir: d });
      assert.equal(faces.size, 4);
    }
  }
});

test('neighbours on the planet touch: no step jumps through the ground', () => {
  const world = planet(8);
  for (let id = 0; id < world.size; id++) {
    const here = world.place(id);
    for (let d = 0; d < 4; d++) {
      const there = world.place(world.step(id, d).id), ahead = vector(world, id, d);
      const gap = Math.hypot(...there.at.map((v, i) => v - here.at[i]));
      assert.ok(gap < 1.001, `${id} to ${d}: ${gap}`);
      assert.ok(there.at.reduce((sum, v, i) => sum + (v - here.at[i]) * ahead[i], 0) > 0.4, 'the step goes the way the heading points');
    }
  }
});

test('a game on the planet has no walls: 400 steps ahead end only at the body', () => {
  const game = new Game({ world: planet(11), seed: 5 });
  game.food = null;
  for (let i = 0; i < 400; i++) game.step();
  assert.ok(!game.over);
});

test('a turn queued just before an edge is still the same turn after it', () => {
  const world = planet(6), game = new Game({ world, seed: 1 });
  game.food = null;
  while (world.cell(game.body[0]).f === 0) {
    const next = world.step(game.body[0], game.dir);
    if (world.cell(next.id).f !== 0) break;
    game.step();
  }
  const right = vector(world, game.body[0], (game.dir + 1) % 4);
  game.step();                      // over the edge
  game.turn((game.dir + 1) % 4);    // to the right, as seen by the snake
  game.step();
  assert.deepEqual(vector(world, game.body[1], (game.dir)).map(Math.abs), right.map(Math.abs));
});

test('the computer player never locks itself in on a small board', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const world = flat(8, 8), game = new Game({ world, seed });
    for (let i = 0; i < 4000 && !game.over; i++) {
      game.dir = plan(world, game.body, game.foodId, game.dir).dir;
      game.step();
    }
    assert.ok(game.body.length > 40, `seed ${seed}: only ${game.body.length} of 64, ${game.cause}`);
  }
});

test('it plays the planet and the loop as well', () => {
  for (const world of [planet(6), flat(10, 10, true)]) {
    const game = new Game({ world, seed: 9 });
    for (let i = 0; i < 1500 && !game.over; i++) { game.dir = plan(world, game.body, game.foodId, game.dir).dir; game.step(); }
    assert.ok(!game.over, `${world.kind}: ${game.cause} at ${game.body.length}`);
    assert.ok(game.eaten > 40);
  }
});

test('a second chance takes back the last moves, once, and the game goes on the same', () => {
  const game = new Game({ width: 12, height: 12, seed: 8 });
  while (!game.over) game.step();
  const steps = game.steps;
  assert.ok(game.rewind());
  assert.ok(!game.over && game.steps < steps);
  game.turn('up');
  game.step();
  assert.ok(!game.over);
  while (!game.over) game.step();
  assert.equal(game.rewind(), false, 'only once');
});

test('a golden pear comes after five fruits, is worth 50 and makes the snake shorter', () => {
  const game = new Game({ width: 20, height: 20, seed: 3, treats: true });
  const eat = (cell) => { const next = game.world.step(game.body[0], game.dir); if (cell === 'fruit') game.foodId = next.id; else game.treat.id = next.id; game.step(); };
  for (let i = 0; i < 5; i++) eat('fruit');
  assert.ok(game.treat);
  const { score, body } = game;
  if (game.foodId === game.world.step(game.body[0], game.dir).id) game.foodId = 0;
  eat('pear');
  assert.equal(game.score, score + 50);
  assert.equal(game.body.length, body.length - 3);
  assert.equal(game.treat, null);
});

test('a finished game fits in a link and plays back to the same score', () => {
  for (const kind of Object.keys(WORLDS)) {
    const game = new Game({ world: WORLDS[kind].make(), seed: 4242, treats: true, speed: 'fast' });
    for (let i = 0; i < 700 && !game.over; i++) { game.turn(plan(game.world, game.body, game.foodId, game.dir).dir); game.step(); }
    const text = record(game, kind), rec = readRecord(text, Object.keys(WORLDS));
    assert.equal(rec.speed, 'fast');
    const again = new Game({ world: WORLDS[kind].make(), seed: rec.seed, treats: true, speed: rec.speed });
    while (again.steps < rec.steps && !again.over) follow(again, rec);
    assert.equal(again.score, game.score);
    assert.deepEqual(again.body, game.body);
  }
});

test('a broken link is not a game', () => {
  for (const bad of ['', 'moon.1.normal.a.', 'garden.!.normal.a.', 'garden.1.warp.a.', 'garden.1.normal.a.4x', 'garden.1.constructor.a.']) assert.equal(readRecord(bad, Object.keys(WORLDS)), null, bad);
});

test('each board keeps its own best, and the garden keeps the old one', () => {
  const store = new Map([['snake:best', '120']]), storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(highScore.read(storage, 'garden'), 120);
  highScore.write(storage, 40, 'planet');
  assert.equal(highScore.read(storage, 'planet'), 40);
  assert.equal(highScore.read(storage), 120);
});
