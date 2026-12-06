import type { AiChatMessage } from './aiAgent'

/**
 * Multi-Conversation AI Chat History Store (ChatGPT / Gemini style).
 *
 * - Persists up to 40 conversations locally under `alhelm.v21.aiConversations.v1`.
 * - Automatically migrates legacy single-chat `alhelm.v1.aiHistory` on first load.
 * - Strips heavy base64 data URLs before persisting so localStorage stays lean & fast.
 */

export interface AiConversation {
  id: string
  title: string
  pinned: boolean
  createdAt: string
  updatedAt: string
  messages: AiChatMessage[]
}

interface StoredConversationsState {
  activeId: string
  conversations: AiConversation[]
}

const STORE_KEY = 'alhelm.v21.aiConversations.v1'
const LEGACY_HISTORY_KEY = 'alhelm.v1.aiHistory'
const MAX_CONVERSATIONS = 40
const MAX_MESSAGES_PER_CHAT = 50

function makeId(): string {
  return `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

function sanitizeMessagesForStorage(messages: AiChatMessage[]): AiChatMessage[] {
  return messages.slice(-MAX_MESSAGES_PER_CHAT).map((m) => ({
    ...m,
    attachments: m.attachments?.map((att) => ({
      ...att,
      dataUrl: undefined,
      textContent: att.textContent ? att.textContent.slice(0, 600) : undefined,
    })),
    actions: m.actions?.map((act) => (
      act.artifact
        ? {
            ...act,
            artifact: {
              ...act.artifact,
              blobUrl: undefined,
              previewPages: undefined,
              sourceMarkdown: act.artifact.sourceMarkdown?.slice(0, 8000),
            },
          }
        : act
    )),
  }))
}

export function deriveConversationTitle(messages: AiChatMessage[], fallback = 'New Chat'): string {
  const firstUser = messages.find((m) => m.role === 'user' && m.content.trim())
  if (!firstUser) return fallback
  const clean = firstUser.content.replace(/\s+/g, ' ').trim()
  return clean.length > 46 ? `${clean.slice(0, 46)}…` : clean
}

function persistState(state: StoredConversationsState): void {
  try {
    const clean: StoredConversationsState = {
      activeId: state.activeId,
      conversations: state.conversations.slice(0, MAX_CONVERSATIONS).map((c) => ({
        ...c,
        messages: sanitizeMessagesForStorage(c.messages),
      })),
    }
    localStorage.setItem(STORE_KEY, JSON.stringify(clean))
  } catch {
    /* storage quota / private mode */
  }
}

export function sortConversations(list: AiConversation[]): AiConversation[] {
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    return b.updatedAt.localeCompare(a.updatedAt)
  })
}

export function loadConversationsState(defaultTitle = 'New Chat'): StoredConversationsState {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredConversationsState>
      if (Array.isArray(parsed.conversations) && parsed.conversations.length > 0) {
        const sorted = sortConversations(parsed.conversations)
        const activeId = parsed.activeId && sorted.some((c) => c.id === parsed.activeId)
          ? parsed.activeId
          : sorted[0].id
        return { activeId, conversations: sorted }
      }
    }

    // Migrate legacy single-chat history seamlessly
    const legacyRaw = localStorage.getItem(LEGACY_HISTORY_KEY)
    if (legacyRaw) {
      const legacyMsgs = JSON.parse(legacyRaw) as unknown
      if (Array.isArray(legacyMsgs) && legacyMsgs.length > 0) {
        const now = new Date().toISOString()
        const msgs = legacyMsgs as AiChatMessage[]
        const migrated: AiConversation = {
          id: makeId(),
          title: deriveConversationTitle(msgs, defaultTitle),
          pinned: false,
          createdAt: msgs[0]?.at || now,
          updatedAt: msgs[msgs.length - 1]?.at || now,
          messages: msgs,
        }
        const state: StoredConversationsState = { activeId: migrated.id, conversations: [migrated] }
        persistState(state)
        return state
      }
    }
  } catch { /* fall through */ }

  const now = new Date().toISOString()
  const fresh: AiConversation = {
    id: makeId(),
    title: defaultTitle,
    pinned: false,
    createdAt: now,
    updatedAt: now,
    messages: [],
  }
  const initial: StoredConversationsState = { activeId: fresh.id, conversations: [fresh] }
  persistState(initial)
  return initial
}

export function createNewConversation(
  current: AiConversation[],
  defaultTitle = 'New Chat',
): StoredConversationsState {
  const now = new Date().toISOString()
  // If an existing empty chat is already at the top, reuse it cleanly
  const existingEmpty = current.find((c) => c.messages.length === 0)
  if (existingEmpty) {
    const next: StoredConversationsState = { activeId: existingEmpty.id, conversations: sortConversations(current) }
    persistState(next)
    return next
  }
  const created: AiConversation = {
    id: makeId(),
    title: defaultTitle,
    pinned: false,
    createdAt: now,
    updatedAt: now,
    messages: [],
  }
  const next: StoredConversationsState = {
    activeId: created.id,
    conversations: sortConversations([created, ...current]).slice(0, MAX_CONVERSATIONS),
  }
  persistState(next)
  return next
}

export function updateConversationMessages(
  current: AiConversation[],
  id: string,
  messages: AiChatMessage[],
  defaultTitle = 'New Chat',
): AiConversation[] {
  const now = new Date().toISOString()
  const updated = current.map((c) => {
    if (c.id !== id) return c
    const isDefault = !c.title.trim() || c.title === 'New Chat' || c.title === 'محادثة جديدة'
    const nextTitle = isDefault && messages.length > 0
      ? deriveConversationTitle(messages, defaultTitle)
      : c.title
    return {
      ...c,
      title: nextTitle,
      updatedAt: now,
      messages,
    }
  })
  const sorted = sortConversations(updated)
  persistState({ activeId: id, conversations: sorted })
  return sorted
}

export function selectActiveConversation(current: AiConversation[], id: string): StoredConversationsState {
  const activeId = current.some((c) => c.id === id) ? id : (current[0]?.id ?? '')
  const next = { activeId, conversations: current }
  persistState(next)
  return next
}

export function renameConversationById(
  current: AiConversation[],
  id: string,
  newTitle: string,
): AiConversation[] {
  const trimmed = newTitle.trim()
  if (!trimmed) return current
  const next = current.map((c) => (c.id === id ? { ...c, title: trimmed.slice(0, 80) } : c))
  persistState({ activeId: id, conversations: next })
  return next
}

export function togglePinConversationById(
  current: AiConversation[],
  id: string,
  activeId: string,
): AiConversation[] {
  const toggled = current.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c))
  const sorted = sortConversations(toggled)
  persistState({ activeId, conversations: sorted })
  return sorted
}

export function deleteConversationById(
  current: AiConversation[],
  id: string,
  activeId: string,
  defaultTitle = 'New Chat',
): StoredConversationsState {
  const remaining = current.filter((c) => c.id !== id)
  if (remaining.length === 0) {
    const now = new Date().toISOString()
    const fresh: AiConversation = {
      id: makeId(),
      title: defaultTitle,
      pinned: false,
      createdAt: now,
      updatedAt: now,
      messages: [],
    }
    const state = { activeId: fresh.id, conversations: [fresh] }
    persistState(state)
    return state
  }
  const nextActive = activeId === id ? remaining[0].id : activeId
  const state = { activeId: nextActive, conversations: remaining }
  persistState(state)
  return state
}

export function filterConversations(list: AiConversation[], query: string): AiConversation[] {
  const q = query.trim().toLowerCase()
  if (!q) return list
  return list.filter((c) => (
    c.title.toLowerCase().includes(q)
    || c.messages.some((m) => m.content.toLowerCase().includes(q))
  ))
}
