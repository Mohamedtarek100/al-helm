import { useState } from 'react'
import type { DailyTrendPoint, HeatmapCell } from '../services/analytics'
import { useI18n } from '../i18n/useI18n'

/* ------------------------------------------------------------------ */
/* 1. Sparkline SVG (mini KPI trend curve)                             */
/* ------------------------------------------------------------------ */
export function SparklineSvg({ values, color = 'var(--clay)', width = 88, height = 30 }: {
  values: number[]
  color?: string
  width?: number
  height?: number
}) {
  const safe = values.length ? values : [0, 0]
  const max = Math.max(1, ...safe)
  const pad = 3
  const stepX = safe.length > 1 ? (width - pad * 2) / (safe.length - 1) : 0
  const points = safe.map((v, i) => {
    const x = pad + i * stepX
    const y = height - pad - (v / max) * (height - pad * 2)
    return { x, y }
  })
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(height - pad).toFixed(1)} L ${points[0].x.toFixed(1)} ${(height - pad).toFixed(1)} Z`

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" style={{ flex: 'none' }}>
      <path d={areaPath} fill={color} opacity="0.16" />
      <path d={linePath} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      {points.length > 0 && (
        <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="2.8" fill={color} />
      )}
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/* 2. Execution Score Ring (0..100 + 4-dimension breakdown bars)       */
/* ------------------------------------------------------------------ */
export function ExecutionRingSvg({ score, breakdown }: {
  score: number
  breakdown: { tasks: number; focus: number; habits: number; consistency: number }
}) {
  const { t, formatNumber } = useI18n()
  const clamped = Math.max(0, Math.min(100, Math.round(score)))
  const radius = 52
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - clamped / 100)

  const rows = [
    { key: 'tasks', label: t('analyticsScoreTasks'), val: breakdown.tasks },
    { key: 'focus', label: t('analyticsScoreFocus'), val: breakdown.focus },
    { key: 'habits', label: t('analyticsScoreHabits'), val: breakdown.habits },
    { key: 'consistency', label: t('analyticsScoreConsistency'), val: breakdown.consistency },
  ]

  return (
    <div className="pro-ring-layout">
      <div className="pro-ring-svg-wrap" role="img" aria-label={`${t('analyticsExecutionScore')}: ${clamped}%`}>
        <svg width="132" height="132" viewBox="0 0 132 132">
          <defs>
            <linearGradient id="execRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--clay)" />
              <stop offset="100%" stopColor="var(--dusty-blue)" />
            </linearGradient>
          </defs>
          <circle cx="66" cy="66" r={radius} fill="none" stroke="var(--paper-sunk)" strokeWidth="11" />
          <circle
            cx="66"
            cy="66"
            r={radius}
            fill="none"
            stroke="url(#execRingGrad)"
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform="rotate(-90 66 66)"
            style={{ transition: 'stroke-dashoffset 0.5s ease' }}
          />
        </svg>
        <div className="pro-ring-center">
          <span className="pro-ring-num">{formatNumber(clamped)}</span>
          <span className="pro-ring-cap">/ 100</span>
        </div>
      </div>

      <div className="pro-score-bars">
        {rows.map((row) => (
          <div className="pro-score-row" key={row.key}>
            <div className="pro-score-row__meta">
              <span>{row.label}</span>
              <span style={{ fontFamily: 'var(--font-numeric)' }}>{formatNumber(row.val)}%</span>
            </div>
            <div className="pro-score-track">
              <div className="pro-score-fill" style={{ width: `${Math.max(0, Math.min(100, row.val))}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 3. 12-Week (84-Day) GitHub-Style Activity Heatmap                   */
