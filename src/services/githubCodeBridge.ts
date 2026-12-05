/**
 * Real GitHub Repository Source Code Bridge for 4uLife (`Mohamedtarek100/al-helm`).
 *
 * - Read / List / Search source code works with ZERO token (repo is public).
 * - Committing real source edits uses the official GitHub REST Contents API with
 *   an optional device-local Fine-Grained Personal Access Token configured by the owner
 *   in Settings (stored ONLY in localStorage under `alhelm.device.githubBridge.v1`,
 *   NEVER hardcoded in source, NEVER synced to Supabase, NEVER exported).
 * - Always creates/targets a safe `ai-edit/...` branch unless explicitly told otherwise,
 *   and is ALWAYS gated behind a user confirmation card in the AI Agent UI.
 */

export interface GitHubBridgeConfig {
  owner: string
  repo: string
  branch: string
  token: string
}

const STORAGE_KEY = 'alhelm.device.githubBridge.v1'
const DEFAULT_CONFIG: GitHubBridgeConfig = {
  owner: 'Mohamedtarek100',
  repo: 'al-helm',
  branch: 'master',
  token: '',
}

const listeners = new Set<() => void>()

export function subscribeGitHubBridge(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function loadGitHubBridgeConfig(): GitHubBridgeConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_CONFIG }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_CONFIG }
    const parsed = JSON.parse(raw) as Partial<GitHubBridgeConfig>
    return {
      owner: typeof parsed.owner === 'string' && parsed.owner.trim() ? parsed.owner.trim() : DEFAULT_CONFIG.owner,
      repo: typeof parsed.repo === 'string' && parsed.repo.trim() ? parsed.repo.trim() : DEFAULT_CONFIG.repo,
      branch: typeof parsed.branch === 'string' && parsed.branch.trim() ? parsed.branch.trim() : DEFAULT_CONFIG.branch,
      token: typeof parsed.token === 'string' ? parsed.token.trim() : '',
    }
  } catch {
    return { ...DEFAULT_CONFIG }
  }
}

export function saveGitHubBridgeConfig(patch: Partial<GitHubBridgeConfig>): GitHubBridgeConfig {
  const next: GitHubBridgeConfig = { ...loadGitHubBridgeConfig(), ...patch }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch { /* ignore */ }
  }
  listeners.forEach((fn) => fn())
  return next
}

function buildHeaders(token: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  }
  if (token.trim()) headers.Authorization = `Bearer ${token.trim()}`
  return headers
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

function decodeUtf8Base64(b64: string): string {
  const clean = b64.replace(/\s+/g, '')
  const binary = atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new TextDecoder('utf-8').decode(bytes)
}

function encodePath(filePath: string): string {
  return filePath
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/')
}

export interface GitHubFileEntry {
  name: string
  path: string
  type: 'file' | 'dir'
  size: number
}

export async function githubListFiles(dirPath = ''): Promise<{ repo: string; branch: string; entries: GitHubFileEntry[] }> {
  const cfg = loadGitHubBridgeConfig()
  const cleanPath = encodePath(dirPath)
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${cleanPath}?ref=${encodeURIComponent(cfg.branch)}`
  const res = await fetch(url, { headers: buildHeaders(cfg.token) })
  const json = await res.json().catch(() => null)
  if (!res.ok) {
    const msg = (json as { message?: string } | null)?.message || `GitHub API error (${res.status})`
    throw new Error(msg)
  }
  const arr = Array.isArray(json) ? json : [json]
  const entries: GitHubFileEntry[] = arr
    .filter((item): item is { name: string; path: string; type: string; size?: number } => Boolean(item?.name))
    .map((item): GitHubFileEntry => ({
      name: item.name,
      path: item.path,
      type: item.type === 'dir' ? 'dir' : 'file',
      size: Number(item.size ?? 0),
    }))
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1))
  return { repo: `${cfg.owner}/${cfg.repo}`, branch: cfg.branch, entries }
}

export async function githubReadFile(filePath: string): Promise<{
  path: string
  sha: string
  size: number
  content: string
  htmlUrl: string
}> {
  const cfg = loadGitHubBridgeConfig()
  const cleanPath = encodePath(filePath)
  if (!cleanPath) throw new Error('File path is required (e.g., src/pages/HomePage.tsx).')
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${cleanPath}?ref=${encodeURIComponent(cfg.branch)}`
  const res = await fetch(url, { headers: buildHeaders(cfg.token) })
  const json = await res.json().catch(() => ({})) as {
    message?: string
    path?: string
    sha?: string
    size?: number
    content?: string
    encoding?: string
    html_url?: string
  }
  if (!res.ok) {
    throw new Error(json.message || `GitHub read failed (${res.status})`)
  }
  const content = json.content && json.encoding === 'base64' ? decodeUtf8Base64(json.content) : ''
  return {
    path: json.path ?? filePath,
    sha: json.sha ?? '',
    size: Number(json.size ?? content.length),
    content,
    htmlUrl: json.html_url ?? `https://github.com/${cfg.owner}/${cfg.repo}/blob/${cfg.branch}/${cleanPath}`,
  }
}

