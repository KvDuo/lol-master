import { useEffect, useState } from 'react'
import type { Aggregates } from './types'
import type { Lang } from './i18n'
import { strings } from './i18n'
import DraftBoard from './components/DraftBoard'
import ScoutingReport from './components/ScoutingReport'

type Tab = 'draft' | 'scout'

const LANG_KEY = 'fb-lang'

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY)
    if (saved === 'en' || saved === 'zh') return saved
  } catch {
    /* ignore */
  }
  return 'zh'
}

export default function App() {
  const [data, setData] = useState<Aggregates | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('draft')
  const [lang, setLang] = useState<Lang>(initialLang)
  const s = strings(lang)

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/aggregates.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<Aggregates>
      })
      .then(setData)
      .catch((e: unknown) => setError(String(e)))
  }, [])

  function toggleLang() {
    const next: Lang = lang === 'zh' ? 'en' : 'zh'
    setLang(next)
    try {
      localStorage.setItem(LANG_KEY, next)
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand-block">
          <div className="brand">FearlessBench</div>
          <div className="brand-sub">{s.brandSub}</div>
        </div>
        <nav className="tabs" aria-label="Views">
          <button
            className={`tab ${tab === 'draft' ? 'active' : ''}`}
            onClick={() => setTab('draft')}
          >
            {s.tabDraft}
          </button>
          <button
            className={`tab ${tab === 'scout' ? 'active' : ''}`}
            onClick={() => setTab('scout')}
          >
            {s.tabScout}
          </button>
        </nav>
        {data && (
          <div className="meta-strip">
            {s.metaStrip(
              data.meta.valid_games.toLocaleString(),
              data.meta.champions,
              data.meta.date_range[0],
              data.meta.date_range[1],
            )}
          </div>
        )}
        <button className="lang-toggle" onClick={toggleLang} title={s.langButtonTitle}>
          {s.langButton}
        </button>
      </header>

      <main className="main">
        {error && (
          <div className="center-msg card">
            <h2>{s.errorTitle}</h2>
            <p className="muted">{s.errorBody(error)}</p>
          </div>
        )}
        {!error && !data && <div className="center-msg muted">{s.loading}</div>}
        {data && tab === 'draft' && <DraftBoard data={data} lang={lang} />}
        {data && tab === 'scout' && <ScoutingReport data={data} lang={lang} />}
      </main>

      {data && (
        <footer className="app-footer">
          <p>{s.footerData}</p>
          <p>{s.footerBuilt(data.meta.generated_at)}</p>
        </footer>
      )}
    </div>
  )
}