/* ------------------------------------------------------------------ */
export function ActivityHeatmapSvg({ cells }: { cells: HeatmapCell[] }) {
  const { t, language, formatNumber } = useI18n()
  const en = language === 'en'
  const [selectedDate, setSelectedDate] = useState<string | null>(cells.length ? cells[cells.length - 1].date : null)
  const selected = cells.find((c) => c.date === selectedDate) ?? cells[cells.length - 1]

  return (
    <div className="pro-heatmap-wrap">
      <div className="pro-heatmap-scroll">
        <div className="pro-heatmap-grid" role="grid" aria-label={t('analyticsHeatmapTitle')}>
          {cells.map((cell) => (
            <button
              key={cell.date}
              type="button"
              className={`pro-heatmap-cell pro-heatmap-cell--l${cell.level} ${selected?.date === cell.date ? 'pro-heatmap-cell--selected' : ''}`}
              title={`${cell.date} — ${cell.focusMinutes}m · ${cell.tasksDone} tasks · ${cell.habitsDone} habits`}
              aria-label={`${cell.date}: ${cell.focusMinutes} ${en ? 'min' : 'دقيقة'}, ${cell.tasksDone} ${t('tasks')}`}
              onClick={() => setSelectedDate(cell.date)}
              onMouseEnter={() => setSelectedDate(cell.date)}
            />
          ))}
        </div>
      </div>

      <div className="pro-heatmap-footer">
        <div>
          {selected ? (
            <span>
              <strong>{selected.date}</strong> · {formatNumber(selected.focusMinutes)} {en ? 'm' : 'د'} {en ? 'focus' : 'تركيز'} ·{' '}
              {formatNumber(selected.tasksDone)} {en ? 'tasks' : 'مهام'} · {formatNumber(selected.habitsDone)} {en ? 'habits' : 'عادات'}
            </span>
          ) : null}
        </div>
        <div className="pro-heatmap-legend" aria-hidden="true">
          <span>{t('analyticsLess')}</span>
          <i className="pro-heatmap-cell--l0" />
          <i className="pro-heatmap-cell--l1" />
          <i className="pro-heatmap-cell--l2" />
          <i className="pro-heatmap-cell--l3" />
          <i className="pro-heatmap-cell--l4" />
          <span>{t('analyticsMore')}</span>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 4. 14-Day Dual-Metric Focus Area + Completed Tasks Bar SVG Chart    */
/* ------------------------------------------------------------------ */
export function DualTrendChartSvg({ points }: { points: DailyTrendPoint[] }) {
  const { language, t, formatNumber } = useI18n()
  const en = language === 'en'
  const [activeIdx, setActiveIdx] = useState<number>(Math.max(0, points.length - 1))

  const W = 560
  const H = 190
  const padL = 34
  const padR = 14
  const padT = 16
  const padB = 28
  const plotW = W - padL - padR
  const plotH = H - padT - padB

  const maxFocus = Math.max(30, ...points.map((p) => p.focusMinutes))
  const maxTasks = Math.max(3, ...points.map((p) => p.tasksDone))
  const stepX = points.length > 1 ? plotW / (points.length - 1) : plotW

  const coords = points.map((p, i) => {
    const x = padL + i * stepX
    const yFocus = padT + plotH - (p.focusMinutes / maxFocus) * plotH
    const barH = (p.tasksDone / maxTasks) * (plotH * 0.65)
    return { x, yFocus, barH, point: p }
  })

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.yFocus.toFixed(1)}`).join(' ')
  const areaPath = coords.length
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
    : ''

  const current = coords[activeIdx]?.point ?? points[points.length - 1]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <svg className="pro-svg-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('analyticsTrendTitle')}>
        <defs>
          <linearGradient id="dualFocusArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--clay)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--clay)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        {[0, 0.5, 1].map((ratio) => {
          const y = padT + plotH - ratio * plotH
          const labelVal = Math.round(maxFocus * ratio)
          return (
            <g key={ratio}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--line)" strokeDasharray="3 4" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="10" fill="var(--ink-4)" fontFamily="var(--font-numeric)">
                {labelVal}
              </text>
            </g>
          )
        })}

        {/* Task bars */}
        {coords.map((c, i) => (
          <rect
            key={`bar-${c.point.date}`}
            x={c.x - 6}
            y={padT + plotH - c.barH}
            width="12"
            height={Math.max(0, c.barH)}
            rx="3"
            fill="var(--success)"
            opacity={i === activeIdx ? 0.72 : 0.34}
          />
        ))}

        {/* Focus spline area + line */}
        {areaPath && <path d={areaPath} fill="url(#dualFocusArea)" />}
        {linePath && <path d={linePath} fill="none" stroke="var(--clay)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}

        {/* Interactive nodes & date ticks */}
        {coords.map((c, i) => (
          <g
            key={c.point.date}
            style={{ cursor: 'pointer' }}
            onMouseEnter={() => setActiveIdx(i)}
            onClick={() => setActiveIdx(i)}
          >
            <rect x={c.x - stepX / 2} y={padT} width={Math.max(16, stepX)} height={plotH} fill="transparent" />
            <circle
              cx={c.x}
              cy={c.yFocus}
              r={i === activeIdx ? 5 : 3}
              fill={i === activeIdx ? 'var(--clay)' : 'var(--paper-3)'}
              stroke="var(--clay)"
              strokeWidth="2"
            />
            {(i % 3 === 0 || i === coords.length - 1) && (
              <text x={c.x} y={H - 7} textAnchor="middle" fontSize="10" fill="var(--ink-4)" fontFamily="var(--font-numeric)">
                {c.point.shortLabel}
              </text>
            )}
          </g>
        ))}
      </svg>

      {current && (
        <div className="pro-chart-tooltip">
          <span>
            <strong>{current.date}</strong>
          </span>
          <span style={{ display: 'inline-flex', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--clay-strong)', fontWeight: 700 }}>
              ● {formatNumber(current.focusMinutes)} {en ? 'm' : 'د'} {en ? 'focus' : 'تركيز'}
            </span>
            <span style={{ color: 'var(--success)', fontWeight: 700 }}>
              ■ {formatNumber(current.tasksDone)} {en ? 'tasks done' : 'مهام منجزة'}
            </span>
          </span>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 5. Interactive Donut Breakdown SVG (Priority / Budget Categories)   */
/* ------------------------------------------------------------------ */
export interface DonutSlice {
  label: string
  value: number
  color: string
}

export function DonutBreakdownSvg({ slices, centerLabel, centerValue }: {
  slices: DonutSlice[]
  centerLabel: string
  centerValue: string
}) {
  const { formatNumber } = useI18n()
  const total = slices.reduce((sum, s) => sum + Math.max(0, s.value), 0)
  const radius = 44
  const circumference = 2 * Math.PI * radius
  let cumulative = 0

  return (
    <div className="pro-donut-wrap">
      <div style={{ position: 'relative', width: 120, height: 120, flex: 'none' }}>
        <svg width="120" height="120" viewBox="0 0 120 120" aria-label={centerLabel}>
          <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--paper-sunk)" strokeWidth="14" />
          {total > 0 && slices.filter((s) => s.value > 0).map((slice) => {
            const frac = slice.value / total
            const dash = frac * circumference
            const offset = -cumulative * circumference
            cumulative += frac
            return (
              <circle
                key={slice.label}
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth="14"
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={offset}
                transform="rotate(-90 60 60)"
              />
            )
          })}
        </svg>
        <div className="pro-ring-center">
          <span style={{ fontSize: 18, fontWeight: 900, color: 'var(--ink)', fontFamily: 'var(--font-numeric)' }}>{centerValue}</span>
          <span style={{ fontSize: 10, color: 'var(--ink-3)', fontWeight: 700 }}>{centerLabel}</span>
        </div>
      </div>

      <div className="pro-donut-legend">
        {slices.map((s) => (
          <div className="pro-donut-legend-row" key={s.label}>
            <span className="pro-donut-legend-label">
              <i className="pro-donut-legend-dot" style={{ background: s.color }} />
              {s.label}
            </span>
            <span style={{ fontFamily: 'var(--font-numeric)', fontWeight: 800, color: 'var(--ink)' }}>
              {formatNumber(s.value)} {total > 0 ? `(${Math.round((s.value / total) * 100)}%)` : ''}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 6. 24-Hour Peak Productivity Bar Chart SVG                          */
/* ------------------------------------------------------------------ */
export function PeakHoursChartSvg({ buckets }: { buckets: Array<{ hour: number; count: number }> }) {
  const { t } = useI18n()
  const max = Math.max(1, ...buckets.map((b) => b.count))
  const W = 480
  const H = 128
  const padB = 22
  const padT = 10
  const plotH = H - padB - padT
  const colW = W / 24

  return (
    <svg className="pro-svg-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('analyticsPeakHours')}>
      {buckets.map((b) => {
        const h = b.count > 0 ? Math.max(4, (b.count / max) * plotH) : 2
        const x = b.hour * colW + 3
        const y = padT + plotH - h
        const isPeak = b.count > 0 && b.count === max
        return (
          <g key={b.hour}>
            <rect
              x={x}
              y={y}
              width={Math.max(4, colW - 6)}
              height={h}
              rx="3"
              fill={isPeak ? 'var(--clay)' : b.count > 0 ? 'color-mix(in srgb, var(--clay) 55%, var(--dusty-blue))' : 'var(--paper-sunk)'}
            >
              <title>{`${String(b.hour).padStart(2, '0')}:00 — ${b.count}`}</title>
            </rect>
            {b.hour % 4 === 0 && (
              <text x={x + (colW - 6) / 2} y={H - 5} textAnchor="middle" fontSize="10" fill="var(--ink-4)" fontFamily="var(--font-numeric)">
                {String(b.hour).padStart(2, '0')}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
