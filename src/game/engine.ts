import type {
  BattleState,
  CardInstance,
  EncounterDefinition,
  EnemyState,
} from './types'

export const PLAYER_DEFAULTS = {
  hp: 40,
  maxHp: 40,
  lust: 0,
  maxLust: 80,
  block: 0,
  mana: 3,
  maxMana: 3,
  traits: {},
}

const shuffle = (cards: CardInstance[], random: () => number) => {
  const result = [...cards]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1))
    ;[result[index], result[other]] = [result[other], result[index]]
  }
  return result
}

const isDefeated = (enemy: EnemyState) => enemy.hp <= 0 || enemy.lust >= enemy.maxLust

const drawIntoHand = (
  state: BattleState,
  amount: number,
  random: () => number,
): BattleState => {
  let drawPile = [...state.drawPile]
  let discardPile = [...state.discardPile]
  const hand = [...state.hand]
  for (let count = 0; count < amount && hand.length < 6; count += 1) {
    if (drawPile.length === 0) {
      if (discardPile.length === 0) break
      drawPile = shuffle(discardPile, random)
      discardPile = []
    }
    const card = drawPile.shift()
    if (card) hand.push(card)
  }
  return { ...state, drawPile, discardPile, hand }
}

export const createBattle = (
  deck: CardInstance[],
  encounter: EncounterDefinition,
  random: () => number = Math.random,
): BattleState => {
  const enemies = encounter.enemies.map((enemy, index): EnemyState => ({
    ...enemy,
    instanceId: `${enemy.id}-${index}`,
    maxHp: enemy.hp,
    lust: 0,
    block: 0,
    actionIndex: 0,
    intent: enemy.actions[0],
    traits: { ...(enemy.id === 'wayward' ? { plunder: 20 } : {}) },
  }))
  const state: BattleState = {
    player: { ...PLAYER_DEFAULTS, traits: {} },
    enemies,
    drawPile: shuffle(deck, random),
    hand: [],
    discardPile: [],
    exhaustPile: [],
    turn: 1,
    status: 'active',
    log: '戦闘開始。初期手札5枚を引いた。',
  }
  return drawIntoHand(state, 5, random)
}

const finishBattle = (state: BattleState): BattleState => {
  if (state.status !== 'active') return state
  if (state.player.hp <= 0) return { ...state, status: 'defeat' }
  if (state.enemies.every(isDefeated)) return { ...state, status: 'victory' }
  return state
}

export const playCard = (
  state: BattleState,
  uid: string,
  targetId?: string,
  random: () => number = Math.random,
): BattleState => {
  if (state.status !== 'active') return state
  const card = state.hand.find((item) => item.uid === uid)
  if (!card || card.cost > state.player.mana) return state
  if (card.target === 'enemy' && !targetId) return state
  if (card.implementation === 'placeholder') {
    return { ...state, log: `${card.name} はまだWeb版の効果が未実装です。` }
  }

  let next: BattleState = {
    ...state,
    hand: state.hand.filter((item) => item.uid !== uid),
    player: { ...state.player, mana: state.player.mana - card.cost },
  }
  const targets = card.target === 'all'
    ? next.enemies.filter((enemy) => !isDefeated(enemy))
    : next.enemies.filter((enemy) => enemy.instanceId === targetId && !isDefeated(enemy))

  const applyDamage = (amount: number, times = 1) => {
    next = {
      ...next,
      enemies: next.enemies.map((enemy) => {
        if (!targets.some((target) => target.instanceId === enemy.instanceId)) return enemy
        let hp = enemy.hp
        let block = enemy.block
        for (let hit = 0; hit < times; hit += 1) {
          const blocked = Math.min(block, amount)
          block -= blocked
          hp = Math.max(0, hp - (amount - blocked))
        }
        return { ...enemy, hp, block }
      }),
    }
  }

  switch (card.effect.kind) {
    case 'damage': {
      const target = targets[0]
      const hasCondition = card.effect.condition && target?.traits[card.effect.condition]
      applyDamage(card.effect.amount * (hasCondition ? card.effect.multiplier || 1 : 1))
      break
    }
    case 'damage-times':
      applyDamage(card.effect.amount, card.effect.times || 1)
      break
    case 'damage-block':
      applyDamage(card.effect.amount)
      next = { ...next, player: { ...next.player, block: next.player.block + (card.effect.block || 0) } }
      break
    case 'block':
      next = { ...next, player: { ...next.player, block: next.player.block + card.effect.amount } }
      break
    case 'lust':
      next = {
        ...next,
        enemies: next.enemies.map((enemy) =>
          targets.some((target) => target.instanceId === enemy.instanceId)
            ? { ...enemy, lust: Math.min(enemy.maxLust, enemy.lust + card.effect.amount) }
            : enemy,
        ),
      }
      break
    case 'trait':
      next = {
        ...next,
        enemies: next.enemies.map((enemy) =>
          card.target === 'enemy' && targets.some((target) => target.instanceId === enemy.instanceId)
            ? { ...enemy, traits: { ...enemy.traits, [card.effect.trait || 'trait']: card.effect.amount } }
            : enemy,
        ),
        player: card.target === 'self'
          ? { ...next.player, traits: { ...next.player.traits, [card.effect.trait || 'trait']: card.effect.amount } }
          : next.player,
      }
      break
    case 'draw':
      next = drawIntoHand(next, card.effect.amount, random)
      break
    default:
      return state
  }

  if (card.exhaust) {
    next = { ...next, exhaustPile: [...next.exhaustPile, card] }
  } else {
    next = { ...next, discardPile: [...next.discardPile, card] }
  }
  return finishBattle({ ...next, log: `${card.name} を使用した。` })
}

export const endTurn = (
  state: BattleState,
  random: () => number = Math.random,
): BattleState => {
  if (state.status !== 'active') return state
  const retained = state.hand.filter((card) => card.retain)
  let next: BattleState = {
    ...state,
    hand: retained,
    discardPile: [...state.discardPile, ...state.hand.filter((card) => !card.retain)],
  }

  let playerBlock = next.player.block
  let playerHp = next.player.hp
  let playerLust = next.player.lust
  let escaped = false
  next.enemies.forEach((enemy) => {
    if (isDefeated(enemy)) return
    switch (enemy.intent.kind) {
      case 'damage': {
        const blocked = Math.min(playerBlock, enemy.intent.value)
        playerBlock -= blocked
        playerHp = Math.max(0, playerHp - (enemy.intent.value - blocked))
        break
      }
      case 'lust':
        playerLust += enemy.intent.value
        if (playerLust >= next.player.maxLust) playerLust = 0
        break
      case 'block':
        break
      case 'escape':
        escaped = enemy.id === 'wayward'
        break
    }
  })

  next = {
    ...next,
    player: {
      ...next.player,
      hp: playerHp,
      lust: playerLust,
      block: 0,
      mana: next.player.maxMana,
    },
    enemies: next.enemies.map((enemy) => {
      if (isDefeated(enemy)) return enemy
      const blockGain = enemy.intent.kind === 'block' ? enemy.intent.value : 0
      const actionIndex = (enemy.actionIndex + 1) % enemy.actions.length
      return {
        ...enemy,
        block: blockGain,
        actionIndex,
        intent: enemy.actions[actionIndex],
      }
    }),
    turn: next.turn + 1,
    status: escaped ? 'escape' : next.status,
    log: `ターン${next.turn + 1}。敵の行動が完了した。`,
  }
  next = finishBattle(next)
  return next.status === 'active' ? drawIntoHand(next, 5, random) : next
}

