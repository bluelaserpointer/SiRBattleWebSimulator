import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { modImagePath, parseEncounterMod } from './encounterMods'
import type { EncounterMod, InstalledMod } from './encounterMods'
import { LocalizedError } from './localization'

const FILE_LIMIT = 24 * 1024 * 1024
const EXPANDED_LIMIT = 48 * 1024 * 1024
const JSON_LIMIT = 512 * 1024
const JSON_FILES = ['manifest.json', 'encounters.json', 'cards.json', 'trinkets.json']
const ZIP_ERROR = 'Mod の ZIP を読み込めません。manifest.json とコンテンツの JSON を確認してください。'

function imageSources(pack: EncounterMod) {
  return new Set([
    ...pack.enemies.map(({ image }) => image),
    ...pack.encounters.flatMap(({ background }) => background ? [background] : []),
    ...pack.cards.flatMap(({ icon }) => icon ? [icon] : []),
    ...pack.trinkets.flatMap(({ icon }) => icon ? [icon] : []),
  ])
}

function imageMime(path: string, bytes: Uint8Array) {
  const ext = modImagePath.exec(path)?.[1].toLowerCase()
  if (ext === 'png' && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)) return 'image/png'
  if ((ext === 'jpeg' || ext === 'jpg') && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg'
  if (ext === 'webp' && strFromU8(bytes.subarray(0, 4)) === 'RIFF' &&
    strFromU8(bytes.subarray(8, 12)) === 'WEBP') return 'image/webp'
  throw new LocalizedError('画像ファイル「{path}」の形式が無効です。', { path })
}

export async function readModArchive(archive: Blob, enabled = false): Promise<InstalledMod> {
  if (archive.size > FILE_LIMIT) throw new LocalizedError('ZIP ファイルは24 MiB以下にしてください。')
  const bytes = new Uint8Array(await archive.arrayBuffer())
  const names = new Set<string>()
  let expanded = 0
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes, {
      filter: ({ name, compression, size, originalSize }) => {
        if (!JSON_FILES.includes(name) && !modImagePath.test(name)) return false
        const length = compression === 0 ? size : originalSize
        expanded += length
        if (expanded > EXPANDED_LIMIT || (JSON_FILES.includes(name) && length > JSON_LIMIT) ||
          names.has(name) || names.size >= 192) throw new Error(ZIP_ERROR)
        names.add(name)
        return true
      },
    })
  } catch {
    throw new LocalizedError(ZIP_ERROR)
  }
  if (!files['manifest.json'] || !JSON_FILES.slice(1).some((name) => files[name])) throw new LocalizedError(ZIP_ERROR)
  const metadata = JSON.parse(strFromU8(files['manifest.json']))
  const content = files['encounters.json'] ? JSON.parse(strFromU8(files['encounters.json'])) : undefined
  const cards = files['cards.json'] ? JSON.parse(strFromU8(files['cards.json'])) : undefined
  const trinkets = files['trinkets.json'] ? JSON.parse(strFromU8(files['trinkets.json'])) : undefined
  if ((files['encounters.json'] && (!Array.isArray(content?.enemies) || !Array.isArray(content?.encounters))) ||
    (files['cards.json'] && !Array.isArray(cards?.cards)) ||
    (files['trinkets.json'] && !Array.isArray(trinkets?.trinkets))) throw new LocalizedError(ZIP_ERROR)
  const pack = parseEncounterMod({
    formatVersion: metadata?.formatVersion, manifest: metadata,
    enemies: content?.enemies, encounters: content?.encounters, cards: cards?.cards, trinkets: trinkets?.trinkets,
  })
  const images = new Map<string, string>()
  for (const path of imageSources(pack)) {
    if (!modImagePath.test(path)) continue
    const file = files[path]
    if (!file) throw new LocalizedError('ZIP 内に「{path}」がありません。', { path })
    images.set(path, `data:${imageMime(path, file)};base64,${btoa(strFromU8(file, true))}`)
  }
  return { pack, archive, images, enabled }
}

export async function createExampleArchive(pack: EncounterMod): Promise<Blob> {
  const media: Record<string, Uint8Array> = {}
  const imagePaths = new Map<string, string>()
  const paths = imageSources(pack)
  await Promise.all([...paths].map(async (source) => {
    const path = `assets/${source.split('/').pop()!.replaceAll(' ', '-')}`
    const response = await fetch(source)
    if (!response.ok) throw new LocalizedError('画像「{path}」を読み込めませんでした。', { path: source })
    const image = new Uint8Array(await response.arrayBuffer())
    imageMime(path, image)
    media[path] = image
    imagePaths.set(source, path)
  }))
  const bytes = zipSync({
    'manifest.json': strToU8(JSON.stringify({ formatVersion: pack.formatVersion, ...pack.manifest }, null, 2)),
    'encounters.json': strToU8(JSON.stringify({
      enemies: pack.enemies.map((enemy) => ({ ...enemy, image: imagePaths.get(enemy.image) })),
      encounters: pack.encounters.map((encounter) => ({
        ...encounter, background: encounter.background ? imagePaths.get(encounter.background) : undefined,
      })),
    }, null, 2)),
    'cards.json': strToU8(JSON.stringify({
      cards: pack.cards.map((card) => ({ ...card, icon: card.icon ? imagePaths.get(card.icon) : undefined })),
    }, null, 2)),
    'trinkets.json': strToU8(JSON.stringify({
      trinkets: pack.trinkets.map((trinket) => ({ ...trinket, icon: trinket.icon ? imagePaths.get(trinket.icon) : undefined })),
    }, null, 2)),
    ...media,
  }, { level: 0 })
  return new Blob([new Uint8Array(bytes)], { type: 'application/zip' })
}

type StoredMod = { id: string; archive: Blob; enabled: boolean }

function openMods(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('sir-sandbox-mod-packages', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('mods', { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function loadMods(): Promise<InstalledMod[]> {
  const db = await openMods()
  try {
    const entries = await new Promise<StoredMod[]>((resolve, reject) => {
      const request = db.transaction('mods').objectStore('mods').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return await Promise.all(entries.map(({ archive, enabled }) => readModArchive(archive, enabled)))
  } finally {
    db.close()
  }
}

export async function storeMods(mods: InstalledMod[]): Promise<void> {
  const db = await openMods()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('mods', 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      const store = tx.objectStore('mods')
      store.clear()
      for (const { pack, archive, enabled } of mods) {
        store.put({ id: pack.manifest.id, archive, enabled } satisfies StoredMod)
      }
    })
  } finally {
    db.close()
  }
}
