import type { CSSProperties, ReactNode } from 'react'

export const SERIES = ['var(--series-1)', 'var(--series-2)'] as const

export function Meter({
  value,
  accent = 'var(--series-1)',
  height = 8,
  label,
}: {
  value: number | null | undefined
  accent?: string
  height?: number
  label?: string
}) {
  const v = Math.max(0, Math.min(1, value ?? 0))
  const style: CSSProperties = {
    height,
    background: `color-mix(in srgb, ${accent} 20%, var(--surface))`,
  }
  const fillStyle: CSSProperties = {
    width: `${v * 100}%`,
    background: accent,
  }
  return (
    <div
      className="meter"
      style={style}
      role="img"
      aria-label={label ?? `${Math.round(v * 100)}%`}
      title={label ?? `${(v * 100).toFixed(1)}%`}
    >
      <div className="meter-fill" style={fillStyle} />
    </div>
  )
}

export function StatTile({
  label,
  value,
  sub,
  meter,
  accent = 'var(--series-1)',
  hint,
}: {
  label: string
  value: string
  sub?: string
  meter?: number | null
  accent?: string
  hint?: string
}) {
  return (
    <div className="tile" title={hint}>
      <div className="tile-label">{label}</div>
      <div className="tile-value">{value}</div>
      {meter !== undefined && <Meter value={meter} accent={accent} label={`${label}: ${value}`} />}
      {sub && <div className="tile-sub">{sub}</div>}
    </div>
  )
}

export function BarRow({
  label,
  value,
  widthPct,
  accent = 'var(--series-1)',
  title,
}: {
  label: ReactNode
  value: ReactNode
  widthPct: number
  accent?: string
  title?: string
}) {
  return (
    <div className="bar-row" title={title}>
      <div className="bar-label">{label}</div>
      <div className="bar-track">
        <div
          className="bar-fill"
          style={{ width: `${Math.max(2, Math.min(100, widthPct))}%`, background: accent }}
        />
      </div>
      <div className="bar-value">{value}</div>
    </div>
  )
}

export function SplitBar({
  parts,
}: {
  parts: { name: string; value: number; color: string }[]
}) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1
  return (
    <div className="split-wrap">
      <div className="split-bar" role="img" aria-label={parts.map((p) => `${p.name}: ${p.value}`).join(', ')}>
        {parts.map(
          (p) =>
            p.value > 0 && (
              <div
                key={p.name}
                className="split-seg"
                style={{ width: `${(p.value / total) * 100}%`, background: p.color }}
                title={`${p.name}: ${p.value}`}
              />
            ),
        )}
      </div>
      <div className="split-legend">
        {parts.map((p) => (
          <span key={p.name} className="legend-item">
            <span className="legend-dot" style={{ background: p.color }} />
            {p.name} <strong>{p.value}</strong>
          </span>
        ))}
      </div>
    </div>
  )
}
