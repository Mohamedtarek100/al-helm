/**
 * Connected Accounts & Real API Integrations Vault for 4uLife AI.
 *
 * SECURITY: All OAuth / API tokens live STRICTLY in this device's localStorage
 * under `alhelm.device.connectedApps.v1` — NEVER hardcoded, NEVER synced to Supabase,
 * and NEVER exported.
 *
 * Supports real, official, sanctioned REST APIs for:
 *  1. Gmail (Google Gmail REST API v1 — list, search, read, send, mark_read/archive/trash)
 *  2. Outlook / Microsoft 365 (Microsoft Graph API v1.0 — list, read, send, calendar)
 *  3. WhatsApp Business Cloud API (Meta Graph API v21.0 — direct send message!)
 *     + works alongside Android NotificationBridgeService for real incoming reads & Direct Reply
 *  4. Facebook & Messenger (Meta Graph API v21.0 — read posts/comments, publish approved posts!)
 *     + works alongside Android NotificationBridgeService for real Messenger reads & Direct Reply
 */

export interface ConnectedAppsConfig {
  gmail: {
    accessToken: string
    email: string
    clientId: string
  }
  outlook: {
    accessToken: string
    email: string
    clientId: string
  }
  whatsapp: {
    accessToken: string
    phoneNumberId: string
    businessLabel: string
  }
  facebook: {
    accessToken: string
    pageId: string
    pageName: string
  }
}

const STORAGE_KEY = 'alhelm.device.connectedApps.v1'

const DEFAULT_CONFIG: ConnectedAppsConfig = {
  gmail: { accessToken: '', email: '', clientId: '' },
  outlook: { accessToken: '', email: '', clientId: '' },
  whatsapp: { accessToken: '', phoneNumberId: '', businessLabel: '' },
  facebook: { accessToken: '', pageId: '', pageName: '' },
}

const listeners = new Set<() => void>()

export function subscribeConnectedApps(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export function loadConnectedAppsConfig(): ConnectedAppsConfig {
  if (typeof window === 'undefined') return structuredClone(DEFAULT_CONFIG)
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return structuredClone(DEFAULT_CONFIG)
    const parsed = JSON.parse(raw) as Partial<ConnectedAppsConfig>
    return {
      gmail: { ...DEFAULT_CONFIG.gmail, ...(parsed.gmail ?? {}) },
      outlook: { ...DEFAULT_CONFIG.outlook, ...(parsed.outlook ?? {}) },
      whatsapp: { ...DEFAULT_CONFIG.whatsapp, ...(parsed.whatsapp ?? {}) },
      facebook: { ...DEFAULT_CONFIG.facebook, ...(parsed.facebook ?? {}) },
    }
  } catch {
    return structuredClone(DEFAULT_CONFIG)
  }
}

export function saveConnectedAppsConfig(patch: Partial<ConnectedAppsConfig>): ConnectedAppsConfig {
  const cur = loadConnectedAppsConfig()
  const next: ConnectedAppsConfig = {
    gmail: { ...cur.gmail, ...(patch.gmail ?? {}) },
    outlook: { ...cur.outlook, ...(patch.outlook ?? {}) },
    whatsapp: { ...cur.whatsapp, ...(patch.whatsapp ?? {}) },
    facebook: { ...cur.facebook, ...(patch.facebook ?? {}) },
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch { /* ignore */ }
  }
  listeners.forEach((fn) => fn())
  return next
}

