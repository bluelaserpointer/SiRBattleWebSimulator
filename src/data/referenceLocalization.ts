import { REFERENCE_NAMES, REFERENCE_TRINKETS } from './catalog.generated'
import type { EncounterDefinition, EnemyDefinition, Locale, TrinketDefinition } from '../game/types'

type Pair = readonly [zh: string, en: string]
type ReferenceName = keyof typeof REFERENCE_NAMES

const enemyNames: Record<string, ReferenceName | Pair> = {
  wayward: 'WAYWARD', mercenary: 'MERCENARY', little_deer: 'DEER', deer: 'DEER',
  unicorn_spirit: 'UNICORN_SPIRIT', wolf: 'WOLF', boss_wolf: 'WOLF', snake: 'SNAKE',
  unicorn: 'UNICORN', riflebird: 'RIFLEBIRD', control_pillar: ['操纵柱', 'Control Pillar'],
  pangolin: 'PANGOLIN', crystal_spirit: 'CRYSTAL_SPIRITS', soldier_caster: ['术士兵', 'Soldier Caster'],
  soldier_lancer: ['枪兵', 'Lancer'], bat: 'BAT', flying_fish: 'FLYING_FISH',
  ropeman: 'ROPEMAN', little_rope: ['小绳', 'Little Rope'], bandana_man_4: 'OLD_BANDANA_MAN',
  vine: 'VINE', bear: 'BEAR', goat: 'GOAT', ghost: ['幽灵', 'Ghost'], spirit_hand: ['灵手', 'Spirit Hand'],
  keeper_evil: 'KEEPER',
}

export function referenceEnemyName(enemy: Pick<EnemyDefinition, 'id' | 'name'>, locale: Locale): string {
  if (locale === 'ja') return enemy.name
  const bandana = /^bandana_man_([123])$/.exec(enemy.id)
  if (bandana) return locale === 'zh' ? `头巾男 ${bandana[1]}` : `Bandana Man ${bandana[1]}`
  const name = enemyNames[enemy.id] ?? enemyNames[enemy.id.replace(/_\d+$/, '')]
  if (!name) return enemy.name
  return typeof name === 'string' ? REFERENCE_NAMES[name][locale] : name[locale === 'zh' ? 0 : 1]
}

