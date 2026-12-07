import { useEffect, useState } from 'react'
import { Button } from './Button'
import { CheckIcon, CloseIcon, DownloadIcon, RefreshIcon } from './icons'
import {
  applyPixelImageEdits,
  downloadDataUrlImage,
  type ImageCropRatio,
  type ImageFilterPreset,
  type PixelEditOptions,
} from '../services/imageEditor'

const FILTER_PRESETS: Array<{ id: ImageFilterPreset; labelEn: string; labelAr: string }> = [
  { id: 'none', labelEn: 'Original', labelAr: 'أصلي' },
  { id: 'vivid', labelEn: 'Vivid', labelAr: 'حيوي' },
  { id: 'warm', labelEn: 'Golden', labelAr: 'دافئ' },
  { id: 'noir', labelEn: 'Noir B&W', labelAr: 'أبيض وأسود' },
  { id: 'cyber', labelEn: 'Cyber', labelAr: 'سايبر' },
  { id: 'rose', labelEn: 'Rose', labelAr: 'وردي' },
  { id: 'vintage', labelEn: 'Vintage', labelAr: 'كلاسيك' },
  { id: 'sepia', labelEn: 'Sepia', labelAr: 'سيبيا' },
  { id: 'invert', labelEn: 'Invert', labelAr: 'معكوس' },
]

const CROP_RATIOS: ImageCropRatio[] = ['original', '1:1', '16:9', '9:16', '4:3', '4:5']
const TEXT_COLORS = ['#FFFFFF', '#FACC15', '#38BDF8', '#34D399', '#F472B6', '#EF4444', '#0F172A']

const INITIAL_OPTS: PixelEditOptions = {
  filter: 'none',
  brightness: 0,
  contrast: 0,
  saturation: 0,
  blur: 0,
  vignette: 0,
  rotate: 0,
  flipH: false,
  flipV: false,
  cropRatio: 'original',
  topText: '',
  bottomText: '',
  textColor: '#FFFFFF',
  textSize: 36,
}

