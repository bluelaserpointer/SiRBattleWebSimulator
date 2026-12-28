import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const sourceArg = process.argv[2]
const sourceRoot = path.resolve(sourceArg || path.join('..', 'SIRNekoChatMod', 'Sister in Ruina'))
const projectRoot = path.resolve(import.meta.dirname, '..')
const outputRoot = path.join(projectRoot, 'public', 'assets', 'game')
const generatedFile = path.join(projectRoot, 'src', 'data', 'catalog.generated.ts')

const cardTypeNames = ['ACTION', 'SKILL', 'POWER', 'SPECIAL', 'DEVICE', 'STATUS', 'ITEM']
const targetNames = ['self', 'enemy', 'all', 'everyone']

function parseCsv(input) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"'
        index += 1
      } else if (char === '"') {
        quoted = false
      } else {
        field += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''))
      rows.push(row)
      row = []
      field = ''
    } else {
      field += char
    }
  }
  if (field || row.length) {
    row.push(field.replace(/\r$/, ''))
    rows.push(row)
  }
  return rows
}

function scalar(text, key, fallback = undefined) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = text.match(new RegExp(`^${escaped}(?:\\s*:[^=]*)?\\s*=\\s*(.*)$`, 'm'))
  if (!match) return fallback
  const value = match[1].trim()
  if (/^(true|false)$/.test(value)) return value === 'true'
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value)
  if (value.startsWith('&"') || value.startsWith('"')) return value.replace(/^&?"|"\s*$/g, '')
  return value
}

function extResources(text) {
  const resources = new Map()
  const regex = /\[ext_resource type="[^"]+"(?: uid="[^"]+")? path="([^"]+)" id="([^"]+)"\]/g
  for (const match of text.matchAll(regex)) resources.set(match[2], match[1])
  return resources
}

