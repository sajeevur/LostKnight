# The Lost Knight – War Across Time

A third-person 3D action-adventure game for the browser and Android. A medieval knight, thrown through a time portal, crosses five worlds in twelve stages to end a war that someone is keeping alive. Suitable for ages 12 and up: defeated enemies break into light, with no blood.

## Play

```
npm install
npm run dev
```

Open http://localhost:5173. `npm run build` type-checks the game and writes it to `dist`: `index.html` and an `assets` folder. Upload both to any web host. The game has to be served over http or https; opening the file straight from disk does not work.

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move, run | W A S D, Shift | Drag on the left, further to run |
| Look | Mouse | Drag on the right |
| Attack, heavy attack | Left click, R | Sword, greatsword |
| Block | Right click | Shield |
| Dodge | Space | Curved arrow |
| Slow time, freeze time, rewind | Q, E, Z | Hourglass, snowflake, spiral |
| Lock on, use | Tab, F | Ring, on-screen label |
| Pause | Esc | Two bars |

## Stages

1. The village at harvest
2. The stolen castle
3. The avenue of the sun
4. The temple of hours
5. The frozen pass
6. The winter court
7. The village in winter
8. What the castle became
9. The city that never sleeps
10. The clock tower
11. The field of all wars
12. The last hour

- Sparing or destroying the castle in stage 2 changes stages 7, 8 and 12. With the last choice, that makes four endings.
- Twelve kinds of enemy and five bosses
- Rescues, mirror and fire puzzles, light barriers, wave defences and power-ups chosen after each stage
- People freed on the way come back to fight beside the knight
- Weather for each scene: breeze, rain, thunderstorm, fog, snow, blizzard, sandstorm and ash
- Story, Knight and Legend difficulty; after two falls at the same point the game offers an easier one
- Checkpoints and stage select, saved in the browser
- On phones the game draws at most 60 times a second, stops drawing while paused, and turns graphics down when the phone gets warm. The pause menu has a 30 frames a second setting for the coolest play.
- Sound generated in the browser: weather, footsteps by surface, fire, combat and music that follows the fight

## Code

| File | Role |
| --- | --- |
| `game.ts`, `main.ts` | Game loop, camera, combat events, story flow, menus |
| `levels.ts`, `trials.ts` | Stages, dialogue, choices, endings, puzzles |
| `player.ts`, `foes.ts`, `ally.ts` | Knight, enemies, bosses, companions |
| `rig.ts`, `cloth.ts` | Character models, animation, capes |
| `world.ts`, `realms.ts`, `nature.ts` | Buildings, terrain, sky, grass, trees |
| `weather.ts`, `fire.ts`, `audio.ts` | Weather, fire, sound |
| `assets.ts`, `materials.ts`, `geo.ts`, `mirror.ts` | Scan loading, surfaces, geometry, wet reflections |
| `view.ts`, `pace.ts`, `fx.ts` | Rendering, frame rate and heat control, particles |

## Art credits

Everything in `public` is CC0 or made for this game.

- Surfaces, skies, mountains, plants and most props: [Poly Haven](https://polyhaven.com). Surfaces: medieval_blocks_03, large_sandstone_blocks_01, monastery_stone_floor, cobblestone_floor_08, medieval_wall_01, old_planks_02, thatch_roof_angled, grey_roof_tiles_02, bark_willow, dirt_floor, burned_ground_01, forrest_ground_01, rock_face_03, sand_03, snow_02, metal_plate_02, caban, brown_leather. Skies: wasteland_clouds, overcast_soil, kloofendal_48d_partly_cloudy, qwantani_sunset, snow_field, kloppenheim_06, kloppenheim_07, qwantani_moonrise, belfast_sunset. Mountains: alps_field, goegap, lago_disola, klippad_sunrise_1. Models: wine_barrel_01, wooden_crate_01, treasure_chest, wooden_bucket_01, wicker_basket_01, wooden_lantern_01, ornate_medieval_mace, large_castle_door, stone_fire_pit, tree_stump_01, dead_tree_trunk_02, cannon_01, quiver_tree_02, kite_shield, rock_moss_set_01, tree_small_02, fir_sapling_medium, searsia_lucida, grass_medium_01, grass_medium_02, flower_heliophila, celandine_01, nettle_plant, wild_rooibos_bush.
- Steel and brass: [ambientCG](https://ambientcg.com) Metal002, Metal055A, Metal008
- Heads: "2 human head basemeshes", [OpenGameArt](https://opengameart.org)
- Sphinx, temple relief and city car: sculpted for this game
- Fonts: Grenze and Grenze Gotisch, SIL Open Font License, in `src/fonts`
