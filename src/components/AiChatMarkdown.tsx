import { useState, type ReactNode } from 'react'
import { buildSandboxedHtmlDoc } from '../services/appLivePatch'
import { downloadArtifact, generateFileArtifact } from '../services/pdfGenerator'
import { runCloudPython } from '../services/aiCloudActions'
import {
  BarChartIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  PlayIcon,
  TerminalIcon,
} from './icons'

interface ParsedSegment {
  kind: 'text' | 'code' | 'chart'
  content: string
  lang?: string
}

function splitMarkdownSegments(raw: string): ParsedSegment[] {
  const segments: ParsedSegment[] = []
  const regex = /```([a-zA-Z0-9_+-]*)\s*\n([\s\S]*?)```/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', content: raw.slice(lastIndex, match.index) })
    }
    const lang = (match[1] || 'code').toLowerCase()
    const body = match[2].replace(/\n$/, '')
    if (lang === 'chart') {
      segments.push({ kind: 'chart', lang, content: body })
    } else {
      segments.push({ kind: 'code', lang, content: body })
    }
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < raw.length) {
    segments.push({ kind: 'text', content: raw.slice(lastIndex) })
  }
  return segments
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

function shortHost(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

function renderInlineFormatting(line: string, keyPrefix: string): ReactNode[] {
  // Handle [Label](https://...), bare https://... URLs, **bold**, *italic*, and `inline code` safely without innerHTML
  const regex = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()]+|\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g
  const nodes: ReactNode[] = []
  let last = 0
  let m: RegExpExecArray | null
  let idx = 0

  while ((m = regex.exec(line)) !== null) {
    if (m.index > last) nodes.push(line.slice(last, m.index))
    const tok = m[0]

    // Markdown link [Label](url)
    const mdLink = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(tok)
    if (mdLink && isSafeHttpUrl(mdLink[2])) {
      nodes.push(
        <a
          key={`${keyPrefix}-lnk-${idx}`}
          href={mdLink[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="ai-inline-link"
        >
          <span>{mdLink[1]}</span>
          <ExternalLinkIcon size={12} />
        </a>,
      )
    } else if (/^https?:\/\//i.test(tok)) {
      const cleaned = tok.replace(/[.,;:!?)\]]+$/, '')
      const trailing = tok.slice(cleaned.length)
      if (isSafeHttpUrl(cleaned)) {
        nodes.push(
          <a
            key={`${keyPrefix}-url-${idx}`}
            href={cleaned}
            target="_blank"
            rel="noopener noreferrer"
            className="ai-inline-link"
          >
            <span>{shortHost(cleaned)}</span>
            <ExternalLinkIcon size={12} />
          </a>,
        )
        if (trailing) nodes.push(trailing)
      } else {
        nodes.push(tok)
      }
    } else if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      nodes.push(<strong key={`${keyPrefix}-b-${idx}`}>{tok.slice(2, -2)}</strong>)
    } else if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      nodes.push(<code key={`${keyPrefix}-c-${idx}`} className="ai-inline-code">{tok.slice(1, -1)}</code>)
    } else if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      nodes.push(<em key={`${keyPrefix}-i-${idx}`}>{tok.slice(1, -1)}</em>)
    } else {
      nodes.push(tok)
    }
    last = m.index + tok.length
    idx += 1
  }
  if (last < line.length) nodes.push(line.slice(last))
  return nodes
}

const LANG_EXT: Record<string, string> = {
  typescript: 'ts',
  ts: 'ts',
  tsx: 'tsx',
  javascript: 'js',
  js: 'js',
  jsx: 'jsx',
  python: 'py',
  py: 'py',
  html: 'html',
  css: 'css',
  json: 'json',
  sql: 'sql',
  cpp: 'cpp',
  c: 'c',
  java: 'java',
  csharp: 'cs',
  cs: 'cs',
  bash: 'sh',
  sh: 'sh',
  powershell: 'ps1',
  ps1: 'ps1',
  markdown: 'md',
  md: 'md',
}

interface ChartSpec {
  type?: 'bar' | 'line'
  title?: string
  unit?: string
  data: Array<{ label: string; value: number }>
}

