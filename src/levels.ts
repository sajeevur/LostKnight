import type { Game } from './game'
import type { Paint } from './geo'
import { storeSave } from './save'
import type { Sky } from './weather'
import type { Era } from './world'

interface Phase {
  objective: string
  at: [number, number, number]
  sky: Sky[]
  run(g: Game): Promise<void>
}

interface Level {
  name: string
  when: string
  era: Era
  phases: Phase[]
  dress?(g: Game): void
}

const N = Math.PI
const WOOD: Paint = { hex: 0x8a6240, mat: 'wood' }
const IRON: Paint = { hex: 0x74747c, mat: 'steel' }
const GOLD: Paint = { hex: 0xe9ae4c, mat: 'brass' }

const powder = (g: Game) =>
  g.prop((b) => {
    for (const [x, y, z] of [[-0.6, 0, 0], [0.6, 0, 0.1], [0, 0, 0.9], [0, 1, 0.3]]) {
      b.lathe(WOOD, [[0.34, 0], [0.42, 0.3], [0.44, 0.5], [0.42, 0.7], [0.34, 1], [0.001, 0.98]], { p: [x, y, z], seg: 22 })
      for (const h of [0.2, 0.78]) b.torus(IRON, 0.41, 0.02, { p: [x, y + h, z], r: [N / 2, 0, 0] })
    }
    b.tube({ hex: 0xd8c49a, mat: 'cloth' }, [[0, 1.9, 0.3], [0.5, 1.2, 1], [0.9, 0.04, 1.5], [1.9, 0.03, 1.9]], 0.02)
  }, -9, -30)

const slab = (g: Game, x: number, z: number) =>
  g.prop((b) => {
    b.box({ hex: 0x9a98a8, mat: 'stone' }, 2, 2.7, 0.42, { p: [0, 1.35, 0], round: 0.08 })
    b.box({ hex: 0x9a98a8, mat: 'stone' }, 2.7, 0.4, 1.1, { p: [0, 0.2, 0] })
    for (let i = 0; i < 6; i++) b.box({ hex: 0x5fe8d6, mat: 'glow' }, 1.2 - (i % 3) * 0.22, 0.045, 0.02, { p: [((i % 3) - 1) * 0.08, 2.2 - i * 0.24, 0.215] })
    b.torus(GOLD, 0.2, 0.03, { p: [0, 0.6, 0.22] })
  }, x, z)

const enterPortal = async (g: Game, x: number, z: number) => {
  g.openPortal(x, z)
  await g.reach(x, z + 0.6, 1.5)
  g.controllable = false
  g.audio.play('portal')
  await g.fade(true)
}

