import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BATTLE_AUDIO, CARD_TOOLTIP_KEYWORDS, CARDS, TRAITS } from './data/catalog.generated'
import { ENCOUNTERS, STARTING_DECK } from './data/reference'
import { getModCards, getModEncounters, getModTrinkets, makeExampleMod } from './data/encounterMods'
import type { InstalledMod } from './data/encounterMods'
import { createExampleArchive, loadMods, loadProjectMods, readModArchive, saveProjectModPreference, storeMods } from './data/modArchives'
import { TRINKETS } from './data/trinkets'
import { canPlayCard, chooseBattleCards, createBattle, endTurnSteps, getBattleCardDetail, getCardCost, getEnemyIntent, isDefeated, playCard } from './game/engine'
import type { BattleState, CardChoice, CardDefinition, CardInstance, DamageHit, EncounterDefinition, EnemyState, ModTrinketDefinition, PileAddition, TrinketDefinition, TrinketId } from './game/types'
import { useBattleSounds } from './game/useBattleSounds'
import { getStartingHp, getStartingLust, isStartingStatMax, MAX_STARTING_STAT, normalizePlayerSetup, PLAYER_SETUP_DEFAULTS } from './game/playerSetup'
import type { PlayerSetup } from './game/playerSetup'
import { LocaleContext, useLocale } from './locale'
import { isLocale, locales, localize, LocalizedError, preferredLocale } from './data/localization'
import { localizeReferenceEncounter, localizeReferenceTrinket, referenceEnemyName } from './data/referenceLocalization'
import type { Locale } from './game/types'
import './App.css'

type PileView = 'drawPile' | 'discardPile' | 'chanting'

type Scene = 'title' | 'battle' | 'deck' | 'encounters' | 'mods' | 'trinkets' | 'player'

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

function makeDeck(ids: string[], catalog: ReadonlyMap<string, CardDefinition>): CardInstance[] {
  return ids.flatMap((id, index) => {
    const card = catalog.get(id)
    return card ? [{ ...card, uid: `${id}-${index}` }] : []
  })
}

function CardEffectText({ text }: { text: string }) {
  const parts = []
  let end = 0
  for (const match of text.matchAll(/\[color=['"]?#?([0-9a-f]{6})['"]?\]([\s\S]*?)\[\/color\]/gi)) {
    parts.push(text.slice(end, match.index))
    const color = match[1].toLowerCase()
    parts.push(
      <span
        key={match.index}
        style={{ color: color === 'ff0000' ? '#ff6964' : color === '0044ff' ? '#829fff' : `#${color}` }}
      >{match[2]}</span>,
    )
    end = match.index + match[0].length
  }
  parts.push(text.slice(end))
  return <>{parts}</>
}

const deckCards: CardDefinition[] = CARDS.filter((card) => card.canPlay)
const deckCardIds = new Set(deckCards.map((card) => card.id))

const traitById = new Map(TRAITS.map((trait) => [trait.id, trait]))

type SourceItem = { id: string; source?: string }

function contentSourceKey({ id, source }: SourceItem) {
  return source && id.includes(':') ? `mod:${id.split(':')[0]}` : 'original'
}

function matchesSource(item: SourceItem, source: string) {
  return source === '' || contentSourceKey(item) === source
}

function SourceFilter({ items, value, onChange }: {
  items: readonly SourceItem[]
  value: string
  onChange: (source: string) => void
}) {
  const { t } = useLocale()
  const sources = new Map(items.map((item) => {
    const key = contentSourceKey(item)
    return [key, key === 'original' ? t('原作') : item.source ?? key]
  }))
  const names = new Map<string, number>()
  for (const name of sources.values()) names.set(name, (names.get(name) ?? 0) + 1)
  return (
    <label className="source-filter">
      <span>{t('出典')}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t('すべて')}</option>
        {[...sources].map(([key, name]) => (
          <option key={key} value={key}>{(names.get(name) ?? 0) > 1 && key !== 'original' ? `${name} (${key.slice(4)})` : name}</option>
        ))}
      </select>
    </label>
  )
}

function App() {
  const [scene, setScene] = useState<Scene>('title')
  const [playerSetup, setPlayerSetup] = useState<PlayerSetup>(() => {
    try {
      return normalizePlayerSetup(JSON.parse(localStorage.getItem('sir-sandbox-player-setup') ?? 'null'))
    } catch {
      return PLAYER_SETUP_DEFAULTS
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('sir-sandbox-player-setup', JSON.stringify(playerSetup))
    } catch {
      // Settings still apply during this session.
    }
  }, [playerSetup])
  const [locale, setLocale] = useState<Locale>(() => {
    try {
      const saved = localStorage.getItem('sir-sandbox-locale')
      if (isLocale(saved)) return saved
    } catch { /* Use browser preferences. */ }
    return preferredLocale([...navigator.languages, navigator.language])
  })
  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-Hans' : locale
  }, [locale])
  const selectLocale = (next: Locale) => {
    setLocale(next)
    try { localStorage.setItem('sir-sandbox-locale', next) } catch { /* Use the current session's selection. */ }
  }
  const [trinkets, setTrinkets] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem('sir-sandbox-trinkets') ?? '[]')
      return Array.isArray(saved) ? [...new Set(saved.filter((id): id is string => typeof id === 'string' &&
        (TRINKETS.some((trinket) => trinket.id === id) || /^[a-z0-9][a-z0-9_-]{0,63}:[a-z0-9][a-z0-9_-]{0,63}$/.test(id))))] : []
    } catch {
      return []
    }
  })
  const [mods, setMods] = useState<InstalledMod[]>([])
  const [projectModErrors, setProjectModErrors] = useState<string[]>([])
  const [modStorage, setModStorage] = useState<'loading' | 'ready' | 'error'>('loading')
  const savingMods = useRef(false)
  useEffect(() => {
    let cancelled = false
    void Promise.allSettled([loadMods(), loadProjectMods()]).then(([uploaded, project]) => {
      if (cancelled) return
      const imported = uploaded.status === 'fulfilled' ? uploaded.value : []
      const discovered = project.status === 'fulfilled' ? project.value : { mods: [], errors: ['mods/'] }
      const existingIds = new Set(imported.map(({ pack }) => pack.manifest.id))
      const available = discovered.mods.filter(({ pack }) => !existingIds.has(pack.manifest.id))
      setMods([...available, ...imported])
      setProjectModErrors([
        ...discovered.errors,
        ...discovered.mods.filter(({ pack }) => existingIds.has(pack.manifest.id)).map(({ pack }) => pack.manifest.id),
      ])
      setModStorage(uploaded.status === 'fulfilled' ? 'ready' : 'error')
    })
    return () => { cancelled = true }
  }, [])
  const encounters = useMemo(() => [
    ...ENCOUNTERS.map((entry) => localizeReferenceEncounter(entry, locale)),
    ...mods.filter(({ enabled }) => enabled).flatMap(({ pack, images }) => getModEncounters(pack, images, locale)),
  ], [mods, locale])
  const catalog = useMemo<CardDefinition[]>(() => [
    ...CARDS, ...mods.filter(({ enabled }) => enabled).flatMap(({ pack, images }) => getModCards(pack, images, locale)),
  ].map((card) => localize<CardDefinition>(card, locale)), [mods, locale])
  const modTrinketCatalog = useMemo(() => mods.filter(({ enabled }) => enabled)
    .flatMap(({ pack, images }) => getModTrinkets(pack, images, locale)), [mods, locale])
  const equippedBuiltIns = TRINKETS.filter(({ id }) => trinkets.includes(id)).map(({ id }) => id)
  const equippedModTrinkets = trinkets.flatMap((id) => {
    const trinket = modTrinketCatalog.find((entry) => entry.id === id)
    return trinket ? [trinket] : []
  })
  useEffect(() => {
    try {
      localStorage.setItem('sir-sandbox-trinkets', JSON.stringify(trinkets))
    } catch {
      // A storage failure does not change the equipment in the current session.
    }
  }, [trinkets])
  const playableCards = useMemo(() => catalog.filter((card) => card.canPlay), [catalog])
  const playableById = useMemo(() => new Map(playableCards.map((card) => [card.id, card])), [playableCards])
  const [encounterId, setEncounterId] = useState(() => {
    try {
      return localStorage.getItem('sir-sandbox-encounter') ?? ENCOUNTERS[0].id
    } catch {
      return ENCOUNTERS[0].id
    }
  })
  const encounter = encounters.find((entry) => entry.id === encounterId) ?? encounters[0]
  useEffect(() => {
    if (modStorage !== 'loading') localStorage.setItem('sir-sandbox-encounter', encounter.id)
  }, [encounter.id, modStorage])
  const [deckIds, setDeckIds] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('sir-sandbox-deck') || 'null')
      if (Array.isArray(saved)) {
        const available = saved.filter((id): id is string => typeof id === 'string' &&
          (deckCardIds.has(id) || /^[a-z0-9][a-z0-9_-]{0,63}:[a-z0-9][a-z0-9_-]{0,63}$/.test(id)))
        if (available.length || !saved.length) return available
      }
    } catch {
      // Invalid local data falls back to the original starting deck.
    }
    return STARTING_DECK
  })

  useEffect(() => localStorage.setItem('sir-sandbox-deck', JSON.stringify(deckIds)), [deckIds])
  const deck = useMemo(() => makeDeck(deckIds, playableById), [deckIds, playableById])

  return (
    <LocaleContext.Provider value={{ locale, setLocale: selectLocale }}>
      <main className="app-shell">
        {scene === 'title' && <TitleScreen onNavigate={setScene} />}
        {scene === 'deck' && <DeckScene deck={deck} ids={deckIds} catalog={catalog} setDeckIds={setDeckIds} onNavigate={setScene} />}
        {scene === 'encounters' && (
          <EncounterScene encounter={encounter} encounters={encounters} deckSize={deck.length} onSelect={setEncounterId} onNavigate={setScene} />
        )}
        {scene === 'mods' && <ModsScene mods={mods} projectErrors={projectModErrors} storage={modStorage} onSave={async (next) => {
          if (savingMods.current) throw new Error('Mod の保存中です。')
          savingMods.current = true
          try {
            const imported = next.filter((mod) => !mod.project)
            const previousImports = mods.filter((mod) => !mod.project)
            if (imported.length !== previousImports.length || imported.some((mod, i) => mod !== previousImports[i])) {
              await storeMods(imported)
            }
            next.filter((mod) => mod.project && !mods.includes(mod)).forEach(saveProjectModPreference)
            setMods(next)
            const remaining = new Set(next.map(({ pack }) => pack.manifest.id))
            const removed = new Set(mods.map(({ pack }) => pack.manifest.id).filter((id) => !remaining.has(id)))
            if (removed.size) {
              const isAvailable = (id: string) => !id.includes(':') || !removed.has(id.split(':')[0])
              setDeckIds((ids) => ids.filter(isAvailable))
              setTrinkets((ids) => ids.filter(isAvailable))
            }
          } finally {
            savingMods.current = false
          }
        }} onNavigate={setScene} />}
        {scene === 'trinkets' && <TrinketScene catalog={[...TRINKETS.map((item) => localizeReferenceTrinket(item, locale)), ...modTrinketCatalog]} enabled={trinkets} onChange={(next) => {
          localStorage.setItem('sir-sandbox-trinkets', JSON.stringify(next))
          setTrinkets(next)
        }} onNavigate={setScene} />}
        {scene === 'player' && <PlayerSetupScene setup={playerSetup}
          onChange={(changes) => setPlayerSetup((current) => ({ ...current, ...changes }))} onNavigate={setScene} />}
        {scene === 'battle' && <BattleScene key={encounter.id} deck={deck} encounter={encounter}
          trinkets={equippedBuiltIns} modTrinkets={equippedModTrinkets} playerSetup={playerSetup} onNavigate={setScene} />}
      </main>
    </LocaleContext.Provider>
  )
}

