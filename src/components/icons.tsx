/**
 * Inline icon set for الحُلم.
 *
 * Hand-rolled SVGs on a 24×24 grid with rounded caps, matching the sketchbook
 * art direction. Kept local (no icon dependency) so bundle size stays small and
 * strokes can inherit `currentColor` and theme tokens directly.
 *
 * RTL note: `ArrowLeft`/`ArrowRight`/`Chevron` are *directional*. Use the
 * `.flip-rtl` helper or the `ChevronForward` alias, which points "forward" in
 * the current writing direction.
 */

import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { size?: number }

function Svg({ size = 20, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

/* ---- Navigation ---------------------------------------------------- */

export const HomeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 10.5 12 4l8 6.5" />
    <path d="M5.5 9.8V19a1 1 0 0 0 1 1H10v-4.6a2 2 0 0 1 4 0V20h3.5a1 1 0 0 0 1-1V9.8" />
  </Svg>
)

export const CalendarIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path d="M3.5 9.6h17M8.2 3.5v3.2M15.8 3.5v3.2" />
    <path d="M7.4 13.4h2M11 13.4h2M14.6 13.4h2M7.4 17h2M11 17h2" />
  </Svg>
)

export const BookIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 5.6A2 2 0 0 1 6 3.6h5.2v15.8H6a2 2 0 0 1-2-2z" />
    <path d="M20 5.6a2 2 0 0 0-2-2h-5.2v15.8H18a2 2 0 0 0 2-2z" />
    <path d="M11.2 3.6h1.6v15.8h-1.6z" />
  </Svg>
)

export const CheckSquareIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    <path d="m8 12.4 2.7 2.7L16.4 9" />
  </Svg>
)

export const TimerIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="13.4" r="7.4" />
    <path d="M12 13.4V9.2" />
    <path d="M9.4 2.9h5.2" />
    <path d="M12 2.9v2.1" />
  </Svg>
)

export const PaletteIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3.6c4.9 0 8.6 3.5 8.6 7.9 0 2.3-1.7 3.7-3.6 3.7h-1.5c-1 0-1.8.8-1.8 1.7 0 .5.2.9.5 1.2.3.3.5.7.5 1.1 0 .9-.8 1.6-1.8 1.6-5 0-9.5-4-9.5-9.1S6.6 3.6 12 3.6Z" />
    <circle cx="8.2" cy="9.6" r="1" fill="currentColor" stroke="none" />
    <circle cx="12" cy="7.9" r="1" fill="currentColor" stroke="none" />
    <circle cx="15.7" cy="9.6" r="1" fill="currentColor" stroke="none" />
  </Svg>
)

export const TrendIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 19.5h16" />
    <path d="m5 15.4 4.2-4.2 3 3L20 6.4" />
    <path d="M15.6 6.4H20v4.4" />
  </Svg>
)

export const CogIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M19.4 14.6a1.6 1.6 0 0 0 .3 1.8l.1.1a1.9 1.9 0 1 1-2.7 2.7l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5v.2a1.9 1.9 0 1 1-3.8 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a1.9 1.9 0 1 1-2.7-2.7l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H2.9a1.9 1.9 0 1 1 0-3.8h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a1.9 1.9 0 1 1 2.7-2.7l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V2.9a1.9 1.9 0 1 1 3.8 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a1.9 1.9 0 1 1 2.7 2.7l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1h.2a1.9 1.9 0 1 1 0 3.8h-.1a1.6 1.6 0 0 0-1.5 1Z" />
  </Svg>
)

/* ---- Directional --------------------------------------------------- */

export const ChevronLeftIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m14.5 5.5-7 6.5 7 6.5" />
  </Svg>
)

export const ChevronRightIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m9.5 5.5 7 6.5-7 6.5" />
  </Svg>
)

/** Points forward in the reading direction (left in RTL). */
export const ChevronForwardIcon = (p: IconProps) => <ChevronLeftIcon {...p} />