export const LEVELS: Level[] = [
  {
    name: 'The village at harvest',
    when: 'Medieval kingdom, the first year of the war',
    era: 'past',
    dress(g) {
      g.person({ kind: 'villager', cloth: 0x6d5a3a, trim: 0x7a3a2a, head: 'elder' }, 2.6, 24.4, 0.4)
      g.person({ kind: 'villager', cloth: 0x4a6a5a, trim: 0xc9a25a, gown: true, head: 'woman' }, -6.4, 24.2, 1.6)
      g.person({ kind: 'villager', cloth: 0x7a4a3a, trim: 0x4a5a6a, head: 'man' }, 7.2, 27, -1.8)
    },
    phases: [
      {
        objective: 'Follow the road to the village',
        at: [0, 52, N],
        sky: ['clear', 'breeze'],
        async run(g) {
          await g.wait(0.8)
          await g.say([
            ['The knight', 'The portal took me from the siege and dropped me here. The same hills. The same castle. But the walls are whole.'],
            ['The knight', 'This is the first year of the war. I was not yet born.'],
          ])
          g.hint('move')
          await g.reach(0, 34, 5)
        },
      },
      {
        objective: 'Defend the village',
        at: [0, 36, N],
        sky: ['breeze', 'overcast'],
        async run(g) {
          g.hint('attack')
          g.spawn([['swordsman', -2, 14], ['swordsman', 4, 12]], true)
          await g.until(() => g.foes.filter((f) => f.alive).length < 2)
          g.hint('block')
          g.spawn([['swordsman', -6, 6], ['archer', 3, 4]], true)
          await g.clearFoes()
        },
      },
      {
        objective: 'Speak with the village elder',
        at: [0, 30, N],
        sky: ['overcast', 'breeze'],
        async run(g) {
          await g.interact(2.6, 25.4, 'Speak')
          await g.say([
            ['The elder', 'They broke like glass when you struck them. Those were no men, sir. Echoes, called out of some other hour.'],
            ['The elder', 'A figure crowned with clock hands took our castle a week ago. The Time Warden, he calls himself. Soldiers have poured out of it since.'],
            ['The elder', 'My grandmother kept these crystals. She said time runs thick around them. Take them.'],
          ])
          g.powers = true
          g.player.energy = 100
          g.audio.play('crystal')
          g.gift('crystal', [[1, 23], [-1.5, 24]])
          await g.wait(0.6)
          g.hint('powers')
        },
      },
      {
        objective: 'Take back the castle courtyard',
        at: [0, 6, N],
        sky: ['rain', 'storm', 'rain'],
        async run(g) {
          g.spawn([['swordsman', -4, -19], ['swordsman', 5, -21], ['archer', -10, -34], ['archer', 10, -34], ['brute', 0, -30]])
          g.hint('lock')
          await g.clearFoes()
        },
      },
      {
        objective: 'Decide the fate of the castle',
        at: [0, -16, N],
        sky: ['storm'],
        async run(g) {
          powder(g)
          await g.interact(-8, -28.2, 'Examine the powder store')
          const pick = await g.choose('The powder store', 'There is enough here to bring the castle down. Without it the Warden loses his stronghold, and the village loses its only shelter. Whatever you do now has already happened, centuries on.', [
            { id: 'fallen', label: 'Destroy the castle', note: 'The Warden cannot garrison a ruin. Neither can the villagers hide in one.' },
            { id: 'stood', label: 'Spare the castle', note: 'The village keeps its walls and its armoury. So might the Warden.' },
          ])
          g.save.castle = pick as 'fallen' | 'stood'
          storeSave(g.save)
          if (pick === 'fallen') await g.collapseCastle()
          else await g.say([['The knight', 'Let it stand. Someone will need these walls.']])
        },
      },
      {
        objective: 'Step through the time portal',
        at: [0, 6, N],
        sky: ['rain', 'overcast'],
        run: (g) => enterPortal(g, 0, g.player.pos.z < -10 ? -25 : -5),
      },
    ],
  },
  {
    name: 'The village in winter',
    when: 'The same road, three hundred years later',
    era: 'future',
    dress(g) {
      if (g.save.castle === 'stood') {
        g.person({ kind: 'villager', cloth: 0x4a4f62, trim: 0x8a4a3a, head: 'man', hair: 0x7a4a2a }, 2.6, 24.4, 0.4)
        g.person({ kind: 'villager', cloth: 0x5a4452, trim: 0x9aa0b0, gown: true, head: 'woman', veil: 0x8a94a8 }, -5.6, 24.4, 1)
      }
      slab(g, -3.6, 9)
    },
    phases: [
      {
        objective: 'Find out what became of the village',
        at: [0, 52, N],
        sky: ['fog', 'snow'],
        async run(g) {
          const fallen = g.save.castle === 'fallen'
          await g.wait(0.8)
          await g.say([
            ['The knight', 'The same road. Three hundred winters older, and still at war.'],
            ['The knight', fallen ? 'No castle on the hill. I did that. And no lamps in the windows.' : 'The castle still stands, taller than I left it. Red fire in every window.'],
          ])
          g.spawn(fallen ? [['swordsman', -3, 16], ['archer', 5, 12]] : [['swordsman', -3, 14], ['swordsman', 4, 12], ['archer', 0, 6]])
          await g.clearFoes()
          if (!fallen) {
            await g.interact(2.6, 25.4, 'Speak')
            await g.say([
              ['The watchman', 'You are the one in the old story. The knight who had the powder in his hand, and left the walls standing.'],
              ['The watchman', 'Nine generations sheltered there before the Warden came back for it. Our armoury is still inside. It was always meant for you.'],
            ])
          }
          await g.interact(-3.6, 10.6, 'Read the stone')
          await g.say([
            ['Carved stone', 'The Warden was a soldier once. He stepped through the first portal to undo a battle he had lost.'],
            ['Carved stone', 'He undid it. Then he lost the next. He has kept the war burning ever since, because a war that never ends is a war he never loses.'],
          ])
        },
      },
      {
        objective: 'Reach the castle',
        at: [0, 6, N],
        sky: ['snow', 'blizzard', 'snow'],
        async run(g) {
          if (g.save.castle === 'fallen') {
            g.gift('crystal', [[-2, -4], [2, -6]])
            g.spawn([['swordsman', -4, -18], ['swordsman', 4, -20], ['archer', 0, -30]])
          } else {
            g.spawn([['brute', -4, -20], ['swordsman', 4, -18], ['swordsman', -8, -26], ['archer', -10, -36], ['archer', 10, -36], ['brute', 3, -33]])
          }
          await g.clearFoes()
        },
      },
      {
        objective: 'Search the courtyard',
        at: [0, -16, N],
        sky: ['blizzard', 'snow'],
        async run(g) {
          if (g.save.castle === 'fallen') {
            await g.say([['The knight', 'Nothing left to guard, so no one left to guard it. The ruin has opened a straight road to the portal.']])
            return
          }
          const chest = g.prop((b) => {
            b.box(WOOD, 1.7, 0.75, 1, { p: [0, 0.4, 0] })
            b.cyl(WOOD, 0.5, 0.5, 1.7, 20, { p: [0, 0.78, 0], r: [0, 0, N / 2] })
            for (const x of [-0.7, 0, 0.7]) b.torus(GOLD, 0.51, 0.035, { p: [x, 0.78, 0], r: [0, N / 2, 0] }).box(GOLD, 0.09, 0.76, 1.04, { p: [x, 0.4, 0] })
            b.box(GOLD, 0.3, 0.32, 0.1, { p: [0, 0.76, 0.52] })
            b.ball({ hex: 0xffc766, mat: 'glow' }, 0.05, { p: [0, 0.76, 0.58] })
          }, 8, -33, -0.5)
          await g.interact(7.2, -31.4, 'Open the armoury chest')
          g.audio.play('chest')
          g.fx.emit(8, 1, -33, 60, 0xffd27a, { speed: 4, up: 3, size: 0.05, life: 1.2 })
          chest.position.y -= 0.12
          g.save.gear = true
          storeSave(g.save)
          g.regear()
          await g.wait(1.1)
          await g.say([['The knight', 'A blade that holds the dawn, and plate to match. Three hundred years they kept it bright.']])
          g.hud.toast('Dawnblade and royal plate', 'Your attacks hit harder and you take less damage')
        },
      },
      {
        objective: 'Step through the time portal',
        at: [0, -18, N],
        sky: ['snow'],
        run: (g) => enterPortal(g, 0, g.save.castle === 'fallen' ? -28 : -34),
      },
    ],
  },
  {
    name: 'The last hour',
    when: 'Outside of time, where the war is kept',
    era: 'final',
    phases: [
      {
        objective: 'Break the Warden’s guard',
        at: [0, 17, N],
        sky: ['ash', 'ashstorm'],
        async run(g) {
          const fallen = g.save.castle === 'fallen'
          g.powers = true
          await g.wait(0.8)
          await g.say([
            ['The Time Warden', 'A knight who will not stay in his own century. I was one of those.'],
            ['The Time Warden', fallen ? 'You burned my castle before I could fill it. No matter. I have a few hours left to spend on you.' : 'You left me a fine castle. I raised a fine army in it. Meet them.'],
          ])
          g.spawn(fallen ? [['swordsman', -6, -4], ['archer', 6, -8]] : [['swordsman', -7, -2], ['swordsman', 7, -2], ['brute', 0, -7], ['archer', -10, -10]], true)
          await g.clearFoes()
          g.gift('heart', [[-3, 4]])
          g.gift('crystal', [[3, 4], [0, 6]])
          await g.wait(2.5)
        },
      },
      {
        objective: 'Defeat the Time Warden',
        at: [0, 14, N],
        sky: ['ashstorm'],
        async run(g) {
          const boss = g.summonBoss(g.save.castle === 'fallen' ? 0.85 : 1)
          await g.wait(0.7)
          await g.say([
            ['The knight', 'The war is over. It was over the day you should have lost it.'],
            ['The Time Warden', 'Nothing is over. I have seen to that.'],
          ])
          g.hint('boss')
          await g.until(() => !boss.alive)
          await g.wait(3.6)
          await g.say([
            ['The Time Warden', 'It is so quiet. I had forgotten that it could be quiet.'],
            ['The knight', 'Rest, soldier.'],
          ])
        },
      },
      {
        objective: 'Choose what happens to the last portal',
        at: [0, 8, N],
        sky: ['ash'],
        async run(g) {
          g.openPortal(0, -12)
          await g.interact(0, -9.6, 'Approach the last portal')
          const pick = await g.choose('The last portal', 'Through it you can see your own gate, your own road, your own evening. While the portal stands, someone can always do what the Warden did.', [
            { id: 'home', label: 'Go home', note: 'Step through. Leave the door standing behind you.' },
            { id: 'destroy', label: 'Destroy the portal', note: 'End it for good. Stay wherever time puts you.' },
          ])
          g.controllable = false
          if (pick === 'destroy') {
            g.world.portal!.target = 0
            g.fx.emit(0, 2.4, -12, 140, 0x7ff0e0, { speed: 9, size: 0.09, life: 1.8, spread: 3, gravity: 2 })
            g.fx.shake = 1
            g.audio.play('collapse')
            g.weather.strike(0.05)
            await g.wait(2)
          } else g.audio.play('portal')
          await g.fade(true)
          g.finish(`${pick}-${g.save.castle}`)
        },
      },
    ],
  },
]