export function getConnectedAppsSummary() {
  const c = loadConnectedAppsConfig()
  return {
    gmail: Boolean(c.gmail.accessToken.trim()),
    gmailEmail: c.gmail.email,
    outlook: Boolean(c.outlook.accessToken.trim()),
    outlookEmail: c.outlook.email,
    whatsappCloud: Boolean(c.whatsapp.accessToken.trim() && c.whatsapp.phoneNumberId.trim()),
    facebook: Boolean(c.facebook.accessToken.trim()),
    facebookPage: c.facebook.pageName || c.facebook.pageId,
  }
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function decodeBase64Url(b64u: string): string {
  try {
    const pad = b64u.replace(/-/g, '+').replace(/_/g, '/')
    const bin = atob(pad)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
    return new TextDecoder('utf-8').decode(bytes)
  } catch {
    return ''
  }
}

/* ------------------------------------------------------------------ */
/* 1. Gmail REST API v1                                                */
/* ------------------------------------------------------------------ */

export interface EmailSummaryItem {
  id: string
  from: string
  to?: string
  subject: string
  date: string
  snippet: string
  unread?: boolean
}

export async function gmailListMessages(query = '', maxResults = 8): Promise<EmailSummaryItem[]> {
  const token = loadConnectedAppsConfig().gmail.accessToken.trim()
  if (!token) throw new Error('Gmail is not connected yet. Open Connected Apps Hub to add your Gmail OAuth token.')
  const headers = { Authorization: `Bearer ${token}` }
  const params = new URLSearchParams({ maxResults: String(Math.max(1, Math.min(20, maxResults))) })
  if (query.trim()) params.set('q', query.trim())
  const listRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`, { headers })
  const listJson = await listRes.json().catch(() => ({})) as {
    messages?: Array<{ id: string }>
    error?: { message?: string }
  }
  if (!listRes.ok) throw new Error(listJson.error?.message || `Gmail API error (${listRes.status})`)

  const ids = (listJson.messages ?? []).slice(0, maxResults)
  const details = await Promise.all(
    ids.map(async (m) => {
      const r = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers },
      )
      if (!r.ok) return null
      const j = await r.json().catch(() => ({})) as {
        id?: string
        snippet?: string
        labelIds?: string[]
        payload?: { headers?: Array<{ name?: string; value?: string }> }
      }
      const hdr = (name: string) => j.payload?.headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? ''
      return {
        id: j.id || m.id,
        from: hdr('From'),
        subject: hdr('Subject') || '(No Subject)',
        date: hdr('Date'),
        snippet: (j.snippet || '').slice(0, 220),
        unread: Array.isArray(j.labelIds) && j.labelIds.includes('UNREAD'),
      } as EmailSummaryItem
    }),
  )
  return details.filter((x): x is EmailSummaryItem => Boolean(x))
}

export async function gmailReadMessage(messageId: string): Promise<EmailSummaryItem & { body: string }> {
  const token = loadConnectedAppsConfig().gmail.accessToken.trim()
  if (!token) throw new Error('Gmail is not connected yet.')
  const r = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  const j = await r.json().catch(() => ({})) as {
    id?: string
    snippet?: string
    error?: { message?: string }
    payload?: {
      headers?: Array<{ name?: string; value?: string }>
      body?: { data?: string }
      parts?: Array<{ mimeType?: string; body?: { data?: string } }>
    }
  }
  if (!r.ok) throw new Error(j.error?.message || `Gmail read failed (${r.status})`)
  const hdr = (name: string) => j.payload?.headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? ''
  const plainPart = j.payload?.parts?.find((p) => p.mimeType === 'text/plain' && p.body?.data)
  const rawBody = plainPart?.body?.data || j.payload?.body?.data || ''
  const decoded = rawBody ? decodeBase64Url(rawBody) : (j.snippet || '')
  return {
    id: j.id || messageId,
    from: hdr('From'),
    to: hdr('To'),
    subject: hdr('Subject') || '(No Subject)',
    date: hdr('Date'),
    snippet: j.snippet || '',
    body: decoded.slice(0, 6000),
  }
}

export async function gmailSendMessage(opts: { to: string; subject: string; body: string }): Promise<{ id: string }> {
  const token = loadConnectedAppsConfig().gmail.accessToken.trim()
  if (!token) throw new Error('Gmail is not connected yet.')
  const mime = [
    `To: ${opts.to.trim()}`,
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(opts.subject.trim())))}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    opts.body,
  ].join('\r\n')
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: encodeBase64Url(mime) }),
  })
  const json = await res.json().catch(() => ({})) as { id?: string; error?: { message?: string } }
  if (!res.ok) throw new Error(json.error?.message || `Gmail send failed (${res.status})`)
  return { id: json.id || 'sent' }
}

export async function gmailModifyMessage(messageId: string, action: 'mark_read' | 'archive' | 'trash'): Promise<{ ok: boolean }> {
  const token = loadConnectedAppsConfig().gmail.accessToken.trim()
  if (!token) throw new Error('Gmail is not connected yet.')
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  if (action === 'trash') {
    const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/trash`, { method: 'POST', headers })
    if (!res.ok) throw new Error(`Gmail trash failed (${res.status})`)
    return { ok: true }
  }
  const removeLabelIds = action === 'mark_read' ? ['UNREAD'] : ['INBOX']
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ removeLabelIds }),
  })
  if (!res.ok) throw new Error(`Gmail modify failed (${res.status})`)
  return { ok: true }
}

/* ------------------------------------------------------------------ */
/* 2. Outlook / Microsoft Graph API v1.0                               */
/* ------------------------------------------------------------------ */

