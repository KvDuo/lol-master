import { useEffect, useMemo, useRef, useState } from 'react'
import type { Champion, Team, TeamPlayer } from '../types'
import type { Lang } from '../i18n'
import { CHAMPION_ZH, ROLE_LABEL, champ, strings } from '../i18n'
import { ROLE_ORDER, pct } from '../lib'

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
  lang: Lang
  onSelect: (champ: Champion) => void
  onClose: () => void
}

export default function ChampionPicker({ ctx, champions, lang, onSelect, onClose }: Props) {
  const s = strings(lang)
  const roleLabel = ROLE_LABEL[lang]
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
      .filter((c) => {
        if (!q) return true
        const zh = (CHAMPION_ZH[c.name] ?? '').toLowerCase()
        return c.name.toLowerCase().includes(q) || zh.includes(q)
      })
      .map((c) => {
        const lockedAt = ctx.locked.get(c.name)
        const usedAt = ctx.used.get(c.name)
        const isCurrent = ctx.currentChamp === c.name
        let disabledReason: string | null = null
        if (!isCurrent) {
          if (lockedAt != null) disabledReason = s.lockedReason(lockedAt)
          else if (usedAt)
            disabledReason =
              usedAt.type === 'ban'
                ? s.bannedThisGame(ctx.gameNumber)
                : s.pickedThisGame(ctx.gameNumber)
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
  }, [champions, query, role, sort, ctx, s])

  const title = s.pickerTitle(
    ctx.gameNumber,
    ctx.side === 'blue' ? s.sideBlue : s.sideRed,
    ctx.type === 'ban' ? s.pickerBan : s.pickerPick,
    ctx.teamName,
  )

  return (
    <div className="picker-overlay" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="picker" onClick={(e) => e.stopPropagation()}>
        <div className="picker-head">
          <div>
            <div className="picker-title">{title}</div>
            <div className="picker-sub">
              {ctx.type === 'pick' ? s.pickerSubPick : s.pickerSubBan}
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
            placeholder={s.searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={s.searchPlaceholder}
          />
          <div className="role-chips">
            {['ALL', ...ROLE_ORDER].map((r) => (
              <button
                key={r}
                className={`chip ${role === r ? 'active' : ''}`}
                onClick={() => setRole(r)}
              >
                {r === 'ALL' ? s.allRoles : roleLabel[r] ?? r}
              </button>
            ))}
          </div>
          <select
            className="select select-sm"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortMode)}
            aria-label="Sort champions"
          >
            <option value="recommended">{s.sortRecommended}</option>
            <option value="presence">{s.sortPresence}</option>
            <option value="picks">{s.sortPicks}</option>
            <option value="win_rate">{s.sortWinRate}</option>
          </select>
        </div>

        <div className="picker-list">
          {rows.length === 0 && <div className="empty">{s.noChamps}</div>}
          {rows.map(({ champ: champion, disabledReason, player, entry }) => {
            const disabled = disabledReason != null
            return (
              <button
                key={champion.name}
                className={`picker-row ${disabled ? 'disabled' : ''} ${
                  ctx.currentChamp === champion.name ? 'current' : ''
                }`}
                disabled={disabled}
                onClick={() => onSelect(champion)}
                title={
                  disabled
                    ? disabledReason ?? ''
                    : s.rowTitle(champ(champion.name, lang), pct(champion.win_rate), champion.picks)
                }
              >
                <span className="pr-name">{champ(champion.name, lang)}</span>
                <span className="pr-role">{roleLabel[champion.role] ?? champion.role}</span>
                <span className="pr-stats">
                  {s.statLine(champion.picks, pct(champion.win_rate, 0), champion.bans)}
                </span>
                <span className="pr-comfort">
                  {ctx.type === 'pick' && entry && player && !disabled ? (
                    <span className="tag tag-comfort">
                      {s.comfortRow(player.name, entry.games, pct(entry.win_rate, 0))}
                    </span>
                  ) : ctx.type === 'pick' && !disabled ? (
                    <span className="tag tag-muted">{s.notInPool(player?.name ?? '')}</span>
                  ) : null}
                </span>
                <span className="pr-state">
                  {disabledReason ? <span className="tag tag-locked">{disabledReason}</span> : null}
                  {ctx.currentChamp === champion.name ? (
                    <span className="tag tag-current">{s.currentTag}</span>
                  ) : null}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
