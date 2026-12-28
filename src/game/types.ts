import type { RuleStep } from './modRules'

export type CardType = 'ACTION' | 'SKILL' | 'POWER' | 'SPECIAL' | 'DEVICE' | 'STATUS' | 'ITEM'
export type CardTarget = 'self' | 'enemy' | 'all' | 'everyone'

export type CardEffect = {
  kind: 'damage' | 'damage-all' | 'damage-times' | 'damage-block' | 'block' | 'lust' | 'lust-reduce' | 'heal' | 'heal-trait' | 'trait' | 'draw' | 'chant' | 'unplayable' | 'none'
    | 'choose-discard' | 'draw-discard' | 'damage-discard' | 'choose-draw' | 'choose-free'
    | 'discard-all-block' | 'howl' | 'heal-lust' | 'actuator' | 'damage-lust-reduce' | 'block-damage' | 'rules'
  steps?: RuleStep[]
  amount: number
  amountTrait?: number
  times?: number
  block?: number
  trait?: string
  stacks?: number
  condition?: string
  multiplier?: number
  attackBonus?: 'guarded' | 'attacking'
  bonusRate?: number
  percent?: boolean
  chantCard?: string
  chantEffect?: 'damage-all' | 'block' | 'trait'
  polarity?: 0 | 1 | 2
  immediateBlock?: number
  immediateDraw?: number
  triggerPolarity?: boolean
  draw?: number
  selfLust?: number
  handLust?: number
  handLustOnAction?: boolean
  exhaustTrait?: string
  exhaustStacks?: number
}

export type Locale = 'ja' | 'zh' | 'en'
export type Translations<T> = Partial<Record<Locale, Partial<T>>>

export type CardDefinition = {
  translations?: Translations<Pick<CardDefinition, 'name' | 'detail' | 'description'>>
  source?: string
  sound?: string
  conditionSound?: string
  id: string
  name: string
  type: CardType
  cost: number
  target: CardTarget
  detail: string
  description: string
  tooltipTraits?: string[]
  persistent?: boolean
  selfDestruct?: boolean
  icon: string
  retain: boolean
  exhaust: boolean
  swift: boolean
  tags: string[]
  canPlay: boolean
  battleOnly?: boolean
  forbid?: CardType[]
  effect: CardEffect
}

export type CardInstance = CardDefinition & { uid: string; turnCost?: number; drawCount?: number }

export type TraitDefinition = {
  translations?: Translations<Pick<TraitDefinition, 'name' | 'tooltip'>>
  icon?: { src: string; x: number; y: number }
  id: string
  name: string
  tooltip: string
  type: number
  expirationType: number
  canExpire: boolean
  canStack: boolean
}

export type EnemyAction = {
  hitIntervalMs?: number
  soundEachHit?: boolean
  turns?: readonly number[]
  teamLust?: number
  pureDamage?: boolean
  removeApparition?: boolean
  lustToActor?: readonly [number, number]
  ropeVariants?: boolean
  conditional?: boolean
  summons?: EnemyDefinition[]
  addCard?: { id: string; pile: 'hand' | 'discardPile' | 'drawPile'; depart?: boolean; copies?: number }
  playerBlock?: number
  damageFromBlock?: boolean
  selfLust?: boolean
  debuff?: boolean
  selfHeal?: number
  selfLustReduce?: number
  playerHeal?: number
  pureLust?: boolean
  weight?: number
  selfBlock?: number
  nextAllyBlock?: number
  stripsOutfit?: boolean
  intentIcon?: string
  selfTrait?: { id: string; stacks: number }
  allyTrait?: { id: string; stacks: number }
  sound?: string
  soundAtWindup?: boolean
  kind: 'damage' | 'lust' | 'block' | 'buff' | 'escape' | 'rules'
  steps?: RuleStep[]
  hits?: number
  guardAllies?: boolean
  playerTrait?: { id: string; stacks: number }
  lustAction?: boolean
  value: number
  label: string
  trait?: string
}

