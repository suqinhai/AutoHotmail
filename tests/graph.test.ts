import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGraph, retryDelay } from '../src/mail/graph'

const context = () => ({ accountId: 'A', signal: new AbortController().signal, onWait: vi.fn() })
const row = (id: string, hour: number) => ({
  id, receivedDateTime: '2025-01-01T0' + hour + ':00:00Z',
  from: { emailAddress: { name: '姓名', address: 'sender@example.org' } },
  subject: '主题', bodyPreview: '摘要', isRead: true,
})

function setup() {
  const request = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', request)
  const token = vi.fn(async (_id: string, _force: boolean) => 'test-only')
  return { request, graph: createGraph({ token }), token }
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Microsoft Graph 请求边界', () => {
  it('按指定文件夹和数量获取摘要，沿用分页链接、去重并倒序截取', async () => {
    const { request, graph } = setup()
    const next = 'https://graph.microsoft.com/v1.0/me/mailFolders/junkemail/messages?$skiptoken=original%2B'
    request.mockResolvedValueOnce(Response.json({ value: [row('a', 2)], '@odata.nextLink': next }))
      .mockResolvedValueOnce(Response.json({ value: [row('a', 2), row('b', 1), row('c', 3)] }))
    const result = await graph.list('junkemail', 2, context())
    const url = new URL(String(request.mock.calls[0]![0]))
    expect(url.pathname).toBe('/v1.0/me/mailFolders/junkemail/messages')
    expect(url.searchParams.get('$top')).toBe('2')
    expect(url.searchParams.get('$orderby')).toBe('receivedDateTime desc')
    expect(url.searchParams.get('$select')?.split(',')).not.toContain('body')
    expect(request.mock.calls[1]![0]).toBe(next)
    expect(result.map(item => item.id)).toEqual(['c', 'a'])
    expect(result[0]).toMatchObject({ name: '姓名', address: 'sender@example.org', read: true, preview: '摘要' })
  })

  it('拒绝将授权请求发送到其他主机、其他用户或重定向', async () => {
    const { request, graph, token } = setup()
    for (const next of ['https://other.invalid/v1.0/me/messages', 'https://graph.microsoft.com/v1.0/users/abc/messages']) {
      request.mockResolvedValueOnce(Response.json({ value: [], '@odata.nextLink': next }))
      await expect(graph.list('inbox', 1, context())).rejects.toThrow()
    }
    expect(token).toHaveBeenCalledTimes(2)
    expect(request.mock.calls[0]![1]).toMatchObject({ cache: 'no-store', redirect: 'error', credentials: 'omit' })
  })

  it('按需获取正文，401 强制续期一次，下一次失败提示重新授权', async () => {
    const { request, graph, token } = setup()
    request.mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ body: { contentType: 'HTML', content: '<p>正文</p>' } }))
    expect(await graph.body('id/+=', context())).toEqual({ format: 'html', content: '<p>正文</p>' })
    expect(request.mock.calls[0]![0]).toBe('https://graph.microsoft.com/v1.0/me/messages/id%2F%2B%3D?$select=body')
    expect(token.mock.calls).toEqual([['A', false], ['A', true]])
    request.mockResolvedValue(new Response(null, { status: 401 }))
    await expect(graph.list('inbox', 1, context())).rejects.toMatchObject({ kind: 'reauth' })
    expect(request).toHaveBeenCalledTimes(4)
  })

  it('遵循 Retry-After，缺少头部时指数退避，重复限流有重试上限', async () => {
    vi.useFakeTimers()
    expect(retryDelay(null, 2)).toBeGreaterThanOrEqual(8000)
    expect(retryDelay(new Date(Date.now() + 5000).toUTCString(), 0)).toBeGreaterThan(4000)
    const { request, graph } = setup()
    request.mockResolvedValue(new Response(null, { status: 429, headers: { 'Retry-After': '4' } }))
    const ctx = context()
    const result = expect(graph.list('inbox', 3, ctx)).rejects.toThrow('已重试 3 次')
    await vi.advanceTimersByTimeAsync(3999)
    expect(request).toHaveBeenCalledTimes(1)
    expect(ctx.onWait).toHaveBeenCalledWith(4)
    await vi.advanceTimersByTimeAsync(8001)
    await result
    expect(request).toHaveBeenCalledTimes(4)
  })

  it('切换时立即取消等待，同一账户继续遵守退避，其他账户不受阻', async () => {
    vi.useFakeTimers()
    const { request, graph } = setup()
    request.mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '8' } }))
      .mockImplementation(async () => Response.json({ value: [] }))
    const abort = new AbortController()
    const result = graph.list('inbox', 3, { ...context(), signal: abort.signal })
    await vi.advanceTimersByTimeAsync(10)
    abort.abort()
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
    const later = graph.list('inbox', 3, context())
    await graph.list('inbox', 3, { ...context(), accountId: 'B' })
    expect(request).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(8000)
    await later
    expect(request).toHaveBeenCalledTimes(3)
  })
})
