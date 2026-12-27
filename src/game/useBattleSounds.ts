import { useEffect, useRef } from 'react'

type Sound = {
  src: string
  volumeDb?: number
  pitch?: number
  pitchVariation?: number
}

export function useBattleSounds() {
  const sounds = useRef(new Map<string, HTMLAudioElement>())
  const timers = useRef(new Set<number>())

  useEffect(() => {
    const clips = sounds.current
    const scheduled = timers.current
    return () => {
      for (const timer of scheduled) window.clearTimeout(timer)
      scheduled.clear()
      for (const audio of clips.values()) audio.pause()
      clips.clear()
    }
  }, [])

  return (sound: Sound | string | undefined, delay = 0) => {
    if (!sound) return
    const clip = typeof sound === 'string' ? { src: sound } : sound
    const play = () => {
      let audio = sounds.current.get(clip.src)
      if (!audio) {
        audio = new Audio(clip.src)
        sounds.current.set(clip.src, audio)
      }
      audio.volume = Math.min(1, 10 ** ((clip.volumeDb ?? 0) / 20))
      audio.playbackRate = (clip.pitch ?? 1) + (Math.random() * 2 - 1) * (clip.pitchVariation ?? 0)
      audio.preservesPitch = false
      audio.currentTime = 0
      // Sound may be unavailable or blocked by browser autoplay settings.
      void audio.play().catch(() => {})
    }
    if (delay) {
      const timer = window.setTimeout(() => {
        timers.current.delete(timer)
        play()
      }, delay)
      timers.current.add(timer)
    } else {
      play()
    }
  }
}
