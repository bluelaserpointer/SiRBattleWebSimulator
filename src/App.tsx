import { useEffect, useMemo, useState } from 'react'
import './App.css'

type Scene = 'title' | 'battle' | 'deck' | 'encounters'
type CardType = 'ATTACK' | 'SKILL' | 'POWER'
type Target = 'enemy' | 'all' | 'self'
type Effect = 'damage' | 'block' | 'heal' | 'draw' | 'damageAll'
type Card = { id: string; name: string; type: CardType; cost: number; target: Target; effect: Effect; value: number; text: string; color: string; retain?: boolean; exhaust?: boolean; swift?: boolean }
type EnemyIntent = { kind: 'attack' | 'block'; value: number }
type Enemy = { id: string; name: string; hp: number; maxHp: number; block: number; intent: EnemyIntent; icon: string }
type Encounter = { id: string; name: string; danger: number; description: string; enemies: Omit<Enemy, 'block' | 'intent'>[] }

const CARD_LIBRARY: Card[] = [
  { id: 'strike', name: '白刃', type: 'ATTACK', cost: 1, target: 'enemy', effect: 'damage', value: 6, text: '敵1体に6ダメージ', color: '#9f3b45' },
  { id: 'smite', name: '破戒の一撃', type: 'ATTACK', cost: 2, target: 'enemy', effect: 'damage', value: 13, text: '敵1体に13ダメージ', color: '#7c2d42' },
  { id: 'flurry', name: '連撃', type: 'ATTACK', cost: 1, target: 'enemy', effect: 'damage', value: 4, text: '敵1体に4ダメージ', color: '#ba5a49', swift: true },
  { id: 'slash', name: '円月斬り', type: 'ATTACK', cost: 2, target: 'all', effect: 'damageAll', value: 5, text: '全敵に5ダメージ', color: '#9f3b45' },
  { id: 'guard', name: '祈りの盾', type: 'SKILL', cost: 1, target: 'self', effect: 'block', value: 8, text: 'ブロック8を得る', color: '#557a7a' },
  { id: 'fortify', name: '鉄壁の信心', type: 'SKILL', cost: 2, target: 'self', effect: 'block', value: 14, text: 'ブロック14を得る', color: '#4c667c', retain: true },
  { id: 'mend', name: '癒しの言葉', type: 'SKILL', cost: 1, target: 'self', effect: 'heal', value: 5, text: '体力を5回復', color: '#7a8c56' },
  { id: 'draw', name: '啓示', type: 'SKILL', cost: 0, target: 'self', effect: 'draw', value: 2, text: 'カードを2枚引く', color: '#8c7c53' },
  { id: 'resolve', name: '不屈の意志', type: 'POWER', cost: 2, target: 'self', effect: 'block', value: 10, text: 'ブロック10を得る', color: '#7a657f', exhaust: true },
]

const ENCOUNTERS: Encounter[] = [
  { id: 'raven', name: '廃園の使い', danger: 1, description: '囲まれた古い庭園で、群れから落ちた一羽と遭遇する。', enemies: [{ id: 'raven', name: '黒羽', hp: 30, maxHp: 30, icon: 'R' }] },
  { id: 'duo', name: '追い剥ぎの番兵', danger: 2, description: '小屋の入口を塞ぐ、二体の番兵を相手にする。', enemies: [{ id: 'guard-a', name: '番兵A', hp: 38, maxHp: 38, icon: 'A' }, { id: 'guard-b', name: '番兵B', hp: 38, maxHp: 38, icon: 'B' }] },
  { id: 'beast', name: '苔むした巨獣', danger: 3, description: '古代の祠を守る、強靭な巨獣との戦い。', enemies: [{ id: 'beast', name: '苔獣', hp: 72, maxHp: 72, icon: 'G' }] },
]

const DEFAULT_DECK = ['strike', 'strike', 'strike', 'strike', 'guard', 'guard', 'guard', 'smite', 'draw', 'mend']

