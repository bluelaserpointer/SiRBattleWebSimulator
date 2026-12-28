import { BATTLE_ONLY_CARDS, CARDS } from '../data/catalog.generated'
import { localize } from '../data/localization'
import { getStartingHp, getStartingLust, normalizePlayerSetup, PLAYER_SETUP_DEFAULTS } from './playerSetup'
import type { PlayerSetup } from './playerSetup'
import type { Locale } from './types'
import { runRules } from './modRules'
import type { RuleStep } from './modRules'
import type {
  BattleState,
  CardChoice,
  CardDefinition,
  CardInstance,
  BattlePlayer,
  DamageHit,
  DialogueLine,
  EncounterDefinition,
  EnemyAction,
  EnemyDefinition,
  EnemyState,
  ModTrinketDefinition,
  PileAddition,
  TrinketEvent,
  TrinketId,
} from './types'

const LUST_TAKEN_BY_INTEGRITY = [1.5, 1.25, 1.25, 1]
const LUST_DEALT_BY_STATE = [1, 1.25, 1.5, 1.5]

export const PLAYER_DEFAULTS = {
  integrity: PLAYER_SETUP_DEFAULTS.integrity,
  hp: PLAYER_SETUP_DEFAULTS.maxHp,
  maxHp: PLAYER_SETUP_DEFAULTS.maxHp,
  lust: 0,
  maxLust: PLAYER_SETUP_DEFAULTS.maxLust,
  block: 0,
  mana: 3,
  maxMana: 3,
  traits: {},
  polarity: 0 as const,
  polarityStacks: 0,
}

const shuffle = (cards: CardInstance[], random: () => number) => {
  const result = [...cards]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1))
    ;[result[index], result[other]] = [result[other], result[index]]
  }
  return result
}

export const isDefeated = (enemy: EnemyState) => enemy.hp <= 0 && !enemy.traits.remorse

const addTrait = (traits: Record<string, number>, id: string, stacks: number) => ({
  ...traits,
  [id]: (traits[id] || 0) + stacks,
})

function reduceTrait(traits: Record<string, number>, id: string, stacks = 1) {
  const value = (traits[id] || 0) - stacks
  const remaining = { ...traits }
  if (value > 0) remaining[id] = value
  else delete remaining[id]
  return remaining
}

const damageDealt = (amount: number, traits: Record<string, number>, multiplier = 1) => {
  let value = amount + (traits.strength || 0) - (traits.enfeebled || 0)
  if (traits.weak) value *= 0.75
  if (traits.prostration) value *= 0.2
  return Math.max(0, Math.floor(value * multiplier))
}

const damageTaken = (amount: number, traits: Record<string, number>) => {
  let value = amount - (traits.scales || 0)
  if (traits.vulnerable) value *= 1.5
  if (traits.prostration) value *= 2
  if (traits.soar) value *= 1 - Math.min(2, traits.soar) * .5
  return Math.max(0, Math.min(traits.apparition ? 1 : Infinity, Math.floor(value)))
}

const isOppositePolarity = (card: CardDefinition, player: BattlePlayer) =>
  Boolean(player.polarity && card.effect.polarity && player.polarity !== card.effect.polarity)

export const getCardCost = (card: CardDefinition & { turnCost?: number }, state: BattleState) =>
  isOppositePolarity(card, state.player) ? 0 : card.turnCost ?? card.cost

function getChantAmount(card: CardDefinition, player: BattlePlayer) {
  const { amount, chantEffect, polarity } = card.effect
  if (chantEffect === 'damage-all') {
    const damage = damageDealt(amount, player.traits)
    if (isOppositePolarity(card, player)) return Math.floor(damage / 2)
    return polarity && polarity === player.polarity ? damage * 2 : damage
  }
  if (chantEffect === 'block') {
    const block = modifyBlock(amount, player.traits)
    return isOppositePolarity(card, player) ? Math.floor(block / 2) : block
  }
  return amount
}

const DAMAGE_NUMBER = /\d+(?=(?:\[\/color\])?\s*(?:点\s*)?(?:ダメージ|伤害|damage))/i
const BLOCK_NUMBER = /\d+(?=(?:\[\/color\])?\s*(?:の|点)?\s*(?:ブロック|护甲|block|armor))/gi
const LUST_NUMBER = /\d+(?=(?:\[\/color\])?\s*(?:の|点)?\s*(?:淫欲|欲望|lust))/gi

function attackDamage(card: CardDefinition, amount: number, player: BattlePlayer, enemy?: EnemyState) {
  const dealt = damageDealt(amount, player.traits)
  if (!enemy) return dealt
  const { attackBonus, bonusRate, condition, multiplier } = card.effect
  const bonus = attackBonus === 'guarded' ? enemy.block > 0
    : attackBonus === 'attacking' && getEnemyIntent(enemy, player).kind === 'damage'
  const conditional = condition && enemy.traits[condition] ? multiplier ?? 1 : 1
  return damageTaken(Math.floor(dealt * conditional * (bonus ? 1 + (bonusRate ?? 0) / 100 : 1)), enemy.traits)
}

export function getBattleCardDetail(card: CardDefinition, state: BattleState, target?: EnemyState) {
  const { detail, effect } = card
  const { player } = state
  switch (effect.kind) {
    case 'chant': {
      const amount = getChantAmount(card, player)
      if (effect.chantEffect === 'damage-all') return detail.replace(DAMAGE_NUMBER, String(amount))
      if (effect.chantEffect !== 'block') return detail
      const values = effect.immediateBlock === undefined ? [amount] : [modifyBlock(effect.immediateBlock, player.traits), amount]
      return detail.replace(BLOCK_NUMBER, (number) => String(values.shift() ?? number))
    }
    case 'damage':
    case 'damage-all':
    case 'damage-times':
    case 'damage-discard':
    case 'damage-lust-reduce':
    case 'damage-block': {
      const damage = detail.replace(DAMAGE_NUMBER, String(attackDamage(card, effect.amount, player, target)))
      return effect.block === undefined ? damage : damage.replace(BLOCK_NUMBER, String(modifyBlock(effect.block, player.traits)))
    }
    case 'block-damage': {
      const amount = attackDamage(card, player.block, player, target)
      return `${detail}\n${{ ja: `現在のダメージ：${amount}`, zh: `当前伤害：${amount}`, en: `Current damage: ${amount}` }[state.locale]}`
    }
    case 'block':
    case 'discard-all-block':
      return detail.replace(BLOCK_NUMBER, String(modifyBlock(effect.amount, player.traits)))
    case 'choose-discard':
      return effect.block === undefined ? detail : detail.replace(BLOCK_NUMBER, String(modifyBlock(effect.block, player.traits)))
    case 'lust': {
      const amount = playerLustDealt(player, effect.amount)
      return detail.replace(LUST_NUMBER, String(target ? enemyLustTaken(target, amount) : amount))
    }
    case 'actuator': {
      const outgoing = playerLustDealt(player, effect.amount)
      const values = [
        player.traits.post_nut_clarity ? 0 : modifyLustTaken(effect.selfLust ?? 0, player),
        !target ? outgoing : target.id === 'control_pillar' ? enemyLustTaken(target, outgoing) : 0,
      ]
      return detail.replace(LUST_NUMBER, (number) => String(values.shift() ?? number))
    }
    default:
      return detail
  }
}

export const canPlayCard = (card: CardInstance, state: BattleState) =>
  state.status === 'active' && !state.choice && card.canPlay
  && !state.hand.some((item) => item.forbid?.includes(card.type))
  && state.player.mana >= getCardCost(card, state)

function makeRopeVariants(previousId: number, variants: number[], locale: Locale): CardInstance[] {
  const rope = localize<CardDefinition>(CARDS.find(({ id }) => id === 'rope')!, locale)
  return variants.map((variant, index) => {
    const card = { ...rope, uid: `enemy-card-${previousId + index + 1}` }
    if (variant === 0) return { ...card, cost: 2 }
    if (variant === 1) return { ...card, retain: true, detail: `${card.detail}\n${{ ja: '「保持」', zh: '[保留]', en: '[Retain]' }[locale]}` }
    return { ...card, selfDestruct: true, canPlay: false, detail: `${card.detail}\n${{ ja: '「自滅」', zh: '[自毁]', en: '[Self-destruct]' }[locale]}` }
  })
}

function recordPileAddition(state: BattleState, pile: PileAddition['pile'], cards: CardInstance[]): BattleState {
  if (!cards.length) return state
  const additions = state.pileAdditions ?? []
  return { ...state, pileAdditions: [...additions.slice(-63), { id: (additions.at(-1)?.id ?? 0) + 1, pile, cards }] }
}

