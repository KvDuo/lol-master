import { useMemo, useState } from 'react'
import type { Aggregates, H2H, Team } from '../types'
import { ROLE_LABEL, pct } from '../lib'
import { BarRow, Meter, SERIES, SplitBar, StatTile } from './charts'

interface Props {
  data: Aggregates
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
}: {
  title: string
  subtitle: string
  rows: [string, number][]
}) {
  const max = rows.reduce((m, r) => Math.max(m, r[1]), 0) || 1
  return (
    <section className="card tendency-card">
      <header className="card-head">
        <h3>{title}</h3>
        <span className="muted">{subtitle}</span>
      </header>
      {rows.length === 0 ? (
        <div className="empty">No data</div>
      ) : (
        rows.map(([name, count]) => (
          <BarRow
            key={name}
            label={name}
            value={count}
            widthPct={(count / max) * 100}
            title={`${name}: ${count}`}
          />
        ))
      )}
    </section>
  )
}

export default function ScoutingReport({ data }: Props) {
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
          <label htmlFor="scout-team">Team</label>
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
          <label htmlFor="scout-opp">Opponent</label>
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
          <div className="eyebrow">Scouting report</div>
          <h2 className="scout-name">{team.name}</h2>
          <div className="muted">
            {team.series} series · {team.games} games · {team.wins}W–{losses}L · LTA / LCK / LEC / LCS
            2025–2026
          </div>
        </div>
        <div className="hero-figure">
          <div className="hero-value">{pct(team.win_rate)}</div>
          <div className="hero-label">game win rate</div>
        </div>
      </section>

      <div className="scout-grid">
        <section className="card side-split-card">
          <header className="card-head">
            <h3>Side win rates</h3>
            <span className="muted">blue vs red side over {team.games} games</span>
          </header>
          <div className="side-meter">
            <div className="side-meter-head">
              <span>
                Blue side <span className="muted">{team.blue.wins}W–{team.blue.games - team.blue.wins}L</span>
              </span>
              <strong>{pct(team.blue.win_rate)}</strong>
            </div>
            <Meter value={team.blue.win_rate} accent={SERIES[0]} label="Blue side win rate" />
          </div>
          <div className="side-meter">
            <div className="side-meter-head">
              <span>
                Red side <span className="muted">{team.red.wins}W–{team.red.games - team.red.wins}L</span>
              </span>
              <strong>{pct(team.red.win_rate)}</strong>
            </div>
            <Meter value={team.red.win_rate} accent={SERIES[1]} label="Red side win rate" />
          </div>
        </section>

        <section className="card h2h-card">
          <header className="card-head">
            <h3>Head-to-head vs {opponent.name}</h3>
            <span className="muted">{h2h ? `last ${h2h.last.slice(0, 10)}` : 'no meetings'}</span>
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
              <div className="muted small">{h2h.games} games played between these teams</div>
            </>
          ) : (
            <div className="empty">No games between these teams in the dataset.</div>
          )}
        </section>
      </div>

      <section className="macro-section">
        <header className="section-head">
          <h3>Macro profile</h3>
          <span className="muted">
            share of games where the team got the objective first · {m.games_with_feed} games with
            event feeds
          </span>
        </header>
        <div className="stat-tiles">
          <StatTile
            label="First blood"
            value={pct(m.first_blood_rate)}
            meter={m.first_blood_rate}
            hint="Share of games where the team drew first blood"
          />
          <StatTile
            label="First tower"
            value={pct(m.first_tower_rate)}
            meter={m.first_tower_rate}
            hint="Share of games where the team destroyed the first tower"
          />
          <StatTile
            label="First drake"
            value={pct(m.first_drake_rate)}
            meter={m.first_drake_rate}
            hint="Share of games where the team took the first dragon"
          />
          <StatTile
            label="First voidgrubs"
            value={pct(m.first_voidgrub_rate)}
            meter={m.first_voidgrub_rate}
            hint="Share of games where the team took the first voidgrubs"
          />
          <StatTile
            label="First baron"
            value={pct(m.first_baron_rate)}
            meter={m.first_baron_rate}
            hint="Share of games where the team took the first Baron Nashor"
          />
          <StatTile
            label="Avg game length"
            value={m.avg_duration_min != null ? `${m.avg_duration_min} min` : '—'}
            hint="Average game duration across games with event feeds"
          />
        </div>
      </section>

      <section className="roster-section">
        <header className="section-head">
          <h3>Roster &amp; champion pools</h3>
          <span className="muted">
            Fearless depth = unique champions played for this team. Bars show games on the champion.
          </span>
        </header>
        <div className="roster-grid">
          {team.players.map((p) => {
            const max = p.pool.reduce((mx, e) => Math.max(mx, e.games), 0) || 1
            return (
              <article key={p.id} className="card player-card">
                <header className="player-head">
                  <div>
                    <span className="role-badge">{ROLE_LABEL[p.role] ?? p.role}</span>
                    <span className="player-name">{p.name}</span>
                  </div>
                  <div className="muted small">
                    {p.games_for_team} games ·{' '}
                    <strong title="Unique champions played for this team">{p.pool.length} champs</strong>
                  </div>
                </header>
                <div className="pool-bars">
                  {p.pool.slice(0, 8).map((e) => (
                    <BarRow
                      key={e.name}
                      label={e.name}
                      value={`${e.games}g · ${pct(e.win_rate, 0)}`}
                      widthPct={(e.games / max) * 100}
                      title={`${e.name}: ${e.games} games, ${pct(e.win_rate)} win rate`}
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
          <h3>Draft tendencies</h3>
          <span className="muted">from {team.games} valid games with complete drafts</span>
        </header>
        <div className="tendency-grid">
          <TendencyCard
            title="First-pick priorities"
            subtitle="first pick of the game"
            rows={team.first_picks.slice(0, 6) as [string, number][]}
          />
          <TendencyCard
            title="Most banned"
            subtitle="bans by this team"
            rows={team.bans.slice(0, 6) as [string, number][]}
          />
          <TendencyCard
            title="Most picked"
            subtitle="champions picked by this team"
            rows={team.picks.slice(0, 6) as [string, number][]}
          />
        </div>
      </section>
    </div>
  )
}