export const ArrowLeftIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M19 12H5" />
    <path d="m11 6-6 6 6 6" />
  </Svg>
)

export const ArrowRightIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </Svg>
)

export const ChevronDownIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6 9.5 6 6 6-6" />
  </Svg>
)

export const EyeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z" />
    <circle cx="12" cy="12" r="2.5" />
  </Svg>
)

export const EyeOffIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m3 3 18 18M10.6 6.2A9.8 9.8 0 0 1 12 6c6.3 0 9.5 6 9.5 6a16.2 16.2 0 0 1-3.1 3.8M6.2 6.2C3.8 7.7 2.5 12 2.5 12s3.2 6 9.5 6c.8 0 1.6-.1 2.3-.3" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </Svg>
)

/* ---- Actions ------------------------------------------------------- */

export const PlusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
)

export const MinusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14" />
  </Svg>
)

export const CloseIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
)

export const EditIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z" />
    <path d="m14.5 5.5 4 4" />
  </Svg>
)

export const TrashIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 6.5h15" />
    <path d="M9.5 6.5V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v1.5" />
    <path d="M6.5 6.5 7.4 19a1.6 1.6 0 0 0 1.6 1.5h6a1.6 1.6 0 0 0 1.6-1.5l.9-12.5" />
    <path d="M10.4 10.4v6M13.6 10.4v6" />
  </Svg>
)

export const SearchIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-3.9-3.9" />
  </Svg>
)

export const FilterIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 6h16" />
    <path d="M7 12h10" />
    <path d="M10 18h4" />
  </Svg>
)

export const BellIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.4 9.6a5.6 5.6 0 0 1 11.2 0c0 4 1.6 5.2 1.6 5.2H4.8s1.6-1.2 1.6-5.2Z" />
    <path d="M10.2 18.2a2 2 0 0 0 3.6 0" />
  </Svg>
)

export const CheckIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m5 12.6 4.4 4.4L19 6.8" />
  </Svg>
)

export const PlayIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7.5 5.2 18.5 12l-11 6.8z" fill="currentColor" strokeWidth={1.2} />
  </Svg>
)

export const PauseIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 5.5v13M15 5.5v13" />
  </Svg>
)

export const ResetIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.6 12a7.4 7.4 0 1 0 2.4-5.5" />
    <path d="M4.2 5v4h4" />
  </Svg>
)

export const SunIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.6v2.2M12 19.2v2.2M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2.6 12h2.2M19.2 12h2.2M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6" />
  </Svg>
)

export const MoonIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.4 8.4 0 1 0 20 14.2Z" />
  </Svg>
)

export const SparkIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3.5 13.6 9 19 10.5 13.6 12 12 17.5 10.4 12 5 10.5 10.4 9z" />
    <path d="M18.6 16.6l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7z" />
  </Svg>
)

export const StarIcon = ({ filled, ...p }: IconProps & { filled?: boolean }) => (
  <Svg {...p} fill={filled ? 'currentColor' : 'none'}>
    <path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4L4.2 9.7l5.4-.8z" />
  </Svg>
)

export const FlameIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 21c3.6 0 6.2-2.4 6.2-5.8 0-4.2-4.4-5.4-4.4-9.2 0-.9-.4-1.6-1.2-2 .2 2-1.2 3-2.3 4.2C9 9.6 7.5 11 7.5 13.4c0 .9.3 1.7.8 2.3-.2-1.3.2-2.4 1.2-3.2-.2 2.4 2.5 2.7 2.5 4.7 0 .9-.6 1.6-1.5 1.9.4.4 1 .6 1.5.6Z" />
  </Svg>
)

export const TargetIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="4.2" />
    <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
  </Svg>
)

export const ImageIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
    <circle cx="9" cy="9.6" r="1.6" />
    <path d="m4.6 17.4 4.4-4.2 3.2 3 2.8-2.6 4.4 4" />
  </Svg>
)

export const MailIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="m4 7 8 5.5L20 7" />
  </Svg>
)