function takeDrawCards(state: BattleState, amount: number, random: () => number) {
  let drawPile = [...state.drawPile]
  let discardPile = [...state.discardPile]
  let generatedEnemyCards = state.generatedEnemyCards ?? 0
  let next = state
  const cards: CardInstance[] = []
  for (let count = 0; count < amount; count += 1) {
    if (!drawPile.length) {
      if (!discardPile.length) break
      drawPile = shuffle(discardPile, random)
      discardPile = state.enemies.some((enemy) => !isDefeated(enemy) && enemy.traits.twisted_rope)
        ? makeRopeVariants(generatedEnemyCards++, [Math.floor(random() * 3)], state.locale) : []
      next = recordPileAddition(next, 'discardPile', discardPile)
    }
    const card = drawPile.shift()
    if (card) cards.push(card)
  }
  return { cards, state: { ...next, drawPile, discardPile, generatedEnemyCards } }
}

const drawIntoHand = (state: BattleState, amount: number, random: () => number, onDamage?: (hit: DamageHit) => void): BattleState => {
  const draw = takeDrawCards(state, Math.min(amount, 6 - state.hand.length), random)
  return addDrawnCards(draw.state, draw.cards, random, onDamage)
}

function addDialogue(state: BattleState, lines: DialogueLine[]): BattleState {
  if (!lines.length) return state
  const previous = state.dialogue ?? []
  const id = previous.at(-1)?.id ?? 0
  return { ...state, dialogue: [...previous, ...lines.map((line, index) => ({ ...line, id: id + index + 1 }))].slice(-64) }
}

function addEncounterDialogue(state: BattleState) {
  return addDialogue(state, state.encounterDialogue?.filter(({ turn }) => turn === state.turn).flatMap(({ lines }) => lines) ?? [])
}

function addDrawnCards(state: BattleState, cards: CardInstance[], random: () => number, onDamage?: (hit: DamageHit) => void): BattleState {
  return cards.reduce((current, card) => {
    const block = current.trinkets?.includes('rope_armor') && card.id === 'rope' ? 5 : 0
    const drawn = { ...card, drawCount: (card.drawCount ?? 0) + 1 }
    const next = { ...current, hand: [...current.hand, drawn], player: { ...current.player, block: current.player.block + block } }
    return dispatchTrinkets(next, current, 'card-drawn', random, { card: drawn, onDamage })
  }, state)
}

function startingActions(enemy: EnemyDefinition, random: () => number) {
  if (enemy.actionPattern !== 'unicorn') return enemy.actions
  const key = Math.floor(random() * 27)
  const attacks = [1, 3, 9].map((weight) => {
    const hits = Math.floor(key / weight) % 3 + 1
    return { ...enemy.actions[0], value: Math.floor(18 / hits), hits }
  })
  return [...attacks, enemy.actions[1]]
}

function weightedActionIndex(enemy: EnemyDefinition, lust: number, random: () => number, previous?: EnemyAction) {
  const lustAction = random() < (enemy.lustActionWeight ?? 1.25) * lust / enemy.maxLust &&
    !(enemy.noConsecutiveLustAction && previous?.lustAction)
  const candidates = enemy.actions.flatMap((action, index) =>
    !action.conditional && !action.damageFromBlock && (action.weight ?? 1) > 0 &&
    Boolean(action.lustAction) === lustAction ? [{ index, weight: action.weight ?? 1 }] : [])
  let roll = random() * candidates.reduce((sum, { weight }) => sum + weight, 0)
  for (const { index, weight } of candidates) {
    roll -= weight
    if (roll < 0) return index
  }
  return candidates.at(-1)?.index ?? 0
}

function nextActionIndex(enemy: EnemyState, turn: number, random: () => number, livingCount: number) {
  const timed = enemy.actions.findIndex((action) => action.turns?.includes(turn + 1))
  if (timed >= 0) return timed
  if (enemy.actionPattern === 'ghost') return 2
  if (enemy.actionPattern === 'spirit-hand') {
    return enemy.usedOpeningAction ? weightedActionIndex(enemy, enemy.lust, random) : 0
  }
  if (enemy.actionPattern === 'keeper') {
    if (enemy.hp <= 0 && enemy.traits.remorse) return 0
    if (enemy.traits.apparition) return 1
    if (enemy.traits.post_nut_clarity > 1) return 2
    return (Object.hasOwn(enemy.traits, 'obsession') ? 5 : 3) + (random() < .5 ? 0 : 1)
  }
  if (enemy.actionPattern === 'bandana4') {
    if (turn + 1 >= 10) return 6
    if (turn + 1 <= 3) return 1
    return weightedActionIndex(enemy, enemy.lust, random, enemy.intent)
  }
  if (enemy.actionPattern === 'boss-wolf' && enemy.lust >= 60 && !enemy.usedOpeningAction) return 3
  if (enemy.actionPattern === 'goat') {
    if (!enemy.usedOpeningAction) return 0
    if ((turn + 1) % 3 === 1) return 3
    return enemy.lastNormalAction === undefined ? (random() < .5 ? 1 : 2) : 3 - enemy.lastNormalAction
  }
  if (enemy.actionPattern === 'caster' && enemy.traits.charging) return 4
  if (enemy.actionPattern === 'ropeman') {
    if (!enemy.usedOpeningAction) return 0
    if (livingCount === 1) return 4
  }
  if (enemy.actionPattern === 'bear' && enemy.traits.barricade) return 3
  if (enemy.escapeTurn !== undefined) {
    return turn + 1 >= enemy.escapeTurn ? Math.max(0, enemy.actions.findIndex(({ kind }) => kind === 'escape')) : 0
  }
  if (enemy.actionPattern === 'unicorn') return Math.min(turn, enemy.actions.length - 1)
  if (enemy.actionPattern === 'charging-unicorn') {
    if (enemy.traits.charging) return 2
    return random() < 1.25 * enemy.lust / enemy.maxLust ? 1 : 0
  }
  if (enemy.actionPattern === 'vine') return ((enemy.lastNormalAction ?? -1) + 1) % 3
  if (enemy.actionPattern === 'control-pillar') return turn % 2 === 1 ? 1 : 2
  if (enemy.actionPattern === 'riflebird') {
    if (random() < 1.25 * enemy.lust / enemy.maxLust) return 3
    if (enemy.traits.charging) return 1
    return enemy.traits.soar >= 2 ? 0 : 2
  }
  if (enemy.actionPattern === 'deer') {
    return enemy.actionIndex === 0 && random() < (enemy.lustActionWeight ?? .75) * enemy.lust / enemy.maxLust ? 1 : 0
  }
  if (enemy.actionPattern === 'lust-weighted' || enemy.actionPattern === 'bear' ||
    enemy.actionPattern === 'caster' || enemy.actionPattern === 'lancer' || enemy.actionPattern === 'ropeman' || enemy.actionPattern === 'boss-wolf') {
    return weightedActionIndex(enemy, enemy.lust, random, enemy.intent)
  }
  return (enemy.actionIndex + 1) % enemy.actions.length
}

function instantiateEnemy(enemy: EnemyDefinition, index: number, random: () => number): EnemyState {
  const actions = startingActions(enemy, random)
  const actionIndex = enemy.initialActionIndex ?? (
    enemy.actionPattern === 'lust-weighted' || enemy.actionPattern === 'bear' ||
    enemy.actionPattern === 'lancer' || enemy.actionPattern === 'boss-wolf'
      ? weightedActionIndex(enemy, 0, random) : 0)
  return {
    ...enemy, actions, instanceId: `${enemy.id}-${index}`, maxHp: enemy.hp, hp: enemy.initialHp ?? enemy.hp, lust: 0,
    block: enemy.initialBlock ?? 0, actionIndex, intent: actions[actionIndex],
    traits: { ...enemy.initialTraits }, chaosMultiplier: enemy.initialTraits?.chaos ? rollChaos(random) : undefined,
  }
}

export const createBattle = (
  deck: CardInstance[],
  encounter: EncounterDefinition,
  random: () => number = Math.random,
  trinkets: readonly TrinketId[] = [],
  modTrinkets: readonly ModTrinketDefinition[] = [],
  locale: Locale = 'ja',
  playerSetup: PlayerSetup = PLAYER_SETUP_DEFAULTS,
): BattleState => {
  const { maxHp, hpPercent, maxLust, lustPercent, integrity } = normalizePlayerSetup(playerSetup)
  const enemies = encounter.enemies.map((enemy, index) => instantiateEnemy(enemy, index, random))
  const state: BattleState = {
    locale,
    startingDeckIds: deck.map(({ id }) => id),
    encounterDialogue: encounter.dialogue,
    trinkets: [...trinkets, ...modTrinkets.map(({ id }) => id)],
    modTrinkets,
    player: {
      ...PLAYER_DEFAULTS,
      maxHp,
      hp: getStartingHp(maxHp, hpPercent),
      maxLust,
      lust: getStartingLust(maxLust, lustPercent),
      integrity,
      traits: { ...encounter.initialPlayerTraits },
    },
    enemies,
    drawPile: shuffle(deck.map((card) => localize<CardInstance>(card, locale)), random),
    hand: [],
    discardPile: [],
    exhaustPile: [],
    turn: 1,
    status: 'active',
    log: { kind: 'start' },
    chanting: [],
  }
  if (trinkets.includes('blindfold')) {
    state.player.mana += 1
    state.player.maxMana += 1
    state.player.lustTakenMultiplier = 1.5
  }
  if (trinkets.includes('wolf_bracelet')) {
    state.player.hp -= 1
    state.player.traits.strength = 2
  }
  const openingDialogue = addEncounterDialogue(state)
  const started = finishBattle(dispatchTrinkets(openingDialogue, openingDialogue, 'battle-start', random))
  if (started.status !== 'active') return started
  const opening = finishBattle(drawIntoHand(started, started.player.traits.asleep ? 0 : 5, random))
  if (opening.status === 'active' && trinkets.includes('coin_of_misfortune') && opening.hand.length) {
    opening.choice = { kind: 'discard', count: 1, candidates: opening.hand }
    if (opening.hand.length === 1) return chooseBattleCards(opening, [opening.hand[0].uid], random)
  }
  return opening
}

