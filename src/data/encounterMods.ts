import { BATTLE_AUDIO, TRAITS } from './catalog.generated'
import type { CardDefinition, CardEffect, CardTarget, EncounterDefinition, EnemyAction, EnemyDefinition, Locale, ModTrinketDefinition, Translations } from '../game/types'
import { isLocale, localize, LocalizedError } from './localization'

type NamedTranslations = { translations?: Translations<{ name: string; description: string }> }
type EnemySlot = string | (Partial<Pick<EnemyDefinition, 'position' | 'layout' | 'initialActionIndex'>> & { enemy: string })
type ModEnemy = Omit<EnemyDefinition, 'position' | 'layout' | 'initialActionIndex' | 'actions'> & NamedTranslations & {
  actions: (Omit<EnemyAction, 'label'> & { label?: string })[]
}
type ModEncounter = Pick<EncounterDefinition, 'id' | 'name'> &
  Partial<Pick<EncounterDefinition, 'description' | 'background'>> & NamedTranslations & { enemies: EnemySlot[] }
type ModCard = Pick<CardDefinition, 'id' | 'name' | 'cost'> &
  Partial<Pick<CardDefinition, 'detail' | 'description' | 'icon' | 'retain' | 'exhaust' | 'sound' | 'translations'>> & {
    type?: 'ACTION' | 'SKILL' | 'POWER'
    target?: CardTarget
    effect: CardEffect
  }
type ModTrinket = Omit<ModTrinketDefinition, 'source'> & NamedTranslations

const cardTargets = {
  damage: ['enemy'], 'damage-times': ['enemy'], 'damage-all': ['all'], block: ['self'],
  lust: ['enemy', 'all'], 'lust-reduce': ['self', 'enemy', 'all', 'everyone'],
  heal: ['self'], trait: ['self', 'enemy', 'all', 'everyone'], draw: ['self'],
  rules: ['self', 'enemy', 'all'],
} satisfies Partial<Record<CardEffect['kind'], CardTarget[]>>

const defaultBackground = '/assets/game/arts/map/background/cave_01_03_bg.png'
const actionLabels: Record<EnemyAction['kind'], string> = {
  damage: '攻撃', lust: '誘惑', block: '防御', buff: '状態付与', escape: '逃走', rules: '特殊行動',
}

// Enemies are package-local and use the simulator's built-in traits.
export type EncounterMod = {
  formatVersion: 2
  manifest: NamedTranslations & { id: string; name: string; version?: string; author?: string; description?: string; requiresEngine?: string }
  enemies: ModEnemy[]
  encounters: ModEncounter[]
  cards: ModCard[]
  trinkets: ModTrinket[]
}

export type InstalledMod = { pack: EncounterMod; archive: Blob; images: ReadonlyMap<string, string>; enabled: boolean; project?: true }

// Change this in a Remix that defines its own engine compatibility contract.
export const MOD_ENGINE_ID = 'sir-battle-web'

const traits = new Set<string>(TRAITS.map(({ id }) => id))

function check(condition: unknown, field: string): asserts condition {
  if (!condition) throw new LocalizedError('無効な項目：{field}', { field })
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
const idValid = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value)
const textValid = (value: unknown, max = 120) => typeof value === 'string' && value.trim().length > 0 && value.length <= max

function validateTranslations(value: unknown, field: string, limits: Record<string, number>) {
  if (value === undefined) return
  const entries = record(value)
  check(entries === value, field)
  for (const [locale, translated] of Object.entries(entries)) {
    const fields = record(translated)
    check(isLocale(locale) && fields === translated, `${field}.${locale}`)
    for (const [key, text] of Object.entries(fields)) {
      check(Object.hasOwn(limits, key) && textValid(text, limits[key]), `${field}.${locale}.${key}`)
    }
  }
}
const numberIn = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
const integerIn = (value: unknown, min: number, max: number) => Number.isInteger(value) && numberIn(value, min, max)
export const modImagePath = /^assets\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(png|webp|jpe?g)$/i
const assetValid = (value: unknown) => typeof value === 'string' && (
  (/^\/assets\/game\/[a-z0-9_ ./-]+\.(?:png|webp|jpe?g)$/i.test(value) && !value.includes('..')) ||
  modImagePath.test(value)
)
const traitValid = (value: unknown) => typeof value === 'string' && traits.has(value)
const soundValid = (value: unknown) => typeof value === 'string' &&
  /^\/assets\/game\/music src\/(?:sfx|monster sfx)\/[a-z0-9_ .-]+\.ogg$/i.test(value) && !value.includes('..')