export type EnemyDefinition = {
  id: string
  name: string
  hp: number
  maxLust: number
  image: string
  position: number
  layout?: { centerY: number; width: number; height: number; spriteX: number; spriteY: number; intentY: number; statsY: number; spriteScale?: number; intentX?: number; statsX?: number; fitSprite?: boolean }
  actions: EnemyAction[]
  initialTraits?: Record<string, number>
  initialBlock?: number
  actionPattern?: 'deer' | 'unicorn' | 'alternating' | 'lust-weighted' | 'riflebird' | 'control-pillar' | 'charging-unicorn' | 'vine' | 'bear' | 'caster' | 'lancer' | 'ropeman' | 'boss-wolf' | 'goat' | 'keeper' | 'bandana4' | 'spirit-hand' | 'ghost'
  initialHp?: number
  lustActionWeight?: number
  noConsecutiveLustAction?: boolean
  escapeTurn?: number
  initialActionIndex?: number
}

export type EnemyState = EnemyDefinition & {
  instanceId: string
  maxHp: number
  lust: number
  block: number
  actionIndex: number
  intent: EnemyAction
  traits: Record<string, number>
  interrupted?: boolean
  dances?: number
  attackHits?: number
  lastNormalAction?: number
  chaosMultiplier?: number
  summonedBy?: string
  usedOpeningAction?: boolean
  enraged?: boolean
}

export type EncounterDefinition = {
  initialPlayerTraits?: Record<string, number>
  dialogue?: { turn: number; lines: DialogueLine[] }[]
  source?: string
  id: string
  name: string
  chapter: string
  description: string
  background: string
  enemies: EnemyDefinition[]
}

export type DialogueLine = { speaker: string; text: string }

export type BattlePlayer = {
  lustTakenMultiplier?: number
  integrity: 0 | 1 | 2 | 3
  hp: number
  maxHp: number
  lust: number
  maxLust: number
  block: number
  mana: number
  maxMana: number
  traits: Record<string, number>
  polarity: 0 | 1 | 2
  polarityStacks: number
}

export type DamageHit = {
  target: { kind: 'player' } | { kind: 'enemy'; enemy: EnemyState }
  amount: number
}

export type CardChoice = {
  candidates: CardInstance[]
  count: number
  playedCard?: CardInstance
  playedTargetId?: string
} & (
  | { kind: 'discard'; draw?: number; block?: number; blockAlreadyModified?: boolean; drawBeforeDiscardingSelection?: boolean }
  | { kind: 'draw' | 'free' }
)

export type PileAddition = { id: number; pile: 'drawPile' | 'discardPile'; cards: CardInstance[] }

export type BattleState = {
  locale: Locale
  generatedEnemyCards?: number
  pileAdditions?: PileAddition[]
  startingDeckIds?: readonly string[]
  dialogue?: (DialogueLine & { id: number })[]
  encounterDialogue?: EncounterDefinition['dialogue']
  trinkets?: readonly string[]
  modTrinkets?: readonly ModTrinketDefinition[]
  choice?: CardChoice
  player: BattlePlayer
  enemies: EnemyState[]
  drawPile: CardInstance[]
  hand: CardInstance[]
  discardPile: CardInstance[]
  exhaustPile: CardInstance[]
  turn: number
  status: 'active' | 'victory' | 'defeat' | 'escape'
  log: { kind: 'start' } | { kind: 'played'; name: string } | { kind: 'turn'; turn: number }
  chanting: Array<{ card: CardDefinition }>
}

export type TrinketId = 'blindfold' | 'coin_of_misfortune' | 'rope_armor' | 'slime_core' | 'wolf_bracelet'

export type TrinketEvent = 'battle-start' | 'card-drawn' | 'card-played'

export type TrinketDefinition = {
  id: string
  name: string
  description: string
  source: string
  icon?: string
}

export type ModTrinketDefinition = TrinketDefinition & { triggers: Partial<Record<TrinketEvent, RuleStep[]>> }