function resolveEnemyDeaths(state: BattleState): BattleState {
  if (!state.player.traits.bless_rope && state.enemies.some((enemy) => isDefeated(enemy) && enemy.actionPattern === 'goat')) {
    state = { ...state, player: { ...state.player, traits: addTrait(state.player.traits, 'bless_rope', 1) } }
  }
  const deadCasters = new Set(state.enemies.filter((enemy) => isDefeated(enemy) && enemy.actionPattern === 'caster')
    .map(({ instanceId }) => instanceId))
  if (deadCasters.size && state.enemies.some((enemy) => enemy.summonedBy && deadCasters.has(enemy.summonedBy))) {
    state = { ...state, enemies: state.enemies.map((enemy) =>
      enemy.summonedBy && deadCasters.has(enemy.summonedBy) && enemy.actionPattern === 'lancer'
        ? { ...enemy, summonedBy: undefined, actions: enemy.actions.map((action, index) =>
          index === 0 ? { ...action, weight: 0 } : index === 2 ? { ...action, weight: 2 } : action) }
        : enemy) }
  }
  if (state.player.traits.constrict && state.enemies.some((enemy) =>
    enemy.id === 'snake' && (isDefeated(enemy) || enemy.traits.post_nut_clarity))) {
    state = { ...state, player: { ...state.player, traits: reduceTrait(state.player.traits, 'constrict', state.player.traits.constrict) } }
  }
  const screams = state.enemies.filter((enemy) => isDefeated(enemy) && enemy.traits.bat_scream).length
  if (!screams) return state
  return {
    ...state,
    enemies: state.enemies.map((enemy) => ({
      ...enemy,
      traits: isDefeated(enemy) ? reduceTrait(enemy.traits, 'bat_scream')
        : addTrait(enemy.traits, 'strength', screams),
    })),
  }
}

const finishBattle = (state: BattleState): BattleState => {
  state = resolveEnemyDeaths(state)
  if (state.status !== 'active') return state
  if (state.player.hp <= 0) return { ...state, status: 'defeat' }
  if (state.enemies.every(isDefeated)) return { ...state, status: 'victory' }
  return state
}

function damageEnemy(
  enemy: EnemyState,
  amount: number,
  times: number,
  onDamage?: (hit: DamageHit) => void,
  onHealthLost?: () => void,
): EnemyState {
  let { hp, block, traits } = enemy
  for (let hit = 0; hit < times && hp > 0; hit += 1) {
    onDamage?.({ target: { kind: 'enemy', enemy }, amount })
    const blocked = Math.min(block, amount)
    block -= blocked
    const healthLost = amount - blocked
    hp = Math.max(0, hp - healthLost)
    if (healthLost > 0) {
      if (traits.bearing) traits = addTrait(traits, 'delay_armor', 3)
      onHealthLost?.()
    }
  }
  if (hp < enemy.hp && enemy.traits.charging && (enemy.actionPattern === 'riflebird' ||
    enemy.actionPattern === 'charging-unicorn' || enemy.actionPattern === 'caster')) {
    traits = reduceTrait(traits, 'charging', traits.charging)
    if (traits.soar) traits = reduceTrait(traits, 'soar', traits.soar)
    return { ...enemy, hp, block, traits, interrupted: true }
  }
  return { ...enemy, hp, block, traits }
}

