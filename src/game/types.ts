export type CardType = 'ACTION' | 'SKILL' | 'POWER' | 'SPECIAL' | 'DEVICE' | 'STATUS' | 'ITEM'
export type CardTarget = 'self' | 'enemy' | 'all' | 'everyone'
export type CardImplementation = 'implemented' | 'placeholder'

export type CardEffect = {
  kind: 'damage' | 'damage-times' | 'damage-block' | 'block' | 'lust' | 'trait' | 'draw' | 'unsupported'
  amount: number
  times?: number
  block?: number
  trait?: string
  condition?: string
  multiplier?: number
}

export type CardDefinition = {
  id: string
  name: string
  type: CardType
  cost: number
  target: CardTarget
  detail: string
  description: string
  icon: string
  retain: boolean
  exhaust: boolean
  swift: boolean
  tags: string[]
  implementation: CardImplementation
  effect: CardEffect
}

export type CardInstance = CardDefinition & { uid: string }

export type EnemyAction = {
  kind: 'damage' | 'lust' | 'block' | 'escape'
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
  actions: EnemyAction[]
}

export type EnemyState = EnemyDefinition & {
  instanceId: string
  maxHp: number
  lust: number
  block: number
  actionIndex: number
  intent: EnemyAction
  traits: Record<string, number>
}

export type EncounterDefinition = {
  id: string
  name: string
  chapter: string
  description: string
  background: string
  enemies: EnemyDefinition[]
}

export type BattlePlayer = {
  hp: number
  maxHp: number
  lust: number
  maxLust: number
  block: number
  mana: number
  maxMana: number
  traits: Record<string, number>
}

export type BattleState = {
  player: BattlePlayer
  enemies: EnemyState[]
  drawPile: CardInstance[]
  hand: CardInstance[]
  discardPile: CardInstance[]
  exhaustPile: CardInstance[]
  turn: number
  status: 'active' | 'victory' | 'defeat' | 'escape'
  log: string
}

