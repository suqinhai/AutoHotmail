// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { expect, it, vi } from 'vitest'
import AddressInput from '../src/components/AddressInput.vue'

it('普通粘贴和一键粘贴均只提交地址，清空后可以再次粘贴', async () => {
  const value = ref('')
  const changes: string[] = []
  const root = document.createElement('div')
  const app = createApp(() => h(AddressInput, {
    modelValue: value.value,
    disabled: false,
    'onUpdate:modelValue': (v: string) => {
      changes.push(v)
      value.value = v
    },
  }))
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  try {
    app.mount(root)
    const field = root.querySelector('input')!
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => '  Test@live.com----discard----tail' } })
    field.dispatchEvent(event)
    await nextTick()
    expect(event.defaultPrevented).toBe(true)
    expect(field.value).toBe('test@live.com')
    expect(document.querySelector('[role=alert]')).toBeNull()
    const [paste, clear] = root.querySelectorAll('button')
    clear!.click()
    await nextTick()
    expect(field.value).toBe('')
    const readText = vi.fn().mockResolvedValueOnce('New@outlook.com----discard').mockResolvedValueOnce('  single@hotmail.com ')
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText } })
    for (const address of ['new@outlook.com', 'single@hotmail.com']) {
      paste!.click()
      await Promise.resolve()
      await nextTick()
      expect(field.value).toBe(address)
    }
    expect(changes).toEqual(['test@live.com', '', 'new@outlook.com', 'single@hotmail.com'])
    expect(root.outerHTML).not.toContain('discard')
  } finally {
    app.unmount()
    if (original) Object.defineProperty(navigator, 'clipboard', original)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
})