function shuffle<T>(items: T[]) {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function App() {
  const [scene, setScene] = useState<Scene>('title')
  const [deckIds, setDeckIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('sir-sandbox-deck') || 'null') || DEFAULT_DECK } catch { return DEFAULT_DECK }
  })
  const [encounterId, setEncounterId] = useState('raven')
  useEffect(() => localStorage.setItem('sir-sandbox-deck', JSON.stringify(deckIds)), [deckIds])
  const deck = useMemo(() => deckIds.map((id, i) => ({ ...CARD_LIBRARY.find((card) => card.id === id)!, uid: `${id}-${i}` })), [deckIds])

  return (
    <main className="app-shell">
      {scene === 'title' && <TitleScreen onNavigate={setScene} />}
      {scene === 'deck' && <DeckScene deck={deck} setDeckIds={setDeckIds} onNavigate={setScene} />}
      {scene === 'encounters' && <EncounterScene selected={encounterId} setSelected={setEncounterId} onNavigate={setScene} />}
      {scene === 'battle' && <BattleScene deck={deck} encounter={ENCOUNTERS.find((item) => item.id === encounterId)!} onNavigate={setScene} />}
    </main>
  )
}

function TopNav({ scene, onNavigate }: { scene: Scene; onNavigate: (scene: Scene) => void }) {
  return (
    <nav className="top-nav">
      <button className={scene === 'title' ? 'brand active' : 'brand'} onClick={() => onNavigate('title')}>SIR // LAB</button>
      <div className="nav-links">
        <button className={scene === 'battle' ? 'active' : ''} onClick={() => onNavigate('battle')}>戦闘</button>
        <button className={scene === 'deck' ? 'active' : ''} onClick={() => onNavigate('deck')}>デッキ</button>
        <button className={scene === 'encounters' ? 'active' : ''} onClick={() => onNavigate('encounters')}>遭遇</button>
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
          <span className="eyebrow">COMBAT CONCEPT SANDBOX</span>
          <h1>Ruined<br /><em>Battle Lab</em></h1>
          <p>カード・敵・トリンケットのアイデアを、すぐに戦闘へ持ち込める実験場。</p>
          <div className="hero-actions"><button className="primary" onClick={() => onNavigate('encounters')}>戦闘を始める <b>→</b></button><button className="secondary" onClick={() => onNavigate('deck')}>デッキを編集</button></div>
        </section>
        <section className="title-art" aria-label="戦闘研究室のイメージ">
          <div className="moon" /><div className="tower"><span /><span /><span /></div><div className="figure"><i /><b /></div><div className="sigil">✦</div>
        </section>
      </div>
      <div className="feature-strip">
        <div><strong>01</strong><span>カード設計</span><small>コスト・属性・効果</small></div>
        <div><strong>02</strong><span>敵の行動</span><small>予告・ターン制</small></div>
        <div><strong>03</strong><span>遭遇テスト</span><small>構成をすぐ交換</small></div>
      </div>
    </div>
  )
}

function DeckScene({ deck, setDeckIds, onNavigate }: { deck: (Card & { uid: string })[]; setDeckIds: (ids: string[]) => void; onNavigate: (scene: Scene) => void }) {
  const counts = CARD_LIBRARY.map((card) => ({ card, count: deck.filter((item) => item.id === card.id).length }))
  const add = (id: string) => setDeckIds([...deck.map((item) => item.id), id].slice(0, 20))
  const remove = (id: string) => {
    const index = deck.findIndex((item) => item.id === id)
    if (index >= 0) setDeckIds(deck.filter((_, i) => i !== index).map((item) => item.id))
  }
  return (
    <div className="page-screen deck-page">
      <TopNav scene="deck" onNavigate={onNavigate} />
      <header className="page-header"><div><span className="eyebrow">LOADOUT</span><h2>デッキ編集</h2></div><div className="deck-count"><b>{deck.length}</b><span>/ 20 枚</span></div></header>
      <div className="deck-layout">
        <section className="deck-section"><h3>所持カード</h3><div className="deck-grid">{deck.map((card) => <button className="deck-card" key={card.uid} onClick={() => remove(card.id)}><CardVisual card={card} /><span className="remove-mark">−</span></button>)}</div></section>
        <aside className="library"><h3>カードライブラリ</h3>{counts.map(({ card, count }) => <div className="library-row" key={card.id}><span className="library-dot" style={{ background: card.color }} /><div><b>{card.name}</b><small>{card.text}</small></div><button onClick={() => add(card.id)} disabled={deck.length >= 20}>＋</button><span className="count">×{count}</span></div>)}<button className="primary full" onClick={() => onNavigate('encounters')}>遭遇を選ぶ</button></aside>
      </div>
    </div>
  )
}

