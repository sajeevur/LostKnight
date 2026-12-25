import type { Game } from './game'
import type { Paint } from './geo'
import type { HeadName } from './assets'
import type { Look } from './rig'
import { storeSave } from './save'
import { cage, chill, gates, gather, hold, kindle, mirrors, rescue, waves } from './trials'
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

const folk = (head: HeadName, cloth: number, trim: number, extra: Partial<Look> = {}): Look => ({ kind: 'villager', head, cloth, trim, gown: head === 'woman', ...extra })

const FOLK = {
  elder: folk('elder', 0x6d5a3a, 0x7a3a2a),
  weaver: folk('woman', 0x4a6a5a, 0xc9a25a),
  farmer: folk('man', 0x7a4a3a, 0x4a5a6a),
  smith: folk('man', 0x54483c, 0x8a6a4a, { hair: 0x8a5a32, skin: 0xf2dccb }),
  miller: folk('woman', 0x6a4a5e, 0xd8cbb2, { veil: 0xe8e0d0 }),
  mason: folk('elder', 0x4e5a68, 0x8a7a5a),
  desert: folk('man', 0xd8c8a4, 0x2a6fa8, { hair: 0x241a14, skin: 0xd9ad8c }),
  dancer: folk('woman', 0xc87a4a, 0x2a6fa8, { veil: 0x2a6fa8, skin: 0xe6bfa0 }),
  north: folk('man', 0x3e4c60, 0xb9c0c8, { hair: 0xc09a5c }),
  northwoman: folk('woman', 0x4a5470, 0xb9c0c8, { veil: 0xa8b4c4 }),
  watchman: folk('man', 0x4a4f62, 0x8a4a3a, { hair: 0x7a4a2a }),
  winter: folk('woman', 0x5a4452, 0x9aa0b0, { veil: 0x8a94a8 }),
  rebel: folk('man', 0x2f3a4e, 0xff4f9a, { hair: 0xb8b0c8 }),
  coder: folk('woman', 0x3a3050, 0x37d6ff, { veil: 0x4a5678 }),
}

const FRIENDS = {
  watchman: { kind: 'swordsman', head: 'man', cloth: 0x2f4a6a, trim: 0xb08a4a, hair: 0x7a4a2a },
  builder: { kind: 'swordsman', head: 'man', cloth: 0xd8c8a4, trim: 0x2a6fa8, hair: 0x241a14, skin: 0xd9ad8c, theme: 'gold', weapon: 'spear' },
  traveller: { kind: 'swordsman', head: 'elder', cloth: 0x3e4c60, trim: 0xb9c0c8, theme: 'ice', weapon: 'axe' },
  rebel: { kind: 'swordsman', head: 'man', cloth: 0x2f3a4e, hair: 0xb8b0c8, theme: 'chrome', weapon: 'energy' },
  miller: { kind: 'swordsman', head: 'elder', cloth: 0x6a4a3a, trim: 0x8a6a3a },
} satisfies Record<string, Look>

const powder = (g: Game) =>
  g.prop((b) => {
    for (const [x, y, z] of [[-0.6, 0, 0], [0.6, 0, 0.1], [0, 0, 0.9], [0, 1, 0.3]]) {
      b.lathe(WOOD, [[0.34, 0], [0.42, 0.3], [0.44, 0.5], [0.42, 0.7], [0.34, 1], [0.001, 0.98]], { p: [x, y, z], seg: 22 })
      for (const h of [0.2, 0.78]) b.torus(IRON, 0.41, 0.02, { p: [x, y + h, z], r: [N / 2, 0, 0] })
    }
    b.tube({ hex: 0xd8c49a, mat: 'cloth' }, [[0, 1.9, 0.3], [0.5, 1.2, 1], [0.9, 0.04, 1.5], [1.9, 0.03, 1.9]], 0.02)
  }, -9, -30)

const slab = (g: Game, x: number, z: number, hex = 0x9a98a8, glow = 0x5fe8d6) => {
  g.prop((b) => {
    b.box({ hex, mat: 'stone' }, 2, 2.7, 0.42, { p: [0, 1.35, 0], round: 0.08 })
    b.box({ hex, mat: 'stone' }, 2.7, 0.4, 1.1, { p: [0, 0.2, 0] })
    for (let i = 0; i < 6; i++) b.box({ hex: glow, mat: 'glow' }, 1.2 - (i % 3) * 0.22, 0.045, 0.02, { p: [((i % 3) - 1) * 0.08, 2.2 - i * 0.24, 0.215] })
    b.torus(GOLD, 0.2, 0.03, { p: [0, 0.6, 0.22] })
  }, x, z)
  g.world.solid(x, z, 2.6, 1, 2.6)
}

