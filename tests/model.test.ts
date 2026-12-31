// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { extractAddress, validEmail, validCount, beijingTime, safeError } from '../src/mail/model'
import { renderBody } from '../src/mail/body'
import { validClientId } from '../src/auth/microsoft'

describe('输入和显示', () => {
  it.each([
    ['  NAME@HoTmail.com----discard----after ', 'name@hotmail.com'],
    [' live.user@live.co.uk ', 'live.user@live.co.uk'],
    ['A+B@Outlook.com----', 'a+b@outlook.com'],
    ['x@outlook.com ----a\nsecond', 'x@outlook.com'],
    ['----discard', ''],
  ])('保留第一个分隔符左边的邮箱 %#', (input, address) => {
    expect(extractAddress(input)).toBe(address)
  })

  it('拒绝无效域名、格式和越界数量', () => {
    for (const address of ['', 'a.b', 'a@@live.cn', 'a..b@hotmail.com', 'abc@gmail.com',
      'a@outlook.com.evil', 'a b@outlook.com', 'a@live.com---other', 'a@live.com\nb@live.com']) {
      expect(validEmail(address)).toBe(false)
    }
    for (const address of ['name@hotmail.com', 'a.b@outlook.com', 'x@live.cn', 'abc@outlook.com.cn']) {
      expect(validEmail(address)).toBe(true)
    }
    expect([0, NaN, 1.5, 1001, -1].some(validCount)).toBe(false)
    expect([1, 3, 5, 10, 20, 50, 1000].every(validCount)).toBe(true)
    expect(validClientId('00000000-0000-0000-0000-000000000000')).toBe(false)
    expect(validClientId('7b84a066-cc76-472a-8151-cab44154d733')).toBe(true)
  })

  it('转换北京时间跨年并屏蔽底层异常', () => {
    expect(beijingTime('2025-12-31T16:01:02Z')).toBe('2026-01-01 00:01:02')
    expect(safeError(new Error('private data')).message).not.toContain('private')
  })

  it('过滤可执行元素、外部资源及所有属性，纯文本不解析为 HTML', () => {
    const target = document.createElement('div')
    renderBody(target, { format: 'html', content:
      '<script>bad()</script><style>body{display:none}</style><img src="https://invalid.test/a">' +
      '<svg onload="bad()"></svg><p id="a" onclick="bad()">你好<br><b>保留</b></p>' +
      '<iframe srcdoc="bad"></iframe><a href="javascript:bad()">链接</a><input type="text">' })
    expect(target.innerHTML).toBe('<p>你好<br><b>保留</b></p>链接')
    renderBody(target, { format: 'text', content: '<iframe>\n测试' })
    expect(target.children.length).toBe(0)
    expect(target.textContent).toBe('<iframe>\n测试')
  })
})