export const BookmarkIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 3.8h10a1 1 0 0 1 1 1V20l-6-3.4L6 20V4.8a1 1 0 0 1 1-1Z" />
  </Svg>
)

export const ClockIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.2" />
    <path d="M12 7.6V12l3 1.9" />
  </Svg>
)

export const UserIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="8.4" r="3.7" />
    <path d="M4.8 20a7.2 7.2 0 0 1 14.4 0" />
  </Svg>
)

export const MenuIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Svg>
)

export const DownloadIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 4v10" />
    <path d="m8 11 4 4 4-4" />
    <path d="M5 19.5h14" />
  </Svg>
)

export const UploadIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 15V5" />
    <path d="m8 8 4-4 4 4" />
    <path d="M5 19.5h14" />
  </Svg>
)

export const InboxIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 12.5 6 5.4A1.5 1.5 0 0 1 7.4 4.4h9.2A1.5 1.5 0 0 1 18 5.4l2.5 7.1" />
    <path d="M3.5 12.5h4l1 2.4h7l1-2.4h4v4.6a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2z" />
  </Svg>
)

export const AwardIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="9.4" r="5.4" />
    <path d="m8.4 14.2-1.4 6.2 5-2.7 5 2.7-1.4-6.2" />
  </Svg>
)

export const NoteIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 3.8h8.6L19 8.2V20a.9.9 0 0 1-.9.9H6a1 1 0 0 1-1-1V4.8a1 1 0 0 1 1-1Z" />
    <path d="M14.4 3.9v4.4H19" />
    <path d="M8.4 12.6h7M8.4 16.2h4.6" />
  </Svg>
)

export const MonitorIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" />
  </svg>
)

export const PencilIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /><path d="m15 5 4 4" />
  </svg>
)
export const SelectIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m4 3 7 17 2.5-6.5L20 11Z" />
  </svg>
)
export const HandIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 12V5a1.5 1.5 0 0 1 3 0v6M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v7.5c0 3.6-2.4 6.5-6 6.5s-6-2.9-6-6.5V11a1.5 1.5 0 0 1 3 0v1" />
  </svg>
)
export const ZoomInIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5M11 8v6M8 11h6" />
  </svg>
)
export const ZoomOutIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5M8 11h6" />
  </svg>
)
export const SquareIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="4" width="16" height="16" rx="2" />
  </svg>
)
export const CircleIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="8" />
  </svg>
)
export const LineIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20 20 4" />
  </svg>
)
export const TypeIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 6h16M12 6v14M9 20h6" />
  </svg>
)
export const EraserIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" /><path d="M22 21H7" /><path d="m5 11 9 9" />
  </svg>
)
export const UndoIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 7v6h6" /><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
  </svg>
)
/** Locked layer: strokes are refused. */
export const LockIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </svg>
)
/** Unlocked layer. */
export const UnlockIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 7.5-2" />
  </svg>
)
export const RedoIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 7v6h-6" /><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" />
  </svg>
)
export const CameraIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14.5 4h-5L7.5 7H4a1.5 1.5 0 0 0-1.5 1.5v10A1.5 1.5 0 0 0 4 20h16a1.5 1.5 0 0 0 1.5-1.5v-10A1.5 1.5 0 0 0 20 7h-3.5Z" />
    <circle cx="12" cy="13" r="3.4" />
  </svg>
)
export const SaveIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 20} height={p.size ?? 20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><path d="M17 21v-8H7v8M7 3v5h8" />
  </svg>
)


/* ---- v2.2.0 Pro AI Studio & Mobile Hardware SVG Icons ---- */

export const BotSparkIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 2.8 14.1 8.8 20.2 11 14.1 13.2 12 19.2 9.9 13.2 3.8 11 9.9 8.8Z" fill="currentColor" fillOpacity="0.16" />
    <path d="M18.5 3.5v3M17 5h3" />
    <circle cx="6" cy="18.2" r="1.2" fill="currentColor" stroke="none" />
  </Svg>
)

