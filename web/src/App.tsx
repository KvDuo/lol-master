import { useEffect, useState } from 'react'
import type { Aggregates } from './types'
import DraftBoard from './components/DraftBoard'
import ScoutingReport from './components/ScoutingReport'

type Tab = 'draft' | 'scout'

export default function App() {
  const [data, setData] = useState<Aggregates | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('draft')

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/aggregates.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<Aggregates>
      })
      .then(setData)
      .catch((e: unknown) => setError(String(e)))
  }, [])

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand-block">
          <div className="brand">FearlessBench</div>
          <div className="brand-sub">Fearless Draft coach &amp; scouting for League of Legends esports</div>
        </div>
        <nav className="tabs" aria-label="Views">
          <button
            className={`tab ${tab === 'draft' ? 'active' : ''}`}
            onClick={() => setTab('draft')}
          >
            Draft Board
          </button>
          <button
            className={`tab ${tab === 'scout' ? 'active' : ''}`}
            onClick={() => setTab('scout')}
          >
            Scouting Report
          </button>
        </nav>
        {data && (
          <div className="meta-strip">
            {data.meta.valid_games.toLocaleString()} games · {data.meta.champions} champions ·{' '}
            {data.meta.date_range[0]} → {data.meta.date_range[1]}
          </div>
        )}
      </header>

      <main className="main">
        {error && (
          <div className="center-msg card">
            <h2>Could not load data</h2>
            <p className="muted">
              {error}. Run <code>data-pipeline/build_aggregates.py</code> to generate{' '}
              <code>web/public/data/aggregates.json</code>.
            </p>
          </div>
        )}
        {!error && !data && <div className="center-msg muted">Loading aggregates…</div>}
        {data && tab === 'draft' && <DraftBoard data={data} />}
        {data && tab === 'scout' && <ScoutingReport data={data} />}
      </main>

      {data && (
        <footer className="app-footer">
          <p>
            Data: GRID event feeds via the Cloud9 × JetBrains <em>Sky&apos;s The Limit 2026</em> starter
            dataset (owned by GRID esports GmbH / Riot Games; indexes &amp; metadata by Cloud9). Used
            for hackathon purposes only — raw data is never redistributed. Role labels are approximate
            primary roles.
          </p>
          <p>
            Built with JetBrains WebStorm (React + TypeScript) and PyCharm (Python data pipeline). ·
            Aggregates generated {data.meta.generated_at}
          </p>
        </footer>
      )}
    </div>
  )
}
