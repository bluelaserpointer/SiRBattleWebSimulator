import type { BattleState, CardInstance, EnemyState, TrinketEvent } from './types'

export type RuleValue = number | string | boolean | null |
  { path: string; fallback?: number | string | boolean | null } |
  { count: string; where?: RuleCondition } |
  { math: '+' | '-' | '*' | '/'; left: RuleValue; right: RuleValue }
export type RuleCondition =
  { op: 'eq' | 'ne' | 'lt' | 'lte' | 'gt' | 'gte'; left: RuleValue; right: RuleValue } |
  { all: RuleCondition[] } | { any: RuleCondition[] } | { not: RuleCondition }
type RuleTarget = 'player' | 'source' | 'target' | 'all-enemies'
export type RuleStep =
  { if: RuleCondition; then: RuleStep[]; else?: RuleStep[] } |
  { op: 'damage' | 'block' | 'lust' | 'heal' | 'trait' | 'draw'; target: RuleTarget; amount: RuleValue; trait?: string } |
  { op: 'say'; speaker?: 'source' | 'player' | 'target'; name?: string; text: string }

export type RuleContext = {
  battle: BattleState
  initial: BattleState
  source: BattleState['player'] | EnemyState
  target?: BattleState['player'] | EnemyState
  card?: CardInstance
  event?: { kind: TrinketEvent }
  item?: unknown
  tick?: () => void
}

function readPath(context: RuleContext, path: string): unknown {
  let value: unknown = context
  for (const key of path.split('.')) {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) return undefined
    value = (value as Record<string, unknown>)[key]
  }
  return value
}

export function ruleValue(value: RuleValue, context: RuleContext): unknown {
  context.tick?.()
  if (typeof value !== 'object' || value === null) return value
  if ('path' in value) {
    const found = readPath(context, value.path)
    return found === undefined ? value.fallback : found
  }
  if ('count' in value) {
    const list = readPath(context, value.count)
    if (!Array.isArray(list)) return 0
    const where = value.where
    if (!where) return list.length
    return list.reduce((count, item) => count + Number(ruleMatches(where, { ...context, item })), 0)
  }
  const left = ruleValue(value.left, context)
  const right = ruleValue(value.right, context)
  if (typeof left !== 'number' || typeof right !== 'number') return undefined
  switch (value.math) {
    case '+': return left + right
    case '-': return left - right
    case '*': return left * right
    case '/': return right === 0 ? undefined : left / right
  }
}

function ruleMatches(condition: RuleCondition, context: RuleContext): boolean {
  context.tick?.()
  if ('all' in condition) return condition.all.every((item) => ruleMatches(item, context))
  if ('any' in condition) return condition.any.some((item) => ruleMatches(item, context))
  if ('not' in condition) return !ruleMatches(condition.not, context)
  const left = ruleValue(condition.left, context)
  const right = ruleValue(condition.right, context)
  if (left === undefined || right === undefined) return false
  if (condition.op === 'eq') return left === right
  if (condition.op === 'ne') return left !== right
  if (typeof left !== 'number' || typeof right !== 'number') return false
  switch (condition.op) {
    case 'lt': return left < right
    case 'lte': return left <= right
    case 'gt': return left > right
    case 'gte': return left >= right
  }
}

export function runRules(
  steps: RuleStep[],
  context: () => RuleContext,
  apply: (step: Exclude<RuleStep, { if: RuleCondition } | { op: 'say' }>, amount: number) => void,
  say: (step: Extract<RuleStep, { op: 'say' }>) => void,
) {
  // Bound collection scans independently of deck size and nested counts.
  let remaining = 100_000
  function tick() {
    if (--remaining < 0) throw new Error('Mod rule evaluation limit exceeded')
  }
  const readContext = () => ({ ...context(), tick })
  function run(steps: RuleStep[]) {
    for (const step of steps) {
      if ('if' in step) {
        run((ruleMatches(step.if, readContext()) ? step.then : step.else) ?? [])
      } else if (step.op === 'say') {
        say(step)
      } else {
        const amount = ruleValue(step.amount, readContext())
        if (typeof amount === 'number' && Number.isFinite(amount) && amount >= 0) apply(step, Math.min(9999, Math.floor(amount)))
      }
    }
  }
  try {
    run(steps)
  } catch (error) {
    if (remaining >= 0) throw error
  }
}