export const SendArrowIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 19V5" />
    <path d="m6.5 10.5 5.5-5.5 5.5 5.5" />
  </Svg>
)

export const PaperclipIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m21.4 11.1-9.2 9.2a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.4" />
  </Svg>
)

export const MicIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
    <path d="M12 17.5V21M9 21h6" />
  </Svg>
)

export const GlobeIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.8" />
    <path d="M3.4 12h17.2" />
    <path d="M12 3.2a13.5 13.5 0 0 1 3.6 8.8 13.5 13.5 0 0 1-3.6 8.8 13.5 13.5 0 0 1-3.6-8.8A13.5 13.5 0 0 1 12 3.2Z" />
  </Svg>
)

export const ExternalLinkIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 4h6v6" />
    <path d="M10 14 20 4" />
    <path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
  </Svg>
)

export const TerminalIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
    <path d="m7.5 10 2.6 2.5-2.6 2.5" />
    <path d="M12.5 15h4" />
  </Svg>
)

export const FileDocIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5Z" />
    <path d="M14 3.5V8.5h5" />
    <path d="M9 13h6M9 16.5h4" />
  </Svg>
)

export const LibraryIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 19.5V5a1.5 1.5 0 0 1 1.5-1.5H9A1.5 1.5 0 0 1 10.5 5v14.5" />
    <path d="M10.5 19.5V7a1.5 1.5 0 0 1 1.5-1.5h2.5A1.5 1.5 0 0 1 16 7v12.5" />
    <path d="m16 8.5 3.6-1 2.2 12-3.6 1Z" />
    <path d="M3 19.5h18" />
  </Svg>
)

export const BrainIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9.5 4.5a3 3 0 0 0-5.4 1.8 3 3 0 0 0-1.1 5.3 3 3 0 0 0 1.4 5.4 3 3 0 0 0 5.1 1.5V4.5Z" />
    <path d="M14.5 4.5a3 3 0 0 1 5.4 1.8 3 3 0 0 1 1.1 5.3 3 3 0 0 1-1.4 5.4 3 3 0 0 1-5.1 1.5V4.5Z" />
    <path d="M9.5 9h5M9.5 14.5h5" />
  </Svg>
)

export const MaximizeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6" />
  </Svg>
)

export const MinimizeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 14h6v6M20 10h-6V4M14 10l6-6M10 14l-6 6" />
  </Svg>
)

export const CopyIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4a1.5 1.5 0 0 1-1.5-1.5V4A1.5 1.5 0 0 1 4 2.5h9.5A1.5 1.5 0 0 1 15 4v1" />
  </Svg>
)

export const RefreshIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 6v5h-5" />
    <path d="M4 18v-5h5" />
    <path d="M5.6 9A7.5 7.5 0 0 1 18.8 7.5L20 11M18.4 15A7.5 7.5 0 0 1 5.2 16.5L4 13" />
  </Svg>
)

export const VolumeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M11 5.5 6.5 9H3.5v6h3L11 18.5Z" />
    <path d="M15.2 9.2a4.2 4.2 0 0 1 0 5.6" />
    <path d="M18.2 6.8a7.8 7.8 0 0 1 0 10.4" />
  </Svg>
)

export const SmartphoneIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="6.5" y="2.8" width="11" height="18.4" rx="2.4" />
    <path d="M10.5 18h3" />
  </Svg>
)

export const FlashlightIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M18 6c0 2-2 2-2 4v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10c0-2-2-2-2-4V3h12v3Z" />
    <path d="M6 6h12" />
    <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
  </Svg>
)

