import { BATTLE_AUDIO, BATTLE_ONLY_CARDS, CARDS } from './catalog.generated'
import type { CardDefinition, EncounterDefinition, EnemyAction, EnemyDefinition } from '../game/types'

const cardById = new Map([...CARDS, ...BATTLE_ONLY_CARDS].map((card) => [card.id, card]))

export const getCard = (id: string): CardDefinition => {
  const card = cardById.get(id)
  if (!card) throw new Error(`Unknown card: ${id}`)
  return card
}

export const STARTING_DECK = [
  ...Array.from({ length: 3 }, () => 'dagger'),
  ...Array.from({ length: 3 }, () => 'defend'),
  ...Array.from({ length: 3 }, () => 'anasyrma'),
  'exploit',
]

export const REFERENCE_ENCOUNTER: EncounterDefinition = {
  id: 'chapter1-battle-01',
  name: 'ウェイワードと傭兵',
  chapter: '第1章 · 戦闘 01',
  description: 'ウェイワードと傭兵を相手に、複数の敵がいる場面でカードを試せます。',
  dialogue: [
    { turn: 1, lines: [{ speaker: 'ウェイワード', text: 'この短刀には「略奪」の魔印がある。刃が当たれば、金まで奪われるぞ。' }] },
    { turn: 4, lines: [{ speaker: '傭兵', text: '先に行ってください。ここは俺が引き受けます。' }] },
  ],
  background: '/assets/game/arts/map/113167908_p0.png',
  enemies: [
    {
      id: 'wayward',
      initialTraits: { plunder: 20 },
      name: 'ウェイワード',
      hp: 36,
      maxLust: 60,
      image: '/assets/game/arts/enemy/wayward.png',
      position: 366 / 1920,
      layout: { centerY: 511, width: 293, height: 720, spriteX: -13.5, spriteY: 1, intentY: 64, statsY: 602 },
      actions: [
        { kind: 'damage', value: 11, label: '攻撃', trait: 'gold', sound: BATTLE_AUDIO.waywardAttack.src },
        { kind: 'damage', value: 18, label: '強攻撃', trait: 'gold', sound: BATTLE_AUDIO.waywardAttack.src },
        { kind: 'damage', value: 11, label: '攻撃', trait: 'gold', sound: BATTLE_AUDIO.waywardAttack.src },
        { kind: 'escape', value: 0, label: '逃走' },
      ],
    },
    {
      id: 'mercenary',
      name: '傭兵',
      hp: 60,
      maxLust: 80,
      image: '/assets/game/arts/enemy/mercenary.png',
      position: 778 / 1920,
      layout: { centerY: 469.5, width: 372, height: 755, spriteX: 7, spriteY: -7.5, intentY: 14, statsY: 606 },
      actions: [
        { kind: 'damage', value: 11, label: '攻撃', sound: BATTLE_AUDIO.mercenaryAttack.src, soundAtWindup: true },
        { kind: 'lust', value: 10, label: '誘惑', sound: BATTLE_AUDIO.mercenaryLust.src },
        { kind: 'block', value: 5, label: '全体防御', guardAllies: true, sound: BATTLE_AUDIO.mercenaryGuard.src },
      ],
    },
  ],
}

function caveFormation(
  kind: 'bat' | 'flying_fish',
  positions: ReadonlyArray<readonly [number, number]>,
): EnemyDefinition[] {
  const bat = kind === 'bat'
  return positions.map(([x, y], index) => ({
    id: kind,
    name: bat ? 'コウモリ' : 'トビウオ',
    hp: bat ? 18 : 22,
    maxLust: bat ? 36 : 22,
    image: `/assets/game/arts/enemy/${bat ? 'bat' : 'flying fish'}.png`,
    position: x / 1920,
    layout: {
      centerY: y, width: bat ? 322 : 188, height: 222, spriteX: 0, spriteY: 0,
      spriteScale: .4, intentY: y - (bat ? 138 : 172), intentX: bat ? 10 : 29, statsY: y + 70, statsX: -18,
    },
    initialTraits: bat ? { bat_scream: 1 } : undefined,
    actionPattern: bat ? 'lust-weighted' : 'alternating',
    initialActionIndex: bat ? undefined : index % 2,
    actions: bat ? [
      { kind: 'damage', value: 1, hits: 4, hitIntervalMs: 200, label: '攻撃' },
      { kind: 'damage', value: 3, hits: 2, label: '攻撃' },
      { kind: 'damage', value: 1, label: '攻撃・弱体', playerTrait: { id: 'weak', stacks: 1 }, lustAction: true },
    ] : [
      { kind: 'block', value: 5, label: '防御', sound: BATTLE_AUDIO.mercenaryGuard.src },
      { kind: 'damage', value: 8, label: '攻撃' },
    ],
  }))
}

