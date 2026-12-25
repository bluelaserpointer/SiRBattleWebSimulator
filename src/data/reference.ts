import { CARDS } from './catalog.generated'
import type { CardDefinition, EncounterDefinition } from '../game/types'

const cardById = new Map(CARDS.map((card) => [card.id, card]))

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
  name: 'Wayward + Mercenary',
  chapter: 'CHAPTER 1 / BATTLE 01',
  description: '初期デッキ10枚で、本体の第1章戦闘データを確認する参照遭遇。',
  background: '/assets/game/arts/map/113167908_p0.png',
  enemies: [
    {
      id: 'wayward',
      name: 'ウェイワード',
      hp: 36,
      maxLust: 60,
      image: '/assets/game/arts/enemy/wayward.png',
      position: 0.31,
      actions: [
        { kind: 'damage', value: 11, label: '攻撃', trait: 'gold' },
        { kind: 'damage', value: 18, label: '強攻撃', trait: 'gold' },
        { kind: 'damage', value: 11, label: '攻撃', trait: 'gold' },
        { kind: 'escape', value: 0, label: '逃走' },
      ],
    },
    {
      id: 'mercenary',
      name: '傭兵',
      hp: 60,
      maxLust: 80,
      image: '/assets/game/arts/enemy/mercenary.png',
      position: 0.67,
      actions: [
        { kind: 'damage', value: 11, label: '攻撃' },
        { kind: 'lust', value: 10, label: '誘惑' },
        { kind: 'block', value: 5, label: '全体防御' },
      ],
    },
  ],
}

