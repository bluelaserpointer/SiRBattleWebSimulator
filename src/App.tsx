import { useEffect, useMemo, useState } from 'react'
import { CARD_COUNT, CARDS, IMPLEMENTED_CARD_COUNT } from './data/catalog.generated'
import { REFERENCE_ENCOUNTER, STARTING_DECK, getCard } from './data/reference'
import { createBattle, endTurn, playCard } from './game/engine'
import type { BattleState, CardDefinition, CardInstance, EnemyState } from './game/types'
import './App.css'

type Scene = 'title' | 'battle' | 'deck' | 'encounters' | 'catalog'

const framePath = '/assets/game/arts/card/card_base.png'
const labelPath = (card: CardDefinition) => {
  const labels: Record<CardDefinition['type'], string> = {
    ACTION: 'action',
    SKILL: 'skill',
    POWER: 'power',
    SPECIAL: 'special',
    DEVICE: 'device',
    STATUS: 'status',
    ITEM: 'item',
  }
  return `/assets/game/arts/card/label/card_${labels[card.type]}_label.png`
}

function makeDeck(ids: string[]): CardInstance[] {
  return ids.map((id, index) => ({ ...getCard(id), uid: `${id}-${index}` }))
}

function cardDetail(card: CardDefinition) {
  const values: Array<number | string> = [card.effect.amount]
  if (card.effect.times) values.push(card.effect.times)
  let index = 0
  const detail = card.detail.replace(/%s/g, () => String(values[index++] ?? ''))
  return detail || card.description
}

function App() {
  const [scene, setScene] = useState<Scene>('title')
  const [deckIds, setDeckIds] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('sir-sandbox-deck') || 'null')
      if (Array.isArray(saved) && saved.every((id) => CARDS.some((card) => card.id === id))) return saved
    } catch {
      // Invalid local data falls back to the original starting deck.
    }
    return STARTING_DECK
  })

  useEffect(() => localStorage.setItem('sir-sandbox-deck', JSON.stringify(deckIds)), [deckIds])
  const deck = useMemo(() => makeDeck(deckIds), [deckIds])

  return (
    <main className="app-shell">
      {scene === 'title' && <TitleScreen onNavigate={setScene} />}
      {scene === 'deck' && <DeckScene deck={deck} setDeckIds={setDeckIds} onNavigate={setScene} />}
      {scene === 'encounters' && <EncounterScene onNavigate={setScene} />}
      {scene === 'catalog' && <CatalogScene onNavigate={setScene} />}
      {scene === 'battle' && <BattleScene deck={deck} onNavigate={setScene} />}
    </main>
  )
}

function TopNav({ scene, onNavigate }: { scene: Scene; onNavigate: (scene: Scene) => void }) {
  return (
    <nav className="top-nav">
      <button className="brand" onClick={() => onNavigate('title')}>SIR // BATTLE LAB</button>
      <div className="nav-links">
        <button className={scene === 'battle' ? 'active' : ''} onClick={() => onNavigate('battle')}>戦闘</button>
        <button className={scene === 'deck' ? 'active' : ''} onClick={() => onNavigate('deck')}>デッキ</button>
        <button className={scene === 'encounters' ? 'active' : ''} onClick={() => onNavigate('encounters')}>遭遇</button>
        <button className={scene === 'catalog' ? 'active' : ''} onClick={() => onNavigate('catalog')}>データ</button>
      </div>
    </nav>
  )
}

function TitleScreen({ onNavigate }: { onNavigate: (scene: Scene) => void }) {
  return (
    <div className="title-screen">
      <TopNav scene="title" onNavigate={onNavigate} />
      <div className="title-grid">
        <section className="hero-copy">
          <span className="eyebrow">SISTER IN RUINA COMBAT STUDY</span>
          <h1>Battle<br /><em>Laboratory</em></h1>
          <p>本体のカード・敵・素材を使い、新しいカードや遭遇のアイデアを実際の戦闘ルールで検証する。</p>
          <div className="hero-actions">
            <button className="primary" onClick={() => onNavigate('battle')}>参照戦闘を開始 <b>→</b></button>
            <button className="secondary" onClick={() => onNavigate('deck')}>デッキを確認</button>
          </div>
          <div className="parity-summary">
            <span><b>{CARD_COUNT}</b>登録カード</span>
            <span><b>{IMPLEMENTED_CARD_COUNT}</b>共通効果対応</span>
            <span><b>2</b>参照敵</span>
          </div>
        </section>
        <section className="title-art" aria-label="第1章参照戦闘">
          <div className="title-art-background" />
          <img className="title-enemy title-enemy-one" src="/assets/game/arts/enemy/wayward.png" alt="" />
          <img className="title-enemy title-enemy-two" src="/assets/game/arts/enemy/mercenary.png" alt="" />
          <div className="title-tag">CHAPTER 1<br /><b>REFERENCE BATTLE</b></div>
        </section>
      </div>
    </div>
  )
}

