<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { ElDialog, ElInput, ElMessage, ElMessageBox, ElOption, ElSelect } from 'element-plus'
import { cacheEventKey, clientKey, configuredClientId, createAuth, redirectUri, validClientId } from './auth/microsoft'
import { counts, extractAddress, folders, maxCount, safeError, validCount, validEmail, type Folder, type Mailbox } from './mail/model'
import { useMailbox, type Query } from './mail/useMailbox'
import { copyText } from './clipboard'
import AddressInput from './components/AddressInput.vue'
import MailPanel from './components/MailPanel.vue'

const mail = useMailbox()
const clientId = ref('')
const draftId = ref('')
const configVisible = ref(false)
const initializing = ref(true)
const locked = computed(() => initializing.value || mail.busy)
const email = ref('')
const countMode = ref<number | 'custom'>(5)
const customCount = ref('10')
const folder = ref<Folder>('inbox')
const error = ref('')

watch(() => mail.active, account => {
  if (account) email.value = account.address
})

function openConfig() {
  draftId.value = clientId.value
  configVisible.value = true
}

async function setup(id: string) {
  initializing.value = true
  try {
    mail.connect(await createAuth(id))
    clientId.value = id
    error.value = ''
  } finally {
    initializing.value = false
  }
}

function syncTabs(event: StorageEvent) {
  if (event.key === cacheEventKey || event.key === clientKey || event.key === null) {
    location.reload()
  }
}

onMounted(async () => {
  window.addEventListener('storage', syncTabs)
  try {
    const id = configuredClientId()
    if (id) await setup(id)
  } catch {
    error.value = '初始化失败，请检查 Client ID，使用 localhost 或 HTTPS 并允许浏览器存储。'
  } finally {
    initializing.value = false
  }
})
onUnmounted(() => window.removeEventListener('storage', syncTabs))

async function confirmAction(text: string, button: string) {
  try {
    await ElMessageBox.confirm(text, button, { confirmButtonText: button, cancelButtonText: '取消' })
    return true
  } catch {
    return false
  }
}

async function saveConfig() {
  if (locked.value) return
  const next = draftId.value.trim().toLowerCase()
  if (!validClientId(next)) {
    ElMessage.warning('请填写有效的应用程序(客户端) ID。')
    return
  }
  if (clientId.value && next !== clientId.value && mail.accounts.length &&
      !await confirmAction('更换应用会清除原应用的本地授权，需要重新登录。', '更换应用')) return
  try {
    if (clientId.value && next !== clientId.value) await mail.clear()
    if (next !== clientId.value) await setup(next)
    localStorage.setItem(clientKey, next)
    configVisible.value = false
    ElMessage.success('Client ID 已保存至本地')
  } catch {
    ElMessage.error('保存失败，请检查浏览器存储权限并使用 localhost 或 HTTPS。')
  }
}

async function query(address: string, interactive = false, previous?: Query) {
  if (locked.value) return
  const target = extractAddress(address)
  if ((!target && !interactive) || (target && !validEmail(target))) {
    ElMessage.warning('请输入有效的 Hotmail、Outlook 或 Live 邮箱。')
    return
  }
  const count = countMode.value === 'custom' ? Number(customCount.value) : countMode.value
  const options = previous ?? { count, folder: folder.value }
  if (!validCount(options.count)) {
    ElMessage.warning('自定义数量须为 1 至 1000 的整数。')
    return
  }
  if (!clientId.value) {
    openConfig()
    return
  }
  error.value = ''
  email.value = target
  try {
    await mail.query(target, options, interactive)
  } catch (e) {
    const problem = safeError(e)
    error.value = problem.message
    if (problem.kind === 'config') openConfig()
  }
}

function login() {
  // 允许已选中账户时直接通过官方账户选择页添加另一个邮箱。
  const target = email.value === mail.active?.address ? '' : email.value
  void query(target, true)
}

async function clearAccounts(account?: Mailbox) {
  const action = account ? '解除绑定' : '清除缓存'
  const message = account ? '将清除此邮箱的本地授权。' : '将清除此应用的全部本地授权。'
  if (!await confirmAction(message + '此操作不会删除邮件或撤销微软端的同意。', action)) return
  try {
    await mail.clear(account?.id)
    if (!account || email.value === account.address) email.value = ''
    error.value = ''
    ElMessage.success(account ? '已解除绑定' : '已清除本地授权缓存')
  } catch (e) {
    ElMessage.error(safeError(e).message)
  }
}
</script>

