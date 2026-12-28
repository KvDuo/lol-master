import type { Champion, DraftAction, PresetGame, Team, TeamPlayer } from './types'

export const ROLE_ORDER = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT', 'FLEX']

export const ROLE_LABEL: Record<string, string> = {
  TOP: 'Top',
  JUNGLE: 'Jungle',
  MID: 'Mid',
  BOT: 'Bot',
  SUPPORT: 'Support',
  FLEX: 'Flex',
}

export function pct(x: number | null | undefined, digits = 1): string {
  if (x == null) return '—'
  return `${(x * 100).toFixed(digits)}%`
}

export function maxGamesForFormat(format: string): number {
  return format.includes('5') ? 5 : 3
}

export interface SlotPattern {
  seq: number
  type: 'ban' | 'pick'
  side: 'blue' | 'red'
}

/** Derive the action order (type + side) of a real draft from preset data. */
export function patternOfGame(g: PresetGame): SlotPattern[] {
  return [...g.actions]
    .sort((a, b) => a.seq - b.seq)
    .map((a) => ({
      seq: a.seq,
      type: a.type,
      side: a.team_id === g.blue_team_id ? ('blue' as const) : ('red' as const),
    }))
}

/** Fallback order (blue side acts first) when no preset is available. */
export const BLUE_FIRST_PATTERN: SlotPattern[] = [
  [1, 'ban', 'blue'], [2, 'ban', 'red'], [3, 'ban', 'blue'], [4, 'ban', 'red'],
  [5, 'ban', 'blue'], [6, 'ban', 'red'],
  [7, 'pick', 'blue'], [8, 'pick', 'red'], [9, 'pick', 'red'],
  [10, 'pick', 'blue'], [11, 'pick', 'blue'], [12, 'pick', 'red'],
  [13, 'ban', 'red'], [14, 'ban', 'blue'], [15, 'ban', 'red'], [16, 'ban', 'blue'],
  [17, 'pick', 'red'], [18, 'pick', 'blue'], [19, 'pick', 'blue'], [20, 'pick', 'red'],
].map(([seq, type, side]) => ({
  seq: seq as number,
  type: type as 'ban' | 'pick',
  side: side as 'blue' | 'red',
}))

/**
 * Hard Fearless Draft: every champion PICKED in an earlier game of the series
 * is locked for both teams for the rest of the series. Bans do not carry over.
 */
export function lockedChampions(games: { actions: DraftAction[] }[], gameIdx: number): Map<string, number> {
  const locked = new Map<string, number>()
  for (let j = 0; j < gameIdx; j++) {
    for (const a of games[j].actions) {
      if (a.type === 'pick' && !locked.has(a.champ_name)) {
        locked.set(a.champ_name, j + 1)
      }
    }
  }
  return locked
}

export function usedInGame(actions: DraftAction[]): Map<string, { seq: number; type: 'ban' | 'pick' }> {
  const used = new Map<string, { seq: number; type: 'ban' | 'pick' }>()
  for (const a of actions) used.set(a.champ_name, { seq: a.seq, type: a.type })
  return used
}

export function teamPlayerForChampion(
  team: Team | undefined,
  champion: Champion,
): TeamPlayer | undefined {
  return team?.players.find((p) => p.role === champion.role)
}

export function poolGamesFor(team: Team | undefined, champion: Champion): number {
  const player = teamPlayerForChampion(team, champion)
  const entry = player?.pool.find((e) => e.name === champion.name)
  return entry?.games ?? 0
}

export function fmtDate(iso: string): string {
  if (!iso) return '—'
  return iso.slice(0, 10)
}