export const PhoneCallIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20.5 16.2v2.4a1.8 1.8 0 0 1-2 1.8 17.5 17.5 0 0 1-7.6-2.7 17.2 17.2 0 0 1-5.3-5.3A17.5 17.5 0 0 1 3 4.8a1.8 1.8 0 0 1 1.8-2h2.4a1.8 1.8 0 0 1 1.8 1.5c.1.9.3 1.7.6 2.5a1.8 1.8 0 0 1-.4 1.9l-1 1a14 14 0 0 0 5.3 5.3l1-1a1.8 1.8 0 0 1 1.9-.4c.8.3 1.6.5 2.5.6a1.8 1.8 0 0 1 1.6 2Z" />
  </Svg>
)

export const ShareIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="18" cy="5.5" r="2.5" />
    <circle cx="6" cy="12" r="2.5" />
    <circle cx="18" cy="18.5" r="2.5" />
    <path d="m8.2 13.2 7.5 4.2M15.7 6.6l-7.5 4.2" />
  </Svg>
)

export const PinIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m14.5 4.5 5 5-3.2 3.2.8 4.3-4.6-4.6L7 17.8l-1.3-1.3 5.4-5.5L6.5 6.4l4.3.8Z" />
  </Svg>
)

export const SidebarPanelIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <path d="M9.5 4.5v15" />
  </Svg>
)

export const BarChartIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 19.5h16" />
    <rect x="6" y="11" width="3" height="8.5" rx="1" />
    <rect x="10.8" y="6" width="3" height="13.5" rx="1" />
    <rect x="15.6" y="9" width="3" height="10.5" rx="1" />
  </Svg>
)

export const ZapBoltIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M13 2.8 4.8 13h6.4L10.5 21.2 19.2 11h-6.4Z" />
  </Svg>
)

export const CpuChipIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="7" y="7" width="10" height="10" rx="2" />
    <path d="M9.5 3.5V7M14.5 3.5V7M9.5 17v3.5M14.5 17v3.5M3.5 9.5H7M3.5 14.5H7M17 9.5h3.5M17 14.5h3.5" />
  </Svg>
)

export const TrashCleanIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" />
  </Svg>
)

/* --- v2.3.0 Smart Whiteboard & Company Hub Icons --- */

export const PenToolIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 19l7-7 3 3-7 7-3-3z" />
    <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
    <path d="M2 2l7.5 7.5" />
    <circle cx="11" cy="11" r="1.5" />
  </Svg>
)

export const HighlighterIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 11l-6 6v3h9l3-3" />
    <path d="M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
  </Svg>
)

export const ShapesIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="12.5" width="7.5" height="7.5" rx="1.5" />
    <circle cx="16.5" cy="16.2" r="3.8" />
    <path d="M12 3.5l4.2 7H7.8L12 3.5z" />
  </Svg>
)

export const StickyNoteIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3z" />
    <path d="M15 3v6h6" />
  </Svg>
)

export const TypeTextIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7V4h16v3M9 20h6M12 4v16" />
  </Svg>
)

export const WandSparkIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8 19 13M17.8 6.2 19 5M3 21l9-9M12.2 6.2 11 5" />
  </Svg>
)

export const MoveIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20" />
  </Svg>
)

export const ArrowDiagIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 19 19 5M10 5h9v9" />
  </Svg>
)

export const BuildingIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 21h16M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" />
    <path d="M10 7h1M13 7h1M10 11h1M13 11h1M10 15h4v6h-4z" />
  </Svg>
)

export const BriefcaseIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="7" width="18" height="13" rx="2" />
    <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18" />
  </Svg>
)

export const UsersIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="3.5" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a3.5 3.5 0 0 1 0 6.74" />
  </Svg>
)

export const DollarIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 2.5v19M16.5 6.8c0-1.8-2-3.1-4.5-3.1S7.5 5 7.5 6.8c0 2 2 2.9 4.5 3.4s4.5 1.4 4.5 3.5c0 2-2 3.3-4.5 3.3s-4.5-1.3-4.5-3.3" />
  </Svg>
)

export const BoardIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="13" rx="2" />
    <path d="M8 21l4-4 4 4M7 10.5c1.5-2 3.5-2 5 0s3.5 2 5 0" />
  </Svg>
)
