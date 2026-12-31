import type { AccountInfo } from '@azure/msal-browser'
import { MailError, normalizeEmail, validEmail, type Mailbox } from '../mail/model'

const scopes = ['Mail.Read']
export const redirectUri = new URL('/redirect.html', location.origin).href
export const clientKey = 'mailbox-query.client-id'
export const cacheEventKey = 'mailbox-query.accounts-changed'

export function validClientId(id: string) {
  return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) && /[1-9a-f]/i.test(id)
}

export function configuredClientId() {
  const id = (localStorage.getItem(clientKey) || import.meta.env.VITE_MS_CLIENT_ID || '').trim()
  if (id && !validClientId(id)) throw new MailError('Client ID 格式无效，请检查配置。', 'config')
  return id
}

function mailbox(account: AccountInfo): Mailbox {
  const email = account.username || account.idTokenClaims?.preferred_username || account.idTokenClaims?.email || ''
  return { id: account.homeAccountId, address: normalizeEmail(String(email)) }
}

function authFailure(error: unknown, silent = false): MailError {
  if (error instanceof MailError) return error
  const code = (error as { errorCode?: string } | null)?.errorCode
  switch (code) {
    case 'popup_window_error':
    case 'empty_window_error':
      return new MailError('登录窗口被拦截，请允许此站点弹出窗口后再次授权。', 'notice')
    case 'user_cancelled':
    case 'access_denied':
      return new MailError('已取消登录或未授予读取邮件权限。', 'notice')
    case 'interaction_in_progress':
      return new MailError('已有授权正在进行，请先完成登录或关闭旧窗口后刷新页面。', 'notice')
    case 'invalid_client':
    case 'unauthorized_client':
    case 'invalid_request':
    case 'redirect_uri_mismatch':
      return new MailError('请核对 Client ID、个人账户类型和 SPA 回调地址。', 'config')
    case 'no_network_connectivity':
    case 'post_request_failed':
    case 'get_request_failed':
    case 'endpoints_resolution_error':
      return new MailError('连接 Microsoft 登录服务失败，请检查网络后重试。')
    case 'monitor_popup_timeout':
      return new MailError('授权超时，请核对回调地址并重新登录。', 'notice')
    case 'invalid_grant':
    case 'login_required':
    case 'consent_required':
    case 'interaction_required':
    case 'no_account_error':
    case 'monitor_window_timeout':
      return new MailError('授权已失效或需要再次确认，请重新授权。', 'reauth')
  }
  if (silent) {
    return new MailError('无法静默登录，请重新授权此邮箱。', 'reauth')
  }
  return new MailError('Microsoft 授权未完成，请检查应用配置、网络和浏览器弹窗设置。', 'notice')
}

export interface MailAuth {
  accounts(): Mailbox[]
  login(address?: string, expectedId?: string): Promise<Mailbox>
  token(id: string, force: boolean): Promise<string>
  clear(id?: string): Promise<void>
}

export async function createAuth(clientId: string): Promise<MailAuth> {
  const { BrowserCacheLocation, PublicClientApplication } = await import('@azure/msal-browser')
  const app = new PublicClientApplication({
    auth: { clientId, authority: 'https://login.microsoftonline.com/consumers', redirectUri },
    cache: { cacheLocation: BrowserCacheLocation.LocalStorage },
    system: { loggerOptions: { piiLoggingEnabled: false, loggerCallback: () => {} } },
  })
  await app.initialize()

  // 等待正在更新缓存的 MSAL 调用结束，防止解绑后令牌被写回。
  const pending = new Set<Promise<unknown>>()
  const changed = () => localStorage.setItem(cacheEventKey, crypto.randomUUID())
  return {
    accounts: () => app.getAllAccounts().map(mailbox).filter(a => validEmail(a.address)),

    async login(address, expectedId) {
      const known = app.getAllAccounts().map(a => a.homeAccountId)
      try {
        const { account } = await app.loginPopup({
          scopes,
          ...(address ? { loginHint: address } : { prompt: 'select_account' }),
        })
        if (!account) throw new MailError('未能识别 Microsoft 账户，请重试。', 'notice')
        const selected = mailbox(account)
        if (!validEmail(selected.address) || (address && selected.address !== address) ||
            (expectedId && expectedId !== selected.id)) {
          if (!known.includes(selected.id)) await app.clearCache({ account })
          throw new MailError('登录的主邮箱与输入不符或不受支持。请使用 Hotmail、Outlook 或 Live 主邮箱，或清空输入后选择账户。', 'notice')
        }
        changed()
        return selected
      } catch (error) {
        throw authFailure(error)
      }
    },

    async token(id, force) {
      const account = app.getAccount({ homeAccountId: id })
      if (!account) throw new MailError('未找到本地授权，请重新授权。', 'reauth')
      const request = app.acquireTokenSilent({ account, scopes, forceRefresh: force })
      pending.add(request)
      try {
        const result = await request
        if (!result.accessToken || result.account?.homeAccountId !== id) {
          throw new MailError('账户验证失败，请重新授权。', 'reauth')
        }
        return result.accessToken
      } catch (error) {
        throw authFailure(error, true)
      } finally {
        pending.delete(request)
      }
    },

    async clear(id) {
      await Promise.allSettled(pending)
      if (id) {
        const account = app.getAccount({ homeAccountId: id })
        if (account) await app.clearCache({ account })
      } else {
        await app.clearCache()
      }
      changed()
    },
  }
}
