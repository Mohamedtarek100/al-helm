import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, IconButton } from '../components/Button'
import { Card } from '../components/Card'
import { EmptyState, ProgressBar } from '../components/Display'
import { Field, Select, TextArea, TextInput } from '../components/Field'
import { BookIcon, CheckIcon, PlusIcon, TimerIcon, TrashIcon } from '../components/icons'
import { PageFrame, PageHeading } from './PageFrame'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../components/toastContext'
import { todayKey } from '../services/date'
import { startFocusTimer } from '../services/focusTimer'
import {
  addCourseLesson,
  createCourse,
  createTask,
  deleteCourse,
  deleteCourseLesson,
  toggleCourseLesson,
  updateCourse,
  useSettings,
} from '../services/store'
import type { CourseItem } from '../types'

const PLATFORMS = ['YouTube', 'Coursera', 'Udemy', 'University', 'MIT OCW', 'Roadmap.sh', 'Books / Docs', 'Other']
const TRACKS = ['CS Core', 'Web Dev', 'Backend & DB', 'AI & ML', 'Mobile', 'Systems & OS', 'Cybersecurity', 'Art & Design', 'Other']

export function CoursesPage() {
  const { t, language, formatNumber } = useI18n()
  const en = language === 'en'
  const { notify } = useToast()
  const navigate = useNavigate()
  const settings = useSettings()
  const courses = useMemo(() => settings.courses ?? [], [settings.courses])

  const [filter, setFilter] = useState<'all' | 'active' | 'planned' | 'completed'>('all')
  const [search, setSearch] = useState('')
  const [showAdd, setShowAdd] = useState(false)

  // Add course form
  const [title, setTitle] = useState('')
  const [platform, setPlatform] = useState('YouTube')
  const [instructor, setInstructor] = useState('')
  const [track, setTrack] = useState('CS Core')
  const [url, setUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [lessonsBulk, setLessonsBulk] = useState('')

  // Per-course quick lesson input
  const [lessonDrafts, setLessonDrafts] = useState<Record<string, string>>({})

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return courses.filter((c) => {
      if (filter !== 'all' && c.status !== filter) return false
      if (!q) return true
      return (
        c.title.toLowerCase().includes(q)
        || c.platform.toLowerCase().includes(q)
        || c.instructor.toLowerCase().includes(q)
        || c.track.toLowerCase().includes(q)
      )
    })
  }, [courses, filter, search])

  const stats = useMemo(() => {
    const totalLessons = courses.reduce((s, c) => s + c.lessons.length, 0)
    const doneLessons = courses.reduce((s, c) => s + c.lessons.filter((l) => l.completed).length, 0)
    const pct = totalLessons > 0 ? Math.round((doneLessons / totalLessons) * 100) : 0
    return {
      active: courses.filter((c) => c.status === 'active').length,
      completed: courses.filter((c) => c.status === 'completed').length,
      totalLessons,
      doneLessons,
      pct,
    }
  }, [courses])

  const submitCourse = async () => {
    if (!title.trim()) return
    try {
      const parsedLessons = lessonsBulk
        .split(/\r?\n/)
        .map((line) => line.replace(/^[-•*\d.)\s]+/, '').trim())
        .filter(Boolean)
      await createCourse({
        title,
        platform,
        instructor,
        track,
        url,
        notes,
        lessons: parsedLessons,
      })
      setTitle('')
      setInstructor('')
      setUrl('')
      setNotes('')
      setLessonsBulk('')
      setShowAdd(false)
      notify(t('save'), 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('retry'), 'danger')
    }
  }

  const addLesson = async (courseId: string) => {
    const text = (lessonDrafts[courseId] ?? '').trim()
    if (!text) return
    await addCourseLesson(courseId, text)
    setLessonDrafts((prev) => ({ ...prev, [courseId]: '' }))
  }

  const sendNextLessonToTasks = async (course: CourseItem) => {
    const nextLesson = course.lessons.find((l) => !l.completed)
    const taskTitle = nextLesson ? `${course.title}: ${nextLesson.title}` : `${en ? 'Study course' : 'مذاكرة كورس'}: ${course.title}`
    await createTask({
      title: taskTitle.slice(0, 120),
      description: course.url ? `Course URL: ${course.url}` : '',
      subjectId: null,
      dueDate: todayKey(),
      dueTime: '',
      priority: 'high',
      category: 'study',
      estimatedMinutes: 45,
    })
    notify(en ? `Added "${taskTitle}" to Today's Tasks!` : `تمت إضافة «${taskTitle}» لمهام اليوم!`, 'success')
  }

  const startCourseFocus = (course: CourseItem) => {
    startFocusTimer({ kind: 'focus', minutes: 45 })
    notify(en ? `Started 45m deep focus for "${course.title}"` : `بدأنا جلسة تركيز 45 دقيقة لكورس «${course.title}»`, 'success')
    navigate('/focus')
  }

  return (
    <PageFrame className="page-stack">
      <PageHeading
        eyebrow={t('coursesNav')}
        title={t('coursesTitle')}
        subtitle={t('coursesSubtitle')}
        action={
          <Button variant="primary" leadingIcon={<PlusIcon size={16} />} onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? t('cancel') : t('courseNew')}
          </Button>
        }
      />

      {/* Summary Telemetry Strip */}
      <section className="pro-kpi-grid">
        <div className="pro-kpi-card">
          <div className="pro-kpi-head"><span className="pro-kpi-label">{en ? 'Active Courses' : 'الكورسات النشطة'}</span></div>
          <div className="pro-kpi-val">{formatNumber(stats.active)}</div>
          <div className="pro-kpi-sub">{formatNumber(courses.length)} {en ? 'total tracked' : 'إجمالي الكورسات'}</div>
        </div>
        <div className="pro-kpi-card">
          <div className="pro-kpi-head"><span className="pro-kpi-label">{en ? 'Lessons Done' : 'الدروس المنجزة'}</span></div>
          <div className="pro-kpi-val">{formatNumber(stats.doneLessons)} / {formatNumber(stats.totalLessons)}</div>
          <div className="pro-kpi-sub">{en ? 'Across all syllabi' : 'من كل الكورسات'}</div>
        </div>
        <div className="pro-kpi-card">
          <div className="pro-kpi-head"><span className="pro-kpi-label">{en ? 'Overall Mastery' : 'نسبة التقدم الكلي'}</span></div>
          <div className="pro-kpi-val">{formatNumber(stats.pct)}%</div>
          <ProgressBar value={stats.pct / 100} height={6} />
        </div>
        <div className="pro-kpi-card">
          <div className="pro-kpi-head"><span className="pro-kpi-label">{en ? 'Completed' : 'كورسات مكتملة'}</span></div>
          <div className="pro-kpi-val">{formatNumber(stats.completed)}</div>
          <div className="pro-kpi-sub">{en ? 'Finished tracks' : 'مسارات مكتملة'}</div>
        </div>
      </section>

      {showAdd && (
        <Card>
          <h2 className="section-head__title">{t('courseNew')}</h2>
          <div className="form-grid" style={{ marginTop: 12 }}>
            <Field label={t('courseName')} required>
              <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={en ? 'CS50x / Algorithms Specialization / System Design' : 'مثلاً: CS50 / خوارزميات / React المتقدم'} />
            </Field>
            <Field label={t('coursePlatform')}>
              <Select value={platform} onChange={(e) => setPlatform(e.target.value)}>
                {PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
              </Select>
            </Field>
            <Field label={t('courseTrack')}>
              <Select value={track} onChange={(e) => setTrack(e.target.value)}>
                {TRACKS.map((tr) => <option key={tr} value={tr}>{tr}</option>)}
              </Select>
            </Field>
            <Field label={t('courseInstructor')}>
              <TextInput value={instructor} onChange={(e) => setInstructor(e.target.value)} maxLength={80} placeholder={en ? 'Dr. / Instructor name' : 'اسم المحاضر / القناة'} />
            </Field>
            <Field label={t('courseUrl')} className="form-grid__full">
              <TextInput type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
            </Field>
            <Field label={t('courseLessonsBulk')} className="form-grid__full">
              <TextArea
                rows={4}
                value={lessonsBulk}
                onChange={(e) => setLessonsBulk(e.target.value)}
                placeholder={en ? 'One lesson per line:\nWeek 1: Arrays & Pointers\nWeek 2: Recursion & Sorting\nWeek 3: Graphs' : 'اكتب كل درس أو وحدة في سطر:\nالوحدة 1: الأساسيات\nالوحدة 2: هياكل البيانات\nالوحدة 3: المشروع العملي'}
              />
            </Field>
            <Field label={t('notes')} className="form-grid__full">
              <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={en ? 'Drive folder, exam weight, or study notes…' : 'رابط درايف، ملاحظات، أو خطة المذاكرة…'} />
            </Field>
          </div>
          <div className="row row--end" style={{ marginTop: 12, gap: 8 }}>
            <Button variant="ghost" onClick={() => setShowAdd(false)}>{t('cancel')}</Button>
            <Button variant="primary" leadingIcon={<PlusIcon size={16} />} onClick={() => { void submitCourse() }}>{t('save')}</Button>
          </div>
        </Card>
      )}

      {/* Filter & Search Bar */}
      <Card>
        <div className="row row--between" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="row row--wrap" style={{ gap: 6 }}>
            {(['all', 'active', 'planned', 'completed'] as const).map((status) => (
              <Button key={status} size="sm" variant={filter === status ? 'primary' : 'secondary'} onClick={() => setFilter(status)}>
                {status === 'all' ? (en ? 'All' : 'الكل')
                  : status === 'active' ? (en ? 'Active' : 'نشط')
                  : status === 'planned' ? (en ? 'Planned' : 'مخطط')
                  : (en ? 'Completed' : 'مكتمل')}
              </Button>
            ))}
          </div>
          <TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder={en ? 'Search courses…' : 'ابحث في الكورسات…'} style={{ maxWidth: 260 }} />
        </div>
      </Card>

      {/* Course Cards */}
      {visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BookIcon size={26} />}
            title={t('coursesEmptyTitle')}
            message={t('coursesEmptyBody')}
            action={<Button variant="primary" onClick={() => setShowAdd(true)}>{t('courseNew')}</Button>}
          />
        </Card>
      ) : (
        <div className="course-grid">
          {visible.map((course) => {
            const done = course.lessons.filter((l) => l.completed).length
            const total = course.lessons.length
            const pct = total > 0 ? Math.round((done / total) * 100) : (course.status === 'completed' ? 100 : 0)
            const nextLesson = course.lessons.find((l) => !l.completed)

            return (
              <Card key={course.id} className="course-card">
                <div className="row row--between" style={{ gap: 8, alignItems: 'flex-start' }}>
                  <div>
                    <div className="row row--wrap" style={{ gap: 6, marginBottom: 6 }}>
                      <span className="cmdk-item__tag">{course.platform}</span>
                      <span className="cmdk-item__tag">{course.track}</span>
                      <span className={`pro-kpi-delta ${course.status === 'completed' ? 'pro-kpi-delta--up' : 'pro-kpi-delta--flat'}`}>
                        {course.status === 'completed' ? (en ? 'Completed' : 'مكتمل') : course.status === 'planned' ? (en ? 'Planned' : 'مخطط') : (en ? 'Active' : 'جاري')}
                      </span>
                    </div>
                    <h3 style={{ fontSize: 'var(--t-md)', fontWeight: 800 }}>{course.title}</h3>
                    {course.instructor && <p className="t-xs t-muted">{course.instructor}</p>}
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    <Select
                      value={course.status}
                      aria-label="Course status"
                      style={{ width: 'auto', minWidth: 96, padding: '4px 8px', fontSize: 12 }}
                      onChange={(e) => { void updateCourse(course.id, { status: e.target.value as CourseItem['status'] }) }}
                    >
                      <option value="active">{en ? 'Active' : 'جاري'}</option>
                      <option value="planned">{en ? 'Planned' : 'مخطط'}</option>
                      <option value="completed">{en ? 'Completed' : 'مكتمل'}</option>
                    </Select>
                    <IconButton label={t('delete')} size="sm" variant="danger" onClick={() => { void deleteCourse(course.id) }}>
                      <TrashIcon size={15} />
                    </IconButton>
                  </div>
                </div>

                <div style={{ marginTop: 12 }}>
                  <div className="row row--between t-xs" style={{ marginBottom: 5 }}>
                    <span className="t-muted">{formatNumber(done)} / {formatNumber(total)} {en ? 'lessons' : 'درس'}</span>
                    <strong style={{ fontFamily: 'var(--font-numeric)' }}>{formatNumber(pct)}%</strong>
                  </div>
                  <ProgressBar value={pct / 100} height={8} />
                </div>

                {nextLesson && (
                  <p className="t-xs" style={{ marginTop: 10, padding: '6px 10px', borderRadius: 'var(--r-xs)', background: 'var(--paper-sunk)' }}>
                    <strong>{en ? 'Next up:' : 'الدرس التالي:'}</strong> {nextLesson.title}
                  </p>
                )}

                {course.notes && <p className="t-xs t-muted" style={{ marginTop: 8 }}>{course.notes}</p>}

                {/* Interactive Syllabus Checklist */}
                <div className="course-lessons" style={{ marginTop: 12 }}>
                  {course.lessons.map((lesson) => (
                    <div key={lesson.id} className="course-lesson-row">
                      <button
                        type="button"
                        className={`task-check ${lesson.completed ? 'task-check--done' : ''}`}
                        aria-label={lesson.title}
                        onClick={() => { void toggleCourseLesson(course.id, lesson.id) }}
                      >
                        {lesson.completed && <CheckIcon size={14} />}
                      </button>
                      <span className={`t-sm ${lesson.completed ? 't-muted' : ''}`} style={{ flex: 1, textDecoration: lesson.completed ? 'line-through' : 'none' }}>
                        {lesson.title}
                      </span>
                      <button
                        type="button"
                        className="icon-btn icon-btn--ghost"
                        aria-label={t('delete')}
                        onClick={() => { void deleteCourseLesson(course.id, lesson.id) }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <div className="row" style={{ gap: 6, marginTop: 8 }}>
                    <TextInput
                      value={lessonDrafts[course.id] ?? ''}
                      placeholder={en ? 'Add lesson or module…' : 'أضف درس أو وحدة جديدة…'}
                      onChange={(e) => setLessonDrafts((p) => ({ ...p, [course.id]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addLesson(course.id) } }}
                    />
                    <Button size="sm" variant="secondary" onClick={() => { void addLesson(course.id) }}>+</Button>
                  </div>
                </div>

                {/* Action Row */}
                <div className="row row--wrap" style={{ gap: 8, marginTop: 14, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                  <Button size="sm" variant="primary" leadingIcon={<TimerIcon size={14} />} onClick={() => startCourseFocus(course)}>
                    {en ? 'Focus 45m' : 'تركيز 45 د'}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => { void sendNextLessonToTasks(course) }}>
                    {en ? '+ Task' : '+ كمهمة اليوم'}
                  </Button>
                  {course.url && /^https?:\/\//i.test(course.url) && (
                    <a href={course.url} target="_blank" rel="noopener noreferrer" className="btn btn--ghost btn--sm">
                      {en ? 'Open Link ↗' : 'فتح الرابط ↗'}
                    </a>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </PageFrame>
  )
}