<template>
    <div class="app-shell">
      <!-- Top Bar -->
      <header class="topbar">
        <div class="brand-group">
          <span class="brand-mark" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="5" width="18" height="14" rx="2"></rect>
              <polyline points="3 7 12 13 21 7"></polyline>
            </svg>
          </span>
          <span class="brand-title">Mailbox Query</span>
          <span class="status-readout">
            <span class="status-dot" :class="{ unconfigured: !clientId }"></span>
            {{ clientId ? 'CLIENT ID READY · MAIL.READ' : 'AWAITING CLIENT ID · MAIL.READ' }}
          </span>
        </div>

        <div class="topbar-actions">
          <button type="button" class="btn-ghost" :disabled="locked" @click="openConfig">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
            </svg>
            配置 Client ID
          </button>
        </div>
      </header>

      <section class="console-wrap" aria-label="邮箱查询条件">
        <div class="console-panel">
          <div class="console-grid">
            <AddressInput v-model="email" :disabled="locked" @submit="query(email)" />
            <div class="control-box">
              <div class="control-label">
                <span>获取数量</span>
                <span class="sub">{{ countMode === 'custom' ? '1 至 1000 条' : '默认最新 5 条' }}</span>
              </div>
              <div class="count-row">
                <ElSelect v-model="countMode" :disabled="locked" aria-label="获取数量">
                  <ElOption v-for="n in counts" :key="n" :label="'最新 ' + n + ' 条'" :value="n" />
                  <ElOption label="自定义" value="custom" />
                </ElSelect>
                <ElInput v-if="countMode === 'custom'" v-model="customCount" :disabled="locked"
                  type="number" min="1" :max="maxCount" step="1" inputmode="numeric" placeholder="数量"
                  class="custom-count" aria-label="自定义数量" @keyup.enter="query(email)" />
              </div>
            </div>
            <div class="control-box">
              <div class="control-label"><span>邮件类型</span><span class="sub">文件夹</span></div>
              <ElSelect v-model="folder" :disabled="locked" aria-label="邮件类型">
                <ElOption v-for="(label, key) in folders" :key="key" :label="label" :value="key" />
              </ElSelect>
            </div>
            <div class="console-submit">
              <button type="button" class="btn-primary-pill" :disabled="locked" @click="query(email)">
                <span v-if="locked || mail.loading" class="spinner"></span>
                <svg v-else width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="11" cy="11" r="7"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                查询邮件
              </button>
            </div>
          </div>
          <div v-if="error" class="alert" role="alert">{{ error }}</div>
        </div>
      </section>

      <!-- Main Split Workspace -->
      <main class="workspace">
        <!-- Left: Authorized Mailboxes -->
        <aside class="panel" aria-label="已授权邮箱列表">
          <div class="panel-header">
            <div class="panel-title-group">
              <h2 class="panel-title">已授权邮箱</h2>
              <span class="count-badge">{{ mail.accounts.length }}</span>
            </div>
            <button
              type="button"
              class="btn-danger-text"
              :disabled="locked || mail.accounts.length === 0"
              @click="clearAccounts()"
            >
              清除缓存
            </button>
          </div>

          <div class="panel-body">
            <div class="auth-actions">
              <button type="button" class="btn-mint" @click="login" :disabled="locked">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="3" width="8" height="8"></rect>
                  <rect x="13" y="3" width="8" height="8"></rect>
                  <rect x="3" y="13" width="8" height="8"></rect>
                  <rect x="13" y="13" width="8" height="8"></rect>
                </svg>
                Microsoft 官方授权登录
              </button>
            </div>

            <div v-if="mail.accounts.length === 0" class="empty-sidebar">
              <div class="empty-icon-tile" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                  <polyline points="9 12 11 14 15 10"></polyline>
                </svg>
              </div>
              <p class="empty-title">暂无已授权邮箱</p>
              <p class="empty-desc"><span>仅申请只读 Mail.Read 权限，</span><span>不保存账号密码</span></p>
            </div>

            <div v-for="account in mail.accounts" :key="account.id" class="account-item"
              :class="{ active: account.id === mail.active?.id }">
              <button class="account-email" :disabled="locked" :title="account.address"
                :aria-pressed="account.id === mail.active?.id" @click="query(account.address)">
                {{ account.address }}
              </button>
              <button class="btn-danger-text" :disabled="locked" @click="clearAccounts(account)">解绑</button>
            </div>
            <div class="sidebar-footer">
              <span class="scope-tag">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="5" y="11" width="14" height="10" rx="2"></rect>
                  <path d="M8 11V7a4 4 0 0 1 8 0v4"></path>
                </svg>
                OAuth 2.0 · Mail.Read
              </span>
              <span class="scope-tag">{{ clientId ? '已配置应用' : '未配置 Client ID' }}</span>
            </div>
          </div>
        </aside>

        <MailPanel :mail="mail" :client-id="clientId" :locked="locked" @configure="openConfig"
          @login="login" @renew="query(mail.active!.address, true, mail.applied)" />
      </main>
    </div>

    <ElDialog v-model="configVisible" title="配置 Microsoft 应用 Client ID" width="min(480px, 94vw)" align-center>
      <div class="config-field">
        <label for="client-id-input">应用程序 (客户端) ID / Client ID</label>
        <ElInput id="client-id-input" v-model="draftId" autocomplete="off" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          clearable @keyup.enter="saveConfig" />
        <p class="config-hint">
          请在 <a href="https://entra.microsoft.com/" target="_blank" rel="noopener noreferrer">Microsoft Entra 管理中心</a>
          注册支持个人账户的应用，添加 Microsoft Graph 的 Mail.Read 委托权限。只填写公开的 Client ID，切勿填写密钥。
        </p>
      </div>
      <div class="config-field">
        <label>重定向 URI（应用注册 → 身份验证 → 单页应用程序）</label>
        <div class="mono-box">
          <span>{{ redirectUri }}</span>
          <button type="button" class="btn-icon" @click="copyText(redirectUri, '重定向 URI 已复制')">复制</button>
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn-icon" @click="configVisible = false">取消</button>
        <button type="button" class="btn-primary-pill" :disabled="locked" @click="saveConfig">保存配置</button>
      </template>
    </ElDialog>
</template>
