// AI 问答的本地 mock
//
// 用途：VITE_USE_MOCK=true（默认）时，让问答页面在没有任何后端的情况下也能完整演示。
// 实现方式是「按关键词命中预设答案 + 逐字回放」，行为与真实 SSE 一致：
// 先出字、最后一次性给 sources，中途可被 AbortSignal 打断。
import { mockArticles } from './data.js'

function toSource(id, snippet) {
  const a = mockArticles.find((x) => x.id === id)
  return {
    articleId: id,
    title: a ? a.title : `文章 ${id}`,
    url: `/article/${id}`,
    snippet
  }
}

// 顺序即优先级：越具体的规则越靠前，兜底放最后
const PRESETS = [
  {
    keys: ['vue', '组合式', 'setup', 'vite', '前端', '工程化'],
    sourceIds: [1, 5],
    answer: `站内有两篇文章和这个问题相关。

**《Vue3 组合式 API 实战总结》** 讲的是用 \`setup\` 语法糖把同一业务逻辑的状态、计算属性和方法收在一起，避免选项式 API 把一件事拆散到 data、methods、computed 三处。文章还重点写了 \`ref\` 与 \`reactive\` 的选择，以及用 \`toRefs\` 解构时容易丢响应式这个坑。

**《前端工程化：Vite 与代理配置》** 从构建侧补充了开发服务器配置，包括把 \`/api\` 代理到后端、\`changeOrigin\` 的实际作用，以及生产构建的产物结构。

（《Vue3 组合式 API 实战总结》）`
  },
  {
    keys: ['spring', 'java', '多模块', '后端', 'jwt', 'maven', 'pom'],
    sourceIds: [2],
    answer: `站内讲后端的主要是 **《Spring Boot 多模块工程搭建》**。

文章按职责把工程拆成五个模块：common 放统一返回和异常，model 放实体与 VO，security 管 JWT 认证，core 是业务实现，admin 是接口层。重点讲了三个约束：

- 父 POM 用 \`dependencyManagement\` 统一管版本，子模块只写坐标不写版本
- 模块间只允许单向依赖，admin → core → security/model → common
- 启动类要放在能扫描到全部子包的父包里，否则 Bean 装配会静默失败

（《Spring Boot 多模块工程搭建》）`
  },
  {
    keys: ['刻意练习', '读书', '阅读', '书'],
    sourceIds: [3],
    answer: `站内有一篇读书笔记：**《读完〈刻意练习〉的一些想法》**。

核心观点是「有明确目标的专注练习 + 及时反馈」比单纯堆时长更有效。作者结合自己的学习经历，写了怎么把一个大目标拆成能立刻拿到反馈的小任务，以及为什么舒适区里的重复练习几乎不产生进步。

（《读完〈刻意练习〉的一些想法》）`
  },
  {
    keys: ['跑步', '作息', '睡眠', '生活', '运动'],
    sourceIds: [4],
    answer: `站内有一篇生活记录 **《本周跑步与作息记录》**。

写的是本周的跑量、入睡和起床时间，以及把晚间写代码的时间提前之后，第二天的状态变化。

（《本周跑步与作息记录》）`
  },
  {
    keys: ['博客', '写了什么', '有哪些', '主题', '内容', '分类'],
    sourceIds: [1, 2, 3],
    answer: `这个博客目前有 5 篇已发布文章，分成三个方向：

- **技术笔记**：Vue3 组合式 API 实战、Spring Boot 多模块搭建、Vite 与代理配置
- **读书思考**：《刻意练习》读书笔记
- **生活随笔**：跑步与作息记录

想深入哪一块可以直接问，比如「Vue3 那篇讲了什么」。

（《Vue3 组合式 API 实战总结》）`
  }
]

const FALLBACK = {
  sourceIds: [],
  answer: `站内文章里没有找到相关内容。

目前博客主要覆盖三类主题：前端与工程化、Java / Spring 后端、读书与生活记录。你可以换个说法再问，或者直接问「这个博客都写了什么」。`
}

function pickPreset(question) {
  const q = String(question || '').toLowerCase()
  return PRESETS.find((p) => p.keys.some((k) => q.includes(k.toLowerCase()))) || FALLBACK
}

/**
 * 模拟流式回答
 * 返回 Promise，正常结束时 resolve，被 abort 时 reject 一个 name=AbortError 的错误。
 */
export function mockAskStream({ question, signal, onToken, onSources, onDone }) {
  const preset = pickPreset(question)
  const sources = preset.sourceIds.map((id) => {
    const a = mockArticles.find((x) => x.id === id)
    return toSource(id, a ? a.summary : '')
  })

  return new Promise((resolve, reject) => {
    let cursor = 0
    let timer = null
    let settled = false

    const cleanup = () => {
      if (timer) clearTimeout(timer)
      timer = null
      if (signal) signal.removeEventListener('abort', onAbort)
    }

    function onAbort() {
      if (settled) return
      settled = true
      cleanup()
      const err = new Error('aborted')
      err.name = 'AbortError'
      reject(err)
    }

    if (signal) {
      if (signal.aborted) {
        onAbort()
        return
      }
      signal.addEventListener('abort', onAbort)
    }

    const tick = () => {
      if (settled) return
      if (cursor >= preset.answer.length) {
        settled = true
        cleanup()
        if (onSources) onSources(sources)
        if (onDone) onDone({ sources, sessionId: 'mock-session' })
        resolve()
        return
      }
      // 每次吐 1–2 个字，接近真实模型的节奏
      const step = 1 + Math.floor(Math.random() * 2)
      onToken(preset.answer.slice(cursor, cursor + step))
      cursor += step
      timer = setTimeout(tick, 24)
    }

    // 首字延迟：模拟检索 + 首 token 等待
    timer = setTimeout(tick, 320)
  })
}