function TopNav({ scene, onNavigate }: { scene: Scene; onNavigate: (scene: Scene) => void }) {
  const { locale, setLocale, t } = useLocale()
  return (
    <nav className="top-nav">
      <button className="brand" onClick={() => onNavigate('title')}>SiR Battle Lab</button>
      <div className="nav-links">
        <button aria-current={scene === 'encounters' ? 'page' : undefined} onClick={() => onNavigate('encounters')}>{t('遭遇')}</button>
        <button aria-current={scene === 'deck' ? 'page' : undefined} onClick={() => onNavigate('deck')}>{t('デッキ')}</button>
        <button aria-current={scene === 'trinkets' ? 'page' : undefined} onClick={() => onNavigate('trinkets')}>{t('装飾品')}</button>
        <button aria-current={scene === 'player' ? 'page' : undefined} onClick={() => onNavigate('player')}>{t('プレイヤー設定')}</button>
        <button aria-current={scene === 'mods' ? 'page' : undefined} onClick={() => onNavigate('mods')}>Mod</button>
      </div>
      <select className="locale-picker" aria-label={t('言語')} value={locale} onChange={(event) => {
        const value = event.target.value
        if (isLocale(value)) setLocale(value)
      }}>
        {Object.entries(locales).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </nav>
  )
}

function TitleScreen({ onNavigate }: { onNavigate: (scene: Scene) => void }) {
  const { t } = useLocale()
  return (
    <div className="title-screen">
      <TopNav scene="title" onNavigate={onNavigate} />
      <div className="title-grid">
        <section className="hero-copy">
          <h1>{t('戦闘実験室')}</h1>
          <p>{t('デッキを組み、原作の遭遇でカードの組み合わせや立ち回りを試す。')}</p>
          <div className="hero-actions">
            <button className="primary" onClick={() => onNavigate('encounters')}>{t('遭遇を選ぶ')} <b>→</b></button>
            <button className="secondary" onClick={() => onNavigate('deck')}>{t('デッキを編集')}</button>
          </div>
          <a className="spine-license-link" href={`${import.meta.env.BASE_URL}licenses/Spine-Runtimes-LICENSE.txt`} target="_blank" rel="noreferrer">
            Spine Runtimes © Esoteric Software LLC · {t('ライセンス')}
          </a>
        </section>
        <section className="title-art" aria-label={t('第1章参照戦闘')}>
          <div className="title-art-background" />
          <img className="title-enemy title-enemy-one" src="/assets/game/arts/enemy/wayward.png" alt="" />
          <img className="title-enemy title-enemy-two" src="/assets/game/arts/enemy/mercenary.png" alt="" />
        </section>
      </div>
    </div>
  )
}

function CardVisual({ card, showDescription = true }: { card: CardDefinition; showDescription?: boolean }) {
  const detail = card.detail
  return (
    <div className="card-visual" title={showDescription ? card.description : undefined}>
      <img className="card-frame" src={framePath} alt="" draggable={false} />
      {card.icon && (
        <img
          className={card.source === undefined ? 'card-icon' : 'card-icon card-icon-contained'}
          src={card.icon}
          alt=""
          draggable={false}
        />
      )}
      {card.canPlay && <span className="card-cost">{card.cost}</span>}
      <h4>{card.name}</h4>
      {detail && <p><span><CardEffectText text={detail} /></span></p>}
      <img className="card-type-label" src={labelPath(card)} alt={card.type} draggable={false} />
    </div>
  )
}

function formatTraitTooltip(id: string, tooltip: string, stacks: number) {
  const value = id === 'soar' ? Math.min(2, Math.max(1, stacks)) * 50 : stacks
  return tooltip.replace(/%%|%[sd]/g, (token) => token === '%%' ? '%' : String(value))
}

function getHandCardTooltips(card: CardDefinition, locale: Locale) {
  const { chanting, astral, umbral, retain, exhausts, purge, selfDestruct, swift } = CARD_TOOLTIP_KEYWORDS
  const special = new Map(Object.entries({ chanting, astral, umbral }))
  const entries = (card.tooltipTraits ?? []).flatMap((id) => {
    const source = special.get(id) ?? traitById.get(id)
    const entry = source && localize<{ name: string; tooltip: string }>(source, locale)
    if (!entry?.tooltip) return []
    // The original card tooltip uses the trait resource, whose default stack count is one.
    const tooltip = formatTraitTooltip(id, entry.tooltip, 1)
    return [{ key: id, name: entry.name, tooltip }]
  })
  if (card.retain) entries.push({ key: 'retain', ...localize(retain, locale) })
  if (card.exhaust) entries.push({ key: 'exhaust', ...localize(card.persistent ? purge : exhausts, locale) })
  if (card.selfDestruct) entries.push({ key: 'selfDestruct', ...localize(selfDestruct, locale) })
  if (card.swift) entries.push({ key: 'swift', ...localize(swift, locale) })
  return entries
}

const PILE_DETAILS = {
  drawPile: {
    name: '山札',
    tooltip: 'まだ引かれていないカードを、ドロー順とは別の並びで確認できる。',
    image: '/assets/game/arts/ui/button_draw_pile.png',
    className: 'pile-button draw-button',
  },
  discardPile: {
    name: '捨て札',
    tooltip: '使用された、または捨てられたカードを確認できる。',
    image: '/assets/game/arts/ui/button_discard_pile.png',
    className: 'pile-button discard-button',
  },
  chanting: {
    name: '詠唱中',
    tooltip: '発動を待っているカードを確認できる。',
    image: '/assets/game/arts/ui/polarity_rect.png',
    className: 'chanting-button',
  },
}
const PILE_VIEWS: PileView[] = ['drawPile', 'discardPile', 'chanting']

function PileButton({ pile, count, onOpen, onHover }: {
  pile: PileView
  count: number
  onOpen: (pile: PileView) => void
  onHover: () => void
}) {
  const { t } = useLocale()
  const details = PILE_DETAILS[pile]
  return (
    <button
      type="button"
      className={details.className}
      aria-label={`${t(details.name)} ${t('{n}枚', { n: count })}`}
      aria-describedby={`pile-tooltip-${pile}`}
      aria-haspopup="dialog"
      onPointerEnter={onHover}
      onClick={() => onOpen(pile)}
    >
      <img src={details.image} alt="" />
      {pile === 'chanting' && <span className="chanting-label">{t(details.name)}</span>}
      <span className="pile-count">{count}</span>
      <span className="pile-tooltip" role="tooltip" id={`pile-tooltip-${pile}`}>
        <strong>{t(details.name)}</strong>
        {t(details.tooltip)}
      </span>
    </button>
  )
}

function PileInspector({ active, piles, onChange, onClose }: {
  active: PileView
  piles: Record<PileView, CardDefinition[]>
  onChange: (pile: PileView) => void
  onClose: () => void
}) {
  const { t } = useLocale()
  const [selectedIndex, setSelectedIndex] = useState(0)
  const dialogRef = useRef<HTMLElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const cards = piles[active]
  const activeIndex = selectedIndex < cards.length ? selectedIndex : 0
  const card = cards[activeIndex]

  useEffect(() => {
    const previous = document.activeElement
    closeRef.current?.focus()
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])

  return (
    <div className="pile-overlay" onClick={onClose}>
      <section
        className="pile-inspector"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pile-inspector-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return
          const buttons = dialogRef.current?.querySelectorAll('button')
          const first = buttons?.[0]
          const last = buttons?.[buttons.length - 1]
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last?.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first?.focus()
          }
        }}
      >
        <header className="pile-inspector-header">
          <h2 id="pile-inspector-title">{t('カードの確認')}</h2>
          <button ref={closeRef} type="button" className="pile-close" aria-label={t('閉じる')} onClick={onClose}>×</button>
        </header>
        <div className="pile-switcher" role="group" aria-label={t('表示するカード')}>
          {PILE_VIEWS.map((pile) => (
            <button
              key={pile}
              type="button"
              aria-pressed={active === pile}
              onClick={() => {
                if (active === pile) return
                setSelectedIndex(0)
                onChange(pile)
              }}
            >
              <img src={PILE_DETAILS[pile].image} alt="" />
              <span>{t(PILE_DETAILS[pile].name)}</span>
              <b>{piles[pile].length}</b>
            </button>
          ))}
        </div>
        <div className="pile-inspector-body">
          {card ? (
            <>
              <div className="pile-gallery" key={active} aria-label={t(PILE_DETAILS[active].name)}>
                {cards.map((item, index) => (
                  <button
                    key={`${item.id}-${index}`}
                    type="button"
                    aria-label={item.name}
                    aria-pressed={index === activeIndex}
                    onClick={() => setSelectedIndex(index)}
                  >
                    <CardVisual card={item} />
                  </button>
                ))}
              </div>
              <aside className="pile-card-detail" aria-label={t('カード詳細')}>
                <div className="pile-preview"><CardVisual card={card} /></div>
                <h3>{card.name}</h3>
                <p><CardEffectText text={card.detail || card.description} /></p>
                {card.description && card.detail && card.description !== card.detail && (
                  <p className="pile-card-description">{card.description}</p>
                )}
              </aside>
            </>
          ) : (
            <div className="pile-empty">
              <img src={PILE_DETAILS[active].image} alt="" />
              <p>{t(active === 'chanting' ? '詠唱中のカードはありません。' : 'カードがありません。')}</p>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

function DeckScene({
  deck,
  ids,
  catalog,
  setDeckIds,
  onNavigate,
}: {
  deck: CardInstance[]
  ids: string[]
  catalog: CardDefinition[]
  setDeckIds: (update: (ids: string[]) => string[]) => void
  onNavigate: (scene: Scene) => void
}) {
  const { t } = useLocale()
  const [tab, setTab] = useState<'current' | 'catalog'>('current')
  const [search, setSearch] = useState('')
  const [source, setSource] = useState('')
  const [type, setType] = useState('')
  const [cost, setCost] = useState('')
  const [playableOnly, setPlayableOnly] = useState(true)

  const counts = new Map<string, number>()
  const deckEntries = new Map<string, CardDefinition>()
  for (const card of deck) {
    counts.set(card.id, (counts.get(card.id) ?? 0) + 1)
    deckEntries.set(card.id, card)
  }
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const catalogResults = catalog.filter((card) => {
    const haystack = [card.name, card.id, card.source ?? t('原作'),
      (card.detail || card.description).replace(/\[\/?color[^\]]*\]/gi, ''), card.description].join(' ').toLowerCase()
    return matchesSource(card, source) && (!type || card.type === type) &&
      (!cost || (card.canPlay && String(card.cost) === cost)) &&
      (!playableOnly || card.canPlay) && words.every((word) => haystack.includes(word))
  })
  const types = new Set(catalog.map((card) => card.type))
  const costs = [...new Set(catalog.filter((card) => card.canPlay).map((card) => card.cost))].sort((a, b) => a - b)
  const cards = tab === 'catalog' ? catalogResults : [...deckEntries.values()]

  function changeCount(id: string, change: 1 | -1) {
    setDeckIds((current) => {
      if (change === 1) return [...current, id]
      const index = current.lastIndexOf(id)
      return index === -1 ? current : [...current.slice(0, index), ...current.slice(index + 1)]
    })
  }

  return (
    <div className="page-screen deck-page">
      <TopNav scene="deck" onNavigate={onNavigate} />
      <div className="deck-workspace">
        <header className="deck-heading">
          <h1>{t('デッキ編集')}</h1>
          <button className="primary" disabled={!deck.length} onClick={() => onNavigate('encounters')}>{t('遭遇を選ぶ')}</button>
        </header>
        <div className="deck-tabs" role="group" aria-label={t('デッキ編集の表示')}>
          <button type="button" aria-pressed={tab === 'current'} onClick={() => setTab('current')}>
            {t('現在のデッキ')} <span className="deck-size" aria-live="polite">{t('{n}枚', { n: deck.length })}</span>
          </button>
          <button type="button" aria-pressed={tab === 'catalog'} onClick={() => setTab('catalog')}>{t('カード図鑑')}</button>
        </div>
        {tab === 'catalog' ? (
          <div className="deck-controls">
            <div className="deck-filters" role="group" aria-label={t('カードの絞り込み')}>
              <input
                className="search-input"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('カード名・効果で検索')}
                aria-label={t('カード名・効果で検索')}
              />
              <SourceFilter items={catalog} value={source} onChange={setSource} />
              <label className="source-filter">
                <span>{t('種類')}</span>
                <select value={type} onChange={(event) => setType(event.target.value)}>
                  <option value="">{t('すべて')}</option>
                  {[...types].map((entry) => <option key={entry}>{entry}</option>)}
                </select>
              </label>
              <label className="source-filter">
                <span>{t('コスト')}</span>
                <select value={cost} onChange={(event) => setCost(event.target.value)}>
                  <option value="">{t('すべて')}</option>
                  {costs.map((entry) => <option key={entry}>{entry}</option>)}
                </select>
              </label>
              <label className="deck-playable">
                <input type="checkbox" checked={playableOnly} onChange={(event) => setPlayableOnly(event.target.checked)} />
                {t('戦闘で使用できるカードのみ')}
              </label>
            </div>
            <span className="deck-filter-count" role="status">{t('{n}枚表示', { n: cards.length })}</span>
          </div>
        ) : (
          <div className="deck-controls deck-current-controls">
            <span className="deck-filter-count">{t('{n}種類', { n: deckEntries.size })}</span>
            {deck.length < ids.length && <span className="deck-filter-count">{t('無効な Mod のカード {n} 枚', { n: ids.length - deck.length })}</span>}
            <button className="text-button" onClick={() => setDeckIds(() => STARTING_DECK)}>{t('初期デッキへ戻す')}</button>
          </div>
        )}
        <section className="deck-card-gallery" key={tab} aria-label={tab === 'catalog' ? t('カード図鑑') : t('現在のデッキ')}>
          {!cards.length && (tab === 'catalog' ? <p className="filter-empty">{t('一致するカードはありません。')}</p> : (
            <div className="deck-empty">
              <p>{t('デッキにカードがありません。')}</p>
              <button className="secondary" onClick={() => setTab('catalog')}>{t('カード図鑑を開く')}</button>
            </div>
          ))}
          {cards.map((card) => {
            const count = counts.get(card.id) ?? 0
            return (
              <article className="deck-gallery-card" key={card.id}>
                <CardVisual card={card} showDescription />
                <small className="deck-gallery-source" title={card.source ?? t('原作')}>{card.source ?? t('原作')}</small>
                <div className="deck-quantity">
                  <button className="secondary" aria-label={t('{name}を1枚外す', { name: card.name })} disabled={!count} onClick={() => changeCount(card.id, -1)}>−</button>
                  <span aria-label={t('デッキに{n}枚', { n: count })}>{t('{n}枚', { n: count })}</span>
                  <button className="secondary" aria-label={t('{name}を1枚追加', { name: card.name })} disabled={!card.canPlay} onClick={() => changeCount(card.id, 1)}>＋</button>
                </div>
              </article>
            )
          })}
        </section>
      </div>
    </div>
  )
}