function EncounterScene({ selected, setSelected, onNavigate }: { selected: string; setSelected: (id: string) => void; onNavigate: (scene: Scene) => void }) {
  return (
    <div className="page-screen encounter-page">
      <TopNav scene="encounters" onNavigate={onNavigate} />
      <header className="page-header"><div><span className="eyebrow">ENCOUNTER SELECT</span><h2>始める戦闘を選択</h2></div></header>
      <div className="encounter-grid">{ENCOUNTERS.map((encounter) => <button key={encounter.id} className={selected === encounter.id ? 'encounter-card selected' : 'encounter-card'} onClick={() => setSelected(encounter.id)}><div className="encounter-art">{encounter.enemies.map((enemy) => <div className="mini-foe" key={enemy.id}>{enemy.icon}</div>)}<span className="danger">{'◆'.repeat(encounter.danger)}</span></div><div className="encounter-info"><span>ENCOUNTER 0{ENCOUNTERS.indexOf(encounter) + 1}</span><h3>{encounter.name}</h3><p>{encounter.description}</p></div></button>)}</div>
      <footer className="encounter-footer"><div><span>選択中</span><b>{ENCOUNTERS.find((item) => item.id === selected)?.name}</b></div><button className="primary" onClick={() => onNavigate('battle')}>戦闘へ進む <b>→</b></button></footer>
    </div>
  )
}

function CardVisual({ card, small = false }: { card: Card; small?: boolean }) {
  return (
    <div className={small ? 'card-visual small' : 'card-visual'} style={{ '--card-color': card.color } as React.CSSProperties}>
      <div className="card-cost">{card.cost}</div><div className="card-type">{card.type}</div><h4>{card.name}</h4>
      <div className="card-illustration"><div className={card.effect === 'block' ? 'shield-glyph' : card.effect === 'heal' ? 'heal-glyph' : 'sword-glyph'} /></div>
      <p>{card.text}</p>{(card.retain || card.exhaust || card.swift) && <div className="card-tags">{card.retain && 'RETAIN'}{card.exhaust && 'EXHAUST'}{card.swift && 'SWIFT'}</div>}
    </div>
  )
}

