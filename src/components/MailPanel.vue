<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { ElDrawer, ElOption, ElSelect, ElSwitch } from 'element-plus'
import { renderBody } from '../mail/body'
import { beijingTime, folders } from '../mail/model'
import type { MailSession } from '../mail/useMailbox'
import { copyText } from '../clipboard'

const props = defineProps<{ mail: MailSession, clientId: string, locked: boolean }>()
const emit = defineEmits<{ configure: [], login: [], renew: [] }>()
const content = ref<HTMLElement>()
const empty = ref(false)

watchEffect(() => {
  const target = content.value
  const body = props.mail.body
  if (target && body) {
    renderBody(target, body)
    empty.value = !target.textContent?.trim()
  } else {
    empty.value = false
  }
}, { flush: 'post' })

function copyBody() {
  if (content.value) void copyText(content.value.innerText, '正文已复制')
}
</script>

<template>
  <section class="panel mail-panel" aria-label="邮件列表">
    <div class="panel-header">
      <div class="panel-title-group">
        <h2 class="panel-title">邮件列表</h2>
        <span class="count-badge">{{ mail.messages.length }}</span>
      </div>
      <div class="mail-toolbar">
        <button type="button" class="btn-icon"
          :disabled="!mail.active || locked || mail.loading || mail.error?.kind === 'reauth'" @click="mail.refresh">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="23 4 23 10 17 10"></polyline>
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
          </svg>
          手动刷新
        </button>
        <div class="auto-refresh-group">
          <span>自动刷新</span>
          <ElSwitch v-model="mail.autoRefresh" size="small" aria-label="自动刷新"
            :disabled="!mail.active || locked || mail.error?.kind === 'reauth'" />
          <ElSelect v-model="mail.interval" size="small" class="interval-select" aria-label="刷新间隔"
            :disabled="!mail.active || locked">
            <ElOption v-for="seconds in [15,30,60]" :key="seconds" :label="seconds + ' 秒'" :value="seconds" />
          </ElSelect>
        </div>
      </div>
    </div>

    <div v-if="locked && !mail.active" class="first-run-stage loading-line" role="status">
      <span class="spinner"></span>正在处理 Microsoft 授权…
    </div>
    <div v-else-if="!mail.active && mail.accounts.length" class="first-run-stage">
      <h2 class="first-run-heading">选择邮箱开始查询</h2>
      <p class="empty-desc">选择一个已授权邮箱，或粘贴新地址并点击“查询邮件”。</p>
    </div>
    <div v-else-if="!mail.active" class="first-run-stage">
            <h1 class="first-run-heading">完成授权后即可实时查询邮件</h1>
            <p class="first-run-sub">
              首次使用请先填写 Microsoft 应用 Client ID，再通过官方页面授权 Hotmail、Outlook 或 Live 邮箱。
            </p>

            <div class="steps-row">
              <div class="step-card">
                <span class="step-num">01</span>
                <h3 class="step-title">配置 Microsoft 应用 Client ID</h3>
                <p class="step-desc">在 Microsoft Entra 管理中心创建单页应用并填入 Client ID，仅保存于本地浏览器。</p>
                <div class="step-action">
                  <button type="button" class="btn-icon" @click="emit('configure')">
                    {{ clientId ? '修改 Client ID' : '立即配置' }}
                  </button>
                </div>
              </div>

              <div class="step-card">
                <span class="step-num">02</span>
                <h3 class="step-title">Microsoft 官方登录授权</h3>
                <p class="step-desc">仅请求只读 Mail.Read 权限，不保存密码，可随时解除绑定或清除缓存。</p>
                <div class="step-action">
                  <button type="button" class="btn-icon" @click="emit('login')">
                    前往授权
                  </button>
                </div>
              </div>
            </div>

            <div class="first-run-meta">
              <span>展示发件人、标题、摘要、北京时间与已读状态</span>
              <span>·</span>
              <span>点击邮件在右侧抽屉查看详情并复制正文</span>
            </div>
          </div>
    <template v-else>
      <div class="query-info">
        <span>{{ mail.active.address }} · {{ folders[mail.applied.folder] }} · 最新 {{ mail.applied.count }} 条</span>
        <span v-if="mail.updated">更新于 {{ beijingTime(mail.updated) }} 北京时间</span>
      </div>
      <div v-if="mail.loading" class="loading-line" role="status">
        <span class="spinner"></span>
        {{ mail.throttled ? '服务繁忙，等待约 ' + mail.throttled + ' 秒后自动重试' : '正在读取邮件…' }}
      </div>
      <div v-else-if="mail.error" class="alert" role="alert">
        {{ mail.error.message }}
        <button v-if="mail.error.kind === 'reauth'" class="btn-icon" @click="emit('renew')">重新授权</button>
        <button v-else-if="mail.error.kind === 'config'" class="btn-icon" @click="emit('configure')">检查配置</button>
        <button v-else class="btn-icon" @click="mail.refresh">重试</button>
      </div>
      <div v-else-if="!mail.messages.length" class="first-run-stage">
        <h3 class="first-run-heading">当前条件下暂无邮件</h3>
        <p class="empty-desc">点击上方“查询邮件”或“手动刷新”拉取最新邮件。</p>
      </div>
      <div class="mail-list">
        <button v-for="message in mail.messages" :key="message.id" type="button"
          class="mail-row" @click="mail.openDetail(message)">
          <span class="mail-unread-dot" :class="{ unread: !message.read }"></span>
          <span class="mail-summary">
            <span class="mail-sender">{{ message.name }} <span>{{ message.address }}</span></span>
            <span class="mail-subject">{{ message.subject }}</span>
            <span class="mail-preview">{{ message.preview || '（无摘要）' }}</span>
          </span>
          <span class="mail-time">{{ beijingTime(message.received) }}
            <span :class="{ unread: !message.read }">{{ message.read ? '已读' : '未读' }}</span>
          </span>
        </button>
      </div>
    </template>
  </section>

  <ElDrawer :model-value="!!mail.selected" :title="mail.selected?.subject || '邮件详情'"
    size="min(520px, 100vw)" direction="rtl" destroy-on-close append-to-body
    @update:model-value="visible => { if (!visible) mail.closeDetail() }">
    <template v-if="mail.selected">
      <div class="detail-heading">
        <div>
          <div class="mail-sender">{{ mail.selected.name }} <span>{{ mail.selected.address }}</span></div>
          <div class="detail-meta">{{ beijingTime(mail.selected.received) }} 北京时间 · {{ mail.selected.read ? '已读' : '未读' }}</div>
        </div>
        <button type="button" class="btn-mint" :disabled="!mail.body || empty" @click="copyBody">复制正文</button>
      </div>
      <div v-if="mail.detailError" class="alert" role="alert">
        {{ mail.detailError.message }}
        <button class="btn-icon" @click="mail.openDetail(mail.selected)">重试</button>
      </div>
      <div v-else-if="!mail.body" class="loading-line" role="status">
        <span class="spinner"></span>{{ mail.detailWait ? '服务繁忙，等待约 ' + mail.detailWait + ' 秒后重试' : '正在读取正文…' }}
      </div>
      <template v-else>
        <div v-show="!empty" ref="content" class="mail-body" :class="{ plain: mail.body.format === 'text' }"></div>
        <p v-if="empty" class="empty-desc">没有可安全显示的正文。</p>
        <p v-if="mail.body.format === 'html'" class="config-hint">已过滤外部图片、链接跳转及活动内容。</p>
      </template>
    </template>
  </ElDrawer>
</template>