function localGamePath(resourcePath) {
  return path.join(sourceRoot, ...resourcePath.replace(/^res:\/\//, '').split('/'))
}

function publicAssetPath(resourcePath) {
  return `/assets/game/${resourcePath.replace(/^res:\/\//, '')}`
}

async function copyAsset(resourcePath) {
  const relative = resourcePath.replace(/^res:\/\//, '')
  const destination = path.join(outputRoot, ...relative.split('/'))
  await mkdir(path.dirname(destination), { recursive: true })
  await copyFile(localGamePath(resourcePath), destination)
}

function inferEffect(scriptPath, text, scriptText, canPlay) {
  const filename = path.basename(scriptPath, '.gd')
  const field = (name, fallback) => scalar(text, name, scalar(scriptText, `@export var ${name}`, fallback))
  const effect = { kind: canPlay ? 'unknown' : 'unplayable', amount: 0 }
  const explicit = {
    aegis: { kind: 'choose-discard', amount: 1, block: field('base_block', 5) },
    devotion: { kind: 'choose-discard', amount: 1, draw: 3 },
    revelation: { kind: 'draw-discard', amount: 2, draw: 3 },
    double_edge: { kind: 'damage-discard', amount: field('base_damage', 11) },
    duality: { kind: 'choose-draw', amount: field('cards_num', 3) },
    free_play: { kind: 'choose-free', amount: 1 },
    fire_sale: { kind: 'discard-all-block', amount: field('base_block', 5) },
    flask: { kind: 'heal', amount: field('percent', 50), percent: true },
    howl: { kind: 'howl', amount: field('trait_stacks', 1), trait: field('trait_id', 'strength') },
    nectar: { kind: 'heal-lust', amount: field('heal', 5), selfLust: field('lust', 30) },
    mini_actuator: { kind: 'actuator', amount: field('base_lust', 30), selfLust: field('self_lust', 12) },
    low_blow: { kind: 'damage-lust-reduce', amount: field('base_damage', 4), selfLust: field('base_reduce_lust', 0) },
    body_slam: { kind: 'block-damage', amount: 0 },
    hand: { kind: 'none', amount: 0, exhaustTrait: field('trait_id', ''), exhaustStacks: field('trait_stacks', -1) },
    spirit_hand_pussy: { kind: 'none', amount: 0, handLust: field('self_lust', 5), exhaustTrait: field('trait_id', ''), exhaustStacks: field('trait_stacks', -1) },
    crotch_rope: { kind: 'none', amount: 0, handLust: field('self_lust', 8), handLustOnAction: true },
    card: { kind: canPlay ? 'none' : 'unplayable', amount: 0 },
  }
  if (explicit[filename]) return explicit[filename]
  if (['fire', 'ice1', 'ice2', 'chant_buff'].includes(filename)) {
    effect.kind = 'chant'
    effect.amount = Number(scalar(text, 'base_damage', scalar(text, 'base_block2', scalar(text, 'base_block', scalar(text, 'trait_stacks', scalar(scriptText, '@export var trait_stacks', 0))))))
    effect.chantCard = scalar(text, 'chant_card_id', '')
    effect.polarity = Number(scalar(text, 'polarity', 0))
    effect.chantEffect = filename === 'fire'
      ? 'damage-all'
      : filename === 'chant_buff'
        ? 'trait'
        : 'block'
    if (filename === 'ice1') effect.immediateBlock = Number(scalar(text, 'base_block1', 0))
    if (filename === 'ice2') effect.immediateDraw = 1
    if (filename === 'chant_buff') effect.trait = scalar(text, 'trait_id', '')
  } else if (['polarity_fire+', 'polarity_ice+'].includes(filename)) {
    effect.kind = filename === 'polarity_fire+' ? 'damage-all' : 'block'
    effect.amount = Number(scalar(text, filename === 'polarity_fire+' ? 'base_damage' : 'base_block', 0))
    effect.polarity = filename === 'polarity_fire+' ? 1 : 2
    effect.triggerPolarity = scalar(text, 'trigger_polarity', false)
  } else if (filename.includes('attack_times') || filename.includes('thrust_attack_times')) {
    effect.kind = 'damage-times'
    effect.amount = scalar(text, 'base_damage', scalar(scriptText, '@export var base_damage', scalar(scriptText, 'var base_damage', 4)))
    effect.times = scalar(text, 'times', scalar(scriptText, '@export var times', 2))
  } else if (filename.includes('attack_block')) {
    effect.kind = 'damage-block'
    effect.amount = scalar(text, 'base_damage', scalar(scriptText, '@export var base_damage', 4))
    effect.block = scalar(text, 'base_block', scalar(scriptText, '@export var base_block', 4))
  } else if (filename.includes('attack_debuff')) {
    effect.kind = 'damage'
    effect.amount = scalar(text, 'base_damage', scalar(scriptText, '@export var base_damage', 4))
    effect.trait = scalar(text, 'trait_id', '')
    effect.amountTrait = scalar(text, 'trait_stacks', scalar(scriptText, '@export var trait_stacks', 2))
  } else if (filename.includes('attack') || ['exploit', 'low_blow', 'body_slam'].includes(filename)) {
    effect.kind = 'damage'
    effect.amount = scalar(text, 'base_damage', scalar(scriptText, '@export var base_damage', scalar(scriptText, 'var base_damage', 4)))
  } else if (filename.includes('block')) {
    effect.kind = 'block'
    effect.amount = scalar(text, 'base_block', scalar(scriptText, '@export var base_block', 5))
  } else if (filename === 'lust_reduce_logic') {
    effect.kind = 'lust-reduce'
    effect.amount = scalar(text, 'base_lust', scalar(scriptText, '@export var base_lust', 15))
  } else if (filename.includes('lust')) {
    effect.kind = 'lust'
    effect.amount = scalar(text, 'base_lust', scalar(scriptText, '@export var base_lust', 15))
  } else if (filename === 'heal_logic' || filename === 'item_heal_logic') {
    effect.kind = 'heal'
    effect.amount = scalar(text, 'amount', scalar(scriptText, '@export var amount', 5))
    effect.percent = scalar(text, 'is_percent', false)
  } else if (filename === 'item_heal_buff_logic') {
    effect.kind = 'heal-trait'
    effect.amount = scalar(text, 'amount', 5)
    effect.trait = scalar(text, 'trait_id', '')
    effect.stacks = scalar(text, 'trait_stacks', 1)
  } else if (filename.includes('buff')) {
    effect.kind = 'trait'
    effect.amount = scalar(text, 'trait_stacks', 1)
    effect.trait = scalar(text, 'trait_id', scalar(scriptText, '@export var trait_id', ''))
  } else if (filename === 'skim') {
    effect.kind = 'draw'
    effect.amount = 3
  }
  if (filename.startsWith('strike_attack') || filename.startsWith('thrust_attack')) {
    effect.attackBonus = filename.startsWith('strike_attack') ? 'guarded' : 'attacking'
    effect.bonusRate = field('rate', effect.attackBonus === 'guarded' ? 50 : 25)
  }
  if (filename === 'exploit') {
    effect.condition = 'prostration'
    effect.multiplier = 3
  }
  return effect
}

const translationText = await readFile(path.join(sourceRoot, 'translation', 'SiR translation - Summary.csv'), 'utf8')
const translations = new Map(parseCsv(translationText).slice(1).map((row) => [row[0], { en: row[1], zh: row[2], ja: row[3] }]))
const traitDb = await readFile(path.join(sourceRoot, 'database', 'trait_db.tres'), 'utf8')
const traitEntries = [...traitDb.matchAll(/&?"([^"]+)":\s*"([^"]+)"/g)].map((match) => ({ id: match[1], path: match[2] }))
const traitResources = await Promise.all(traitEntries.map(async (entry) => ({
  ...entry,
  text: await readFile(localGamePath(entry.path), 'utf8'),
})))
const translate = (key, locale = 'ja', fallback = key) =>
  translations.get(key)?.[locale]?.trim() || translations.get(key)?.ja?.trim() || fallback
const traitNames = new Map(traitResources.map(({ id, text }) => [id, scalar(text, '_trait_name', id)]))
const localizations = (format) => Object.fromEntries(['zh', 'en'].map((locale) => [locale, format(locale)]))

const referenceNames = Object.fromEntries([
  'WAYWARD', 'MERCENARY', 'DEER', 'UNICORN_SPIRIT', 'WOLF', 'WOLVES', 'SNAKE',
  'UNICORN', 'RIFLEBIRD', 'PANGOLIN', 'CRYSTAL_SPIRITS', 'BAT', 'FLYING_FISH',
  'ROPEMAN', 'BANDANA_MEN', 'OLD_BANDANA_MAN', 'VINE', 'BEAR', 'GOAT', 'KEEPER',
].map((key) => [key, localizations((locale) => translate(key, locale))]))
const referenceTrinkets = Object.fromEntries(Object.entries({
  blindfold: 'BLINDFOLD', coin_of_misfortune: 'COIN_OF_MISFORTUNE', rope_armor: 'ROPE_ARMOR',
  slime_core: 'SLIMECORE', wolf_bracelet: 'WOLF_BRACELET',
}).map(([id, key]) => [id, localizations((locale) => ({
  name: translate(`TRINKET_NAME_${key}`, locale),
  description: translate(`TRINKET_TOOLTIP_${key}`, locale),
}))]))
const missingCardNames = {
  empower: { ja: '強化', zh: '强化', en: 'Empower' },
  'empower+': { ja: '強化', zh: '强化', en: 'Empower' },
  duality: { ja: '二面性', zh: '两面性', en: 'Duality' },
  free_play: { ja: '自由行動', zh: '自由行动', en: 'Free Play' },
}

const cardTooltipKeywords = Object.fromEntries([
  ['chanting', 'CHANTING'],
  ['astral', 'ASTRAL'],
  ['umbral', 'UMBRAL'],
  ['retain', 'RETAIN'],
  ['exhausts', 'EXHAUSTS'],
  ['purge', 'PURGE'],
  ['selfDestruct', 'SELF_DESTRUCT'],
  ['swift', 'SWIFT'],
].map(([id, key]) => [id, {
  name: translate(key), tooltip: translate(`TOOLTIP_${key}`),
  translations: localizations((locale) => ({ name: translate(key, locale), tooltip: translate(`TOOLTIP_${key}`, locale) })),
}]))

function formatCardDetail(text, scriptPath, scriptText, effect, locale = 'ja') {
  const detail = text.match(/^_detail = "((?:\\.|[^"\\])*)"/m)?.[1] ?? ''
  const lines = detail.replaceAll('\\n', '\n').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const field = (name, fallback) => scalar(text, name, scalar(scriptText, `@export var ${name}`, scalar(scriptText, `var ${name}`, fallback)))
  const red = (value) => `[color='ff0000']${value}[/color]`
  const blue = (value) => `[color='0044ff']${value}[/color]`
  const damage = field('base_damage', effect.amount)
  const block = field('base_block', effect.amount)
  const amount = field('amount', effect.amount)
  const heal = field('is_percent', false) ? `${amount}%` : amount
  const traitId = field('trait_id', '')
  const traitName = (id) => translate(traitNames.get(id) ?? id, locale)
  const trait = `${Math.abs(field('trait_stacks', 1))} ${red(traitName(traitId))}`
  const logic = path.basename(scriptPath || '', '.gd')
  const argsByLogic = {
    attack_logic: [red(damage)],
    attack_times_logic: [red(damage), field('times', 2)],
    strike_attack_logic: [red(damage), field('rate', 0)],
    thrust_attack_logic: [red(damage), field('rate', 0)],
    thrust_attack_times_logic: [red(damage), field('times', 2), field('rate', 0)],
    attack_block_logic: [red(damage), blue(block)],
    attack_debuff_logic: [red(damage), trait],
    exploit: [red(damage), red(traitName(field('condition_trait', 'prostration')))],
    low_blow: [red(damage), field('base_reduce_lust', 0)],
    double_edge: [red(damage), 1],
    block_logic: [blue(block)],
    fire_sale: [blue(block)],
    aegis: [1, blue(block)],
    devotion: [1, 3],
    buff_logic: [trait],
    item_buff_logic: [trait],
    chant_buff: [trait],
    howl: [trait, trait],
    item_heal_buff_logic: [heal, trait],
    item_heal_logic: [heal],
    heal_logic: [heal],
    flask: [`${field('percent', 0)}%`],
    nectar: [field('heal', 0), field('lust', 0)],
    mini_actuator: [field('self_lust', 0), field('base_lust', 0)],
    spirit_hand_pussy: [field('self_lust', 0)],
    fire: [damage],
    'polarity_fire+': [damage],
    'polarity_ice+': [block],
    ice1: [field('base_block1', 5), field('base_block2', 5)],
    ice2: [1, block],
    skim: [3],
    revelation: [3, 2],
    crotch_rope: [field('self_lust', 8)],
    lust_logic: [field('base_lust', effect.amount)],
    lust_reduce_logic: [field('base_lust', effect.amount)],
  }
  const args = argsByLogic[logic] ?? [effect.amount]
  let index = 0
  const textLines = lines.map((key) => key === 'CARD_DETAIL_BODY_SLAM'
    ? { ja: '現在のブロック値に等しいダメージを与える。', zh: '造成等同于当前护甲值的伤害。', en: 'Deal damage equal to your current Armor.' }[locale]
    : key === 'CARD_DETAIL_IRON_ORE'
      ? { ja: '破損を解除\n鋭利を付与', zh: '移除破损\n附加锋利', en: 'Remove Broken\nApply Sharp' }[locale]
      : translate(key, locale))
  const effects = textLines.join('\n')
    .replace(/%%|%[sd]/g, (token) => token === '%%' ? '%' : String(args[index++] ?? token))
  const keywords = [
    scalar(text, 'swift', false) && 'CARD_DETAIL_SWIFT',
    scalar(text, 'retain', false) && 'CARD_DETAIL_RETAIN',
    scalar(text, 'exhausts', false) && (scalar(text, 'persistent', false) ? 'CARD_DETAIL_PURGE' : 'CARD_DETAIL_EXHAUSTS'),
    scalar(text, 'self_destruct', false) && 'CARD_DETAIL_SELF_DESTRUCT',
  ].filter(Boolean).map((key) => translate(key, locale))
  const sourceDetails = {
    duality: `山札の上から${field('cards_num', 3)}枚を確認し、1枚を手札に加える。`,
    free_play: '手札を1枚選ぶ。そのカードのコストをこのターン中0にする。',
    hand: ['human_hand_waist', 'spirit_hand_waist'].includes(traitId) ? {
      ja: '手札にある間、カードの使用制限なし。',
      zh: '留在手牌中时，不限制出牌。',
      en: 'While in hand, this card does not restrict what you can play.',
    }[locale] : undefined,
  }
  return [effects || sourceDetails[logic], ...keywords].filter(Boolean).join('\n')
}

const cardDb = await readFile(path.join(sourceRoot, 'database', 'card_db.tres'), 'utf8')
const cardEntries = [...cardDb.matchAll(/&?"([^"]+)":\s*"([^"]+)"/g)].map((match) => ({ id: match[1], path: match[2] }))

const battleAudioPaths = {
  exhaust: 'res://music src/sfx/exhaust card.ogg',
  blockBreak: 'res://music src/sfx/block break.ogg',
  blockedAttack: 'res://music src/sfx/block attack.ogg',
  waywardAttack: 'res://music src/monster sfx/coins.ogg',
  mercenaryAttack: 'res://music src/monster sfx/whooshes.ogg',
  mercenaryLust: 'res://music src/monster sfx/slimy.ogg',
  mercenaryGuard: 'res://music src/monster sfx/guard.ogg',
}
const battleAudio = {}
for (const [key, resource] of Object.entries(battleAudioPaths)) {
  battleAudio[key] = { src: publicAssetPath(resource) }
}
for (const name of ['card_pick', 'card_cancel', 'ui_button_hover', 'ui_button_click', 'ui_cancel']) {
  const config = await readFile(localGamePath(`res://audio/ui sfx/${name}.tres`), 'utf8')
  const id = scalar(config, 'sound_effect')?.match(/ExtResource\("([^"]+)"\)/)?.[1]
  const resource = extResources(config).get(id)
  if (!resource) throw new Error(`Missing battle sound for ${name}`)
  battleAudioPaths[name] = resource
  battleAudio[name] = {
    src: publicAssetPath(resource),
    volumeDb: Number(scalar(config, 'volume', 0)),
    pitch: Number(scalar(config, 'pitch_scale', 1)),
    pitchVariation: Number(scalar(config, 'pitch_randomness', 0)),
  }
}

const cardAudioPaths = new Set()
const cards = []
for (const entry of cardEntries) {
  const sourcePath = localGamePath(entry.path)
  const text = await readFile(sourcePath, 'utf8')
  const resources = extResources(text)
  const scriptReference = scalar(text, 'script')
  const scriptId = scriptReference?.match(/ExtResource\("([^"]+)"\)/)?.[1]
  const iconId = scalar(text, 'icon')?.match(/ExtResource\("([^"]+)"\)/)?.[1]
  const scriptPath = scriptId ? resources.get(scriptId) : undefined
  const iconPath = iconId ? resources.get(iconId) : undefined
  const scriptText = scriptPath ? await readFile(localGamePath(scriptPath), 'utf8') : ''
  const canPlay = scalar(text, 'can_play', true)
  const persistent = scalar(text, 'persistent', false)
  // Persistent cards enter the campaign deck when gained. Keepable controls storage after exhaust.
  const battleOnly = entry.path.includes('/disposable_cards/') || (!persistent &&
    (entry.path.includes('/status_cards/') || (canPlay && !scalar(text, 'keepable', true))))
  const effect = inferEffect(scriptPath || '', text, scriptText, canPlay)
  if (effect.kind === 'unknown') throw new Error(`No battle effect mapping for ${entry.id} (${scriptPath})`)
  const forbid = (scalar(text, 'forbid', '').match(/\d+/g) ?? []).map((value) => cardTypeNames[Number(value)])
  const tooltipTraits = [...(text.match(/^trait_tooltip\s*=\s*\[([^\]]*)\]/m)?.[1] ?? '').matchAll(/&?"([^"]+)"/g)]
    .map((match) => match[1])
  const nameKey = scalar(text, '_card_name', {
    afterglow: 'CARD_NAME_AFTERGLOW', fish_soup: 'TRAIT_NAME_FISH_SOUP',
  }[entry.id] ?? entry.id)
  const cardName = (locale) => translate(nameKey, locale, missingCardNames[entry.id]?.[locale] ?? entry.id)
  const descriptionKey = scalar(text, '_description', '')
  const typeIndex = scalar(text, 'type', 0)
  const targetIndex = scalar(text, 'target', 0)
  if (iconPath) await copyAsset(iconPath)
  const soundFields = {}
  if (canPlay || battleOnly) {
    for (const [property, field] of [['sound', 'sound'], ['condition_sound', 'conditionSound']]) {
      const id = scalar(text, property)?.match(/ExtResource\("([^"]+)"\)/)?.[1]
      const resource = resources.get(id)
      if (!resource?.startsWith('res://music src/sfx/') || !/\.(ogg|wav|mp3)$/i.test(resource)) continue
      cardAudioPaths.add(resource)
      soundFields[field] = publicAssetPath(resource)
    }
  }
  cards.push({
    ...soundFields,
    id: entry.id,
    name: cardName('ja'),
    type: cardTypeNames[typeIndex] || 'ACTION',
    cost: Number(scalar(text, 'base_cost', 0)),
    target: targetNames[targetIndex] || 'self',
    detail: formatCardDetail(text, scriptPath, scriptText, effect),
    ...(tooltipTraits.length && { tooltipTraits }),
    ...(persistent && { persistent: true }),
    ...(scalar(text, 'self_destruct', false) && { selfDestruct: true }),
    description: translations.get(descriptionKey)?.ja?.trim() || '',
    translations: localizations((locale) => ({
      name: cardName(locale),
      detail: formatCardDetail(text, scriptPath, scriptText, effect, locale),
      description: translate(descriptionKey, locale, ''),
    })),
    icon: iconPath ? publicAssetPath(iconPath) : '',
    retain: scalar(text, 'retain', false),
    exhaust: scalar(text, 'exhausts', false),
    swift: scalar(text, 'swift', false),
    tags: [...text.matchAll(/tags\s*=\s*\[([^\]]*)\]/gs)][0]?.[1]
      .split(',').map((item) => item.replace(/[&"\s]/g, '')).filter(Boolean) || [],
    canPlay,
    ...(battleOnly && { battleOnly }),
    ...(forbid.length && { forbid }),
    effect: {
      ...effect,
      amount: Number(effect.amount),
      ...(effect.times !== undefined ? { times: Number(effect.times) } : {}),
      ...(effect.block !== undefined ? { block: Number(effect.block) } : {}),
      ...(effect.immediateBlock !== undefined ? { immediateBlock: Number(effect.immediateBlock) } : {}),
      ...(effect.stacks !== undefined ? { stacks: Number(effect.stacks) } : {}),
      ...(effect.amountTrait !== undefined ? { amountTrait: Number(effect.amountTrait) } : {}),
    },
  })
}

const traits = []
const traitAtlases = new Set()
for (const entry of traitResources) {
  const { text } = entry
  const nameKey = scalar(text, '_trait_name', entry.id)
  const tooltipKey = scalar(text, '_tooltip', '')
  const atlasId = text.match(/^atlas = ExtResource\("([^"]+)"\)/m)?.[1]
  const atlasPath = [...text.matchAll(/\[ext_resource .*?path="([^"]+)" id="([^"]+)"\]/g)]
    .find((match) => match[2] === atlasId)?.[1]
  const region = text.match(/^region = Rect2\((\d+), (\d+), 48, 48\)/m)
  const icon = atlasPath && region
    ? { src: publicAssetPath(atlasPath), x: Number(region[1]), y: Number(region[2]) }
    : undefined
  if (icon) traitAtlases.add(atlasPath)
  traits.push({
    icon,
    id: entry.id,
    name: translations.get(nameKey)?.ja?.trim() || entry.id,
    tooltip: translations.get(tooltipKey)?.ja?.trim() || '',
    translations: localizations((locale) => ({
      name: translate(nameKey, locale, entry.id), tooltip: translate(tooltipKey, locale, ''),
    })),
    type: Number(scalar(text, 'type', 4)),
    expirationType: Number(scalar(text, 'expiration_type', 0)),
    canExpire: scalar(text, 'can_expire', false),
    canStack: scalar(text, 'can_stack', false),
  })
}

const staticAssets = [
  'res://arts/enemy/bandana man 1.png',
  'res://arts/enemy/bandana man 2.png',
  'res://arts/enemy/bandana man 3.png',
  'res://arts/character/ghost/ghost.png',
  'res://arts/enemy/spirit hand 1.png',
  'res://arts/enemy/spirit hand 2.png',
  'res://arts/enemy/spirit hand 3.png',
  'res://arts/enemy/spirit hand 4.png',
  'res://arts/map/background/mountain_01_bg.png',
  'res://arts/map/background/bedroom_bg.png',
  'res://arts/enemy/bandana man 4.png',
  'res://arts/enemy/keeper_evil.png',
  'res://arts/enemy/keeper_evil_2.png',
  'res://arts/map/background/mountain_05_bg.png',
  'res://arts/map/background/mist_forest_12_bg.png',
  'res://arts/enemy/wolf.png',
  'res://arts/enemy/goat.png',
  'res://arts/map/background/mountain_top_01_bg.png',
  'res://music src/ui sfx/whip_3.ogg',
  'res://arts/enemy/soldier caster.png',
  'res://arts/enemy/soldier lancer.png',
  'res://arts/enemy/ropeman.png',
  'res://arts/enemy/little rope 1.png',
  'res://arts/enemy/little rope 2.png',
  'res://arts/enemy/little rope 3.png',
  'res://arts/map/background/cave_03_02_bg.png',
  'res://arts/map/background/cave_01_02_bg.png',
  'res://music src/sfx/empower.ogg',
  'res://arts/enemy/snake.png',
  'res://arts/enemy/bear.png',
  'res://arts/map/background/mist_forest_08_bg.png',
  'res://arts/map/background/mountain_top_02_bg.png',
  'res://music src/monster sfx/kucha.ogg',
  'res://arts/enemy/unicorn.png',
  'res://arts/enemy/vine.png',
  'res://arts/map/background/mist_forest_10_bg.png',
  'res://arts/map/background/mountain_back_bg.png',
  'res://music src/sfx/flower sex.ogg',
  'res://music src/sfx/swoosh.ogg',
  'res://arts/enemy/wolf_1.png',
  'res://arts/enemy/wolf_2.png',
  'res://arts/enemy/wolf_3.png',
  'res://arts/enemy/riflebird.png',
  'res://arts/enemy/control pillar guard.png',
  'res://arts/map/background/mist_forest_06_bg.png',
  'res://arts/map/background/forest_08_bg.png',
  'res://arts/map/background/tower_ruins_bg.png',
  'res://music src/monster sfx/wolf howl.ogg',
  'res://music src/sfx/earth-spell.ogg',
  'res://arts/enemy/pangolin.png',
  'res://arts/enemy/crystal spirit.png',
  'res://arts/map/background/cave_03_01_bg.png',
  'res://music src/sfx/magic_shield1.ogg',
  'res://arts/ui/icon/icon_trinket_panel.png',
  'res://arts/trinket/trinket_blindfold.png',
  'res://arts/trinket/coin_of_misfortune.png',
  'res://arts/trinket/trinket_rope_armor.png',
  'res://arts/trinket/trinket_slime_core.png',
  'res://arts/trinket/trinket_wolf_bracelet.png',
  'res://font/CEFFontsCJK-Regular.ttf',
  'res://arts/card/attack_card_base.png',
  'res://arts/card/skill_card_base.png',
  'res://arts/card/power_card_base.png',
  'res://arts/card/lust_card_base.png',
  'res://arts/card/device_card_base.png',
  'res://arts/card/status_card_base.png',
  'res://arts/card/card_base.png',
  'res://arts/card/label/card_action_label.png',
  'res://arts/card/label/card_skill_label.png',
  'res://arts/card/label/card_power_label.png',
  'res://arts/card/label/card_special_label.png',
  'res://arts/card/label/card_device_label.png',
  'res://arts/card/label/card_item_label.png',
  'res://arts/card/label/card_status_label.png',
  'res://arts/enemy/wayward.png',
  'res://arts/enemy/mercenary.png',
  'res://arts/enemy/little deer.png',
  'res://arts/enemy/bat.png',
  'res://arts/enemy/flying fish.png',
  'res://arts/enemy/deer.png',
  'res://arts/map/background/cave_01_01_bg.png',
  'res://arts/map/background/cave_01_03_bg.png',
  'res://arts/map/background/mountain_02_bg.png',
  'res://music src/monster sfx/bat_scream.ogg',
  'res://arts/enemy/unicorn spirit.png',
  'res://arts/map/background/forest_01.png',
  'res://music src/monster sfx/deer call.ogg',
  'res://arts/map/113167908_p0.png',
  'res://arts/ui/button_draw_pile.png',
  'res://arts/ui/button_discard_pile.png',
  'res://arts/ui/button_end_turn_normal.png',
  'res://arts/ui/button_end_turn_right.png',
  'res://arts/ui/button_end_turn_move.png',
  'res://arts/ui/numbers.png',
  'res://arts/ui/polarity_rect.png',
  'res://arts/ui/button_end_turn_hover.png',
  'res://arts/ui/button_end_turn_aura.png',
  'res://arts/ui/button_end_turn_panel_2.png',
  'res://arts/ui/mana_panel_left.png',
  'res://arts/ui/mana_rect.png',
  'res://arts/ui/mana_max_rect.png',
  'res://arts/ui/mana_aura.png',
  'res://arts/ui/character_hp_panel.png',
  'res://arts/ui/character_hp_progress.png',
  'res://arts/ui/character_lust_progress.png',
  'res://arts/ui/character_lust_top.png',
  'res://arts/ui/enemy_lust_progress.png',
  'res://arts/ui/enemy_lust_top.png',
  'res://arts/ui/icon/icon_block.png',
  'res://arts/ui/icon/icon_intent.png',
  'res://arts/ui/icon/icon_health.png',
  'res://arts/ui/character_hp_panel.png',
  'res://arts/ui/character_hp_progress.png',
  'res://arts/ui/character_lust_progress.png',
  'res://arts/ui/character_lust_top.png',
  'res://arts/ui/character_stats_panel1.png',
  'res://arts/ui/character_stats_pattern.png',
  'res://arts/ui/enemy_lust_progress.png',
  'res://arts/ui/enemy_lust_top.png',
  'res://arts/ui/button_end_turn_panel.png',
]
await Promise.all([...new Set([...staticAssets, ...traitAtlases, ...Object.values(battleAudioPaths), ...cardAudioPaths])].map(copyAsset))

const output = `// Generated by scripts/import-godot-data.mjs. Do not edit manually.\nimport type { CardDefinition, TraitDefinition } from '../game/types'\n\nexport const BATTLE_AUDIO = ${JSON.stringify(battleAudio, null, 2)}\n\nexport const CARD_TOOLTIP_KEYWORDS = ${JSON.stringify(cardTooltipKeywords, null, 2)}\n\nexport const TRAITS = ${JSON.stringify(traits, null, 2)} satisfies TraitDefinition[]\n\nexport const BATTLE_ONLY_CARDS = ${JSON.stringify(cards.filter((card) => card.battleOnly), null, 2)} satisfies CardDefinition[]\n\nexport const CARDS = ${JSON.stringify(cards.filter((card) => !card.battleOnly), null, 2)} satisfies CardDefinition[]\n\nexport const REFERENCE_NAMES = ${JSON.stringify(referenceNames, null, 2)}\n\nexport const REFERENCE_TRINKETS = ${JSON.stringify(referenceTrinkets, null, 2)}\n\nexport const CARD_COUNT = CARDS.length\nexport const IMPLEMENTED_CARD_COUNT = CARDS.filter((card) => card.canPlay).length\n`
await mkdir(path.dirname(generatedFile), { recursive: true })
await writeFile(generatedFile, output)
console.log(`Imported ${cards.length} cards (${cards.filter((card) => card.canPlay && !card.battleOnly).length} playable) from ${sourceRoot}`)