function CardVisual({ card, small = false }: { card: CardDefinition; small?: boolean }) {
  return (
    <div className={small ? 'card-visual small' : 'card-visual'} title={card.description}>
      <img className="card-frame" src={framePath} alt="" />
      {card.icon && <img className="card-icon" src={card.icon} alt="" />}
      <span className="card-cost">{card.implementation === 'placeholder' ? '—' : card.cost}</span>
      <h4>{card.name}</h4>
      <p>{cardDetail(card)}</p>
      <img className="card-type-label" src={labelPath(card)} alt={card.type} />
      {card.implementation === 'placeholder' && <span className="unsupported-mark">未実装</span>}
      {(card.retain || card.exhaust || card.swift) && (
        <span className="card-keywords">
          {[card.retain ? '保留' : '', card.exhaust ? '消耗' : '', card.swift ? '迅速' : ''].filter(Boolean).join(' / ')}
        </span>
      )}
    </div>
  )
}

function DeckScene({
  deck,
  setDeckIds,
  onNavigate,
}: {
  deck: CardInstance[]
  setDeckIds: (ids: string[]) => void
  onNavigate: (scene: Scene) => void
}) {
  const [search, setSearch] = useState('')
  const ids = deck.map((card) => card.id)
  const cards = CARDS.filter((card) =>
    `${card.name} ${card.id} ${card.detail}`.toLowerCase().includes(search.toLowerCase()),
  )
  const add = (id: string) => {
    if (deck.length < 20) setDeckIds([...ids, id])
  }
  const remove = (id: string) => {
    const index = ids.indexOf(id)
    if (index >= 0) setDeckIds(ids.filter((_, itemIndex) => itemIndex !== index))
  }

  return (
    <div className="page-screen deck-page">
      <TopNav scene="deck" onNavigate={onNavigate} />
      <header className="page-header">
        <div><span className="eyebrow">SISTER LOADOUT</span><h2>デッキ編集</h2></div>
        <div className="deck-count"><b>{deck.length}</b><span>/ 20</span></div>
      </header>
      <div className="deck-layout">
        <section className="deck-section">
          <h3>現在のデッキ</h3>
          <div className="deck-grid">
            {deck.map((card) => (
              <button className="deck-card" key={card.uid} onClick={() => remove(card.id)}>
                <CardVisual card={card} />
                <span className="remove-mark">−</span>
              </button>
            ))}
          </div>
        </section>
        <aside className="library">
          <div className="library-heading">
            <h3>カードDB</h3>
            <button className="text-button" onClick={() => setDeckIds(STARTING_DECK)}>初期デッキへ戻す</button>
          </div>
          <input
            className="search-input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="カード名・効果で検索"
          />
          <div className="library-list">
            {cards.map((card) => (
              <div className="library-row" key={card.id}>
                {card.icon ? <img src={card.icon} alt="" /> : <span className="library-placeholder">?</span>}
                <div><b>{card.name}</b><small>{card.type} / {cardDetail(card)}</small></div>
                <button onClick={() => add(card.id)} disabled={deck.length >= 20}>＋</button>
                <span className="count">×{ids.filter((id) => id === card.id).length}</span>
              </div>
            ))}
          </div>
          <button className="primary full" onClick={() => onNavigate('battle')}>このデッキで戦う</button>
        </aside>
      </div>
    </div>
  )
}

