import DOMPurify from 'dompurify'
import type { Body } from './model'

// 只保留排版元素。直接使用清理后的节点，不再将字符串交给 HTML 解析器。
export function renderBody(target: HTMLElement, body: Body) {
  if (body.format === 'text' || !DOMPurify.isSupported) {
    target.textContent = body.content
    return
  }
  const clean = DOMPurify.sanitize(body.content, {
    ALLOWED_TAGS: [
      'div', 'span', 'p', 'br', 'hr', 'b', 'strong', 'i', 'em', 'u', 's', 'small',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'code', 'sub', 'sup', 'blockquote',
      'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
    ],
    ALLOWED_ATTR: [],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  })
  target.replaceChildren(clean ?? '')
}
