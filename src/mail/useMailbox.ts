import { onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import type { MailAuth } from '../auth/microsoft'
import { createGraph, type Graph } from './graph'
import { MailError, safeError, type Body, type Folder, type Mailbox, type Message } from './model'

export interface Query {
  count: number
  folder: Folder
}

export function useMailbox() {
  let auth: MailAuth
  let graph: Graph
  const accounts = shallowRef<Mailbox[]>([])
  const active = shallowRef<Mailbox>()
  const messages = shallowRef<Message[]>([])
  const applied = shallowRef<Query>({ count: 5, folder: 'inbox' })
  const updated = ref<Date>()
  const error = shallowRef<MailError>()
  const busy = ref(false)
  const loading = ref(false)
  const throttled = ref(0)
  const autoRefresh = ref(false)
  const interval = ref(30)
  const selected = shallowRef<Message>()
  const body = shallowRef<Body>()
  const detailError = shallowRef<MailError>()
  const detailWait = ref(0)
  let timer: ReturnType<typeof setTimeout> | undefined
  let listRequest: AbortController | undefined
  let bodyRequest: AbortController | undefined
  let disposed = false

  function closeDetail() {
    bodyRequest?.abort()
    bodyRequest = undefined
    selected.value = undefined
    body.value = undefined
    detailError.value = undefined
    detailWait.value = 0
  }

  function reset() {
    clearTimeout(timer)
    listRequest?.abort()
    listRequest = undefined
    closeDetail()
    active.value = undefined
    messages.value = []
    updated.value = undefined
    error.value = undefined
    loading.value = false
    throttled.value = 0
  }

  function connect(service: MailAuth) {
    reset()
    auth = service
    graph = createGraph(service)
    accounts.value = auth.accounts()
  }

  function schedule() {
    clearTimeout(timer)
    if (!disposed && autoRefresh.value && active.value && !busy.value && !loading.value) {
      timer = setTimeout(refresh, interval.value * 1000)
    }
  }
  watch([autoRefresh, interval, busy], schedule, { flush: 'sync' })
  onScopeDispose(() => {
    disposed = true
    reset()
  })

  function expire(problem: MailError) {
    const current = active.value
    reset()
    active.value = current
    autoRefresh.value = false
    error.value = problem
  }

  async function refresh() {
    const current = active.value
    if (!current || loading.value || busy.value || disposed || error.value?.kind === 'reauth') return
    clearTimeout(timer)
    listRequest = new AbortController()
    const { signal } = listRequest
    loading.value = true
    error.value = undefined
    const { folder, count } = applied.value
    try {
      const result = await graph.list(folder, count, {
        accountId: current.id, signal,
        onWait: n => { if (!signal.aborted) throttled.value = n },
      })
      if (signal.aborted) return
      messages.value = result
      updated.value = new Date()
    } catch (e) {
      if (signal.aborted) return
      const problem = safeError(e)
      if (problem.kind === 'reauth' || problem.kind === 'config') expire(problem)
      else error.value = problem
    } finally {
      if (!signal.aborted) {
        loading.value = false
        throttled.value = 0
        listRequest = undefined
        schedule()
      }
    }
  }

  async function openDetail(message: Message) {
    if (!active.value || busy.value) return
    closeDetail()
    selected.value = message
    bodyRequest = new AbortController()
    const { signal } = bodyRequest
    try {
      const result = await graph.body(message.id, {
        accountId: active.value.id, signal,
        onWait: n => { if (!signal.aborted) detailWait.value = n },
      })
      if (!signal.aborted) body.value = result
    } catch (e) {
      if (signal.aborted) return
      const problem = safeError(e)
      if (problem.kind === 'reauth' || problem.kind === 'config') expire(problem)
      else detailError.value = problem
    }
  }

  // 登录期间保留点击查询时的条件，禁止旧请求在新邮箱下显示。
  async function query(address: string, query: Query, interactive = false) {
    if (busy.value || disposed) return
    const cached = accounts.value.find(a => a.address === address)
    const expired = active.value?.id === cached?.id && error.value?.kind === 'reauth'
    reset()
    applied.value = { ...query }
    if (cached && !interactive && !expired) {
      active.value = cached
    } else {
      busy.value = true
      try {
        const account = await auth.login(address || undefined, cached?.id)
        if (disposed) return
        accounts.value = auth.accounts()
        active.value = account
      } catch (e) {
        autoRefresh.value = false
        throw safeError(e)
      } finally {
        busy.value = false
      }
    }
    await refresh()
  }

  async function clear(id?: string) {
    if (busy.value) return
    busy.value = true
    if (!id || id === active.value?.id) {
      autoRefresh.value = false
      reset()
    }
    try {
      await auth.clear(id)
      accounts.value = auth.accounts()
      if (accounts.value.some(a => !id || a.id === id)) throw new Error()
    } catch {
      throw new MailError('本地授权缓存清理失败，请检查浏览器存储设置。', 'notice')
    } finally {
      busy.value = false
    }
  }

  return reactive({
    accounts, active, messages, applied, updated, error, busy, loading, throttled,
    selected, body, detailError, detailWait, autoRefresh, interval,
    connect, query, clear, refresh, openDetail, closeDetail,
  })
}

export type MailSession = ReturnType<typeof useMailbox>
