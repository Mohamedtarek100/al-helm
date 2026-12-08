import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDeepResearchConversationContext, runDeepResearchAgent } from './deepResearch'
import {
  autoLearnFromUserMessage,
  buildTrainedMemoryContext,
  clearAiBrain,
  listBrainItems,
} from './aiMemory'
import { AI_TOOL_DEFS, executeAgentTool } from './aiTools'
import {
  getConnectedAppsSummary,
  gmailListMessages,
  outlookListMessages,
  saveConnectedAppsConfig,
} from './connectedApps'
import { githubPatchFile, saveGitHubBridgeConfig } from './githubCodeBridge'

describe('v2.5.0 Context-Aware Deep Research, Auto-Learn Brain, Code Control & Connected Apps', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.restoreAllMocks()
  })

  it('builds rich conversation context for Deep Research from recent history and learned profile', () => {
    const ctx = buildDeepResearchConversationContext(
      [
        { role: 'user', content: 'أنا شغال على تطبيق 4uLife وبفكر في تسعير اشتراك SaaS في مصر' },
        { role: 'assistant', content: 'فكرة ممتازة! ممكن نقارن بين Paymob و Fawry و Stripe.' },
      ],
      '[User project] شركتي تطور تطبيق 4uLife للإنتاجية',
    )
    expect(ctx).toContain('4uLife')
    expect(ctx).toContain('Paymob')
    expect(ctx).toContain('USER PROFILE & LEARNED NEEDS')
    expect(ctx).toContain('RECENT CONVERSATION HISTORY')
  })

  it('passes conversationContext to Deep Research plan/synthesize steps and omits robotic markdown footer', async () => {
    const seenBodies: Array<Record<string, unknown>> = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
      seenBodies.push(body)
      if (body.action === 'deep_research_step' && body.stage === 'plan') {
        return new Response(
          JSON.stringify({
            ok: true,
            stage: 'plan',
            text: JSON.stringify({
              resolvedTopic: 'بوابات الدفع الإلكتروني في مصر لتطبيقات SaaS',
              objective: 'مقارنة Paymob و Fawry لتطبيق 4uLife',
              subQuestions: ['الرسوم والعمولات'],
              queries: ['Paymob vs Fawry Egypt SaaS pricing'],
              sections: ['Summary', 'Comparison'],
            }),
          }),
          { status: 200 },
        )
      }
      if (body.action === 'web_search') {
        return new Response(
          JSON.stringify({
            ok: true,
            query: body.query,
            count: 1,
            results: [{ title: 'Paymob Docs', url: 'https://paymob.com/en/pricing', snippet: 'Egypt gateway', source: 'paymob.com' }],
            summary: 'Paymob charges ~2.75% + 3 EGP.',
          }),
          { status: 200 },
        )
      }
      if (body.action === 'read_url') {
        return new Response(
          JSON.stringify({ ok: true, url: body.url, title: 'Paymob', content: 'Verified rates in Egypt.', sources: [] }),
          { status: 200 },
        )
      }
      if (body.action === 'deep_research_step' && body.stage === 'gap_check') {
        return new Response(
          JSON.stringify({
            ok: true,
            stage: 'gap_check',
            text: JSON.stringify({ coverageScore: 90, gaps: [], contradictions: [], followUpQueries: [] }),
          }),
          { status: 200 },
        )
      }
      return new Response(
        JSON.stringify({
          ok: true,
          stage: 'synthesize',
          model: 'gemini-4-hydrogen',
          text: '# مقارنة بوابات الدفع لتطبيق 4uLife\n\nتوصية مباشرة بناءً على محادثتنا: [Paymob](https://paymob.com/en/pricing).',
        }),
        { status: 200 },
      )
    })

    const res = await runDeepResearchAgent({
      topic: 'اعمل ديب سيرش عن الموضوع ده',
      language: 'ar',
      depth: 'fast',
      conversationContext: 'User: بفكر في Paymob و Fawry لتطبيق 4uLife في مصر',
    })

    const planReq = seenBodies.find((b) => b.stage === 'plan')
    const synthReq = seenBodies.find((b) => b.stage === 'synthesize')
    expect(String(planReq?.conversationContext ?? '')).toContain('Paymob')
    expect(String(synthReq?.conversationContext ?? '')).toContain('4uLife')
    expect(res.stats.resolvedTopic).toContain('بوابات الدفع')
    expect(res.stats.usedChatContext).toBe(true)
    expect(res.report).not.toContain('ملخص جلسة البحث العميق')
    expect(res.report).toContain('Paymob')
  })

  it('automatically learns durable user identity, style & project facts from chat and deduplicates them', () => {
    clearAiBrain()
    const first = autoLearnFromUserMessage(
      'أنا مطور برمجيات شغال على تطبيق 4uLife وبحب الردود المختصرة بالعامية المصرية.',
    )
    expect(first.length).toBeGreaterThanOrEqual(1)
    expect(first.every((i) => i.autoLearned)).toBe(true)

    // Repeat similar message — should deduplicate cleanly!
    const countAfterFirst = listBrainItems().length
    const second = autoLearnFromUserMessage(
      'أنا مطور برمجيات شغال على تطبيق 4uLife وبحب الردود المختصرة بالعامية المصرية.',
    )
    expect(second.length).toBe(0)
    expect(listBrainItems().length).toBe(countAfterFirst)

    // Should be injected into RAG prompt context automatically
    const rag = buildTrainedMemoryContext('تطوير 4uLife')
    expect(rag).toContain('4uLife')
  })

  it('gates github_patch_file behind mandatory visual diff approval even in unrestricted mode', async () => {
    const out = await executeAgentTool(
      'github_patch_file',
      {
        path: 'src/pages/HomePage.tsx',
        find: 'const title = "Old"',
        replace: 'const title = "New"',
        message: 'feat: update home heading',
      },
      { unrestricted: true },
    )
    expect(out.status).toBe('needs_confirmation')
    if (out.status === 'needs_confirmation') {
      expect(out.pending.codeDiff?.path).toBe('src/pages/HomePage.tsx')
      expect(out.pending.codeDiff?.removed).toContain('Old')
      expect(out.pending.codeDiff?.added).toContain('New')
    }
  })

  it('applies targeted search-and-replace via githubPatchFile cleanly', async () => {
    saveGitHubBridgeConfig({ owner: 'Mohamedtarek100', repo: 'al-helm', branch: 'master', token: 'test-pat-123' })
    const original = 'export const APP = "OldName"\nexport const VER = 1\n'
    const encodedOrig = btoa(original)
    let committedContent = ''

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.includes('/contents/src/test.ts') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ path: 'src/test.ts', sha: 'sha_1', size: original.length, encoding: 'base64', content: encodedOrig }), { status: 200 })
      }
      if (url.includes('/git/ref/heads/ai-edit')) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 })
      }
      if (url.includes('/git/ref/heads/master')) {
        return new Response(JSON.stringify({ object: { sha: 'base_sha' } }), { status: 200 })
      }
      if (url.includes('/git/refs') && init?.method === 'POST') {
        return new Response(JSON.stringify({ ref: 'refs/heads/ai-edit/test' }), { status: 201 })
      }
      if (url.includes('/contents/src/test.ts') && init?.method === 'PUT') {
        const payload = JSON.parse(String(init.body ?? '{}')) as { content?: string }
        committedContent = atob(payload.content ?? '')
        return new Response(JSON.stringify({ commit: { sha: 'new_sha_999', html_url: 'https://github.com/Mohamedtarek100/al-helm/commit/new_sha_999' } }), { status: 200 })
      }
      return new Response('{}', { status: 200 })
    })

    const patched = await githubPatchFile({
      path: 'src/test.ts',
      find: 'OldName',
      replace: '4uLifePro',
      message: 'chore: rename',
      branchName: 'ai-edit/test',
    })
    expect(patched.replacements).toBe(1)
    expect(patched.commitSha).toBe('new_sha_999')
    expect(committedContent).toContain('4uLifePro')
    expect(committedContent).toContain('VER = 1')
  })

  it('registers all connected-apps & code-control tools and reads Gmail/Outlook APIs when configured', async () => {
    const names = new Set(AI_TOOL_DEFS.map((t) => t.name))
    for (const expected of [
      'github_search_code',
      'github_patch_file',
      'github_create_pr',
      'get_connected_apps_status',
      'gmail_list_emails',
      'gmail_send_email',
      'outlook_list_emails',
      'outlook_send_email',
      'whatsapp_send_direct',
      'facebook_list_posts',
      'facebook_publish_post',
      'read_mobile_notifications',
      'reply_mobile_notification',
      'control_media_playback',
    ]) {
      expect(names.has(expected)).toBe(true)
    }

    // External send/post tools must always ask explicit confirmation even in unrestricted mode
    const fbGate = await executeAgentTool('facebook_publish_post', { message: 'Hello world' }, { unrestricted: true })
    expect(fbGate.status).toBe('needs_confirmation')
    const gmailSendGate = await executeAgentTool('gmail_send_email', { to: 'a@b.com', subject: 'Hi', body: 'Test' }, { unrestricted: true })
    expect(gmailSendGate.status).toBe('needs_confirmation')

    saveConnectedAppsConfig({
      gmail: { accessToken: 'tok-gm', email: 'me@gmail.com', clientId: '' },
      outlook: { accessToken: 'tok-ol', email: 'me@outlook.com', clientId: '' },
    })
    expect(getConnectedAppsSummary().gmail).toBe(true)
    expect(getConnectedAppsSummary().outlook).toBe(true)

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('gmail.googleapis.com/gmail/v1/users/me/messages?')) {
        return new Response(JSON.stringify({ messages: [{ id: 'm1' }] }), { status: 200 })
      }
      if (url.includes('gmail.googleapis.com/gmail/v1/users/me/messages/m1')) {
        return new Response(
          JSON.stringify({
            id: 'm1',
            snippet: 'Quarterly report attached',
            labelIds: ['UNREAD'],
            payload: {
              headers: [
                { name: 'From', value: 'Boss <boss@co.com>' },
                { name: 'Subject', value: 'Q4 Review' },
                { name: 'Date', value: 'Wed, 9 Dec 2026' },
              ],
            },
          }),
          { status: 200 },
        )
      }
      if (url.includes('graph.microsoft.com/v1.0/me/messages')) {
        return new Response(
          JSON.stringify({
            value: [{ id: 'o1', subject: 'Client Meeting', receivedDateTime: '2026-12-09T10:00Z', bodyPreview: 'See you at 3pm', isRead: false, from: { emailAddress: { name: 'Sara', address: 'sara@outlook.com' } } }],
          }),
          { status: 200 },
        )
      }
      return new Response('{}', { status: 200 })
    })

    const gmails = await gmailListMessages('is:unread', 5)
    expect(gmails).toHaveLength(1)
    expect(gmails[0].subject).toBe('Q4 Review')
    expect(gmails[0].unread).toBe(true)

    const outlooks = await outlookListMessages('', 5)
    expect(outlooks).toHaveLength(1)
    expect(outlooks[0].subject).toBe('Client Meeting')
  })
})
