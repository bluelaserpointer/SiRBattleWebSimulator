import type { BattlePlayer } from './types'

export type PlayerSetup = {
  maxHp: number
  hpPercent: number
  maxLust: number
  lustPercent: number
  integrity: BattlePlayer['integrity']
}

export const PLAYER_SETUP_DEFAULTS: PlayerSetup = {
  maxHp: 40, hpPercent: 100, maxLust: 80, lustPercent: 0, integrity: 3,
}
export const MAX_STARTING_STAT = 9999

export function isStartingStatMax(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_STARTING_STAT
}

export function normalizePlayerSetup(saved: Partial<PlayerSetup> | null): PlayerSetup {
  const { maxHp, hpPercent, maxLust, lustPercent, integrity } = saved ?? {}
  return {
    maxHp: isStartingStatMax(maxHp) ? maxHp : PLAYER_SETUP_DEFAULTS.maxHp,
    hpPercent: hpPercent !== undefined && Number.isInteger(hpPercent) && hpPercent >= 1 && hpPercent <= 100
      ? hpPercent : PLAYER_SETUP_DEFAULTS.hpPercent,
    maxLust: isStartingStatMax(maxLust) ? maxLust : PLAYER_SETUP_DEFAULTS.maxLust,
    lustPercent: lustPercent !== undefined && Number.isInteger(lustPercent) && lustPercent >= 0 && lustPercent <= 100
      ? lustPercent : PLAYER_SETUP_DEFAULTS.lustPercent,
    integrity: integrity === 0 || integrity === 1 || integrity === 2 || integrity === 3
      ? integrity : PLAYER_SETUP_DEFAULTS.integrity,
  }
}

export function getStartingHp(maxHp: number, hpPercent: number) {
  return Math.max(1, Math.round(maxHp * hpPercent / 100))
}

export function getStartingLust(maxLust: number, lustPercent: number) {
  return Math.round(maxLust * lustPercent / 100)
}
