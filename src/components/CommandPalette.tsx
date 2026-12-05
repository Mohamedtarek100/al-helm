import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../i18n/useI18n'
import { updateSettings, useSettings } from '../services/store'
import { startFocusTimer } from '../services/focusTimer'
import { evaluateExpression } from '../services/csTools'
import type { CsAccentPreset } from '../types'

interface CommandEntry {
  id: string
  title: string
  subtitle: string
  tag: string
  keywords: string
  run: () => void | Promise<void>
}

export function CommandPalette({
  open,
  onClose,
  onAskAi,
}: {
  open: boolean
  onClose: () => void
  onAskAi: (prompt: string) => void
}) {
  if (!open) return null
  return <CommandPaletteDialog onClose={onClose} onAskAi={onAskAi} />
}

function CommandPaletteDialog({
  onClose,
  onAskAi,
}: {
  onClose: () => void
  onAskAi: (prompt: string) => void
}) {
  const { t, language, setLanguage } = useI18n()
  const en = language === 'en'
  const settings = useSettings()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const id = window.setTimeout(() => inputRef.current?.focus(), 20)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(id)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const trimmed = query.trim()

  // Live inline math calculation when user types `=2^10` or `=(15+25)*4`
  const inlineCalc = useMemo(() => {
    if (!trimmed.startsWith('=') || trimmed.length < 2) return null
    const expr = trimmed.slice(1).trim()
    const res = evaluateExpression(expr)
    if (!res.ok) return null
    return { expr, value: res.value }
  }, [trimmed])

  const entries = useMemo<CommandEntry[]>(() => {
    const go = (to: string) => () => { navigate(to); onClose() }
    const base: CommandEntry[] = [
      { id: 'nav-home', title: t('home'), subtitle: en ? 'Executive overview & today board' : 'الرئيسية ولوحة اليوم', tag: en ? 'Page' : 'صفحة', keywords: 'home dashboard overview الرئيسية', run: go('/') },
      { id: 'nav-progress', title: t('progress'), subtitle: t('analyticsExecutiveTitle'), tag: en ? 'BI' : 'تحليلات', keywords: 'analytics charts heatmap telemetry progress التحليلات المؤشرات التقدم', run: go('/progress') },
      { id: 'nav-tasks', title: t('tasks'), subtitle: en ? 'Manage priorities & deadlines' : 'إدارة المهام والأولويات', tag: en ? 'Page' : 'صفحة', keywords: 'tasks todo المهام', run: go('/tasks') },
      { id: 'nav-focus', title: t('focus'), subtitle: en ? 'Deep work Pomodoro & 40Hz Gamma focus' : 'التركيز العميق وتردد 40Hz Gamma', tag: en ? 'Page' : 'صفحة', keywords: 'focus pomodoro timer gamma التركيز', run: go('/focus') },
      { id: 'nav-courses', title: t('coursesNav'), subtitle: t('coursesSubtitle'), tag: en ? 'Learn' : 'كورسات', keywords: 'courses learning syllabus youtube coursera الكورسات', run: go('/courses') },
      { id: 'nav-automations', title: t('automationsNav'), subtitle: t('automationsSubtitle'), tag: en ? 'Auto' : 'أتمتة', keywords: 'automations recurring workflows routines cron الأتمتة روتين', run: go('/automations') },
      { id: 'nav-tools', title: t('toolsNav'), subtitle: en ? '12 Pro Tools: Dev Utils, Drills, Markdown, Cron, Flashcards, Budget, Cheat Sheet' : '12 أداة احترافية: مبرمجين، مسائل برمجة، Markdown، Cron، بطاقات، ميزانية', tag: en ? 'Tools' : 'أدوات', keywords: 'tools calc json regex jwt markdown cron leetcode flashcards budget cheatsheet الأدوات', run: go('/tools') },
      { id: 'nav-studio', title: t('studio'), subtitle: t('studioTitle'), tag: en ? 'Page' : 'صفحة', keywords: 'studio whiteboard canvas diagram المرسم السبورة', run: go('/studio') },
      { id: 'nav-schedule', title: t('schedule'), subtitle: en ? 'Weekly study & work timetable' : 'الجدول الأسبوعي', tag: en ? 'Page' : 'صفحة', keywords: 'schedule timetable الجدول', run: go('/schedule') },
      { id: 'nav-exams', title: t('exams'), subtitle: en ? 'Exam & milestone countdowns' : 'مواعيد الامتحانات والعد التنازلي', tag: en ? 'Page' : 'صفحة', keywords: 'exams countdown الامتحانات', run: go('/exams') },
      { id: 'nav-notifications', title: t('notifications'), subtitle: en ? 'Alerts, alarms & announcements' : 'الإشعارات والمنبهات', tag: en ? 'Page' : 'صفحة', keywords: 'notifications alarms alerts الإشعارات المنبهات', run: go('/notifications') },
      { id: 'nav-settings', title: t('settings'), subtitle: en ? 'Theme, AI key, sync & alarms' : 'الثيمات، الذكاء الاصطناعي، المزامنة', tag: en ? 'Page' : 'صفحة', keywords: 'settings theme config الإعدادات', run: go('/settings') },
      {
        id: 'act-focus-25',
        title: en ? 'Start 25m deep focus sprint' : 'ابدأ جلسة تركيز 25 دقيقة فوراً',
        subtitle: en ? 'Launches global live focus timer' : 'يشغّل المؤقت الحي في الشريط العلوي',
        tag: en ? 'Action' : 'إجراء',
        keywords: 'start focus sprint 25 pomodoro تركيز ابدأ',
        run: () => {
          startFocusTimer({ kind: 'focus', minutes: 25 })
          navigate('/focus')
          onClose()
        },
      },
      {
        id: 'act-theme-cs',
        title: en ? 'Switch to CS & Tech Pro workspace' : 'التحويل لثيم حاسبات وشغل تقني (CS Pro)',
        subtitle: en ? 'Dark/Light technical engineering cockpit' : 'ثيم تقني احترافي ومؤشرات بيانية',
        tag: en ? 'Theme' : 'ثيم',
        keywords: 'cs tech pro theme workspace حاسبات تقني ثيم',
        run: async () => { await updateSettings({ workspaceTheme: 'cs' }); onClose() },
      },
      {
        id: 'act-theme-dream',
        title: en ? 'Switch to Dream & Fine Arts workspace' : 'التحويل لثيم الحُلم والفنون الجميلة',
        subtitle: en ? 'Classic warm editorial aesthetic' : 'الثيم الكلاسيكي الدافئ',
        tag: en ? 'Theme' : 'ثيم',
        keywords: 'dream fine arts theme workspace الحلم فنون ثيم',
        run: async () => { await updateSettings({ workspaceTheme: 'dream' }); onClose() },
      },
      {
        id: 'act-dark-toggle',
        title: settings.theme === 'dark'
          ? (en ? 'Switch to Light mode' : 'التحويل للوضع الفاتح')
          : (en ? 'Switch to Dark mode' : 'التحويل للوضع الداكن'),
        subtitle: en ? 'Toggle color mode immediately' : 'تبديل الوضع النهاري / الليلي فوراً',
        tag: en ? 'Theme' : 'مظهر',
        keywords: 'dark light mode theme ليلي داكن فاتح',
        run: async () => { await updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' }); onClose() },
      },
      ...(['blue', 'emerald', 'cyan', 'violet', 'amber'] as CsAccentPreset[]).map((preset) => ({
        id: `act-accent-${preset}`,
        title: `${t('csAccentTitle')}: ${t((`csAccent${preset[0].toUpperCase()}${preset.slice(1)}`) as 'csAccentBlue')}`,
        subtitle: en ? 'Apply CS Pro accent preset' : 'تطبيق لون الثيم التقني فوراً',
        tag: 'CS Pro',
        keywords: `accent color ${preset} لون ثيم حاسبات`,
        run: async () => { await updateSettings({ workspaceTheme: 'cs', csAccent: preset }); onClose() },
      })),
      {
        id: 'act-lang',
        title: en ? 'Switch language to Arabic (العربية)' : 'Switch language to English',
        subtitle: en ? 'Instant RTL Arabic interface' : 'التبديل للواجهة الإنجليزية',
        tag: 'i18n',
        keywords: 'language arabic english اللغة عربي انجليزي',
        run: () => { setLanguage(en ? 'ar' : 'en'); onClose() },
      },
      {
        id: 'act-ai-analyze',
        title: en ? 'AI: Analyze my performance & execution' : 'AI: حلل أدائي وإنتاجيتي الآن',
        subtitle: en ? 'Run real-data diagnostic via AI Agent' : 'تشخيص فوري لأدائك ومؤشراتك بالذكاء الاصطناعي',
        tag: 'AI',
        keywords: 'ai analyze performance analytics حلل أدائي تحليلات ذكاء',
        run: () => {
          onClose()
          onAskAi(en ? 'Analyze my productivity and execution score' : 'حلل أدائي وإنتاجيتي الآن')
        },
      },
      {
        id: 'act-ai-plan',
        title: en ? 'AI: Auto-plan my day' : 'AI: خطط يومي تلقائياً',
        subtitle: en ? 'Schedules top tasks into study blocks' : 'يرتّب أهم مهامك في جدول اليوم تلقائياً',
        tag: 'AI',
        keywords: 'ai plan day schedule خطط يومي جدول',
        run: () => {
          onClose()
          onAskAi(en ? 'Plan my day automatically' : 'خطط يومي تلقائياً')
        },
      },
    ]
    return base
  }, [en, navigate, onAskAi, onClose, setLanguage, settings.theme, t])

  const filtered = useMemo(() => {
    const q = trimmed.toLowerCase()
    const list = q
      ? entries.filter((item) =>
          item.title.toLowerCase().includes(q)
          || item.subtitle.toLowerCase().includes(q)
          || item.keywords.toLowerCase().includes(q))
      : entries
    const result: CommandEntry[] = []
    if (inlineCalc) {
      result.push({
        id: 'inline-calc',
        title: `${inlineCalc.expr} = ${inlineCalc.value}`,
        subtitle: en ? 'Click or press Enter to copy result' : 'اضغط Enter لنسخ النتيجة',
        tag: 'Calc',
        keywords: '',
        run: () => {
          void navigator.clipboard?.writeText(String(inlineCalc.value)).catch(() => undefined)
          onClose()
        },
      })
    }
    result.push(...list)
    if (trimmed && !inlineCalc) {
      result.push({
        id: 'ask-ai-direct',
        title: `${t('cmdkAskAi')}: "${trimmed}"`,
        subtitle: en ? 'Execute directly with 4uLife AI Agent' : 'نفّذ الطلب مباشرة عبر مساعد 4uLife الذكي',
        tag: 'AI Agent',
        keywords: '',
        run: () => {
          onClose()
          onAskAi(trimmed)
        },
      })
    }
    return result
  }, [entries, inlineCalc, trimmed, en, onAskAi, onClose, t])

  const boundedIdx = Math.min(activeIdx, Math.max(0, filtered.length - 1))

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((i) => Math.min(filtered.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const item = filtered[boundedIdx]
      if (item) void item.run()
    }
  }

  return (
    <div className="cmdk-backdrop" role="dialog" aria-modal="true" aria-label={t('cmdkButton')} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="cmdk-modal">
        <div className="cmdk-search-row">
          <span aria-hidden="true" style={{ fontWeight: 900, color: 'var(--clay)' }}>⌘</span>
          <input
            ref={inputRef}
            type="text"
            className="cmdk-input"
            value={query}
            placeholder={t('cmdkPlaceholder')}
            onChange={(e) => { setQuery(e.target.value); setActiveIdx(0) }}
            onKeyDown={handleKeyDown}
          />
          <span className="cmdk-kbd">ESC</span>
        </div>
        <div className="cmdk-list" role="listbox">
          {filtered.length === 0 ? (
            <p className="t-sm t-muted" style={{ padding: 14 }}>{t('cmdkEmpty')}</p>
          ) : (
            filtered.slice(0, 12).map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === boundedIdx}
                className={`cmdk-item ${idx === boundedIdx ? 'cmdk-item--active' : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => { void item.run() }}
              >
                <div>
                  <div className="cmdk-item__title">{item.title}</div>
                  <div className="cmdk-item__meta">{item.subtitle}</div>
                </div>
                <span className="cmdk-item__tag">{item.tag}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