function uniqueEntries(value: unknown, field: string, max: number): Record<string, unknown>[] {
  check(Array.isArray(value) && value.length > 0 && value.length <= max, field)
  const entries = value.map(record)
  check(entries.every((entry) => idValid(entry.id)), `${field}.id`)
  check(new Set(entries.map((entry) => entry.id)).size === entries.length, `${field} の重複 ID`)
  return entries
}

function validateRules(steps: unknown, field: string, allowDraw = true) {
  let nodes = 0
  const visit = (depth: number, path: string) => check(++nodes <= 256 && depth <= 12, path)
  const pathValid = (path: unknown) => typeof path === 'string' && path.length <= 180 &&
    /^(?:battle|initial|source|target|card|item|event)(?:\.[a-zA-Z0-9_:-]+)*$/.test(path)
  function value(input: unknown, path: string, depth: number) {
    visit(depth, path)
    if (input === null || typeof input === 'boolean' || typeof input === 'string' ||
        (typeof input === 'number' && Number.isFinite(input))) return
    const node = record(input)
    if ('path' in node) {
      check(pathValid(node.path), `${path}.path`)
      check(node.fallback === undefined || node.fallback === null ||
        ['number', 'string', 'boolean'].includes(typeof node.fallback), `${path}.fallback`)
    } else if ('count' in node) {
      check(pathValid(node.count), `${path}.count`)
      if (node.where !== undefined) condition(node.where, `${path}.where`, depth + 1)
    } else {
      check(typeof node.math === 'string' && ['+', '-', '*', '/'].includes(node.math), `${path}.math`)
      value(node.left, `${path}.left`, depth + 1)
      value(node.right, `${path}.right`, depth + 1)
    }
  }
  function condition(input: unknown, path: string, depth: number) {
    visit(depth, path)
    const node = record(input)
    if ('all' in node || 'any' in node) {
      const list = 'all' in node ? node.all : node.any
      check(Array.isArray(list) && list.length, path)
      list.forEach((child, index) => condition(child, `${path}[${index}]`, depth + 1))
    } else if ('not' in node) {
      condition(node.not, `${path}.not`, depth + 1)
    } else {
      check(typeof node.op === 'string' && ['eq', 'ne', 'lt', 'lte', 'gt', 'gte'].includes(node.op), `${path}.op`)
      value(node.left, `${path}.left`, depth + 1)
      value(node.right, `${path}.right`, depth + 1)
    }
  }
  function list(input: unknown, path: string, depth: number) {
    check(Array.isArray(input) && input.length, path)
    input.forEach((entry, index) => {
      const node = record(entry)
      const step = `${path}[${index}]`
      visit(depth, step)
      if ('if' in node) {
        condition(node.if, `${step}.if`, depth + 1)
        list(node.then, `${step}.then`, depth + 1)
        if (node.else !== undefined) list(node.else, `${step}.else`, depth + 1)
      } else if (node.op === 'say') {
        check(textValid(node.text, 240), `${step}.text`)
        check(node.name === undefined || textValid(node.name, 48), `${step}.name`)
        check(node.speaker === undefined || node.speaker === 'source' || node.speaker === 'player' || node.speaker === 'target', `${step}.speaker`)
      } else {
        check(typeof node.op === 'string' && ['damage', 'block', 'lust', 'heal', 'trait', 'draw'].includes(node.op), `${step}.op`)
        check(typeof node.target === 'string' && ['player', 'source', 'target', 'all-enemies'].includes(node.target), `${step}.target`)
        if (node.op === 'draw') {
          check(allowDraw, `${step}.op (card-drawn では draw を使用できません)`)
          check(node.target === 'player', `${step}.target`)
        }
        if (node.op === 'trait') check(traitValid(node.trait), `${step}.trait`)
        value(node.amount, `${step}.amount`, depth + 1)
      }
    })
  }
  list(steps, field, 0)
}

