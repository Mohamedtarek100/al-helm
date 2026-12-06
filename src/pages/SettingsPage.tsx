import { useRef, useState } from 'react'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { Field, TextInput, Toggle } from '../components/Field'
import { DownloadIcon, UploadIcon } from '../components/icons'
import { importBackup, downloadBackup } from '../services/export/backupService'
import { resetAllData, updateProfile, updateSettings, useProfile, useSettings } from '../services/store'
import type { CsAccentPreset } from '../types'
import { PageFrame, PageHeading } from './PageFrame'
import { useToast } from '../components/toastContext'
import { ConfirmDialog } from '../components/Modal'
import { useI18n } from '../i18n/useI18n'
import { AuthPanel } from './AuthPanel'
import { AppLockSettings } from '../components/AppLockSettings'
import { ReminderSettings } from './ReminderSettings'
import { AiSettingsCard } from '../components/AiSettingsCard'
import { DeveloperPatchCard } from '../components/DeveloperPatchCard'
import { PermissionsSettingsCard } from '../components/PermissionPromptBanner'

export function SettingsPage() {
  const profile = useProfile()
  const settings = useSettings()
  const { notify } = useToast()
  const { t, language, setLanguage } = useI18n()
  const en = language === 'en'
  const input = useRef<HTMLInputElement>(null)
  const [confirm, setConfirm] = useState(false)
  const [importing, setImporting] = useState(false)
  /**
   * Edits are tracked as an OVERRIDE, not as a copy of the profile.
   *
   * `null` means "no local edit yet — show the stored profile". This replaces a
   * state-resetting effect: the previous version copied the profile into state
   * and then re-synced it in an effect, which rendered the stale value first and
   * would discard an in-progress edit as soon as a background cloud sync
   * rewrote `profile`.
   */
  const [draft, setDraft] = useState<{ name: string; motto: string } | null>(null)
  const [savingProfile, setSavingProfile] = useState(false)
  const name = draft?.name ?? profile.displayName
  const motto = draft?.motto ?? profile.motto
  const setName = (value: string) => setDraft((current) => ({ name: value, motto: current?.motto ?? profile.motto }))
  const setMotto = (value: string) => setDraft((current) => ({ name: current?.name ?? profile.displayName, motto: value }))

  const backup = () => {
    try {
      const fileName = downloadBackup()
      notify(`${t('backupDownloaded')}: ${fileName}`, 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    }
  }

  const load = async (file?: File) => {
    if (!file) return
    setImporting(true)
    try {
      await importBackup(file)
      notify(t('backupRestored'), 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('importInvalid'), 'danger')
    } finally {
      setImporting(false)
      if (input.current) input.current.value = ''
    }
  }

  const workspace = settings.workspaceTheme === 'cs' ? 'cs' : 'dream'

  const saveProfile = async () => {
    setSavingProfile(true)
    try {
      const fallbackName = workspace === 'cs'
        ? (en ? 'Engineer' : 'مهندس')
        : (en ? 'Artist' : 'فنانة')
      await updateProfile({ displayName: name.trim() || fallbackName, motto })
      // Hand the fields back to the stored profile: the write is confirmed, so
      // the override is no longer needed and later syncs can show through.
      setDraft(null)
      notify(t('save'), 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    } finally {
      setSavingProfile(false)
    }
  }

  const switchWorkspace = async (next: 'dream' | 'cs') => {
    try {
      await updateSettings({ workspaceTheme: next })
      notify(next === 'cs' ? t('workspaceCsTitle') : t('workspaceDreamTitle'), 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    }
  }

  return (
    <PageFrame className="page-stack">
      <PageHeading eyebrow={t('settings')} title={t('settings')} subtitle={t('localStorageNotice')} />

      <div className="settings-grid">
        <div className="settings-column">
          <Card className="settings-card">
            <h2 className="section-head__title">{en ? 'Your profile' : 'ملفك'}</h2>
            <div className="form-grid">
              <Field label={t('profileName')} className="form-grid__full">
                <TextInput value={name} onChange={(event) => setName(event.target.value)} maxLength={60} />
              </Field>
              <Field label={t('intentionHint')} className="form-grid__full">
                <TextInput value={motto} onChange={(event) => setMotto(event.target.value)} maxLength={140} />
              </Field>
            </div>
            <div className="row row--end" style={{ marginTop: 12 }}>
              <Button variant="primary" loading={savingProfile} onClick={() => { void saveProfile() }}>{t('save')}</Button>
            </div>
          </Card>

          <Card className="settings-card">
            <h2 className="section-head__title">{t('workspaceThemeTitle')}</h2>
            <p className="t-sm t-muted">{t('workspaceThemeHint')}</p>
            <div className="theme-pack-grid" role="radiogroup" aria-label={t('workspaceThemeTitle')}>
              <button
                type="button"
                role="radio"
                aria-checked={workspace === 'dream'}
                className={`theme-pack-card ${workspace === 'dream' ? 'theme-pack-card--active' : ''}`}
                onClick={() => { void switchWorkspace('dream') }}
              >
                <div className="theme-pack-preview theme-pack-preview--dream" aria-hidden="true">
                  <span style={{ fontWeight: 800, fontSize: 13 }}>✦ {en ? 'Dream' : 'الحُلم'}</span>
                  <span className="theme-pack-swatches">
                    <i style={{ background: '#b66b52' }} />
                    <i style={{ background: '#89977b' }} />
                    <i style={{ background: '#e7c9c0' }} />
                  </span>
                </div>
                <div className="theme-pack-card__title">
                  <span>{t('workspaceDreamTitle')}</span>
                  {workspace === 'dream' && <span className="theme-pack-card__badge">{t('workspaceActive')}</span>}
                </div>
                <p className="theme-pack-card__desc">{t('workspaceDreamDesc')}</p>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={workspace === 'cs'}
                className={`theme-pack-card ${workspace === 'cs' ? 'theme-pack-card--active' : ''}`}
                onClick={() => { void switchWorkspace('cs') }}
              >
                <div className="theme-pack-preview theme-pack-preview--cs" aria-hidden="true">
                  <span style={{ fontWeight: 800, fontSize: 13, fontFamily: 'ui-monospace, monospace' }}>&lt;/&gt; CS Pro</span>
                  <span className="theme-pack-swatches">
                    <i style={{ background: '#3b82f6' }} />
                    <i style={{ background: '#10b981' }} />
                    <i style={{ background: '#22d3ee' }} />
                  </span>
                </div>
                <div className="theme-pack-card__title">
                  <span>{t('workspaceCsTitle')}</span>
                  {workspace === 'cs' && <span className="theme-pack-card__badge">{t('workspaceActive')}</span>}
                </div>
                <p className="theme-pack-card__desc">{t('workspaceCsDesc')}</p>
              </button>
            </div>

            <div style={{ marginTop: 16 }}>
              <p className="t-sm" style={{ fontWeight: 700, marginBottom: 8 }}>{t('colorModeTitle')}</p>
              <div className="row row--wrap">
                {(['light', 'dark', 'system'] as const).map((mode) => (
                  <Button
                    key={mode}
                    size="sm"
                    variant={settings.theme === mode ? 'primary' : 'secondary'}
                    onClick={() => { void updateSettings({ theme: mode }).catch((error) => notify(error instanceof Error ? error.message : t('retry'), 'danger')) }}
                  >
                    {mode === 'light' ? t('themeLight') : mode === 'dark' ? t('themeDark') : t('themeSystem')}
                  </Button>
                ))}
              </div>
            </div>

            {workspace === 'cs' && (
              <div style={{ marginTop: 16 }}>
                <p className="t-sm" style={{ fontWeight: 700, marginBottom: 4 }}>{t('csAccentTitle')}</p>
                <div className="cs-accent-row" role="radiogroup" aria-label={t('csAccentTitle')}>
                  {([
                    { id: 'blue', label: t('csAccentBlue'), swatch: '#2563eb' },
                    { id: 'emerald', label: t('csAccentEmerald'), swatch: '#10b981' },
                    { id: 'cyan', label: t('csAccentCyan'), swatch: '#06b6d4' },
                    { id: 'violet', label: t('csAccentViolet'), swatch: '#8b5cf6' },
                    { id: 'amber', label: t('csAccentAmber'), swatch: '#f59e0b' },
                  ] as Array<{ id: CsAccentPreset; label: string; swatch: string }>).map((preset) => {
                    const active = (settings.csAccent ?? 'blue') === preset.id
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`cs-accent-btn ${active ? 'cs-accent-btn--active' : ''}`}
                        onClick={() => {
                          void updateSettings({ csAccent: preset.id })
                            .then(() => notify(preset.label, 'success'))
                            .catch((error) => notify(error instanceof Error ? error.message : t('retry'), 'danger'))
                        }}
                      >
                        <span className="cs-accent-dot" style={{ background: preset.swatch }} aria-hidden="true" />
                        <span>{preset.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </Card>

          <Card className="settings-card">
            <h2 className="section-head__title">{t('language')}</h2>
            <div className="row row--wrap" style={{ marginBottom: 14 }}>
              <Button variant={language === 'en' ? 'primary' : 'secondary'} onClick={() => setLanguage('en')}>{t('english')}</Button>
              <Button variant={language === 'ar' ? 'primary' : 'secondary'} onClick={() => setLanguage('ar')}>{t('arabic')}</Button>
            </div>
            <Toggle
              label={t('soundEnabled')}
              description={t('timerSound')}
              checked={settings.soundEnabled}
              onChange={(checked) => { void updateSettings({ soundEnabled: checked }).catch((error) => notify(error instanceof Error ? error.message : t('retry'), 'danger')) }}
            />
          </Card>

          <AiSettingsCard />

          {workspace === 'cs' && <DeveloperPatchCard />}

          <AuthPanel />

          <AppLockSettings />
        </div>

        <div className="settings-column">
          <PermissionsSettingsCard />
          <ReminderSettings />

          <Card className="settings-card">
            <h2 className="section-head__title">{t('backupData')}</h2>
            <p className="t-sm t-muted">{t('backupHint')}</p>
            <div className="row row--wrap" style={{ marginTop: 12 }}>
              <Button variant="secondary" leadingIcon={<DownloadIcon size={16} />} onClick={backup}>{t('downloadBackup')}</Button>
              <Button variant="secondary" leadingIcon={<UploadIcon size={16} />} loading={importing} onClick={() => input.current?.click()}>{t('restoreBackup')}</Button>
              <input ref={input} type="file" accept="application/json,.json" hidden onChange={(event) => { void load(event.target.files?.[0]) }} />
            </div>
          </Card>

          <Card className="settings-card settings-card--danger">
            <h2 className="section-head__title">{t('clearLocalData')}</h2>
            <p className="t-sm t-muted">{t('clearDataConfirmBody')}</p>
            <Button variant="danger" onClick={() => setConfirm(true)} style={{ marginTop: 12 }}>{t('clearLocalData')}</Button>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirm}
        title={t('clearDataConfirmTitle')}
        message={t('clearDataConfirmBody')}
        confirmLabel={t('clearDataConfirm')}
        cancelLabel={t('cancel')}
        destructive
        onConfirm={async () => {
          setConfirm(false)
          try { await resetAllData(); notify(t('notificationsCleared'), 'info') }
          catch (error) { notify(error instanceof Error ? error.message : t('retry'), 'danger') }
        }}
        onCancel={() => setConfirm(false)}
      />
    </PageFrame>
  )
}