function InlineChartCard({ rawJson, en }: { rawJson: string; en: boolean }) {
  let spec: ChartSpec | null = null
  try {
    const parsed = JSON.parse(rawJson) as Partial<ChartSpec>
    if (Array.isArray(parsed.data) && parsed.data.length > 0) {
      spec = {
        type: parsed.type === 'line' ? 'line' : 'bar',
        title: typeof parsed.title === 'string' ? parsed.title : (en ? 'Statistics Chart' : 'رسم بياني إحصائي'),
        unit: typeof parsed.unit === 'string' ? parsed.unit : '',
        data: parsed.data
          .slice(0, 12)
          .map((d) => ({ label: String(d.label ?? ''), value: Number(d.value) || 0 })),
      }
    }
  } catch {
    spec = null
  }
  if (!spec) return <pre className="ai-code-card__pre"><code>{rawJson}</code></pre>

  const maxVal = Math.max(1, ...spec.data.map((d) => d.value))
  const W = 440
  const H = 180
  const padL = 22
  const padR = 22
  const padT = 22
  const padB = 34
  const plotW = W - padL - padR
  const plotH = H - padT - padB
  const step = plotW / Math.max(1, spec.data.length)

  return (
    <div className="ai-chart-card">
      <div className="ai-chart-card__head">
        <BarChartIcon size={15} />
        <span>{spec.title}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="ai-chart-svg" role="img" aria-label={spec.title}>
        <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="var(--line-strong)" strokeWidth="1" />
        {spec.type === 'line' ? (
          <>
            <polyline
              fill="none"
              stroke="var(--clay)"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={spec.data.map((d, i) => {
                const x = padL + i * step + step / 2
                const y = padT + plotH - (d.value / maxVal) * plotH
                return `${x},${y}`
              }).join(' ')}
            />
            {spec.data.map((d, i) => {
              const x = padL + i * step + step / 2
              const y = padT + plotH - (d.value / maxVal) * plotH
              return (
                <g key={i}>
                  <circle cx={x} cy={y} r="4.2" fill="var(--clay)" stroke="var(--paper-2)" strokeWidth="2" />
                  <text x={x} y={y - 8} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--ink-2)">
                    {d.value}{spec!.unit}
                  </text>
                  <text x={x} y={H - 12} textAnchor="middle" fontSize="9.5" fill="var(--ink-3)">
                    {d.label.length > 13 ? `${d.label.slice(0, 12)}…` : d.label}
                  </text>
                </g>
              )
            })}
          </>
        ) : (
          spec.data.map((d, i) => {
            const barW = Math.min(34, step * 0.62)
            const x = padL + i * step + (step - barW) / 2
            const bh = Math.max(4, (d.value / maxVal) * plotH)
            const y = padT + plotH - bh
            return (
              <g key={i}>
                <rect x={x} y={y} width={barW} height={bh} rx="6" fill="var(--clay)" opacity="0.9" />
                <text x={x + barW / 2} y={y - 6} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--ink-2)">
                  {d.value}{spec!.unit}
                </text>
                <text x={x + barW / 2} y={H - 12} textAnchor="middle" fontSize="9.5" fill="var(--ink-3)">
                  {d.label.length > 13 ? `${d.label.slice(0, 12)}…` : d.label}
                </text>
              </g>
            )
          })
        )}
      </svg>
    </div>
  )
}