function parseModTrinkets(value: unknown): ModTrinket[] {
  if (value === undefined) return []
  return uniqueEntries(value, 'trinkets', 48).map((trinket) => {
    const field = `trinkets.${trinket.id}`
    check(textValid(trinket.name) && textValid(trinket.description, 600), `${field}.name / description`)
    validateTranslations(trinket.translations, `${field}.translations`, { name: 120, description: 600 })
    check(trinket.icon === undefined || assetValid(trinket.icon), `${field}.icon`)
    const triggers = Object.entries(record(trinket.triggers))
    check(triggers.length, `${field}.triggers`)
    for (const [event, steps] of triggers) {
      check(['battle-start', 'card-drawn', 'card-played'].includes(event), `${field}.triggers.${event}`)
      validateRules(steps, `${field}.triggers.${event}`, event !== 'card-drawn')
    }
    return trinket as ModTrinket
  })
}

function parseModCards(value: unknown): ModCard[] {
  if (value === undefined) return []
  return uniqueEntries(value, 'cards', 96).map((card) => {
    const field = `cards.${card.id}`
    check(textValid(card.name), `${field}.name`)
    validateTranslations(card.translations, `${field}.translations`, { name: 120, detail: 600, description: 600 })
    check(integerIn(card.cost, 0, 99), `${field}.cost`)
    check(card.type === undefined || card.type === 'ACTION' || card.type === 'SKILL' || card.type === 'POWER', `${field}.type`)
    check(card.icon === undefined || assetValid(card.icon), `${field}.icon`)
    check(card.sound === undefined || soundValid(card.sound), `${field}.sound`)
    for (const key of ['detail', 'description']) {
      check(card[key] === undefined || textValid(card[key], 600), `${field}.${key}`)
    }
    for (const key of ['retain', 'exhaust']) {
      check(card[key] === undefined || typeof card[key] === 'boolean', `${field}.${key}`)
    }

    const effect = record(card.effect)
    const kind = effect.kind as keyof typeof cardTargets
    check(typeof kind === 'string' && Object.hasOwn(cardTargets, kind), `${field}.effect.kind`)
    const targets: readonly CardTarget[] = cardTargets[kind]
    check(card.target === undefined || targets.some((target) => target === card.target), `${field}.target`)
    const minimum = kind === 'trait' ? 1 : 0
    if (kind !== 'rules') check(integerIn(effect.amount, minimum, kind === 'draw' ? 6 : kind === 'trait' ? 999 : 9999), `${field}.effect.amount`)
    const keys = ['kind', 'amount']
    if (kind === 'damage-times') {
      keys.push('times')
      check(integerIn(effect.times, 1, 12), `${field}.effect.times`)
    }
    if (kind === 'trait') {
      keys.push('trait')
      check(traitValid(effect.trait), `${field}.effect.trait`)
    }
    if (kind === 'rules') {
      keys.push('steps')
      validateRules(effect.steps, `${field}.effect.steps`)
      check(textValid(card.detail, 600), `${field}.detail`)
    }
    check(Object.keys(effect).every((key) => keys.includes(key)), `${field}.effect のフィールド`)
    return card as ModCard
  })
}

