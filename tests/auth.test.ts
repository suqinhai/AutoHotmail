// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAuth } from '../src/auth/microsoft'

const api = vi.hoisted(() => ({
  initialize: vi.fn(),
  getAllAccounts: vi.fn(),
  loginPopup: vi.fn(),
  getAccount: vi.fn(),
  acquireTokenSilent: vi.fn(),
  clearCache: vi.fn(),
}))

vi.mock('@azure/msal-browser', () => ({
  BrowserCacheLocation: { LocalStorage: 'localStorage' },
  PublicClientApplication: class {
    constructor() { return api }
  },
}))

const known = { homeAccountId: 'known', username: 'ONE@live.com' }
const fresh = { homeAccountId: 'new', username: 'two@outlook.com' }

beforeEach(() => {
  vi.resetAllMocks()
  api.getAllAccounts.mockReturnValue([known])
  api.getAccount.mockReturnValue(known)
})

describe('MSAL 委托授权边界', () => {
  it('仅指定 Mail.Read、从账户标识获取对应令牌并按需续期', async () => {
    const auth = await createAuth('test')
    expect(auth.accounts()).toEqual([{ id: 'known', address: 'one@live.com' }])
    api.loginPopup.mockResolvedValue({ account: fresh })
    await auth.login(fresh.username)
    expect(api.loginPopup).toHaveBeenCalledWith({ scopes: ['Mail.Read'], loginHint: fresh.username })
    api.acquireTokenSilent.mockResolvedValue({ accessToken: 'test-only', account: known })
    await auth.token('known', true)
    expect(api.getAccount).toHaveBeenCalledWith({ homeAccountId: 'known' })
    expect(api.acquireTokenSilent).toHaveBeenCalledWith({ account: known, forceRefresh: true, scopes: ['Mail.Read'] })
  })

  it('弹窗账户与输入不符时清除新授权，不清除已有账户', async () => {
    const auth = await createAuth('test')
    api.loginPopup.mockResolvedValueOnce({ account: fresh }).mockResolvedValueOnce({ account: known })
    await expect(auth.login('one@live.com')).rejects.toThrow('不符')
    await expect(auth.login(fresh.username)).rejects.toThrow('不符')
    expect(api.clearCache).toHaveBeenCalledTimes(1)
    expect(api.clearCache).toHaveBeenCalledWith({ account: fresh })
    expect(api.acquireTokenSilent).not.toHaveBeenCalled()
  })

  it('取消授权、续期失败和返回账户不一致时安全报错', async () => {
    const auth = await createAuth('test')
    api.loginPopup.mockRejectedValueOnce({ errorCode: 'user_cancelled', message: 'private' })
    await expect(auth.login()).rejects.toMatchObject({ kind: 'notice', message: expect.stringContaining('取消') })
    api.acquireTokenSilent.mockRejectedValueOnce({ errorCode: 'invalid_grant' })
      .mockResolvedValueOnce({ accessToken: 'test-only', account: fresh })
    await expect(auth.token('known', false)).rejects.toMatchObject({ kind: 'reauth' })
    await expect(auth.token('known', false)).rejects.toThrow('账户验证失败')
  })

  it('解绑等待进行中的静默换取完成，未找到的单个账户不会触发全部清空', async () => {
    const auth = await createAuth('test')
    let finish!: () => void
    api.acquireTokenSilent.mockReturnValue(new Promise(resolve => {
      finish = () => resolve({ account: known, accessToken: 'test-only' })
    }))
    const token = auth.token('known', false)
    const clear = auth.clear('known')
    await Promise.resolve()
    expect(api.clearCache).not.toHaveBeenCalled()
    finish()
    await Promise.all([token, clear])
    expect(api.clearCache).toHaveBeenCalledWith({ account: known })
    api.getAccount.mockReturnValueOnce(null)
    await auth.clear('unknown')
    expect(api.clearCache).toHaveBeenCalledTimes(1)
    await auth.clear()
    expect(api.clearCache).toHaveBeenLastCalledWith()
  })
})