function CodeBlockCard({ lang, code, en }: { lang: string; code: string; en: boolean }) {
  const [copied, setCopied] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [pyRunning, setPyRunning] = useState(false)
  const [pyResult, setPyResult] = useState<{ ok: boolean; stdout: string } | null>(null)

  const isWebRunnable = ['html', 'htm', 'svg', 'js', 'javascript'].includes(lang)
  const isPython = lang === 'python' || lang === 'py'

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch { /* ignore */ }
  }

  const handleSave = () => {
    const ext = LANG_EXT[lang] || 'txt'
    const art = generateFileArtifact({ filename: `ai-snippet.${ext}`, content: code })
    downloadArtifact(art)
  }

  const handleRunPython = async () => {
    setPyRunning(true)
    try {
      const res = await runCloudPython(code)
      setPyResult({ ok: res.ok, stdout: res.stdout || (en ? '(No stdout output)' : '(لا يوجد مخرجات نصية)') })
    } catch (err) {
      setPyResult({ ok: false, stdout: err instanceof Error ? err.message : 'Python execution failed' })
    } finally {
      setPyRunning(false)
    }
  }

  const sandboxSource = lang === 'js' || lang === 'javascript'
    ? `<pre id="out" style="margin:0;white-space:pre-wrap;font:13px ui-monospace,monospace"></pre><script>
const out = document.getElementById('out');
const log = (...a) => { out.textContent += a.map(x => typeof x === 'object' ? JSON.stringify(x, null, 2) : String(x)).join(' ') + '\\n'; };
console.log = log; console.error = (...a) => log('ERROR:', ...a);
try { ${code.replace(/<\/script>/gi, '<\\/script>')} } catch (e) { log('ERROR:', e.message); }
</script>`
    : code

  return (
    <div className="ai-code-card" dir="ltr">
      <div className="ai-code-card__head">
        <span className="ai-code-card__lang">
          <TerminalIcon size={13} />
          <span>{(lang || 'code').toUpperCase()}</span>
        </span>
        <div className="ai-code-card__actions">
          {isWebRunnable && (
            <button type="button" className="ai-code-btn ai-code-btn--run" onClick={() => setPreviewOpen((v) => !v)}>
              <PlayIcon size={12} />
              <span>{previewOpen ? (en ? 'Hide' : 'إخفاء') : (en ? 'Run' : 'تشغيل')}</span>
            </button>
          )}
          {isPython && (
            <button type="button" className="ai-code-btn ai-code-btn--run" disabled={pyRunning} onClick={() => { void handleRunPython() }}>
              <PlayIcon size={12} />
              <span>{pyRunning ? (en ? 'Running…' : 'جاري التشغيل…') : (en ? 'Run Python' : 'تشغيل Python')}</span>
            </button>
          )}
          <button type="button" className="ai-code-btn" onClick={handleSave}>
            <DownloadIcon size={12} />
            <span>{en ? 'Save' : 'حفظ'}</span>
          </button>
          <button type="button" className="ai-code-btn" onClick={() => { void handleCopy() }}>
            {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
            <span>{copied ? (en ? 'Copied' : 'تم النسخ') : (en ? 'Copy' : 'نسخ')}</span>
          </button>
        </div>
      </div>
      <pre className="ai-code-card__pre"><code>{code}</code></pre>
      {previewOpen && isWebRunnable && (
        <div className="ai-sandbox-wrap">
          <iframe
            title="AI Live Code Sandbox"
            sandbox="allow-scripts"
            srcDoc={buildSandboxedHtmlDoc(sandboxSource, true)}
            className="ai-sandbox-frame"
            style={{ height: 220 }}
          />
        </div>
      )}
      {pyResult && (
        <div className={`ai-code-terminal ${pyResult.ok ? '' : 'ai-code-terminal--err'}`}>
          <div className="ai-code-terminal__head">
            <span>{en ? 'Python Output' : 'مخرجات Python'}</span>
            <span>{pyResult.ok ? 'OK' : 'ERROR'}</span>
          </div>
          <pre>{pyResult.stdout}</pre>
        </div>
      )}
    </div>
  )
}

function splitMarkdownTableRow(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells: string[] = []
  let current = ''
  let parenDepth = 0
  let inCode = false
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i]
    if (ch === '\\' && inner[i + 1] === '|') {
      current += '|'
      i += 1
      continue
    }
    if (ch === '`') inCode = !inCode
    else if (!inCode && (ch === '(' || ch === '[')) parenDepth += 1
    else if (!inCode && (ch === ')' || ch === ']')) parenDepth = Math.max(0, parenDepth - 1)
    if (ch === '|' && !inCode && parenDepth === 0) {
      cells.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  cells.push(current.trim())
  return cells
}