function PlayerSetupScene({ setup, onChange, onNavigate }: {
  setup: PlayerSetup
  onChange: (changes: Partial<PlayerSetup>) => void
  onNavigate: (scene: Scene) => void
}) {
  const { t } = useLocale()
  const [maxHp, setMaxHp] = useState(String(setup.maxHp))
  const [maxLust, setMaxLust] = useState(String(setup.maxLust))
  const { hpPercent, lustPercent, integrity } = setup

  return (
    <div className="page-screen">
      <TopNav scene="player" onNavigate={onNavigate} />
      <section className="mod-workspace player-setup" aria-labelledby="player-setup-title">
        <header className="encounter-heading">
          <h1 id="player-setup-title">{t('プレイヤー設定')}</h1>
        </header>
        <div className="player-setup-fields">
          <div className="player-setup-stat">
            <label>
              {t('最大HP')}
              <input type="number" min={1} max={MAX_STARTING_STAT} step={1} required
                value={maxHp} onBlur={() => setMaxHp(String(setup.maxHp))} onChange={(event) => {
                  setMaxHp(event.target.value)
                  const value = event.target.valueAsNumber
                  if (isStartingStatMax(value)) onChange({ maxHp: value })
                }} />
            </label>
            <label>
              <span className="player-setup-slider-label">
                {t('開始時のHP（%）')} <b aria-hidden="true">{hpPercent}%</b>
              </span>
              <input type="range" min={1} max={100} step={1} value={hpPercent}
                aria-valuetext={`${hpPercent}%`} onChange={(event) => onChange({ hpPercent: event.target.valueAsNumber })} />
            </label>
          </div>
          <div className="player-setup-stat">
            <label>
              {t('最大淫欲')}
              <input type="number" min={1} max={MAX_STARTING_STAT} step={1} required
                value={maxLust} onBlur={() => setMaxLust(String(setup.maxLust))} onChange={(event) => {
                  setMaxLust(event.target.value)
                  const value = event.target.valueAsNumber
                  if (isStartingStatMax(value)) onChange({ maxLust: value })
                }} />
            </label>
            <label>
              <span className="player-setup-slider-label">
                {t('開始時の淫欲（%）')} <b aria-hidden="true">{lustPercent}%</b>
              </span>
              <input type="range" min={0} max={100} step={1} value={lustPercent}
                aria-valuetext={`${lustPercent}%`} onChange={(event) => onChange({ lustPercent: event.target.valueAsNumber })} />
            </label>
          </div>
          <fieldset>
            <legend>{t('開始時の衣装の完全度')}</legend>
            <div className="player-setup-integrity">
              {([3, 2, 1, 0] as const).map((stage) => (
                <label key={stage}>
                  <input type="radio" name="integrity" value={stage} checked={integrity === stage}
                    onChange={() => onChange({ integrity: stage })} />
                  <span>{ROMAN_NUMERALS[stage]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <output className="player-setup-preview">
            <span>{t('開始時のHP：{hp} / {max}', { hp: getStartingHp(setup.maxHp, hpPercent), max: setup.maxHp })}</span>
            <span>{t('開始時の淫欲：{lust} / {max}', { lust: getStartingLust(setup.maxLust, lustPercent), max: setup.maxLust })}</span>
          </output>
          <div className="player-setup-actions">
            <button className="secondary" type="button" onClick={() => {
              setMaxHp(String(PLAYER_SETUP_DEFAULTS.maxHp))
              setMaxLust(String(PLAYER_SETUP_DEFAULTS.maxLust))
              onChange(PLAYER_SETUP_DEFAULTS)
            }}>{t('初期設定に戻す')}</button>
            <button className="primary" type="button" onClick={() => onNavigate('encounters')}>{t('遭遇を選ぶ')}</button>
          </div>
        </div>
      </section>
    </div>
  )
}

function TrinketScene({ catalog, enabled, onChange, onNavigate }: {
  catalog: TrinketDefinition[]
  enabled: string[]
  onChange: (ids: string[]) => void
  onNavigate: (scene: Scene) => void
}) {
  const { t } = useLocale()
  const [error, setError] = useState('')
  const [source, setSource] = useState('')
  const trinkets = catalog.filter((item) => matchesSource(item, source))
  return (
    <div className="page-screen">
      <TopNav scene="trinkets" onNavigate={onNavigate} />
      <section className="mod-workspace" aria-labelledby="trinket-title">
        <header className="encounter-heading">
          <h1 id="trinket-title">{t('装飾品')}</h1>
          <button className="secondary" onClick={() => onNavigate('encounters')}>{t('遭遇を選ぶ')}</button>
        </header>
        <SourceFilter items={catalog} value={source} onChange={setSource} />
        {error && <p role="status">{error}</p>}
        {!trinkets.length && <p className="filter-empty">{t('一致する装飾品はありません。')}</p>}
        <ul className="mod-list">
          {trinkets.map(({ id, name, description, source, icon }) => (
            <li key={id}>
              {icon ? <img className="trinket-icon" src={icon} alt="" /> : <span className="trinket-icon trinket-placeholder" aria-hidden="true">◇</span>}
              <div>
                <strong>{name}</strong>
                <small>{source === '原作' && !id.includes(':') ? t('原作') : source}</small>
                <p>{description}</p>
              </div>
              <label>
                <input type="checkbox" checked={enabled.includes(id)} aria-label={t('{name}を装備する', { name })}
                  onChange={(event) => {
                    try {
                      onChange(event.currentTarget.checked ? [...enabled, id] : enabled.filter((entry) => entry !== id))
                      setError('')
                    } catch {
                      setError(t('装備を保存できませんでした。'))
                    }
                  }} />
                {t('装備')}
              </label>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function downloadMod(archive: Blob, id: string) {
  const url = URL.createObjectURL(archive)
  const link = document.createElement('a')
  link.href = url
  link.download = `${id}.sir-mod.zip`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function ModsScene({ mods, projectErrors, storage, onSave, onNavigate }: {
  mods: InstalledMod[]
  projectErrors: string[]
  storage: 'loading' | 'ready' | 'error'
  onSave: (mods: InstalledMod[]) => Promise<void>
  onNavigate: (scene: Scene) => void
}) {
  const { t, locale } = useLocale()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [removeId, setRemoveId] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  async function save(next: InstalledMod[], success: string) {
    setBusy(true)
    try {
      await onSave(next)
      setMessage(success)
      return true
    } catch {
      setMessage(t('ブラウザーに保存できませんでした。'))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function importMod(file: File) {
    setBusy(true)
    try {
      const mod = await readModArchive(file)
      const { pack } = mod
      if (mods.some((mod) => mod.pack.manifest.id === pack.manifest.id)) throw new Error(t('ID「{id}」は登録済みです。', { id: pack.manifest.id }))
      await save([...mods, mod], t('「{name}」を登録しました。', { name: localize<typeof pack.manifest>(pack.manifest, locale).name }))
    } catch (error) {
      setMessage(error instanceof LocalizedError ? t(error.template, error.values) :
        error instanceof SyntaxError ? t('JSONファイルを読み込めませんでした。') :
        error instanceof Error ? error.message : t('Modを読み込めませんでした。'))
    } finally {
      setBusy(false)
    }
  }

  async function downloadExample() {
    setDownloading(true)
    try {
      const pack = makeExampleMod(ENCOUNTERS.filter(({ id }) => id === 'chapter1-battle-12' || id === 'chapter1-battle-13'))
      downloadMod(await createExampleArchive(pack), pack.manifest.id)
    } catch (error) {
      setMessage(error instanceof LocalizedError ? t(error.template, error.values) : t('サンプルを作成できませんでした。'))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="page-screen">
      <TopNav scene="mods" onNavigate={onNavigate} />
      <section className="mod-workspace" aria-labelledby="mod-title">
        <header className="encounter-heading">
          <h1 id="mod-title">{t('Mod 管理')}</h1>
          <button className="secondary" onClick={() => onNavigate('encounters')}>{t('遭遇を選ぶ')}</button>
        </header>
        <div className="mod-toolbar">
          <input ref={inputRef} type="file" accept=".zip,application/zip" hidden onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void importMod(file)
          }} />
          <button className="primary" disabled={busy || storage !== 'ready'} onClick={() => inputRef.current?.click()}>{t('Mod を読み込む')}</button>
          <button className="secondary" disabled={downloading} onClick={() => void downloadExample()}>{t('サンプルを保存')}</button>
        </div>
        <p className="mod-status" role="status">
          {storage === 'error' ? t('ブラウザーの Mod データを読み込めませんでした。') : storage === 'loading' ? t('Mod を読み込み中…') : message}
        </p>
        {projectErrors.length > 0 && <p className="mod-status" role="status">{t('読み込めなかったプロジェクト Mod')} · {projectErrors.join(' · ')}</p>}
        {([true, false] as const).map((isProject) => {
          const entries = mods.filter((mod) => Boolean(mod.project) === isProject)
          return (
            <section className="mod-source-group" key={String(isProject)}>
              <h2>{t(isProject ? 'プロジェクトの Mod' : 'インポートした Mod')}</h2>
              {storage !== 'loading' && entries.length === 0 && <p>{t('登録された Mod はありません。')}</p>}
              <ul className="mod-list">
                {entries.map(({ pack, archive, enabled }) => {
                  const manifest = localize<typeof pack.manifest>(pack.manifest, locale)
                  return (
                    <li key={pack.manifest.id}>
                      <div>
                        <strong>{manifest.name}</strong>
                        <small>{[pack.manifest.id, pack.manifest.version, pack.manifest.author].filter(Boolean).join(' · ')}</small>
                        {pack.manifest.requiresEngine && <small>{t('対応エンジン')} · {pack.manifest.requiresEngine}</small>}
                        <small>{[
                          pack.encounters.length ? t('{n}遭遇・{m}種類の敵', { n: pack.encounters.length, m: pack.enemies.length }) : '',
                          pack.cards.length ? t('{n}枚のカード', { n: pack.cards.length }) : '',
                          pack.trinkets.length ? t('{n}種類の装飾品', { n: pack.trinkets.length }) : '',
                        ].filter(Boolean).join(' · ')}</small>
                        {manifest.description && <p>{manifest.description}</p>}
                      </div>
                      {removeId === pack.manifest.id ? (
                        <span className="mod-row-actions">
                          <span>{t('この Mod の登録を解除しますか？')}</span>
                          <button className="secondary" onClick={() => setRemoveId(null)}>{t('キャンセル')}</button>
                          <button className="secondary mod-remove" disabled={busy} onClick={async () => {
                            const removed = await save(mods.filter((mod) => mod.pack.manifest.id !== pack.manifest.id),
                              t('「{name}」の登録を解除しました。', { name: manifest.name }))
                            if (removed) setRemoveId(null)
                          }}>{t('登録を解除')}</button>
                        </span>
                      ) : (
                        <span className="mod-row-actions">
                          <button className="secondary mod-toggle" role="switch" aria-checked={enabled} disabled={busy}
                            aria-label={t('{name}を有効にする', { name: manifest.name })}
                            onClick={() => save(
                              mods.map((mod) => mod.pack.manifest.id === pack.manifest.id ? { ...mod, enabled: !enabled } : mod),
                              t(enabled ? 'Mod を無効にしました。' : 'Mod を有効にしました。'),
                            )}>
                            <span className="mod-toggle-mark" aria-hidden="true" />
                            {t(enabled ? '有効' : '無効')}
                          </button>
                          <button className="secondary" onClick={() => downloadMod(archive, pack.manifest.id)}>{t('書き出す')}</button>
                          {!isProject && <button className="text-button mod-remove" disabled={busy} onClick={() => setRemoveId(pack.manifest.id)}>
                            {t('登録を解除')}
                          </button>}
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </section>
    </div>
  )
}

function EncounterScene({ encounter: selected, encounters, deckSize, onSelect, onNavigate }: {
  encounter: EncounterDefinition
  encounters: EncounterDefinition[]
  deckSize: number
  onSelect: (id: string) => void
  onNavigate: (scene: Scene) => void
}) {
  const { t } = useLocale()
  const [search, setSearch] = useState('')
  const [source, setSource] = useState('')
  const query = search.trim().toLowerCase()
  const results = encounters.filter((entry) =>
    matchesSource(entry, source) && [entry.name, entry.chapter, entry.source ?? t('原作'), ...entry.enemies.map((enemy) => enemy.name)].some((value) =>
      value.toLowerCase().includes(query),
    ),
  )
  const encounter = results.find(({ id }) => id === selected.id) ?? results[0]

  return (
    <div className="page-screen encounter-page">
      <TopNav scene="encounters" onNavigate={onNavigate} />
      <div className="encounter-workspace">
        <header className="encounter-heading">
          <h1>{t('遭遇を選択')}</h1>
          <button className="secondary loadout-link" onClick={() => onNavigate('deck')}>
            {t('デッキ編集')} <span>{t('{n}枚', { n: deckSize })}</span>
          </button>
        </header>
        <div className="encounter-layout">
          <section className="encounter-list-panel" aria-label={t('遭遇一覧')}>
            <div className="encounter-filters" role="group" aria-label={t('遭遇の絞り込み')}>
              <label className="encounter-search">
                <span aria-hidden="true">⌕</span>
                <input
                  className="search-input"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t('遭遇名・敵名で検索')}
                  aria-label={t('遭遇名・敵名で検索')}
                />
              </label>
              <SourceFilter items={encounters} value={source} onChange={setSource} />
            </div>
            <p className="encounter-list-count" role="status">{t('{n}件', { n: results.length })}</p>
            <ul className="encounter-list">
              {results.map((entry) => (
                <li key={entry.id}>
                  <button className="encounter-row" aria-pressed={entry.id === encounter?.id} onClick={() => onSelect(entry.id)}>
                    <span className="encounter-row-text">
                      <small>{entry.chapter}</small>
                      <strong title={entry.name}>{entry.name}</strong>
                      <small title={entry.source ?? t('原作')}>{entry.source ?? t('原作')}</small>
                    </span>
                    <span className="encounter-mini-roster">
                      {entry.enemies.map((enemy, index) => (
                        <span className="encounter-mini-enemy" key={`${enemy.id}-${index}`}>
                          <span className="encounter-mini-name" title={enemy.name}>{enemy.name}</span>
                          <span className="encounter-mini-stats">
                          <span>HP <b>{enemy.initialHp ?? enemy.hp}</b></span>
                            <span>Lust <b>{enemy.maxLust}</b></span>
                          </span>
                        </span>
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {!results.length && <p className="encounter-empty">{t('一致する遭遇はありません。')}</p>}
          </section>

          {encounter ? <section key={encounter.id} className="encounter-detail" aria-labelledby="encounter-name">
            <div className="encounter-art" style={{ backgroundImage: `url("${encounter.background}")` }}>
              <div className={`encounter-portraits ${encounter.enemies.length > 1 ? 'multiple' : ''}`} aria-hidden="true">
                {encounter.enemies.map((enemy, index) => <img src={enemy.image} key={`${enemy.id}-${index}`} alt="" />)}
              </div>
              <div className="encounter-art-title">
                <p>{encounter.chapter} · {encounter.source ?? t('原作')}</p>
                <h2 id="encounter-name">{encounter.name}</h2>
              </div>
            </div>
            <div className="encounter-detail-body">
              {encounter.description && <p className="encounter-description">{encounter.description}</p>}
              <h3>{t('敵の編成')}</h3>
              <ul className="encounter-roster">
                {encounter.enemies.map((enemy, index) => (
                  <li key={`${enemy.id}-${index}`}>
                    <strong>{enemy.name}</strong>
                    <span>HP <b>{enemy.initialHp ?? enemy.hp}</b></span>
                    <span>Lust <b>{enemy.maxLust}</b></span>
                  </li>
                ))}
              </ul>
            </div>
            <footer className="encounter-actions">
              <span>{deckSize ? `${t('現在のデッキ')} · ${t('{n}枚', { n: deckSize })}` : t('デッキにカードを追加してください。')}</span>
              <button className="primary" disabled={!deckSize} onClick={() => {
                onSelect(encounter.id)
                onNavigate('battle')
              }}>
                {t('戦闘を開始')} <b>→</b>
              </button>
            </footer>
          </section> : <section className="encounter-detail encounter-detail-empty" aria-label={t('遭遇の詳細')} />}
        </div>
      </div>
    </div>
  )
}

function TraitBadge({ id, stacks }: { id: string; stacks: number }) {
  const { locale } = useLocale()
  const source = traitById.get(id)
  // Godot initializes iconless traits for gameplay and portrait layers, but hides their badges.
  if (!source?.icon || stacks === 0) return null
  const { icon } = source
  const trait = localize<typeof source>(source, locale)
  const { name } = trait
  return (
    <div className="trait-badge" tabIndex={0} aria-label={`${name} ${stacks}`}>
      <span className="trait-icon" style={{
        backgroundImage: `url("${icon.src}")`,
        backgroundPosition: `-${icon.x}px -${icon.y}px`,
      }} />
      {trait.canStack && <b>{stacks}</b>}
      <span className="trait-tooltip" role="tooltip">
        <strong>{name}</strong>
        {trait.tooltip && formatTraitTooltip(id, trait.tooltip, stacks)}
      </span>
    </div>
  )
}

function ManaDigit({ value }: { value: number }) {
  return (
    <span
      aria-label={String(value)}
      className={value >= 0 && value <= 9 ? 'mana-digit atlas-digit' : 'mana-digit'}
      style={{ backgroundPositionY: `${-39 * value}px` }}
    >{value}</span>
  )
}

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV']

const INTENT_ICON_POSITION = {
  rules: '-720px 0',
  damage: '-80px 0',
  lust: '-240px 0',
  block: '-160px 0',
  buff: '-720px 0',
  escape: '0 -80px',
  stun: '-320px 0',
}

function EnemyUnit({
  enemy,
  intent,
  targeting,
  highlighted,
  showIntent,
  acting = false,
  attackPhase,
}: {
  enemy: EnemyState
  intent: ReturnType<typeof getEnemyIntent>
  targeting: boolean
  highlighted: boolean
  showIntent: boolean
  acting?: boolean
  attackPhase?: 'advance' | 'return' | null
}) {
  const { locale, t } = useLocale()
  const name = referenceEnemyName(enemy, locale)
  const layout = enemy.layout
  const flight = enemy.actionPattern === 'riflebird' ? Math.min(2, enemy.traits.soar ?? 0) : 0
  const defeated = isDefeated(enemy) || enemy.lust >= enemy.maxLust
  return (
    <div
      className={`enemy-unit intent-${intent.kind} ${defeated ? 'defeated' : ''} ${targeting ? 'targetable' : ''} ${highlighted ? 'highlighted' : ''} ${acting ? 'acting' : ''}`}
      data-attack-phase={attackPhase ?? undefined}
      style={{
        left: `${enemy.position * 100}%`,
        top: layout?.centerY,
        width: layout?.width,
        height: layout?.height,
        '--sprite-scale': (layout?.spriteScale ?? .7) * (1 - flight * .1),
        '--sprite-x': `${(layout?.spriteX ?? 0) - flight * 50}px`,
        '--sprite-y': `${(layout?.spriteY ?? 0) - flight * 50}px`,
        '--intent-x': `${layout?.intentX ?? 0}px`,
        '--stats-x': `${layout?.statsX ?? 0}px`,
        '--intent-y': `${layout ? layout.intentY - layout.centerY + layout.height / 2 : 0}px`,
        '--stats-y': `${layout ? layout.statsY - layout.centerY + layout.height / 2 : 520}px`,
      } as React.CSSProperties}
      data-enemy-id={enemy.instanceId}
      aria-hidden={defeated || undefined}
    >
      {showIntent && <div className={`intent intent-${intent.kind}`} aria-label={t(intent.label)}>
        <span className="intent-icon" style={{ backgroundPosition:
          intent.kind !== 'stun' && intent.intentIcon ? intent.intentIcon :
          intent.kind === 'damage' && intent.selfBlock ? '-80px -80px' :
          intent.kind === 'block' && intent.selfTrait ? '-480px -80px' :
          intent.kind === 'damage' && intent.playerTrait ? '-400px 0' : INTENT_ICON_POSITION[intent.kind] }} />
        {intent.kind !== 'stun' && intent.kind !== 'escape' && intent.kind !== 'buff' && intent.kind !== 'rules' &&
          !(intent.kind === 'lust' && intent.pureLust) && <b>{intent.value}{intent.kind === 'damage' && (intent.hits ?? 1) > 1 ? ` ×${intent.hits}` : ''}</b>}
      </div>}
      <img className={`enemy-sprite${layout?.fitSprite ? ' enemy-sprite-fit' : ''}`} src={enemy.image} alt={name} draggable={false} />
      <div className="enemy-stats">
        <strong>{name}</strong>
        <div className="enemy-lust-ring">
          <img className="enemy-lust-progress" src="/assets/game/arts/ui/enemy_lust_progress.png" alt="" style={{ clipPath: `inset(${100 - enemy.lust / enemy.maxLust * 100}% 0 0 0)` }} />
          <img className="enemy-lust-top" src="/assets/game/arts/ui/enemy_lust_top.png" alt="" />
          <span>{enemy.lust}</span>
        </div>
        <div className="enemy-health-row">
          <img src="/assets/game/arts/ui/icon/icon_health.png" alt="" />
          <span>{enemy.hp}</span>
          {enemy.block > 0 && <><img className="enemy-block-icon" src="/assets/game/arts/ui/icon/icon_block.png" alt="" /><span>{enemy.block}</span></>}
        </div>
        <div className="trait-row">
          {Object.entries(enemy.traits).map(([id, stacks]) => <TraitBadge key={id} id={id} stacks={stacks} />)}
        </div>
      </div>
    </div>
  )
}

const SISTER_PORTRAIT_ROOT = `${import.meta.env.BASE_URL}assets/game/characters/sister/`

const BATTLE_WIDTH = 1920
const BATTLE_HEIGHT = 1080

type CardDrag = {
  cardId: string
  pointerId: number
  startX: number
  startY: number
  x: number
  y: number
  targetId?: string
}

type CardMotion = { card: CardInstance; cost: number; x: number; y: number }
type CardExitMotion = CardMotion & { id: number; selfDestructDelay?: number; fromSelection?: boolean }
const PILE_ADDITION_REVEAL_MS = 400
const PILE_ADDITION_STAGGER_MS = 100
const PILE_ADDITION_FLIGHT_MS = 200

function PileAdditionAnimation({ addition }: { addition: PileAddition }) {
  const spacing = Math.min(295, 1450 / Math.max(1, addition.cards.length - 1))
  return (
    <div className="pile-addition-animation" aria-hidden="true">
      {addition.cards.map((card, index) => (
        <div key={card.uid} className="pile-addition-card" style={{
          '--preview-x': `${960 + (index - (addition.cards.length - 1) / 2) * spacing}px`,
          '--pile-x': addition.pile === 'drawPile' ? '-50px' : '2300px',
          '--flight-delay': `${PILE_ADDITION_REVEAL_MS + index * PILE_ADDITION_STAGGER_MS}ms`,
          '--flight-duration': `${PILE_ADDITION_FLIGHT_MS}ms`,
        } as React.CSSProperties}>
          <CardVisual card={card} />
        </div>
      ))}
    </div>
  )
}

const EXHAUST_SPARKS = [
  [-144, -142, -45, -42], [84, -226, 32, -46], [155, -121, 48, -20],
  [-152, 53, -52, -18], [102, 117, 39, 15], [-84, 198, -30, 43],
  [42, -156, 18, -54], [168, 144, 45, 24], [-126, -55, -49, -24],
  [23, 221, 18, 36], [129, -44, 43, -29], [-43, 97, -37, 13],
]

function CardExit({ motion, onEnd }: { motion: CardExitMotion; onEnd: () => void }) {
  const selfDestruct = motion.selfDestructDelay !== undefined
  const exhaust = !motion.fromSelection && (selfDestruct || motion.card.exhaust)
  return (
    <div
      className={`card-exit ${exhaust ? 'exhausted' : 'discarded'}${selfDestruct ? ' hand-exhaust' : ''}${motion.fromSelection ? ' selected-discard' : ''}`}
      style={{
        '--exit-x': `${motion.x}px`,
        '--exit-y': `${motion.y}px`,
        '--exit-delay': `${motion.selfDestructDelay ?? 0}ms`,
      } as React.CSSProperties}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) onEnd()
      }}
      aria-hidden="true"
    >
      <CardVisual card={{ ...motion.card, cost: motion.cost }} />
      {exhaust && (
        <div className="exhaust-flash">
          {EXHAUST_SPARKS.map(([x, y, driftX, driftY], index) => (
            <i key={index} style={{
              '--spark-x': `${x}px`, '--spark-y': `${y}px`,
              '--drift-x': `${driftX}px`, '--drift-y': `${driftY}px`,
              '--spark-delay': `${index % 4 * 35}ms`,
            } as React.CSSProperties} />
          ))}
        </div>
      )}
    </div>
  )
}

function BattleCardChoice({ choice, onConfirm }: {
  choice: Exclude<CardChoice, { kind: 'discard' }>
  onConfirm: (ids: string[]) => void
}) {
  const { t } = useLocale()
  const [selected, setSelected] = useState<string[]>([])
  const title = t(choice.kind === 'free' ? 'コストを0にするカードを選択' : '手札に加えるカードを選択')

  return (
    <div className="pile-overlay">
      <section
        className="battle-card-choice"
        role="dialog"
        aria-modal="true"
        aria-labelledby="battle-card-choice-title"
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return
          const controls = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')
          const first = controls[0]
          const last = controls[controls.length - 1]
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last?.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first?.focus()
          }
        }}
      >
        <header>
          <h2 id="battle-card-choice-title">{title}</h2>
          <span>{selected.length} / {choice.count}</span>
        </header>
        <div className="pile-gallery">
          {choice.candidates.map((card, index) => {
            const checked = selected.includes(card.uid)
            return (
              <button
                key={card.uid}
                type="button"
                autoFocus={index === 0}
                aria-label={card.name}
                aria-pressed={checked}
                disabled={!checked && selected.length >= choice.count}
                onClick={() => setSelected((current) => checked
                  ? current.filter((id) => id !== card.uid)
                  : [...current, card.uid])}
              >
                <CardVisual card={card} />
              </button>
            )
          })}
        </div>
        <button className="primary" disabled={selected.length !== choice.count} onClick={() => onConfirm(selected)}>{t('確定')}</button>
      </section>
    </div>
  )
}

function BattleScene({ deck, encounter, trinkets, modTrinkets, playerSetup, onNavigate }: {
  deck: CardInstance[]
  encounter: EncounterDefinition
  trinkets: TrinketId[]
  modTrinkets: ModTrinketDefinition[]
  playerSetup: PlayerSetup
  onNavigate: (scene: Scene) => void
}) {
  const { locale, t } = useLocale()
  const [battle, setBattle] = useState<BattleState>(() => createBattle(deck, encounter, Math.random, trinkets, modTrinkets, locale, playerSetup))
  const [pileView, setPileView] = useState<PileView | null>(null)
  const [dragging, setDragging] = useState<CardDrag | null>(null)
  const [discardSelection, setDiscardSelection] = useState<string[]>([])
  const discardChoice = battle.choice?.kind === 'discard' ? battle.choice : undefined
  const selectionPositions = useRef(new Map<string, DOMRect>())
  const dragRef = useRef<CardDrag | null>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const presentedDraws = useRef(new Map<string, number>())
  const turnTimer = useRef<number | undefined>(undefined)
  const resumeTurn = useRef<(() => void) | null>(null)
  const resumeAfterPileAddition = useRef<(() => void) | null>(null)
  const playingPileAddition = useRef(false)
  const [presentedPileAddition, setPresentedPileAddition] = useState(0)
  const pileAddition = battle.pileAdditions?.find(({ id }) => id > presentedPileAddition)
  const dialogueCursor = useRef(0)
  const [readDialogue, setReadDialogue] = useState(0)
  const dialogue = battle.dialogue?.find(({ id }) => id > readDialogue)
  const lastDialogueId = battle.dialogue?.at(-1)?.id ?? 0
  const dialogueButton = useRef<HTMLButtonElement>(null)
  const dialogueOpen = Boolean(dialogue)
  const [resolving, setResolving] = useState(false)
  const [actingEnemyId, setActingEnemyId] = useState<string | null>(null)
  const [attackPhase, setAttackPhase] = useState<'advance' | 'return' | null>(null)
  const [castingCard, setCastingCard] = useState<{ card: CardDefinition; id: number } | null>(null)
  const [cardExits, setCardExits] = useState<CardExitMotion[]>([])
  const cardExitId = useRef(0)
  const [handDiscards, setHandDiscards] = useState<Array<CardMotion & { delay: number }>>([])
  const [scale, setScale] = useState(1)
  const [damageNumbers, setDamageNumbers] = useState<Array<{
    id: number; amount: number; x: number; y: number; drift: number; delay: number
  }>>([])
  const damageId = useRef(0)
  const playSound = useBattleSounds()
  const previousEnemies = useRef(battle.enemies)

  useLayoutEffect(() => {
    if (!discardChoice || !selectionPositions.current.size || !stage.current) return
    const previous = selectionPositions.current
    selectionPositions.current = new Map()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const element of stage.current.querySelectorAll<HTMLButtonElement>('.hand-card[data-card-id]')) {
      const before = previous.get(element.dataset.cardId ?? '')
      if (!before) continue
      element.getAnimations().find(({ id }) => id === 'discard-selection')?.cancel()
      const after = element.getBoundingClientRect()
      const x = (before.left + before.width / 2 - after.left - after.width / 2) / scale
      const y = (before.top + before.height / 2 - after.top - after.height / 2) / scale
      if (x || y) {
        const animation = element.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }],
          { duration: 200, easing: 'cubic-bezier(.1, .55, .22, 1)' })
        animation.id = 'discard-selection'
      }
    }
  }, [discardChoice, discardSelection, scale])

  useEffect(() => {
    if (discardChoice && !dialogueOpen) {
      stage.current?.querySelector<HTMLElement>('.discard-chooser.active')?.focus({ preventScroll: true })
    }
  }, [discardChoice, dialogueOpen])

  useLayoutEffect(() => {
    playingPileAddition.current = Boolean(pileAddition)
  }, [pileAddition])

  useEffect(() => {
    if (!pileAddition) {
      const resume = resumeAfterPileAddition.current
      resumeAfterPileAddition.current = null
      resume?.()
      return
    }
    if (dialogueOpen) return
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0
      : PILE_ADDITION_REVEAL_MS + (pileAddition.cards.length - 1) * PILE_ADDITION_STAGGER_MS + PILE_ADDITION_FLIGHT_MS
    const timer = window.setTimeout(() => setPresentedPileAddition(pileAddition.id), duration)
    return () => window.clearTimeout(timer)
  }, [pileAddition, dialogueOpen])

  useLayoutEffect(() => {
    const board = stage.current
    if (!board || dialogueOpen || pileAddition) return

    const incoming = new Set(battle.hand.filter((card) =>
      card.drawCount && presentedDraws.current.get(card.uid) !== card.drawCount,
    ).map((card) => card.uid))
    presentedDraws.current = new Map(battle.hand.map((card) => [card.uid, card.drawCount ?? 0]))
    if (!incoming.size || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const origin = board.querySelector('.draw-button')?.getBoundingClientRect()
    const stageScale = board.getBoundingClientRect().width / BATTLE_WIDTH
    if (!origin || !stageScale) return
    let drawIndex = 0
    for (const element of board.querySelectorAll<HTMLButtonElement>('.hand-card[data-card-id]')) {
      if (!incoming.has(element.dataset.cardId ?? '')) continue
      element.getAnimations().find((animation) => animation.id === 'card-draw')?.cancel()
      const destination = element.getBoundingClientRect()
      const x = (origin.left + origin.width / 2 - destination.left - destination.width / 2) / stageScale
      const y = (origin.top + origin.height / 2 - destination.top - destination.height / 2) / stageScale
      const animation = element.animate([
        { transform: `translate(${x}px, ${y}px) rotate(-18deg) scale(.24)`, opacity: 0, pointerEvents: 'none', easing: 'cubic-bezier(.1, .55, .22, 1)' },
        { offset: .16, opacity: 1 },
        { transform: getComputedStyle(element).transform, opacity: 1, pointerEvents: 'none' },
      ], { duration: 200, delay: drawIndex++ * 90, fill: 'backwards' })
      animation.id = 'card-draw'
    }
  }, [battle.hand, dialogueOpen, pileAddition])

  useEffect(() => {
    if (dialogueOpen) dialogueButton.current?.focus({ preventScroll: true })
  }, [dialogueOpen])

  const closeDialogueLine = (id: number) => {
    dialogueCursor.current = id
    setReadDialogue(id)
    if (id >= lastDialogueId) {
      const resume = resumeTurn.current
      resumeTurn.current = null
      resume?.()
    }
  }

  useEffect(() => {
    if (battle.enemies.some((enemy, index) =>
      enemy.hp <= 0 && previousEnemies.current[index]?.hp > 0 && previousEnemies.current[index].traits.bat_scream,
    )) playSound('/assets/game/music src/monster sfx/bat_scream.ogg')
    previousEnemies.current = battle.enemies
  }, [battle.enemies, playSound])


  useEffect(() => {
    const element = viewport.current
    if (!element) return
    const fit = () => setScale(Math.min(element.clientWidth / BATTLE_WIDTH, element.clientHeight / BATTLE_HEIGHT))
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => {
      observer.disconnect()
      window.clearTimeout(turnTimer.current)
      resumeTurn.current = null
      resumeAfterPileAddition.current = null
    }
  }, [])

  const showDamage = (hits: DamageHit[]) => {
    if (!hits.length) return
    const counts = new Map<string, number>()
    const numbers = hits.map(({ target, amount }) => {
      const key = target.kind === 'player' ? 'player' : target.enemy.instanceId
      const index = counts.get(key) ?? 0
      counts.set(key, index + 1)
      return {
        id: damageId.current++,
        amount,
        x: target.kind === 'player' ? 1500 : target.enemy.position * BATTLE_WIDTH,
        y: target.kind === 'player' ? 470 : target.enemy.layout?.centerY ?? 500,
        drift: (Math.random() * 2 - 1) * 100,
        delay: index * 160,
      }
    })
    setDamageNumbers((current) => [...current, ...numbers])
  }

  const cancelDrag = () => {
    dragRef.current = null
    setDragging(null)
  }

  const cancelCard = () => {
    if (!dragRef.current) return
    playSound(BATTLE_AUDIO.card_cancel)
    cancelDrag()
  }

  const openPile = (pile: PileView) => {
    playSound(BATTLE_AUDIO.ui_button_click)
    setPileView(pile)
  }

  const closePile = () => {
    if (!pileView) return
    playSound(BATTLE_AUDIO.ui_cancel)
    setPileView(null)
  }

  const hoverButton = () => playSound(BATTLE_AUDIO.ui_button_hover)

  const playChantSounds = (spell: CardDefinition, alreadyPlayed?: CardDefinition['sound']) => {
    if (spell.sound !== alreadyPlayed) playSound(spell.sound)
    playSound(BATTLE_AUDIO.exhaust, 200)
  }

  const position = (event: React.PointerEvent) => {
    const bounds = stage.current!.getBoundingClientRect()
    return {
      x: (event.clientX - bounds.left) / scale,
      y: (event.clientY - bounds.top) / scale,
    }
  }

  const canPlay = (card: CardInstance) => !resolving && canPlayCard(card, battle)

  const selectDiscard = (uid: string) => {
    if (!discardChoice?.candidates.some((card) => card.uid === uid) || !stage.current) return
    selectionPositions.current = new Map(
      [...stage.current.querySelectorAll<HTMLElement>('.hand-card[data-card-id]')]
        .map((element) => [element.dataset.cardId ?? '', element.getBoundingClientRect()]),
    )
    const limit = discardChoice.count
    setDiscardSelection((current) => current.includes(uid)
      ? current.filter((id) => id !== uid) : [...current, uid].slice(-limit))
  }

  const confirmCardChoice = (ids: string[]) => {
    const hits: DamageHit[] = []
    const next = chooseBattleCards(battle, ids, Math.random, (hit) => hits.push(hit))
    if (next === battle) return
    if (discardChoice && stage.current) {
      const bounds = stage.current.getBoundingClientRect()
      const exits = [...stage.current.querySelectorAll<HTMLElement>('.hand-card.discard-selected')].flatMap((element) => {
        const card = discardChoice.candidates.find(({ uid }) => element.dataset.cardId === uid && ids.includes(uid))
        if (!card) return []
        const position = element.getBoundingClientRect()
        return [{
          id: cardExitId.current++, card, cost: getCardCost(card, battle), fromSelection: true,
          x: (position.left + position.width / 2 - bounds.left) / scale,
          y: (position.top + position.height / 2 - bounds.top) / scale,
        }]
      })
      setCardExits((current) => [...current, ...exits])
    }
    setDiscardSelection([])
    setBattle(next)
    showDamage(hits)
  }

  const beginCardDrag = (event: React.PointerEvent<HTMLButtonElement>, card: CardInstance) => {
    if (event.button !== 0 || dragRef.current || !canPlay(card)) return
    playSound(BATTLE_AUDIO.card_pick)
    event.currentTarget.setPointerCapture(event.pointerId)
    const { x, y } = position(event)
    dragRef.current = { cardId: card.uid, pointerId: event.pointerId, startX: x, startY: y, x, y }
  }

  const moveCard = (event: React.PointerEvent) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const { x, y } = position(event)
    if (!dragging && Math.hypot(x - drag.startX, y - drag.startY) < 8) return
    const card = battle.hand.find((item) => item.uid === drag.cardId)
    if (card?.target === 'enemy' && y > 1020 && dragging) {
      cancelCard()
      return
    }
    const targetId = card?.target === 'enemy'
      ? document.elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('.enemy-unit:not(.defeated)')?.dataset.enemyId
      : undefined
    setDragging({ ...drag, x, y, targetId })
  }

  const releaseCard = (event: React.PointerEvent) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId || event.button !== 0) return
    cancelDrag()
    const card = battle.hand.find((item) => item.uid === drag.cardId)
    if (!card || !canPlay(card) || Math.hypot(position(event).x - drag.startX, position(event).y - drag.startY) < 8) return

    const aimingAtEnemy = card.target === 'enemy'
    const { x, y } = position(event)
    const targetId = aimingAtEnemy
      ? document.elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('.enemy-unit:not(.defeated)')?.dataset.enemyId
      : undefined
    if (aimingAtEnemy ? !targetId : y > 800) {
      playSound(BATTLE_AUDIO.card_cancel)
      return
    }
    const hits: DamageHit[] = []
    const instantChants: CardDefinition[] = []
    const next = playCard(battle, card.uid, targetId, Math.random, (hit) => hits.push(hit), (spell) => instantChants.push(spell))
    if (next === battle) return
    const exit = {
      id: cardExitId.current++,
      card: { ...card, detail: getBattleCardDetail(card, battle, battle.enemies.find((enemy) => enemy.instanceId === targetId)) },
      cost: getCardCost(card, battle),
      x: aimingAtEnemy ? 960 : x,
      y: aimingAtEnemy ? 875 : y,
    }
    setBattle(next)
    setCardExits((current) => [...current, exit])
    showDamage(hits)
    const target = battle.enemies.find((enemy) => enemy.instanceId === targetId)
    const condition = card.effect.condition
    const sound = condition && target?.traits[condition] ? card.conditionSound ?? card.sound : card.sound
    if (card.exhaust) playSound(BATTLE_AUDIO.exhaust, 460)
    playSound(sound)
    instantChants.forEach((spell) => playChantSounds(spell, sound))
  }

  const draggedCard = battle.hand.find((card) => card.uid === dragging?.cardId)
  const aimedEnemy = battle.enemies.find((enemy) => enemy.instanceId === dragging?.targetId)
  const aiming = draggedCard?.target === 'enemy'

  const resolveTurn = () => {
    if (battle.status !== 'active' || resolving || battle.choice || dragRef.current || dialogueOpen || pileAddition) return
    playSound(BATTLE_AUDIO.ui_button_click)
    const stageBounds = stage.current!.getBoundingClientRect()
    const cardsById = new Map(battle.hand.map((card) => [card.uid, card]))
    const handExits = [...stage.current!.querySelectorAll<HTMLElement>('.hand-card[data-card-id]')]
      .reverse()
      .flatMap((element) => {
        const card = cardsById.get(element.dataset.cardId ?? '')
        if (!card || card.retain) return []
        const bounds = element.getBoundingClientRect()
        return [{
          card, cost: getCardCost(card, battle),
          x: (bounds.left + bounds.width / 2 - stageBounds.left) / scale,
          y: (bounds.top + bounds.height / 2 - stageBounds.top) / scale,
        }]
      }).map((motion, index) => ({ ...motion, delay: index * 90 }))
    const selfDestructs = handExits.filter(({ card }) => card.selfDestruct).map(({ delay, ...motion }) => ({
      ...motion, id: cardExitId.current++, selfDestructDelay: delay,
    }))
    if (selfDestructs.length) {
      setCardExits((current) => [...current, ...selfDestructs])
      selfDestructs.forEach(({ selfDestructDelay }) => playSound(BATTLE_AUDIO.exhaust, selfDestructDelay))
    }
    setHandDiscards(handExits.filter(({ card }) => !card.selfDestruct))
    setResolving(true)
    const steps = endTurnSteps(battle)
    let latestDialogueId = lastDialogueId
    const advance = () => {
      if (latestDialogueId > dialogueCursor.current) {
        resumeTurn.current = advance
        return
      }
      if (playingPileAddition.current) {
        resumeAfterPileAddition.current = advance
        return
      }
      const step = steps.next()
      if (step.done) {
        setBattle(step.value)
        setActingEnemyId(null)
        setAttackPhase(null)
        setCastingCard(null)
        setHandDiscards([])
        setResolving(false)
        return
      }
      const { enemy, strike, chant, state, hits } = step.value
      latestDialogueId = state.dialogue?.at(-1)?.id ?? 0
      setActingEnemyId(enemy?.instanceId ?? null)
      if (chant) {
        setBattle(chant.before)
        setCastingCard({ card: chant.card, id: cardExitId.current++ })
        turnTimer.current = window.setTimeout(() => {
          setBattle(state)
          showDamage(hits)
          playChantSounds(chant.card)
          turnTimer.current = window.setTimeout(() => {
            setCastingCard(null)
            advance()
          }, 400)
        }, 200)
        return
      }
      if (!enemy) {
        setAttackPhase(null)
        setBattle(state)
        showDamage(hits)
        turnTimer.current = window.setTimeout(advance, handExits.length ? 400 + handExits.at(-1)!.delay : 200)
        return
      }
      if (strike) {
        const windupSound = enemy.intent.soundAtWindup ||
          ((enemy.intent.hits ?? 1) > 1 && !enemy.intent.soundEachHit)
        const impact = () => {
          if (enemy.intent.soundEachHit || (strike.first && !windupSound)) playSound(enemy.intent.sound)
          playSound(strike.fullyBlocked ? BATTLE_AUDIO.blockedAttack : BATTLE_AUDIO.blockBreak)
          setBattle(state)
          showDamage(hits)
          turnTimer.current = window.setTimeout(advance, strike.intervalMs)
        }
        if (strike.first) {
          setAttackPhase('advance')
          if (windupSound) playSound(enemy.intent.sound, 200)
          turnTimer.current = window.setTimeout(impact, 400)
        } else impact()
        return
      }
      if (enemy.intent.kind === 'damage') {
        setBattle(state)
        showDamage(hits)
        setAttackPhase('return')
        turnTimer.current = window.setTimeout(advance, 650)
        return
      }
      setAttackPhase(null)
      if (enemy.intent.soundAtWindup) playSound(enemy.intent.sound, 200)
      turnTimer.current = window.setTimeout(() => {
        if (!enemy.intent.soundAtWindup) playSound(enemy.intent.sound)
        setBattle(state)
        showDamage(hits)
        turnTimer.current = window.setTimeout(advance, 360)
      }, 200)
    }
    advance()
  }

  const reset = () => {
    setDiscardSelection([])
    selectionPositions.current.clear()
    setCardExits([])
    setDamageNumbers([])
    setPresentedPileAddition(0)
    presentedDraws.current.clear()
    dialogueCursor.current = 0
    setReadDialogue(0)
    setBattle(createBattle(deck, encounter, Math.random, trinkets, modTrinkets, locale, playerSetup))
  }

  const piles = {
    drawPile: [...battle.drawPile].sort((a, b) => a.id.localeCompare(b.id)),
    discardPile: battle.discardPile,
    chanting: battle.chanting.map(({ card }) => card),
  }
  return (
    <div className="battle-viewport" ref={viewport}>
    <div
      className="battle-screen"
      ref={stage}
      style={{ transform: `translate(-50%, -50%) scale(${scale})` }}
      onPointerMove={moveCard}
      onPointerUp={releaseCard}
      onPointerCancel={cancelDrag}
      onLostPointerCapture={cancelDrag}
      onContextMenu={(event) => { event.preventDefault(); cancelCard() }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          cancelCard()
          closePile()
        }
      }}
    >
      <div className="battle-content" inert={dialogueOpen}>
      <button className="battle-back" onClick={() => onNavigate('encounters')}>{t('‹ 遭遇')}</button>
      <div className="battle-background" style={{ backgroundImage: `url("${encounter.background}")` }} />
      <header className="battle-header">
        <div className="player-stats">
          <div className="player-panel-backdrop" />
          <div className="player-hp">
            <img src="/assets/game/arts/ui/icon/icon_health.png" alt="" />
            <span>{battle.player.hp}</span><small>/{battle.player.maxHp}</small>
            <div className="player-hp-track"><img src="/assets/game/arts/ui/character_hp_progress.png" alt="" style={{ clipPath: `inset(0 0 0 ${100 - battle.player.hp / battle.player.maxHp * 100}%)` }} /></div>
          </div>
          <div className="player-lust-ring">
            <img src="/assets/game/arts/ui/character_lust_progress.png" alt="" style={{ clipPath: `inset(${100 - battle.player.lust / battle.player.maxLust * 100}% 0 0 0)` }} />
            <img className="lust-top" src="/assets/game/arts/ui/character_lust_top.png" alt="" />
            <b>{battle.player.lust}</b>
          </div>
          <span className="outfit-integrity" title={t('衣装の完全度')}>{ROMAN_NUMERALS[battle.player.integrity]}</span>
          <span className="outfit-lust-state" title={t('淫欲状態')}>{ROMAN_NUMERALS[3 - battle.player.integrity]}</span>
          {battle.player.block > 0 && <div className="block-value"><img src="/assets/game/arts/ui/icon/icon_block.png" alt="" />{battle.player.block}</div>}
          <div className="player-traits">
            {Object.entries(battle.player.traits).map(([id, stacks]) => <TraitBadge key={id} id={id} stacks={stacks} />)}
          </div>
          {battle.trinkets?.length ? (
            <ul className="battle-trinkets" aria-label={t('装備中の装飾品')}>
              {battle.trinkets.map((id) => {
                const trinket = TRINKETS.map((item) => localizeReferenceTrinket(item, locale)).find((entry) => entry.id === id)
                  ?? modTrinkets.find((entry) => entry.id === id)
                if (!trinket) return null
                return (
                  <li className="battle-trinket" key={id}>
                    {trinket.icon ? <img src={trinket.icon} alt="" /> : <span className="battle-trinket-placeholder" aria-hidden="true">◇</span>}
                    <span className="battle-trinket-target" tabIndex={0}
                      aria-label={trinket.name} aria-describedby={`battle-trinket-${id}`} />
                    <span className="trait-tooltip" role="tooltip" id={`battle-trinket-${id}`}>
                      <strong>{trinket.name}</strong>
                      {trinket.description}
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : null}
        </div>
      </header>

      <section className="enemy-field">
        {battle.enemies.map((enemy) => (
          <EnemyUnit
            key={enemy.instanceId}
            enemy={enemy}
            intent={getEnemyIntent(enemy, battle.player)}
            showIntent={!trinkets.includes('blindfold')}
            targeting={aiming}
            highlighted={dragging?.targetId === enemy.instanceId}
            acting={actingEnemyId === enemy.instanceId}
            attackPhase={actingEnemyId === enemy.instanceId ? attackPhase : null}
          />
        ))}
      </section>

      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcSet={SISTER_PORTRAIT_ROOT + 'sister-idle-still.webp'} />
        <img className="sister-portrait" src={SISTER_PORTRAIT_ROOT + 'sister-idle.webp'} alt="" draggable={false} />
      </picture>

      <div className="battle-feedback" role="status" title={
        battle.log.kind === 'played' ? t('{name} を使用した。', { name: battle.log.name })
          : battle.log.kind === 'turn' ? t('ターン{n}。敵の行動が完了した。', { n: battle.log.turn })
            : t('戦闘開始。')
      }>{t('ターン {n}', { n: battle.turn })}</div>
      <div className="mana-panel">
        <img className="mana-backplate" src="/assets/game/arts/ui/button_end_turn_panel_2.png" alt="" />
        <img className="mana-left" src="/assets/game/arts/ui/mana_panel_left.png" alt="" />
        <span className="mana-max"><ManaDigit value={battle.player.maxMana} /></span>
        <span className="mana-current"><ManaDigit value={battle.player.mana} /></span>
        {battle.player.polarity !== 0 && (
          <span
            key={battle.player.polarity}
            className={`polarity-readout ${battle.player.polarity === 1 ? 'astral' : 'umbral'}`}
            role="img"
            aria-label={`${localize<{ name: string }>(battle.player.polarity === 1 ? CARD_TOOLTIP_KEYWORDS.astral : CARD_TOOLTIP_KEYWORDS.umbral, locale).name} ${battle.player.polarityStacks}`}
          >
            <ManaDigit value={battle.player.polarityStacks} />
          </span>
        )}
      </div>
      {castingCard && (
        <div key={castingCard.id} className="chant-resolution" aria-label={t('詠唱成功：{name}', { name: castingCard.card.name })}>
          <CardVisual card={castingCard.card} />
        </div>
      )}
      {PILE_VIEWS.map((pile) => (
        <PileButton key={pile} pile={pile} count={piles[pile].length} onOpen={openPile} onHover={hoverButton} />
      ))}
      <div className={`discard-chooser${discardChoice ? ' active' : ''}`}
        role={discardChoice ? 'dialog' : undefined} aria-modal={discardChoice ? true : undefined}
        aria-label={discardChoice ? t('捨てるカードを選択') : undefined} tabIndex={discardChoice ? -1 : undefined}
        onKeyDown={(event) => {
          if (!discardChoice || event.key !== 'Tab') return
          const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')
          const first = buttons[0]
          const last = buttons[buttons.length - 1]
          const focused = document.activeElement
          if (event.shiftKey && (focused === first || focused === event.currentTarget)) {
            event.preventDefault()
            last?.focus({ preventScroll: true })
          } else if (!event.shiftKey && focused === last) {
            event.preventDefault()
            first?.focus({ preventScroll: true })
          }
        }}>
      <section className={`hand ${dragging ? 'hand-dragging' : ''}`} aria-label={t('手札')}>
        {battle.hand.map((card, index) => {
          const selectedIndex = discardSelection.indexOf(card.uid)
          const selected = Boolean(discardChoice && selectedIndex !== -1)
          const skipped = battle.hand.slice(0, index).filter(({ uid }) => discardSelection.includes(uid)).length
          const offset = index - skipped - (battle.hand.length - discardSelection.length - 1) / 2
          const tooltips = getHandCardTooltips(card, locale)
          const tooltipId = tooltips.length ? `hand-card-tooltip-${card.uid}` : undefined
          return (
            <button
              className={`hand-card ${discardChoice || canPlay(card) ? 'playable' : ''} ${selected ? 'discard-selected' : ''} ${dragging?.cardId === card.uid ? 'held' : ''}`}
              key={card.uid}
              type="button"
              data-card-id={card.uid}
              aria-pressed={discardChoice ? selected : undefined}
              aria-label={discardChoice ? card.name : undefined}
              aria-describedby={tooltipId}
              disabled={discardChoice ? !discardChoice.candidates.some(({ uid }) => uid === card.uid) : undefined}
              style={{
                '--selected-x': `${(selectedIndex - (discardSelection.length - 1) / 2) * 295}px`,
                '--fan-angle': `${offset * 5}deg`,
                '--fan-drop': `${Math.abs(offset) ** 1.5 * 11}px`,
                zIndex: index,
              } as React.CSSProperties}
              onPointerDown={discardChoice ? undefined : (event) => beginCardDrag(event, card)}
              onClick={discardChoice ? () => selectDiscard(card.uid) : undefined}
            >
              <CardVisual card={{ ...card, cost: getCardCost(card, battle), detail: getBattleCardDetail(card, battle) }} showDescription={false} />
              {tooltipId && (
                <span className={`hand-tooltip-anchor ${offset > 2 ? 'hand-tooltip-left' : ''}`}>
                  <span className="hand-card-tooltip" id={tooltipId} role="tooltip">
                    {tooltips.map(({ key, name, tooltip }) => (
                      <span className="hand-tooltip-item" key={key}>
                        <strong>{name}</strong>
                        <span>{tooltip}</span>
                      </span>
                    ))}
                  </span>
                </span>
              )}
            </button>
          )
        })}
      </section>
      {discardChoice && (
        <button className="discard-confirm" type="button" disabled={discardSelection.length !== discardChoice.count}
          onClick={() => confirmCardChoice(discardSelection)}>{t('確定')}</button>
      )}
      </div>
      {dragging && draggedCard && (
        <>
          {aiming && (
            <svg className="target-line" viewBox="0 0 1920 1080" aria-hidden="true">
              <path d={`M 960 875 Q ${(960 + dragging.x) / 2} ${Math.min(685, dragging.y + 120)} ${dragging.x} ${dragging.y}`} />
              <circle cx={dragging.x} cy={dragging.y} r="10" />
            </svg>
          )}
          <div className="drag-preview" style={{ left: aiming ? 960 : dragging.x, top: aiming ? 875 : dragging.y }}>
            <CardVisual card={{ ...draggedCard, cost: getCardCost(draggedCard, battle), detail: getBattleCardDetail(draggedCard, battle, aimedEnemy) }} />
          </div>
        </>
      )}
      {cardExits.map((motion) => (
        <CardExit
          key={motion.id}
          motion={motion}
          onEnd={() => setCardExits((current) => current.filter((exit) => exit.id !== motion.id))}
        />
      ))}
      {handDiscards.map(({ card, cost, x, y, delay }) => (
        <div
          key={card.uid}
          className="hand-discard"
          style={{ '--exit-x': `${x}px`, '--exit-y': `${y}px`, animationDelay: `${delay}ms` } as React.CSSProperties}
          aria-hidden="true"
        >
          <CardVisual card={{ ...card, cost }} />
        </div>
      ))}
      <div className="end-turn-panel">
        <img className="end-turn-backplate" src="/assets/game/arts/ui/button_end_turn_panel_2.png" alt="" />
        <img className="end-turn-right" src="/assets/game/arts/ui/button_end_turn_right.png" alt="" />
        <img className="end-turn-chevron" src="/assets/game/arts/ui/button_end_turn_move.png" alt="" />
        <button
          className="end-turn"
          onPointerEnter={() => { if (!resolving && !dragging) hoverButton() }}
          onClick={resolveTurn}
          disabled={battle.status !== 'active' || resolving || Boolean(dragging) || Boolean(battle.choice) || Boolean(pileAddition)}
          aria-label={t('ターン終了')}
          title={t('ターン終了')}
        />
      </div>

      {pileView && <PileInspector active={pileView} piles={piles} onChange={openPile} onClose={closePile} />}
      {battle.choice && battle.choice.kind !== 'discard' && (
        <BattleCardChoice choice={battle.choice} onConfirm={confirmCardChoice} />
      )}

      {damageNumbers.map(({ id, amount, x, y, drift, delay }) => (
        <span
          key={id}
          className="damage-number"
          style={{ left: x, top: y, '--damage-drift': `${drift}px`, animationDelay: `${delay}ms` } as React.CSSProperties}
          onAnimationEnd={() => setDamageNumbers((current) => current.filter((number) => number.id !== id))}
        >{amount}</span>
      ))}

      {pileAddition && !dialogueOpen && <PileAdditionAnimation key={pileAddition.id} addition={pileAddition} />}
      {battle.status !== 'active' && !castingCard && !pileAddition && (
        <div className={`battle-over ${cardExits.length || damageNumbers.length ? 'card-settling' : ''}`}>
          <span>{battle.status.toUpperCase()}</span>
          <h2>{t(battle.status === 'victory' ? '戦闘に勝利した' : battle.status === 'escape' ? '相手が撤退した' : '戦闘不能になった')}</h2>
          <p>{t('この結果をもとに、カード・敵AI・遭遇構成を調整できます。')}</p>
          <div><button className="secondary" onClick={reset}>{t('もう一度')}</button><button className="primary" onClick={() => onNavigate('deck')}>{t('デッキを調整')}</button></div>
        </div>
      )}
      </div>
      {dialogue && (
        <section className="battle-dialogue" role="dialog" aria-modal="true"
          aria-labelledby="battle-dialogue-speaker" aria-describedby="battle-dialogue-text"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              closeDialogueLine(lastDialogueId)
            }
          }}>
          <button ref={dialogueButton} className="battle-dialogue-panel" type="button"
            aria-label={t('次の台詞へ')} onClick={() => closeDialogueLine(dialogue.id)}>
            <span className="battle-dialogue-speaker" id="battle-dialogue-speaker">{dialogue.speaker}</span>
            <span className="battle-dialogue-text" id="battle-dialogue-text" aria-live="polite">{dialogue.text}</span>
            <span className="battle-dialogue-next" aria-hidden="true" />
          </button>
        </section>
      )}
    </div>
    </div>
  )
}

export default App
