<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { extractAddress, validEmail } from '../mail/model'

const value = defineModel<string>({ required: true })
const props = defineProps<{ disabled: boolean }>()
const emit = defineEmits<{ submit: [] }>()
const input = ref<HTMLInputElement>()
const touched = ref(false)
const reading = ref(false)
let discardSuffix = false
let revision = 0

watch(value, () => { revision++ }, { flush: 'sync' })

function update(address: string) {
  value.value = address
  if (input.value) input.value.value = address
}

function pasteAddress(address: string) {
  discardSuffix = false
  touched.value = true
  const valid = validEmail(address)
  update(valid ? address : '')
  if (!valid) ElMessage.warning('未识别到有效的 Hotmail、Outlook 或 Live 邮箱。')
  input.value?.focus()
}

function paste(event: ClipboardEvent) {
  if (!props.disabled) pasteAddress(extractAddress(event.clipboardData?.getData('text/plain') ?? ''))
}

async function clipboard() {
  const started = revision
  reading.value = true
  try {
    const address = extractAddress(await navigator.clipboard.readText())
    if (revision === started && !props.disabled) pasteAddress(address)
  } catch {
    ElMessage.warning('无法读取剪贴板，请在邮箱框内按 Ctrl+V 或长按粘贴。')
    input.value?.focus()
  } finally {
    reading.value = false
  }
}

// 在浏览器写入 DOM 前拦截移动端批量插入和手动输入的分隔符。
function beforeInput(event: InputEvent) {
  if (!event.inputType.startsWith('insert')) {
    discardSuffix = false
    return
  }
  if (event.inputType.startsWith('insertFromPaste') || event.data?.includes('----')) {
    event.preventDefault()
    if (event.data) pasteAddress(extractAddress(event.data))
    return
  }
  if (discardSuffix || (event.data === '-' && value.value.endsWith('---'))) {
    event.preventDefault()
    if (!discardSuffix) update(extractAddress(value.value + '-'))
    discardSuffix = true
  }
}

function onInput(event: Event) {
  const field = event.target as HTMLInputElement
  const address = extractAddress(field.value)
  if (field.value.includes('----')) discardSuffix = true
  update(address)
  touched.value = false
}

function clear() {
  discardSuffix = false
  touched.value = false
  update('')
  input.value?.focus()
}
</script>

<template>
  <div class="control-box address-box">
    <label class="control-label" for="mail-address">
      <span>邮箱地址</span>
      <span class="sub">Hotmail / Outlook / Live</span>
    </label>
    <div class="address-row">
      <input id="mail-address" ref="input" type="text" inputmode="email" autocomplete="off"
        spellcheck="false" autocapitalize="off" autocorrect="off" :disabled="disabled"
        placeholder="粘贴邮箱地址或邮箱----密码" :value="value"
        :aria-invalid="touched && !!value && !validEmail(value)"
        @paste.stop.prevent="paste" @drop.prevent @beforeinput="beforeInput" @input="onInput"
        @blur="touched = true" @focus="discardSuffix = false" @keydown.enter.prevent="emit('submit')" />
      <button type="button" class="btn-icon" :disabled="disabled || reading" @click="clipboard">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round">
          <rect x="8" y="3" width="8" height="4" rx="1"/><path d="M8 5H5a1 1 0 0 0-1 1v15h16V6a1 1 0 0 0-1-1h-3M8 12h8M8 16h6"/>
        </svg>
        一键粘贴
      </button>
      <button type="button" class="btn-icon" :disabled="disabled || !value" @click="clear">清空</button>
    </div>
    <span v-if="touched && value && !validEmail(value)" class="field-error" role="alert">请输入有效的 Hotmail、Outlook 或 Live 邮箱。</span>
    <span v-else class="address-hint">粘贴时仅保留邮箱地址，自动丢弃 ---- 后的内容。</span>
  </div>
</template>