export async function githubCommitFileEdit(options: {
  path: string
  content: string
  message: string
  branchName?: string
}): Promise<{
  branch: string
  commitSha: string
  commitUrl: string
  compareUrl: string
  path: string
}> {
  const cfg = loadGitHubBridgeConfig()
  if (!cfg.token) {
    throw new Error(
      'GitHub Personal Access Token required to commit real code changes. Add your Fine-Grained Token (Contents: Read & Write) in Settings → Developer & Code Bridge.',
    )
  }

  const cleanPath = encodePath(options.path)
  if (!cleanPath) throw new Error('Target file path is required.')
  // Block accidental edits to sensitive files
  if (/(\.env|keystore|\.jks|google-services\.json)/i.test(cleanPath)) {
    throw new Error('Refused: cannot commit secrets or keystore files.')
  }

  const headers = { ...buildHeaders(cfg.token), 'Content-Type': 'application/json' }
  const repoBase = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`
  const targetBranch = options.branchName?.trim()
    || `ai-edit/${cleanPath.split('/').pop()?.replace(/[^a-z0-9.-]+/gi, '-') || 'patch'}-${Date.now().toString(36)}`

  // 1. Ensure targetBranch exists (branch off cfg.branch if needed)
  if (targetBranch !== cfg.branch) {
    const refCheck = await fetch(`${repoBase}/git/ref/heads/${encodeURIComponent(targetBranch)}`, { headers })
    if (!refCheck.ok) {
      const baseRefRes = await fetch(`${repoBase}/git/ref/heads/${encodeURIComponent(cfg.branch)}`, { headers })
      const baseRef = await baseRefRes.json().catch(() => ({})) as { object?: { sha?: string }; message?: string }
      if (!baseRefRes.ok || !baseRef.object?.sha) {
        throw new Error(baseRef.message || `Cannot read base branch ${cfg.branch}`)
      }
      const createRefRes = await fetch(`${repoBase}/git/refs`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ ref: `refs/heads/${targetBranch}`, sha: baseRef.object.sha }),
      })
      if (!createRefRes.ok) {
        const err = await createRefRes.json().catch(() => ({})) as { message?: string }
        throw new Error(err.message || `Failed to create branch ${targetBranch}`)
      }
    }
  }

  // 2. Look up existing file SHA on targetBranch (if updating existing file)
  let existingSha: string | undefined
  const getExisting = await fetch(`${repoBase}/contents/${cleanPath}?ref=${encodeURIComponent(targetBranch)}`, { headers })
  if (getExisting.ok) {
    const meta = await getExisting.json().catch(() => ({})) as { sha?: string }
    existingSha = meta.sha
  }

  // 3. Commit updated file content via GitHub Contents API
  const putRes = await fetch(`${repoBase}/contents/${cleanPath}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message: options.message.trim() || `ai(code): update ${options.path}`,
      content: encodeUtf8Base64(options.content),
      branch: targetBranch,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  })
  const putJson = await putRes.json().catch(() => ({})) as {
    message?: string
    commit?: { sha?: string; html_url?: string }
  }
  if (!putRes.ok) {
    throw new Error(putJson.message || `GitHub commit failed (${putRes.status})`)
  }

  const commitSha = putJson.commit?.sha ?? ''
  const commitUrl = putJson.commit?.html_url ?? `https://github.com/${cfg.owner}/${cfg.repo}/commit/${commitSha}`
  const compareUrl = `https://github.com/${cfg.owner}/${cfg.repo}/compare/${encodeURIComponent(cfg.branch)}...${encodeURIComponent(targetBranch)}?expand=1`

  return {
    branch: targetBranch,
    commitSha,
    commitUrl,
    compareUrl,
    path: options.path,
  }
}
