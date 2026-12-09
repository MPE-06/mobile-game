# Sky Rush

A fast, colourful 3D endless flyer for phones (portrait, 9:16). You pilot **Zip**, a jetpack hero who
rockets forward through a floating neon city. Steer freely in any direction along a gently curving, rising and dipping
sky route, dodge obstacles, collect coins and grab power-ups. The run keeps speeding up until you crash.

Built with plain HTML/CSS/JavaScript and [three.js](https://threejs.org) (vendored in `vendor/`, so no
build step and no network needed).

## Play

ES modules need to be served over HTTP. Any static server works:

```bash
python3 -m http.server 8080
# or: npx serve .
```

Then open `http://localhost:8080`.

### GitHub Pages

`.github/workflows/pages.yml` publishes the game every time `main` is pushed (or when you run the
workflow by hand from the Actions tab). One-time setup: in the repo go to **Settings → Pages** and set
**Source** to **GitHub Actions**. The game is then at `https://<owner>.github.io/<repo>/`.
Pages on a private repository needs a paid GitHub plan; on a free plan the repository must be public.

To test on a phone without Pages, run the local server and open `http://<your-computer-ip>:8080`
while the phone is on the same Wi-Fi. Use "Add to Home Screen" to run it full-screen; the web
manifest locks it to portrait.

## Controls

| Action | Touch | Keyboard |
| --- | --- | --- |
| Steer freely | Drag in any direction (Zip follows your finger) | Hold ↑ ↓ ← → or W A S D to glide |
| Quick dodge | Flick up, down, left or right | Tap ↑ ↓ ← → or W A S D |
| Pause | Pause button | Esc or P |
| Start / restart | Tap "Play" | Space / Enter |

Movement is no longer locked to fixed lanes: dragging moves Zip smoothly to any point inside the flight
area, so you can make small, precise adjustments. A quick flick still jumps one full lane in that
direction, which is handy for fast dodges. Moves ease in and out on a spring, and Zip banks and pitches
into each move. Obstacles still line up on a 3×3 layout, so there is always a clear way through.

### The route

After the first stretch the flight path starts to curve gently left and right and to climb and dip in
long, smooth slopes (never steep). The camera eases along with the route, leaning slightly into bends;
Zip turns to follow the path's direction, and obstacles, coins and the city are all placed along it.
You always keep full control; the route only changes what you see, not where you need to steer.

## Gameplay

- **Score** is the distance flown in meters. **Coins** are counted separately and banked between runs.
- **Speed** starts at 20 m/s and climbs towards 55 m/s as you go further.
- **Obstacles** get harder over time:
  - energy walls, laser gates and floating rocks that block rows, columns or individual cells
  - sweeper bars that slide up and down, pillars that slide side to side, and spiked drones
  - enclosed tunnels with only one open cell
  - zig-zag narrow passages where the opening keeps shifting
  - fast chains of walls later in the run
- Every obstacle pattern leaves at least one opening within two moves of the safe line, with enough
  time to reach it. Coin trails show you the way.
- **Power-ups**
  - **Shield**: lasts until it absorbs a crash, no timer. Grab a second one to stack two charges
    (gold aura and cage). A hit takes one charge (gold drops back to blue); the HUD pips show how
    many you have
  - **Coin magnet** (red): pulls in nearby coins (10 s)
  - **Turbo boost** (orange): big speed burst. You're invincible and smash through obstacles (5 s)
- The sky goes from day to sunset to neon night as the run continues.

## Character Shop

Tap **Character Shop** on the main menu to spend the coins you've banked on new looks for Zip.
Skins are purely cosmetic: every skin has the same size, hitbox, speed and power-ups.

| Skin | Price | Look |
| --- | --- | --- |
| Classic Flyer | Free | The original orange flight suit |
| Neon Runner | 500 | Dark suit with glowing neon circuits and sparks |
| Cyber Pilot | 1,000 | Metal armour, red battle visor, shoulder plates and fins |
| Golden Flyer | 2,000 | Polished gold armour with a halo and gold sparkles |
| Shadow Phantom | 3,500 | Dark phantom with violet eyes and a smoke trail |
| Galaxy Explorer | 5,000 | Nebula suit with twinkling stars and orbiting planets |

- Drag the 3D preview to rotate the character, or use the arrows and cards to browse.
- The button shows **Buy** (with the price), **Equip** for skins you own, or **Equipped**. If you
  can't afford a skin it shows how many more coins you need.
- Bought skins stay unlocked. Owned skins, the equipped skin and your coin balance are saved on
  the device (browser local storage).

## Graphics and performance

- Chase camera sits slightly higher and further back with a narrower field of view, so you can see
  further down the route and judge distances more easily. It follows on smooth springs, adapts
  gradually to slopes and bends, and only widens its view a little with speed and boost.
- Sky-coloured reflections on metal surfaces, a rim light on the character, soft shadows from the
  character and obstacles, a distant skyline layer, and a speed vignette.
- Effects: ring bursts for coins and power-ups, a hexagon shield with a ripple when it changes, and
  a pulsing magnet field with sparkle trails on pulled-in coins.
- If a phone can't keep up (frames slower than about 45 fps for a few seconds), the game turns off
  shadows and then lowers the render resolution to keep the frame rate smooth.

## Project layout

```
index.html            page, HUD and menus
style.css             UI styling
src/main.js           game loop, states, HUD, camera
src/config.js         tuning: lanes, speeds, power-up durations
src/player.js         the player: movement, shield and magnet effects
src/zip.js            the character model, skins and animation
src/skins.js          skin list (names, prices, colours, effects)
src/shop.js           character shop: 3D preview, buying and equipping
src/track.js          obstacle/coin/power-up generation and collisions
src/world.js          sky, city, floating islands, clouds, traffic, speed lines
src/fx.js             particle and ring effects
src/input.js          swipe/drag and keyboard input
src/audio.js          synthesized sound effects (Web Audio)
vendor/               three.js r170 (MIT)
```

Most tuning lives in `src/config.js` (speed curve, lane spacing, power-up times) and in
`Track.generate()` in `src/track.js` (pattern weights and gaps).