const encounters: Record<number, readonly [name: ReferenceName | Pair, description: Pair]> = {
  1: [['纨绔青年与佣兵', 'Wayward Young Man and Mercenary'], ['与纨绔青年和佣兵交战，测试牌组应对多个敌人的表现。', 'Test your deck against two enemies: the Wayward Young Man and the Mercenary.']],
  2: ['DEER', ['鹿的攻击被完全挡下时会陷入脱力。', 'The Deer is staggered when its attack is fully blocked.']],
  3: ['UNICORN_SPIRIT', ['灵体每次最多受到 1 点伤害，第 4 回合会逃走。', 'The spirit takes at most 1 damage per hit. It flees on turn 4.']],
  4: ['WOLVES', ['采用原作难度较高的三狼编成。狼会边攻击边保护同伴，也会损伤衣装并用嚎叫改变力量。', 'Uses the harder three-wolf lineup. Wolves protect one another while attacking, damage clothing, and use howls that change Strength.']],
  5: ['SNAKE', ['采用迷雾森林的单蛇编成。混沌会改变攻击威力。欲望升高后会施加缠绕，击败蛇或使其达到高潮即可解除。', 'The Misty Forest encounter starts with one Snake. Chaos changes its attack power. At high Lust it applies Constrict, which ends when the Snake is defeated or climaxes.']],
  6: ['UNICORN', ['采用在迷雾森林选择战斗的编成。独角兽拥有纯洁和堕落，每次最多受到 1 点欲望。连击次数逐次增加，高潮后重置为 2。对本体造成伤害可以打断蓄力。', 'Uses the lineup encountered when you choose to fight in the Misty Forest. The Unicorn has Purity and Corruption and gains at most 1 Lust at a time. Its multi-hit attack gains hits with use and resets to two after a climax. Dealing HP damage interrupts charging.']],
  7: ['RIFLEBIRD', ['风鸟从飞翔状态开始，蓄力后会发动强力攻击。蓄力时对本体造成伤害可打断它。跳舞 3 次即可获胜。', 'The Riflebird starts airborne and charges a heavy attack. Dealing HP damage while it charges interrupts it. Dance three times to win.']],
  8: [['操纵柱', 'Control Pillar'], ['如原作普通战斗一样，以 40 点护甲和壁垒开局。是否持有微型驱动器由当前牌组决定。', 'Starts with 40 Armor and Barricade, as in the original encounter. The current deck determines whether you have a Mini Actuator.']],
  9: ['PANGOLIN', ['结合攻击与防御，欲望较高时可能用鳞片保护自身。', 'Mixes attacks and defense. At high Lust it may protect itself with Scales.']],
  10: ['CRYSTAL_SPIRITS', ['开局拥有护甲，第 3 回合起会尝试逃走。', 'Starts with Armor and attempts to flee from turn 3.']],
  11: [['术士兵', 'Soldier Caster'], ['固定为洞窟中能召唤枪兵的开局。术士兵首回合召唤枪兵。击败术士兵后，幸存枪兵从下次选招起专注攻击。', 'Uses the cave opening that permits a lancer summon. The Soldier Caster summons a Lancer on its first action. If the caster falls, a surviving Lancer switches to attacks when it next chooses an action.']],
  12: [['蝙蝠群', 'Bat Swarm'], ['蝙蝠被击败时会发出鸣叫，使其余敌人获得 1 点力量。', 'When a Bat is defeated, its cry gives the remaining enemies 1 Strength.']],
  13: [['飞鱼群', 'Flying Fish School'], ['飞鱼交替攻击和防御，首回合的行动由站位决定。', 'Flying Fish alternate between attacking and defending. Their positions determine their first actions.']],
  14: ['ROPEMAN', ['以一名绳人开局。加入拘束牌后，每当它独自存活，就会召唤三条小绳。使用股绳会强化全体敌人一次，后续召唤也会继承强化。', 'Starts with one Ropeman. After adding a restraint card, it summons three Little Ropes whenever it is alone. Playing Crotch Rope buffs all enemies once and applies the buff to later summons.']],
  15: ['BANDANA_MEN', ['采用山路上的三人编成，固定为没有因持绳而使敌人开场脱力的较难分支。战斗中使用绳仍可降低敌人欲望。', 'Uses the three-man mountain-path lineup and the harder opening without the Rope-triggered stagger. Playing Rope during combat still reduces enemy Lust.']],
  16: [['鹿（山路）', 'Deer (Mountain Path)'], ['攻击被完全挡下时会陷入脱力。欲望上升后会使用提高力量的行动。', 'Staggered when its attack is fully blocked. At high Lust, it can take an action that increases Strength.']],
  17: [['头巾男（山路）', 'Bandana Man (Mountain Path)'], ['固定为被捕后的开局。以睡眠 3 开始，敌人首回合将 5 张绳洗入抽牌堆。受到伤害会醒来。第 10 回合起注意高额伤害。', 'Starts from the captured branch with 3 Sleep. The enemy shuffles five Ropes into the draw pile on its first action. Taking damage wakes you. Watch for heavy damage from turn 10.']],
  18: ['VINE', ['采用山背面的原作编成。藤蔓先重击，再成长和连击。每次成长都会回复生命，连击最多增加到 6 次。脱力会改变其普通行动。', 'Uses the original lineup behind the mountain. The Vine opens with a heavy hit, then grows and attacks multiple times. Growing restores HP and increases the multi-hit attack up to six hits. Stagger changes its normal behavior.']],
  19: ['BEAR', ['采用山顶首次遭遇的一只熊。受伤后会在下次行动前获得护甲。拥有壁垒时会把剩余护甲转为攻击。', 'Uses the first mountaintop lineup, a single Bear. After taking damage, it gains Armor before its next action. With Barricade, it converts its remaining Armor into an attack.']],
  20: [['熊与狼', 'Bear and Wolf'], ['采用山顶的熊狼组合。狼开场自伤 1 点，获得 2 点力量和嗜血。狼每次打中本体都会提高自己的力量和欲望。', 'Uses the mountaintop Bear and Wolf lineup. The Wolf starts by taking 1 damage and gaining 2 Strength and Bloodthirst. Each attack that reaches your HP raises its Strength and Lust.']],
  21: ['GOAT', ['把熊狼战后的山顶单羊战作为独立遭遇。首回合将三张效果不同的绳洗入抽牌堆。每次重建抽牌堆时，弃牌堆会加入一张绳。', 'A standalone version of the mountaintop Goat fight after the Bear and Wolf. Its first action shuffles three Rope variants into the draw pile. Whenever the draw pile is rebuilt, a Rope is added to the discard pile.']],
  22: [['幽灵', 'Ghost'], ['采用寝室的原作编成，首回合召唤四只灵手。第 2 回合附身会移除手牌中的口部拘束牌。仍有口部拘束就立即获胜，否则获得 4 层放弃。可把马衔口塞加入牌组测试胜利分支。', 'Uses the original bedroom lineup and summons four Spirit Hands on its first action. On turn 2, Possession removes mouth-restraint cards from your hand. If a mouth restraint remains, you win immediately. Otherwise you gain 4 Give Up. Add Bit Gag to test the winning branch.']],
  23: ['KEEPER', ['采用迷雾森林的原作编成。生命首次归零后，下次行动会以 200 生命复活。复活后受到的欲望转为伤害，每使用 13 张牌便获得力量和灵体。', 'Uses the original Misty Forest lineup. The first time its HP reaches zero, it revives with 200 HP on its next action. After revival, incoming Lust becomes damage, and every 13 cards played grants it Strength and Apparition.']],
}

