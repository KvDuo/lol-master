export interface Meta {
  generated_at: string
  source: string
  valid_games: number
  series: number
  teams: number
  players: number
  champions: number
  feed_coverage_games: number
  complete_drafts: number
  date_range: [string | null, string | null]
  patches: string[]
  role_note: string
}

export interface Champion {
  name: string
  id: string | null
  role: string
  picks: number
  wins: number
  win_rate: number | null
  bans: number
  pick_rate: number
}

export interface PoolEntry {
  name: string
  role: string
  games: number
  wins: number
  win_rate: number | null
}

export interface Player {
  id: string
  name: string
  role: string
  games: number
  wins: number
  unique_champs: number
  pool: PoolEntry[]
}

export interface TeamPlayer {
  id: string
  name: string
  role: string
  games_for_team: number
  pool: PoolEntry[]
}

export interface Macro {
  games_with_feed: number
  first_blood_rate: number | null
  first_tower_rate: number | null
  first_drake_rate: number | null
  first_voidgrub_rate: number | null
  first_herald_rate: number | null
  first_baron_rate: number | null
  first_atakhan_rate: number | null
  avg_duration_min: number | null
}

export interface SideStats {
  games: number
  wins: number
  win_rate: number | null
}

export interface Team {
  id: string
  name: string
  series: number
  games: number
  wins: number
  win_rate: number | null
  blue: SideStats
  red: SideStats
  players: TeamPlayer[]
  first_picks: [string, number][]
  bans: [string, number][]
  picks: [string, number][]
  macro: Macro
}

export interface H2H {
  a: string
  b: string
  games: number
  a_wins: number
  b_wins: number
  last: string
}

export interface DraftAction {
  seq: number
  type: 'ban' | 'pick'
  team_id: string
  champ_id: string
  champ_name: string
}

export interface PresetGame {
  game_number: number
  winner_team_id: string
  blue_team_id: string
  red_team_id: string
  actions: DraftAction[]
}

export interface Preset {
  series_id: string
  event: string
  stage: string
  date: string
  format: string
  teams: { id: string; name: string }[]
  games: PresetGame[]
}

export interface Aggregates {
  meta: Meta
  champions: Champion[]
  players: Player[]
  teams: Team[]
  h2h: H2H[]
  presets: Preset[]
}
