import { MailError, validCount, type Body, type Folder, type Message } from './model'
import type { MailAuth } from '../auth/microsoft'

const origin = 'https://graph.microsoft.com'
const endpoint = origin + '/v1.0/me'
const fields = 'id,subject,from,sender,bodyPreview,receivedDateTime,isRead'
const invalid = () => new MailError('Microsoft Graph 返回的数据不完整，请刷新后重试。')

type Json = Record<string, unknown>
export interface RequestContext {
  accountId: string
  signal: AbortSignal
  onWait?: (seconds: number) => void
}

function object(value: unknown): Json {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid()
  return value as Json
}

function string(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function parseMessage(value: unknown): Message {
  const item = object(value)
  const sender = object(object(item.from ?? item.sender ?? {}).emailAddress ?? {})
  const id = string(item.id)
  const received = string(item.receivedDateTime)
  if (!id || !Number.isFinite(Date.parse(received))) throw invalid()
  return {
    id, received, subject: string(item.subject) || '（无主题）',
    name: string(sender.name) || '未知发件人', address: string(sender.address),
    preview: string(item.bodyPreview), read: item.isRead === true,
  }
}

export function retryDelay(header: string | null, attempt: number) {
  if (header?.trim()) {
    const ms = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()
    if (Number.isFinite(ms) && ms >= 0) return Math.max(ms, 1000)
  }
  return 2000 * 2 ** attempt + Math.floor(Math.random() * 500)
}

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const abort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, Math.min(ms, 2_147_483_647))
    signal.addEventListener('abort', abort, { once: true })
  })
}

async function send(url: string, token: string, signal: AbortSignal) {
  const timeout = AbortSignal.timeout(30000)
  try {
    const result = await fetch(url, {
      method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error',
      signal: AbortSignal.any([signal, timeout]),
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    })
    if (!result.ok) {
      await result.body?.cancel()
      return { status: result.status, retry: result.headers.get('Retry-After') }
    }
    return { status: result.status, data: object(await result.json()) }
  } catch (error) {
    signal.throwIfAborted()
    if (timeout.aborted) throw new MailError('邮件请求超时，请重试或减少获取数量。')
    if (error instanceof MailError || error instanceof SyntaxError) throw invalid()
    throw new MailError('无法连接 Microsoft Graph，请检查网络后重试。')
  }
}

export function createGraph(auth: Pick<MailAuth, 'token'>) {
  // 同一账户的列表和详情共享冷却时间，切换账户和取消请求不会绕过限流。
  const cooldown = new Map<string, number>()

  async function get(url: string, context: RequestContext): Promise<Json> {
    const { accountId, signal, onWait } = context
    const target = new URL(url)
    if (target.origin !== origin || target.username || target.password ||
        !target.pathname.startsWith('/v1.0/me/')) throw invalid()
    let renewed = false
    let force = false
    let retries = 0
    while (true) {
      signal.throwIfAborted()
      const wait = (cooldown.get(accountId) ?? 0) - Date.now()
      if (wait > 0) {
        onWait?.(Math.ceil(wait / 1000))
        await delay(wait, signal)
        continue
      }
      cooldown.delete(accountId)
      onWait?.(0)
      const token = await auth.token(accountId, force)
      signal.throwIfAborted()
      const response = await send(url, token, signal)
      force = false
      if (response.data) return response.data
      switch (response.status) {
        case 401:
          if (renewed) throw new MailError('授权已过期，请重新授权当前邮箱。', 'reauth')
          renewed = force = true
          break
        case 403:
          throw new MailError('读取被拒绝，请检查 Mail.Read 委托权限并重新授权。', 'reauth')
        case 404:
          throw new MailError('未找到邮箱或邮件，邮件可能已被移动或删除。')
        case 429:
        case 503:
        case 504: {
          const until = Date.now() + retryDelay(response.retry ?? null, retries)
          cooldown.set(accountId, Math.max(until, cooldown.get(accountId) ?? 0))
          if (++retries > 3) throw new MailError('请求频繁或服务繁忙，已重试 3 次，请稍后刷新。')
          break
        }
        default:
          throw new MailError('读取邮件失败（HTTP ' + response.status + '），请稍后重试。')
      }
    }
  }

  return {
    async list(folder: Folder, count: number, context: RequestContext) {
      if (!validCount(count)) throw new MailError('请输入 1 至 1000 的整数。')
      const url = new URL(endpoint + '/mailFolders/' + folder + '/messages')
      url.searchParams.set('$select', fields)
      url.searchParams.set('$orderby', 'receivedDateTime desc')
      url.searchParams.set('$top', String(Math.min(100, count)))
      const messages = new Map<string, Message>()
      const visited = new Set<string>()
      let next = url.href
      while (next && messages.size < count) {
        if (visited.has(next)) throw invalid()
        visited.add(next)
        const page = await get(next, context)
        if (!Array.isArray(page.value)) throw invalid()
        for (const entry of page.value) {
          const message = parseMessage(entry)
          messages.set(message.id, message)
        }
        next = string(page['@odata.nextLink'])
      }
      return [...messages.values()]
        .sort((a, b) => Date.parse(b.received) - Date.parse(a.received)).slice(0, count)
    },

    async body(id: string, context: RequestContext): Promise<Body> {
      const result = await get(endpoint + '/messages/' + encodeURIComponent(id) + '?$select=body', context)
      const body = object(result.body)
      const format = string(body.contentType).toLowerCase()
      if ((format !== 'text' && format !== 'html') || typeof body.content !== 'string') throw invalid()
      return { format, content: body.content }
    },
  }
}

export type Graph = ReturnType<typeof createGraph>