export function parseEncounterMod(value: unknown): EncounterMod {
  const pack = record(value)
  check(pack.formatVersion === 2, 'formatVersion (2)')
  const manifest = record(pack.manifest)
  check(idValid(manifest.id) && textValid(manifest.name), 'manifest.id / manifest.name')
  validateTranslations(manifest.translations, 'manifest.translations', { name: 120, description: 1000 })
  if (manifest.requiresEngine !== undefined) {
    check(idValid(manifest.requiresEngine), 'manifest.requiresEngine')
    if (manifest.requiresEngine !== MOD_ENGINE_ID) {
      throw new LocalizedError('この Mod にはエンジン「{required}」が必要です。現在のエンジン：「{current}」。', {
        required: manifest.requiresEngine, current: MOD_ENGINE_ID,
      })
    }
  }
  for (const [key, limit] of [['version', 40], ['author', 120], ['description', 1000]] as const) {
    check(manifest[key] === undefined || textValid(manifest[key], limit), `manifest.${key}`)
  }
  const cards = parseModCards(pack.cards)
  const trinkets = parseModTrinkets(pack.trinkets)
  const hasEncounters = pack.enemies !== undefined || pack.encounters !== undefined
  check(hasEncounters || cards.length || trinkets.length, 'encounters.json / cards.json / trinkets.json')
  const enemies = hasEncounters ? uniqueEntries(pack.enemies, 'enemies', 48) : []
  const encounters = hasEncounters ? uniqueEntries(pack.encounters, 'encounters', 48) : []
  const actionCounts = new Map<unknown, number>()

  for (const enemy of enemies) {
    const field = `enemies.${enemy.id}`
    check(textValid(enemy.name) && integerIn(enemy.hp, 1, 9999) && integerIn(enemy.maxLust, 1, 9999), field)
    validateTranslations(enemy.translations, `${field}.translations`, { name: 120 })
    check(assetValid(enemy.image), `${field}.image`)
    check(enemy.actionPattern === undefined || (typeof enemy.actionPattern === 'string' &&
      ['alternating', 'lust-weighted', 'deer'].includes(enemy.actionPattern)), `${field}.actionPattern`)
    check(enemy.lustActionWeight === undefined || numberIn(enemy.lustActionWeight, 0, 10), `${field}.lustActionWeight`)
    check(enemy.initialTraits === undefined || (record(enemy.initialTraits) === enemy.initialTraits &&
      Object.entries(record(enemy.initialTraits)).every(([id, stacks]) => traitValid(id) && integerIn(stacks, 1, 999))), `${field}.initialTraits`)
    check(Array.isArray(enemy.actions) && enemy.actions.length > 0 && enemy.actions.length <= 24, `${field}.actions`)
    const actions = enemy.actions.map(record)
    const pattern = enemy.actionPattern
    if (pattern === 'lust-weighted') {
      check(actions.some((action) => !action.lustAction) && actions.some((action) => action.lustAction), `${field}.actions (lust-weighted)`)
    }
    if (pattern === 'deer') check(actions.length === 2, `${field}.actions`)
    for (const [index, action] of actions.entries()) {
      const actionField = `${field}.actions[${index}]`
      check(typeof action.kind === 'string' && Object.hasOwn(actionLabels, action.kind), `${actionField}.kind`)
      if (action.kind === 'rules') validateRules(action.steps, `${actionField}.steps`)
      else check(integerIn(action.value, 0, 9999), `${actionField}.value`)
      check(action.label === undefined || textValid(action.label), `${actionField}.label`)
      for (const flag of ['guardAllies', 'lustAction', 'soundAtWindup']) {
        check(action[flag] === undefined || typeof action[flag] === 'boolean', `${field}.actions.${flag}`)
      }
      check(action.hits === undefined || integerIn(action.hits, 1, 12), `${field}.actions.hits`)
      check(action.trait === undefined ? action.kind !== 'buff' : traitValid(action.trait), `${field}.actions.trait`)
      check(action.sound === undefined || soundValid(action.sound), `${field}.actions.sound`)
      if (action.playerTrait !== undefined) {
        const effect = record(action.playerTrait)
        check(action.kind === 'damage' && traitValid(effect.id) && integerIn(effect.stacks, 1, 999), `${field}.actions.playerTrait`)
      }
    }
    actionCounts.set(enemy.id, actions.length)
  }

  for (const encounter of encounters) {
    const field = `encounters.${encounter.id}`
    check(textValid(encounter.name), `${field}.name`)
    validateTranslations(encounter.translations, `${field}.translations`, { name: 120, description: 600 })
    check(encounter.description === undefined || textValid(encounter.description, 600), `${field}.description`)
    check(encounter.background === undefined || assetValid(encounter.background), `${field}.background`)
    check(Array.isArray(encounter.enemies) && encounter.enemies.length > 0 && encounter.enemies.length <= 8, `${field}.enemies`)
    for (const [index, value] of encounter.enemies.entries()) {
      const slot = typeof value === 'string' ? { enemy: value } : record(value)
      const slotField = `${field}.enemies[${index}]`
      const count = actionCounts.get(slot.enemy)
      check(count, `${slotField}.enemy (${slot.enemy ?? '未指定'})`)
      check(slot.position === undefined || numberIn(slot.position, 0, 1), `${slotField}.position`)
      check(slot.initialActionIndex === undefined || integerIn(slot.initialActionIndex, 0, count - 1), `${slotField}.initialActionIndex`)
      if (slot.layout !== undefined) {
        const layout = record(slot.layout)
        for (const key of ['centerY', 'width', 'height', 'spriteX', 'spriteY', 'intentY', 'statsY']) {
          check(numberIn(layout[key], ['width', 'height'].includes(key) ? 1 : -1080, 1920), `${field}.layout.${key}`)
        }
        for (const key of ['intentX', 'statsX']) {
          check(layout[key] === undefined || numberIn(layout[key], -1920, 1920), `${field}.layout.${key}`)
        }
        check(layout.spriteScale === undefined || numberIn(layout.spriteScale, 0.05, 3), `${field}.layout.spriteScale`)
      }
    }
  }
  return { formatVersion: 2, manifest, enemies, encounters, cards, trinkets } as EncounterMod
}