export const playCard = (
  state: BattleState,
  uid: string,
  targetId?: string,
  random: () => number = Math.random,
  onDamage?: (hit: DamageHit) => void,
  onInstantChant?: (card: CardDefinition) => void,
): BattleState => {
  const card = state.hand.find((item) => item.uid === uid)
  if (!card || !canPlayCard(card, state)) return state
  if (card.target === 'enemy' && !state.enemies.some((enemy) => enemy.instanceId === targetId && !isDefeated(enemy))) return state
  const cost = getCardCost(card, state)
  const spendsPolarity = card.swift !== true && state.player.polarity !== 0

  let next: BattleState = {
    ...state,
    hand: state.hand.filter((item) => item.uid !== uid),
    player: {
      ...state.player,
      mana: state.player.mana - cost + (spendsPolarity && state.player.polarity === 2 ? 1 : 0),
      // Godot keeps the polarity active through the last card's effects, even at zero stacks.
      polarityStacks: state.player.polarityStacks - (spendsPolarity ? 1 : 0),
    },
  }
  if (card.id === 'crotch_rope' && next.enemies.some((enemy) =>
    !isDefeated(enemy) && enemy.actionPattern === 'ropeman' && !enemy.enraged)) {
    next = { ...next, enemies: next.enemies.map((enemy) => isDefeated(enemy) ? enemy : {
      ...enemy, enraged: enemy.actionPattern === 'ropeman' || enemy.enraged, traits: addTrait(enemy.traits, 'strength', 3),
    }) }
  }
  if (card.id === 'rope') {
    next = { ...next, enemies: next.enemies.map((enemy) =>
      /^bandana_man_[123]$/.test(enemy.id) && !isDefeated(enemy) ? { ...enemy, lust: Math.max(0, enemy.lust - 10) } : enemy) }
  }
  const targets = card.target === 'all' || card.target === 'everyone'
    ? next.enemies.filter((enemy) => !isDefeated(enemy))
    : next.enemies.filter((enemy) => enemy.instanceId === targetId && !isDefeated(enemy))

  let hitsThroughBlock = 0
  const damage = (enemy: EnemyState, amount: number, times: number) => {
    return damageEnemy(enemy, attackDamage(card, amount, next.player, enemy), times, onDamage, () => { hitsThroughBlock += 1 })
  }
  const applyDamage = (amount: number, times = 1) => {
    next = {
      ...next,
      enemies: next.enemies.map((enemy) => {
        if (!targets.some((target) => target.instanceId === enemy.instanceId)) return enemy
        return damage(enemy, amount, times)
      }),
    }
  }

  const requestChoice = (choice: CardChoice) => {
    const count = Math.min(choice.count, choice.candidates.length)
    if (count) next = { ...next, choice: { ...choice, count } }
    else if (choice.kind === 'discard') next = resolveDiscardChoice(next, choice, [], random)
  }

  switch (card.effect.kind) {
    case 'rules':
      next = applyRuleEffects(next, state, card.effect.steps ?? [], random, {
        card, targetId, onDamage, onEnemyHealthLost: () => { hitsThroughBlock += 1 },
      })
      break
    case 'none':
      break
    case 'unplayable':
      return state
    case 'block-damage':
      applyDamage(next.player.block)
      break
    case 'damage-lust-reduce':
      applyDamage(card.effect.amount)
      next = { ...next, player: { ...next.player, lust: Math.max(0, next.player.lust - (card.effect.selfLust ?? 0)) } }
      break
    case 'damage-discard':
      applyDamage(card.effect.amount)
      requestChoice({ kind: 'discard', candidates: next.hand, count: 1 })
      break
    case 'choose-discard':
      requestChoice({ kind: 'discard', candidates: next.hand, count: card.effect.amount, block: card.effect.block, draw: card.effect.draw })
      break
    case 'draw-discard':
      next = drawIntoHand(next, card.effect.draw ?? 0, random, onDamage)
      requestChoice({ kind: 'discard', candidates: next.hand, count: card.effect.amount })
      break
    case 'choose-draw': {
      const draw = takeDrawCards(next, card.effect.amount, random)
      next = draw.state
      requestChoice({ kind: 'draw', candidates: draw.cards, count: 1 })
      break
    }
    case 'choose-free':
      requestChoice({ kind: 'free', candidates: next.hand, count: 1 })
      break
    case 'discard-all-block':
      next = resolveDiscardChoice(next, {
        kind: 'discard', candidates: next.hand, count: next.hand.length,
        block: modifyBlock(card.effect.amount, next.player.traits) * next.hand.length,
        blockAlreadyModified: true,
      }, next.hand, random)
      break
    case 'heal-lust':
      next = applyPlayerLust({
        ...next,
        player: { ...next.player, hp: Math.min(next.player.maxHp, next.player.hp + card.effect.amount) },
      }, card.effect.selfLust ?? 0, random)
      break
    case 'actuator':
      next = gainPlayerLust({
        ...next,
        enemies: next.enemies.map((enemy) => enemy.instanceId === targetId && enemy.id === 'control_pillar'
          ? applyLust(enemy, playerLustDealt(next.player, card.effect.amount), onDamage) : enemy),
      }, card.effect.selfLust ?? 0, random)
      break
    case 'howl': {
      const trait = card.effect.trait ?? 'strength'
      next = {
        ...next,
        player: { ...next.player, traits: addTrait(next.player.traits, trait, card.effect.amount) },
        enemies: next.enemies.map((enemy) => isDefeated(enemy) ? enemy : {
          ...enemy, traits: addTrait(enemy.traits, trait, -card.effect.amount),
        }),
      }
      break
    }
    case 'damage-all':
      next = { ...next, enemies: next.enemies.map((enemy) => {
        if (isDefeated(enemy)) return enemy
        return damage(enemy, card.effect.amount, 1)
      }) }
      if (card.effect.triggerPolarity) {
        next = setPolarity(next, card.effect.polarity || 0)
      }
      break
    case 'damage': {
      applyDamage(card.effect.amount)
      if (card.effect.trait) {
        next = {
          ...next,
          enemies: next.enemies.map((enemy) => targets.some((item) => item.instanceId === enemy.instanceId)
            ? { ...enemy, traits: addTrait(enemy.traits, card.effect.trait || 'trait', card.effect.amountTrait || 1) }
            : enemy),
        }
      }
      break
    }
    case 'damage-times':
      applyDamage(card.effect.amount, card.effect.times || 1)
      break
    case 'damage-block':
      applyDamage(card.effect.amount)
      next = { ...next, player: { ...next.player, block: next.player.block + modifyBlock(card.effect.block ?? 0, next.player.traits) } }
      break
    case 'block':
      next = { ...next, player: { ...next.player, block: next.player.block + modifyBlock(card.effect.amount, next.player.traits) } }
      break
    case 'lust':
      next = {
        ...next,
        enemies: next.enemies.map((enemy) => {
          if (!targets.some((target) => target.instanceId === enemy.instanceId)) return enemy
          return applyLust(enemy, playerLustDealt(next.player, card.effect.amount), onDamage)
        }),
        player: next.player.traits.plume
          ? { ...next.player, block: next.player.block + next.player.traits.plume }
          : next.player,
      }
      break
    case 'lust-reduce':
      next = {
        ...next,
        player: card.target === 'self' || card.target === 'everyone'
          ? { ...next.player, lust: Math.max(0, next.player.lust - card.effect.amount) }
          : next.player,
        enemies: next.enemies.map((enemy) => targets.some((target) => target.instanceId === enemy.instanceId)
          ? { ...enemy, lust: Math.max(0, enemy.lust - card.effect.amount) }
          : enemy),
      }
      break
    case 'heal':
      next = {
        ...next,
        player: {
          ...next.player,
          hp: Math.min(next.player.maxHp, next.player.hp + (card.effect.percent
            ? Math.ceil(next.player.maxHp * card.effect.amount / 100)
            : card.effect.amount)),
        },
      }
      break
    case 'heal-trait':
      next = {
        ...next,
        player: {
          ...next.player,
          hp: Math.min(next.player.maxHp, next.player.hp + card.effect.amount),
          traits: addTrait(next.player.traits, card.effect.trait || 'trait', card.effect.stacks || 1),
        },
      }
      break
    case 'trait':
      next = {
        ...next,
        enemies: next.enemies.map((enemy) =>
          (card.target === 'enemy' || card.target === 'all' || card.target === 'everyone') && targets.some((target) => target.instanceId === enemy.instanceId)
            ? { ...enemy, traits: addTrait(enemy.traits, card.effect.trait || 'trait', card.effect.amount) }
            : enemy,
        ),
        player: (card.target === 'self' || card.target === 'everyone')
          ? { ...next.player, traits: addTrait(next.player.traits, card.effect.trait || 'trait', card.effect.amount) }
          : next.player,
      }
      break
    case 'chant': {
      const amount = getChantAmount(card, next.player)
      if (card.effect.immediateBlock) {
        next = {
          ...next,
          player: {
            ...next.player,
            block: next.player.block + modifyBlock(card.effect.immediateBlock, next.player.traits),
          },
        }
      }
      if (card.effect.immediateDraw) {
        next = drawIntoHand(next, card.effect.immediateDraw, random, onDamage)
      }
      next = queueChant(next, card, amount, random, onDamage, onInstantChant)
      break
    }
    case 'draw':
      next = drawIntoHand(next, card.effect.amount, random, onDamage)
      break
    default:
      return state
  }

  if (next.player.polarity && next.player.polarityStacks <= 0) {
    next = setPolarity(next, 0)
  }
  const handLust = state.hand.reduce((sum, item) =>
    sum + (item.uid !== card.uid && (!item.effect.handLustOnAction || card.type === 'ACTION')
      ? item.effect.handLust ?? 0 : 0), 0)
  if (handLust > 0) next = gainPlayerLust(next, handLust, random)
  next = triggerBloodthirsty(next, hitsThroughBlock, random)
  if (card.type === 'ACTION' && state.trinkets?.includes('rope_armor')) next = gainPlayerLust(next, 5, random)
  if (next.player.traits.escape >= 3) next = { ...next, status: 'escape' }

  next = resolveEnemyDeaths({ ...next, log: { kind: 'played', name: card.name } })
  if (next.choice && next.status === 'active' && !next.enemies.every(isDefeated)) {
    // In the reference replay, Devotion is already in the discard pile during selection.
    let pending: BattleState
    if (card.id === 'devotion' && next.choice.kind === 'discard') {
      pending = {
        ...placePlayedCard(next, card),
        choice: { ...next.choice, playedCard: card, playedTargetId: targetId, drawBeforeDiscardingSelection: true },
      }
    } else {
      pending = { ...next, choice: { ...next.choice, playedCard: card, playedTargetId: targetId } }
    }
    return next.choice.kind === 'discard' && next.choice.count === next.choice.candidates.length
      ? chooseBattleCards(pending, next.choice.candidates.map(({ uid }) => uid), random, onDamage) : pending
  }
  if (next.choice?.kind === 'draw') {
    next = { ...next, drawPile: shuffle([...next.drawPile, ...next.choice.candidates], random) }
  }
  next = dispatchTrinkets({ ...next, choice: undefined }, state, 'card-played', random, { card, targetId, onDamage })
  return finishBattle(placePlayedCard(advanceObsession(next), card))
}

function advanceObsession(state: BattleState): BattleState {
  if (!state.enemies.some((enemy) => Object.hasOwn(enemy.traits, 'obsession') && enemy.hp > 0)) return state
  return { ...state, enemies: state.enemies.map((enemy) => {
    if (!Object.hasOwn(enemy.traits, 'obsession') || enemy.hp <= 0) return enemy
    const stacks = (enemy.traits.obsession + 1) % 13
    const traits = { ...enemy.traits, obsession: stacks }
    return { ...enemy, traits: stacks === 0 ? { ...addTrait(traits, 'strength', 1), apparition: 1 } : traits }
  }) }
}

function playerLustDealt(player: BattlePlayer, amount: number) {
  return Math.max(0, Math.floor((amount + (player.traits.charisma || 0)) * LUST_DEALT_BY_STATE[3 - player.integrity]))
}

function gainPlayerLust(state: BattleState, amount: number, random: () => number): BattleState {
  if (state.player.traits.post_nut_clarity) return state
  return applyPlayerLust(state, modifyLustTaken(amount, state.player), random)
}

function modifyLustTaken(amount: number, player: BattlePlayer) {
  return Math.max(0, Math.floor(amount * LUST_TAKEN_BY_INTEGRITY[player.integrity] * (player.lustTakenMultiplier ?? 1)))
}

type RuleEventOptions = { card?: CardInstance; targetId?: string; onDamage?: (hit: DamageHit) => void }

function dispatchTrinkets(
  state: BattleState,
  initial: BattleState,
  event: TrinketEvent,
  random: () => number,
  options: RuleEventOptions = {},
) {
  return (state.modTrinkets ?? []).reduce((next, trinket) => {
    const steps = trinket.triggers[event]
    return steps && next.status === 'active' && next.player.hp > 0
      ? applyRuleEffects(next, initial, steps, random, { ...options, event })
      : next
  }, state)
}

