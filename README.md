# Snake on a planet

[![CI](https://github.com/umer-78/snake-game/actions/workflows/ci.yml/badge.svg)](https://github.com/umer-78/snake-game/actions/workflows/ci.yml)

**Snake in 3D on a small square planet.** Six lawns, no walls, and you can meet yourself coming back.

[![A pink snake going round the corner of a green cube in a lilac sky](.github/preview.jpg)](https://umer-78.github.io/snake-game/)

[Play it in your browser](https://umer-78.github.io/snake-game/), on a phone or a laptop. No build step, no account, no tracking.

## What is in it

- **Three boards:** the planet, a garden with a fence (the old way), and a loop where you leave one
  side and come back on the other. Each keeps its own best score.
- **One second chance a game.** Hit something and you can take back your last 14 steps.
- **A computer player** you can watch, or hand the snake to and take it back mid-game (C).
- **Finished games as links.** The board, the seed and every turn fit in the address, so a friend can
  watch your game and then try the same board.
- **Golden pears** that stay for 45 steps, give 50 points and make you three cells shorter.
- Three speeds. Arrow keys or WASD, swipes, or arrows on the screen. Space to pause.

<img src="docs/phone.jpg" width="240" alt="The planet on a phone, with arrows to steer"> <img src="docs/computer.jpg" width="620" alt="The section that shows how the computer player thinks, with the distance from the head on every cell">

## How it is put together

| File | What it does |
|---|---|
| [`src/world.js`](src/world.js) | The boards. Each one answers a single question: which cell is one step away? |
| [`src/game.js`](src/game.js) | The rules, second chances, and games as text. No page and no drawing in it |
| [`src/pilot.js`](src/pilot.js) | The computer player |
| [`src/view.js`](src/view.js) | three.js: the board, the body as one smooth shape, the camera that follows you round |
| [`src/app.js`](src/app.js) | Menus, keys, touch and the clock |

**The planet** is a cube of six 11 by 11 lawns. Each lawn has its own up, so crossing an edge can
change which way "up" is while the snake goes straight on. Turns are therefore stored as left or
right, which still mean the same on the next lawn. The arrow keys follow the picture: up is always
up on your screen.

**The computer player** takes the shortest way to the fruit, but first imagines having eaten it. If
the head could still reach the tail from there, it goes: behind a moving tail there is always a way
out. If not, it follows its tail by the longest way round until the board opens up.

**Three rules most versions get wrong,** each with a test:

1. The tail cell is free. It will be empty by the time the head arrives.
2. Two quick turns between two steps both count.
3. Fruit is drawn from the free cells. Guessing until one is free slows to a crawl on a full board.

The rules run anywhere, so you can use them without the page:

```js
import { Game } from './src/game.js';

const game = new Game({ width: 20, height: 20, seed: 42 });
game.turn('down');
game.step();
console.log(game.toString());
```

## Run it

```bash
git clone https://github.com/umer-78/snake-game.git
cd snake-game
node --test                    # 26 tests
python3 -m http.server 8080    # then open http://localhost:8080
```

Among the tests: every step on the planet can be undone by turning round, walking straight on goes
over four lawns and comes home, the computer player fills at least 40 of 64 cells on six different
boards, and a game played back from its link ends with the same snake and the same score.

## Licence

[MIT](LICENSE). The fonts Bagel Fat One and Albert Sans are under the SIL Open Font License
([fonts/OFL.txt](fonts/OFL.txt)), and three.js is MIT.
