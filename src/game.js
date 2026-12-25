// The rules of Snake, with no canvas and no DOM, so they can be tested.
//
// The board is a grid. The snake is a list of cells, head first. Each step the
// head moves one cell in the current direction; the tail is dropped unless food
// was eaten. The game ends when the head leaves the board or meets the body.

import { flat } from './world.js';

export const DIRECTIONS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const NAMES = ['up', 'right', 'down', 'left'];
const REWIND = 14;   // how many steps a second chance takes back

/** A small seeded generator, so a game can be replayed exactly in a test. */
export function makeRandom(seed = 1) {
  let state = seed >>> 0 || 1;
  const next = () => {
    // xorshift32
    state ^= state << 13; state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5; state >>>= 0;
    return state / 0x100000000;
  };
  next.save = () => state;
  next.load = (was) => { state = was; };
  return next;
}

const TREAT = { every: 5, stays: 45, score: 50, sheds: 3 };
const SPEEDS = { slow: 200, normal: 150, fast: 105 };

/**
 * One game. The board can be any world from world.js; without one, `width`, `height` and
 * `wrap` make a flat board. Inside, cells are numbers and headings are 0 to 3 clockwise from
 * up; `snake`, `food` and `direction` show the same things as { x, y } cells and words.
 */
export class Game {
  constructor({ width = 20, height = 20, seed = 1, startLength = 3, wrap = false, world = null, speed = 'normal', treats = false } = {}) {
    if (!world && (width < 5 || height < 5)) throw new RangeError('the board must be at least 5x5');
    this.world = world || flat(width, height, wrap);
    this.width = this.world.w ?? this.world.n;
    this.height = this.world.h ?? this.world.n;
    this.wrap = this.world.wrap;
    this.seed = seed;
    this.speed = Object.hasOwn(SPEEDS, speed) ? speed : 'normal';
    this.treats = treats;
    this.random = makeRandom(seed);
    const y = Math.floor(this.height / 2), x = Math.floor(this.width / 4);
    // on a planet the first face is the one on top
    this.body = Array.from({ length: startLength }, (_, i) => this.world.id({ f: 0, x: x - i, y }));
    this.dir = 1;
    this.queued = [];      // turns waiting: -1 left, 1 right, so they still mean the same after an edge
    this.score = 0;
    this.over = false;
    this.won = false;
    this.steps = 0;
    this.eaten = 0;
    this.treat = null;     // { id, left }: a golden pear that will not wait
    this.turns = [];       // [step, -1 | 1]: with the seed, the whole game
    this.past = [];
    this.spare = 1;        // second chances
    this.foodId = this.pickFree();
  }

  get snake() { return this.body.map((id) => this.world.cell(id)); }
  set snake(cells) { this.body = cells.map((c) => this.world.id(c)); }
  get food() { return this.foodId === null ? null : this.world.cell(this.foodId); }
  set food(cell) { this.foodId = cell ? this.world.id(cell) : null; }
  get head() { return this.world.cell(this.body[0]); }
  get direction() { return NAMES[this.dir]; }
  set direction(name) { this.dir = NAMES.indexOf(name); }

  /** A free cell. Picking from the free list means the search cannot spin for ever when the snake fills most of the board. */
  pickFree() {
    const taken = new Set(this.body);
    if (this.foodId != null) taken.add(this.foodId);
    if (this.treat) taken.add(this.treat.id);
    const free = [];
    for (let id = 0; id < this.world.size; id++) if (!taken.has(id)) free.push(id);
    return free.length ? free[Math.floor(this.random() * free.length)] : null;
  }

  placeFood() {
    this.foodId = null;
    this.foodId = this.pickFree();
    return this.food;
  }

  /** The heading the snake will have once the turns in the queue are done, on the lawn it is on. */
  get ahead() { return this.queued.reduce((d, t) => (d + t + 4) % 4, this.dir); }

  /** Queue a turn. Reversing into your own neck is ignored, and turns are
   *  queued so two quick presses in one frame both count. */
  turn(direction) {
    const want = typeof direction === 'number' ? direction : NAMES.indexOf(direction);
    if (want < 0 || want > 3) return false;
    const by = (want - this.ahead + 4) % 4;
    if (by === 0 || by === 2) return false;
    if (this.queued.length < 2) this.queued.push(by === 1 ? 1 : -1);
    return true;
  }

