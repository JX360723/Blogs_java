// AI 问答接口封装
//
// 为什么不用 utils/request.js（axios）：
// 浏览器端 axios 基于 XHR，拿不到 response.body 的增量流，
// SSE 只能自己用原生 fetch + ReadableStream 读。非流式接口本可以复用 axios，
// 但为了 mock / 真实后端两条路径行为一致，这里统一用 fetch。
import { USE_MOCK } from '../mock'
import { mockAskStream } from '../mock/ai'

const BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1'

/**
 * 解析一条 SSE 事件块（两个空行之间的内容）
 * 形如：
 *   event: message
 *   data: {"content":"你","finish":false}
 */
function parseSseEvent(raw) {
  let event = 'message'
  const dataLines = []
  for (const line of raw.split('\n')) {
    if (line.startsWith('event:')) {
      event = line.slice(6).trim()
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trim())
    }
  }
  if (!dataLines.length) return null
  try {
    return { event, data: JSON.parse(dataLines.join('\n')) }
  } catch {
    // 半包或非 JSON 的注释行（如心跳 :ping），直接忽略
    return null
  }
}

/**
 * 流式问答
 *
 * @param {Object}   opts
 * @param {string}   opts.question  用户问题
 * @param {Array}    [opts.history] 历史对话 [{role:'user'|'assistant', content}]
 * @param {string}   [opts.sessionId]
 * @param {AbortSignal} [opts.signal] 用于「停止生成」
 * @param {Function} opts.onToken   收到一个增量片段
 * @param {Function} [opts.onSources] 收到来源列表（在 finish 时一次性给出）
 * @param {Function} [opts.onDone]  正常结束
 */
export async function askAiStream({ question, history = [], sessionId, signal, onToken, onSources, onDone }) {
  if (USE_MOCK) {
    return mockAskStream({ question, history, signal, onToken, onSources, onDone })
  }

  const resp = await fetch(`${BASE}/ai/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream'
    },
    body: JSON.stringify({ question, history, sessionId }),
    signal
  })

  if (!resp.ok) {
    throw new Error(httpErrorMessage(resp.status))
  }
  if (!resp.body) {
    throw new Error('当前浏览器不支持流式响应')
  }

  const reader = resp.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let finished = false

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      // 服务端可能用 CRLF，统一成 LF 再切分
      buffer = buffer.replace(/\r\n/g, '\n')

      let pos
      while ((pos = buffer.indexOf('\n\n')) >= 0) {
        const raw = buffer.slice(0, pos)
        buffer = buffer.slice(pos + 2)
        const evt = parseSseEvent(raw)
        if (!evt) continue

        if (evt.event === 'message') {
          const d = evt.data || {}
          if (d.content) onToken(d.content)
          if (d.finish) {
            finished = true
            if (Array.isArray(d.sources) && onSources) onSources(d.sources)
            if (onDone) onDone(d)
          }
        } else if (evt.event === 'error') {
          throw new Error((evt.data && evt.data.message) || 'AI 服务暂时不可用')
        }
      }
    }
  } finally {
    // 用户主动停止时释放连接，避免半开的流挂着
    try {
      reader.releaseLock()
    } catch {
      /* 已经关闭，忽略 */
    }
  }

  // 服务端没发 finish 就断流（网关超时等），当作正常结束但标记未完成
  if (!finished && onDone) onDone({ interrupted: true })
}

/** 非流式问答：作为流式不可用时的兜底，当前页面暂未使用 */
export async function askAi({ question, history = [], sessionId }) {
  const resp = await fetch(`${BASE}/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history, sessionId })
  })
  if (!resp.ok) throw new Error(httpErrorMessage(resp.status))
  const body = await resp.json()
  if (body && body.code !== 200) {
    throw new Error(body.message || 'AI 服务暂时不可用')
  }
  return body.data
}

function httpErrorMessage(status) {
  if (status === 429) return '提问太频繁了，歇一会儿再试'
  if (status === 503) return 'AI 问答暂未开放，或知识库正在构建中'
  if (status === 502) return 'AI 服务暂时不可用，请稍后再试'
  if (status === 401) return '登录已失效，请重新登录'
  return `请求失败（${status}）`
}
