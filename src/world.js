// The boards a snake can live on. A board knows its cells and which cell lies one step away
// in each of four directions; everything else (the rules, the pilot) works on any of them.
//
// Directions are numbers, clockwise: 0 up, 1 right, 2 down, 3 left. On the planet every face
// has its own up, so crossing an edge can change the number while the snake goes straight on.

export const UP = 0, RIGHT = 1, DOWN = 2, LEFT = 3;
const MOVE = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** A flat board, w x h. With `wrap`, leaving one edge brings you back on the other. */
export function flat(w, h, wrap = false) {
  const n = w * h;
  return {
    kind: wrap ? 'loop' : 'garden', w, h, wrap, size: n,
    cell: (id) => ({ x: id % w, y: Math.floor(id / w) }),
    id: ({ x, y }) => y * w + x,
    step(id, dir) {
      let x = (id % w) + MOVE[dir][0], y = Math.floor(id / w) + MOVE[dir][1];
      if (wrap) { x = (x + w) % w; y = (y + h) % h; }
      return x < 0 || y < 0 || x >= w || y >= h ? null : { id: y * w + x, dir };
    },
    /** Where a cell is, with the way out of the ground and the two directions along it. */
    place(id) {
      return { at: [(id % w) - (w - 1) / 2, 0, Math.floor(id / w) - (h - 1) / 2], out: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1] };
    },
  };
}

// The six faces of a cube: the way out, and which way x and y run on it.
const FACES = [
  { out: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1] },     // top
  { out: [0, 0, 1], right: [1, 0, 0], down: [0, -1, 0] },    // front
  { out: [1, 0, 0], right: [0, 0, -1], down: [0, -1, 0] },   // right
  { out: [0, 0, -1], right: [-1, 0, 0], down: [0, -1, 0] },  // back
  { out: [-1, 0, 0], right: [0, 0, 1], down: [0, -1, 0] },   // left
  { out: [0, -1, 0], right: [1, 0, 0], down: [0, 0, -1] },   // bottom
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a, i, b, j) => [a[0] * i + b[0] * j, a[1] * i + b[1] * j, a[2] * i + b[2] * j];
const heading = (f, dir) => [mix(f.down, -1, f.down, 0), f.right, f.down, mix(f.right, -1, f.right, 0)][dir];

/** A cube of six n x n lawns. There are no walls: walk far enough and you are back. */
export function planet(n) {
  const half = (n - 1) / 2, per = n * n;
  const split = (id) => ({ f: Math.floor(id / per), x: id % n, y: Math.floor((id % per) / n) });
  const join = (f, x, y) => f * per + y * n + x;
  return {
    kind: 'planet', n, size: 6 * per, wrap: true,
    cell: split, id: ({ f, x, y }) => join(f, x, y),
    step(id, dir) {
      const { f, x, y } = split(id), nx = x + MOVE[dir][0], ny = y + MOVE[dir][1];
      if (nx >= 0 && ny >= 0 && nx < n && ny < n) return { id: join(f, nx, ny), dir };
      // over the edge: onto the face we were walking towards, now heading down the old way in
      const from = FACES[f], ahead = heading(from, dir);
      const g = FACES.findIndex((face) => dot(face.out, ahead) === 1), to = FACES[g];
      const side = mix(from.right, x - half, from.down, y - half);          // where we were, along the old face
      const along = side.map((v, i) => (ahead[i] ? 0 : v));                 // keep only the part beside us
      const p = along.map((v, i) => v + from.out[i] * half);                // the row that touches the old face
      const on = [-from.out[0], -from.out[1], -from.out[2]];
      return { id: join(g, Math.round(dot(p, to.right) + half), Math.round(dot(p, to.down) + half)), dir: [0, 1, 2, 3].find((d) => dot(heading(to, d), on) === 1) };
    },
    place(id) {
      const { f, x, y } = split(id), face = FACES[f], flatAt = mix(face.right, x - half, face.down, y - half);
      return { at: flatAt.map((v, i) => v + face.out[i] * (n / 2)), out: face.out, right: face.right, down: face.down };
    },
  };
}

/** The 3D direction of a heading on a cell. */
export function vector(world, id, dir) {
  const p = world.place(id);
  return heading(p, dir);
}

export const WORLDS = {
  planet: { label: 'Planet', about: 'Six lawns round a cube. No walls, and no way off.', make: () => planet(11) },
  garden: { label: 'Garden', about: 'One lawn with a fence. Touch it and you are out.', make: () => flat(20, 20) },
  loop: { label: 'Loop', about: 'Leave one side, come back on the other.', make: () => flat(20, 20, true) },
};