function applyRuleEffects(
  state: BattleState,
  initial: BattleState,
  steps: RuleStep[],
  random: () => number,
  { sourceId, targetId, card, onDamage, onEnemyHealthLost, event }: RuleEventOptions & {
    sourceId?: string
    onEnemyHealthLost?: () => void
    event?: TrinketEvent
  },
): BattleState {
  let next = state
  const source = () => next.enemies.find(({ instanceId }) => instanceId === sourceId) ?? next.player
  const target = () => sourceId ? next.player : next.enemies.find(({ instanceId }) => instanceId === targetId)
  runRules(steps, () => ({ battle: next, initial, source: source(), target: target(), card, event: event ? { kind: event } : undefined }), (step, amount) => {
    if (next.player.hp <= 0) return
    const hitsPlayer = step.target === 'player' || (step.target === 'source' && !sourceId) || (step.target === 'target' && sourceId)
    const actor = source()
    if (step.op === 'draw') {
      if (event !== 'card-drawn') next = drawIntoHand(next, amount, random, onDamage)
      return
    }
    if (hitsPlayer) {
      if (step.op === 'lust') {
        next = gainPlayerLust(next, amount + (sourceId ? actor.traits.charisma ?? 0 : 0), random)
        return
      }
      const player = { ...next.player }
      switch (step.op) {
        case 'damage': {
          const incoming = damageTaken(damageDealt(amount, actor.traits), player.traits)
          const blocked = Math.min(player.block, incoming)
          player.block -= blocked
          player.hp = Math.max(0, player.hp - (incoming - blocked))
          onDamage?.({ target: { kind: 'player' }, amount: incoming })
          if (incoming > blocked) {
            if (player.traits.asleep) player.traits = reduceTrait(player.traits, 'asleep', player.traits.asleep)
            if (!player.traits.surecast) next = { ...next, chanting: [] }
            if (player.traits.escape) player.traits = reduceTrait(player.traits, 'escape')
            if (player.traits.piteous) {
              const lust = playerLustDealt(player, player.traits.piteous)
              next = { ...next, enemies: next.enemies.map((enemy) =>
                isDefeated(enemy) ? enemy : { ...enemy, lust: enemy.lust + enemyLustTaken(enemy, lust) }) }
            }
          }
          break
        }
        case 'block': player.block += modifyBlock(amount, player.traits); break
        case 'heal': player.hp = Math.min(player.maxHp, player.hp + amount); break
        case 'trait': if (step.trait && amount) player.traits = addTrait(player.traits, step.trait, amount); break
      }
      next = { ...next, player }
      return
    }
    const selected = step.target === 'source' ? sourceId : targetId
    next = resolveEnemyDeaths({
      ...next,
      enemies: next.enemies.map((enemy) => {
        if (isDefeated(enemy) || (step.target !== 'all-enemies' && enemy.instanceId !== selected)) return enemy
        switch (step.op) {
          case 'damage':
            return damageEnemy(enemy, damageTaken(damageDealt(amount, actor.traits), enemy.traits),
              1, onDamage, !sourceId ? onEnemyHealthLost : undefined)
          case 'lust':
            return applyLust(enemy, sourceId ? Math.max(0, amount + (actor.traits.charisma ?? 0)) : playerLustDealt(next.player, amount), onDamage)
          case 'block': return { ...enemy, block: enemy.block + modifyBlock(amount, enemy.traits) }
          case 'heal': return { ...enemy, hp: Math.min(enemy.maxHp, enemy.hp + amount) }
          case 'trait': return step.trait && amount ? { ...enemy, traits: addTrait(enemy.traits, step.trait, amount) } : enemy
          case 'draw': return enemy
        }
      }),
    })
  }, (line) => {
    const speaker = line.speaker === 'player' ? next.player : line.speaker === 'target' ? target() : source()
    if (!speaker && !line.name) return
    next = addDialogue(next, [{ speaker: line.name ?? (speaker && 'name' in speaker ? speaker.name : 'シスター'), text: line.text }])
  })
  return next
}

function triggerBloodthirsty(state: BattleState, hits: number, random: () => number): BattleState {
  if (!state.player.traits.bloodthirsty || !hits) return state
  let next = {
    ...state,
    player: { ...state.player, traits: addTrait(state.player.traits, 'strength', hits * 2) },
  }
  for (let hit = 0; hit < hits; hit += 1) {
    next = gainPlayerLust(next, 10, random)
  }
  return next
}

function applyPlayerLust(state: BattleState, amount: number, random: () => number): BattleState {
  const lust = state.player.lust + amount
  if (lust < state.player.maxLust) return { ...state, player: { ...state.player, lust } }

  const afterglow = BATTLE_ONLY_CARDS.find((card) => card.id === 'afterglow')
  const existing = [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile, ...(state.choice?.candidates ?? [])]
  const ids = new Set(existing.map((card) => card.uid))
  const generated: CardInstance[] = []
  if (afterglow) {
    let index = 0
    for (let count = 0; count < 2; count += 1) {
      while (ids.has(`afterglow-${index}`)) index += 1
      generated.push({ ...localize<CardDefinition>(afterglow, state.locale), uid: `afterglow-${index++}` })
    }
  }
  return {
    ...recordPileAddition(state, 'drawPile', generated),
    player: { ...state.player, lust: 0 },
    chanting: state.player.traits.surecast ? state.chanting : [],
    drawPile: generated.length ? shuffle([...state.drawPile, ...generated], random) : state.drawPile,
  }
}

function exhaustCard(state: BattleState, card: CardInstance): BattleState {
  const { exhaustTrait, exhaustStacks } = card.effect
  const stacks = exhaustStacks ?? -1
  const player = exhaustTrait ? {
    ...state.player,
    traits: stacks < 0 ? reduceTrait(state.player.traits, exhaustTrait, -stacks) : addTrait(state.player.traits, exhaustTrait, stacks),
  } : state.player
  return { ...state, player, exhaustPile: [...state.exhaustPile, card] }
}

function placePlayedCard(state: BattleState, card: CardInstance | undefined): BattleState {
  if (!card) return state
  return card.exhaust ? exhaustCard(state, card) : { ...state, discardPile: [...state.discardPile, card] }
}

function resolveDiscardChoice(
  state: BattleState,
  choice: Extract<CardChoice, { kind: 'discard' }>,
  selected: CardInstance[],
  random: () => number,
  onDamage?: (hit: DamageHit) => void,
): BattleState {
  const ids = new Set(selected.map((card) => card.uid))
  const next = {
    ...state,
    hand: state.hand.filter((card) => !ids.has(card.uid)),
    // Effect-driven discards do not invoke the end-of-turn Self-destruct rule.
    discardPile: choice.drawBeforeDiscardingSelection ? state.discardPile : [...state.discardPile, ...selected],
    player: { ...state.player, block: state.player.block + (choice.block === undefined ? 0 : choice.blockAlreadyModified ? choice.block : modifyBlock(choice.block, state.player.traits)) },
  }
  const drawn = choice.draw ? drawIntoHand(next, choice.draw, random, onDamage) : next
  return choice.drawBeforeDiscardingSelection ? { ...drawn, discardPile: [...drawn.discardPile, ...selected] } : drawn
}

export function chooseBattleCards(state: BattleState, ids: string[], random: () => number = Math.random, onDamage?: (hit: DamageHit) => void): BattleState {
  const choice = state.choice
  if (state.status !== 'active' || !choice || ids.length !== choice.count || new Set(ids).size !== choice.count) return state
  const selected = choice.candidates.filter((card) => ids.includes(card.uid))
  if (selected.length !== choice.count) return state

  const next = { ...state, choice: undefined }
  const finish = (resolved: BattleState) => {
    const afterPlay = choice.playedCard
      ? advanceObsession(dispatchTrinkets(resolved, state, 'card-played', random, { card: choice.playedCard, targetId: choice.playedTargetId, onDamage }))
      : resolved
    return finishBattle(choice.kind === 'discard' && choice.drawBeforeDiscardingSelection
      ? afterPlay : placePlayedCard(afterPlay, choice.playedCard))
  }
  switch (choice.kind) {
    case 'discard':
      return finish(resolveDiscardChoice(next, choice, selected, random, onDamage))
    case 'free':
      return finish({ ...next, hand: state.hand.map((card) => ids.includes(card.uid) ? { ...card, turnCost: 0 } : card) })
    case 'draw': {
      const returns = choice.candidates.filter((card) => !ids.includes(card.uid))
      const fits = state.hand.length < 6
      const updated = {
        ...next,
        discardPile: fits ? state.discardPile : [...state.discardPile, ...selected],
        drawPile: shuffle([...state.drawPile, ...returns], random),
      }
      return finish(fits ? addDrawnCards(updated, selected, random, onDamage) : updated)
    }
  }
}

const modifyBlock = (amount: number, traits: Record<string, number>) => {
  let value = amount + (traits.wisdom || 0)
  if (traits.frail) value *= 0.75
  return Math.max(0, Math.floor(value))
}

