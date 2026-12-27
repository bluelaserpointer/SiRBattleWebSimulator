import { useEffect, useRef, useState } from 'react'
import {
  AnimationState, AnimationStateData, AtlasAttachmentLoader, GLTexture,
  ManagedWebGLRenderingContext, Physics, SceneRenderer, Skeleton, SkeletonBinary,
  Skin, TextureAtlas,
} from '@esotericsoftware/spine-webgl'

const OUTFIT_SKINS = ['coif', 'nun', 'white pantyhose', 'white bra', 'white panty']
const ASSET_ROOT = `${import.meta.env.BASE_URL}assets/game/characters/sister/spine4/`

async function fetchSpineAsset(name: string, signal: AbortSignal) {
  const response = await fetch(ASSET_ROOT + name, { signal })
  if (!response.ok) throw new Error(`Could not load ${name}: HTTP ${response.status}`)
  return response
}

const IDLE_POSE_SLOTS = [
  'arm left', 'arm right', 'clothes arm left', 'clothes arm right',
  'clothes forearm left', 'clothes forearm left back',
  'clothes forearm right', 'clothes forearm right back',
  'clothes outer arm left', 'clothes outer arm right',
  'clothes outer forearm left', 'clothes outer forearm left back',
  'clothes outer forearm right', 'clothes outer forearm right back', 'hand',
]

function configureOutfit(skeleton: Skeleton) {
  const outfit = new Skin('starting outfit')
  for (const name of OUTFIT_SKINS) {
    const skin = skeleton.data.findSkin(name)
    if (!skin) throw new Error(`Missing outfit skin: ${name}`)
    outfit.addSkin(skin)
  }

  skeleton.setSkin(outfit)
  skeleton.setupPoseSlots()
  const attachments = [
    ...IDLE_POSE_SLOTS.map((slot) => [slot, `${slot}/idle`]),
    ['clothes-tight overlay', 'clothes-tight overlay/on white pantyhose'],
    ['clothes-body overlay', 'clothes-body overlay/on body'],
    ['tight-body overlay', 'tight-body overlay/on body'],
  ]
  for (const [slot, attachment] of attachments) {
    if (skeleton.findSlot(slot)) {
      skeleton.setAttachment(slot, skeleton.getAttachment(slot, attachment) ? attachment : null)
    }
  }
  const blush = skeleton.findSlot('blush')
  if (blush) blush.pose.color.a = 0
}

export default function SisterPortrait({ width, height }: { width: number; height: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    let frame = 0
    let dispose = () => {}
    const requests = new AbortController()

    async function start(canvas: HTMLCanvasElement) {
      if (cancelled) return
      const image = new Image()
      image.src = ASSET_ROOT + 'sister.png'
      const [atlasText, binary] = await Promise.all([
        fetchSpineAsset('sister.atlas', requests.signal).then((response) => response.text()),
        fetchSpineAsset('sister.skel', requests.signal).then((response) => response.arrayBuffer()),
        image.decode(),
      ])
      if (cancelled) return

      const atlas = new TextureAtlas(atlasText)
      const [page] = atlas.pages
      if (atlas.pages.length !== 1 || page.name !== 'sister.png') {
        throw new Error('Unexpected texture pages in sister.atlas')
      }

      const context = new ManagedWebGLRenderingContext(canvas, { alpha: true, antialias: true })
      let renderer: SceneRenderer | undefined
      dispose = () => {
        renderer?.dispose()
        atlas.dispose()
        context.dispose()
      }
      // Own the WebGL texture directly. AssetManager 4.3.17 can throw on disposal with a URL prefix.
      page.setTexture(new GLTexture(context, image, page.pma))
      const data = new SkeletonBinary(new AtlasAttachmentLoader(atlas)).readSkeletonData(binary)
      const skeleton = new Skeleton(data)
      configureOutfit(skeleton)
      skeleton.x = 1500
      skeleton.y = height - 824
      skeleton.setScale(.15, .15)

      const animation = new AnimationState(new AnimationStateData(data))
      animation.setAnimation(0, 'idle', true)
      const scene = new SceneRenderer(canvas, context)
      renderer = scene
      scene.camera.position.set(width / 2, height / 2, 0)
      scene.camera.setViewport(width, height)
      const gl = context.gl
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      let previous = performance.now()

      function render(now: number) {
        const delta = Math.min((now - previous) / 1000, .05)
        previous = now
        skeleton.update(delta)
        animation.update(delta)
        animation.apply(skeleton)
        skeleton.updateWorldTransform(Physics.update)
        gl.clear(gl.COLOR_BUFFER_BIT)
        scene.begin()
        scene.drawSkeleton(skeleton)
        scene.end()
        frame = requestAnimationFrame(render)
      }
      frame = requestAnimationFrame(render)
    }

    queueMicrotask(() => {
      void start(canvas).catch((error: unknown) => {
        dispose()
        dispose = () => {}
        if (!cancelled) {
          console.warn('Sister Spine preview unavailable', error)
          setUnavailable(true)
        }
      })
    })

    return () => {
      cancelled = true
      requests.abort()
      cancelAnimationFrame(frame)
      dispose()
    }
  }, [width, height])

  return unavailable
    ? <div className="sister-preview-error" role="status">立ち絵プレビューを読み込めませんでした</div>
    : <canvas className="sister-portrait" ref={canvasRef} width={width} height={height} aria-hidden="true" />
}
