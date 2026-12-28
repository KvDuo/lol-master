import { useMemo, useState } from 'react'
import type { Aggregates, Champion, DraftAction, Preset, Team } from '../types'
import type { Lang } from '../i18n'
import { ROLE_LABEL, champ, strings } from '../i18n'
import {
  BLUE_FIRST_PATTERN,
  fmtDate,
  lockedChampions,
  maxGamesForFormat,
  patternOfGame,
  pct,
  teamPlayerForChampion,
  usedInGame,
  type SlotPattern,
} from '../lib'
import ChampionPicker, { type PickerContext } from './ChampionPicker'

interface GameState {
  actions: DraftAction[]
  pattern: SlotPattern[]
  blueTeamId: string
  redTeamId: string
  winnerTeamId?: string
  gameNumber: number
}

interface Props {
  data: Aggregates
  lang: Lang
}

function emptyGame(
  pattern: SlotPattern[],
  teamA: string,
  teamB: string,
  gameNumber: number,
): GameState {
  const aIsBlue = gameNumber % 2 === 1
  return {
    actions: [],
    pattern,
    blueTeamId: aIsBlue ? teamA : teamB,
    redTeamId: aIsBlue ? teamB : teamA,
    gameNumber,
  }
}

function gamesFromPreset(p: Preset): GameState[] {
  const max = maxGamesForFormat(p.format)
  const fallback = p.games[p.games.length - 1]
  const games: GameState[] = []
  for (let i = 0; i < max; i++) {
    const pg = p.games[i]
    if (pg) {
      games.push({
        actions: pg.actions,
        pattern: patternOfGame(pg),
        blueTeamId: pg.blue_team_id,
        redTeamId: pg.red_team_id,
        winnerTeamId: pg.winner_team_id,
        gameNumber: i + 1,
      })
    } else {
      const lastBlue = fallback?.blue_team_id ?? p.teams[0].id
      const blue = lastBlue === p.teams[0].id ? p.teams[1].id : p.teams[0].id
      const red = blue === p.teams[0].id ? p.teams[1].id : p.teams[0].id
      games.push({
        actions: [],
        pattern: fallback ? patternOfGame(fallback) : BLUE_FIRST_PATTERN,
        blueTeamId: blue,
        redTeamId: red,
        gameNumber: i + 1,
      })
    }
  }
  return games
}

