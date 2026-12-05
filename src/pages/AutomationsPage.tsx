import { useState } from 'react'
import { Button, IconButton } from '../components/Button'
import { Card } from '../components/Card'
import { EmptyState } from '../components/Display'
import { Field, Select, TextInput, Toggle } from '../components/Field'
import { PlusIcon, SparkIcon, TrashIcon } from '../components/icons'
import { PageFrame, PageHeading } from './PageFrame'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../components/toastContext'
import { createAutomation, deleteAutomation, toggleAutomation, useSettings } from '../services/store'
import { AUTOMATION_TEMPLATES, runAutomationRule } from '../services/automations'
import type { AutomationAction, AutomationRule, AutomationTrigger, TaskPriority } from '../types'

const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAYS_AR = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت']

function describeTrigger(trigger: AutomationTrigger, en: boolean): string {
  switch (trigger.kind) {
    case 'daily': return en ? `Every day at ${trigger.time ?? '08:00'}` : `كل يوم الساعة ${trigger.time ?? '08:00'}`
    case 'weekly': {
      const labels = (trigger.weekdays ?? [0]).map((d) => (en ? DAYS_EN[d] : DAYS_AR[d])).join(', ')
      return en ? `Weekly (${labels}) at ${trigger.time ?? '09:00'}` : `أسبوعياً (${labels}) الساعة ${trigger.time ?? '09:00'}`
    }
    case 'interval': return en ? `Every ${trigger.intervalHours ?? 6} hours` : `كل ${trigger.intervalHours ?? 6} ساعات`
    case 'on_focus_complete': return en ? 'When a Focus block finishes' : 'عند انتهاء جلسة تركيز'
    case 'on_task_complete': return en ? 'When any Task is completed' : 'عند إتمام أي مهمة'
    case 'on_app_open': return en ? 'Once daily on App Open' : 'مرة يومياً عند فتح التطبيق'
    case 'manual': return en ? '1-Click Quick Routine (Manual)' : 'روتين سريع بضغطة واحدة (يدوي)'
  }
}

function describeAction(action: AutomationAction, en: boolean): string {
  switch (action.type) {
    case 'create_task': return en ? `Create task: "${action.title}"` : `إنشاء مهمة: «${action.title}»`
    case 'start_focus': return en ? `Start ${action.minutes ?? 25}m focus${action.ambient ? ` (${action.ambient})` : ''}` : `بدء تركيز ${action.minutes ?? 25} د`
    case 'toggle_habit': return en ? `Check off habit: "${action.title}"` : `تأكيد عادة: «${action.title}»`
    case 'notify': return en ? `Notify: "${action.title}"` : `إشعار: «${action.title}»`
    case 'switch_theme': return en ? `Switch appearance (${action.workspaceTheme ?? ''} ${action.theme ?? ''} ${action.csAccent ?? ''})`.trim() : `تغيير المظهر (${action.workspaceTheme ?? ''} ${action.csAccent ?? ''})`.trim()
    case 'log_expense': return en ? `Log expense: ${action.amount} (${action.category})` : `تسجيل مصروف: ${action.amount} (${action.category})`
    case 'create_journal': return en ? `Add journal entry: "${action.title}"` : `تدوين ملاحظة: «${action.title}»`
  }
}