  step() {
    if (this.over) return this;
    this.past.push({ body: this.body, dir: this.dir, score: this.score, steps: this.steps, eaten: this.eaten, food: this.foodId, treat: this.treat && { ...this.treat }, random: this.random.save() });
    if (this.past.length > REWIND) this.past.shift();
    if (this.queued.length) {
      const by = this.queued.shift();
      this.dir = (this.dir + by + 4) % 4;
      this.turns.push([this.steps, by]);
    }
    const next = this.world.step(this.body[0], this.dir);
    if (!next) return this.end('wall');

    const eating = next.id === this.foodId, golden = this.treat?.id === next.id;
    // The tail cell is free by the time the head arrives, unless the snake grows.
    const body = eating ? this.body : this.body.slice(0, -1);
    if (body.includes(next.id)) return this.end('self');

    this.dir = next.dir;
    this.body = [next.id, ...body];
    if (golden) {
      this.score += TREAT.score;
      this.body = this.body.slice(0, Math.max(3, this.body.length - TREAT.sheds));
      this.treat = null;
    } else if (this.treat && --this.treat.left <= 0) this.treat = null;
    if (eating) {
      this.score += 10;
      this.eaten++;
      this.placeFood();
      if (this.foodId === null) {
        this.won = true;
        return this.end('board full');
      }
      if (this.treats && this.eaten % TREAT.every === 0) {
        const id = this.pickFree();
        if (id !== null) this.treat = { id, left: TREAT.stays };
      }
    }
    this.steps++;
    return this;
  }

  end(cause) {
    this.over = true;
    this.cause = cause;
    return this;
  }

  /** Take back the last moves, once a game: false when there is no chance left. */
  rewind() {
    if (!this.spare || !this.past.length || this.won) return false;
    const was = this.past[0];
    Object.assign(this, { body: was.body, dir: was.dir, score: was.score, steps: was.steps, eaten: was.eaten, foodId: was.food, treat: was.treat, over: false, cause: undefined, queued: [], past: [], spare: this.spare - 1 });
    this.random.load(was.random);
    this.turns = this.turns.filter(([step]) => step < was.steps);
    return true;
  }

  /** Milliseconds between steps: the game speeds up as the snake grows. */
  get interval() {
    return Math.max(60, SPEEDS[this.speed] - Math.floor(this.score / 50) * 10);
  }

  toString() {
    const grid = Array.from({ length: this.height }, () => Array(this.width).fill('.'));
    const { food } = this;
    if (food) grid[food.y][food.x] = '*';
    this.snake.forEach((cell, i) => { grid[cell.y][cell.x] = i === 0 ? '@' : 'o'; });
    return grid.map((row) => row.join('')).join('\n');
  }
}

// ---------------------------------------------------------------- a game in a link
/** The board, the seed and every turn, as short text: `planet.1x4.normal.4r12l3` and so on. */
export function record(game, kind) {
  let last = 0;
  const turns = game.turns.map(([step, by]) => {
    const gap = step - last;
    last = step;
    return gap.toString(36).replace(/l/g, 'L').replace(/r/g, 'R') + (by < 0 ? 'l' : 'r');
  }).join('');
  return [kind, game.seed.toString(36), game.speed, game.steps.toString(36), turns].join('.');
}

/** Read that text back: `{ kind, seed, speed, steps, turns }`, or null when it is not a game. */
export function readRecord(text, kinds) {
  const [kind, seed, speed, steps, turns = ''] = String(text).split('.');
  if (!kinds.includes(kind) || !Object.hasOwn(SPEEDS, speed) || !/^[0-9a-z]{1,7}$/.test(seed) || !/^[0-9a-z]{1,4}$/.test(steps ?? '') || !/^([0-9a-zLR]*[lr])*$/.test(turns) || turns.length > 20000) return null;
  let at = 0;
  const list = [];
  for (const m of turns.matchAll(/([0-9a-kLm-qRs-z]*)([lr])/g)) {
    at += m[1] ? parseInt(m[1], 36) : 0;
    list.push([at, m[2] === 'l' ? -1 : 1]);
  }
  return { kind, seed: parseInt(seed, 36), speed, steps: parseInt(steps, 36), turns: list };
}

/** Play a recorded game one step further. */
export function follow(game, rec) {
  const due = rec.turns[game.turns.length];
  if (due && due[0] === game.steps) game.queued = [due[1]];
  return game.step();
}

/** Persist the best score without letting a broken storage break the game. */
export const highScore = {
  // the garden keeps the key it had before there were other boards
  key: (kind) => (!kind || kind === 'garden' ? 'snake:best' : `snake:best:${kind}`),
  read(storage, kind) {
    try { return Number(storage?.getItem(this.key(kind)) || 0) || 0; } catch { return 0; }
  },
  write(storage, score, kind) {
    try {
      if (score > this.read(storage, kind)) storage?.setItem(this.key(kind), String(score));
    } catch { /* private mode: not worth breaking the game over */ }
    return score;
  },
};
