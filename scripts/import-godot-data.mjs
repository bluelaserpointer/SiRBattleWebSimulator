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
  if (/^-?\\d+(?:\\.\\d+)?$/.test(value)) return Number(value)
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

function inferEffect(scriptPath, text, scriptText) {
  const filename = path.basename(scriptPath, '.gd')
  const effect = {
    kind: 'unsupported',
    amount: 0,
  }
  if (filename.includes('attack_times') || filename.includes('thrust_attack_times')) {
    effect.kind = 'damage-times'
    effect.amount = scalar(text, 'base_damage', scalar(scriptText, '@export var base_damage', scalar(scriptText, 'var base_damage', 4)))
    effect.times = scalar(text, 'times', scalar(scriptText, '@export var times', 2))
  } else if (filename.includes('attack_block')) {
    effect.kind = 'damage-block'
    effect.amount = scalar(text, 'base_damage', scalar(scriptText, '@export var base_damage', 4))
    effect.block = scalar(text, 'base_block', scalar(scriptText, '@export var base_block', 4))
  } else if (filename.includes('attack') || ['exploit', 'low_blow', 'body_slam'].includes(filename)) {
    effect.kind = 'damage'
    effect.amount = scalar(text, 'base_damage', scalar(scriptText, '@export var base_damage', scalar(scriptText, 'var base_damage', 4)))
  } else if (filename.includes('block')) {
    effect.kind = 'block'
    effect.amount = scalar(text, 'base_block', scalar(scriptText, '@export var base_block', 5))
  } else if (filename.includes('lust')) {
    effect.kind = 'lust'
    effect.amount = scalar(text, 'base_lust', scalar(scriptText, '@export var base_lust', 15))
  } else if (filename.includes('buff')) {
    effect.kind = 'trait'
    effect.amount = scalar(text, 'trait_stacks', 1)
    effect.trait = scalar(text, 'trait_id', scalar(scriptText, '@export var trait_id', ''))
  } else if (['skim', 'revelation'].includes(filename)) {
    effect.kind = 'draw'
    effect.amount = filename === 'skim' ? 3 : 3
  }
  if (filename === 'exploit') {
    effect.condition = 'prostration'
    effect.multiplier = 3
  }
  return effect
}

const translationText = await readFile(path.join(sourceRoot, 'translation', 'SiR translation - Summary.csv'), 'utf8')
const translations = new Map(parseCsv(translationText).slice(1).map((row) => [row[0], { en: row[1], zh: row[2], ja: row[3] }]))
const cardDb = await readFile(path.join(sourceRoot, 'database', 'card_db.tres'), 'utf8')
const cardEntries = [...cardDb.matchAll(/&?"([^"]+)":\s*"([^"]+)"/g)].map((match) => ({ id: match[1], path: match[2] }))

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
  const effect = inferEffect(scriptPath || '', text, scriptText)
  const nameKey = scalar(text, '_card_name', entry.id)
  const descriptionKey = scalar(text, '_description', '')
  const detailKey = scalar(text, '_detail', '')
  const typeIndex = scalar(text, 'type', 0)
  const targetIndex = scalar(text, 'target', 0)
  if (iconPath) await copyAsset(iconPath)
  cards.push({
    id: entry.id,
    name: translations.get(nameKey)?.ja?.trim() || entry.id,
    type: cardTypeNames[typeIndex] || 'ACTION',
    cost: Number(scalar(text, 'base_cost', 0)),
    target: targetNames[targetIndex] || 'self',
    detail: translations.get(detailKey.split('\n')[0])?.ja?.trim() || detailKey,
    description: translations.get(descriptionKey)?.ja?.trim() || '',
    icon: iconPath ? publicAssetPath(iconPath) : '',
    retain: scalar(text, 'retain', false),
    exhaust: scalar(text, 'exhausts', false),
    swift: scalar(text, 'swift', false),
    tags: [...text.matchAll(/tags\s*=\s*\[([^\]]*)\]/gs)][0]?.[1]
      .split(',').map((item) => item.replace(/[&"\s]/g, '')).filter(Boolean) || [],
    implementation: effect.kind === 'unsupported' ? 'placeholder' : 'implemented',
    effect: {
      ...effect,
      amount: Number(effect.amount),
      ...(effect.times !== undefined ? { times: Number(effect.times) } : {}),
      ...(effect.block !== undefined ? { block: Number(effect.block) } : {}),
    },
  })
}

const staticAssets = [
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
  'res://arts/map/113167908_p0.png',
  'res://arts/ui/button_draw_pile.png',
  'res://arts/ui/button_discard_pile.png',
  'res://arts/ui/button_end_turn_normal.png',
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
]
await Promise.all(staticAssets.map(copyAsset))

const output = `// Generated by scripts/import-godot-data.mjs. Do not edit manually.\nimport type { CardDefinition } from '../game/types'\n\nexport const CARDS = ${JSON.stringify(cards, null, 2)} satisfies CardDefinition[]\n\nexport const CARD_COUNT = CARDS.length\nexport const IMPLEMENTED_CARD_COUNT = CARDS.filter((card) => card.implementation === 'implemented').length\n`
await mkdir(path.dirname(generatedFile), { recursive: true })
await writeFile(generatedFile, output)
console.log(`Imported ${cards.length} cards (${cards.filter((card) => card.implementation === 'implemented').length} playable) from ${sourceRoot}`)
