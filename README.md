# The Lost Knight – War Across Time

A third-person 3D action-adventure game for the browser. A medieval knight, thrown through a time portal, crosses three eras to end a war that someone is keeping alive. Suitable for ages 12 and up: defeated enemies break into light, with no blood.

## Play

```
npm install
npm run dev
```

Open http://localhost:5173. `npm run build` type-checks the game and writes one self-contained file, `dist/index.html`, that runs on any web host.

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move, run | W A S D, Shift | Drag on the left, further to run |
| Look | Mouse | Drag on the right |
| Attack, heavy attack | Left click, R | Sword, greatsword |
| Block | Right click | Shield |
| Dodge | Space | Curved arrow |
| Slow time, freeze time | Q, E | Hourglass, snowflake |
| Lock on, use | Tab, F | Ring, on-screen label |

## What is in it

- Three levels: the village at harvest, the same village three hundred years later, and the Time Warden's arena
- A choice in the past that rebuilds the second level, changes the final battle and, with one more choice, leads to four endings
- Three enemy types and a three-stage boss
- Weather that changes with the story: breeze, rain, thunderstorm, fog, snow, blizzard and ash storm
- Sound generated in the browser: wind, rain, thunder, birds, fire, footsteps by surface, combat and adaptive music
- Checkpoints saved in the browser

All models, textures and sounds are generated in code. Fonts are Grenze and Grenze Gotisch, under the SIL Open Font License in `src/fonts`.

## Code

| File | Role |
| --- | --- |
| `game.ts` | Game loop, camera, combat events, story flow |
| `levels.ts` | Levels, dialogue, choices, endings |
| `player.ts`, `foes.ts` | Knight, enemies, boss |
| `rig.ts`, `cloth.ts` | Character models, animation, capes |
| `world.ts`, `nature.ts` | Buildings, terrain, sky, grass, trees |
| `weather.ts`, `audio.ts` | Weather and sound |
| `materials.ts`, `geo.ts` | Generated textures and geometry |
| `view.ts`, `fx.ts` | Rendering, post-processing, particles |