function CatalogScene({ onNavigate }: { onNavigate: (scene: Scene) => void }) {
  const [showOnlyImplemented, setShowOnlyImplemented] = useState(false)
  const cards = showOnlyImplemented ? CARDS.filter((card) => card.implementation === 'implemented') : CARDS
  return (
    <div className="page-screen catalog-page">
      <TopNav scene="catalog" onNavigate={onNavigate} />
      <header className="page-header">
        <div><span className="eyebrow">IMPORTED GODOT DATA</span><h2>カードデータ</h2></div>
        <div className="catalog-actions">
          <span>{IMPLEMENTED_CARD_COUNT} / {CARD_COUNT} 対応</span>
          <label><input type="checkbox" checked={showOnlyImplemented} onChange={(event) => setShowOnlyImplemented(event.target.checked)} /> 実装済みのみ</label>
        </div>
      </header>
      <section className="catalog-grid">
        {cards.map((card) => <CardVisual key={card.id} card={card} />)}
      </section>
    </div>
  )
}

function EncounterScene({ onNavigate }: { onNavigate: (scene: Scene) => void }) {
  const encounter = REFERENCE_ENCOUNTER
  return (
    <div className="page-screen encounter-page">
      <TopNav scene="encounters" onNavigate={onNavigate} />
      <header className="page-header"><div><span className="eyebrow">REFERENCE ENCOUNTER</span><h2>遭遇を選択</h2></div></header>
      <div className="encounter-feature">
        <div className="encounter-background" style={{ backgroundImage: `url("${encounter.background}")` }}>
          {encounter.enemies.map((enemy) => <img key={enemy.id} src={enemy.image} alt={enemy.name} />)}
        </div>
        <div className="encounter-info">
          <span>{encounter.chapter}</span>
          <h3>{encounter.name}</h3>
          <p>{encounter.description}</p>
          <dl>
            <div><dt>プレイヤー</dt><dd>HP 40 / LUST 80 / MANA 3</dd></div>
            <div><dt>構成</dt><dd>Wayward 36 / Mercenary 60</dd></div>
            <div><dt>初期手札</dt><dd>5枚、手札上限6枚</dd></div>
          </dl>
          <button className="primary" onClick={() => onNavigate('battle')}>戦闘へ進む <b>→</b></button>
        </div>
      </div>
    </div>
  )
}

function EnemyUnit({
  enemy,
  targeting,
  onTarget,
}: {
  enemy: EnemyState
  targeting: boolean
  onTarget: () => void
}) {
  const defeated = enemy.hp <= 0 || enemy.lust >= enemy.maxLust
  return (
    <button
      className={`enemy-unit ${defeated ? 'defeated' : ''} ${targeting ? 'targetable' : ''}`}
      style={{ left: `${enemy.position * 100}%` }}
      onClick={onTarget}
      disabled={defeated}
    >
      <div className={`intent intent-${enemy.intent.kind}`}>
        <span>{enemy.intent.kind === 'damage' ? '攻' : enemy.intent.kind === 'lust' ? '欲' : enemy.intent.kind === 'block' ? '防' : '逃'}</span>
        {enemy.intent.value > 0 && <b>{enemy.intent.value}</b>}
      </div>
      <img src={enemy.image} alt={enemy.name} />
      <div className="enemy-stats">
        <strong>{enemy.name}</strong>
        <div className="meter health"><i style={{ width: `${enemy.hp / enemy.maxHp * 100}%` }} /></div>
        <span>HP {enemy.hp} / LUST {enemy.lust}/{enemy.maxLust}</span>
        {enemy.block > 0 && <small>BLOCK {enemy.block}</small>}
      </div>
    </button>
  )
}

