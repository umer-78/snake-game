// Draws a game in 3D: the board, the snake as one smooth body, the fruit, and a camera that
// walks round the planet with you. It reads the game and never changes it.
import * as THREE from '../vendor/three.js';
import { vector } from './world.js';

const V = (a) => new THREE.Vector3(...a);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const PER = 8;          // balls per cell of snake; fewer once it is long
const LIFT = 0.36;      // how high the body's centre runs above the grass

const COLOR = { sky: '#c9b6f7', light: '#93d553', dark: '#7fc742', soil: '#8a5638', snake: '#ff4f6d', band: '#fff0d4', fruit: '#ff9d1c', leaf: '#2f8f3a', pear: '#ffe14a' };

function lawn(w, h) {
  const c = document.createElement('canvas'), k = 48;
  c.width = w * k;
  c.height = h * k;
  const g = c.getContext('2d');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    g.fillStyle = (x + y) % 2 ? COLOR.dark : COLOR.light;
    g.fillRect(x * k, y * k, k, k);
    for (let i = 0; i < 7; i++) {   // blades
      const px = (x + Math.random()) * k, py = (y + Math.random()) * k;
      g.strokeStyle = (x + y) % 2 ? 'rgba(40,110,20,.28)' : 'rgba(60,140,30,.28)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + (Math.random() - 0.5) * 5, py - 7);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createView(canvas, { still = false, light = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !light, alpha: false });
  renderer.setPixelRatio(light ? 0.4 : Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = !light;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  // the tone curve darkens a flat colour, so the sky is given a little brighter than the page
  scene.background = new THREE.Color(COLOR.sky);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 300);
  scene.add(new THREE.HemisphereLight('#ffffff', '#b59be8', 2.1));
  const sun = new THREE.DirectionalLight('#fff2d0', 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 80 });
  scene.add(sun, sun.target);

  const M = {
    skin: new THREE.MeshStandardMaterial({ roughness: 0.42 }), eye: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 }), pupil: new THREE.MeshBasicMaterial({ color: '#2b1b52' }),
    fruit: new THREE.MeshStandardMaterial({ color: COLOR.fruit, roughness: 0.45 }), leaf: new THREE.MeshStandardMaterial({ color: COLOR.leaf, roughness: 0.6 }),
    pear: new THREE.MeshStandardMaterial({ color: COLOR.pear, emissive: '#c88a00', emissiveIntensity: 0.55, roughness: 0.3 }), soil: new THREE.MeshStandardMaterial({ color: COLOR.soil, roughness: 1 }),
    wood: new THREE.MeshStandardMaterial({ color: '#fff4e2', roughness: 0.8 }), dot: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, toneMapped: false }),
    cloud: new THREE.MeshBasicMaterial({ color: '#efe8ff', toneMapped: false }), petal: new THREE.MeshStandardMaterial({ roughness: 0.7 }), tongue: new THREE.MeshBasicMaterial({ color: '#8c1732' }),
  };

  // ---- the snake
  const ball = new THREE.IcosahedronGeometry(1, 3), MAX = 2400;
  const body = new THREE.InstancedMesh(ball, M.skin, MAX);
  body.castShadow = body.receiveShadow = true;
  body.frustumCulled = false;
  scene.add(body);
  const head = new THREE.Group(), skull = new THREE.Mesh(ball, new THREE.MeshStandardMaterial({ color: COLOR.snake, roughness: 0.42 }));
  skull.scale.set(0.5, 0.44, 0.56);
  skull.castShadow = true;
  head.add(skull);
  const eyes = [-1, 1].map((s) => {
    const e = new THREE.Mesh(ball, M.eye), p = new THREE.Mesh(ball, M.pupil);
    e.scale.setScalar(0.17);
    e.position.set(s * 0.25, 0.3, 0.26);
    p.scale.setScalar(0.62);
    p.position.set(s * 0.12, 0.3, 0.62);
    e.add(p);
    head.add(e);
    return e;
  });
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.5), M.tongue);
  tongue.position.set(0, -0.08, 0.68);
  head.add(tongue);
  scene.add(head);

  // ---- things to eat, and where the pilot means to go
  const fruit = new THREE.Group(), flesh = new THREE.Mesh(ball, M.fruit), leaf = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 5), M.leaf);
  flesh.scale.set(0.37, 0.34, 0.37);
  leaf.position.set(0.1, 0.4, 0);
  leaf.rotation.z = -0.9;
  fruit.add(flesh, leaf);
  const pear = new THREE.Group(), low = new THREE.Mesh(ball, M.pear), high = new THREE.Mesh(ball, M.pear), stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.22, 6), M.soil);
  low.scale.set(0.34, 0.31, 0.34);
  high.scale.set(0.2, 0.26, 0.2);
  high.position.y = 0.3;
  stalk.position.y = 0.62;
  pear.add(low, high, stalk);
  for (const g of [fruit, pear]) { g.traverse((o) => { o.castShadow = true; }); g.visible = false; scene.add(g); }
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.12, 16).rotateX(-Math.PI / 2), M.dot, 260);
  dots.count = 0;
  dots.frustumCulled = false;
  scene.add(dots);
  const crumbs = new THREE.InstancedMesh(ball, M.fruit, 14), bits = [];
  crumbs.count = 0;
  crumbs.frustumCulled = false;
  scene.add(crumbs);

  // ---- the board
  let world = null, board = null, size = 1;
  const q = new THREE.Quaternion(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), tint = new THREE.Color();
  const standing = (id) => q.setFromUnitVectors(up, V(world.place(id).out));

  function setWorld(next) {
    world = next;
    if (board) {
      scene.remove(board);
      board.traverse((o) => { if (o.isMesh) { if (o.isInstancedMesh) o.dispose(); o.geometry.dispose(); for (const x of [o.material].flat()) if (!Object.values(M).includes(x)) { x.map?.dispose(); x.dispose(); } } });
    }
    board = new THREE.Group();
    if (world.kind === 'planet') {
      size = world.n;
      const grass = new THREE.MeshStandardMaterial({ map: lawn(size, size), roughness: 0.95 });
      const cube = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), grass);
      cube.receiveShadow = true;
      cube.castShadow = true;
      board.add(cube);
      const clouds = new THREE.InstancedMesh(ball, M.cloud, 30);   // laid out flat; moveCamera keeps them behind the planet
      [[-1.5, 0.75], [1.35, 0.95], [-0.95, -0.95], [1.7, -0.5], [0.35, 1.15], [-1.9, -0.35]].forEach(([x, y], c) => {
        for (let k = 0; k < 5; k++) clouds.setMatrixAt(c * 5 + k, m.compose(tmp.set(x * size + (k - 2) * 0.8, y * size + [0, 0.32, 0.45, 0.18, -0.02][k], (c % 3) * 1.4), q.identity(), one.clone().multiplyScalar([0.6, 0.9, 1.1, 0.8, 0.5][k])));
      });
      clouds.frustumCulled = false;
      board.add(clouds);
      board.userData.clouds = clouds;
    } else {
      size = Math.max(world.w, world.h);
      const grass = new THREE.MeshStandardMaterial({ map: lawn(world.w, world.h), roughness: 0.95 });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(world.w, 2.2, world.h), [M.soil, M.soil, grass, M.soil, M.soil, M.soil]);
      slab.position.y = -1.1;
      slab.receiveShadow = true;
      board.add(slab);
      if (!world.wrap) {   // a fence says what the edge does
        const posts = [], W = world.w / 2 + 0.16, H = world.h / 2 + 0.16;
        for (let i = 0; i <= world.w; i++) posts.push([i - world.w / 2, -H], [i - world.w / 2, H]);
        for (let i = 0; i <= world.h; i++) posts.push([-W, i - world.h / 2], [W, i - world.h / 2]);
        const fence = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.95, 0.2), M.wood, posts.length);
        posts.forEach(([x, z], i) => fence.setMatrixAt(i, m.makeTranslation(x, 0.36, z)));
        fence.castShadow = true;
        board.add(fence);
        for (const [w, d, x, z] of [[world.w + 0.5, 0.1, 0, -H], [world.w + 0.5, 0.1, 0, H], [0.1, world.h + 0.5, -W, 0], [0.1, world.h + 0.5, W, 0]]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.13, d), M.wood);
          rail.position.set(x, 0.56, z);
          rail.castShadow = true;
          board.add(rail);
        }
      }
    }
    // flowers grow on the lines between cells, so nothing looks like it is in the way
    const n = Math.round(world.size * 0.13), flowers = new THREE.InstancedMesh(ball, M.petal, n), kinds = ['#ffffff', '#ffd1e0', '#fff3a6'];
    for (let i = 0; i < n; i++) {
      const id = Math.floor(Math.random() * world.size), p = world.place(id), sx = Math.random() < 0.5 ? -0.46 : 0.46, sy = Math.random() < 0.5 ? -0.46 : 0.46;
      flowers.setMatrixAt(i, m.compose(tmp.set(...p.at.map((v, k) => v + p.right[k] * sx + p.down[k] * sy + p.out[k] * 0.05)), standing(id), one.clone().multiplyScalar(0.06 + Math.random() * 0.05)));
      flowers.setColorAt(i, tint.set(kinds[i % 3]));
    }
    board.add(flowers);
    scene.add(board);
    look.ready = false;
  }

  // ---- the line the body follows
  const line = [];      // points from the head's cell back past the tail; a break in it is null
  function layLine(cells) {
    line.length = 0;
    cells.forEach((id, i) => {
      const p = world.place(id), at = V(p.at).addScaledVector(V(p.out), LIFT);
      if (i) {
        const before = world.place(cells[i - 1]), a = V(before.at), b = V(p.at);
        if (a.distanceTo(b) > 1.6) line.push({ gap: true, s: i - 0.5 });
        else if (before.out.join() !== p.out.join()) {   // over an edge: through the corner in the air
          const corner = a.clone().add(b).multiplyScalar(0.5);
          line.push({ s: i - 0.5, at: corner.addScaledVector(V(before.out), LIFT + 0.08).addScaledVector(V(p.out), LIFT + 0.08), out: V(before.out).add(V(p.out)).normalize() });
        }
      }
      line.push({ s: i, at, out: V(p.out) });
    });
  }
  const spot = { at: new THREE.Vector3(), out: new THREE.Vector3(), k: 1 };
  function sample(s, o = spot) {
    s = clamp(s, 0, line[line.length - 1].s);
    let i = 1;
    i = Math.min(line.length - 1, Math.max(1, Math.floor(s)));     // corners only add points, so start at or before
    while (i < line.length - 1 && line[i].s < s) i++;
    let a = line[i - 1], b = line[i];
    if (a.gap || b.gap) {           // slip into one edge and out of the other
      const near = a.gap ? b : a;
      o.at.copy(near.at);
      o.out.copy(near.out);
      o.k = clamp(1 - Math.abs(near.s - s) * 1.4, 0.15, 1);
      return o;
    }
    const k = b.s === a.s ? 0 : (s - a.s) / (b.s - a.s);
    o.at.lerpVectors(a.at, b.at, k);
    o.out.lerpVectors(a.out, b.out, k).normalize();
    o.k = 1;
    return o;
  }
  const s1 = { at: new THREE.Vector3(), out: new THREE.Vector3(), k: 1 }, s2 = { at: new THREE.Vector3(), out: new THREE.Vector3(), k: 1 };
  function smooth(s) {              // three nearby points averaged: round corners
    sample(s);
    if (spot.k < 1) return spot;
    sample(s - 0.24, s1);
    sample(s + 0.24, s2);
    if (s1.k === 1 && s2.k === 1) spot.at.multiplyScalar(2).add(s1.at).add(s2.at).multiplyScalar(0.25);
    return spot;
  }

  // ---- camera
  const look = { dir: new THREE.Vector3(0, 1, 0.6).normalize(), up: new THREE.Vector3(0, 0, -1), ready: false, side: 0, room: 1, drop: 0 };
  const aim = new THREE.Vector3(), want = new THREE.Vector3();
  function moveCamera(game, dt, now) {
    const id = game.body[0], p = world.place(id);
    if (world.kind === 'planet') {
      aim.copy(V(p.at)).addScaledVector(V(vector(world, id, game.dir)), 1.6).normalize();
      if (!look.ready) { look.dir.copy(aim); look.up.set(0, 0, -1); }
      look.dir.lerp(aim, damp(still ? 30 : 3.2, dt)).normalize();
      // keep the horizon level with the lawn the head is on, so "up" on the keys stays "up"
      let best = -2;
      for (let d = 0; d < 4; d++) { const v = V(vector(world, id, d)), k = v.dot(look.up); if (k > best) { best = k; want.copy(v); } }
      want.addScaledVector(look.dir, -want.dot(look.dir));
      if (want.lengthSq() > 0.05) look.up.lerp(want.normalize(), damp(2.6, dt));
      look.up.addScaledVector(look.dir, -look.up.dot(look.dir)).normalize();
      const far = size * (camera.aspect < 0.8 ? 0.8 : 0.93) / Math.tan((camera.fov * Math.PI) / 360) / Math.min(1, camera.aspect * look.room) + size * 0.5;
      camera.position.copy(look.dir).multiplyScalar(far).addScaledVector(look.up, -far * 0.22);
      camera.up.copy(look.up);
      camera.lookAt(0, 0, 0);
      const { clouds } = board.userData;
      clouds.quaternion.copy(camera.quaternion);
      clouds.position.copy(look.dir).multiplyScalar(-size * 1.3);
      if (!still) clouds.translateX(Math.sin(now * 0.05) * 2.5);
      sun.position.copy(camera.position).multiplyScalar(0.8).addScaledVector(look.up, 16).add(tmp.crossVectors(look.up, look.dir).multiplyScalar(-14));
      sun.target.position.set(0, 0, 0);
    } else {
      const far = (size * 0.6) / Math.tan((camera.fov * Math.PI) / 360) / Math.min(1, camera.aspect * look.room);
      want.set(p.at[0] * 0.08, 0, p.at[2] * 0.08);
      if (!look.ready) look.dir.copy(want);
      look.dir.lerp(want, damp(2, dt));
      camera.up.set(0, 1, 0);
      camera.position.set(look.dir.x, far * 0.93, far * 0.52 + look.dir.z);
      camera.lookAt(look.dir.x, 0, look.dir.z + size * 0.02);
      sun.position.set(-9, 22, 8);
      sun.target.position.set(0, 0, 0);
    }
    look.ready = true;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    camera.setViewOffset(w, h, -w * look.side, -h * look.drop, w, h);
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const color = new THREE.Color(), basis = new THREE.Matrix4(), side = new THREE.Vector3(), fwd = new THREE.Vector3();
  const base = new THREE.Color(COLOR.snake), band = new THREE.Color(COLOR.band), meals = [];
  return {
    setWorld,
    /** Leave room for the words: move the picture sideways or down by a share of the screen. */
    frame({ side: s = 0, room = 1, drop = 0 } = {}) { Object.assign(look, { side: s, room, drop }); },
    /** Which heading on the head's lawn points up, right, down or left on the screen. */
    onScreen(game, screen) {
      camera.updateMatrixWorld();
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), top = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const to = [top, right, top.clone().negate(), right.clone().negate()][screen];
      let best = -9, dir = 0;
      for (let d = 0; d < 4; d++) { const k = V(vector(world, game.body[0], d)).dot(to); if (k > best) { best = k; dir = d; } }
      return dir;
    },
    ate(game, golden) {
      meals.push({ step: game.steps, golden });
      const p = world.place(game.body[0]);
      if (still) return;
      for (let i = 0; i < 14; i++) bits.push({ at: V(p.at).addScaledVector(V(p.out), 0.4), v: V(p.out).multiplyScalar(3 + Math.random() * 2).add(V(p.right).multiplyScalar((Math.random() - 0.5) * 5)).add(V(p.down).multiplyScalar((Math.random() - 0.5) * 5)), out: V(p.out), t: 0 });
      while (bits.length > 14) bits.shift();
    },
    /** Draw. `k` is how far the snake is between two steps, `trail` the cell the tail just left. */
    draw(game, { k = 1, trail = null, way = [], now = 0, dt = 0.016, hurt = 0 } = {}) {
      const cells = trail === null ? game.body : [...game.body, trail], n = game.body.length;
      layLine(cells);
      const lag = 1 - clamp(k, 0, 1), per = n > 400 ? 3 : n > 180 ? 5 : PER, total = Math.min(MAX, (n - 1) * per + 1);
      for (let i = 0; i < total; i++) {
        const along = i / per, s = Math.min(along + lag, line[line.length - 1].s), p = smooth(s);
        const fromTail = (n - 1 - along) / 3, taper = clamp(0.42 + fromTail * 0.58, 0.42, 1);
        let r = 0.37 * taper * p.k;
        for (const f of meals) { const d = along - (game.steps - f.step + k); r += 0.13 * Math.exp(-d * d * 1.4) * taper; }
        const breathe = still ? 0 : Math.sin(now * 3 - along * 1.1) * 0.008;
        body.setMatrixAt(i, m.compose(tmp.copy(p.at).addScaledVector(p.out, r - LIFT + 0.02), q.identity(), one.clone().multiplyScalar(r + breathe)));
        const stripe = Math.floor(along + 0.34) % 4 === 3 && along > 1;
        body.setColorAt(i, color.copy(stripe ? band : base).lerp(tint.set('#ffffff'), hurt * 0.7));
      }
      for (let i = meals.length - 1; i >= 0; i--) if (game.steps - meals[i].step > n + 2 || meals[i].step > game.steps) meals.splice(i, 1);
      body.count = total;
      body.instanceMatrix.needsUpdate = true;
      if (body.instanceColor) body.instanceColor.needsUpdate = true;
      // the head looks where it is going
      const h = smooth(lag), at = h.at.clone(), out = h.out.clone();
      fwd.copy(V(vector(world, game.body[0], game.dir)));
      if (lag > 0.02) { const nose = sample(Math.max(0, lag - 0.35), s1), back = sample(lag + 0.35, s2); if (nose.k === 1 && back.k === 1 && nose.at.distanceTo(back.at) > 0.1) fwd.copy(nose.at).sub(back.at).normalize(); }
      fwd.addScaledVector(out, -fwd.dot(out)).normalize();
      side.crossVectors(out, fwd);
      head.position.copy(at).addScaledVector(out, 0.06);
      head.quaternion.setFromRotationMatrix(basis.makeBasis(side, out, fwd));
      head.scale.setScalar(h.k);
      tongue.visible = !game.over && (now * 1.3) % 2 < 0.35;
      const blink = (now * 0.7) % 3 < 0.1 || game.over;
      for (const e of eyes) e.scale.y = blink ? 0.04 : 0.17;
      // fruit
      const put = (g, id, lift) => {
        g.visible = id !== null && id !== undefined;
        if (!g.visible) return;
        const p = world.place(id);
        g.position.copy(V(p.at)).addScaledVector(V(p.out), lift + (still ? 0 : Math.sin(now * 3) * 0.05));
        g.quaternion.copy(standing(id));
        g.rotateY(now * 0.8);
      };
      put(fruit, game.foodId, 0.4);
      put(pear, game.treat?.id ?? null, 0.42);
      if (pear.visible) pear.scale.setScalar(game.treat.left < 12 && Math.floor(now * 6) % 2 ? 0.75 : 1.05);
      // the way ahead
      dots.count = Math.min(260, way.length);
      for (let i = 0; i < dots.count; i++) {
        const p = world.place(way[i]);
        dots.setMatrixAt(i, m.compose(tmp.copy(V(p.at)).addScaledVector(V(p.out), 0.03), standing(way[i]), one));
      }
      dots.instanceMatrix.needsUpdate = true;
      for (const b of bits) { b.t += dt; b.v.addScaledVector(b.out, -14 * dt); b.at.addScaledVector(b.v, dt); }
      while (bits.length && bits[0].t > 0.55) bits.shift();
      crumbs.count = bits.length;
      bits.forEach((b, i) => crumbs.setMatrixAt(i, m.compose(b.at, q.identity(), one.clone().multiplyScalar(0.1 * (1 - b.t / 0.55)))));
      crumbs.instanceMatrix.needsUpdate = true;
      moveCamera(game, dt, now);
      renderer.render(scene, camera);
    },
  };
}
