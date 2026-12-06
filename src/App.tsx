import { Route, Routes } from 'react-router-dom'
import { useEffect } from 'react'
import { AppShell } from './app/AppShell'
import { HomePage } from './pages/HomePage'
import { TasksPage } from './pages/TasksPage'
import { SchedulePage } from './pages/SchedulePage'
import { FocusPage } from './pages/FocusPage'
import { StudioPage } from './pages/StudioPage'
import { ToolsPage } from './pages/ToolsPage'
import { ProgressPage } from './pages/ProgressPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { CalendarPage } from './pages/CalendarPage'
import { SettingsPage } from './pages/SettingsPage'
import { ReviewPage } from './pages/ReviewPage'
import { ExamPage } from './pages/ExamPage'
import { CoursesPage } from './pages/CoursesPage'
import { AutomationsPage } from './pages/AutomationsPage'
import { WhiteboardPage } from './pages/WhiteboardPage'
import { CompanyPage } from './pages/CompanyPage'
import { ToastProvider } from './components/Toast'
import { AdminPage } from './pages/AdminPage'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AlarmRingingModal, triggerAlarmRinging } from './components/AlarmRingingModal'
import { LockGate } from './app/LockGate'
import { initializeAndroidPush } from './services/androidPush'
import { initializeLocalAlarms } from './services/reminders'
import { startWebAlarmRunner } from './services/webAlarmRunner'
import { startAutomationRunner } from './services/automations'
import { getState, pushNotification, syncServerAnnouncements, updateAlarm } from './services/store'

/**
 * Application routes.
 *
 * NOTE: I18nProvider is intentionally NOT here. It is mounted in main.tsx,
 * above LaunchGate, so the first-launch WelcomePage (rendered outside App) is
 * inside the same i18n context. Adding a second provider here would nest two
 * independent subscription trees for the same settings.
 */
function App() {
  useEffect(() => {
    let active = true
    let removePushListeners: (() => void) | null = null
    let removeAlarmListeners: (() => void) | null = null
    void initializeAndroidPush()
      .then((remove) => {
        if (active) removePushListeners = remove
        else remove()
      })
      .catch((error: unknown) => console.error('Android push initialization failed.', error))

    void initializeLocalAlarms(getState().settings.reminders, ({ reminderId, title, dated }) => {
      const matched = reminderId ? getState().settings.reminders.find((r) => r.id === reminderId) : undefined
      triggerAlarmRinging({
        id: reminderId ?? `alm_${Date.now()}`,
        label: title,
        time: matched?.time ?? new Date().toTimeString().slice(0, 5),
        tone: matched?.tone ?? 'alarm',
      })
      pushNotification({ kind: 'alarm', title, body: title })
      if (dated && reminderId) {
        void updateAlarm(reminderId, { enabled: false }).catch(() => undefined)
      }
    }).then((remove) => {
      if (active) removeAlarmListeners = remove
      else remove()
    }).catch(() => undefined)

    const stopWebAlarms = startWebAlarmRunner()
    const stopAutomations = startAutomationRunner()
    const onForegroundPush = () => {
      void syncServerAnnouncements().catch(() => undefined)
    }
    window.addEventListener('alhelm:foreground-push', onForegroundPush)

    return () => {
      active = false
      removePushListeners?.()
      removeAlarmListeners?.()
      stopWebAlarms()
      stopAutomations()
      window.removeEventListener('alhelm:foreground-push', onForegroundPush)
    }
  }, [])

  return (
      <ToastProvider>
      <ErrorBoundary>
      {/*
        THE LOCK WRAPS THE ENTIRE ROUTER.

        It used to be a LAYOUT ROUTE (`<Route element={<LockGate><AppShell/></LockGate>}>`),
        which put it INSIDE the router. That had two consequences:

          - every navigation remounted the gate, so its in-memory
            `sessionLocked` flag could be lost, and
          - a route entry reached any other way was not guaranteed to pass
            through a locked state at all. Verified in the running app: loading
            with a PIN configured but deep-linking to `#/tasks` showed NO lock
            screen, and the Tasks page was fully interactive.

        Above the router there is exactly one gate, mounted for the whole
        session, and no route — direct link, deep link, back/forward, or
        programmatic — can render without passing it.
      */}
      <LockGate>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="schedule" element={<SchedulePage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="focus" element={<FocusPage />} />
          <Route path="courses" element={<CoursesPage />} />
          <Route path="automations" element={<AutomationsPage />} />
          <Route path="company" element={<CompanyPage />} />
          <Route path="whiteboard" element={<WhiteboardPage />} />
          <Route path="studio" element={<StudioPage />} />
          <Route path="tools" element={<ToolsPage />} />
          <Route path="progress" element={<ProgressPage />} />
          <Route path="review" element={<ReviewPage />} />
          <Route path="exams" element={<ExamPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="admin" element={<AdminPage />} />
          <Route path="*" element={<HomePage />} />
        </Route>
      </Routes>
      <AlarmRingingModal />
      </LockGate>
      </ErrorBoundary>
      </ToastProvider>
  )
}

export default App