export function getModTrinkets(pack: EncounterMod, images: ReadonlyMap<string, string>, locale: Locale = 'ja'): ModTrinketDefinition[] {
  return pack.trinkets.map((trinket) => ({
    ...localize<ModTrinket>(trinket, locale),
    id: `${pack.manifest.id}:${trinket.id}`,
    source: localize<EncounterMod['manifest']>(pack.manifest, locale).name,
    icon: trinket.icon ? images.get(trinket.icon) ?? trinket.icon : undefined,
  }))
}

export function getModCards(pack: EncounterMod, images: ReadonlyMap<string, string>, locale: Locale = 'ja'): CardDefinition[] {
  return pack.cards.map((card) => {
    const { kind, amount, times, trait } = card.effect
    const target = card.target ?? cardTargets[kind as keyof typeof cardTargets][0]
    const traitDefinition = TRAITS.find(({ id }) => id === trait)
    const traitName = traitDefinition ? localize<{ name: string }>(traitDefinition, locale).name : trait
    const details = locale === 'zh' ? {
      damage: `造成 ${amount} 点伤害`, 'damage-times': `造成 ${times} 次 ${amount} 点伤害`,
      'damage-all': `对所有敌人造成 ${amount} 点伤害`, block: `获得 ${amount} 点护甲`,
      lust: `施加 ${amount} 点欲望`, 'lust-reduce': `减少 ${amount} 点欲望`,
      heal: `回复 ${amount} 点生命`, trait: `施加 ${amount} 层${traitName}`, draw: `抽 ${amount} 张牌`,
    } : locale === 'en' ? {
      damage: `Deal ${amount} damage`, 'damage-times': `Deal ${amount} damage ${times} times`,
      'damage-all': `Deal ${amount} damage to all enemies`, block: `Gain ${amount} Armor`,
      lust: `Apply ${amount} Lust`, 'lust-reduce': `Reduce Lust by ${amount}`,
      heal: `Restore ${amount} HP`, trait: `Apply ${amount} ${traitName}`, draw: `Draw ${amount} ${amount === 1 ? 'card' : 'cards'}`,
    } : {
      damage: `${amount} ダメージを与える`, 'damage-times': `${amount} ダメージを ${times} 回与える`,
      'damage-all': `敵全体に ${amount} ダメージを与える`, block: `${amount} ブロックを得る`,
      lust: `${amount} 淫欲を与える`, 'lust-reduce': `淫欲を ${amount} 減らす`,
      heal: `HP を ${amount} 回復する`, trait: `${traitName} を ${amount} 付与する`, draw: `カードを ${amount} 枚引く`,
    }
    const targetName = {
      ja: { self: '自分', enemy: '敵1体', all: '敵全体', everyone: '敵全体と自分' },
      zh: { self: '自身', enemy: '一名敌人', all: '所有敌人', everyone: '自身和所有敌人' },
      en: { self: 'Self', enemy: 'One enemy', all: 'All enemies', everyone: 'Self and all enemies' },
    }[locale][target]
    const detail = card.detail ?? [
      ['lust', 'lust-reduce', 'trait'].includes(kind)
        ? `${targetName}${locale === 'en' ? ': ' : '：'}${details[kind as keyof typeof details]}`
        : details[kind as keyof typeof details],
      card.retain ? { ja: '「保持」', zh: '[保留]', en: '[Retain]' }[locale] : '',
      card.exhaust ? { ja: '「消費」', zh: '[消耗]', en: '[Exhaust]' }[locale] : '',
    ].filter(Boolean).join('\n')
    return {
      ...card,
      effect: { ...card.effect, amount: card.effect.amount ?? 0 },
      id: `${pack.manifest.id}:${card.id}`,
      source: localize<EncounterMod['manifest']>(pack.manifest, locale).name,
      type: card.type ?? (kind.startsWith('damage') ? 'ACTION' : 'SKILL'),
      target, detail,
      description: card.description ?? '',
      icon: card.icon ? images.get(card.icon) ?? card.icon : '',
      tooltipTraits: trait ? [trait] : undefined,
      retain: card.retain ?? false, exhaust: card.exhaust ?? false,
      canPlay: true, swift: false, tags: [],
    }
  })
}