function renderTextLines(rawText: string, sIdx: number): ReactNode[] {
  const lines = rawText.split('\n')
  const nodes: ReactNode[] = []
  let lIdx = 0

  while (lIdx < lines.length) {
    const line = lines[lIdx]
    const trimmed = line.trim()
    if (!trimmed) {
      nodes.push(<div key={lIdx} style={{ height: 6 }} />)
      lIdx += 1
      continue
    }

    if (trimmed.startsWith('|') && trimmed.endsWith('|') && splitMarkdownTableRow(trimmed).length >= 2) {
      const startIdx = lIdx
      const rows: string[][] = []
      while (lIdx < lines.length) {
        const t = lines[lIdx].trim()
        if (!t.startsWith('|') || !t.endsWith('|')) break
        const cells = splitMarkdownTableRow(t)
        const isSep = cells.every((c) => /^:?-{2,}:?$/.test(c))
        if (!isSep) rows.push(cells)
        lIdx += 1
      }
      if (rows.length > 0) {
        const header = rows[0]
        const body = rows.slice(1)
        nodes.push(
          <div key={`tbl-${sIdx}-${startIdx}`} className="ai-md-table-wrap">
            <table className="ai-md-table">
              <thead>
                <tr>
                  {header.map((cell, ci) => (
                    <th key={ci}>{renderInlineFormatting(cell, `${sIdx}-th-${startIdx}-${ci}`)}</th>
                  ))}
                </tr>
              </thead>
              {body.length > 0 && (
                <tbody>
                  {body.map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => (
                        <td key={ci}>{renderInlineFormatting(cell, `${sIdx}-td-${startIdx}-${ri}-${ci}`)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
          </div>,
        )
        continue
      }
    }

    if (trimmed.startsWith('![')) {
      const imgM = /^!\[([^\]]*)\]\((https?:\/\/[^\s)]+|data:image\/[^\s)]+)\)$/.exec(trimmed)
      if (imgM) {
        nodes.push(
          <figure key={`img-${sIdx}-${lIdx}`} className="ai-md__figure">
            <img src={imgM[2]} alt={imgM[1] || 'AI image'} className="ai-md__img" loading="lazy" />
            {imgM[1] && <figcaption className="t-xs t-muted">{imgM[1]}</figcaption>}
          </figure>,
        )
        lIdx += 1
        continue
      }
    }

    if (trimmed.startsWith('### ')) {
      nodes.push(<h4 key={lIdx} className="ai-md__h3">{renderInlineFormatting(trimmed.slice(4), `${sIdx}-${lIdx}`)}</h4>)
    } else if (/^[-*_]{3,}$/.test(trimmed)) {
      nodes.push(<hr key={lIdx} className="ai-md__hr" />)
    } else if (trimmed.startsWith('## ')) {
      nodes.push(<h3 key={lIdx} className="ai-md__h2">{renderInlineFormatting(trimmed.slice(3), `${sIdx}-${lIdx}`)}</h3>)
    } else if (trimmed.startsWith('# ')) {
      nodes.push(<h3 key={lIdx} className="ai-md__h1">{renderInlineFormatting(trimmed.slice(2), `${sIdx}-${lIdx}`)}</h3>)
    } else if (trimmed.startsWith('> ')) {
      nodes.push(<blockquote key={lIdx} className="ai-md__quote">{renderInlineFormatting(trimmed.slice(2), `${sIdx}-${lIdx}`)}</blockquote>)
    } else if (/^\d+[.)]\s+/.test(trimmed)) {
      const m = /^(\d+)[.)]\s+(.+)$/.exec(trimmed)
      nodes.push(
        <div key={lIdx} className="ai-md__li">
          <span className="ai-md__num">{m ? `${m[1]}.` : '1.'}</span>
          <span>{renderInlineFormatting(m ? m[2] : trimmed, `${sIdx}-${lIdx}`)}</span>
        </div>,
      )
    } else if (/^[-*•]\s+/.test(trimmed)) {
      nodes.push(
        <div key={lIdx} className="ai-md__li">
          <span className="ai-md__bullet" aria-hidden="true" />
          <span>{renderInlineFormatting(trimmed.replace(/^[-*•]\s+/, ''), `${sIdx}-${lIdx}`)}</span>
        </div>,
      )
    } else {
      nodes.push(<p key={lIdx} className="ai-md__p">{renderInlineFormatting(line, `${sIdx}-${lIdx}`)}</p>)
    }
    lIdx += 1
  }
  return nodes
}

export function AiChatMarkdown({ text, en }: { text: string; en: boolean }) {
  const segments = splitMarkdownSegments(text)
  return (
    <div className="ai-md">
      {segments.map((seg, sIdx) => {
        if (seg.kind === 'chart') {
          return <InlineChartCard key={`chart-${sIdx}`} rawJson={seg.content} en={en} />
        }
        if (seg.kind === 'code') {
          return <CodeBlockCard key={`code-${sIdx}`} lang={seg.lang || 'code'} code={seg.content} en={en} />
        }
        return (
          <div key={`txt-${sIdx}`} className="ai-md__text">
            {renderTextLines(seg.content, sIdx)}
          </div>
        )
      })}
    </div>
  )
}
