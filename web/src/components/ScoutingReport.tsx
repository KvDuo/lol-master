import { useMemo, useState } from 'react'
import type { Aggregates, H2H, Team } from '../types'
import type { Lang } from '../i18n'
import { ROLE_LABEL, champ, strings } from '../i18n'
import { pct } from '../lib'
import { BarRow, Meter, SERIES, SplitBar, StatTile } from './charts'

interface Props {
  data: Aggregates
  lang: Lang
}

function findH2H(data: Aggregates, a: string, b: string): H2H | undefined {
  return data.h2h.find((h) => (h.a === a && h.b === b) || (h.a === b && h.b === a))
}

function defaultOpponent(data: Aggregates, teamId: string): string {
  const pairs = data.h2h
    .filter((h) => h.a === teamId || h.b === teamId)
    .sort((x, y) => y.games - x.games)
  if (pairs.length) return pairs[0].a === teamId ? pairs[0].b : pairs[0].a
  return data.teams.find((t) => t.id !== teamId)?.id ?? ''
}

function TendencyCard({
  title,
  subtitle,
  rows,
  champName,
  noData,
}: {
  title: string
  subtitle: string
  rows: [string, number][]
  champName: (name: string) => string
  noData: string
}) {
  const max = rows.reduce((m, r) => Math.max(m, r[1]), 0) || 1
  return (
    <section className="card tendency-card">
      <header className="card-head">
        <h3>{title}</h3>
        <span className="muted">{subtitle}</span>
      </header>
      {rows.length === 0 ? (
        <div className="empty">{noData}</div>
      ) : (
        rows.map(([name, count]) => (
          <BarRow
            key={name}
            label={champName(name)}
            value={count}
            widthPct={(count / max) * 100}
            title={`${champName(name)}: ${count}`}
          />
        ))
      )}
    </section>
  )
}