function wolf(index: number, x: number, y: number, width: number, height: number, intentY: number, statsY: number): EnemyDefinition {
  return {
    id: `wolf_${index}`, name: '狼', hp: 25, maxLust: 75,
    image: `/assets/game/arts/enemy/wolf_${index}.png`, position: x / 1920,
    layout: { centerY: y, width, height, spriteX: 0, spriteY: 0, spriteScale: .7, intentY, statsY },
    actionPattern: 'lust-weighted', noConsecutiveLustAction: true,
    actions: [
      { kind: 'damage', value: 8, label: '攻撃・仲間を防御', nextAllyBlock: 5, intentIcon: '-80px -80px' },
      { kind: 'damage', value: 4, label: '攻撃・衣装損傷', stripsOutfit: true, intentIcon: '-160px -80px' },
      {
        kind: 'buff', value: 0, label: '遠吠え', lustAction: true,
        selfTrait: { id: 'strength', stacks: 1 }, allyTrait: { id: 'strength', stacks: -1 },
        sound: '/assets/game/music src/monster sfx/wolf howl.ogg',
      },
    ],
  }
}

const SOLDIER_LANCER: EnemyDefinition = {
  id: 'soldier_lancer', name: '槍兵', hp: 78, maxLust: 100,
  image: '/assets/game/arts/enemy/soldier lancer.png', position: 698 / 1920,
  layout: { centerY: 507, width: 306, height: 754, spriteX: 0, spriteY: -68, spriteScale: .7, intentY: 2, statsY: 596 },
  actionPattern: 'lancer', lustActionWeight: 0,
  actions: [
    { kind: 'block', value: 15, label: '全体防御', guardAllies: true, weight: 2, sound: BATTLE_AUDIO.mercenaryGuard.src },
    { kind: 'damage', value: 12, label: '攻撃' },
    { kind: 'damage', value: 6, hits: 3, label: '連撃', weight: 0 },
    { kind: 'block', value: 20, label: 'プレイヤーを防御', playerBlock: 20, conditional: true, sound: BATTLE_AUDIO.mercenaryGuard.src },
  ],
}

const LITTLE_ROPES: EnemyDefinition[] = [
  [1, 286, 350], [3, 885, 623], [2, 896, 190],
].map(([art, x, y]) => ({
  id: 'little_rope', name: '小さなロープ', hp: 10, maxLust: 25,
  image: `/assets/game/arts/enemy/little rope ${art}.png`, position: x / 1920,
  layout: { centerY: y, width: 148, height: 123, spriteX: 0, spriteY: 0, spriteScale: .6,
    intentY: y - 151, intentX: 15, statsY: y + 45, statsX: 33 },
  actionPattern: 'lust-weighted',
  actions: [
    { kind: 'damage', value: 4, label: '攻撃' },
    { kind: 'buff', value: 0, label: 'ロープを残して離脱', lustAction: true,
      addCard: { id: 'rope', pile: 'discardPile', depart: true } },
  ],
}))

const BEAR: EnemyDefinition = {
  id: 'bear', name: '熊', hp: 80, maxLust: 120,
  image: '/assets/game/arts/enemy/bear.png', position: 365 / 1920,
  layout: { centerY: 408, width: 324, height: 622, spriteX: 0, spriteY: 0, spriteScale: .8, intentY: 36, statsY: 665 },
  actionPattern: 'bear', initialTraits: { bearing: 1 },
  actions: [
    { kind: 'block', value: 30, label: '防御・バリケード', selfTrait: { id: 'barricade', stacks: 1 }, sound: BATTLE_AUDIO.mercenaryGuard.src },
    { kind: 'damage', value: 10, label: '攻撃・脆化', playerTrait: { id: 'frail', stacks: 3 } },
    { kind: 'lust', value: 20, label: '自身の淫欲上昇', selfLust: true, lustAction: true,
      sound: '/assets/game/music src/monster sfx/kucha.ogg' },
    { kind: 'damage', value: 0, label: 'ブロックを攻撃に変換', intentIcon: '0 0', damageFromBlock: true },
  ],
}

function restraint(id: string, options: Partial<EnemyAction> = {}): EnemyAction {
  return {
    kind: 'buff', value: 0, label: '拘束', intentIcon: '-240px -80px',
    playerTrait: { id, stacks: 1 }, addCard: { id, pile: 'hand' }, ...options,
  }
}

