import { effectScope } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useMailbox } from '../src/mail/useMailbox'
import { MailError } from '../src/mail/model'

const a = { id: 'a', address: 'a@live.com' }
const b = { id: 'b', address: 'b@outlook.com' }
const options = { folder: 'junkemail', count: 17 } as const
const response = (id: string) => Response.json({
  value: [{ id, receivedDateTime: '2026-02-01T10:00:00Z' }],
})
const scopes: ReturnType<typeof effectScope>[] = []

function setup() {
  const request = vi.fn<typeof fetch>().mockImplementation(async () => response('a1'))
  vi.stubGlobal('fetch', request)
  const scope = effectScope()
  scopes.push(scope)
  const mail = scope.run(useMailbox)!
  let accounts = [a]
  const auth = {
    accounts: () => accounts,
    login: vi.fn(async () => {
      accounts = [a, b]
      return b
    }),
    token: vi.fn(async (_id: string, _force: boolean) => 'test-only'),
    clear: vi.fn(async (id?: string) => { accounts = accounts.filter(item => id && item.id !== id) }),
  }
  mail.connect(auth)
  return { mail, request, auth }
}

afterEach(() => {
  scopes.splice(0).forEach(scope => scope.stop())
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('查询生命周期', () => {
  it('新邮箱先登录然后继续查询，已授权邮箱走静默获取，按账户隔离令牌', async () => {
    const { mail, request, auth } = setup()
    await mail.query(b.address, options)
    expect(auth.login).toHaveBeenCalledWith(b.address, undefined)
    expect(mail.active?.id).toBe(b.id)
    const url = new URL(String(request.mock.calls[0]![0]))
    expect(url.pathname).toContain('junkemail')
    expect(url.searchParams.get('$top')).toBe('17')
    await mail.query(a.address, { folder: 'inbox', count: 5 })
    await mail.query(b.address, options)
    expect(auth.login).toHaveBeenCalledTimes(1)
    expect(auth.token.mock.calls.map(args => args[0])).toEqual(['b', 'a', 'b'])
  })

  it('连续查询时立即清空旧内容，忽略晚到的列表和详情', async () => {
    const { mail, request } = setup()
    await mail.query(a.address, options)
    const pending: ((res: Response) => void)[] = []
    request.mockImplementationOnce(() => new Promise(resolve => pending.push(resolve)))
      .mockImplementationOnce(() => new Promise(resolve => pending.push(resolve)))
      .mockResolvedValueOnce(response('b1'))
    const detail = mail.openDetail(mail.messages[0]!)
    const refresh = mail.refresh()
    await Promise.resolve()
    expect(pending).toHaveLength(2)
    const next = mail.query(b.address, options)
    expect(mail.messages).toEqual([])
    expect(mail.selected).toBeUndefined()
    await next
    pending[0]!(Response.json({ body: { contentType: 'text', content: 'old message' } }))
    pending[1]!(response('late'))
    await Promise.all([detail, refresh])
    expect(mail.messages.map(m => m.id)).toEqual(['b1'])
    expect(mail.body).toBeUndefined()
    expect(mail.active?.address).toBe(b.address)
  })

  it('自动刷新按设置重新计时，关闭后停止，解绑清除正文和列表', async () => {
    vi.useFakeTimers()
    const { mail, request } = setup()
    await mail.query(a.address, options)
    mail.autoRefresh = true
    mail.interval = 15
    await vi.advanceTimersByTimeAsync(15000)
    expect(request).toHaveBeenCalledTimes(2)
    mail.interval = 60
    await vi.advanceTimersByTimeAsync(59000)
    expect(request).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1000)
    expect(request).toHaveBeenCalledTimes(3)
    mail.autoRefresh = false
    await vi.advanceTimersByTimeAsync(60000)
    expect(request).toHaveBeenCalledTimes(3)
    request.mockResolvedValueOnce(Response.json({ body: { contentType: 'text', content: 'text' } }))
    await mail.openDetail(mail.messages[0]!)
    expect(mail.body?.content).toBe('text')
    await mail.clear(a.id)
    expect(mail.active).toBeUndefined()
    expect(mail.body).toBeUndefined()
    expect(mail.messages).toHaveLength(0)
    expect(mail.accounts).toHaveLength(0)
  })

  it('授权过期暂停轮询，不会在后台自动开启登录弹窗', async () => {
    const { mail, auth } = setup()
    await mail.query(a.address, options)
    mail.autoRefresh = true
    auth.token.mockRejectedValueOnce(new MailError('expired', 'reauth'))
    await mail.refresh()
    expect(auth.login).not.toHaveBeenCalled()
    expect(mail.error?.kind).toBe('reauth')
    expect(mail.autoRefresh).toBe(false)
    expect(mail.messages).toHaveLength(0)
    expect(mail.active?.address).toBe(a.address)
    auth.login.mockResolvedValueOnce(a)
    await mail.query(a.address, options)
    expect(auth.login).toHaveBeenCalledWith(a.address, a.id)
    expect(mail.error).toBeUndefined()
  })
})
