import { useState, type ReactNode } from 'react'
import { buildSandboxedHtmlDoc } from '../services/appLivePatch'
import { downloadArtifact, generateFileArtifact } from '../services/pdfGenerator'

interface ParsedSegment {
  kind: 'text' | 'code'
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
    segments.push({ kind: 'code', lang: (match[1] || 'code').toLowerCase(), content: match[2].replace(/\n$/, '') })
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < raw.length) {
    segments.push({ kind: 'text', content: raw.slice(lastIndex) })
  }
  return segments
}

function renderInlineFormatting(line: string, keyPrefix: string): ReactNode[] {
  // Handle **bold** and `inline code` safely without innerHTML
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return <strong key={`${keyPrefix}-b-${i}`}>{tok.slice(2, -2)}</strong>
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return <code key={`${keyPrefix}-c-${i}`} className="ai-inline-code">{tok.slice(1, -1)}</code>
    }
    return tok
  })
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

function CodeBlockCard({ lang, code, en }: { lang: string; code: string; en: boolean }) {
  const [copied, setCopied] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const runnable = ['html', 'htm', 'svg', 'js', 'javascript'].includes(lang)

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

  const sandboxSource = lang === 'js' || lang === 'javascript'
    ? `<pre id="out" style="margin:0;white-space:pre-wrap;font-size:13px"></pre><script>
const out = document.getElementById('out');
const log = (...a) => { out.textContent += a.map(x => typeof x === 'object' ? JSON.stringify(x, null, 2) : String(x)).join(' ') + '\\n'; };
console.log = log; console.error = (...a) => log('ERROR:', ...a);
try { ${code.replace(/<\/script>/gi, '<\\/script>')} } catch (e) { log('ERROR:', e.message); }
</script>`
    : code

  return (
    <div className="ai-code-card" dir="ltr">
      <div className="ai-code-card__head">
        <span className="ai-code-card__lang">{(lang || 'code').toUpperCase()}</span>
        <div className="ai-code-card__actions">
          {runnable && (
            <button type="button" className="ai-code-btn ai-code-btn--run" onClick={() => setPreviewOpen((v) => !v)}>
              {previewOpen ? (en ? 'Hide' : 'إخفاء') : (en ? '▶ Run' : '▶ تشغيل')}
            </button>
          )}
          <button type="button" className="ai-code-btn" onClick={handleSave}>
            {en ? '⬇ Save' : '⬇ حفظ'}
          </button>
          <button type="button" className="ai-code-btn" onClick={() => { void handleCopy() }}>
            {copied ? (en ? '✓ Copied' : '✓ تم النسخ') : (en ? 'Copy' : 'نسخ')}
          </button>
        </div>
      </div>
      <pre className="ai-code-card__pre"><code>{code}</code></pre>
      {previewOpen && runnable && (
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

    // Markdown table block (`| Col 1 | Col 2 |`) — ignores `|` inside `O(|V|)` or inline code!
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

    if (trimmed.startsWith('### ')) {
      nodes.push(<h4 key={lIdx} className="ai-md__h3">{renderInlineFormatting(trimmed.slice(4), `${sIdx}-${lIdx}`)}</h4>)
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
          <span>•</span>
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