const openingDialogue: Record<string, readonly [speaker: ReferenceName, text: Pair]> = {
  'この短刀には「略奪」の魔印がある。刃が当たれば、金まで奪われるぞ。': [
    'WAYWARD', ['这把短刀上有「掠夺」魔印。挨上一刀，连钱都会被夺走。', 'This dagger bears a Plunder sigil. If the blade hits you, it’ll take your gold too.'],
  ],
  '先に行ってください。ここは俺が引き受けます。': [
    'MERCENARY', ['您先走吧。这里交给我。', 'Go on ahead. I’ll handle things here.'],
  ],
}

export function localizeReferenceEncounter(encounter: EncounterDefinition, locale: Locale): EncounterDefinition {
  if (locale === 'ja') return encounter
  const battle = Number(encounter.id.split('-').at(-1))
  const text = encounters[battle]
  if (!text) return encounter
  const index = locale === 'zh' ? 0 : 1
  const [name, description] = text
  const number = String(battle).padStart(2, '0')
  return {
    ...encounter,
    name: typeof name === 'string' ? REFERENCE_NAMES[name][locale] : name[index],
    description: description[index],
    chapter: locale === 'zh' ? `第 1 章 · 战斗 ${number}` : `Chapter 1 · Battle ${number}`,
    enemies: encounter.enemies.map((enemy) => ({ ...enemy, name: referenceEnemyName(enemy, locale) })),
    dialogue: encounter.dialogue?.map(({ turn, lines }) => ({
      turn,
      lines: lines.map((line) => {
        const translated = openingDialogue[line.text]
        return translated ? { speaker: REFERENCE_NAMES[translated[0]][locale], text: translated[1][index] } : line
      }),
    })),
  }
}

export function localizeReferenceTrinket(trinket: TrinketDefinition, locale: Locale): TrinketDefinition {
  if (locale === 'ja' || !Object.hasOwn(REFERENCE_TRINKETS, trinket.id)) return trinket
  return { ...trinket, ...REFERENCE_TRINKETS[trinket.id as keyof typeof REFERENCE_TRINKETS][locale] }
}