export function ImageEditModal({
  sourceDataUrl,
  en,
  onClose,
  onApply,
}: {
  sourceDataUrl: string | null
  en: boolean
  onClose: () => void
  onApply: (editedDataUrl: string, summary: string) => void
}) {
  const [opts, setOpts] = useState<PixelEditOptions>(INITIAL_OPTS)
  const [previewUrl, setPreviewUrl] = useState<string>(sourceDataUrl ?? '')
  const [rendering, setRendering] = useState(false)
  const [tab, setTab] = useState<'filters' | 'adjust' | 'transform' | 'text'>('filters')

  useEffect(() => {
    setOpts(INITIAL_OPTS)
    setPreviewUrl(sourceDataUrl ?? '')
  }, [sourceDataUrl])

  useEffect(() => {
    if (!sourceDataUrl) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      setRendering(true)
      void applyPixelImageEdits(sourceDataUrl, opts)
        .then((res) => {
          if (!cancelled) setPreviewUrl(res.imageDataUrl)
        })
        .catch(() => { /* keep previous preview */ })
        .finally(() => {
          if (!cancelled) setRendering(false)
        })
    }, 90)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [sourceDataUrl, opts])

  if (!sourceDataUrl) return null

  const handleSave = async () => {
    setRendering(true)
    try {
      const res = await applyPixelImageEdits(sourceDataUrl, opts)
      const desc = res.appliedOps.length > 0 ? res.appliedOps.join(', ') : (en ? 'studio edit' : 'تعديل بصري')
      onApply(res.imageDataUrl, en ? `Edited image (${desc})` : `تم تعديل الصورة (${desc})`)
      onClose()
    } finally {
      setRendering(false)
    }
  }

  return (
    <div className="ai-img-modal-backdrop" role="dialog" aria-modal="true" aria-label={en ? 'Image Edit Studio' : 'استوديو تعديل الصور'} onClick={onClose}>
      <div className="ai-img-modal" onClick={(e) => e.stopPropagation()}>
        <header className="ai-img-modal__head">
          <strong>{en ? 'Image Edit Studio' : 'استوديو تعديل الصورة'}</strong>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="ai-code-btn"
              onClick={() => setOpts(INITIAL_OPTS)}
            >
              <RefreshIcon size={12} />
              <span>{en ? 'Reset' : 'إعادة'}</span>
            </button>
            <button type="button" className="ai-hdr-btn" aria-label={en ? 'Close' : 'إغلاق'} onClick={onClose}>
              <CloseIcon size={16} />
            </button>
          </div>
        </header>

        <div className="ai-img-modal__stage">
          <img src={previewUrl || sourceDataUrl} alt={en ? 'Edited preview' : 'معاينة التعديل'} className="ai-img-modal__img" />
          {rendering && <span className="ai-img-modal__badge">{en ? 'Rendering…' : 'جاري المعالجة…'}</span>}
        </div>

        <div className="ai-img-modal__tabs" role="tablist">
          {([
            { id: 'filters', label: en ? 'Filters' : 'فلاتر' },
            { id: 'adjust', label: en ? 'Light & Color' : 'إضاءة وألوان' },
            { id: 'transform', label: en ? 'Crop & Rotate' : 'قص وتدوير' },
            { id: 'text', label: en ? 'Arabic/EN Text' : 'كتابة نص' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`ai-library-tab ${tab === t.id ? 'ai-library-tab--active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="ai-img-modal__controls">
          {tab === 'filters' && (
            <div className="ai-img-preset-grid">
              {FILTER_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`ai-img-chip ${opts.filter === p.id ? 'ai-img-chip--active' : ''}`}
                  onClick={() => setOpts((cur) => ({ ...cur, filter: p.id }))}
                >
                  {en ? p.labelEn : p.labelAr}
                </button>
              ))}
            </div>
          )}

          {tab === 'adjust' && (
            <div className="ai-img-sliders">
              <label className="ai-img-slider-row">
                <span>{en ? 'Brightness' : 'السطوع'} ({opts.brightness})</span>
                <input type="range" min={-60} max={80} value={opts.brightness ?? 0} onChange={(e) => setOpts((c) => ({ ...c, brightness: Number(e.target.value) }))} />
              </label>
              <label className="ai-img-slider-row">
                <span>{en ? 'Contrast' : 'التباين'} ({opts.contrast})</span>
                <input type="range" min={-60} max={90} value={opts.contrast ?? 0} onChange={(e) => setOpts((c) => ({ ...c, contrast: Number(e.target.value) }))} />
              </label>
              <label className="ai-img-slider-row">
                <span>{en ? 'Saturation' : 'تشبع الألوان'} ({opts.saturation})</span>
                <input type="range" min={-100} max={100} value={opts.saturation ?? 0} onChange={(e) => setOpts((c) => ({ ...c, saturation: Number(e.target.value) }))} />
              </label>
              <label className="ai-img-slider-row">
                <span>{en ? 'Vignette' : 'إطار سينمائي'} ({opts.vignette}%)</span>
                <input type="range" min={0} max={100} value={opts.vignette ?? 0} onChange={(e) => setOpts((c) => ({ ...c, vignette: Number(e.target.value) }))} />
              </label>
              <label className="ai-img-slider-row">
                <span>{en ? 'Soft Blur' : 'تمويه'} ({opts.blur}px)</span>
                <input type="range" min={0} max={10} step={0.5} value={opts.blur ?? 0} onChange={(e) => setOpts((c) => ({ ...c, blur: Number(e.target.value) }))} />
              </label>
            </div>
          )}

          {tab === 'transform' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="row row--wrap" style={{ gap: 6 }}>
                <Button size="sm" variant="secondary" onClick={() => setOpts((c) => ({ ...c, rotate: (((c.rotate ?? 0) + 90) % 360) as 0 | 90 | 180 | 270 }))}>
                  ↻ {en ? 'Rotate 90°' : 'تدوير 90°'} ({opts.rotate ?? 0}°)
                </Button>
                <Button size="sm" variant={opts.flipH ? 'primary' : 'secondary'} onClick={() => setOpts((c) => ({ ...c, flipH: !c.flipH }))}>
                  ⇄ {en ? 'Flip H' : 'قلب أفقي'}
                </Button>
                <Button size="sm" variant={opts.flipV ? 'primary' : 'secondary'} onClick={() => setOpts((c) => ({ ...c, flipV: !c.flipV }))}>
                  ⇅ {en ? 'Flip V' : 'قلب رأسي'}
                </Button>
              </div>
              <div>
                <p className="t-xs t-muted" style={{ marginBottom: 6 }}>{en ? 'Crop Aspect Ratio' : 'قص الأبعاد'}</p>
                <div className="row row--wrap" style={{ gap: 6 }}>
                  {CROP_RATIOS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`ai-img-chip ${opts.cropRatio === r ? 'ai-img-chip--active' : ''}`}
                      onClick={() => setOpts((c) => ({ ...c, cropRatio: r }))}
                    >
                      {r === 'original' ? (en ? 'Original' : 'أصلي') : r}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'text' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                className="input"
                value={opts.topText ?? ''}
                placeholder={en ? 'Top heading / caption (Arabic or English)…' : 'عنوان علوي على الصورة…'}
                onChange={(e) => setOpts((c) => ({ ...c, topText: e.target.value }))}
              />
              <input
                className="input"
                value={opts.bottomText ?? ''}
                placeholder={en ? 'Bottom text / watermark…' : 'نص سفلي أو علامة مائية…'}
                onChange={(e) => setOpts((c) => ({ ...c, bottomText: e.target.value }))}
              />
              <div className="row row--between row--wrap" style={{ gap: 8 }}>
                <div className="row" style={{ gap: 6 }}>
                  {TEXT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`swb-swatch ${opts.textColor === hex ? 'swb-swatch--active' : ''}`}
                      style={{ background: hex }}
                      aria-label={hex}
                      onClick={() => setOpts((c) => ({ ...c, textColor: hex }))}
                    />
                  ))}
                </div>
                <label className="row" style={{ gap: 6, fontSize: 12 }}>
                  <span>{en ? 'Size' : 'الحجم'}</span>
                  <input type="range" min={20} max={64} value={opts.textSize ?? 36} onChange={(e) => setOpts((c) => ({ ...c, textSize: Number(e.target.value) }))} />
                </label>
              </div>
            </div>
          )}
        </div>

        <footer className="ai-img-modal__foot">
          <Button size="sm" variant="secondary" leadingIcon={<DownloadIcon size={14} />} onClick={() => downloadDataUrlImage(previewUrl || sourceDataUrl, '4ulife-edited.png')}>
            {en ? 'Download PNG' : 'تحميل PNG'}
          </Button>
          <Button size="sm" variant="primary" loading={rendering} leadingIcon={<CheckIcon size={14} />} onClick={() => { void handleSave() }}>
            {en ? 'Apply & Save to Chat' : 'حفظ وإرسال في الشات'}
          </Button>
        </footer>
      </div>
    </div>
  )
}