function BattleScene({ deck, onNavigate }: { deck: CardInstance[]; onNavigate: (scene: Scene) => void }) {
  const [battle, setBattle] = useState<BattleState>(() => createBattle(deck, REFERENCE_ENCOUNTER))
  const [targetingId, setTargetingId] = useState<string | null>(null)
  const [pileView, setPileView] = useState<'drawPile' | 'discardPile' | 'exhaustPile' | null>(null)
  const encounter = REFERENCE_ENCOUNTER
  const targetingCard = battle.hand.find((card) => card.uid === targetingId)

  const executeCard = (card: CardInstance, targetId?: string) => {
    const next = playCard(battle, card.uid, targetId)
    setBattle(next)
    if (next !== battle) setTargetingId(null)
  }

  const clickCard = (card: CardInstance) => {
    if (card.cost > battle.player.mana) return
    if (card.target === 'enemy' && card.implementation === 'implemented') {
      setTargetingId(card.uid)
      setBattle({ ...battle, log: `${card.name} の対象を選択。` })
    } else {
      executeCard(card)
    }
  }

  const reset = () => {
    setBattle(createBattle(makeDeck(deck.map((card) => card.id)), encounter))
    setTargetingId(null)
  }

  const pile = pileView ? battle[pileView] : []
  return (
    <div className="battle-screen">
      <TopNav scene="battle" onNavigate={onNavigate} />
      <div className="battle-background" style={{ backgroundImage: `url("${encounter.background}")` }} />
      <header className="battle-header">
        <div className="turn-counter"><span>TURN</span><b>{battle.turn}</b></div>
        <div className="battle-name"><span>{encounter.chapter}</span><b>{encounter.name}</b></div>
        <div className="player-stats">
          <div className="stat-lines">
            <span>HP {battle.player.hp}/{battle.player.maxHp}</span>
            <div className="meter health"><i style={{ width: `${battle.player.hp / battle.player.maxHp * 100}%` }} /></div>
            <span>LUST {battle.player.lust}/{battle.player.maxLust}</span>
            <div className="meter lust"><i style={{ width: `${battle.player.lust / battle.player.maxLust * 100}%` }} /></div>
          </div>
          {battle.player.block > 0 && <div className="block-value"><img src="/assets/game/arts/ui/icon/icon_block.png" alt="" />{battle.player.block}</div>}
        </div>
      </header>

      <section className="enemy-field">
        {battle.enemies.map((enemy) => (
          <EnemyUnit
            key={enemy.instanceId}
            enemy={enemy}
            targeting={Boolean(targetingCard)}
            onTarget={() => targetingCard && executeCard(targetingCard, enemy.instanceId)}
          />
        ))}
      </section>

      <div className="battle-log">{battle.log}{targetingCard ? ' / 右クリックで解除' : ''}</div>
      <div className="mana-panel">
        <img src="/assets/game/arts/ui/mana_panel_left.png" alt="" />
        <span>MANA</span><b>{battle.player.mana}</b><small>/ {battle.player.maxMana}</small>
      </div>
      <button className="pile-button draw-button" onClick={() => setPileView('drawPile')}>
        <img src="/assets/game/arts/ui/button_draw_pile.png" alt="" /><span>{battle.drawPile.length}</span>
      </button>
      <button className="pile-button discard-button" onClick={() => setPileView('discardPile')}>
        <img src="/assets/game/arts/ui/button_discard_pile.png" alt="" /><span>{battle.discardPile.length}</span>
      </button>
      <button className="exhaust-button" onClick={() => setPileView('exhaustPile')}>EXHAUST {battle.exhaustPile.length}</button>

      <section className="hand" onContextMenu={(event) => { event.preventDefault(); setTargetingId(null) }}>
        {battle.hand.map((card) => (
          <button
            className={`hand-card ${battle.player.mana >= card.cost ? 'playable' : ''} ${targetingId === card.uid ? 'selected' : ''}`}
            key={card.uid}
            onClick={() => clickCard(card)}
          >
            <CardVisual card={card} />
          </button>
        ))}
      </section>
      <button
        className="end-turn"
        onClick={() => { setTargetingId(null); setBattle(endTurn(battle)) }}
        disabled={battle.status !== 'active'}
      >
        <img src="/assets/game/arts/ui/button_end_turn_normal.png" alt="" />
        <span>ターン終了</span>
      </button>

      {pileView && (
        <div className="pile-overlay" onClick={() => setPileView(null)}>
          <div className="pile-modal" onClick={(event) => event.stopPropagation()}>
            <header><b>{pileView === 'drawPile' ? '山札' : pileView === 'discardPile' ? '捨て札' : '消耗札'}</b><button onClick={() => setPileView(null)}>×</button></header>
            <div className="pile-grid">
              {pile.map((card) => <CardVisual card={card} key={card.uid} small />)}
              {pile.length === 0 && <p>カードがありません。</p>}
            </div>
          </div>
        </div>
      )}

      {battle.status !== 'active' && (
        <div className="battle-over">
          <span>{battle.status.toUpperCase()}</span>
          <h2>{battle.status === 'victory' ? '戦闘に勝利した' : battle.status === 'escape' ? '相手が撤退した' : '戦闘不能になった'}</h2>
          <p>この結果をもとに、カード・敵AI・遭遇構成を調整できます。</p>
          <div><button className="secondary" onClick={reset}>もう一度</button><button className="primary" onClick={() => onNavigate('deck')}>デッキを調整</button></div>
        </div>
      )}
    </div>
  )
}

export default App
