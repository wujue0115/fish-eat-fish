<br>

<p align="center">
  <img src="./public/favicon.svg" width="96" alt="Fish Eat Fish logo">
</p>

<h1 align="center">Fish Eat Fish</h1>

<p align="center">
  Start as the smallest fish in the sea, eat your way up, and dive into the abyss.
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
</p>

<br>

<p align="center">
  <img src="./public/og.png" width="720" alt="Fish Eat Fish: a big fish chasing a small one over a coral reef">
</p>

A side-view ocean where big fish eat small fish. You hatch on a sunny shelf as a tiny orange fish; eat anything smaller than you to grow, and keep away from anything bigger. The sea floor slopes down from the shallows through the twilight and midnight zones to the abyss, and the deeper you swim, the bigger and hungrier the fish become. It runs in the browser on both desktop and phone.

## How to play

- **Desktop**: the fish swims toward the mouse pointer; hold the left button to dash. `WASD` or the arrow keys steer too, with `Space` to dash.
- **Phone**: press and drag anywhere on the screen to swim, and use the button at the bottom right to dash. Turn the phone sideways for a wider view.
- You can eat a fish that is clearly smaller than you. Nothing tells you which ones those are: every fish looks the same on the sonar, so judge their size with your own eyes.
- Dashing drains stamina. Predators that chase you get tired after a while and have to rest, so a well-timed dash can save you.
- Each zone has its own fish. The sunlit shallows (0–120 m) are full of small schooling fish; the twilight zone (120–300 m) has groupers and sharks; the midnight zone (300–500 m) and the abyss below it belong to glowing fish, lanternmouths and the leviathan.

## Features

- **One simulation, ready for multiplayer**: the game world is plain TypeScript on two axes, with no three.js or DOM inside. It steps at a fixed 60 Hz, takes only each player's input (a direction and whether to dash) and returns events, so it can later run unchanged on a server as the authority. Fish spawn around every player and are recycled once they are far from all of them.
- **Fish that behave like fish**: schooling, wandering, fleeing from anything that can eat them, and chasing prey until they tire. Growth follows body volume, so each meal counts for less as you get bigger.
- **Cartoon shallows, glowing deep**: fish are toon-shaded with an outline of even width around the body, fins and tail. As you dive, the light fades, outlines turn into glowing rims and the fish of the deep light up with their own photophores and lures.
- **Everything is generated in code**: the fish models, kelp, coral, rocks, the layered silhouettes of distant hills, the sea floor and the trench at the far east. There are no image or model files besides the icon.
- **Smooth on any screen**: positions are interpolated between simulation steps, so movement stays smooth whatever the display's refresh rate.

## Development

```sh
pnpm dev          # local dev server
pnpm dev:host     # also on the local network, to test on a phone at http://<computer IP>:5173
pnpm test:unit    # simulation unit tests
pnpm build        # type check and build
```

In dev mode the game is exposed as `window.__game` in the console, for example to jump to the abyss:

```js
const f = __game.world.playerFish('local'); f.x = 1800; f.y = -520; f.size = 8
```

### Deploy

The built `dist/` is served as static assets by Cloudflare Workers (see `wrangler.jsonc`). Unknown paths fall back to `index.html`, so Vue Router's history mode works on any URL.

```sh
pnpm exec wrangler login
pnpm run deploy   # `pnpm deploy` is a built-in pnpm command, so `run` is needed
```

The game is then at `https://fish-eat-fish.<your workers subdomain>.workers.dev`.
