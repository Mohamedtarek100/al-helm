import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generateFileArtifact, generatePdfArtifact, getArtifactBlob } from './pdfGenerator'
import { extractBasicPdfText, formatAttachmentsForPrompt, processUploadedFile } from './aiAttachments'
import {
  applyLiveCssPatch,
  clearAllLivePatches,
  createCustomWidgetPatch,
  listLivePatches,
  removeLivePatch,
  toggleLivePatch,
} from './appLivePatch'
import { executeAgentTool, AI_TOOL_DEFS } from './aiTools'
import { runAiAgentTurn } from './aiAgent'
import { saveAiConfig } from './aiConfig'
import { initStore, resetAllData } from './store'

describe('v1.9.0 Super-Agent: PDF Generator, Multimodal Attachments, Live App Patching & GitHub Bridge', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    clearAllLivePatches()
    await initStore(true)
    await resetAllData()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    clearAllLivePatches()
  })

  it('registers all 54 full-access AI tools including PDF, Sandbox, Live Patches & GitHub Bridge', () => {
    expect(AI_TOOL_DEFS.length).toBeGreaterThanOrEqual(54)
    const names = new Set(AI_TOOL_DEFS.map((t) => t.name))
    expect(names.has('generate_pdf')).toBe(true)
    expect(names.has('generate_file')).toBe(true)
    expect(names.has('run_code_sandbox')).toBe(true)
    expect(names.has('apply_live_css_patch')).toBe(true)
    expect(names.has('create_custom_widget')).toBe(true)
    expect(names.has('github_read_file')).toBe(true)
    expect(names.has('github_propose_code_edit')).toBe(true)
  })

  it('generates a valid standards-compliant PDF 1.4 binary (%PDF-1.4 ... %%EOF) and code artifacts', async () => {
    const pdf = generatePdfArtifact({
      title: 'خطة مذاكرة الخوارزميات — Algorithms Plan',
      subtitle: '4uLife Super AI',
      content: '## Week 1\n- Sorting & Binary Search\n```ts\nconst add = (a: number, b: number) => a + b\n```',
      filename: 'algorithms-plan.pdf',
    })
    expect(pdf.kind).toBe('pdf')
    expect(pdf.mimeType).toBe('application/pdf')
    expect(pdf.filename).toBe('algorithms-plan.pdf')
    expect(pdf.sizeBytes).toBeGreaterThan(200)

    const blob = getArtifactBlob(pdf.id)
    expect(blob).not.toBeNull()
    const bytes = new Uint8Array(await blob!.arrayBuffer())
    const header = new TextDecoder('ascii').decode(bytes.slice(0, 8))
    const tail = new TextDecoder('ascii').decode(bytes.slice(-16))
    expect(header).toContain('%PDF-1.4')
    expect(tail).toContain('%%EOF')

    const pyFile = generateFileArtifact({ filename: 'binary_search.py', content: 'def bs(arr, x): return 0' })
    expect(pyFile.kind).toBe('code')
    expect(pyFile.filename).toBe('binary_search.py')
  })

  it('processes uploaded code files & PDF text streams cleanly for AI prompt context', async () => {
    const codeFile = new File(['export function fib(n: number) { return n <= 1 ? n : fib(n-1) + fib(n-2) }'], 'fib.ts', {
      type: 'text/typescript',
    })
    const att = await processUploadedFile(codeFile)
    expect(att.kind).toBe('code')
    expect(att.textContent).toContain('export function fib')
    const formatted = formatAttachmentsForPrompt([att])
    expect(formatted).toContain('fib.ts')
    expect(formatted).toContain('export function fib')

    const pdfSample = new TextEncoder().encode('%PDF-1.4\nBT (Hello 4uLife PDF) Tj ET\n%%EOF').buffer
    expect(extractBasicPdfText(pdfSample)).toContain('Hello 4uLife PDF')
  })

  it('applies, toggles, persists, and rolls back live CSS patches & custom Dashboard widgets', () => {
    const cssPatch = applyLiveCssPatch({
      name: 'Neon Cyber Glow',
      css: '.card { border-color: #38bdf8 !important; }',
    })
    expect(document.head.querySelector(`style[data-ai-live-patch="${cssPatch.id}"]`)).not.toBeNull()

    toggleLivePatch(cssPatch.id, false)
    expect(document.head.querySelector(`style[data-ai-live-patch="${cssPatch.id}"]`)).toBeNull()

    const widget = createCustomWidgetPatch({
      name: 'Pomodoro Mini',
      html: '<div><h3>Mini Timer</h3></div>',
      height: 220,
    })
    expect(listLivePatches()).toHaveLength(2)
    expect(widget.kind).toBe('widget')

    removeLivePatch('Pomodoro')
    expect(listLivePatches()).toHaveLength(1)
    expect(clearAllLivePatches()).toBe(1)
    expect(listLivePatches()).toHaveLength(0)
  })

  it('reads public GitHub source files without a token and gates github_propose_code_edit behind confirmation', async () => {
    const b64 = btoa('{"name":"el-7lm","version":"1.9.0"}')
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ path: 'package.json', sha: 'abc123', size: 35, encoding: 'base64', content: b64 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const readOut = await executeAgentTool('github_read_file', { path: 'package.json' })
    expect(readOut.status).toBe('done')
    if (readOut.status === 'done') {
      expect(readOut.record.ok).toBe(true)
      expect((readOut.record.data as { content: string }).content).toContain('"version":"1.9.0"')
    }

    const editOut = await executeAgentTool('github_propose_code_edit', {
      path: 'src/App.tsx',
      content: '// updated',
      message: 'test edit',
    })
    expect(editOut.status).toBe('needs_confirmation')
  })

  it('generates PDF & applies live CSS patch directly via local fallback and keeps Pollinations 54-tool payload compact (< 4.5 KB)', async () => {
    saveAiConfig({ provider: 'local', apiKey: '' })
    const pdfRes = await runAiAgentTurn([], 'اعملي ملف PDF عن خطة مذاكرة الخوارزميات')
    expect(pdfRes.actions.some((a) => a.tool === 'generate_pdf' && a.ok && a.artifact?.kind === 'pdf')).toBe(true)

    const cssRes = await runAiAgentTurn([], 'طبّق ستايل نيون سايبر حي على التطبيق')
    expect(cssRes.actions.some((a) => a.tool === 'apply_live_css_patch' && a.ok)).toBe(true)
    expect(listLivePatches().length).toBeGreaterThanOrEqual(1)

    // Verify compact 54-tool anonymous Pollinations request stays < 4.5 KB
    saveAiConfig({ provider: 'pollinations', apiKey: '' })
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'أهلاً بيك!' } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
    await runAiAgentTurn([], 'اكتبلي دالة binary search بـ Python')
    const sentBody = String((fetchMock.mock.calls[0]?.[1] as RequestInit | undefined)?.body ?? '')
    expect(new TextEncoder().encode(sentBody).byteLength).toBeLessThan(4500)
  })
})
