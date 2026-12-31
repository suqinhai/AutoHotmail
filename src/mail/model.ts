export type Folder = 'inbox' | 'junkemail'
export const folders = { inbox: '收件箱', junkemail: '垃圾邮件箱' } as const
export const counts = [1, 3, 5, 10, 20] as const
export const maxCount = 1000

export interface Mailbox {
  id: string
  address: string
}

export interface Message {
  id: string
  subject: string
  name: string
  address: string
  preview: string
  received: string
  read: boolean
}

export interface Body {
  format: 'text' | 'html'
  content: string
}

export function validCount(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= maxCount
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

// 只截取分隔符之前的地址，绝不拆出或保留后半段。
export function extractAddress(input: string) {
  const end = input.indexOf('----')
  return normalizeEmail(end < 0 ? input : input.slice(0, end))
}

// 仅支持微软个人邮箱域，包含常见的地区后缀（例如 outlook.com.cn、live.co.uk）。
export function validEmail(email: string) {
  const [local = '', domain = '', ...extra] = normalizeEmail(email).split('@')
  return extra.length === 0 && local.length > 0 && local.length <= 64 &&
    /^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*$/.test(local) &&
    /^(?:outlook|hotmail|live)\.(?:com|[a-z]{2}|(?:co|com)\.[a-z]{2})$/.test(domain)
}

const chinaTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

export function beijingTime(value: string | Date) {
  const date = new Date(value)
  return isNaN(date.getTime()) ? '时间未知' : chinaTime.format(date).replaceAll('/', '-')
}

export class MailError extends Error {
  constructor(message: string, readonly kind: 'reauth' | 'config' | 'retry' | 'notice' = 'retry') {
    super(message)
  }
}

export function safeError(error: unknown): MailError {
  return error instanceof MailError ? error : new MailError('请求未完成，请检查网络后重试。')
}