export function getModEncounters(pack: EncounterMod, images: ReadonlyMap<string, string>, locale: Locale = 'ja'): EncounterDefinition[] {
  const { id: modId, name: source } = localize<EncounterMod['manifest']>(pack.manifest, locale)
  const enemies = new Map(pack.enemies.map((enemy) => [enemy.id, enemy]))
  return pack.encounters.map((encounter) => localize<ModEncounter>(encounter, locale))
    .map(({ id, name, description = '', background = defaultBackground, enemies: slots }) => ({
    id: `${modId}:${id}`,
    chapter: 'Mod',
    source,
    name,
    description,
    background: images.get(background) ?? background,
    enemies: slots.map((slot, index) => {
      const { enemy, position, layout, initialActionIndex } = typeof slot === 'string' ? { enemy: slot } : slot
      const definition = localize<ModEnemy>(enemies.get(enemy)!, locale)
      const rows = slots.length > 4 ? 2 : 1
      const row = rows === 1 ? 0 : Math.floor(index / 4)
      const column = index % 4
      const columns = Math.min(4, slots.length - row * 4)
      const centerY = rows === 1 ? 430 : 230 + row * 305
      return {
        ...definition,
        image: images.get(definition.image) ?? definition.image,
        id: `${modId}:${enemy}`,
        position: position ?? (columns === 1 ? .23 : .12 + .39 * column / (columns - 1)),
        layout: layout ?? {
          centerY, width: slots.length === 1 ? 500 : 238, height: rows === 1 ? 340 : 190,
          spriteX: 0, spriteY: 0, spriteScale: 1, fitSprite: true,
          intentY: centerY - (rows === 1 ? 205 : 124), statsY: centerY + (rows === 1 ? 100 : 39),
        },
        initialActionIndex,
        actions: definition.actions.map((action) => ({ ...action, value: action.value ?? 0, label: action.label ?? actionLabels[action.kind] })),
      }
    }),
  }))
}

