import { useEffect, useState } from 'react'
import { Button } from './Button'
import { CloseIcon, ExternalLinkIcon, TerminalIcon, TrashIcon, ZapBoltIcon } from './icons'
import {
  listAiCodeCommits,
  loadGitHubBridgeConfig,
  saveGitHubBridgeConfig,
  subscribeGitHubBridge,
  type AiCodeCommitRecord,
} from '../services/githubCodeBridge'
import {
  clearAllLivePatches,
  listLivePatches,
  removeLivePatch,
  subscribeLivePatches,
  type AppLivePatch,
} from '../services/appLivePatch'

export function CodeControlModal({
  open,
  en,
  onClose,
  onRunPrompt,
}: {
  open: boolean
  en: boolean
  onClose: () => void
  onRunPrompt: (prompt: string) => void
}) {
  const [tab, setTab] = useState<'github' | 'live'>('github')
  const [gh, setGh] = useState(loadGitHubBridgeConfig)
  const [commits, setCommits] = useState<AiCodeCommitRecord[]>(listAiCodeCommits)
  const [patches, setPatches] = useState<AppLivePatch[]>(listLivePatches)
  const [owner, setOwner] = useState(gh.owner)
  const [repo, setRepo] = useState(gh.repo)
  const [branch, setBranch] = useState(gh.branch)
  const [token, setToken] = useState(gh.token)
  const [savedMsg, setSavedMsg] = useState('')

  useEffect(() => subscribeGitHubBridge(() => {
    const next = loadGitHubBridgeConfig()
    setGh(next)
    setCommits(listAiCodeCommits())
  }), [])

  useEffect(() => subscribeLivePatches(() => setPatches(listLivePatches())), [])

  if (!open) return null

  const connected = Boolean(gh.token)

  const handleSaveGitHub = () => {
    saveGitHubBridgeConfig({
      owner: owner.trim() || 'Mohamedtarek100',
      repo: repo.trim() || 'al-helm',
      branch: branch.trim() || 'master',
      token: token.trim(),
    })
    setSavedMsg(en ? 'Saved GitHub Code Bridge ✓' : 'تم حفظ ربط كود التطبيق بنجاح ✓')
    window.setTimeout(() => setSavedMsg(''), 2400)
  }

  const quickCommands = en
    ? [
        { label: 'Inspect app home code', prompt: 'Search and read the main HomePage code in my GitHub repo and explain how to improve it' },
        { label: 'Live theme CSS tweak', prompt: 'Apply a sleek live CSS patch that makes dashboard cards subtly elevated with crisp emerald accents' },
        { label: 'Add custom Dashboard widget', prompt: 'Create a live interactive Daily Coding Motivation & Streak widget on my Home dashboard' },
      ]
    : [
        { label: 'فحص كود الصفحة الرئيسية', prompt: 'ابحث واقرأ كود الصفحة الرئيسية HomePage.tsx من ريبو التطبيق واقترح تحسينات عملية' },
        { label: 'تعديل شكل التطبيق فوراً (Live CSS)', prompt: 'طبّق تعديل CSS فوري يخلي كروت التطبيق أكثر فخامة وتناسقاً مع حواف مضيئة ناعمة' },
        { label: 'إضافة ويدجت مخصص للرئيسية', prompt: 'اعمل ويدجت تفاعلي مخصص على الصفحة الرئيسية يعرض عدّاد أهداف اليوم وتحفيز سريع' },
      ]

  return (
    <div className="ai-modal-backdrop" role="dialog" aria-modal="true" aria-label={en ? 'AI Code Control Studio' : 'التحكم في كود التطبيق'} onClick={onClose}>
      <div className="ai-modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="ai-modal-sheet__head">
          <div className="row" style={{ gap: 8 }}>
            <TerminalIcon size={18} style={{ color: 'var(--clay)' }} />
            <div>
              <strong className="t-sm">{en ? 'AI App Code Control Studio' : 'استوديو التحكم في أكواد التطبيق'}</strong>
              <p className="t-xs t-muted">
                {en
                  ? 'Every code edit shows a visual diff and requires your explicit approval first.'
                  : 'أي تعديل في الكود يعرض لك الفروقات (Diff) أولاً ولا يُنفّذ إلا بأمرك وموافقتك.'}
              </p>
            </div>
          </div>
          <button type="button" className="ai-hdr-btn" aria-label={en ? 'Close' : 'إغلاق'} onClick={onClose}>
            <CloseIcon size={17} />
          </button>
        </div>

        <div className="ai-modal-tabs">
          <button
            type="button"
            className={`ai-modal-tab ${tab === 'github' ? 'ai-modal-tab--active' : ''}`}
            onClick={() => setTab('github')}
          >
            {en ? 'GitHub Source Repo' : 'كود GitHub الحقيقي'}
            <span className={`ai-status-dot ${connected ? 'ai-status-dot--on' : ''}`} />
          </button>
          <button
            type="button"
            className={`ai-modal-tab ${tab === 'live' ? 'ai-modal-tab--active' : ''}`}
            onClick={() => setTab('live')}
          >
            {en ? `Live Patches (${patches.length})` : `تعديلات فورية (${patches.length})`}
          </button>
        </div>

        <div className="ai-modal-sheet__body">
          {tab === 'github' && (
            <div className="ai-form-stack">
              <div className="ai-info-banner">
                <span className="t-xs">
                  {connected
                    ? (en
                        ? `Connected to ${gh.owner}/${gh.repo} (${gh.branch}). AI can read, search, propose visual diffs, commit to ai-edit branches, and open PRs upon your approval.`
                        : `متصل بـ ${gh.owner}/${gh.repo} (${gh.branch}). الـ AI يقدر يقرأ الكود، يبحث، يعرضلك Diff قبل الموافقة، ويرفع Commits و Pull Requests بأمرك.`)
                    : (en
                        ? `Read & Search work now on ${gh.owner}/${gh.repo}. Add a GitHub Fine-Grained Token (Contents + Pull Requests: Read & Write) below so AI can commit approved code edits directly!`
                        : `القراءة والبحث شغالين الآن على ${gh.owner}/${gh.repo}. أضف GitHub Token (صلاحية Contents و Pull Requests) عشان الـ AI يطبّق التعديلات ويرفعها بموافقتك.`)}
                </span>
              </div>

              <div className="ai-two-col">
                <label className="ai-field">
                  <span className="t-xs t-muted">{en ? 'GitHub Owner' : 'اسم الحساب'}</span>
                  <input className="input" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Mohamedtarek100" />
                </label>
                <label className="ai-field">
                  <span className="t-xs t-muted">{en ? 'Repository' : 'الريبو'}</span>
                  <input className="input" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="al-helm" />
                </label>
              </div>

              <div className="ai-two-col">
                <label className="ai-field">
                  <span className="t-xs t-muted">{en ? 'Base Branch' : 'الفرع الأساسي'}</span>
                  <input className="input" value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="master" />
                </label>
                <label className="ai-field">
                  <span className="t-xs t-muted">{en ? 'Fine-Grained PAT (Local Only)' : 'GitHub Token (محلي فقط)'}</span>
                  <input
                    className="input"
                    type="password"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="github_pat_..."
                  />
                </label>
              </div>

              <div className="row row--between row--wrap" style={{ gap: 8 }}>
                <a
                  href="https://github.com/settings/personal-access-tokens/new"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ai-link-btn"
                >
                  <ExternalLinkIcon size={13} />
                  <span>{en ? 'Create GitHub Token' : 'إنشاء GitHub Token'}</span>
                </a>
                <div className="row" style={{ gap: 6 }}>
                  {savedMsg && <span className="t-xs" style={{ color: 'var(--clay)', fontWeight: 700 }}>{savedMsg}</span>}
                  <Button size="sm" variant="primary" onClick={handleSaveGitHub}>
                    {en ? 'Save Connection' : 'حفظ الربط'}
                  </Button>
                </div>
              </div>

              <div className="ai-section-block">
                <strong className="t-xs">{en ? 'Quick Code Commands' : 'أوامر تعديل سريعة'}</strong>
                <div className="ai-chip-wrap">
                  {quickCommands.map((cmd) => (
                    <button
                      key={cmd.label}
                      type="button"
                      className="ai-quick-chip"
                      onClick={() => { onClose(); onRunPrompt(cmd.prompt) }}
                    >
                      <ZapBoltIcon size={12} />
                      <span>{cmd.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {commits.length > 0 && (
                <div className="ai-section-block">
                  <strong className="t-xs">{en ? `Recent AI Commits (${commits.length})` : `آخر تعديلات الـ AI (${commits.length})`}</strong>
                  <div className="ai-list-stack">
                    {commits.slice(0, 8).map((c) => (
                      <div key={c.commitSha || c.at} className="ai-list-row">
                        <div style={{ minWidth: 0 }}>
                          <div className="t-xs" style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.path}</div>
                          <div className="t-xs t-muted">{c.message} · <code>{c.branch}</code></div>
                        </div>
                        <a href={c.prUrl || c.compareUrl} target="_blank" rel="noopener noreferrer" className="ai-link-btn">
                          <ExternalLinkIcon size={12} />
                          <span>{c.prUrl ? 'PR' : 'Diff'}</span>
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'live' && (
            <div className="ai-form-stack">
              <p className="t-xs t-muted">
                {en
                  ? 'Live CSS styles and custom widgets take effect immediately on your app with 1-tap rollback.'
                  : 'تعديلات الشكل (Live CSS) والويدجت المخصصة تتطبّق لحظياً على تطبيقك وتقدر تلغي أي واحد بضغطة.'}
              </p>
              {patches.length === 0 ? (
                <div className="ai-info-banner">
                  <span className="t-xs t-muted">
                    {en ? 'No active live patches yet. Ask the AI to customize your theme or add a custom widget!' : 'مفيش تعديلات فورية نشطة حالياً — اطلب من الـ AI يعدّل أي شكل أو يضيف ويدجت للتطبيق!'}
                  </span>
                </div>
              ) : (
                <>
                  <div className="ai-list-stack">
                    {patches.map((p) => (
                      <div key={p.id} className="ai-list-row">
                        <div style={{ minWidth: 0 }}>
                          <div className="t-xs" style={{ fontWeight: 700 }}>{p.name}</div>
                          <div className="t-xs t-muted">{p.kind.toUpperCase()} · {p.createdAt.slice(0, 10)}</div>
                        </div>
                        <button type="button" className="ai-mini-icon" title={en ? 'Rollback' : 'تراجع'} onClick={() => removeLivePatch(p.id)}>
                          <TrashIcon size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="row row--end">
                    <Button size="sm" variant="danger" onClick={() => clearAllLivePatches()}>
                      {en ? 'Rollback All Live Patches' : 'إلغاء كل التعديلات الفورية'}
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
