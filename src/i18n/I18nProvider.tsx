import { useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { updateSettings, useSettings } from '../services/store'
import { toValidDate } from '../services/date'
import { I18nContext } from './useI18n'
import { messages, type Language, type TranslationKey } from './translations'

/**
 * CS & Tech Pro workspace copy overrides.
 *
 * Keeps the default Dream & Fine Arts theme untouched for existing users while
 * giving the CS & Tech Pro theme crisp, technical, masculine Arabic & English
 * copy across the entire interface.
 */
const CS_OVERRIDES: Record<Language, Partial<Record<TranslationKey, string>>> = {
  en: {
    tagline: 'Code, study, focus & ship — all in one workspace.',
    brandCaption: 'CS & Tech Pro Workspace',
    navigation: 'Workspace',
    secondaryMessage: 'Stay sharp. Ship clean work every day.',
    dreamGreeting: 'Ready to build and ship today',
    dailyGoalDefault: 'Pick one high-impact task and execute cleanly.',
    encouragement: 'Consistent daily commits compound into mastery.',
    studio: 'Whiteboard',
    studioSubtitle: 'Sketch system architectures, flowcharts, wireframes, and notes.',
    studioTitle: 'Tech Whiteboard',
    dreamStudioIntro: 'Whiteboard & Diagram Studio',
    dreamStudioBody: 'Draw system diagrams, wireframes, algorithms, and keep your technical goals & notes.',
    enterStudio: 'Open whiteboard',
    artGoals: 'Tech goals',
    artGoalsDescription: 'Concrete engineering, study, and project milestones.',
    artGoalsCompleted: 'Goals completed',
    ideaBook: 'Dev journal',
    journalDescription: 'Capture architecture ideas, debugging notes, and daily reflections.',
    drawingChallenge: 'Practice drills',
    drawingChallengesDescription: 'Timed technical or diagramming exercises.',
    artworkGallery: 'Saved boards',
    artworksInGallery: 'Saved diagrams',
    futureLetter: 'Future milestones',
    themeLight: 'Light — Carbon Daylight',
    themeDark: 'Dark — Midnight Terminal',
    focusGreeting: 'Deep work mode',
    sessionComplete: 'Deep work block complete — great focus!',
    focusDone: 'Focus block finished. Take a quick recharge.',
    breakDone: 'Break finished — ready for the next sprint?',
  },
  ar: {
    tagline: 'برمجة، مذاكرة، تنظيم وتركيز — كله في مساحة عمل واحدة.',
    brandCaption: 'مساحة حاسبات وشغل تقني',
    navigation: 'مساحة العمل',
    secondaryMessage: 'شغل منظم، خطوة ثابتة كل يوم، وإنجاز حقيقي.',
    dreamGreeting: 'جاهز تنجز شغلك ومذاكرتك النهاردة',
    dailyGoalDefault: 'اختار أهم مهمة النهاردة وخلّصها بتركيز كامل.',
    encouragement: 'الاستمرارية كل يوم بتصنع فرق ضخم في مستواك التقني وشغلك.',
    studio: 'السبورة',
    studioSubtitle: 'ارسم مخططات برمجية، Flowcharts، أفكار مشاريع أو ملاحظات سريعة.',
    studioTitle: 'سبورة التخطيط',
    dreamStudioIntro: 'السبورة والمخططات الهندسية',
    dreamStudioBody: 'ارسم Architectures، مخططات خوارزميات، واجهات، وتابع أهدافك وملاحظاتك.',
    enterStudio: 'افتح السبورة',
    artGoals: 'أهدافي التقنية',
    artGoalsDescription: 'أهداف عملية لمشاريعك، كورساتك وتطوير مستواك.',
    artGoalsCompleted: 'أهداف مكتملة',
    ideaBook: 'دفتر الأفكار والكود',
    journalDescription: 'سجّل أفكار المشاريع وملاحظات الشغل والمذاكرة هنا.',
    drawingChallenge: 'تمارين عملية',
    drawingChallengesDescription: 'تمارين يومية منظمة قابلة للتعديل.',
    artworkGallery: 'مخططاتي المحفوظة',
    artworksInGallery: 'لوحات ومخططات',
    futureLetter: 'رسائلي للمستقبل',
    themeLight: 'فاتح — تقني نهاري',
    themeDark: 'داكن — وضع المبرمجين',
    focusGreeting: 'وضع التركيز العميق',
    resumeFocus: 'كمّل الجلسة',
    startFocus: 'ابدأ التركيز',
    sessionComplete: 'جلسة تركيز مكتملة — عاش يا بطل!',
    focusDone: 'الجلسة خلصت. خد نفس وارتاح شوية.',
    breakDone: 'الاستراحة خلصت — جاهز تكمل؟',
    planSession: 'رتّب الجلسة',
    sessionProgressLink: 'شوف إنجازاتك',
    focusHelper: 'لما المؤقت يخلص بتتسجل الجلسة المكتملة تلقائياً.',
    alarmDateHint: 'سيبه فاضي عشان يتكرر كل يوم.',
    alarmTitleRequired: 'اكتب اسم للمنبه.',
    alarmTimeRequired: 'اختار الوقت.',
    alarmWebLimit: 'المنبهات في المتصفح بترنّ لما 4uLife يكون مفتوح. للمنبهات في الخلفية استخدم تطبيق أندرويد.',
    alarmAndroidLimit: 'أندرويد ممكن يأخر المنبه لو موفر البطارية شغال. فعّل المنبهات الدقيقة والإشعارات.',
    alarmPermissionDenied: 'صلاحية الإشعارات مرفوضة. فعّل الإشعارات من إعدادات النظام.',
    alarmPreviewSent: 'تم إرسال إشعار تجريبي بالنغمة دي — شوفه في شريط الإشعارات.',
    taskSavedDeviceOnly: 'اتحفظت على الجهاز ده بس. سجّل الدخول وانقل بياناتك المحلية لحفظ نسخة في حسابك.',
    taskSavedCloudPending: 'اتحفظت على الجهاز ده. نسخة الحساب متأخرة؛ راجع حالة المزامنة وحاول تاني لما الاتصال يرجع.',
    webPushError_sign_in_required: 'سجّل الدخول لتفعيل الإشعارات على حسابك.',
    webPushError_service_worker: 'عامل الخدمة غير متاح. جرّب بعد تحديث الصفحة.',
    androidPushSignInRequired: 'سجّل الدخول لربط الجهاز بحسابك.',
    androidPushPermissionDenied: 'تم رفض إذن الإشعارات. اسمح بالإشعارات من إعدادات أندرويد.',
    studioLayerLocked: 'الطبقة مقفولة. افتحها عشان ترسم عليها.',
    studioNoRecentColors: 'الألوان اللي تستخدمها هتظهر هنا.',
    studioNoSavedColors: 'احفظ لون عشان ترجع له بعدين.',
    studioSaveColor: 'احفظ اللون الحالي',
    studioOpenTools: 'افتح الأدوات',
    studioCloseTools: 'اقفل الأدوات',
    acSettingsConfirmSendHint: 'اطلب التأكيد قبل الإرسال لكل الجماهير.',
  },
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const settings = useSettings()
  const language: Language = settings.language === 'ar' ? 'ar' : 'en'
  const workspace = settings.workspaceTheme === 'cs' ? 'cs' : 'dream'
  const dir: 'ltr' | 'rtl' = language === 'ar' ? 'rtl' : 'ltr'

  useEffect(() => {
    document.documentElement.lang = language === 'ar' ? 'ar-EG' : 'en-US'
    document.documentElement.dir = dir
  }, [language, dir])

  const locale: 'en-US' | 'ar-EG' = language === 'ar' ? 'ar-EG' : 'en-US'
  const setLanguage = useCallback((next: Language) => updateSettings({ language: next }), [])
  const t = useCallback((key: TranslationKey, params?: Record<string, string | number>) => {
    const raw = (workspace === 'cs' ? CS_OVERRIDES[language][key] : undefined) ?? messages[language][key]
    if (!params) return raw
    let result: string = raw
    for (const [token, value] of Object.entries(params)) result = result.replaceAll(`{${token}}`, String(value))
    return result
  }, [language, workspace])
  const formatDate = useCallback((date: Date | string, options: Intl.DateTimeFormatOptions = { dateStyle: 'long' }) => {
    // Any unparsable date is rendered as an em dash. A raw `Intl.format()` on an
    // invalid Date throws RangeError('Invalid time value'), which used to
    // unmount the whole route — this keeps a bad record to one bad cell.
    const parsed = toValidDate(date)
    if (!parsed) return '—'
    try {
      return new Intl.DateTimeFormat(locale, { ...options, calendar: 'gregory' }).format(parsed)
    } catch {
      return '—'
    }
  }, [locale])
  const formatNumber = useCallback((value: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale, options).format(value), [locale])
  const value = useMemo(() => ({ language, dir, locale, t, formatDate, formatNumber, setLanguage }), [language, dir, locale, t, formatDate, formatNumber, setLanguage])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