export default function ScoutingReport({ data, lang }: Props) {
  const s = strings(lang)
  const roleLabel = ROLE_LABEL[lang]
  const champName = (name: string) => champ(name, lang)

  const defaultTeam = data.teams.find((t) => t.name === 'Cloud9 Kia') ?? data.teams[0]
  const [teamId, setTeamId] = useState(defaultTeam.id)
  const [oppId, setOppId] = useState(() => defaultOpponent(data, defaultTeam.id))

  const team: Team = data.teams.find((t) => t.id === teamId) ?? defaultTeam
  const opponent = useMemo(() => {
    if (oppId !== team.id) {
      const found = data.teams.find((t) => t.id === oppId)
      if (found) return found
    }
    return data.teams.find((t) => t.id === defaultOpponent(data, team.id)) ?? data.teams[0]
  }, [data.teams, data, team.id, oppId])

  const h2h = findH2H(data, team.id, opponent.id)
  const teamWins = h2h ? (h2h.a === team.id ? h2h.a_wins : h2h.b_wins) : 0
  const oppWins = h2h ? (h2h.a === team.id ? h2h.b_wins : h2h.a_wins) : 0

  function onTeamChange(id: string) {
    setTeamId(id)
    if (id === oppId) {
      setOppId(data.teams.find((t) => t.id !== id)?.id ?? '')
    }
  }

  const m = team.macro
  const losses = team.games - team.wins

  return (
    <div className="scouting">
      <div className="toolbar card">
        <div className="field">
          <label htmlFor="scout-team">{s.team}</label>
          <select
            id="scout-team"
            className="select"
            value={team.id}
            onChange={(e) => onTeamChange(e.target.value)}
          >
            {data.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="scout-opp">{s.opponent}</label>
          <select
            id="scout-opp"
            className="select"
            value={opponent.id}
            onChange={(e) => setOppId(e.target.value)}
          >
            {data.teams
              .filter((t) => t.id !== team.id)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </select>
        </div>
      </div>

      <section className="card scout-hero">
        <div>
          <div className="eyebrow">{s.scoutEyebrow}</div>
          <h2 className="scout-name">{team.name}</h2>
          <div className="muted">{s.scoutMeta(team.series, team.games, team.wins, losses)}</div>
        </div>
        <div className="hero-figure">
          <div className="hero-value">{pct(team.win_rate)}</div>
          <div className="hero-label">{s.heroLabel}</div>
        </div>
      </section>

      <div className="scout-grid">
        <section className="card side-split-card">
          <header className="card-head">
            <h3>{s.sideWinTitle}</h3>
            <span className="muted">{s.sideWinSub(team.games)}</span>
          </header>
          <div className="side-meter">
            <div className="side-meter-head">
              <span>
                {s.sideBlue}{' '}
                <span className="muted">
                  {s.sideRecord(team.blue.wins, team.blue.games - team.blue.wins)}
                </span>
              </span>
              <strong>{pct(team.blue.win_rate)}</strong>
            </div>
            <Meter value={team.blue.win_rate} accent={SERIES[0]} label={`${s.sideBlue} ${pct(team.blue.win_rate)}`} />
          </div>
          <div className="side-meter">
            <div className="side-meter-head">
              <span>
                {s.sideRed}{' '}
                <span className="muted">
                  {s.sideRecord(team.red.wins, team.red.games - team.red.wins)}
                </span>
              </span>
              <strong>{pct(team.red.win_rate)}</strong>
            </div>
            <Meter value={team.red.win_rate} accent={SERIES[1]} label={`${s.sideRed} ${pct(team.red.win_rate)}`} />
          </div>
        </section>

        <section className="card h2h-card">
          <header className="card-head">
            <h3>{s.h2hTitle(opponent.name)}</h3>
            <span className="muted">
              {h2h ? s.lastMeeting(h2h.last.slice(0, 10)) : s.noMeetings}
            </span>
          </header>
          {h2h ? (
            <>
              <div className="h2h-score">
                <div>
                  <div className="h2h-num">{teamWins}</div>
                  <div className="muted">{team.name}</div>
                </div>
                <div className="h2h-dash">–</div>
                <div>
                  <div className="h2h-num">{oppWins}</div>
                  <div className="muted">{opponent.name}</div>
                </div>
              </div>
              <SplitBar
                parts={[
                  { name: team.name, value: teamWins, color: SERIES[0] },
                  { name: opponent.name, value: oppWins, color: SERIES[1] },
                ]}
              />
              <div className="muted small">{s.h2hGames(h2h.games)}</div>
            </>
          ) : (
            <div className="empty">{s.h2hEmpty}</div>
          )}
        </section>
      </div>

      <section className="macro-section">
        <header className="section-head">
          <h3>{s.macroTitle}</h3>
          <span className="muted">{s.macroSub(m.games_with_feed)}</span>
        </header>
        <div className="stat-tiles">
          <StatTile
            label={s.tileFirstBlood}
            value={pct(m.first_blood_rate)}
            meter={m.first_blood_rate}
            hint={s.hintFirstBlood}
          />
          <StatTile
            label={s.tileFirstTower}
            value={pct(m.first_tower_rate)}
            meter={m.first_tower_rate}
            hint={s.hintFirstTower}
          />
          <StatTile
            label={s.tileFirstDrake}
            value={pct(m.first_drake_rate)}
            meter={m.first_drake_rate}
            hint={s.hintFirstDrake}
          />
          <StatTile
            label={s.tileFirstVoidgrub}
            value={pct(m.first_voidgrub_rate)}
            meter={m.first_voidgrub_rate}
            hint={s.hintFirstVoidgrub}
          />
          <StatTile
            label={s.tileFirstBaron}
            value={pct(m.first_baron_rate)}
            meter={m.first_baron_rate}
            hint={s.hintFirstBaron}
          />
          <StatTile
            label={s.tileAvgLength}
            value={m.avg_duration_min != null ? s.minutes(m.avg_duration_min) : '—'}
            hint={s.hintAvgLength}
          />
        </div>
      </section>

      <section className="roster-section">
        <header className="section-head">
          <h3>{s.rosterTitle}</h3>
          <span className="muted">{s.rosterSub}</span>
        </header>
        <div className="roster-grid">
          {team.players.map((p) => {
            const max = p.pool.reduce((mx, e) => Math.max(mx, e.games), 0) || 1
            return (
              <article key={p.id} className="card player-card">
                <header className="player-head">
                  <div>
                    <span className="role-badge">{roleLabel[p.role] ?? p.role}</span>
                    <span className="player-name">{p.name}</span>
                  </div>
                  <div className="muted small">{s.playerMeta(p.games_for_team, p.pool.length)}</div>
                </header>
                <div className="pool-bars">
                  {p.pool.slice(0, 8).map((e) => (
                    <BarRow
                      key={e.name}
                      label={champName(e.name)}
                      value={s.gamesWr(e.games, pct(e.win_rate, 0))}
                      widthPct={(e.games / max) * 100}
                      title={s.poolBarTitle(champName(e.name), e.games, pct(e.win_rate))}
                    />
                  ))}
                </div>
              </article>
            )
          })}
        </div>
      </section>

      <section className="tendency-section">
        <header className="section-head">
          <h3>{s.tendencyTitle}</h3>
          <span className="muted">{s.tendencySub(team.games)}</span>
        </header>
        <div className="tendency-grid">
          <TendencyCard
            title={s.firstPickTitle}
            subtitle={s.firstPickSub}
            rows={team.first_picks.slice(0, 6) as [string, number][]}
            champName={champName}
            noData={s.noData}
          />
          <TendencyCard
            title={s.mostBannedTitle}
            subtitle={s.mostBannedSub}
            rows={team.bans.slice(0, 6) as [string, number][]}
            champName={champName}
            noData={s.noData}
          />
          <TendencyCard
            title={s.mostPickedTitle}
            subtitle={s.mostPickedSub}
            rows={team.picks.slice(0, 6) as [string, number][]}
            champName={champName}
            noData={s.noData}
          />
        </div>
      </section>
    </div>
  )
}
