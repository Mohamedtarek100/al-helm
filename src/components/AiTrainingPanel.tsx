import { useEffect, useRef, useState } from 'react'
import { Button } from './Button'
import { useI18n } from '../i18n/useI18n'
import {
  addBrainFact,
  addBrainQa,
  addBrainSkill,
  clearAiBrain,
  deleteBrainItem,
  exportAiBrainJson,
  getBrainStats,
  importAiBrainJson,
  ingestDocumentIntoBrain,
  listBrainItems,
  subscribeAiBrain,
  type AiBrainItem,
} from '../services/aiMemory'
import { processUploadedFile } from '../services/aiAttachments'
import { downloadArtifact, generateFileArtifact } from '../services/pdfGenerator'
import { loadAiConfig, saveAiConfig, subscribeAiConfig } from '../services/aiConfig'

type TrainTab = 'fact' | 'qa' | 'skill' | 'docs'

export function AiTrainingPanel({ onClose }: { onClose: () => void }) {
  const { language } = useI18n()
  const en = language === 'en'
  const [tab, setTab] = useState<TrainTab>('fact')
  const [items, setItems] = useState<AiBrainItem[]>(listBrainItems)
  const [stats, setStats] = useState(getBrainStats)
  const [autoLearn, setAutoLearn] = useState(() => loadAiConfig().autoLearnEnabled)

  const [factText, setFactText] = useState('')
  const [qaQ, setQaQ] = useState('')
  const [qaA, setQaA] = useState('')
  const [skillTrigger, setSkillTrigger] = useState('')
  const [skillCmd, setSkillCmd] = useState('')
  const [docName, setDocName] = useState('')
  const [docBody, setDocBody] = useState('')
  const [notice, setNotice] = useState('')
  const [feeding, setFeeding] = useState(false)

  const docFileRef = useRef<HTMLInputElement>(null)
  const importJsonRef = useRef<HTMLInputElement>(null)

  useEffect(() => subscribeAiBrain(() => {
    setItems(listBrainItems())
    setStats(getBrainStats())
  }), [])
  useEffect(() => subscribeAiConfig(() => setAutoLearn(loadAiConfig().autoLearnEnabled)), [])

  const flash = (msg: string) => {
    setNotice(msg)
    window.setTimeout(() => setNotice(''), 3000)
  }

  const handleFeedFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setFeeding(true)
    try {
      let totalChunks = 0
      for (const f of Array.from(files).slice(0, 6)) {
        const att = await processUploadedFile(f)
        if (att.textContent) {
          const res = ingestDocumentIntoBrain(att.name, att.textContent)
          totalChunks += res.chunksAdded
        }
      }
      flash(en ? `Trained AI Brain on ${totalChunks} indexed chunk(s) ✓` : `تم تدريب عقلك الذكي على ${totalChunks} فقرة معرفية ✓`)
    } finally {
      setFeeding(false)
    }
  }

  const handleExport = () => {
    const art = generateFileArtifact({
      filename: `4ulife-ai-brain-${new Date().toISOString().slice(0, 10)}.json`,
      content: exportAiBrainJson(),
      mimeType: 'application/json;charset=utf-8',
    })
    downloadArtifact(art)
    flash(en ? 'Exported AI Brain JSON ✓' : 'تم تصدير ملف ذاكرة الـ AI ✓')
  }

  const handleImport = async (file?: File) => {
    if (!file) return
    try {
      const txt = await file.text()
      const count = importAiBrainJson(txt)
      flash(en ? `Imported ${count} trained item(s) ✓` : `تم استيراد ${count} عنصر تدريب ✓`)
    } catch {
      flash(en ? 'Invalid brain JSON file.' : 'ملف غير صالح.')
    }
  }

  return (
    <div className="ai-train-panel">
      <div className="row row--between" style={{ gap: 8, marginBottom: 8 }}>
        <div>
          <strong className="t-sm">🧠 {en ? 'Personal AI Brain & Continuous Auto-Learning' : 'الذاكرة الشخصية والتعلم التلقائي المستمر'}</strong>
          <p className="t-xs t-muted">
            {en
              ? `${stats.facts} facts (${stats.autoLearned} auto-learned) · ${stats.qa} Q&As · ${stats.skills} skills · ${stats.docs} docs`
              : `${stats.facts} معلومة (${stats.autoLearned} تعلم تلقائي) · ${stats.qa} سؤال/جواب · ${stats.skills} مهارة · ${stats.docs} فقرة`}
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>{en ? 'Back' : 'رجوع'}</Button>
      </div>

      <label
        className="row row--between"
        style={{
          gap: 10,
          padding: '8px 10px',
          borderRadius: 10,
          border: '1px solid var(--line)',
          background: 'var(--paper-sunk)',
          marginBottom: 10,
          cursor: 'pointer',
        }}
      >
        <div>
          <div className="t-xs" style={{ fontWeight: 700 }}>
            {en ? 'Auto-Learn from Every Chat' : 'التعلم التلقائي من كلامي واحتياجاتي'}
          </div>
          <div className="t-xs t-muted">
            {en
              ? 'Silently remembers your style, projects, goals, and preferences across chats.'
              : 'يتعرف تلقائياً على أسلوبك ومشاريعك وأهدافك واحتياجاتك من كل محادثة ويطبقها دايماً.'}
          </div>
        </div>
        <input
          type="checkbox"
          checked={autoLearn}
          onChange={(e) => saveAiConfig({ autoLearnEnabled: e.target.checked })}
        />
      </label>

      <div className="row row--wrap" style={{ gap: 6, marginBottom: 10 }}>
        {([
          { id: 'fact', label: en ? '💡 Facts' : '💡 معلومات عني' },
          { id: 'qa', label: en ? '💬 Train Q&A' : '💬 تدريب سؤال/رد' },
          { id: 'skill', label: en ? '⚡ Custom Skills' : '⚡ أوامر مخصصة' },
          { id: 'docs', label: en ? '📚 Feed Files/PDF' : '📚 تغذية بملفات/PDF' },
        ] as Array<{ id: TrainTab; label: string }>).map((t) => (
          <button
            key={t.id}
            type="button"
            className={`ai-engine-pill ${tab === t.id ? 'ai-engine-pill--active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'fact' && (
        <div className="ai-train-form">
          <textarea
            className="input"
            rows={2}
            value={factText}
            onChange={(e) => setFactText(e.target.value)}
            placeholder={en ? 'e.g. I am Mohamed, a CS student building 4uLife in React + TypeScript. Prefer Egyptian Arabic + concise code.' : 'مثال: أنا محمد، طالب حاسبات ومطوّر تطبيق 4uLife بـ React و TypeScript. بحب الشرح بالعامية المصرية والأكواد النظيفة.'}
          />
          <Button
            size="sm"
            variant="primary"
            disabled={!factText.trim()}
            onClick={() => {
              addBrainFact(factText)
              setFactText('')
              flash(en ? 'Saved fact to AI Brain ✓' : 'تم حفظ المعلومة وتدريب الـ AI ✓')
            }}
          >
            {en ? 'Save Fact' : 'حفظ في ذاكرة الـ AI'}
          </Button>
        </div>
      )}

      {tab === 'qa' && (
        <div className="ai-train-form">
          <input
            className="input"
            value={qaQ}
            onChange={(e) => setQaQ(e.target.value)}
            placeholder={en ? 'When I ask… (e.g. What is my semester project?)' : 'لما أسألك… (مثال: إيه مشروع التخرج بتاعي؟)'}
          />
          <textarea
            className="input"
            rows={2}
            value={qaA}
            onChange={(e) => setQaA(e.target.value)}
            placeholder={en ? 'Ideal trained answer…' : 'الرد الصح اللي عايز الـ AI يتعلمه…'}
          />
          <Button
            size="sm"
            variant="primary"
            disabled={!qaQ.trim() || !qaA.trim()}
            onClick={() => {
              addBrainQa(qaQ, qaA)
              setQaQ('')
              setQaA('')
              flash(en ? 'Trained Q&A pair ✓' : 'تم تدريب السؤال والإجابة ✓')
            }}
          >
            {en ? 'Train Answer' : 'درّب الـ AI على الإجابة'}
          </Button>
        </div>
      )}

      {tab === 'skill' && (
        <div className="ai-train-form">
          <input
            className="input"
            value={skillTrigger}
            onChange={(e) => setSkillTrigger(e.target.value)}
            placeholder={en ? 'Trigger phrase (e.g. study sprint)' : 'كلمة التشغيل (مثال: روتين الشغل)'}
          />
          <input
            className="input"
            value={skillCmd}
            onChange={(e) => setSkillCmd(e.target.value)}
            placeholder={en ? 'Actions to run (e.g. start focus 45 min gamma & analyze my productivity)' : 'الأمر اللي ينفذه (مثال: ابدأ تركيز 45 دقيقة جاما و حلل أدائي)'}
          />
          <Button
            size="sm"
            variant="primary"
            disabled={!skillTrigger.trim() || !skillCmd.trim()}
            onClick={() => {
              addBrainSkill(skillTrigger, skillCmd)
              setSkillTrigger('')
              setSkillCmd('')
              flash(en ? 'Learned custom skill ✓' : 'تم تعليم الأمر المخصص ✓')
            }}
          >
            {en ? 'Teach Custom Skill' : 'علّم الـ AI المهارة دي'}
          </Button>
        </div>
      )}

      {tab === 'docs' && (
        <div className="ai-train-form">
          <input
            ref={docFileRef}
            type="file"
            multiple
            hidden
            accept=".pdf,.txt,.md,.json,.csv,.py,.ts,.tsx,.js,.html,.css,.sql"
            onChange={(e) => { void handleFeedFiles(e.target.files); e.target.value = '' }}
          />
          <Button size="sm" variant="secondary" loading={feeding} onClick={() => docFileRef.current?.click()}>
            📂 {en ? 'Upload PDF / Lectures / Code Files to Train AI' : 'ارفع ملفات PDF / محاضرات / أكواد لتغذية الـ AI'}
          </Button>
          <input
            className="input"
            value={docName}
            onChange={(e) => setDocName(e.target.value)}
            placeholder={en ? 'Or paste study notes title…' : 'أو اكتب عنوان ملخص / مادة…'}
          />
          <textarea
            className="input"
            rows={2}
            value={docBody}
            onChange={(e) => setDocBody(e.target.value)}
            placeholder={en ? 'Paste notes, syllabus, or code reference here to index…' : 'الصق المحاضرة أو الملاحظات أو الأكواد هنا لفهرستها في ذاكرة الـ AI…'}
          />
          <Button
            size="sm"
            variant="primary"
            disabled={!docBody.trim()}
            onClick={() => {
              const res = ingestDocumentIntoBrain(docName || 'My Notes', docBody)
              setDocName('')
              setDocBody('')
              flash(en ? `Indexed ${res.chunksAdded} chunk(s) ✓` : `تم فهرسة وتدريب ${res.chunksAdded} فقرة ✓`)
            }}
          >
            {en ? 'Index Notes into AI Brain' : 'تغذية الـ AI بالملاحظات'}
          </Button>
        </div>
      )}

      {notice && <p className="t-xs" style={{ color: 'var(--clay)', fontWeight: 700, marginTop: 6 }}>{notice}</p>}

      {/* Trained Knowledge List + Backup/Restore */}
      <div className="row row--between" style={{ marginTop: 10, gap: 6, flexWrap: 'wrap' }}>
        <span className="t-xs t-muted">{en ? `Trained items (${items.length})` : `العناصر المدرَّبة (${items.length})`}</span>
        <div className="row" style={{ gap: 5 }}>
          <input
            ref={importJsonRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => { void handleImport(e.target.files?.[0]); e.target.value = '' }}
          />
          <button type="button" className="ai-code-btn" onClick={handleExport}>{en ? '⬇ Export' : '⬇ تصدير'}</button>
          <button type="button" className="ai-code-btn" onClick={() => importJsonRef.current?.click()}>{en ? '⬆ Import' : '⬆ استيراد'}</button>
          {items.length > 0 && (
            <button type="button" className="ai-code-btn" onClick={() => { clearAiBrain(); flash(en ? 'Cleared AI Brain' : 'تم مسح الذاكرة') }}>
              {en ? 'Clear' : 'مسح'}
            </button>
          )}
        </div>
      </div>

      {items.length > 0 && (
        <div className="ai-train-list">
          {items.slice(0, 12).map((item) => (
            <div key={item.id} className="ai-train-item">
              <div style={{ minWidth: 0 }}>
                <span className="ai-train-badge">{item.kind.toUpperCase()}</span>
                <strong className="t-xs">{item.title}</strong>
                <p className="t-xs t-muted" style={{ margin: '2px 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.content}
                </p>
              </div>
              <button type="button" className="ai-attach-chip__rm" aria-label="Delete" onClick={() => deleteBrainItem(item.id)}>×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
