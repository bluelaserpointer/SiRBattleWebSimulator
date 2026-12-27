import type { TrinketDefinition, TrinketId } from '../game/types'

export const ORIGINAL_SOURCE = '原作'

export function trinketIcon(id: TrinketId) {
  const asset = id === 'coin_of_misfortune' ? id : `trinket_${id}`
  return `/assets/game/arts/trinket/${asset}.png`
}

const builtIns: (TrinketDefinition & { id: TrinketId })[] = [
  { id: 'blindfold', name: '目隠し', description: '最大マナが1増える。敵の意図が見えなくなり、受ける淫欲が50%増える。', source: ORIGINAL_SOURCE },
  { id: 'coin_of_misfortune', name: '不幸の硬貨', description: '1ターン目の開始時、手札を1枚選んで捨てる。', source: ORIGINAL_SOURCE },
  { id: 'rope_armor', name: '縄衣', description: 'ロープを引くたびにブロックを5得る。行動カードを使うたびに淫欲を5得る。', source: ORIGINAL_SOURCE },
  { id: 'slime_core', name: 'スライムコア', description: 'ターン終了時、手札の粘液を保持し、1枚につきブロックを3得る。', source: ORIGINAL_SOURCE },
  { id: 'wolf_bracelet', name: '狼牙のブレスレット', description: '戦闘開始時、1ダメージを受け、筋力を2得る。', source: ORIGINAL_SOURCE },
]

export const TRINKETS = builtIns.map((item) => ({ ...item, icon: trinketIcon(item.id) }))