export function getEnemyIntent(enemy: EnemyState, player: BattlePlayer) {
  if (enemy.actionPattern === 'keeper' && enemy.hp <= 0 && enemy.traits.remorse) return enemy.actions[0]
  const vineResponse = enemy.actionPattern === 'vine' && enemy.traits.prostration > 0
  if ((!vineResponse && enemy.traits.prostration > 0) || enemy.interrupted) {
    return { kind: 'stun', value: 0, label: '脱力' } as const
  }

  const lender = enemy.actionPattern === 'lancer' && enemy.lust >= 50 && !enemy.usedOpeningAction
  const howl = enemy.actionPattern === 'boss-wolf' && enemy.lust >= 60 && !enemy.usedOpeningAction
  const intent = enemy.actionPattern === 'keeper' && enemy.traits.apparition ? enemy.actions[1]
    : vineResponse || lender || howl || (enemy.actionPattern === 'bear' && enemy.traits.barricade)
      ? enemy.actions[3] : enemy.intent
  const value = intent.value
  switch (intent.kind) {
    case 'damage': {
      const grows = (enemy.actionPattern === 'charging-unicorn' && enemy.actionIndex === 0) ||
        (enemy.actionPattern === 'vine' && enemy.actionIndex === 2)
      return {
        ...intent,
        hits: grows ? enemy.attackHits ?? intent.hits : intent.hits,
        value: intent.pureDamage ? value : damageTaken(damageDealt(intent.damageFromBlock ? enemy.block : value,
          enemy.traits, enemy.chaosMultiplier), player.traits),
      }
    }
    case 'lust':
      return {
        ...intent,
        value: intent.selfLust ? enemyLustTaken(enemy, value)
          : intent.pureLust ? Math.max(0, value + (enemy.traits.charisma || 0))
          : player.traits.post_nut_clarity ? 0
          : modifyLustTaken(value + (enemy.traits.charisma || 0), player),
      }
    case 'block':
      return { ...intent, value: modifyBlock(value, enemy.traits) }
    case 'buff':
    case 'escape':
    case 'rules':
      return intent
  }
}

const rollChaos = (random: () => number) => random() < .5 ? .5 : 2

function enemyLustTaken(enemy: EnemyState, amount: number) {
  if (enemy.traits.post_nut_clarity) return 0
  return enemy.traits.unicorn_purity ? Math.min(1, amount) : amount
}

const applyLust = (enemy: EnemyState, amount: number, onDamage?: (hit: DamageHit) => void): EnemyState => {
  if (Object.hasOwn(enemy.traits, 'obsession')) return damageEnemy(enemy, amount, 1)
  if (enemy.traits.post_nut_clarity) return enemy
  const lust = enemy.lust + enemyLustTaken(enemy, amount)
  if (lust < enemy.maxLust) return { ...enemy, lust }
  const traits = enemy.actionPattern === 'riflebird' && enemy.traits.soar
    ? reduceTrait(enemy.traits, 'soar', enemy.traits.soar) : enemy.traits
  const resolved = {
    ...enemy,
    lust: 0,
    block: enemy.actionPattern === 'control-pillar' ? 0 : enemy.block,
    attackHits: enemy.actionPattern === 'charging-unicorn' ? 2 : enemy.attackHits,
    traits: {
      ...addTrait(traits, 'prostration', 2),
      post_nut_clarity: 3,
    },
  }
  // Apparition's climax damage bypasses damage modifiers, including its usual 1-damage cap.
  return traits.apparition ? damageEnemy(resolved, 999, 1, onDamage) : resolved
}

const setPolarity = (state: BattleState, polarity: number): BattleState => {
  const value = polarity === 1 || polarity === 2 ? polarity : 0
  return {
    ...state,
    player: {
      ...state.player,
      polarity: value,
      polarityStacks: value === 1 ? 3 : value === 2 ? 2 : 0,
    },
  }
}

const queueChant = (
  state: BattleState,
  card: CardDefinition,
  amount: number,
  random: () => number,
  onDamage?: (hit: DamageHit) => void,
  onInstantChant?: (card: CardDefinition) => void,
): BattleState => {
  const definition = BATTLE_ONLY_CARDS.find((candidate) => candidate.id === card.effect.chantCard)
  const generated = definition && localize<CardDefinition>(definition, state.locale)
  const chant = {
    ...(generated ?? card),
    detail: generated ? generated.detail.replace(/\d+/, String(amount)) : getBattleCardDetail(card, state),
    effect: { ...card.effect, amount, triggerPolarity: generated?.effect.triggerPolarity ?? card.effect.triggerPolarity },
  }
  const opposite = isOppositePolarity(card, state.player)
  if (!opposite && !state.player.traits.swiftcast) {
    return { ...state, chanting: [...state.chanting, { card: chant }] }
  }
  const next = opposite ? state : {
    ...state, player: { ...state.player, traits: reduceTrait(state.player.traits, 'swiftcast') },
  }
  const resolved = resolveSingleChant(next, chant, random, onDamage)
  onInstantChant?.(chant)
  return resolved
}

const resolveSingleChant = (
  state: BattleState,
  card: CardDefinition,
  random: () => number,
  onDamage?: (hit: DamageHit) => void,
): BattleState => {
  const source = card.effect.chantEffect
  if (source === 'damage-all') {
    let hits = 0
    const enemies = state.enemies.map((enemy) => {
      // The completed spell selects all enemies present when it is played.
      if (isDefeated(enemy)) return enemy
      const amount = damageTaken(card.effect.amount, enemy.traits)
      return damageEnemy(enemy, amount, 1, onDamage, () => { hits += 1 })
    })
    const next = triggerBloodthirsty({ ...state, enemies }, hits, random)
    return card.effect.triggerPolarity === false ? next : setPolarity(next, card.effect.polarity || 0)
  }
  if (source === 'block') {
    const next = {
      ...state,
      player: { ...state.player, block: state.player.block + card.effect.amount },
    }
    return card.effect.triggerPolarity === false ? next : setPolarity(next, card.effect.polarity || 0)
  }
  return {
    ...state,
    player: {
      ...state.player,
      traits: addTrait(state.player.traits, card.effect.trait || 'trait', card.effect.amount || 1),
    },
  }
}

type TurnStep = {
  state: BattleState
  enemy?: EnemyState
  strike?: { first: boolean; fullyBlocked: boolean; intervalMs: number }
  chant?: { card: CardDefinition; before: BattleState }
  hits: DamageHit[]
}