export function AutomationsPage() {
  const { t, language, formatNumber } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const settings = useSettings()
  const rules = settings.automations ?? []

  const [showBuilder, setShowBuilder] = useState(false)
  const [runningId, setRunningId] = useState<string | null>(null)

  // Builder state
  const [name, setName] = useState('')
  const [triggerKind, setTriggerKind] = useState<AutomationTrigger['kind']>('daily')
  const [triggerTime, setTriggerTime] = useState('08:30')
  const [weekdays, setWeekdays] = useState<number[]>([0, 2, 4])
  const [intervalHours, setIntervalHours] = useState(6)

  const [actionType, setActionType] = useState<AutomationAction['type']>('create_task')
  const [actionTitle, setActionTitle] = useState('')
  const [actionBody, setActionBody] = useState('')
  const [actionPriority, setActionPriority] = useState<TaskPriority>('high')
  const [actionMinutes, setActionMinutes] = useState(30)
  const [actionAmount, setActionAmount] = useState(100)
  const [actionCategory, setActionCategory] = useState('Subscriptions')
  const [draftActions, setDraftActions] = useState<AutomationAction[]>([])

  const toggleDay = (day: number) => {
    setWeekdays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()))
  }

  const buildCurrentAction = (): AutomationAction | null => {
    switch (actionType) {
      case 'create_task':
        if (!actionTitle.trim()) return null
        return { type: 'create_task', title: actionTitle.trim(), priority: actionPriority, estimatedMinutes: actionMinutes }
      case 'start_focus':
        return { type: 'start_focus', minutes: Math.max(5, Math.min(120, actionMinutes)), ambient: 'gamma40' }
      case 'toggle_habit':
        if (!actionTitle.trim()) return null
        return { type: 'toggle_habit', title: actionTitle.trim() }
      case 'notify':
        if (!actionTitle.trim()) return null
        return { type: 'notify', title: actionTitle.trim(), body: actionBody.trim() || actionTitle.trim() }
      case 'switch_theme':
        return { type: 'switch_theme', workspaceTheme: 'cs', theme: 'dark' }
      case 'log_expense':
        if (actionAmount <= 0) return null
        return { type: 'log_expense', amount: actionAmount, category: actionCategory, note: actionTitle.trim() }
      case 'create_journal':
        if (!actionTitle.trim()) return null
        return { type: 'create_journal', title: actionTitle.trim(), body: actionBody.trim() || actionTitle.trim() }
    }
  }

  const addActionToDraft = () => {
    const built = buildCurrentAction()
    if (!built) {
      notify(en ? 'Fill in the action details first.' : 'أكمل تفاصيل الإجراء الأول.', 'warning')
      return
    }
    setDraftActions((prev) => [...prev, built])
    setActionTitle('')
    setActionBody('')
  }

  const saveRule = async () => {
    const finalActions = draftActions.length ? draftActions : (() => { const a = buildCurrentAction(); return a ? [a] : [] })()
    if (!name.trim() || finalActions.length === 0) {
      notify(en ? 'Enter a rule name and at least one action.' : 'اكتب اسم الأتمتة وحدد إجراء واحد على الأقل.', 'warning')
      return
    }
    const trigger: AutomationTrigger = {
      kind: triggerKind,
      ...(triggerKind === 'daily' || triggerKind === 'weekly' ? { time: triggerTime } : {}),
      ...(triggerKind === 'weekly' ? { weekdays: weekdays.length ? weekdays : [0] } : {}),
      ...(triggerKind === 'interval' ? { intervalHours: Math.max(1, intervalHours) } : {}),
    }
    try {
      await createAutomation({ name, trigger, actions: finalActions, enabled: true })
      setName('')
      setDraftActions([])
      setActionTitle('')
      setActionBody('')
      setShowBuilder(false)
      notify(t('save'), 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    }
  }

  const installTemplate = async (tpl: (typeof AUTOMATION_TEMPLATES)[number]) => {
    await createAutomation({
      name: en ? tpl.nameEn : tpl.nameAr,
      trigger: tpl.trigger,
      actions: tpl.actions,
      enabled: true,
    })
    notify(en ? `Installed "${tpl.nameEn}"` : `تم تفعيل قالب «${tpl.nameAr}»`, 'success')
  }

  const runNow = async (rule: AutomationRule) => {
    setRunningId(rule.id)
    try {
      const results = await runAutomationRule(rule)
      notify(en ? `Executed: ${results.join(' · ')}` : `تم التنفيذ: ${results.join(' · ')}`, 'success')
    } finally {
      setRunningId(null)
    }
  }

  return (
    <PageFrame className="page-stack">
      <PageHeading
        eyebrow={t('automationsNav')}
        title={t('automationsTitle')}
        subtitle={t('automationsSubtitle')}
        action={
          <Button variant="primary" leadingIcon={<PlusIcon size={16} />} onClick={() => setShowBuilder((v) => !v)}>
            {showBuilder ? t('cancel') : t('automationNew')}
          </Button>
        }
      />

      {showBuilder && (
        <Card>
          <h2 className="section-head__title">{t('automationNew')}</h2>
          <div className="form-grid" style={{ marginTop: 12 }}>
            <Field label={en ? 'Automation name' : 'اسم الأتمتة / الروتين'} required className="form-grid__full">
              <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder={en ? 'Morning CS Sprint / Daily Revision' : 'مثلاً: روتين الصبح / مهمة مراجعة يومية'} />
            </Field>
            <Field label={en ? 'Trigger (When should it run?)' : 'المُشغّل (إمتى يشتغل تلقائياً؟)'}>
              <Select value={triggerKind} onChange={(e) => setTriggerKind(e.target.value as AutomationTrigger['kind'])}>
                <option value="daily">{en ? 'Daily at time' : 'يومياً في وقت محدد'}</option>
                <option value="weekly">{en ? 'Specific weekdays' : 'أيام محددة في الأسبوع'}</option>
                <option value="interval">{en ? 'Every N hours' : 'كل عدد ساعات'}</option>
                <option value="on_app_open">{en ? 'Daily when app opens' : 'يومياً عند فتح التطبيق'}</option>
                <option value="on_focus_complete">{en ? 'When Focus timer finishes' : 'عند انتهاء جلسة التركيز'}</option>
                <option value="on_task_complete">{en ? 'When any Task completes' : 'عند إتمام أي مهمة'}</option>
                <option value="manual">{en ? 'Manual 1-click macro' : 'تشغيل يدوي بضغطة زر'}</option>
              </Select>
            </Field>

            {(triggerKind === 'daily' || triggerKind === 'weekly') && (
              <Field label={en ? 'Time' : 'الوقت'}>
                <TextInput type="time" value={triggerTime} onChange={(e) => setTriggerTime(e.target.value)} />
              </Field>
            )}
            {triggerKind === 'interval' && (
              <Field label={en ? 'Repeat every (hours)' : 'تكرار كل (ساعات)'}>
                <TextInput type="number" min={1} max={168} value={intervalHours} onChange={(e) => setIntervalHours(Math.max(1, Number(e.target.value) || 1))} />
              </Field>
            )}
            {triggerKind === 'weekly' && (
              <div className="form-grid__full">
                <p className="t-xs t-muted" style={{ marginBottom: 6 }}>{en ? 'Select days' : 'اختار الأيام'}</p>
                <div className="row row--wrap" style={{ gap: 6 }}>
                  {(en ? DAYS_EN : DAYS_AR).map((label, idx) => (
                    <Button key={label} size="sm" variant={weekdays.includes(idx) ? 'primary' : 'secondary'} onClick={() => toggleDay(idx)}>
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div className="form-grid__full" style={{ paddingTop: 10, borderTop: '1px solid var(--line)' }}>
              <p className="t-sm" style={{ fontWeight: 800, marginBottom: 8 }}>{en ? 'Add Action Step(s)' : 'خطوات التنفيذ (الإجراءات)'}</p>
              <div className="form-grid">
                <Field label={en ? 'Action type' : 'نوع الإجراء'}>
                  <Select value={actionType} onChange={(e) => setActionType(e.target.value as AutomationAction['type'])}>
                    <option value="create_task">{en ? 'Create recurring task' : 'إضافة مهمة متكررة'}</option>
                    <option value="start_focus">{en ? 'Start Focus Sprint' : 'بدء جلسة تركيز'}</option>
                    <option value="notify">{en ? 'Send notification alert' : 'إرسال إشعار وتنبيه'}</option>
                    <option value="toggle_habit">{en ? 'Check off a habit' : 'تأكيد عادة يومية'}</option>
                    <option value="log_expense">{en ? 'Log recurring expense' : 'تسجيل مصروف متكرر'}</option>
                    <option value="create_journal">{en ? 'Add journal template' : 'إضافة تدوينة يومية'}</option>
                    <option value="switch_theme">{en ? 'Switch to CS Pro Dark' : 'تفعيل ثيم CS Pro الداكن'}</option>
                  </Select>
                </Field>

                {(actionType === 'create_task' || actionType === 'toggle_habit' || actionType === 'notify' || actionType === 'create_journal' || actionType === 'log_expense') && (
                  <Field label={actionType === 'log_expense' ? (en ? 'Note' : 'ملاحظة') : (en ? 'Title' : 'العنوان')}>
                    <TextInput value={actionTitle} onChange={(e) => setActionTitle(e.target.value)} placeholder={en ? 'e.g. Solve 2 LeetCode problems' : 'مثلاً: حل مسألتين خوارزميات'} />
                  </Field>
                )}

                {actionType === 'create_task' && (
                  <>
                    <Field label={en ? 'Priority' : 'الأولوية'}>
                      <Select value={actionPriority} onChange={(e) => setActionPriority(e.target.value as TaskPriority)}>
                        <option value="urgent">{en ? 'Urgent' : 'عاجلة'}</option>
                        <option value="high">{en ? 'High' : 'عالية'}</option>
                        <option value="medium">{en ? 'Medium' : 'متوسطة'}</option>
                        <option value="low">{en ? 'Low' : 'منخفضة'}</option>
                      </Select>
                    </Field>
                    <Field label={en ? 'Minutes' : 'المدة (دقائق)'}>
                      <TextInput type="number" min={5} max={240} value={actionMinutes} onChange={(e) => setActionMinutes(Number(e.target.value) || 30)} />
                    </Field>
                  </>
                )}

                {actionType === 'start_focus' && (
                  <Field label={en ? 'Focus duration (min)' : 'مدة التركيز (دقائق)'}>
                    <TextInput type="number" min={5} max={120} value={actionMinutes} onChange={(e) => setActionMinutes(Number(e.target.value) || 25)} />
                  </Field>
                )}

                {actionType === 'log_expense' && (
                  <>
                    <Field label={t('budgetAmount')}>
                      <TextInput type="number" min={1} value={actionAmount} onChange={(e) => setActionAmount(Number(e.target.value) || 0)} />
                    </Field>
                    <Field label={t('budgetCategory')}>
                      <TextInput value={actionCategory} onChange={(e) => setActionCategory(e.target.value)} />
                    </Field>
                  </>
                )}

                {(actionType === 'notify' || actionType === 'create_journal') && (
                  <Field label={en ? 'Message / Body' : 'النص / التفاصيل'} className="form-grid__full">
                    <TextInput value={actionBody} onChange={(e) => setActionBody(e.target.value)} />
                  </Field>
                )}
              </div>

              <div className="row" style={{ marginTop: 8, gap: 8 }}>
                <Button size="sm" variant="secondary" onClick={addActionToDraft}>
                  {en ? '+ Add step to chain' : '+ إضافة الخطوة للسلسلة'}
                </Button>
              </div>

              {draftActions.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
                  {draftActions.map((act, idx) => (
                    <div key={`${act.type}-${idx}`} className="pro-deadline-item">
                      <span className="t-xs"><strong>#{idx + 1}</strong> {describeAction(act, en)}</span>
                      <button type="button" className="icon-btn icon-btn--ghost" onClick={() => setDraftActions((p) => p.filter((_, i) => i !== idx))}>×</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="row row--end" style={{ marginTop: 14, gap: 8 }}>
            <Button variant="ghost" onClick={() => setShowBuilder(false)}>{t('cancel')}</Button>
            <Button variant="primary" onClick={() => { void saveRule() }}>{t('save')}</Button>
          </div>
        </Card>
      )}

      {/* Ready-made 1-Click Templates */}
      <Card>
        <h2 className="section-head__title" style={{ marginBottom: 10 }}>{t('automationTemplates')}</h2>
        <div className="cheatsheet-grid">
          {AUTOMATION_TEMPLATES.map((tpl) => (
            <div key={tpl.id} className="cheatsheet-card">
              <div className="row row--between">
                <span className="cmdk-item__tag">{describeTrigger(tpl.trigger, en)}</span>
              </div>
              <h3 style={{ fontSize: 'var(--t-sm)', fontWeight: 800 }}>{en ? tpl.nameEn : tpl.nameAr}</h3>
              <p className="t-xs t-muted">{en ? tpl.descEn : tpl.descAr}</p>
              <div className="row row--end" style={{ marginTop: 'auto' }}>
                <Button size="sm" variant="secondary" onClick={() => { void installTemplate(tpl) }}>
                  {en ? '+ Use template' : '+ تفعيل القالب'}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Active Automations */}
      <Card>
        <h2 className="section-head__title" style={{ marginBottom: 12 }}>
          {t('automationsNav')} ({formatNumber(rules.length)})
        </h2>
        {rules.length === 0 ? (
          <EmptyState
            icon={<SparkIcon size={25} />}
            title={en ? 'No automations yet' : 'مفيش أتمتة شغالة لسه'}
            message={en ? 'Install a template above or create your own recurring rule.' : 'فعّل أي قالب جاهز فوق أو أنشئ روتين مخصص يتكرر تلقائياً.'}
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {rules.map((rule) => (
              <div key={rule.id} className="automation-card">
                <div className="row row--between" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 'var(--t-base)' }}>⚡ {rule.name}</strong>
                      <span className="cmdk-item__tag">{describeTrigger(rule.trigger, en)}</span>
                      <span className="t-xs t-muted">
                        {en ? `Runs: ${rule.runCount}` : `مرات التشغيل: ${formatNumber(rule.runCount)}`}
                      </span>
                    </div>
                    <div className="row row--wrap" style={{ gap: 6, marginTop: 8 }}>
                      {rule.actions.map((act, idx) => (
                        <span key={`${act.type}-${idx}`} className="ai-action-chip">
                          {describeAction(act, en)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <Button size="sm" variant="primary" loading={runningId === rule.id} onClick={() => { void runNow(rule) }}>
                      {t('automationRunNow')}
                    </Button>
                    <Toggle
                      label={rule.enabled ? (en ? 'On' : 'مفعّل') : (en ? 'Off' : 'موقوف')}
                      checked={rule.enabled}
                      onChange={(checked) => { void toggleAutomation(rule.id, checked) }}
                    />
                    <IconButton label={t('delete')} size="sm" variant="danger" onClick={() => { void deleteAutomation(rule.id) }}>
                      <TrashIcon size={15} />
                    </IconButton>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </PageFrame>
  )
}
