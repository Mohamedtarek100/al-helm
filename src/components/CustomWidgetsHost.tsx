import { useEffect, useState } from 'react'
import { Card, CardHeader } from './Card'
import { Button } from './Button'
import { SparkIcon } from './icons'
import { useI18n } from '../i18n/useI18n'
import { useSettings } from '../services/store'
import {
  buildSandboxedHtmlDoc,
  listLivePatches,
  removeLivePatch,
  subscribeLivePatches,
  type AppLivePatch,
} from '../services/appLivePatch'

/**
 * Renders live custom HTML/CSS/JS widgets installed onto the Dashboard by the AI Agent.
 * Every widget runs in an isolated `<iframe sandbox="allow-scripts">` and can be removed in 1 click.
 */
export function CustomWidgetsHost() {
  const { language } = useI18n()
  const en = language === 'en'
  const settings = useSettings()
  const isDark = settings.theme === 'dark'
  const [widgets, setWidgets] = useState<AppLivePatch[]>(() =>
    listLivePatches().filter((p) => p.kind === 'widget' && p.enabled),
  )

  useEffect(() => subscribeLivePatches(() => {
    setWidgets(listLivePatches().filter((p) => p.kind === 'widget' && p.enabled))
  }), [])

  if (widgets.length === 0) return null

  return (
    <section style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 14 }} aria-label={en ? 'AI Custom Widgets' : 'أدوات الـ AI المخصصة'}>
      {widgets.map((w) => (
        <Card key={w.id}>
          <CardHeader
            title={w.name}
            subtitle={w.description || (en ? 'Live custom widget installed by AI Agent' : 'أداة تفاعلية مضافة بواسطة مساعد الـ AI')}
            icon={<SparkIcon size={18} />}
            action={(
              <Button size="sm" variant="ghost" onClick={() => removeLivePatch(w.id)}>
                {en ? 'Remove' : 'إزالة'}
              </Button>
            )}
          />
          <iframe
            title={w.name}
            sandbox="allow-scripts"
            srcDoc={buildSandboxedHtmlDoc(w.code, isDark)}
            className="ai-sandbox-frame"
            style={{ width: '100%', height: w.height ?? 260, border: '1px solid var(--line)', borderRadius: 12 }}
          />
        </Card>
      ))}
    </section>
  )
}
