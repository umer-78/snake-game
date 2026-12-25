// The computer player. It works on any board, because it only asks which cells touch.
//
// 1. Take the shortest way to the fruit, if one is open.
// 2. Imagine having eaten it. If the head could still reach the tail from there, go: following
//    your own tail is always a way out, so you can never be shut in.
// 3. Otherwise stay alive: take the step from which the tail is reachable but farthest away,
//    which uses up time and opens the board.

/** Steps from `from` to every cell that can be reached, treating `blocked` as walls. */
function spread(world, from, blocked, to = -1) {
  const dist = new Int32Array(world.size).fill(-1), via = new Int32Array(world.size).fill(-1), queue = [from];
  dist[from] = 0;
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    if (at === to) break;
    for (let d = 0; d < 4; d++) {
      const next = world.step(at, d);
      if (!next || dist[next.id] >= 0 || (blocked[next.id] && next.id !== to)) continue;
      dist[next.id] = dist[at] + 1;
      via[next.id] = at;
      queue.push(next.id);
    }
  }
  return { dist, via };
}

function route(via, from, to) {
  const out = [];
  for (let at = to; at !== from; at = via[at]) {
    if (at < 0) return null;
    out.unshift(at);
  }
  return out;
}

const blockedBy = (world, body) => {
  const b = new Uint8Array(world.size);
  for (const id of body) b[id] = 1;
  return b;
};

/** The snake after walking `way`, growing by one where it ends. */
function after(body, way) {
  return [...way].reverse().concat(body).slice(0, body.length + 1);
}

/**
 * What to do next: `{ dir, way, why }`. `body` is a list of cell ids, head first. `way` is the
 * path it means to follow, for drawing.
 */
export function plan(world, body, food, dir) {
  const head = body[0], tail = body[body.length - 1];
  const towards = (id) => [0, 1, 2, 3].find((d) => world.step(head, d)?.id === id);
  const blocked = blockedBy(world, body);
  blocked[tail] = 0;   // the tail moves away as the head arrives

  if (food !== null && food !== undefined) {
    const { dist, via } = spread(world, head, blocked, food);
    if (dist[food] > 0) {
      const way = route(via, head, food), then = after(body, way), end = then[then.length - 1];
      const later = blockedBy(world, then);
      later[end] = 0;
      if (spread(world, food, later, end).dist[end] > 0 || then.length >= world.size) return { dir: towards(way[0]), way, why: 'fruit' };
    }
  }
  // stay close behind the tail, by the longest way round
  let best = null;
  for (let d = 0; d < 4; d++) {
    const next = world.step(head, d);
    if (!next || blocked[next.id] || next.id === food) continue;
    const then = [next.id, ...body.slice(0, -1)], end = then[then.length - 1], later = blockedBy(world, then);
    later[end] = 0;
    const far = spread(world, next.id, later, end).dist[end];
    if (far > 0 && (!best || far > best.far)) best = { dir: d, far, way: [next.id], why: 'tail' };
  }
  if (best) return best;
  // no safe step: any open cell, the roomiest first
  for (let d = 0; d < 4; d++) {
    const next = world.step(head, d);
    if (!next || blocked[next.id]) continue;
    const room = spread(world, next.id, blocked).dist.reduce((n, v) => n + (v >= 0), 0);
    if (!best || room > best.room) best = { dir: d, room, way: [next.id], why: 'squeeze' };
  }
  return best || { dir, way: [], why: 'stuck' };
}