function BattleScene({ deck, encounter, onNavigate }: { deck: (Card & { uid: string })[]; encounter: Encounter; onNavigate: (scene: Scene) => void }) {
  const makeEnemies = () => encounter.enemies.map((enemy, i) => ({ ...enemy, block: 0, intent: i % 2 === 0 ? { kind: 'attack' as const, value: 7 + encounter.danger * 2 } : { kind: 'block' as const, value: 5 + encounter.danger } }))
  const [player, setPlayer] = useState({ hp: 60, maxHp: 60, block: 0, mana: 3, maxMana: 3 })
  const [enemies, setEnemies] = useState<Enemy[]>(makeEnemies)
  const [drawPile, setDrawPile] = useState<(Card & { uid: string })[]>(() => shuffle(deck))
  const [hand, setHand] = useState<(Card & { uid: string })[]>([])
  const [discard, setDiscard] = useState<(Card & { uid: string })[]>([])
  const [turn, setTurn] = useState(1)
  const [targeting, setTargeting] = useState<(Card & { uid: string }) | null>(null)
  const [pileView, setPileView] = useState<'draw' | 'discard' | null>(null)
  const [log, setLog] = useState('ターン1：行動を選択してください')

  useEffect(() => { setHand(drawPile.slice(0, 5)); setDrawPile((pile) => pile.slice(5)) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const aliveEnemies = enemies.filter((enemy) => enemy.hp > 0)
  const battleOver = player.hp <= 0 ? 'defeat' : aliveEnemies.length === 0 ? 'victory' : null

  const applyDamage = (enemyId: string, amount: number) => setEnemies((current) => current.map((enemy) => {
    if (enemy.id !== enemyId || enemy.hp <= 0) return enemy
    const blocked = Math.min(enemy.block, amount)
    return { ...enemy, block: enemy.block - blocked, hp: Math.max(0, enemy.hp - (amount - blocked)) }
  }))

  const drawCards = (count: number, sourcePile: (Card & { uid: string })[], currentHand: (Card & { uid: string })[]) => {
    let nextPile = [...sourcePile]
    let nextHand = [...currentHand]
    for (let i = 0; i < count && nextHand.length < 7; i += 1) {
      if (nextPile.length === 0) { if (discard.length === 0) break; nextPile = shuffle(discard); setDiscard([]) }
      const card = nextPile.shift()
      if (card) nextHand.push(card)
    }
    setDrawPile(nextPile)
    return nextHand
  }

  const playCard = (card: Card & { uid: string }, enemyId?: string) => {
    if (battleOver || player.mana < card.cost) return
    setPlayer((current) => ({ ...current, mana: current.mana - card.cost }))
    setTargeting(null)
    setHand((current) => current.filter((item) => item.uid !== card.uid))
    if (card.effect === 'damage' && enemyId) applyDamage(enemyId, card.value)
    if (card.effect === 'damageAll') setEnemies((current) => current.map((enemy) => {
      if (enemy.hp <= 0) return enemy
      const blocked = Math.min(enemy.block, card.value)
      return { ...enemy, block: enemy.block - blocked, hp: Math.max(0, enemy.hp - (card.value - blocked)) }
    }))
    if (card.effect === 'block') setPlayer((current) => ({ ...current, block: current.block + card.value }))
    if (card.effect === 'heal') setPlayer((current) => ({ ...current, hp: Math.min(current.maxHp, current.hp + card.value) }))
    if (card.effect === 'draw') setHand((current) => drawCards(card.value, drawPile, current))
    setLog(`${card.name}を使用`)
    if (!card.exhaust) setDiscard((current) => [...current, card])
  }

  const clickCard = (card: Card & { uid: string }) => {
    if (player.mana < card.cost) return
    if (card.target === 'enemy') setTargeting(card)
    else playCard(card)
  }

  const endTurn = () => {
    if (battleOver) return
    setTargeting(null)
    setDiscard((current) => [...current, ...hand.filter((card) => !card.retain)])
    setHand((current) => current.filter((card) => card.retain))
    setPlayer((current) => ({ ...current, block: 0, mana: current.maxMana }))

    let damage = 0
    setEnemies((current) => current.map((enemy) => {
      if (enemy.hp <= 0) return enemy
      if (enemy.intent.kind === 'attack') damage += enemy.intent.value
      else return { ...enemy, block: enemy.block + enemy.intent.value }
      return enemy
    }))
    setTimeout(() => {
      setPlayer((current) => {
        const blocked = Math.min(current.block, damage)
        return { ...current, block: current.block - blocked, hp: Math.max(0, current.hp - (damage - blocked)) }
      })
      setTurn((current) => current + 1)
      setEnemies((current) => current.map((enemy) => enemy.hp <= 0 ? enemy : { ...enemy, intent: Math.random() > 0.35 ? { kind: 'attack', value: 7 + encounter.danger * 2 } : { kind: 'block', value: 5 + encounter.danger } }))
      setPlayer((current) => ({ ...current, block: 0, mana: current.maxMana }))
      setHand((current) => drawCards(5, drawPile, current))
      setLog(`ターン${turn + 1}：敵の行動が終わりました`)
    }, 280)
  }

  const reset = () => { setPlayer({ hp: 60, maxHp: 60, block: 0, mana: 3, maxMana: 3 }); setEnemies(makeEnemies()); setDrawPile(shuffle(deck)); setDiscard([]); setTurn(1); setTargeting(null); setHand(shuffle(deck).slice(0, 5)) }

  return (
    <div className="battle-screen">
      <TopNav scene="battle" onNavigate={onNavigate} /><div className="battle-bg"><div className="ruin-arch" /><div className="battle-moon" /></div>
      <header className="battle-status"><button className="round-menu" onClick={() => onNavigate('title')} aria-label="タイトルへ">⌂</button><div className="turn-counter"><span>TURN</span><b>{turn}</b></div><div className="run-name"><span>{encounter.name}</span><small>THE RUINS // {encounter.danger} DANGER</small></div></header>
      <section className="enemy-row">{enemies.map((enemy) => <button className={`enemy-unit ${enemy.hp <= 0 ? 'defeated' : ''} ${targeting ? 'targetable' : ''}`} key={enemy.id} onClick={() => targeting && enemy.hp > 0 && playCard(targeting, enemy.id)}><div className="intent"><span>{enemy.intent.kind === 'attack' ? '⚔' : '◆'}</span>{enemy.hp > 0 && <b>{enemy.intent.value}</b>}</div><div className="enemy-figure"><span>{enemy.icon}</span></div><div className="enemy-name">{enemy.name}</div><div className="enemy-bars">{enemy.block > 0 && <div className="enemy-block">◆ {enemy.block}</div>}<div className="hp-track"><i style={{ width: `${(enemy.hp / enemy.maxHp) * 100}%` }} /></div><span>{enemy.hp}/{enemy.maxHp}</span></div></button>)}</section>
      <div className="battle-log">{log}</div>
      <section className="player-status"><div className="portrait"><span>修</span></div><div className="player-bars"><div className="hp-row"><span>HP</span><div><i style={{ width: `${(player.hp / player.maxHp) * 100}%` }} /></div><b>{player.hp}/{player.maxHp}</b></div>{player.block > 0 && <div className="player-block">◆ {player.block}</div>}</div></section>
      <section className="mana-panel"><span>MANA</span><b>{player.mana}</b><i>/ {player.maxMana}</i><div className="polarity"><em>A</em><em>U</em></div></section>
      <button className="pile-button draw-button" onClick={() => setPileView('draw')}><span>山札</span><b>{drawPile.length}</b></button><button className="pile-button discard-button" onClick={() => setPileView('discard')}><span>捨札</span><b>{discard.length}</b></button>
      <section className="hand">{hand.map((card, index) => <button className={player.mana >= card.cost ? 'hand-card playable' : 'hand-card'} style={{ '--i': index, '--count': hand.length } as React.CSSProperties} key={card.uid} onClick={() => clickCard(card)} onContextMenu={(event) => { event.preventDefault(); setTargeting(null) }}><CardVisual card={card} /></button>)}</section>
      <button className={battleOver ? 'end-turn disabled' : 'end-turn'} onClick={endTurn} disabled={!!battleOver}><span>END TURN</span><small>ターン終了</small></button>
      {pileView && <div className="pile-overlay" onClick={() => setPileView(null)}><div className="pile-modal" onClick={(event) => event.stopPropagation()}><header><span>{pileView === 'draw' ? '山札' : '捨て札'}</span><button onClick={() => setPileView(null)}>×</button></header><div className="pile-grid">{(pileView === 'draw' ? drawPile : discard).map((card) => <CardVisual card={card} key={card.uid} small />)}{(pileView === 'draw' ? drawPile : discard).length === 0 && <p className="empty-pile">カードがありません</p>}</div></div></div>}
      {battleOver && <div className="battle-over"><div><span>{battleOver === 'victory' ? 'VICTORY' : 'DEFEAT'}</span><h2>{battleOver === 'victory' ? '戦闘に勝利した' : '戦闘不能になった'}</h2><p>{battleOver === 'victory' ? '実験データは保存されました。' : 'デッキや遭遇構成を調整して再挑戦できます。'}</p><div><button className="secondary" onClick={reset}>もう一度</button><button className="primary" onClick={() => onNavigate('encounters')}>遭遇を選ぶ</button></div></div></div>}
    </div>
  )
}

export default App
