import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { BellIcon, BoardIcon, BookIcon, BotSparkIcon, BuildingIcon, CogIcon, HomeIcon, CalendarIcon, CheckSquareIcon, MenuIcon, CloseIcon, PaletteIcon, SparkIcon, TimerIcon, TrendIcon, SunIcon, MoonIcon, MonitorIcon } from '../components/icons'
import { useCollection, updateSettings, useSettings, syncServerAnnouncements } from '../services/store'
import { useToast } from '../components/toastContext'
import { setAgentUiContext } from '../services/aiProgress'
import { useAdminGate } from '../services/edge/adminGate'
import { UpdateBanner } from '../components/UpdateBanner'
import { SyncIndicator } from '../components/SyncIndicator'
import { AiAgentDrawer } from '../components/AiAgentDrawer'
import { CommandPalette } from '../components/CommandPalette'
import { PermissionPromptBanner } from '../components/PermissionPromptBanner'
import { useFocusTimer } from '../services/focusTimer'
import { cn } from '../utils/cn'
import { useI18n } from '../i18n/useI18n'
import type { TranslationKey } from '../i18n/translations'
import type { Settings } from '../types'

const nav: { to: string; key: TranslationKey; icon: typeof HomeIcon; end?: boolean; csOnly?: boolean; dreamOnly?: boolean }[] = [
  { to: '/', key: 'home', icon: HomeIcon, end: true },
  { to: '/schedule', key: 'schedule', icon: CalendarIcon },
  { to: '/calendar', key: 'calendarPage', icon: CalendarIcon },
  { to: '/tasks', key: 'tasks', icon: CheckSquareIcon },
  { to: '/focus', key: 'focus', icon: TimerIcon },
  { to: '/company', key: 'companyNav', icon: BuildingIcon, csOnly: true },
  { to: '/whiteboard', key: 'whiteboardNav', icon: BoardIcon },
  { to: '/courses', key: 'coursesNav', icon: BookIcon, csOnly: true },
  { to: '/automations', key: 'automationsNav', icon: SparkIcon, csOnly: true },
  { to: '/studio', key: 'studio', icon: PaletteIcon, dreamOnly: true },
  { to: '/tools', key: 'toolsNav', icon: SparkIcon },
  { to: '/progress', key: 'progress', icon: TrendIcon },
  { to: '/review', key: 'review', icon: CalendarIcon },
  { to: '/exams', key: 'exams', icon: CalendarIcon },
  { to: '/notifications', key: 'notifications', icon: BellIcon },
  { to: '/settings', key: 'settings', icon: CogIcon },
]

/**
 * Admin is never part of the static list: the entry is added only after the
 * server confirms the signed-in account is on its allowlist. Leaving the route
 * reachable is deliberate — the page itself renders an explicit denied state,
 * and the Edge Function remains the real authorization gate.
 */
const adminNavItem: (typeof nav)[number] = { to: '/admin', key: 'adminTitle' as TranslationKey, icon: CogIcon }

function Brand() {
  const { t } = useI18n()
  return (
    <div className="app-brand">
      <img className="brand-mark" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" />
      <div>
        <div className="brand-wordmark">{t('brand')}</div>
        <div className="brand-caption">{t('brandCaption')}</div>
      </div>
    </div>
  )
}

function ThemeToggle() {
  const { t } = useI18n()
  const settings = useSettings()
  const cycle: Settings['theme'][] = ['light', 'dark', 'system']
  const next = cycle[(cycle.indexOf(settings.theme) + 1) % 3]
  const Icon = settings.theme === 'dark' ? MoonIcon : settings.theme === 'system' ? MonitorIcon : SunIcon
  const label = settings.theme === 'dark' ? t('themeDark') : settings.theme === 'system' ? t('themeSystem') : t('themeLight')
  return (
    <button
      className="icon-btn icon-btn--ghost"
      type="button"
      aria-label={`${t('theme')}: ${label}`}
      title={`${t('theme')}: ${label}`}
      onClick={() => { void updateSettings({ theme: next }).catch(() => {}) }}
    >
      <Icon size={20} />
    </button>
  )
}