export function* endTurnSteps(
  state: BattleState,
  random: () => number = Math.random,
): Generator<TurnStep, BattleState> {
  if (state.status !== 'active' || state.choice) return state
  const resetCost = (card: CardInstance) => card.turnCost === undefined ? card : { ...card, turnCost: undefined }
  const slimed = state.trinkets?.includes('slime_core') ? state.hand.filter(({ id }) => id === 'slimed').length : 0
  const hand = state.hand.map(resetCost).map((card) => slimed && card.id === 'slimed' ? { ...card, retain: true } : card)
  let next: BattleState = {
    ...state,
    hand: hand.filter((card) => card.retain),
    drawPile: state.drawPile.map(resetCost),
    discardPile: [...state.discardPile.map(resetCost), ...hand.filter((card) => !card.retain && !card.selfDestruct)],
  }
  for (const card of hand) {
    if (card.selfDestruct && !card.retain) next = exhaustCard(next, card)
  }

  next = {
    ...next,
    player: {
      ...next.player,
      hp: Math.min(next.player.maxHp, next.player.hp + (next.player.traits.regen || 0)),
      block: next.player.block + (next.player.traits.auto_armor || 0) +
        (slimed ? modifyBlock(slimed * 3, next.player.traits) : 0),
    },
  }
  const endHits: DamageHit[] = []
  const constrict = next.player.traits.constrict
  if (constrict > 0) {
    const player = { ...next.player }
    const amount = damageTaken(constrict, player.traits)
    const blocked = Math.min(player.block, amount)
    player.block -= blocked
    player.hp = Math.max(0, player.hp - (amount - blocked))
    endHits.push({ target: { kind: 'player' }, amount })
    if (amount > blocked) {
      if (player.traits.asleep) player.traits = reduceTrait(player.traits, 'asleep', player.traits.asleep)
      if (!player.traits.surecast) next = { ...next, chanting: [] }
      if (player.traits.escape) player.traits = reduceTrait(player.traits, 'escape')
      if (player.traits.piteous) {
        const lust = playerLustDealt(player, player.traits.piteous)
        next = { ...next, enemies: next.enemies.map((enemy) =>
          isDefeated(enemy) ? enemy : { ...enemy, lust: enemy.lust + enemyLustTaken(enemy, lust) }) }
      }
    }
    next = { ...next, player }
  }
  for (const id of ['weak', 'frail', 'asleep']) {
    if (next.player.traits[id] > 0) {
      next = { ...next, player: { ...next.player, traits: reduceTrait(next.player.traits, id) } }
    }
  }
  next = finishBattle({
    ...next,
    enemies: next.enemies.map((enemy) => enemy.traits.barricade ? enemy : { ...enemy, block: 0 }),
  })
  yield { state: next, hits: endHits }
  if (next.status !== 'active') return next

  let escaped = false
  const stunned = new Set<string>()
  const scheduled = next.enemies.map(({ instanceId }) => instanceId)
  for (const instanceId of scheduled) {
    const index = next.enemies.findIndex((target) => target.instanceId === instanceId)
    let enemy = next.enemies[index]
    if (isDefeated(enemy)) continue
    if (enemy.traits.delay_armor > 0) {
      const shield = enemy.traits.delay_armor
      enemy = { ...enemy, block: enemy.block + shield,
        traits: reduceTrait(enemy.traits, 'delay_armor', shield) }
      next = { ...next, enemies: next.enemies.map((target, targetIndex) => targetIndex === index ? enemy : target) }
    }
    if (enemy.traits.scales) {
      next = { ...next, enemies: next.enemies.map((target) => target.instanceId === enemy.instanceId
        ? { ...target, traits: reduceTrait(target.traits, 'scales', target.traits.scales) } : target) }
    }
    if ((enemy.actionPattern === 'riflebird' || enemy.actionPattern === 'charging-unicorn' || enemy.actionPattern === 'caster') && enemy.traits.charging) {
      next = { ...next, enemies: next.enemies.map((target) => target.instanceId === enemy.instanceId
        ? { ...target, traits: reduceTrait(target.traits, 'charging', target.traits.charging) } : target) }
    }
    const intent = getEnemyIntent(enemy, next.player)
    if (intent.kind === 'stun') {
      stunned.add(enemy.instanceId)
      continue
    }

    let player = { ...next.player }
    const hits: DamageHit[] = []
    switch (intent.kind) {
      case 'rules':
        next = applyRuleEffects(next, state, intent.steps ?? [], random, {
          sourceId: enemy.instanceId, onDamage: (hit) => hits.push(hit),
        })
        player = next.player
        break
      case 'damage': {
        const incoming = intent.value
        const count = intent.hits ?? 1
        for (let hit = 0; hit < count && player.hp > 0; hit += 1) {
          const strikeHits: DamageHit[] = [{ target: { kind: 'player' }, amount: incoming }]
          const blocked = Math.min(player.block, incoming)
          const fullyBlocked = incoming <= blocked
          let reactionMs = 0
          player = { ...player, block: player.block - blocked, hp: Math.max(0, player.hp - (incoming - blocked)) }
          if (fullyBlocked && enemy.traits.stressed) {
            next = { ...next, enemies: next.enemies.map((target) => target.instanceId === enemy.instanceId
              ? { ...target, traits: addTrait(target.traits, 'prostration', 2) } : target) }
          }
          if (!fullyBlocked) {
            if (player.traits.asleep) player.traits = reduceTrait(player.traits, 'asleep', player.traits.asleep)
            if (intent.stripsOutfit) player.integrity = Math.max(0, player.integrity - 1) as BattlePlayer['integrity']
            if (!player.traits.surecast) next = { ...next, chanting: [] }
            if (player.traits.escape) player.traits = reduceTrait(player.traits, 'escape')
            if (player.traits.piteous) {
              const lust = playerLustDealt(player, player.traits.piteous)
              next = { ...next, enemies: next.enemies.map((target) => isDefeated(target) || target.traits.post_nut_clarity
                ? target : { ...target, lust: target.lust + enemyLustTaken(target, lust) }) }
              reactionMs += 200 // The triggered Lust action runs before the next strike.
            }
            if (enemy.traits.bloodthirsty) {
              next = { ...next, enemies: next.enemies.map((target) => target.instanceId === enemy.instanceId
                ? applyLust({ ...target, traits: addTrait(target.traits, 'strength', 2) }, 10, (hit) => strikeHits.push(hit)) : target) }
              reactionMs += 400 // Bloodthirst queues a Strength action and a Lust action.
            }
          }
          next = resolveEnemyDeaths({ ...next, player })
          yield {
            state: next, enemy: { ...enemy, intent },
            strike: { first: hit === 0, fullyBlocked, intervalMs: count > 1 ? (intent.hitIntervalMs ?? 400) + reactionMs : 0 },
            hits: strikeHits,
          }
          if (next.enemies.every(isDefeated)) break
        }
        if (intent.playerTrait && player.hp > 0) {
          player = { ...player, traits: addTrait(player.traits, intent.playerTrait.id, intent.playerTrait.stacks) }
        }
        if (intent.nextAllyBlock) {
          const allies = next.enemies.filter((target) => !isDefeated(target))
          if (allies.length > 1) {
            const actor = allies.findIndex(({ instanceId }) => instanceId === enemy.instanceId)
            const recipient = allies[(actor + 1) % allies.length]
            const block = modifyBlock(intent.nextAllyBlock, enemy.traits)
            next = { ...next, enemies: next.enemies.map((target) => target.instanceId === recipient.instanceId
              ? { ...target, block: target.block + block } : target) }
          }
        }
        break
      }
      case 'lust':
        if (intent.selfLust) {
          next = { ...next, enemies: next.enemies.map((target) => target.instanceId === enemy.instanceId
            ? applyLust(target, intent.value + (target.traits.charisma || 0), (hit) => hits.push(hit)) : target) }
          break
        }
        if (intent.playerHeal) player.hp = Math.min(player.maxHp, player.hp + intent.playerHeal)
        if (intent.lustToActor) {
          const [min, max] = intent.lustToActor
          const amount = min + Math.floor(random() * (max - min + 1))
          next = { ...next, enemies: next.enemies.map((target) => target.instanceId === enemy.instanceId
            ? applyLust(target, amount, (hit) => hits.push(hit)) : target) }
        }
        next = applyPlayerLust({ ...next, player }, intent.value, random)
        player = next.player
        break
      case 'block':
        if (intent.playerBlock) {
          player.block += modifyBlock(intent.playerBlock, enemy.traits)
          break
        }
        next = {
          ...next,
          enemies: next.enemies.map((ally) =>
            !isDefeated(ally) && (intent.guardAllies || ally.instanceId === enemy.instanceId)
              ? { ...ally, block: ally.block + intent.value } : ally,
          ),
        }
        if (enemy.actionPattern === 'control-pillar' && enemy.actionIndex === 2 && next.startingDeckIds?.includes('mini_actuator')) {
          next = gainPlayerLust({ ...next, player }, 5, random)
          player = next.player
        }
        break
      case 'buff':
        if (enemy.id === 'ghost' && enemy.actionIndex === 1) {
          const removed = next.hand.filter((card) => card.id === 'spirit_hand_mouth')
          next = removed.reduce(exhaustCard, { ...next, hand: next.hand.filter((card) => card.id !== 'spirit_hand_mouth') })
          player = next.player
          const gag = [...next.hand, ...next.drawPile, ...next.discardPile].some((card) => card.id === 'bit_gag')
          if (gag || player.traits.spirit_hand_mouth > 0) {
            next = { ...next, status: 'victory' }
          } else {
            player = { ...player, traits: addTrait(player.traits, 'give_up', 4) }
          }
        } else if (intent.summons) {
          const spawned = intent.summons.map((definition, offset) => {
            const unit = instantiateEnemy(definition, next.enemies.length + offset, random)
            return { ...unit, summonedBy: enemy.instanceId,
              traits: enemy.enraged ? addTrait(unit.traits, 'strength', 3) : unit.traits }
          })
          next = { ...next, enemies: [...spawned.reverse(), ...next.enemies] }
        } else if (intent.ropeVariants) {
          const generated = makeRopeVariants(next.generatedEnemyCards ?? 0, [0, 1, 2], next.locale)
          next = { ...recordPileAddition(next, 'drawPile', generated), drawPile: shuffle([...next.drawPile, ...generated], random),
            generatedEnemyCards: (next.generatedEnemyCards ?? 0) + generated.length }
        } else if (intent.addCard) {
          if (intent.playerTrait) player.traits = addTrait(player.traits, intent.playerTrait.id, intent.playerTrait.stacks)
          const original = [...CARDS, ...BATTLE_ONLY_CARDS].find(({ id }) => id === intent.addCard?.id)
          if (original) {
            const definition = localize<CardDefinition>(original, next.locale)
            const previous = next.generatedEnemyCards ?? 0
            const count = intent.addCard.copies ?? 1
            const cards = Array.from({ length: count }, (_, index) => ({ ...definition, uid: `enemy-card-${previous + index + 1}` }))
            const pile = intent.addCard.pile === 'hand' && next.hand.length >= 6 ? 'discardPile' : intent.addCard.pile
            const contents = [...next[pile], ...cards]
            if (pile !== 'hand') next = recordPileAddition(next, pile, cards)
            next = { ...next, [pile]: pile === 'drawPile' ? shuffle(contents, random) : contents, generatedEnemyCards: previous + count }
          }
          if (intent.teamLust) {
            const amount = intent.teamLust
            next = { ...next, enemies: next.enemies.map((target) => isDefeated(target)
              ? target : applyLust(target, amount, (hit) => hits.push(hit))) }
          }
        } else if (intent.debuff && intent.playerTrait) {
          player.traits = addTrait(player.traits, intent.playerTrait.id, intent.playerTrait.stacks)
        } else if (enemy.actionPattern === 'riflebird' && enemy.actionIndex === 3) {
          const dances = (enemy.dances ?? 0) + 1
          next = { ...next, status: dances === 3 ? 'victory' : next.status,
            enemies: next.enemies.map((target) => target.instanceId === enemy.instanceId ? { ...target, dances } : target) }
        } else if (enemy.actionPattern === 'riflebird' && enemy.actionIndex === 2) {
          next = { ...next, enemies: next.enemies.map((target) => target.instanceId === enemy.instanceId
            ? { ...target, traits: { ...target.traits, soar: 2 } } : target) }
        } else if (intent.trait) {
          const trait = intent.trait
          next = { ...next, enemies: next.enemies.map((target) => target.instanceId === enemy.instanceId
            ? { ...target, traits: addTrait(target.traits, trait, intent.value) } : target) }
        }
        break
      case 'escape':
        escaped = true
        break
    }
    next = {
      ...next,
      player,
      enemies: next.enemies.map((target) => {
        if (intent.allyTrait && target.instanceId !== enemy.instanceId && !isDefeated(target)) {
          return { ...target, traits: addTrait(target.traits, intent.allyTrait.id, intent.allyTrait.stacks) }
        }
        if (target.instanceId !== enemy.instanceId || isDefeated(target)) return target
        if (target.actionPattern === 'keeper' && intent === target.actions[0]) {
          const traits = reduceTrait(reduceTrait(target.traits, 'remorse'), 'post_nut_clarity', target.traits.post_nut_clarity)
          return { ...target, hp: 200, maxHp: 200, lust: 0, image: '/assets/game/arts/enemy/keeper_evil_2.png',
            traits: { ...traits, obsession: 0, apparition: 1, strength: (traits.strength ?? 0) + 1 } }
        }
        let updated = intent.selfBlock || intent.selfTrait ? {
          ...target,
          block: target.block + (intent.selfBlock ? modifyBlock(intent.selfBlock, target.traits) : 0),
          traits: intent.selfTrait ? addTrait(target.traits, intent.selfTrait.id, intent.selfTrait.stacks) : target.traits,
        } : target
        if (enemy.actionPattern === 'riflebird' && (enemy.actionIndex === 0 || enemy.actionIndex === 1)) {
          updated = { ...updated, traits: reduceTrait(updated.traits, 'soar') }
        }
        if (intent.damageFromBlock) {
          updated = { ...updated, block: 0, traits: reduceTrait(updated.traits, 'barricade', updated.traits.barricade) }
        }
        if (enemy.actionPattern === 'keeper' && intent.kind === 'damage' && intent.removeApparition) {
          updated = { ...updated, traits: reduceTrait(updated.traits, 'apparition', updated.traits.apparition) }
        }
        if (enemy.actionPattern === 'caster' && intent.lustAction) updated = { ...updated, lustActionWeight: 0 }
        if (intent.playerBlock || ((enemy.actionPattern === 'ropeman' || enemy.actionPattern === 'spirit-hand') && intent.addCard)) {
          updated = { ...updated, usedOpeningAction: true }
        }
        if (intent.ropeVariants || (enemy.actionPattern === 'boss-wolf' && intent === enemy.actions[3])) {
          updated = { ...updated, usedOpeningAction: true }
        }
        if (intent.addCard?.depart) updated = { ...updated, hp: 0 }
        if (intent.selfHeal || intent.selfLustReduce) updated = {
          ...updated,
          hp: Math.min(updated.maxHp, updated.hp + (intent.selfHeal ?? 0)),
          lust: Math.max(0, updated.lust - (intent.selfLustReduce ?? 0)),
        }
        if (enemy.actionPattern === 'charging-unicorn' && enemy.actionIndex === 0) {
          updated = { ...updated, attackHits: (intent.hits ?? 2) + 1 }
        }
        if (enemy.actionPattern === 'vine') {
          updated = intent.pureLust
            ? { ...updated, traits: reduceTrait(reduceTrait(updated.traits, 'prostration', updated.traits.prostration), 'post_nut_clarity', updated.traits.post_nut_clarity) }
            : {
              ...updated, lastNormalAction: enemy.actionIndex,
              attackHits: enemy.actionIndex === 1 ? Math.min(6, (updated.attackHits ?? 4) + 1) : updated.attackHits,
            }
        }
        return updated.traits.constrict
          ? damageEnemy(updated, damageTaken(updated.traits.constrict, updated.traits), 1, (hit) => hits.push(hit))
          : updated
      }),
    }
    next = resolveEnemyDeaths(next)
    yield { state: next, enemy: { ...enemy, intent }, hits }
    if (next.status !== 'active' || player.hp <= 0 || next.enemies.every(isDefeated)) return finishBattle(next)
    if (escaped) return { ...next, status: 'escape' }
  }

  const livingCount = next.enemies.filter((enemy) => !isDefeated(enemy)).length
  next = {
    ...next,
    player: {
      ...next.player,
      block: next.player.traits.barricade ? next.player.block : 0,
      mana: next.player.maxMana,
      polarity: 0,
      polarityStacks: 0,
    },
    enemies: next.enemies.map((enemy) => {
      if (isDefeated(enemy)) return enemy
      const actionIndex = nextActionIndex(enemy, next.turn, random, livingCount)
      const hasProstration = stunned.has(enemy.instanceId)
      const activeTraits = enemy.intent.kind === 'damage' && enemy.intent.trait && !hasProstration
        ? addTrait(enemy.traits, enemy.intent.trait, 20)
        : enemy.traits
      let traits = activeTraits
      for (const id of ['prostration', 'weak', 'post_nut_clarity']) {
        if (traits[id] > 0) traits = reduceTrait(traits, id)
      }
      return {
        ...enemy,
        traits,
        lastNormalAction: enemy.actionPattern === 'goat' && (actionIndex === 1 || actionIndex === 2)
          ? enemy.lastNormalAction === undefined ? actionIndex : undefined : enemy.lastNormalAction,
        chaosMultiplier: traits.chaos ? rollChaos(random) : enemy.chaosMultiplier,
        interrupted: false,
        actionIndex,
        intent: enemy.actions[actionIndex],
      }
    }),
    turn: next.turn + 1,
    log: { kind: 'turn', turn: next.turn + 1 },
  }
  next = finishBattle(next)
  if (next.status !== 'active') return next
  const withDialogue = addEncounterDialogue(next)
  if (withDialogue !== next) {
    next = withDialogue
    yield { state: next, hits: [] }
  }
  while (next.chanting.length) {
    const [chant, ...remaining] = next.chanting
    const before = next
    const hits: DamageHit[] = []
    next = finishBattle(resolveSingleChant({ ...next, chanting: remaining }, chant.card, random, (hit) => hits.push(hit)))
    yield { state: next, chant: { card: chant.card, before }, hits }
    if (next.status !== 'active') return next
  }
  const thunderHits: DamageHit[] = []
  const thunder = next.player.traits.thunder
  if (thunder > 0) {
    const definition = BATTLE_ONLY_CARDS.find((card) => card.id === 'thunder+')
    next = {
      ...next,
      player: { ...next.player, traits: { ...next.player.traits, thunder: 0 } },
      enemies: next.enemies.map((enemy) => isDefeated(enemy) ? enemy
        : damageEnemy(enemy, damageTaken(thunder, enemy.traits), 1, (hit) => thunderHits.push(hit))),
    }
    if (definition) {
      const generated = localize<CardDefinition>(definition, next.locale)
      const card = {
        ...generated,
        canPlay: true,
        uid: `thunder+-${next.turn}`,
        detail: generated.detail.replace(/\d+/, String(thunder)),
        effect: { ...generated.effect, amount: thunder },
      }
      next = next.hand.length < 6
        ? { ...next, hand: [...next.hand, card] }
        : { ...recordPileAddition(next, 'discardPile', [card]), discardPile: [...next.discardPile, card] }
    }
  }
  next = finishBattle(next)
  if (thunderHits.length) yield { state: next, hits: thunderHits }
  if (next.status !== 'active') return next
  const drawHits: DamageHit[] = []
  if (next.player.traits.give_up) {
    const player = { ...next.player, traits: reduceTrait(next.player.traits, 'give_up') }
    if (!player.traits.give_up) {
      const amount = damageTaken(999, player.traits)
      const blocked = Math.min(player.block, amount)
      player.block -= blocked
      player.hp = Math.max(0, player.hp - (amount - blocked))
      drawHits.push({ target: { kind: 'player' }, amount })
    }
    next = finishBattle({ ...next, player })
  }
  if (next.player.traits.vulnerable) next = { ...next, player: { ...next.player, traits: reduceTrait(next.player.traits, 'vulnerable') } }
  const ready = next.status === 'active'
    ? finishBattle(drawIntoHand(next, next.player.traits.asleep ? 0 : 5, random, (hit) => drawHits.push(hit))) : next
  const result = Object.hasOwn(ready.player.traits, 'bloodthirsty') ? {
    ...ready,
    player: { ...ready.player, traits: reduceTrait(ready.player.traits, 'bloodthirsty', ready.player.traits.bloodthirsty) },
  } : ready
  if (drawHits.length) yield { state: result, hits: drawHits }
  return result
}