export const ENDINGS: Record<string, { title: string; text: string[] }> = {
  'home-stood': {
    title: 'The road home',
    text: [
      'You step out at your own gate. The castle on the hill is flying a flag you have never seen, and it is not a flag of war.',
      'Nine generations grew up behind the walls you spared. One of them taught your grandmother to read.',
      'Some nights the portal still hums under the hill. You keep a watch on it. You know what it can do to a man who hates to lose.',
    ],
  },
  'home-fallen': {
    title: 'A quiet hill',
    text: [
      'You step out at your own gate. There is no castle on the hill, only grass and a few old stones that children climb on.',
      'Nobody remembers a village on that road. You do. You plant an orchard where the well used to be.',
      'The portal still stands. So do you, most evenings, between it and everyone else.',
    ],
  },
  'destroy-stood': {
    title: 'The knight who stayed',
    text: [
      'The last portal breaks, and time closes over it like water. When you wake there is snow on your cloak, and someone is holding a lantern.',
      'It is the watchman. He says the bells rang on their own at midnight, and every echo on the walls turned to light.',
      'You never see your own century again. They give you a room in the castle you once chose to leave standing.',
    ],
  },
  'destroy-fallen': {
    title: 'The first day',
    text: [
      'The last portal breaks, and time closes over it like water. When you wake, the village is empty and the war is gone.',
      'There is no castle to rule from and no gate to other years. There is only a road, and a well that still draws clean water.',
      'By spring there is smoke in one chimney. By summer, three.',
    ],
  },
}