export function AppShell() {
  const { t, language, setLanguage } = useI18n()
  const { notify } = useToast()
  const location = useLocation()
  const settings = useSettings()
  const isCs = settings.workspaceTheme === 'cs'

  useEffect(() => {
    setAgentUiContext({ route: location.pathname })
  }, [location.pathname])

  useEffect(() => {
    const onOfflineSynced = (event: Event) => {
      const count = (event as CustomEvent<{ count?: number }>).detail?.count ?? 1
      notify(
        language === 'en'
          ? `Back online — synced ${count} offline change(s) to your account!`
          : `رجع الإنترنت — تمت مزامنة ${count} تغييرات أوفلاين مع حسابك بنجاح!`,
        'success',
      )
    }
    window.addEventListener('alhelm:offline-synced', onOfflineSynced)
    return () => window.removeEventListener('alhelm:offline-synced', onOfflineSynced)
  }, [language, notify])
  const notifications = useCollection('notifications')
  const tasks = useCollection('tasks')
  const unread = notifications.filter((item) => !item.read).length
  const openTasks = tasks.filter((item) => !item.completed).length

  /**
   * Pull server announcements for the header badge.
   *
   * The badge previously only reflected notifications created IN THIS SESSION,
   * because the server feed was fetched solely by the notifications page. An
   * announcement sent while the app was closed therefore produced no bell dot
   * until the user opened the very page the badge was supposed to lead them to.
   * Syncing on mount, on focus and every two minutes fixes the count without
   * pretending this is realtime. Failure is silent here: the notifications page
   * reports the problem where the user can act on it.
   */
  useEffect(() => {
    const sync = () => { void syncServerAnnouncements().catch(() => undefined) }
    sync()
    const timer = window.setInterval(sync, 120_000)
    const onFocus = () => { if (document.visibilityState === 'visible') sync() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [])
  const [menuOpen, setMenuOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [cmdkOpen, setCmdkOpen] = useState(false)
  const [queuedAiPrompt, setQueuedAiPrompt] = useState<string | null>(null)
  const focusTimer = useFocusTimer()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdkOpen((open) => !open)
      }
    }
    const onOpenAi = (event: Event) => {
      const custom = event as CustomEvent<{ prompt?: string }>
      if (custom.detail?.prompt) setQueuedAiPrompt(custom.detail.prompt)
      setAiOpen(true)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('alhelm:open-ai', onOpenAi)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('alhelm:open-ai', onOpenAi)
    }
  }, [])
  const adminGate = useAdminGate()
  // Strictly isolate CS Pro navigation from Dream (Girls) navigation while keeping
  // all routes reachable by direct URL or AI actions.
  const themedNav = nav.filter((item) => (isCs ? !item.dreamOnly : !item.csOnly))
  const items = adminGate.state === 'authorized' ? [...themedNav, adminNavItem] : themedNav
  const mobileBottomTargets = isCs
    ? ['/', '/tasks', '/company', '/whiteboard', '/tools']
    : ['/', '/tasks', '/whiteboard', '/studio', '/schedule']
  // The drawer is closed by the user (backdrop, close button, link tap) rather
  // than by an effect watching the route. Closing on tap is what actually
  // happens, it leaves no half-closed drawer if a navigation is cancelled, and
  // it removes a cascading render on every navigation.
  const closeMenu = () => setMenuOpen(false)
  return (
    <div className="app-frame">
      <header className="app-topbar">
        <div className="topbar-left">
          <button className="mobile-menu-btn" type="button" aria-expanded={menuOpen} aria-controls="mobile-drawer" aria-label={t('primaryNavigation')} onClick={() => setMenuOpen(true)}>
            <MenuIcon size={22} />
          </button>
          <Brand />
        </div>
        <div className="topbar-actions">
          {focusTimer.running && (
            <NavLink className="topbar-focus-pill" to="/focus" aria-label={t('focusTitle')}>
              <span className="topbar-focus-pill__dot" aria-hidden="true" />
              {String(Math.floor(focusTimer.remaining / 60)).padStart(2, '0')}:{String(focusTimer.remaining % 60).padStart(2, '0')}
            </NavLink>
          )}
          {isCs && (
            <button
              type="button"
              className="cmdk-trigger"
              aria-label={t('cmdkButton')}
              onClick={() => setCmdkOpen(true)}
            >
              <span>{t('cmdkButton')}</span>
              <span className="cmdk-kbd">Ctrl K</span>
            </button>
          )}
          <button
            type="button"
            className="topbar-ai-btn"
            aria-label={t('aiTitle')}
            onClick={() => setAiOpen(true)}
          >
            <BotSparkIcon size={16} />
            <span>{t('aiOpen')}</span>
          </button>
          <SyncIndicator />
          <ThemeToggle />
          <button className="language-toggle" type="button" onClick={() => setLanguage(language === 'en' ? 'ar' : 'en')} aria-label={language === 'en' ? 'Switch to Arabic' : 'Switch to English'}>{language === 'en' ? 'العربية' : 'English'}</button>
          <NavLink className="topbar-bell" to="/notifications" aria-label={t('notifications')}>
            <BellIcon size={20} />
            {/* Red dot: present whenever any notification is unread, derived from
                state so it appears on arrival without opening the page. The count
                is shown as well when it fits. */}
            {unread > 0 && <span className="topbar-dot" aria-hidden="true" />}
            {unread > 0 && <span className="topbar-badge">{unread}</span>}
          </NavLink>
          <NavLink className="topbar-bell" to="/settings" aria-label={t('settings')}>
            <CogIcon size={20} />
          </NavLink>
        </div>
      </header>
      {menuOpen && (
        <div className="mobile-drawer" id="mobile-drawer" role="dialog" aria-modal="true" aria-label={t('primaryNavigation')}>
          <div className="mobile-drawer__backdrop" onClick={closeMenu} />
          <aside className="mobile-drawer__panel" aria-label={t('primaryNavigation')}>
            <div className="mobile-drawer__head">
              <Brand />
              <button className="mobile-drawer__close" type="button" aria-label={t('close')} onClick={closeMenu}>
                <CloseIcon size={20} />
              </button>
            </div>
            <nav className="mobile-drawer__nav">
              {items.map(({ to, key, icon: Icon, end }) => {
                const label = t(key)
                const badge = to === '/tasks' ? openTasks : to === '/notifications' ? unread : 0
                return (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    onClick={closeMenu}
                    className={({ isActive }) => cn('mobile-drawer__link', isActive && 'mobile-drawer__link--active')}
                  >
                    <span className="mobile-drawer__icon"><Icon size={20} /></span>
                    <span className="mobile-drawer__label">{label}</span>
                    {badge > 0 && <span className="mobile-nav__badge">{badge}</span>}
                  </NavLink>
                )
              })}
            </nav>
          </aside>
        </div>
      )}
      <div className="app-body">
        <aside className="sidebar" aria-label={t('primaryNavigation')}>
          <p className="sidebar__caption">{t('navigation')}</p>
          <nav className="nav-list">
            {items.map(({ to, key, icon: Icon, end }) => {
              const label = t(key)
              const badge = to === '/tasks' ? openTasks : to === '/notifications' ? unread : 0
              return (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) => cn('nav-link', isActive && 'nav-link--active')}
                >
                  <span className="nav-link__icon"><Icon size={20} /></span>
                  <span className="nav-link__label">{label}</span>
                  {badge > 0 && <span className="nav-link__badge">{badge}</span>}
                </NavLink>
              )
            })}
          </nav>
          <div className="sidebar__bottom">
            <div className="sidebar-note">
              <p className="sidebar-note__title">{t('secondaryMessage')}</p>
              <p className="sidebar-note__text">{t('encouragement')}</p>
            </div>
          </div>
        </aside>
        <main className="main-content" id="main-content">
          <UpdateBanner />
          <PermissionPromptBanner />
          <Outlet />
        </main>
      </div>
      <nav className="mobile-nav" aria-label={t('quickNavigation')}>
        <div className="mobile-nav__items">
          {themedNav.filter((item) => mobileBottomTargets.includes(item.to)).map(({ to, key, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => cn('mobile-nav__link', isActive && 'mobile-nav__link--active')}>
              <span className="mobile-nav__icon"><Icon size={20} />{to === '/tasks' && openTasks > 0 && <span className="mobile-nav__badge">{openTasks}</span>}</span>
              <span>{t(key)}</span>
            </NavLink>
          ))}
        </div>
      </nav>
      {!aiOpen && location.pathname !== '/whiteboard' && (
        <button type="button" className="ai-fab" aria-label={t('aiTitle')} onClick={() => setAiOpen(true)}>
          <BotSparkIcon size={20} />
          <span>{t('aiOpen')}</span>
        </button>
      )}
      <AiAgentDrawer
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        queuedPrompt={queuedAiPrompt}
        onConsumeQueuedPrompt={() => setQueuedAiPrompt(null)}
      />
      <CommandPalette
        open={cmdkOpen}
        onClose={() => setCmdkOpen(false)}
        onAskAi={(prompt) => {
          setQueuedAiPrompt(prompt)
          setAiOpen(true)
        }}
      />
    </div>
  )
}
