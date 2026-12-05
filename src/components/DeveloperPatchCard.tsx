import { useEffect, useState } from 'react'
import { Card } from './Card'
import { Button } from './Button'
import { useI18n } from '../i18n/useI18n'
import {
  clearAllLivePatches,
  listLivePatches,
  removeLivePatch,
  subscribeLivePatches,
  toggleLivePatch,
  type AppLivePatch,
} from '../services/appLivePatch'
import {
  loadGitHubBridgeConfig,
  saveGitHubBridgeConfig,
  subscribeGitHubBridge,
} from '../services/githubCodeBridge'

export function DeveloperPatchCard() {
  const { language } = useI18n()
  const en = language === 'en'

  const [patches, setPatches] = useState<AppLivePatch[]>(listLivePatches)
  const [gh, setGh] = useState(loadGitHubBridgeConfig)
  const [owner, setOwner] = useState(gh.owner)
  const [repo, setRepo] = useState(gh.repo)
  const [branch, setBranch] = useState(gh.branch)
  const [token, setToken] = useState(gh.token)
  const [savedNotice, setSavedNotice] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)

  useEffect(() => subscribeLivePatches(() => setPatches(listLivePatches())), [])
  useEffect(() => subscribeGitHubBridge(() => {
    const next = loadGitHubBridgeConfig()
    setGh(next)
  }), [])

  const handleSaveGh = () => {
    const next = saveGitHubBridgeConfig({ owner, repo, branch, token })
    setGh(next)
    setSavedNotice(en ? 'GitHub Code Bridge saved locally on this device.' : 'تم حفظ إعدادات ربط GitHub محلياً على جهازك فقط.')
    window.setTimeout(() => setSavedNotice(''), 2500)
  }

  return (
    <Card className="settings-card">
      <h2 className="section-head__title">
        {en ? 'AI Live App Patches & GitHub Code Bridge' : 'تعديلات الـ AI الحية وربط أكواد GitHub'}
      </h2>
      <p className="t-sm t-muted" style={{ marginTop: 4 }}>
        {en
          ? 'Inspect, toggle, or undo live CSS & custom widgets created by the AI, and manage direct source code access to your GitHub repo.'
          : 'راجع أو فعّل أو امسح التعديلات الحية (CSS والأدوات المخصصة) اللي الـ AI عدّلها في التطبيق، وتحكم في ربط الكود المصدري على GitHub.'}
      </p>

      {/* Live App Patches List */}
      <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="row row--between">
          <strong className="t-sm">
            {en ? `Live Patches & Widgets (${patches.length})` : `التعديلات الحية والأدوات (${patches.length})`}
          </strong>
          {patches.length > 0 && (
            <Button size="sm" variant="danger" onClick={() => clearAllLivePatches()}>
              {en ? 'Reset All' : 'مسح الكل'}
            </Button>
          )}
        </div>

        {patches.length === 0 ? (
          <p className="t-xs t-muted">
            {en
              ? 'No live AI patches yet. Ask the AI: "Apply a neon cyber glass style to the app" or "Build a currency converter widget on my dashboard".'
              : 'مفيش تعديلات حية لسه. جرّب تقول للـ AI: «طبّق ستايل نيون سايبر على التطبيق» أو «اعمل أداة حساب مصاريف تفاعلية وركبها في الرئيسية».'}
          </p>
        ) : (
          patches.map((p) => (
            <div
              key={p.id}
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px solid var(--line)',
                background: 'var(--paper-sunk)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
                <div>
                  <span className="t-xs" style={{ fontWeight: 700, color: 'var(--clay)', marginInlineEnd: 6 }}>
                    [{p.kind.toUpperCase()}]
                  </span>
                  <strong className="t-sm">{p.name}</strong>
                  {p.description && <p className="t-xs t-muted" style={{ marginTop: 2 }}>{p.description}</p>}
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <Button size="sm" variant="ghost" onClick={() => setExpandedId((cur) => (cur === p.id ? null : p.id))}>
                    {expandedId === p.id ? (en ? 'Hide code' : 'إخفاء الكود') : (en ? 'Code' : 'الكود')}
                  </Button>
                  <Button size="sm" variant={p.enabled ? 'primary' : 'ghost'} onClick={() => toggleLivePatch(p.id)}>
                    {p.enabled ? (en ? 'ON' : 'مفعّل') : (en ? 'OFF' : 'متوقف')}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => removeLivePatch(p.id)}>
                    ✕
                  </Button>
                </div>
              </div>
              {expandedId === p.id && (
                <pre
                  dir="ltr"
                  style={{
                    margin: 0,
                    padding: 10,
                    borderRadius: 8,
                    background: '#0f172a',
                    color: '#e2e8f0',
                    fontSize: 11.5,
                    maxHeight: 180,
                    overflow: 'auto',
                  }}
                >
                  <code>{p.code}</code>
                </pre>
              )}
            </div>
          ))
        )}
      </div>

      {/* GitHub Source Code Bridge */}
      <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="row row--between" style={{ flexWrap: 'wrap', gap: 6 }}>
          <strong className="t-sm">{en ? 'GitHub Source Code Bridge' : 'ربط الكود المصدري على GitHub'}</strong>
          <span className="t-xs" style={{ color: gh.token ? 'var(--sage, #10b981)' : 'var(--ink-muted)', fontWeight: 600 }}>
            {gh.token
              ? (en ? '● Read + Commit Ready' : '● قراءة + تعديل وCommit مفعّل')
              : (en ? '○ Public Read-Only Active (No Token Needed)' : '○ قراءة الأكواد مفعّلة مجاناً بدون Token')}
          </span>
        </div>
        <p className="t-xs t-muted">
          {en
            ? 'The AI can read any file in your public repo immediately. Add an optional Fine-Grained GitHub Token (Contents: Read & Write) to let the AI commit real code edits to new branches after your confirmation. Stored locally only.'
            : 'الـ AI يقدر يقرأ كل ملفات كود التطبيق على GitHub فوراً بدون أي Token. لو عايزه يعدّل ويعمل Commit حقيقي على GitHub (بعد موافقتك)، أضف Fine-Grained Token هنا — يُحفظ محلياً على جهازك فقط.'}
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8 }}>
          <label className="field">
            <span className="field__label">{en ? 'Owner' : 'المالك'}</span>
            <input className="input" value={owner} onChange={(e) => setOwner(e.target.value)} dir="ltr" />
          </label>
          <label className="field">
            <span className="field__label">{en ? 'Repository' : 'المستودع'}</span>
            <input className="input" value={repo} onChange={(e) => setRepo(e.target.value)} dir="ltr" />
          </label>
          <label className="field">
            <span className="field__label">{en ? 'Branch' : 'الفرع'}</span>
            <input className="input" value={branch} onChange={(e) => setBranch(e.target.value)} dir="ltr" />
          </label>
        </div>

        <label className="field">
          <span className="field__label">{en ? 'Optional GitHub Token (for real commits)' : 'GitHub Token اختياري (للكتابة والـ Commit)'}</span>
          <input
            className="input"
            type="password"
            autoComplete="off"
            placeholder="github_pat_..."
            value={token}
            onChange={(e) => setToken(e.target.value)}
            dir="ltr"
          />
        </label>

        <div className="row" style={{ gap: 8 }}>
          <Button size="sm" variant="primary" onClick={handleSaveGh}>
            {en ? 'Save Code Bridge' : 'حفظ ربط GitHub'}
          </Button>
          {gh.token && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setToken('')
                saveGitHubBridgeConfig({ token: '' })
              }}
            >
              {en ? 'Clear Token' : 'مسح الـ Token'}
            </Button>
          )}
        </div>
        {savedNotice && <p className="t-xs" style={{ color: 'var(--clay)', fontWeight: 600 }}>{savedNotice}</p>}
      </div>
    </Card>
  )
}