export default function DraftBoard({ data, lang }: Props) {
  const s = strings(lang)
  const roleLabel = ROLE_LABEL[lang]
  const champName = (name: string) => champ(name, lang)

  const champByName = useMemo(
    () => new Map<string, Champion>(data.champions.map((c) => [c.name, c])),
    [data.champions],
  )
  const teamById = useMemo(
    () => new Map<string, Team>(data.teams.map((t) => [t.id, t])),
    [data.teams],
  )
  const defaultPattern = data.presets[0]?.games[0]
    ? patternOfGame(data.presets[0].games[0])
    : BLUE_FIRST_PATTERN

  const firstPreset = data.presets[0]
  const initA = firstPreset?.teams[0].id ?? data.teams[0]?.id ?? ''
  const initB = firstPreset?.teams[1].id ?? data.teams[1]?.id ?? ''

  const [teamAId, setTeamAId] = useState(initA)
  const [teamBId, setTeamBId] = useState(initB)
  const [format, setFormat] = useState(firstPreset?.format ?? 'best-of-3')
  const [presetId, setPresetId] = useState(firstPreset?.series_id ?? '')
  const [games, setGames] = useState<GameState[]>(() =>
    firstPreset
      ? gamesFromPreset(firstPreset)
      : Array.from({ length: 3 }, (_, i) =>
          emptyGame(defaultPattern, initA, initB, i + 1),
        ),
  )
  const [gameIdx, setGameIdx] = useState(0)
  const [picker, setPicker] = useState<{ gameIdx: number; slot: SlotPattern } | null>(null)

  const preset = data.presets.find((p) => p.series_id === presetId)
  const teamA = teamById.get(teamAId)
  const teamB = teamById.get(teamBId)

  function loadPreset(p: Preset) {
    setPresetId(p.series_id)
    setTeamAId(p.teams[0].id)
    setTeamBId(p.teams[1].id)
    setFormat(p.format)
    setGames(gamesFromPreset(p))
    setGameIdx(0)
  }

  function resetSeries(a: string, b: string, fmt: string) {
    setPresetId('')
    setGames(
      Array.from({ length: maxGamesForFormat(fmt) }, (_, i) => emptyGame(defaultPattern, a, b, i + 1)),
    )
    setGameIdx(0)
  }

  function onTeamChange(slot: 'A' | 'B', id: string) {
    const a = slot === 'A' ? id : teamAId
    const b = slot === 'B' ? id : teamBId
    if (a === b) return
    if (slot === 'A') setTeamAId(id)
    else setTeamBId(id)
    resetSeries(a, b, format)
  }

  function onFormatChange(fmt: string) {
    setFormat(fmt)
    setPresetId('')
    const max = maxGamesForFormat(fmt)
    setGames((prev) => {
      const next = prev.slice(0, max)
      while (next.length < max) {
        const g = next[next.length - 1]
        next.push(
          emptyGame(
            g?.pattern ?? defaultPattern,
            teamAId,
            teamBId,
            next.length + 1,
          ),
        )
      }
      return next
    })
    setGameIdx((i) => Math.min(i, max - 1))
  }

  const game = games[gameIdx] ?? games[0]
  const locked = useMemo(() => lockedChampions(games, gameIdx), [games, gameIdx])
  const used = useMemo(() => usedInGame(game.actions), [game.actions])
  const usedNotLocked = [...used.keys()].filter((n) => !locked.has(n)).length
  const available = data.champions.length - locked.size - usedNotLocked

  const record = (teamId: string) => {
    let w = 0
    let l = 0
    for (const g of games) {
      if (g.winnerTeamId === teamId) w++
      else if (g.winnerTeamId) l++
    }
    return { w, l }
  }

  function openPicker(slot: SlotPattern) {
    setPicker({ gameIdx, slot })
  }

  function onSelectChampion(champion: Champion) {
    if (!picker) return
    const { gameIdx: gi, slot } = picker
    setGames((prev) =>
      prev.map((g, i) => {
        if (i !== gi) return g
        const teamId = slot.side === 'blue' ? g.blueTeamId : g.redTeamId
        const action: DraftAction = {
          seq: slot.seq,
          type: slot.type,
          team_id: teamId,
          champ_id: champion.id ?? '',
          champ_name: champion.name,
        }
        const actions = [...g.actions.filter((a) => a.seq !== slot.seq), action].sort(
          (a, b) => a.seq - b.seq,
        )
        return { ...g, actions }
      }),
    )
    setPicker(null)
  }

  function clearSlot(gi: number, seq: number) {
    setGames((prev) =>
      prev.map((g, i) =>
        i === gi ? { ...g, actions: g.actions.filter((a) => a.seq !== seq) } : g,
      ),
    )
  }

  function clearGame(gi: number) {
    setGames((prev) => prev.map((g, i) => (i === gi ? { ...g, actions: [] } : g)))
  }

  const pickerCtx: PickerContext | null = picker
    ? (() => {
        const g = games[picker.gameIdx]
        const teamId = picker.slot.side === 'blue' ? g.blueTeamId : g.redTeamId
        const team = teamById.get(teamId)
        return {
          seq: picker.slot.seq,
          type: picker.slot.type,
          side: picker.slot.side,
          teamId,
          teamName: team?.name ?? teamId,
          team,
          teamPlayers: team?.players ?? [],
          locked: lockedChampions(games, picker.gameIdx),
          used: usedInGame(g.actions),
          currentChamp: g.actions.find((a) => a.seq === picker.slot.seq)?.champ_name,
          gameNumber: g.gameNumber,
        }
      })()
    : null

  const blueTeam = teamById.get(game.blueTeamId)
  const redTeam = teamById.get(game.redTeamId)

  return (
    <div className="draft-board">
      <div className="toolbar card">
        <div className="field">
          <label htmlFor="team-a">{s.teamA}</label>
          <select
            id="team-a"
            className="select"
            value={teamAId}
            onChange={(e) => onTeamChange('A', e.target.value)}
          >
            {data.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <span className="vs">vs</span>
        <div className="field">
          <label htmlFor="team-b">{s.teamB}</label>
          <select
            id="team-b"
            className="select"
            value={teamBId}
            onChange={(e) => onTeamChange('B', e.target.value)}
          >
            {data.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="format">{s.format}</label>
          <select
            id="format"
            className="select"
            value={format}
            onChange={(e) => onFormatChange(e.target.value)}
          >
            <option value="best-of-3">{s.bo3}</option>
            <option value="best-of-5">{s.bo5}</option>
          </select>
        </div>
        <div className="field field-grow">
          <label htmlFor="preset">{s.preset}</label>
          <select
            id="preset"
            className="select"
            value={preset ? preset.series_id : ''}
            onChange={(e) => {
              const p = data.presets.find((x) => x.series_id === e.target.value)
              if (p) loadPreset(p)
            }}
          >
            {!preset && <option value="">{s.customSeries}</option>}
            {data.presets.map((p) => (
              <option key={p.series_id} value={p.series_id}>
                {s.presetOption(p.teams[0].name, p.teams[1].name, p.event, fmtDate(p.date))}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="series-head">
        <div className="series-title">
          <span className="series-team">{teamA?.name ?? 'Team A'}</span>
          {preset && (
            <>
              <span className="series-score">
                {s.record(record(preset.teams[0].id).w, record(preset.teams[0].id).l)}
              </span>
              <span className="series-team">{teamB?.name ?? 'Team B'}</span>
            </>
          )}
          {!preset && (
            <>
              <span className="series-score">vs</span>
              <span className="series-team">{teamB?.name ?? 'Team B'}</span>
            </>
          )}
        </div>
        <div className="series-sub">
          {preset
            ? `${preset.event}${preset.stage ? ' · ' + preset.stage : ''} · ${fmtDate(preset.date)} · ${s.formatLong(preset.format)}`
            : s.customHint}
        </div>
      </div>

      <div className="game-tabs" role="tablist" aria-label="Games">
        {games.map((g, i) => {
          const winner = g.winnerTeamId ? teamById.get(g.winnerTeamId) : undefined
          const cls = ['game-tab', i === gameIdx ? 'active' : '', winner ? 'done' : ''].join(' ')
          return (
            <button
              key={g.gameNumber}
              role="tab"
              aria-selected={i === gameIdx}
              className={cls}
              onClick={() => setGameIdx(i)}
              title={winner ? s.winnerTooltip(winner.name) : s.emptyGameTooltip}
            >
              G{g.gameNumber}
              {winner && (
                <span
                  className="winner-dot"
                  style={{ background: winner.id === teamAId ? 'var(--series-1)' : 'var(--series-2)' }}
                />
              )}
            </button>
          )
        })}
        <div className="pool-summary">
          {s.poolSummary(game.gameNumber, locked.size, usedNotLocked, available, data.champions.length)}
        </div>
      </div>

      <div className="board-grid">
        {(['blue', 'red'] as const).map((side) => {
          const team = side === 'blue' ? blueTeam : redTeam
          const teamId = side === 'blue' ? game.blueTeamId : game.redTeamId
          const bans = game.pattern.filter((slot) => slot.type === 'ban' && slot.side === side)
          const picks = game.pattern.filter((slot) => slot.type === 'pick' && slot.side === side)
          const rec = record(teamId)
          return (
            <section key={side} className={`side-panel card side-${side}`}>
              <header className="side-head">
                <div>
                  <div className="side-team">{team?.name ?? teamId}</div>
                  <div className="side-meta">
                    <span className={`side-chip side-chip-${side}`}>
                      {side === 'blue' ? s.sideBlue : s.sideRed}
                    </span>
                    {team && <span className="muted">{s.sideMeta(team.games, pct(team.win_rate))}</span>}
                  </div>
                </div>
                {preset && (
                  <div className="side-record" title={s.seriesRecordTitle}>
                    {s.record(rec.w, rec.l)}
                  </div>
                )}
              </header>

              <div className="ban-row" aria-label="Bans">
                {bans.map((slot) => {
                  const action = game.actions.find((a) => a.seq === slot.seq)
                  const ch = action ? champByName.get(action.champ_name) : undefined
                  return (
                    <button
                      key={slot.seq}
                      className={`ban-slot ${action ? 'filled' : ''}`}
                      onClick={() => openPicker(slot)}
                      title={
                        action
                          ? s.banTitleFilled(game.gameNumber, slot.seq, champName(action.champ_name))
                          : s.banTitleEmpty(slot.seq)
                      }
                    >
                      <span className="slot-seq">{s.banSeq(slot.seq)}</span>
                      <span className="ban-name">{action ? champName(action.champ_name) : '—'}</span>
                      {ch && <span className="ban-role">{roleLabel[ch.role] ?? ch.role}</span>}
                    </button>
                  )
                })}
              </div>

              <div className="pick-list">
                {picks.map((slot, idx) => {
                  const action = game.actions.find((a) => a.seq === slot.seq)
                  const ch = action ? champByName.get(action.champ_name) : undefined
                  const conflict = action ? locked.get(action.champ_name) : undefined
                  const player = ch ? teamPlayerForChampion(team, ch) : undefined
                  const entry =
                    ch && player ? player.pool.find((e) => e.name === ch.name) : undefined
                  return (
                    <div key={slot.seq} className={`pick-slot ${action ? 'filled' : ''}`}>
                      <button
                        className="pick-main"
                        onClick={() => openPicker(slot)}
                        title={
                          action
                            ? s.pickTitleFilled(game.gameNumber, slot.seq, champName(action.champ_name))
                            : s.pickTitleEmpty(slot.seq)
                        }
                      >
                        <span className="slot-seq">#{slot.seq}</span>
                        <span className="pick-order">{s.pickOrder(idx + 1)}</span>
                        {action ? (
                          <>
                            <span className="pick-name">{champName(action.champ_name)}</span>
                            <span className="pr-role">{ch ? roleLabel[ch.role] ?? ch.role : ''}</span>
                            {player && (
                              <span className="pick-player">
                                {player.name}
                                {entry ? (
                                  <span className="tag tag-comfort">
                                    {s.comfortTag(entry.games, pct(entry.win_rate, 0))}
                                  </span>
                                ) : (
                                  <span className="tag tag-muted">{s.offPool}</span>
                                )}
                              </span>
                            )}
                            {conflict != null && (
                              <span className="tag tag-warning">{s.conflict(conflict)}</span>
                            )}
                          </>
                        ) : (
                          <span className="pick-empty">{s.pickEmpty}</span>
                        )}
                      </button>
                      {action && (
                        <button
                          className="btn-icon btn-clear"
                          onClick={() => clearSlot(gameIdx, slot.seq)}
                          aria-label={`${s.clearSlotTitle}: ${champName(action.champ_name)}`}
                          title={s.clearSlotTitle}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>

      <div className="board-foot">
        <button className="btn" onClick={() => clearGame(gameIdx)}>
          {s.clearGame(game.gameNumber)}
        </button>
        <span className="muted">{s.fearlessRule}</span>
      </div>

      <div className="comfort-grid">
        {(['blue', 'red'] as const).map((side) => {
          const team = side === 'blue' ? blueTeam : redTeam
          if (!team) return null
          return (
            <section key={side} className="card comfort-card">
              <header className="card-head">
                <h3>
                  {team.name} · {s.comfortTitle}{' '}
                  <span className="muted">({s.sideWord(side)})</span>
                </h3>
                <span className="muted">{s.lockedPicks(locked.size)}</span>
              </header>
              <div className="comfort-players">
                {team.players.map((p) => (
                  <div key={p.id} className="comfort-player">
                    <div className="comfort-who">
                      <span className="role-badge">{roleLabel[p.role] ?? p.role}</span>
                      <span className="comfort-name">{p.name}</span>
                      <span className="muted">{s.champsCount(p.pool.length)}</span>
                    </div>
                    <div className="comfort-chips">
                      {p.pool.slice(0, 6).map((e) => {
                        const isLocked = locked.has(e.name)
                        const isUsed = used.has(e.name)
                        return (
                          <span
                            key={e.name}
                            className={`champ-chip ${isLocked ? 'locked' : ''} ${isUsed && !isLocked ? 'used' : ''}`}
                            title={s.chipTitle(
                              champName(e.name),
                              e.games,
                              pct(e.win_rate),
                              locked.get(e.name),
                            )}
                          >
                            {champName(e.name)}{' '}
                            <span className="chip-games">{s.gamesUnit(e.games)}</span>
                          </span>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )
        })}
      </div>

      {picker && pickerCtx && (
        <ChampionPicker
          ctx={pickerCtx}
          champions={data.champions}
          lang={lang}
          onSelect={onSelectChampion}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  )
}