export function makeExampleMod(encounters: EncounterDefinition[]): EncounterMod {
  const bellCrab: ModEnemy = {
    id: 'bell-crab',
    name: '鐘殻ガニ',
    hp: 34,
    maxLust: 45,
    image: '/assets/mod-example/bell-crab.png',
    actions: [
      { kind: 'block', value: 7, sound: BATTLE_AUDIO.mercenaryGuard.src },
      { kind: 'rules', value: 0, label: 'ハサミの一撃（ターン終了時の手札で変化）', sound: BATTLE_AUDIO.mercenaryAttack.src, steps: [{
        if: { op: 'gte', left: { path: 'initial.hand.length' }, right: 3 },
        then: [{ op: 'say', text: '手札が多いな。まとめて叩き落としてやる！' }, { op: 'damage', target: 'player', amount: 12 }],
        else: [{ op: 'damage', target: 'player', amount: 7 }],
      }] },
    ],
  }
  const enemies = new Map<string, EncounterMod['enemies'][number]>()
  for (const { enemies: roster } of encounters) {
    for (const { position: _position, layout: _layout, initialActionIndex: _index, ...enemy } of roster) {
      enemies.set(enemy.id, enemy)
    }
  }
  return {
    formatVersion: 2,
    manifest: {
      id: 'cave-creatures-example', name: '洞窟の遭遇サンプル', version: '1.5.0',
      author: 'SiR Battle Web Simulator', description: '鐘殻ガニ、カード「鐘殻の構え」、装飾品「欠けた小鐘」、コウモリ・トビウオの遭遇を収録。',
    },
    enemies: [...enemies.values(), bellCrab],
    cards: [{
      id: 'bell-shell-stance', name: '鐘殻の構え', cost: 1,
      icon: '/assets/mod-example/bell-crab.png',
      detail: '8 ブロックを得る。HP が半分以下なら、残りの手札の行動カード1枚につき追加で2ブロックを得る。',
      effect: { kind: 'rules', amount: 0, steps: [
        { op: 'block', target: 'player', amount: 8 },
        {
          if: { op: 'lte', left: { path: 'battle.player.hp' }, right: { math: '/', left: { path: 'battle.player.maxHp' }, right: 2 } },
          then: [{ op: 'say', speaker: 'player', text: 'まだ倒れるわけにはいかない。手札を使って守りを固めよう。' }, { op: 'block', target: 'player', amount: {
            math: '*', left: 2, right: { count: 'battle.hand', where: { op: 'eq', left: { path: 'item.type' }, right: 'ACTION' } },
          } }],
        },
      ] },
    }],
    trinkets: [{
      id: 'chipped-bell', name: '欠けた小鐘',
      description: '戦闘開始時に3ブロックを得る。行動カードを引くたび1ブロック、スキルカードを使うたび1ブロックを得る。',
      icon: '/assets/mod-example/bell-crab.png',
      triggers: {
        'battle-start': [
          { op: 'block', target: 'player', amount: 3 },
          { op: 'say', speaker: 'player', text: '小鐘の音が守りになる。最初からブロックを得られた。' },
        ],
        'card-drawn': [{
          if: { op: 'eq', left: { path: 'card.type' }, right: 'ACTION' },
          then: [{ op: 'block', target: 'player', amount: 1 }],
        }],
        'card-played': [{
          if: { op: 'eq', left: { path: 'card.type' }, right: 'SKILL' },
          then: [{ op: 'block', target: 'player', amount: 1 }],
        }],
      },
    }],
    encounters: [
      ...encounters.map(({ id, name, description, background, enemies: roster }) => ({
        id, name, description, background,
        enemies: roster.map(({ id: enemy, position, layout, initialActionIndex }) => ({ enemy, position, layout, initialActionIndex })),
      })),
      {
        id: 'bell-crab-encounter', name: '鐘殻ガニ',
        description: '古い鐘を背負ったカニが、殻にこもる防御とハサミの一撃を交互に繰り出す。',
        enemies: [bellCrab.id],
      },
    ],
  }
}