export async function outlookListMessages(query = '', top = 8): Promise<EmailSummaryItem[]> {
  const token = loadConnectedAppsConfig().outlook.accessToken.trim()
  if (!token) throw new Error('Outlook is not connected yet. Open Connected Apps Hub to add your Microsoft Graph token.')
  const params = new URLSearchParams({
    $top: String(Math.max(1, Math.min(20, top))),
    $select: 'id,subject,from,receivedDateTime,bodyPreview,isRead',
    $orderby: 'receivedDateTime desc',
  })
  if (query.trim()) {
    params.delete('$orderby')
    params.set('$search', `"${query.trim().replace(/"/g, '')}"`)
  }
  const res = await fetch(`https://graph.microsoft.com/v1.0/me/messages?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const json = await res.json().catch(() => ({})) as {
    value?: Array<{
      id: string
      subject?: string
      receivedDateTime?: string
      bodyPreview?: string
      isRead?: boolean
      from?: { emailAddress?: { name?: string; address?: string } }
    }>
    error?: { message?: string }
  }
  if (!res.ok) throw new Error(json.error?.message || `Outlook Graph API error (${res.status})`)
  return (json.value ?? []).map((m) => ({
    id: m.id,
    from: m.from?.emailAddress?.name
      ? `${m.from.emailAddress.name} <${m.from.emailAddress.address ?? ''}>`
      : (m.from?.emailAddress?.address ?? ''),
    subject: m.subject || '(No Subject)',
    date: m.receivedDateTime || '',
    snippet: (m.bodyPreview || '').slice(0, 220),
    unread: m.isRead === false,
  }))
}

export async function outlookSendMessage(opts: { to: string; subject: string; body: string }): Promise<{ ok: boolean }> {
  const token = loadConnectedAppsConfig().outlook.accessToken.trim()
  if (!token) throw new Error('Outlook is not connected yet.')
  const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        subject: opts.subject.trim(),
        body: { contentType: 'Text', content: opts.body },
        toRecipients: [{ emailAddress: { address: opts.to.trim() } }],
      },
      saveToSentItems: true,
    }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: { message?: string } }
    throw new Error(err.error?.message || `Outlook sendMail failed (${res.status})`)
  }
  return { ok: true }
}

export async function outlookListCalendar(top = 10): Promise<Array<{ subject: string; start: string; end: string; location: string }>> {
  const token = loadConnectedAppsConfig().outlook.accessToken.trim()
  if (!token) throw new Error('Outlook is not connected yet.')
  const res = await fetch(
    `https://graph.microsoft.com/v1.0/me/events?$top=${Math.min(20, top)}&$select=subject,start,end,location&$orderby=start/dateTime`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  const json = await res.json().catch(() => ({})) as {
    value?: Array<{ subject?: string; start?: { dateTime?: string }; end?: { dateTime?: string }; location?: { displayName?: string } }>
    error?: { message?: string }
  }
  if (!res.ok) throw new Error(json.error?.message || `Outlook calendar failed (${res.status})`)
  return (json.value ?? []).map((e) => ({
    subject: e.subject || 'Event',
    start: e.start?.dateTime || '',
    end: e.end?.dateTime || '',
    location: e.location?.displayName || '',
  }))
}

/* ------------------------------------------------------------------ */
/* 3. WhatsApp Business Cloud API (Meta Graph v21.0)                   */
/* ------------------------------------------------------------------ */

export async function whatsappCloudSendMessage(toPhone: string, text: string): Promise<{ messageId: string }> {
  const { accessToken, phoneNumberId } = loadConnectedAppsConfig().whatsapp
  if (!accessToken.trim() || !phoneNumberId.trim()) {
    throw new Error('WhatsApp Cloud API is not configured yet. Connect it in Connected Apps Hub (or use Android Notification Direct Reply / WhatsApp app).')
  }
  const digits = toPhone.replace(/[^0-9]/g, '')
  if (!digits) throw new Error('Recipient phone number with country code (e.g. 2010...) is required.')
  const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId.trim())}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken.trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: digits,
      type: 'text',
      text: { body: text },
    }),
  })
  const json = await res.json().catch(() => ({})) as { messages?: Array<{ id: string }>; error?: { message?: string } }
  if (!res.ok) throw new Error(json.error?.message || `WhatsApp Cloud API error (${res.status})`)
  return { messageId: json.messages?.[0]?.id || 'sent' }
}

/* ------------------------------------------------------------------ */
/* 4. Facebook & Messenger Graph API v21.0                             */
/* ------------------------------------------------------------------ */

export async function facebookListPosts(limit = 6): Promise<Array<{ id: string; message: string; createdTime: string; permalink?: string }>> {
  const { accessToken, pageId } = loadConnectedAppsConfig().facebook
  if (!accessToken.trim()) {
    throw new Error('Facebook is not connected yet. Add your Meta Graph Access Token in Connected Apps Hub.')
  }
  const target = pageId.trim() || 'me'
  const res = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(target)}/posts?fields=id,message,created_time,permalink_url&limit=${Math.min(15, limit)}&access_token=${encodeURIComponent(accessToken.trim())}`,
  )
  const json = await res.json().catch(() => ({})) as {
    data?: Array<{ id: string; message?: string; created_time?: string; permalink_url?: string }>
    error?: { message?: string }
  }
  if (!res.ok) throw new Error(json.error?.message || `Facebook API error (${res.status})`)
  return (json.data ?? []).map((p) => ({
    id: p.id,
    message: (p.message || '').slice(0, 300),
    createdTime: p.created_time || '',
    permalink: p.permalink_url,
  }))
}

export async function facebookPublishPost(message: string): Promise<{ postId: string }> {
  const { accessToken, pageId } = loadConnectedAppsConfig().facebook
  if (!accessToken.trim()) {
    throw new Error('Facebook is not connected yet. Add your Meta Page/User Token in Connected Apps Hub.')
  }
  const target = pageId.trim() || 'me'
  const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(target)}/feed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, access_token: accessToken.trim() }),
  })
  const json = await res.json().catch(() => ({})) as { id?: string; error?: { message?: string } }
  if (!res.ok) throw new Error(json.error?.message || `Facebook publish failed (${res.status})`)
  return { postId: json.id || 'published' }
}
