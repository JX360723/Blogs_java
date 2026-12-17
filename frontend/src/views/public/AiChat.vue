<template>
  <div class="page">
    <header class="site-header">
      <div class="header-inner">
        <div class="logo" @click="router.push('/')">个人知识博客</div>
        <nav class="nav">
          <el-button text @click="router.push('/')">文章列表</el-button>
          <el-button text @click="router.push('/about')">关于</el-button>
          <el-button text :disabled="!messages.length" @click="clearChat">清空对话</el-button>
        </nav>
      </div>
    </header>

    <main class="chat-main">
      <div ref="scrollRef" class="chat-scroll" @scroll="onScroll">
        <!-- 空状态：引导 + 示例问题 -->
        <div v-if="!messages.length" class="welcome">
          <div class="welcome-icon">
            <el-icon :size="26"><MagicStick /></el-icon>
          </div>
          <h1 class="welcome-title">博客 AI 助手</h1>
          <p class="welcome-sub">只依据站内已发布文章回答，每条回答都会标注出处</p>
          <div class="samples">
            <button v-for="s in samples" :key="s" class="sample" @click="useSample(s)">
              {{ s }}
            </button>
          </div>
        </div>

        <!-- 对话流 -->
        <div v-for="(m, i) in messages" :key="i" :class="['msg', m.role]">
          <div class="avatar">
            <el-icon v-if="m.role === 'assistant'" :size="16"><MagicStick /></el-icon>
            <span v-else>我</span>
          </div>
          <div class="bubble">
            <template v-if="m.role === 'assistant'">
              <div v-if="m.content" class="md-body" v-html="renderMarkdown(m.content)"></div>
              <div v-else-if="m.streaming" class="thinking">正在检索站内文章…</div>
              <span v-if="m.streaming && m.content" class="cursor"></span>

              <div v-if="m.sources && m.sources.length" class="sources">
                <div class="sources-label">参考文章</div>
                <div
                  v-for="s in m.sources"
                  :key="s.articleId"
                  class="source-item"
                  @click="goArticle(s.articleId)"
                >
                  <div class="source-title">{{ s.title }}</div>
                  <div v-if="s.snippet" class="source-snippet">{{ s.snippet }}</div>
                </div>
              </div>
            </template>
            <template v-else>{{ m.content }}</template>
          </div>
        </div>

        <el-alert
          v-if="errorMsg"
          class="err"
          :title="errorMsg"
          type="warning"
          :closable="false"
          show-icon
        />
      </div>

      <div class="composer-wrap">
        <div class="composer">
          <el-input
            v-model="input"
            type="textarea"
            resize="none"
            :autosize="{ minRows: 1, maxRows: 5 }"
            placeholder="问问这个博客里的内容，Enter 发送 / Shift+Enter 换行"
            @keydown.enter.exact="onEnter"
          />
          <el-button v-if="loading" class="send-btn" @click="stop">停止</el-button>
          <el-button
            v-else
            type="primary"
            class="send-btn"
            :disabled="!input.trim()"
            @click="send"
          >
            发送
          </el-button>
        </div>
        <div class="tip">AI 回答基于站内文章生成，可能不完整，请以原文为准</div>
      </div>
    </main>
  </div>
</template>