const leave = async (g: Game, x: number, z: number, r = 2.4) => {
  await g.reach(x, z, r)
  g.controllable = false
  await g.fade(true, true)
}

const enterPortal = async (g: Game, x: number, z: number) => {
  g.openPortal(x, z)
  await g.reach(x, z + 0.6, 1.5)
  g.controllable = false
  g.audio.play('portal')
  await g.fade(true)
}

const boss = async (g: Game, kind: Parameters<Game['summonBoss']>[0], x: number, z: number, lines: [string, string][], hp = 1) => {
  const b = g.summonBoss(kind, x, z, hp)
  await g.wait(0.7)
  await g.say(lines)
  g.hint('boss')
  await g.until(() => !b.alive)
  await g.clearFoes()
  await g.wait(2.6)
}

export const LEVELS: Level[] = [
  {
    name: 'The village at harvest',
    when: 'Medieval kingdom, the first year of the war',
    era: 'past',
    dress(g) {
      g.person(FOLK.elder, 2.6, 24.4, 0.4)
      g.person(FOLK.weaver, -6.4, 24.2, 1.6)
      g.person(FOLK.farmer, 7.2, 27, -1.8)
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
          await waves(g, [[['swordsman', -2, 14], ['swordsman', 4, 12]]])
          g.hint('block')
          await waves(g, [[['swordsman', -6, 6], ['archer', 3, 4], ['swordsman', 3, 8]], [['archer', -4, 4], ['swordsman', 0, 6], ['swordsman', -5, 14], ['swordsman', 5, 12]]])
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
            ['The elder', 'My grandmother kept these crystals. She said time runs thick around them. Take them. And if you can, bring back our people. They were caged at the edge of the village.'],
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
        objective: 'Free the captured villagers',
        at: [0, 27, N],
        sky: ['breeze', 'overcast'],
        async run(g) {
          const cages = [cage(g, -29, 32, FOLK.smith), cage(g, 27, 24, FOLK.miller), cage(g, -26, 8, FOLK.mason)]
          g.spawn([['swordsman', -26, 29], ['archer', -31, 27], ['swordsman', 24, 21], ['swordsman', 26, 28], ['archer', 29, 19], ['swordsman', -23, 11], ['archer', -28, 5], ['swordsman', -24, 5]])
          await rescue(g, cages)
        },
      },
      {
        objective: 'Drive off the raiding party',
        at: [0, 27, N],
        sky: ['overcast', 'rain'],
        async run(g) {
          g.befriend(FRIENDS.miller, -2.4, 25)
          g.hud.bark('The blacksmith', 'You pulled me out of that cage. Let me swing something heavy for you.')
          g.gift('crystal', [[3, 22], [-3, 22]])
          await waves(g, [
            [['swordsman', -4, 8], ['swordsman', 4, 8], ['archer', 0, 3]],
            [['brute', 0, 5], ['swordsman', -6, 10], ['swordsman', 6, 10]],
            [['brute', -3, 4], ['archer', -8, 6], ['archer', 8, 6], ['swordsman', 3, 6]],
          ])
          g.partWays()
          g.gift('heart', [[0, 16]])
        },
      },
      {
        objective: 'Go to the castle gate',
        at: [0, 12, N],
        sky: ['rain'],
        run: (g) => leave(g, 0, -7),
      },
    ],
  },
  {
    name: 'The stolen castle',
    when: 'The same night, in the storm',
    era: 'past',
    phases: [
      {
        objective: 'Break the gate guard',
        at: [0, 8, N],
        sky: ['rain', 'storm'],
        async run(g) {
          g.hint('lock')
          await waves(g, [[['swordsman', -3, -7], ['swordsman', 3, -7], ['archer', -7, -8], ['archer', 7, -8]], [['brute', 0, -8], ['swordsman', -5, -7], ['swordsman', 5, -7]]])
        },
      },
      {
        objective: 'Clear the courtyard',
        at: [0, -5, N],
        sky: ['storm', 'rain'],
        async run(g) {
          g.spawn([['swordsman', -4, -19], ['swordsman', 5, -21], ['archer', -10, -34], ['brute', 0, -30]])
          await g.clearFoes()
          g.gift('heart', [[0, -24]])
          await waves(g, [[['swordsman', -8, -36], ['swordsman', 8, -36], ['archer', -13, -34]], [['brute', 0, -36], ['swordsman', 5, -36], ['archer', 10, -36]]])
          g.gift('heart', [[0, -26]])
        },
      },
      {
        objective: 'Free the prisoners',
        at: [0, -17, N],
        sky: ['rain', 'storm'],
        async run(g) {
          const cages = [cage(g, -13.5, -35, FOLK.farmer), cage(g, 13.5, -35, FOLK.weaver)]
          g.spawn([['swordsman', -10, -32], ['archer', -14, -30], ['swordsman', 10, -32], ['archer', 14, -30]])
          await rescue(g, cages)
        },
      },
      {
        objective: 'Defeat the Captain of Echoes',
        at: [0, -17, N],
        sky: ['storm'],
        run: (g) => boss(g, 'captain', 0, -34, [
          ['The Captain of Echoes', 'I held this yard once. I was twenty. Now I hold it every night, and every night I fall.'],
          ['The knight', 'Then let this be the last night.'],
        ]),
      },
      {
        objective: 'Decide the fate of the castle',
        at: [0, -18, N],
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
    name: 'The avenue of the sun',
    when: 'Ancient civilisation, four thousand years earlier',
    era: 'ancient',
    phases: [
      {
        objective: 'Walk the avenue',
        at: [0, 53, N],
        sky: ['clear', 'breeze'],
        async run(g) {
          await g.wait(0.8)
          await g.say([
            ['The knight', 'Sand. And a sun I do not know. The portal has thrown me back, far past any king I was taught.'],
            ['The knight', 'Rings of gold on every wall. These are the people who built the first gate.'],
          ])
          await g.reach(0, 36, 4)
          await waves(g, [[['spearman', -5, 24], ['spearman', 5, 24]], [['spearman', 0, 22], ['spearman', -9.5, 30], ['priest', 4, 18]]])
        },
      },
      {
        objective: 'Gather the five sun shards',
        at: [0, 30, N],
        sky: ['breeze', 'sandstorm', 'clear'],
        run: (g) => gather(g, [[21, 42], [-21, 36], [22, 10], [-22, 6], [0, 4]], 0xffc648, (i): [ 'spearman' | 'priest' | 'sentinel', number, number][] => {
          const p = g.player.pos
          const s = p.x > 0 ? -1 : 1
          const near = (dx: number, dz: number): [number, number] => [Math.max(-31, Math.min(31, p.x + dx * s)), Math.max(-6, Math.min(52, p.z + dz))]
          return i % 2 ? [['spearman', ...near(5, -5)], ['spearman', ...near(6, 4)], ['priest', ...near(9, 0)]] : i === 4 ? [['sentinel', ...near(5, 6)], ['priest', ...near(-6, 7)]] : [['spearman', ...near(5, 3)], ['spearman', ...near(5, -4)]]
        }),
      },
      {
        objective: 'Free the temple builders',
        at: [0, 26, N],
        sky: ['sandstorm', 'breeze'],
        async run(g) {
          const cages = [cage(g, 18, 39, FOLK.desert), cage(g, -29, 21, FOLK.dancer), cage(g, 24, -1, folk('elder', 0xcbb98e, 0xc25f38, { skin: 0xe0b896 }))]
          g.spawn([['spearman', 16, 36], ['spearman', 21, 36], ['priest', 23, 42], ['spearman', -26, 24], ['priest', -31, 17], ['sentinel', -25, 19], ['spearman', 21, 2], ['spearman', 25, 4], ['priest', 28, 0]])
          await rescue(g, cages)
          await g.say([['The builder', 'We raised the gate to see the stars of other years. Then he came through it, wearing a crown of hours, and asked us to make it wider.']])
        },
      },
      {
        objective: 'Break the guard at the temple gate',
        at: [0, 14, N],
        sky: ['breeze', 'sandstorm'],
        async run(g) {
          await waves(g, [[['sentinel', -4, -2], ['sentinel', 4, -2]], [['priest', -4, -3], ['priest', 4, -3], ['spearman', -2, 0], ['spearman', 2, 0]], [['sentinel', 0, -3], ['spearman', -5, 1], ['spearman', 5, 1], ['priest', 0, -5]]])
          await leave(g, 0, -10.5)
        },
      },
    ],
  },
  {
    name: 'The temple of hours',
    when: 'Where the first gate was made',
    era: 'temple',
    phases: [
      {
        objective: 'Enter the temple',
        at: [0, -10, N],
        sky: ['clear'],
        async run(g) {
          await g.reach(0, -20, 4)
          await waves(g, [[['spearman', -6, -34], ['spearman', 6, -34], ['priest', 0, -39]], [['sentinel', 0, -36], ['priest', -11, -38], ['priest', 11, -38]]])
        },
      },
      {
        objective: 'Turn the mirrors to light the altar',
        at: [0, -18, N],
        sky: ['clear'],
        async run(g) {
          await g.say([['The knight', 'Light falls on the first mirror and goes nowhere. If each one faced the next, it would reach the altar.']])
          g.hint('mirrors')
          await mirrors(g, [['spearman', -5, -26], ['spearman', 5, -26], ['priest', 0, -40]])
        },
      },
      {
        objective: 'Defeat the Sunken Colossus',
        at: [0, -17, N],
        sky: ['clear'],
        async run(g) {
          g.gift('heart', [[-5, -20]])
          g.gift('crystal', [[5, -20]])
          await boss(g, 'colossus', 0, -34, [['The altar', 'The floor shakes. A shape of stone, taller than the doors, gets to its feet and looks for someone to blame.']])
        },
      },
      {
        objective: 'Read the altar',
        at: [0, -24, N],
        sky: ['clear'],
        async run(g) {
          slab(g, 5.6, -40, 0xe8c68e, 0xffc648)
          await g.interact(5.6, -38.4, 'Read the altar stone')
          await g.say([
            ['The altar stone', 'We made a door into time, and learned its one mercy. A moment that has just passed is not yet gone. It can be taken back.'],
            ['The knight', 'It hums in my hand. I can feel the last few seconds, folded up like cloth.'],
          ])
          g.rewinds = true
          g.player.energy = 100
          g.audio.play('boon')
          g.hint('rewind')
          await g.wait(1.5)
          await enterPortal(g, 0, -38)
        },
      },
    ],
  },
  {
    name: 'The frozen pass',
    when: 'Frozen empire, a winter that was never allowed to end',
    era: 'frozen',
    phases: [
      {
        objective: 'Light the next brazier',
        at: [4, 51, N],
        sky: ['snow', 'blizzard'],
        async run(g) {
          await g.wait(0.8)
          await g.say([
            ['The knight', 'Cold enough to stop a heart. Every fire but one is out.'],
            ['The knight', 'I cannot stay long in this wind. I must go from flame to flame.'],
          ])
          chill(g)
          g.hint('cold')
          await kindle(g, 1, [['raider', 8, 38], ['raider', 13, 27], ['hunter', 14, 24]])
        },
      },
      {
        objective: 'Light the brazier by the frozen lake',
        at: [11, 27, -2],
        sky: ['blizzard', 'snow'],
        async run(g) {
          chill(g)
          await kindle(g, 2, [['raider', 2, 22], ['raider', -4, 16], ['hunter', -12, 22], ['wraith', -6, 22]])
        },
      },
      {
        objective: 'Free the snowbound travellers',
        at: [-1, 21, N],
        sky: ['snow', 'blizzard'],
        async run(g) {
          chill(g)
          const cages = [cage(g, 23, 21, FOLK.north), cage(g, -20, 25, FOLK.northwoman)]
          g.spawn([['raider', 20, 23], ['hunter', 25, 25], ['wraith', 21, 18], ['raider', -17, 22], ['hunter', -24, 21], ['raider', -16, 27]])
          await rescue(g, cages)
        },
      },
      {
        objective: 'Cross the second ridge',
        at: [-1, 21, N],
        sky: ['blizzard'],
        async run(g) {
          chill(g)
          await kindle(g, 3, [['raider', -9, 14], ['raider', -13, 5], ['wraith', -7, 4], ['hunter', -18, 4]])
        },
      },
      {
        objective: 'Reach the palace doors',
        at: [-10, 5, 2.4],
        sky: ['blizzard', 'snow'],
        async run(g) {
          chill(g)
          await kindle(g, 4, [['raider', -3, -3], ['raider', 3, -3], ['hunter', -8, -7], ['hunter', 8, -7]])
          await waves(g, [[['wraith', -5, -6], ['wraith', 5, -6], ['raider', 0, 2]], [['raider', -6, 0], ['raider', 6, 0], ['hunter', 0, 6], ['wraith', 0, -8]]])
          await leave(g, 0, -10.5)
        },
      },
    ],
  },
  {
    name: 'The winter court',
    when: 'Inside the palace of ice',
    era: 'palace',
    phases: [
      {
        objective: 'Fight through the hall',
        at: [0, -9.5, N],
        sky: ['snow'],
        async run(g) {
          await g.reach(0, -19, 4)
          await waves(g, [[['raider', -6, -32], ['raider', 6, -32], ['hunter', 0, -39]], [['wraith', -7, -28], ['wraith', 7, -28], ['raider', 0, -36]], [['raider', -6, -36], ['raider', 6, -36], ['hunter', -12, -38], ['hunter', 12, -38], ['wraith', 0, -30]]])
          g.gift('heart', [[0, -24]])
        },
      },
      {
        objective: 'Free the Regent’s prisoners',
        at: [0, -17, N],
        sky: ['snow'],
        async run(g) {
          const cages = [cage(g, -13.5, -40, FOLK.north), cage(g, 13.5, -40, FOLK.northwoman), cage(g, 13.5, -18, folk('elder', 0x4a5670, 0xb9c0c8))]
          g.spawn([['raider', -10, -37], ['wraith', -13, -34], ['raider', 10, -37], ['hunter', 13, -33], ['wraith', 10, -21]])
          await rescue(g, cages)
        },
      },
      {
        objective: 'Defeat the Winter Regent',
        at: [0, -17, N],
        sky: ['snow'],
        async run(g) {
          g.gift('crystal', [[-4, -19], [4, -19]])
          await boss(g, 'regent', 0, -36, [
            ['The Winter Regent', 'He promised me one more winter with my daughter. I have had nine hundred. She has not moved in any of them.'],
            ['The knight', 'Then you know what he is. Let the snow melt.'],
          ])
          await g.say([['The Winter Regent', 'Is that water I hear? Is that the river?']])
        },
      },
      {
        objective: 'Step through the time portal',
        at: [0, -24, N],
        sky: ['clear'],
        run: (g) => enterPortal(g, 0, -38),
      },
    ],
  },
  {
    name: 'The village in winter',
    when: 'The same road, three hundred years after the harvest',
    era: 'future',
    dress(g) {
      if (g.save.castle === 'stood') {
        g.person(FOLK.watchman, 2.6, 24.4, 0.4)
        g.person(FOLK.winter, -5.6, 24.4, 1)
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
            ['The knight', 'I know this road. Three hundred winters older, and still at war.'],
            ['The knight', fallen ? 'No castle on the hill. I did that. And no lamps in the windows.' : 'The castle still stands, taller than I left it. Red fire in every window.'],
          ])
          await g.reach(0, 38, 5)
          await waves(g, fallen
            ? [[['swordsman', -3, 16], ['wraith', 5, 14], ['archer', 5, 8]], [['raider', -4, 10], ['swordsman', 4, 10], ['hunter', 0, 4]]]
            : [[['swordsman', -3, 14], ['swordsman', 4, 12], ['archer', 0, 6], ['wraith', 6, 14]], [['brute', 0, 6], ['raider', -5, 10], ['hunter', 6, 6]], [['brute', -4, 5], ['brute', 4, 5], ['archer', 0, 2]]])
        },
      },
      {
        objective: 'Look for anyone left',
        at: [0, 30, N],
        sky: ['snow', 'fog'],
        async run(g) {
          if (g.save.castle === 'stood') {
            await g.interact(2.6, 25.4, 'Speak')
            await g.say([
              ['The watchman', 'You are the one in the old story. The knight who had the powder in his hand, and left the walls standing.'],
              ['The watchman', 'Nine generations sheltered there before the Warden came back for it. Our armoury is still inside. It was always meant for you.'],
              ['The watchman', 'They took my brothers this morning. They are caged beyond the houses.'],
            ])
          } else await g.say([['The knight', 'Tracks in the snow. Small ones. Someone is still alive out here.']])
          const cages = [cage(g, 27, 27, FOLK.smith), cage(g, -27, 8, FOLK.miller)]
          g.spawn([['raider', 24, 24], ['wraith', 28, 22], ['hunter', 30, 27], ['swordsman', -24, 10], ['raider', -24, 5], ['archer', -29, 4]])
          await rescue(g, cages)
        },
      },
      {
        objective: 'Read the stone',
        at: [0, 16, N],
        sky: ['snow'],
        async run(g) {
          await g.interact(-3.6, 10.8, 'Read the stone')
          await g.say([
            ['Carved stone', 'The Warden was a soldier once. He stepped through the first portal to undo a battle he had lost.'],
            ['Carved stone', 'He undid it. Then he lost the next. He has kept the war burning ever since, because a war that never ends is a war he never loses.'],
          ])
          await waves(g, [[['wraith', -4, 2], ['wraith', 4, 2], ['raider', 0, 0]]])
          await leave(g, 0, -5.5)
        },
      },
    ],
  },
  {
    name: 'What the castle became',
    when: 'Your choice, three hundred years on',
    era: 'future',
    phases: [
      {
        objective: 'Enter the castle grounds',
        at: [0, 6, N],
        sky: ['snow', 'blizzard'],
        async run(g) {
          if (g.save.castle === 'fallen') {
            g.gift('crystal', [[-2, -4], [2, -6]])
            await g.say([['The knight', 'Rubble and snow. The Warden has no stronghold here, but the hungry hours still gather.']])
            await waves(g, [[['swordsman', -4, -18], ['raider', 4, -20], ['archer', 0, -30]], [['wraith', -6, -26], ['wraith', 6, -26], ['hunter', 0, -34]]])
          } else {
            g.befriend(FRIENDS.watchman, 2.4, 7)
            g.hud.bark('The watchman', 'Nine generations of us have waited to walk through that gate. I am coming with you.')
            await waves(g, [[['brute', -4, -20], ['swordsman', 4, -18], ['archer', 0, -30]], [['raider', -8, -26], ['raider', 8, -26], ['archer', -10, -36], ['archer', 10, -36]], [['brute', 3, -33], ['brute', -3, -33], ['wraith', 0, -28]]])
          }
        },
      },
      {
        objective: 'Search the courtyard',
        at: [0, -16, N],
        sky: ['blizzard', 'snow'],
        async run(g) {
          if (g.save.castle === 'fallen') {
            await gather(g, [[-12, -22], [12, -26], [-11, -36], [12, -38]], 0x7ff0e0, (i) => (i % 2 ? [['raider', 0, -24], ['wraith', 4, -32]] : [['swordsman', 0, -30], ['hunter', -2, -20]]))
            await g.say([['The knight', 'Hour crystals, buried when the towers fell. The ruin has kept them for me.']])
            return
          }
          if (!g.allies.length) g.befriend(FRIENDS.watchman, 2.4, -14)
          if (g.save.gear) {
            await waves(g, [[['brute', -6, -20], ['brute', 6, -20], ['swordsman', 0, -18], ['archer', 0, -15]]])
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
          await waves(g, [[['brute', -6, -20], ['brute', 6, -20], ['swordsman', 0, -18], ['archer', 0, -15]]])
        },
      },
      {
        objective: 'Defeat what the Warden left behind',
        at: [0, -18, N],
        sky: ['blizzard', 'snow'],
        async run(g) {
          const fallen = g.save.castle === 'fallen'
          if (!fallen && !g.allies.length) g.befriend(FRIENDS.watchman, 2.4, -15)
          g.gift('heart', [[-4, -20], [4, -20]])
          await boss(g, fallen ? 'regent' : 'captain', 0, -34, fallen
            ? [['A cold voice', 'You melted my winter, knight. I found another one, and I came here to wait for you.'], ['The knight', 'Then we finish it in the snow.']]
            : [['The Captain of Echoes', 'Three hundred years I have kept this gate for him. I remember your sword.'], ['The knight', 'And I remember that you asked for rest.']], fallen ? 0.7 : 1.05)
          g.partWays()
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
    name: 'The city that never sleeps',
    when: 'Future city, where machines fight the war',
    era: 'city',
    phases: [
      {
        objective: 'Move down the street',
        at: [0, 53, N],
        sky: ['rain', 'overcast'],
        async run(g) {
          await g.wait(0.8)
          await g.say([
            ['The knight', 'Towers of glass, and rain that shines. There is no one in the windows.'],
            ['The knight', 'He does not need soldiers here. He has taught the war to run by itself.'],
          ])
          await g.reach(0, 45, 4)
          await waves(g, [[['trooper', -4, 32], ['trooper', 4, 32]], [['drone', -5, 30], ['drone', 5, 30], ['trooper', 0, 28]]])
        },
      },
      {
        objective: 'Power down the east relay',
        at: [0, 34, N],
        sky: ['rain', 'storm'],
        run: (g) => hold(g, 27, 31, 5, 26, [[['trooper', 14, 30], ['trooper', 14, 33]], [['drone', 30, 44], ['drone', 30, 18]], [['trooper', 13, 31], ['mech', 15, 32]]], 'Relay'),
      },
      {
        objective: 'Power down the west relay',
        at: [0, 32, N],
        sky: ['storm', 'rain'],
        run: (g) => hold(g, -27, 31, 5, 30, [[['drone', -30, 44], ['trooper', -14, 32]], [['mech', -14, 31], ['drone', -30, 18]], [['trooper', -13, 30], ['trooper', -13, 33], ['drone', -20, 34]]], 'Relay'),
      },
      {
        objective: 'Pass the light barriers',
        at: [0, 30, N],
        sky: ['rain'],
        async run(g) {
          g.player.energy = 100
          await gates(g, [23, 17.5, 12], [0, 7])
        },
      },
      {
        objective: 'Free the people of the city',
        at: [0, 7, N],
        sky: ['rain', 'overcast'],
        async run(g) {
          const cages = [cage(g, 27, 5, FOLK.rebel), cage(g, -27, 5, FOLK.coder)]
          g.spawn([['trooper', 22, 4], ['trooper', 24, 8], ['drone', 28, 9], ['trooper', -22, 4], ['mech', -23, 7], ['drone', -28, 9]])
          await rescue(g, cages)
          await g.say([['The rebel', 'We heard there was a man in metal walking the old streets with a sword. We thought it was a story to make children sleep. The Overseer is inside the tower.']])
        },
      },
      {
        objective: 'Break into the tower',
        at: [0, 4, N],
        sky: ['storm'],
        async run(g) {
          g.befriend(FRIENDS.rebel, 2.6, 6)
          g.hud.bark('The rebel', 'I am done hiding in basements. Show me how the sword works.')
          await waves(g, [[['mech', 0, -7], ['drone', -5, -6], ['drone', 5, -6]], [['trooper', -5, -6], ['trooper', 5, -6], ['trooper', 0, -8], ['drone', 0, 12]]])
          await leave(g, 0, -10.5)
        },
      },
    ],
  },
  {
    name: 'The clock tower',
    when: 'The machine that keeps the war on time',
    era: 'spire',
    phases: [
      {
        objective: 'Fight into the engine hall',
        at: [0, -9.5, N],
        sky: ['overcast'],
        async run(g) {
          await g.reach(0, -19, 4)
          await waves(g, [[['trooper', -6, -32], ['trooper', 6, -32], ['drone', 0, -36]], [['mech', 0, -34], ['drone', -10, -30], ['drone', 10, -30]]])
        },
      },
      {
        objective: 'Stop the engine',
        at: [0, -18, N],
        sky: ['storm'],
        run: (g) => hold(g, 0, -28, 5.5, 36, [[['trooper', -13, -18], ['trooper', 13, -18]], [['drone', -13, -40], ['drone', 13, -40], ['trooper', 0, -42]], [['mech', -12, -30], ['trooper', 12, -30]], [['mech', 12, -40], ['drone', -12, -18], ['drone', 12, -18]]], 'Engine', 0xff4f9a),
      },
      {
        objective: 'Defeat the Overseer',
        at: [0, -17, N],
        sky: ['storm'],
        async run(g) {
          g.gift('heart', [[-4, -19]])
          g.gift('crystal', [[4, -19]])
          await boss(g, 'overseer', 0, -36, [
            ['The Overseer', 'Knight. Obsolete. Steel plate, one blade, no network. Probability of victory: zero.'],
            ['The knight', 'You have never met a stubborn man, have you?'],
          ])
        },
      },
      {
        objective: 'Step through the time portal',
        at: [0, -24, N],
        sky: ['clear'],
        run: (g) => enterPortal(g, 0, -38),
      },
    ],
  },
  {
    name: 'The field of all wars',
    when: 'Where every century has been fighting at once',
    era: 'field',
    phases: [
      {
        objective: 'Cross the field',
        at: [0, 52, N],
        sky: ['ash', 'overcast'],
        async run(g) {
          await g.wait(0.8)
          await g.say([
            ['The knight', 'Columns. Ice. Broken towers of glass. Every war I walked through has washed up here.'],
            ['The knight', 'He is close. This is where he keeps them all.'],
          ])
          await waves(g, [[['swordsman', -4, 34], ['spearman', 4, 34], ['archer', 0, 28]], [['raider', -6, 32], ['trooper', 6, 32], ['priest', 0, 26]], [['brute', -4, 28], ['sentinel', 4, 28], ['hunter', 0, 24]]])
        },
      },
      {
        objective: 'Raise the banner on the west ridge',
        at: [0, 34, N],
        sky: ['ashstorm', 'ash'],
        run: (g) => hold(g, -16, 33, 5, 26, [[['spearman', -20, 24], ['raider', -6, 30]], [['wraith', -18, 44], ['priest', -5, 24], ['trooper', -8, 40]], [['sentinel', -14, 22], ['hunter', -10, 46]]], 'Banner', 0xffb648),
      },
      {
        objective: 'Raise the banner in the east',
        at: [0, 26, N],
        sky: ['storm', 'ash'],
        run: (g) => hold(g, 25, 10, 5.5, 30, [[['trooper', 12, 12], ['drone', 30, 22]], [['mech', 14, 4], ['wraith', 26, 0]], [['raider', 13, 14], ['spearman', 30, 0], ['priest', 14, 20]]], 'Banner', 0xffb648),
      },
      {
        objective: 'Defeat the generals',
        at: [0, 10, N],
        sky: ['ashstorm'],
        async run(g) {
          g.gift('heart', [[-3, 6]])
          g.gift('crystal', [[3, 6], [0, 8]])
          await boss(g, 'captain', 0, -14, [['The Captain of Echoes', 'You again. I told you. Every night.']], 0.75)
          g.gift('heart', [[-3, 0]])
          await boss(g, 'colossus', 0, -20, [['The knight', 'And you. Stone does not learn either.']], 0.62)
        },
      },
      {
        objective: 'Hold the line',
        at: [0, 0, N],
        sky: ['ash', 'ashstorm'],
        async run(g) {
          g.audio.play('cheer')
          g.befriend(FRIENDS.builder, -3, 3)
          g.befriend(FRIENDS.traveller, 3, 3)
          g.befriend(FRIENDS.rebel, 0, 5)
          await g.say([
            ['The builder', 'We raised that first gate. We will stand in front of the last one.'],
            ['The traveller', 'You lit a fire for us in the snow. It is our turn to keep you warm.'],
            ['The rebel', g.save.rescued > 5 ? `There are ${g.save.rescued} of us behind you, from four different centuries. Nobody fights alone today.` : 'Four different centuries, one side. Nobody fights alone today.'],
          ])
          g.gift('heart', [[-4, 4], [4, 4], [0, 6]])
          await waves(g, [
            [['trooper', -8, -20], ['raider', 8, -20], ['spearman', 0, -24], ['archer', -12, -26]],
            [['mech', 0, -24], ['wraith', -8, -14], ['wraith', 8, -14], ['drone', 0, -10]],
            [['sentinel', -6, -24], ['brute', 6, -24], ['hunter', -14, -22], ['priest', 14, -22], ['trooper', 0, -18]],
            [['mech', -5, -22], ['mech', 5, -22], ['wraith', 0, -14], ['drone', -8, -12], ['drone', 8, -12]],
          ])
          g.partWays()
        },
      },
      {
        objective: 'Step through the last portal',
        at: [0, -20, N],
        sky: ['ash'],
        run: (g) => enterPortal(g, 0, -40),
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
          await g.wait(0.8)
          await g.say([
            ['The Time Warden', 'A knight who will not stay in his own century. I was one of those.'],
            ['The Time Warden', fallen ? 'You burned my castle before I could fill it. No matter. I have a few hours left to spend on you.' : 'You left me a fine castle. I raised a fine army in it. Meet them.'],
          ])
          await waves(g, fallen
            ? [[['swordsman', -6, -4], ['raider', 6, -4], ['archer', 0, -12]], [['trooper', -7, -6], ['wraith', 7, -6]]]
            : [[['swordsman', -7, -2], ['swordsman', 7, -2], ['brute', 0, -7], ['archer', -10, -10]], [['trooper', -7, -6], ['raider', 7, -6], ['wraith', 0, -10]], [['mech', 0, -8], ['sentinel', -8, -8], ['hunter', 10, -10]]])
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
          g.weather.strike(0.1)
          await boss(g, 'warden', 0, -9, [
            ['The knight', 'The war is over. It was over the day you should have lost it.'],
            ['The Time Warden', 'Nothing is over. I have seen to that.'],
          ], g.save.castle === 'fallen' ? 0.85 : 1)
          await g.wait(1)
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
