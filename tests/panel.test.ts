// @vitest-environment jsdom
import { createApp, h, nextTick } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import MailPanel from '../src/components/MailPanel.vue'
import { useMailbox, type MailSession } from '../src/mail/useMailbox'

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

it('从列表打开正文抽屉，只复制过滤后的正文，切换邮箱后销毁详情', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  const copy = vi.fn(async () => {})
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } })
  // jsdom 没有浏览器的排版引擎。此用例只包含一段无换行的文本。
  if (!('innerText' in HTMLElement.prototype)) {
    Object.defineProperty(HTMLElement.prototype, 'innerText', {
      configurable: true, get() { return this.textContent },
    })
  }
  const account = { id: 'one', address: 'one@live.com' }
  const other = { id: 'two', address: 'two@outlook.com' }
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ value: [{
      id: 'm', subject: '只读测试', bodyPreview: '摘要', receivedDateTime: '2025-01-02T03:04:05Z',
      from: { emailAddress: { name: '姓名', address: 'sender@example.org' } }, isRead: false,
    }] }))
    .mockResolvedValueOnce(Response.json({ body: {
      contentType: 'html', content: '<p onclick="bad()">安全正文</p><script>bad()</script>',
    } }))
    .mockResolvedValueOnce(Response.json({ value: [] }))
  vi.stubGlobal('fetch', request)
  const root = document.createElement('div')
  document.body.appendChild(root)
  let mail: MailSession
  const app = createApp({
    setup() {
      mail = useMailbox()
      mail.connect({
        accounts: () => [account, other],
        login: async () => { throw new Error() },
        token: async () => 'test-only',
        clear: async () => {},
      })
      return () => h(MailPanel, { mail, clientId: 'test', locked: false })
    },
  })
  try {
    app.mount(root)
    await mail!.query(account.address, { folder: 'inbox', count: 5 })
    await nextTick()
    const row = root.querySelector<HTMLButtonElement>('.mail-row')!
    expect(row.textContent).toContain('未读')
    expect(row.textContent).toContain('sender@example.org')
    row.click()
    await vi.waitFor(() => expect(document.querySelector('.mail-body')?.innerHTML).toBe('<p>安全正文</p>'))
    document.querySelector<HTMLButtonElement>('.detail-heading button')!.click()
    expect(copy).toHaveBeenCalledWith('安全正文')
    await mail!.query(other.address, { folder: 'inbox', count: 5 })
    await nextTick()
    expect(document.querySelector('.mail-body')).toBeNull()
    expect(root.textContent).toContain('当前条件下暂无邮件')
  } finally {
    app.unmount()
    Reflect.deleteProperty(navigator, 'clipboard')
  }
})
