import { useEffect, useMemo, useRef, useState } from 'react'
import type { Champion, Team, TeamPlayer } from '../types'
import { ROLE_LABEL, ROLE_ORDER, pct } from '../lib'

export interface PickerContext {
  seq: number
  type: 'ban' | 'pick'
  side: 'blue' | 'red'
  teamId: string
  teamName: string
  team: Team | undefined
  teamPlayers: TeamPlayer[]
  locked: Map<string, number>
  used: Map<string, { seq: number; type: 'ban' | 'pick' }>
  currentChamp?: string
  gameNumber: number
}

type SortMode = 'recommended' | 'presence' | 'win_rate' | 'picks'

interface Props {
  ctx: PickerContext
  champions: Champion[]
  onSelect: (champ: Champion) => void
  onClose: () => void
}

export default function ChampionPicker({ ctx, champions, onSelect, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [role, setRole] = useState<string>('ALL')
  const [sort, setSort] = useState<SortMode>('recommended')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = champions
      .filter((c) => (role === 'ALL' ? true : c.role === role))
      .filter((c) => (q ? c.name.toLowerCase().includes(q) : true))
      .map((c) => {
        const lockedAt = ctx.locked.get(c.name)
        const usedAt = ctx.used.get(c.name)
        const isCurrent = ctx.currentChamp === c.name
        let disabledReason: string | null = null
        if (!isCurrent) {
          if (lockedAt != null) disabledReason = `Fearless locked · picked G${lockedAt}`
          else if (usedAt) disabledReason = `${usedAt.type === 'ban' ? 'Banned' : 'Picked'} in G${ctx.gameNumber}`
        }
        const player = ctx.type === 'pick' ? ctx.teamPlayers.find((p) => p.role === c.role) : undefined
        const entry = player?.pool.find((e) => e.name === c.name)
        const comfort = entry?.games ?? 0
        return { champ: c, disabledReason, player, entry, comfort }
      })
    const score = (r: (typeof list)[number]) => {
      if (ctx.type === 'pick') return r.comfort * 2 + (r.champ.win_rate ?? 0.5) * 10
      return r.champ.picks + r.champ.bans
    }
    list.sort((a, b) => {
      if (a.disabledReason && !b.disabledReason) return 1
      if (!a.disabledReason && b.disabledReason) return -1
      if (sort === 'recommended') return score(b) - score(a) || b.champ.picks - a.champ.picks
      if (sort === 'presence') return b.champ.picks + b.champ.bans - (a.champ.picks + a.champ.bans)
      if (sort === 'win_rate') {
        const av = a.champ.win_rate ?? -1
        const bv = b.champ.win_rate ?? -1
        return bv - av || b.champ.picks - a.champ.picks
      }
      return b.champ.picks - a.champ.picks
    })
    return list
  }, [champions, query, role, sort, ctx])

  const title =
    ctx.type === 'ban'
      ? `G${ctx.gameNumber} · ${ctx.side === 'blue' ? 'Blue' : 'Red'} side ban · ${ctx.teamName}`
      : `G${ctx.gameNumber} · ${ctx.side === 'blue' ? 'Blue' : 'Red'} side pick · ${ctx.teamName}`

  return (
    <div className="picker-overlay" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="picker" onClick={(e) => e.stopPropagation()}>
        <div className="picker-head">
          <div>
            <div className="picker-title">{title}</div>
            <div className="picker-sub">
              {ctx.type === 'pick'
                ? 'Comfort picks for each role are highlighted. Sorted with player familiarity.'
                : 'Most contested champions (pick + ban presence) are recommended for bans.'}
            </div>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="picker-controls">
          <input
            ref={inputRef}
            className="picker-search"
            placeholder="Search champion…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search champion"
          />
          <div className="role-chips">
            {['ALL', ...ROLE_ORDER].map((r) => (
              <button
                key={r}
                className={`chip ${role === r ? 'active' : ''}`}
                onClick={() => setRole(r)}
              >
                {r === 'ALL' ? 'All' : ROLE_LABEL[r]}
              </button>
            ))}
          </div>
          <select
            className="select select-sm"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortMode)}
            aria-label="Sort champions"
          >
            <option value="recommended">Sort: Recommended</option>
            <option value="presence">Sort: Pick + ban</option>
            <option value="picks">Sort: Picks</option>
            <option value="win_rate">Sort: Win rate</option>
          </select>
        </div>

        <div className="picker-list">
          {rows.length === 0 && <div className="empty">No champions match.</div>}
          {rows.map(({ champ, disabledReason, player, entry }) => {
            const disabled = disabledReason != null
            return (
              <button
                key={champ.name}
                className={`picker-row ${disabled ? 'disabled' : ''} ${
                  ctx.currentChamp === champ.name ? 'current' : ''
                }`}
                disabled={disabled}
                onClick={() => onSelect(champ)}
                title={
                  disabled
                    ? disabledReason ?? ''
                    : `${champ.name} · ${pct(champ.win_rate)} win rate over ${champ.picks} picks`
                }
              >
                <span className="pr-name">{champ.name}</span>
                <span className="pr-role">{ROLE_LABEL[champ.role] ?? champ.role}</span>
                <span className="pr-stats">
                  {champ.picks}P · WR {pct(champ.win_rate, 0)} · {champ.bans}B
                </span>
                <span className="pr-comfort">
                  {ctx.type === 'pick' && entry && player && !disabled ? (
                    <>
                      <span className="tag tag-comfort">
                        {player.name} · {entry.games}g · {pct(entry.win_rate, 0)}
                      </span>
                    </>
                  ) : ctx.type === 'pick' && !disabled ? (
                    <span className="tag tag-muted">Not in {player?.name ?? 'pool'}&apos;s pool</span>
                  ) : null}
                </span>
                <span className="pr-state">
                  {disabledReason ? <span className="tag tag-locked">{disabledReason}</span> : null}
                  {ctx.currentChamp === champ.name ? <span className="tag tag-current">Current</span> : null}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