const SPIRIT_HANDS: EnemyDefinition[] = [
  { index: 1, x: 210, y: 187, slot: 'mouth' },
  { index: 2, x: 795, y: 187, slot: 'shoulder' },
  { index: 3, x: 795, y: 546, slot: 'waist' },
  { index: 4, x: 210, y: 569, slot: 'pussy' },
].map(({ index, x, y, slot }) => ({
  id: `spirit_hand_${index}`, name: '霊の手', hp: 10, maxLust: 30,
  image: `/assets/game/arts/enemy/spirit hand ${index}.png`,
  position: x / 1920,
  layout: { centerY: y, width: 144, height: 132, spriteX: index === 4 ? -19 : 0, spriteY: index === 4 ? -4 : 0,
    spriteScale: .4, intentY: y - 162, statsY: y + 26, statsX: index === 1 || index === 4 ? 41 : 62 },
  actionPattern: 'spirit-hand', initialTraits: { apparition: 1 }, lustActionWeight: 0,
  actions: [
    restraint(`spirit_hand_${slot}`, { conditional: true }),
    restraint(`spirit_hand_${slot}`),
    { kind: 'damage', value: 1, hits: 2, label: '連撃' },
  ],
}))

export const ENCOUNTERS: EncounterDefinition[] = [
  REFERENCE_ENCOUNTER,
  {
    id: 'chapter1-battle-02',
    name: '鹿',
    chapter: '第1章 · 戦闘 02',
    description: '鹿は攻撃を完全に防がれると脱力します。',
    background: '/assets/game/arts/map/background/forest_01.png',
    enemies: [{
      id: 'little_deer',
      name: '鹿',
      hp: 30,
      maxLust: 50,
      image: '/assets/game/arts/enemy/little deer.png',
      position: 408 / 1920,
      layout: { centerY: 374, width: 398, height: 378, spriteX: 0, spriteY: 0, intentY: 95, statsY: 581 },
      initialTraits: { stressed: 1 },
      actionPattern: 'deer',
      actions: [
        { kind: 'damage', value: 13, label: '攻撃' },
        { kind: 'buff', value: 2, label: '弱体', trait: 'weak', sound: '/assets/game/music src/monster sfx/deer call.ogg' },
      ],
    }],
  },
  {
    id: 'chapter1-battle-03',
    name: 'ユニコーンの霊体',
    chapter: '第1章 · 戦闘 03',
    description: '霊体は一撃で受けるダメージが最大1です。4ターン目には逃走します。',
    background: '/assets/game/arts/map/background/forest_01.png',
    enemies: [{
      id: 'unicorn_spirit',
      name: 'ユニコーンの霊体',
      hp: 20,
      maxLust: 100,
      image: '/assets/game/arts/enemy/unicorn spirit.png',
      position: 459 / 1920,
      layout: { centerY: 387, width: 669, height: 638, spriteX: 12.5, spriteY: 3, spriteScale: .6, intentY: 47, statsY: 524 },
      initialTraits: { apparition: 1 },
      actionPattern: 'unicorn',
      actions: [
        { kind: 'damage', value: 18, label: '攻撃' },
        { kind: 'escape', value: 0, label: '逃走' },
      ],
    }],
  },
  {
    id: 'chapter1-battle-04',
    name: '狼の群れ',
    chapter: '第1章 · 戦闘 04',
    description: '原作の高難度側である狼3体の編成。狼は攻撃しながら次の仲間を守り、衣装を傷つける攻撃や、筋力を変化させる遠吠えも使う。',
    background: '/assets/game/arts/map/background/mist_forest_06_bg.png',
    enemies: [
      wolf(1, 589, 483, 341, 492, 146, 708),
      wolf(2, 223, 425, 362, 511, 82, 629),
      wolf(3, 962, 365, 367, 546, 7, 590),
    ],
  },
  {
    id: 'chapter1-battle-05',
    name: '蛇',
    chapter: '第1章 · 戦闘 05',
    description: '原作の霧の森での単体編成。「混沌」で攻撃の威力が変化し、淫欲が高まると締め付けを付与する。蛇を倒すか絶頂させると締め付けが解除される。',
    background: '/assets/game/arts/map/background/mist_forest_08_bg.png',
    enemies: [{
      id: 'snake', name: '蛇', hp: 80, maxLust: 60,
      image: '/assets/game/arts/enemy/snake.png', position: 587 / 1920,
      layout: { centerY: 362, width: 418, height: 525, spriteX: 0, spriteY: 0, spriteScale: .7, intentY: 19, statsY: 619 },
      actionPattern: 'lust-weighted', initialTraits: { chaos: 1 },
      actions: [
        { kind: 'damage', value: 15, label: '強攻撃', intentIcon: '0 0' },
        { kind: 'damage', value: 8, selfBlock: 8, label: '攻撃・防御' },
        { kind: 'buff', value: 4, label: '締め付け', playerTrait: { id: 'constrict', stacks: 4 },
          lustAction: true, debuff: true, intentIcon: '-640px 0' },
      ],
    }],
  },
  {
    id: 'chapter1-battle-06',
    name: 'ユニコーン',
    chapter: '第1章 · 戦闘 06',
    description: '霧の森で戦うことを選んだ場合の原作編成。純潔と堕落を持ち、受ける淫欲は1回につき最大1。連撃は使うたびに回数が増え、絶頂で2回に戻る。溜めは本体へのダメージで中断できる。',
    background: '/assets/game/arts/map/background/mist_forest_10_bg.png',
    enemies: [{
      id: 'unicorn', name: 'ユニコーン', hp: 120, maxLust: 20,
      image: '/assets/game/arts/enemy/unicorn.png', position: 459 / 1920,
      layout: { centerY: 390, width: 669, height: 638, spriteX: 0, spriteY: 0, spriteScale: .6, intentY: 47, statsY: 524 },
      actionPattern: 'charging-unicorn',
      initialTraits: { unicorn_purity: 1, unicorn_corruption: 1 },
      actions: [
        { kind: 'damage', value: 6, hits: 2, label: '連撃' },
        { kind: 'damage', value: 10, label: '攻撃・防御・溜め', selfBlock: 20, selfTrait: { id: 'charging', stacks: 1 } },
        { kind: 'buff', value: 1, label: '精神集中', trait: 'strength', selfLustReduce: 5 },
      ],
    }],
  },
  {
    id: 'chapter1-battle-07',
    name: 'ライフルバード',
    chapter: '第1章 · 戦闘 07',
    description: '飛翔した状態から始まり、溜めの後に強力な攻撃を行う。溜め中の本体にダメージを与えると中断できる。踊りを3回行うと勝利になる。',
    background: '/assets/game/arts/map/background/forest_08_bg.png',
    enemies: [{
      id: 'riflebird', name: 'ライフルバード', hp: 80, maxLust: 100,
      image: '/assets/game/arts/enemy/riflebird.png', position: 538 / 1920,
      layout: { centerY: 397, width: 957, height: 756, spriteX: 85.4, spriteY: 14, spriteScale: 1, intentY: 186, intentX: 160, statsY: 627, statsX: 75 },
      actionPattern: 'riflebird', initialTraits: { soar: 2 },
      actions: [
        { kind: 'buff', value: 0, label: '溜め', selfBlock: 12, selfTrait: { id: 'charging', stacks: 1 } },
        { kind: 'damage', value: 30, label: '強攻撃', intentIcon: '0 0' },
        { kind: 'buff', value: 0, label: '飛翔' },
        { kind: 'buff', value: 0, label: '踊り' },
      ],
    }],
  },
  {
    id: 'chapter1-battle-08',
    name: '操作ポスト',
    chapter: '第1章 · 戦闘 08',
    description: '原作の通常戦闘と同じく、開始時に40ブロックとバリケードを持つ。ミニ駆動器の所持判定には現在のデッキを使う。',
    background: '/assets/game/arts/map/background/tower_ruins_bg.png',
    enemies: [{
      id: 'control_pillar', name: '操作ポスト', hp: 1, maxLust: 200,
      image: '/assets/game/arts/enemy/control pillar guard.png', position: 613 / 1920,
      layout: { centerY: 480, width: 758, height: 804, spriteX: 0, spriteY: 0, spriteScale: .8, intentY: 52, statsY: 655 },
      actionPattern: 'control-pillar', initialBlock: 40, initialTraits: { barricade: 1 },
      actions: [
        { kind: 'block', value: 40, label: '防御', sound: '/assets/game/music src/sfx/earth-spell.ogg' },
        { kind: 'damage', value: 13, hits: 2, label: '強攻撃', intentIcon: '0 0' },
        { kind: 'block', value: 15, label: '充填', sound: '/assets/game/music src/sfx/earth-spell.ogg' },
      ],
    }],
  },
  {
    id: 'chapter1-battle-09',
    name: '鱗甲獣',
    chapter: '第1章 · 戦闘 09',
    description: '攻撃と防御を組み合わせ、淫欲が高まると鱗で身を守ることがある。',
    background: '/assets/game/arts/map/background/cave_03_01_bg.png',
    enemies: [{
      id: 'pangolin', name: '鱗甲獣', hp: 55, maxLust: 66,
      image: '/assets/game/arts/enemy/pangolin.png',
      position: 374 / 1920,
      layout: { centerY: 349, width: 419, height: 381, spriteX: 0, spriteY: 0, spriteScale: .5, intentY: 54, statsY: 565 },
      actionPattern: 'lust-weighted', lustActionWeight: .75, noConsecutiveLustAction: true,
      actions: [
        { kind: 'damage', value: 15, label: '攻撃' },
        { kind: 'block', value: 8, label: '防御・筋力', selfTrait: { id: 'strength', stacks: 5 }, weight: 1.5 },
        { kind: 'damage', value: 7, label: '攻撃・防御', selfBlock: 12 },
        { kind: 'buff', value: 5, label: '鱗', trait: 'scales', lustAction: true, sound: BATTLE_AUDIO.mercenaryGuard.src },
      ],
    }],
  },
  {
    id: 'chapter1-battle-10',
    name: '結晶霊',
    chapter: '第1章 · 戦闘 10',
    description: '戦闘開始時にブロックを持つ。3ターン目から逃走を試みる。',
    background: '/assets/game/arts/map/background/cave_03_01_bg.png',
    enemies: [{
      id: 'crystal_spirit', name: '結晶霊', hp: 60, maxLust: 40,
      image: '/assets/game/arts/enemy/crystal spirit.png',
      position: 395 / 1920,
      layout: { centerY: 320, width: 220, height: 218, spriteX: 0, spriteY: 0, spriteScale: .25, intentY: 125, intentX: 11, statsY: 425 },
      initialBlock: 10, escapeTurn: 3,
      actions: [
        { kind: 'block', value: 10, label: '防御', sound: '/assets/game/music src/sfx/magic_shield1.ogg' },
        { kind: 'escape', value: 0, label: '逃走' },
      ],
    }],
  },
  {
    id: 'chapter1-battle-11',
    name: '術士兵',
    chapter: '第1章 · 戦闘 11',
    description: '原作の洞窟で槍兵の召喚が成立する条件に固定。術士兵1体で始まり、初手で槍兵を召喚する。術士兵を倒すと、生き残った槍兵は次の行動選択から攻撃に専念する。',
    background: '/assets/game/arts/map/background/cave_03_02_bg.png',
    enemies: [{
      id: 'soldier_caster', name: '術士兵', hp: 52, maxLust: 100,
      image: '/assets/game/arts/enemy/soldier caster.png', position: 269 / 1920,
      layout: { centerY: 431, width: 354, height: 664, spriteX: 0, spriteY: 0, spriteScale: .5, intentY: 88, intentX: 40, statsY: 667 },
      actionPattern: 'caster',
      actions: [
        { kind: 'buff', value: 0, label: '槍兵召喚', conditional: true, summons: [SOLDIER_LANCER] },
        { kind: 'buff', value: 0, label: '味方を強化', selfTrait: { id: 'strength', stacks: 3 },
          allyTrait: { id: 'strength', stacks: 3 }, sound: '/assets/game/music src/sfx/empower.ogg' },
        { kind: 'block', value: 15, label: '防御・溜め', selfTrait: { id: 'charging', stacks: 1 } },
        { kind: 'buff', value: 0, label: 'プレイヤーを強化', debuff: true, lustAction: true,
          playerTrait: { id: 'strength', stacks: 3 }, sound: '/assets/game/music src/sfx/empower.ogg' },
        { kind: 'damage', value: 21, label: '強攻撃', conditional: true, intentIcon: '0 0' },
      ],
    }],
  },
  {
    id: 'chapter1-battle-12',
    name: 'コウモリの群れ',
    chapter: '第1章 · 戦闘 12',
    description: 'コウモリを倒すと、その鳴き声で残った敵の筋力が1上がります。',
    background: '/assets/game/arts/map/background/cave_01_01_bg.png',
    enemies: caveFormation('bat', [[367, 180], [212, 514], [847, 259], [677, 595]]),
  },
  {
    id: 'chapter1-battle-13',
    name: 'トビウオの群れ',
    chapter: '第1章 · 戦闘 13',
    description: 'トビウオは攻撃と防御を交互に行います。初手は配置順に防御と攻撃に分かれます。',
    background: '/assets/game/arts/map/background/cave_01_03_bg.png',
    enemies: caveFormation('flying_fish', [[230, 273], [332, 660], [615, 183], [737, 511]]),
  },
  {
    id: 'chapter1-battle-14',
    name: 'ロープマン',
    chapter: '第1章 · 戦闘 14',
    description: '原作と同じロープマン1体で開始。拘束カードを加えた後、単独になるたびに小さなロープ3体を召喚する。股縄を使うと一度だけ敵全体を強化し、以降の召喚にも強化が付く。',
    background: '/assets/game/arts/map/background/cave_01_02_bg.png',
    enemies: [{
      id: 'ropeman', name: 'ロープマン', hp: 90, maxLust: 100,
      image: '/assets/game/arts/enemy/ropeman.png', position: 562 / 1920,
      layout: { centerY: 434, width: 234, height: 593, spriteX: 0, spriteY: 0, spriteScale: .6, intentY: 58, statsY: 577, statsX: 17 },
      actionPattern: 'ropeman',
      actions: [
        { kind: 'buff', value: 0, label: '股縄を加える', conditional: true, addCard: { id: 'crotch_rope', pile: 'hand' } },
        { kind: 'damage', value: 4, hits: 3, label: '連撃' },
        { kind: 'block', value: 8, label: '全体防御', guardAllies: true, sound: BATTLE_AUDIO.mercenaryGuard.src },
        { kind: 'damage', value: 2, hits: 2, label: '連撃', lustAction: true },
        { kind: 'buff', value: 0, label: '小さなロープを召喚', conditional: true, summons: LITTLE_ROPES },
      ],
    }],
  },
  {
    id: 'chapter1-battle-15',
    name: 'バンダナの男たち',
    chapter: '第1章 · 戦闘 15',
    description: '山道の3人編成。原作でロープ所持時に発生する開幕の敵の脱力を省いた高難度側の開始状態に固定。戦闘中にロープを使った際の敵の淫欲減少は有効。',
    background: '/assets/game/arts/map/background/mountain_01_bg.png',
    enemies: [
      {
        id: 'bandana_man_1', name: 'バンダナの男 1', hp: 42, maxLust: 80,
        image: '/assets/game/arts/enemy/bandana man 1.png', position: 241 / 1920,
        layout: { centerY: 392, width: 290, height: 556, spriteX: 0, spriteY: 0, spriteScale: .4, intentY: 49, statsY: 649 },
        actionPattern: 'lust-weighted', initialActionIndex: 0,
        actions: [
          restraint('human_hand_shoulder', { conditional: true, turns: [1, 2] }),
          { kind: 'damage', value: 8, label: '攻撃' },
          { kind: 'damage', value: 7, hits: 2, label: '連撃・脆化', playerTrait: { id: 'frail', stacks: 1 } },
          restraint('human_hand_shoulder', { lustAction: true }),
          { kind: 'lust', value: 10, label: '誘惑', lustAction: true, lustToActor: [15, 20], weight: 2 },
        ],
      },
      {
        id: 'bandana_man_2', name: 'バンダナの男 2', hp: 40, maxLust: 70,
        image: '/assets/game/arts/enemy/bandana man 2.png', position: 892 / 1920,
        layout: { centerY: 385, width: 260, height: 560, spriteX: 0, spriteY: 0, spriteScale: .4, intentY: 42, statsY: 642 },
        actionPattern: 'lust-weighted', initialActionIndex: 0, lustActionWeight: 2,
        actions: [
          { kind: 'lust', value: 8, label: '誘惑', conditional: true, lustToActor: [3, 5] },
          restraint('human_hand_waist', { conditional: true, turns: [2] }),
          { kind: 'damage', value: 12, label: '攻撃' },
          { kind: 'lust', value: 10, label: '誘惑', lustAction: true, lustToActor: [15, 20] },
        ],
      },
      {
        id: 'bandana_man_3', name: 'バンダナの男 3', hp: 46, maxLust: 90,
        image: '/assets/game/arts/enemy/bandana man 3.png', position: 551 / 1920,
        layout: { centerY: 485, width: 260, height: 506, spriteX: 0, spriteY: 0, spriteScale: .4, intentY: 142, statsY: 742 },
        actionPattern: 'lust-weighted', initialActionIndex: 0, noConsecutiveLustAction: true,
        actions: [
          restraint('human_hand_waist', { conditional: true }),
          { kind: 'buff', value: 0, label: 'ロープを山札に混ぜる', conditional: true, turns: [2],
            addCard: { id: 'rope', copies: 3, pile: 'drawPile' }, teamLust: 30 },
          { kind: 'damage', value: 5, hits: 3, label: '連撃' },
          { kind: 'block', value: 8, label: '全体防御', guardAllies: true, sound: BATTLE_AUDIO.mercenaryGuard.src },
          { kind: 'buff', value: 0, label: 'ロープを加える', lustAction: true, weight: 2,
            addCard: { id: 'rope', pile: 'drawPile' }, teamLust: 10 },
        ],
      },
    ],
  },
  {
    id: 'chapter1-battle-16',
    name: '鹿（山道）',
    chapter: '第1章 · 戦闘 16',
    description: '攻撃を完全に防がれると脱力します。淫欲が高まると筋力を上げる行動を取ります。',
    background: '/assets/game/arts/map/background/mountain_02_bg.png',
    enemies: [{
      id: 'deer',
      name: '鹿',
      hp: 77,
      maxLust: 88,
      image: '/assets/game/arts/enemy/deer.png',
      position: 427 / 1920,
      layout: { centerY: 375, width: 502, height: 624, spriteX: 0, spriteY: 0, spriteScale: .6, intentY: 32, statsY: 632 },
      initialTraits: { stressed: 1 },
      actionPattern: 'deer',
      lustActionWeight: 1.25,
      actions: [
        { kind: 'damage', value: 18, label: '攻撃' },
        { kind: 'buff', value: 3, label: '筋力', trait: 'strength', sound: '/assets/game/music src/monster sfx/deer call.ogg' },
      ],
    }],
  },
  {
    id: 'chapter1-battle-17',
    name: 'バンダナの男（山道）',
    chapter: '第1章 · 戦闘 17',
    description: '原作の捕縛後の戦闘開始状態に固定。睡眠3から始まり、初手でロープ5枚を山札に混ぜられる。ダメージを受けると目を覚ます。10ターン目以降は大ダメージに注意。',
    background: '/assets/game/arts/map/background/mountain_05_bg.png',
    initialPlayerTraits: { asleep: 3 },
    enemies: [{
      id: 'bandana_man_4', name: 'バンダナの男', hp: 28, maxLust: 80,
      image: '/assets/game/arts/enemy/bandana man 4.png', position: 297 / 1920,
      layout: { centerY: 367, width: 308, height: 562, spriteX: 0, spriteY: 0, spriteScale: .4, intentY: 24, statsY: 624 },
      actionPattern: 'bandana4', lustActionWeight: 2,
      actions: [
        { kind: 'buff', value: 0, label: 'ロープを山札に混ぜる', conditional: true, intentIcon: '-240px -80px',
          addCard: { id: 'rope', copies: 5, pile: 'drawPile' } },
        { kind: 'lust', value: 15, label: '誘惑', conditional: true, lustToActor: [20, 25], sound: BATTLE_AUDIO.mercenaryLust.src },
        { kind: 'damage', value: 6, label: '攻撃', sound: '/assets/game/music src/sfx/swoosh.ogg' },
        { kind: 'lust', value: 20, label: '誘惑', lustAction: true, lustToActor: [5, 8], sound: BATTLE_AUDIO.mercenaryLust.src },
        { kind: 'lust', value: 15, label: '誘惑', lustAction: true, lustToActor: [10, 15], sound: '/assets/game/music src/monster sfx/kucha.ogg' },
        { kind: 'lust', value: 15, label: '誘惑', lustAction: true, lustToActor: [5, 8], sound: BATTLE_AUDIO.mercenaryLust.src },
        { kind: 'damage', value: 999, label: 'カウントダウン', pureDamage: true, conditional: true, intentIcon: '-720px 0' },
      ],
    }],
  },
  {
    id: 'chapter1-battle-18',
    name: '蔓',
    chapter: '第1章 · 戦闘 18',
    description: '山の裏手で戦う場合の原作編成。強い一撃から成長と連撃へ移る。成長するたびに回復し、連撃回数が最大6回まで増える。脱力中は通常行動が変化する。',
    background: '/assets/game/arts/map/background/mountain_back_bg.png',
    enemies: [{
      id: 'vine', name: '蔓', hp: 100, maxLust: 100,
      image: '/assets/game/arts/enemy/vine.png', position: 485 / 1920,
      layout: { centerY: 408, width: 554, height: 622, spriteX: 0, spriteY: 0, spriteScale: .6, intentY: 36, statsY: 633 },
      actionPattern: 'vine',
      actions: [
        { kind: 'damage', value: 16, label: '攻撃', sound: '/assets/game/music src/sfx/swoosh.ogg' },
        { kind: 'buff', value: 1, label: '成長', selfHeal: 15, trait: 'strength' },
        { kind: 'damage', value: 2, hits: 4, label: '連撃', sound: '/assets/game/music src/sfx/swoosh.ogg' },
        { kind: 'lust', value: 30, label: '特殊行動', pureLust: true, playerHeal: 5, intentIcon: '-720px 0', sound: '/assets/game/music src/sfx/flower sex.ogg' },
      ],
    }],
  },
  {
    id: 'chapter1-battle-19',
    name: '熊',
    chapter: '第1章 · 戦闘 19',
    description: '原作の山頂で最初に戦う熊1体の編成。ダメージを受けると次の行動前にブロックを獲得する。バリケード中は残りのブロックを攻撃に変換する。',
    background: '/assets/game/arts/map/background/mountain_top_02_bg.png',
    enemies: [BEAR],
  },
  {
    id: 'chapter1-battle-20',
    name: '熊と狼',
    chapter: '第1章 · 戦闘 20',
    description: '原作の山頂で熊と狼が同時に出る編成。狼は自傷1ダメージを受け、筋力2と嗜血を得て始まる。狼の攻撃が本体に当たるたび、狼自身の筋力と淫欲が上がる。',
    background: '/assets/game/arts/map/background/mountain_top_01_bg.png',
    enemies: [BEAR, {
      id: 'boss_wolf', name: '狼', hp: 72, initialHp: 71, maxLust: 120,
      image: '/assets/game/arts/enemy/wolf.png', position: 881 / 1920,
      layout: { centerY: 468, width: 392, height: 414, spriteX: 0, spriteY: 0, spriteScale: .8, intentY: 183, statsY: 643 },
      actionPattern: 'boss-wolf', initialTraits: { strength: 2, bloodthirsty: 1 }, noConsecutiveLustAction: true,
      actions: [
        { kind: 'damage', value: 16, label: '攻撃・仲間を防御', nextAllyBlock: 6, intentIcon: '-80px -80px' },
        { kind: 'damage', value: 6, hits: 2, label: '連撃' },
        { kind: 'damage', value: 6, label: '攻撃・衣装損傷', stripsOutfit: true, lustAction: true, intentIcon: '-160px -80px' },
        { kind: 'buff', value: 0, label: '遠吠え', conditional: true,
          selfTrait: { id: 'strength', stacks: 1 }, allyTrait: { id: 'strength', stacks: -1 },
          sound: '/assets/game/music src/monster sfx/wolf howl.ogg' },
      ],
    }],
  },
  {
    id: 'chapter1-battle-21',
    name: '羊',
    chapter: '第1章 · 戦闘 21',
    description: '原作の山頂で熊と狼の後に戦う羊1体の編成を、独立した遭遇として再現。初手で性質の違うロープ3枚を山札に混ぜる。山札を作り直すたびにロープが捨て札へ追加される。',
    background: '/assets/game/arts/map/background/mountain_top_01_bg.png',
    enemies: [{
      id: 'goat', name: '羊', hp: 128, maxLust: 150,
      image: '/assets/game/arts/enemy/goat.png', position: 365 / 1920,
      layout: { centerY: 408, width: 324, height: 622, spriteX: 0, spriteY: 0, spriteScale: .8, intentY: 36, statsY: 665 },
      actionPattern: 'goat', initialTraits: { twisted_rope: 1 },
      actions: [
        { kind: 'buff', value: 0, label: 'ロープを山札に混ぜる', ropeVariants: true },
        { kind: 'damage', value: 4, hits: 5, label: '連撃', sound: '/assets/game/music src/ui sfx/whip_3.ogg' },
        { kind: 'damage', value: 24, label: '強攻撃', sound: '/assets/game/music src/ui sfx/whip_3.ogg' },
        { kind: 'buff', value: 2, trait: 'strength', selfLustReduce: 30, label: '精神集中' },
      ],
    }],
  },
  {
    id: 'chapter1-battle-22',
    name: '幽霊',
    chapter: '第1章 · 戦闘 22',
    description: '寝室の原作編成。初手で霊の手を4体召喚する。2ターン目の憑依では口の拘束カードを手札から除去し、口の拘束が残っていれば即勝利、なければ諦め4が付く。ビットギャグをデッキに入れると勝利分岐を検証できる。',
    background: '/assets/game/arts/map/background/bedroom_bg.png',
    enemies: [{
      id: 'ghost', name: '幽霊', hp: 15, maxLust: 150,
      image: '/assets/game/arts/character/ghost/ghost.png', position: 484 / 1920,
      layout: { centerY: 408, width: 392, height: 694, spriteX: 0, spriteY: 0, spriteScale: .4, intentY: 4, statsY: 665 },
      initialTraits: { apparition: 1 },
      actions: [
        { kind: 'buff', value: 0, label: '霊の手を召喚', summons: SPIRIT_HANDS },
        { kind: 'buff', value: 0, label: '憑依', turns: [2] },
        { kind: 'buff', value: 0, label: '歌う' },
      ],
      actionPattern: 'ghost',
    }],
  },
  {
    id: 'chapter1-battle-23',
    name: '守護者',
    chapter: '第1章 · 戦闘 23',
    description: '霧の森の原作編成。HPが初めて0になると、次の行動でHP200の姿に復活する。復活後は受けた淫欲がダメージに変わり、カードが13枚使われるたびに筋力と霊体を得る。',
    background: '/assets/game/arts/map/background/mist_forest_12_bg.png',
    enemies: [{
      id: 'keeper_evil', name: '守護者', hp: 100, maxLust: 100,
      image: '/assets/game/arts/enemy/keeper_evil.png', position: 444 / 1920,
      layout: { centerY: 444, width: 508, height: 592, spriteX: 0, spriteY: 0, spriteScale: .5, intentY: 37, statsY: 701 },
      actionPattern: 'keeper', initialActionIndex: 1, initialTraits: { remorse: 1 },
      actions: [
        { kind: 'buff', value: 0, label: '復活', conditional: true },
        { kind: 'damage', value: 2, hits: 13, hitIntervalMs: 200, label: '連撃', intentIcon: '0 0', removeApparition: true },
        { kind: 'damage', value: 2, hits: 13, hitIntervalMs: 200, label: '連撃', intentIcon: '0 0' },
        { kind: 'damage', value: 20, label: '強攻撃', intentIcon: '0 0', sound: BATTLE_AUDIO.mercenaryAttack.src },
        { kind: 'damage', value: 14, label: '攻撃・脆弱', playerTrait: { id: 'vulnerable', stacks: 2 }, sound: BATTLE_AUDIO.mercenaryAttack.src },
        { kind: 'damage', value: 12, hits: 2, label: '連撃・脆弱', playerTrait: { id: 'vulnerable', stacks: 2 }, sound: BATTLE_AUDIO.mercenaryAttack.src, soundEachHit: true },
        { kind: 'damage', value: 20, label: '攻撃・防御', selfBlock: 10 },
      ],
    }],
  },
]