<script setup>
import { ref, reactive, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import { MagicStick } from '@element-plus/icons-vue'
import { askAiStream } from '../../api/ai'
import { renderMarkdown } from '../../utils/markdown'

const router = useRouter()

const scrollRef = ref(null)
const messages = ref([])
const input = ref('')
const loading = ref(false)
const errorMsg = ref('')

const samples = [
  '这个博客都写了什么？',
  'Vue3 组合式 API 有哪些实践要点？',
  'Spring Boot 多模块工程怎么划分模块？',
  '有哪些关于读书的文章？'
]

let controller = null
let sessionId = newSessionId()
// 用户往上翻看历史时不要强行拉到底
let autoScroll = true
let rafId = 0

function newSessionId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `s-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
}

async function send() {
  const question = input.value.trim()
  if (!question || loading.value) return

  errorMsg.value = ''
  input.value = ''
  autoScroll = true

  // 只带最近 3 轮，避免 prompt 无限膨胀（后端也会再截一次）
  const history = messages.value.slice(-6).map((m) => ({ role: m.role, content: m.content }))

  messages.value.push({ role: 'user', content: question })
  const idx = messages.value.length
  // 用 reactive 包一层：后面闭包里改的是代理对象，才能触发视图更新
  messages.value.push(reactive({ role: 'assistant', content: '', sources: [], streaming: true }))

  loading.value = true
  scrollToBottom()

  controller = new AbortController()
  try {
    await askAiStream({
      question,
      history,
      sessionId,
      signal: controller.signal,
      onToken: (token) => {
        const msg = messages.value[idx]
        if (!msg) return
        msg.content += token
        scrollToBottom()
      },
      onSources: (sources) => {
        const msg = messages.value[idx]
        if (msg) msg.sources = sources
      },
      onDone: () => {
        const msg = messages.value[idx]
        if (msg) msg.streaming = false
      }
    })
  } catch (e) {
    const msg = messages.value[idx]
    if (msg) msg.streaming = false

    if (e.name === 'AbortError') {
      // 主动停止：保留已生成内容，一个字都没有时给个提示
      if (msg && !msg.content) msg.content = '（已停止）'
    } else {
      errorMsg.value = e.message || 'AI 服务暂时不可用'
      // 一个字都没拿到，把空气泡删掉，避免页面留个空白框
      if (msg && !msg.content) messages.value.splice(idx, 1)
    }
  } finally {
    loading.value = false
    controller = null
    scrollToBottom()
  }
}

function stop() {
  if (controller) controller.abort()
}

function onEnter(e) {
  // 中文输入法选词时按 Enter 是上屏，不是发送
  if (e.isComposing) return
  e.preventDefault()
  send()
}

function useSample(text) {
  input.value = text
  send()
}

function goArticle(id) {
  if (id) router.push(`/article/${id}`)
}

async function clearChat() {
  try {
    await ElMessageBox.confirm('清空后当前对话不会保留，确定继续？', '清空对话', {
      type: 'warning',
      confirmButtonText: '清空',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  if (controller) controller.abort()
  messages.value = []
  errorMsg.value = ''
  sessionId = newSessionId()
  await nextTick()
  scrollToBottom()
}

function onScroll() {
  const el = scrollRef.value
  if (!el) return
  autoScroll = el.scrollHeight - el.scrollTop - el.clientHeight < 80
}

function scrollToBottom() {
  if (!autoScroll || rafId) return
  // 流式输出时 token 很密集，用 rAF 合并滚动，避免每帧多次 layout
  rafId = requestAnimationFrame(() => {
    rafId = 0
    const el = scrollRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}
</script>

<style scoped>
.page {
  height: 100vh;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.site-header {
  flex-shrink: 0;
  background: #fff;
  border-bottom: 1px solid #e4e7ed;
}
.header-inner {
  max-width: 860px;
  margin: 0 auto;
  padding: 14px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.logo {
  font-size: 20px;
  font-weight: 700;
  color: #409eff;
  cursor: pointer;
}

.chat-main {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 860px;
  margin: 0 auto;
}
.chat-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 28px 16px 8px;
}

/* ---------- 空状态 ---------- */
.welcome {
  max-width: 560px;
  margin: 6vh auto 0;
  text-align: center;
}
.welcome-icon {
  width: 56px;
  height: 56px;
  margin: 0 auto 18px;
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #409eff, #79bbff);
  color: #fff;
  box-shadow: 0 8px 20px rgba(64, 158, 255, 0.28);
}
.welcome-title {
  margin: 0 0 8px;
  font-size: 22px;
  color: #303133;
}
.welcome-sub {
  margin: 0 0 26px;
  font-size: 13px;
  color: #909399;
}
.samples {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sample {
  text-align: left;
  padding: 12px 14px;
  border: 1px solid #e4e7ed;
  border-radius: 10px;
  background: #fff;
  color: #606266;
  font-size: 13.5px;
  line-height: 1.5;
  cursor: pointer;
  transition: all 0.15s;
}
.sample:hover {
  border-color: #409eff;
  color: #409eff;
  background: #f2f8ff;
}

/* ---------- 消息 ---------- */
.msg {
  display: flex;
  gap: 10px;
  margin-bottom: 22px;
}
.msg.user {
  flex-direction: row-reverse;
}
.avatar {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
}
.msg.assistant .avatar {
  background: linear-gradient(135deg, #409eff, #79bbff);
  color: #fff;
}
.msg.user .avatar {
  background: #e4e7ed;
  color: #606266;
}
.bubble {
  max-width: 78%;
  padding: 12px 14px;
  border-radius: 12px;
  font-size: 14px;
  line-height: 1.75;
  word-break: break-word;
}
.msg.assistant .bubble {
  background: #fff;
  border: 1px solid #ebeef5;
  border-top-left-radius: 3px;
  color: #303133;
}
.msg.user .bubble {
  background: #409eff;
  color: #fff;
  border-top-right-radius: 3px;
  white-space: pre-wrap;
}
.thinking {
  color: #909399;
  font-size: 13px;
}

.cursor {
  display: inline-block;
  width: 7px;
  height: 15px;
  margin-left: 2px;
  vertical-align: -2px;
  background: #409eff;
  animation: blink 1s steps(2, start) infinite;
}
@keyframes blink {
  0%,
  50% {
    opacity: 1;
  }
  50.01%,
  100% {
    opacity: 0;
  }
}

/* ---------- 来源 ---------- */
.sources {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed #ebeef5;
}
.sources-label {
  font-size: 12px;
  color: #909399;
  margin-bottom: 8px;
}
.source-item {
  padding: 8px 10px;
  margin-bottom: 6px;
  border-radius: 8px;
  background: #f5f7fa;
  cursor: pointer;
  transition: background 0.15s;
}
.source-item:last-child {
  margin-bottom: 0;
}
.source-item:hover {
  background: #ecf5ff;
}
.source-title {
  font-size: 13px;
  font-weight: 500;
  color: #409eff;
}
.source-snippet {
  margin-top: 2px;
  font-size: 12px;
  color: #909399;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.err {
  margin-bottom: 16px;
}

/* ---------- 输入区 ---------- */
.composer-wrap {
  flex-shrink: 0;
  padding: 10px 16px 12px;
  background: #fff;
  border-top: 1px solid #ebeef5;
}
.composer {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}
.composer :deep(.el-textarea__inner) {
  border-radius: 10px;
  padding: 10px 12px;
  font-size: 14px;
  line-height: 1.6;
}
.send-btn {
  flex-shrink: 0;
  height: 40px;
}
.tip {
  margin-top: 6px;
  text-align: center;
  font-size: 11px;
  color: #c0c4cc;
}

/* ---------- Markdown 正文（v-html 内容需要 :deep） ---------- */
.md-body :deep(p) {
  margin: 0 0 10px;
}
.md-body :deep(p:last-child) {
  margin-bottom: 0;
}
.md-body :deep(h1),
.md-body :deep(h2),
.md-body :deep(h3) {
  margin: 14px 0 8px;
  font-size: 15px;
  line-height: 1.5;
}
.md-body :deep(ul),
.md-body :deep(ol) {
  margin: 8px 0;
  padding-left: 20px;
}
.md-body :deep(li) {
  margin: 4px 0;
}
.md-body :deep(code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: #f2f3f5;
  font-size: 13px;
}
.md-body :deep(pre) {
  margin: 10px 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: #f7f8fa;
  overflow-x: auto;
}
.md-body :deep(pre code) {
  padding: 0;
  background: none;
}
.md-body :deep(blockquote) {
  margin: 8px 0;
  padding: 2px 0 2px 10px;
  border-left: 3px solid #dcdfe6;
  color: #909399;
}
.md-body :deep(a) {
  color: #409eff;
}

@media (max-width: 600px) {
  .bubble {
    max-width: 85%;
  }
  .welcome {
    margin-top: 3vh;
  }
  .header-inner {
    padding: 12px 14px;
  }
}
</style>
