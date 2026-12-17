# 前端完成情况报告

> 日期：2026-12-17
> 范围：`frontend/`（Vue 3.5 + Vite 5 + Element Plus 2.8 + Pinia + vue-router 4，无 TypeScript）
> 本次增量：AI 问答页面（`/ai`）
> 结论：**AI 问答页面已实现并通过生产构建，mock 模式下可完整演示；真实后端接口尚未实现，联调待后端 `blogs-ai` 模块就绪。**

---

## 1. 状态速览

| 模块 | 状态 | 说明 |
| --- | --- | --- |
| 访客端 · 文章列表 `/` | ✅ 完成 | 分页、分类/标签筛选、搜索、空态、加载态 |
| 访客端 · 文章详情 `/article/:id` | ✅ 完成 | Markdown 渲染、标签、浏览数、上下篇 |
| 访客端 · 关于 `/about` | ✅ 完成 | 站点介绍、技术栈、联系方式 |
| 访客端 · **AI 问答 `/ai`** | 🟡 **本次新增，已构建通过** | 流式问答 UI 完整；当前走本地 mock，未接真实后端 |
| 登录 `/login` | ✅ 完成 | 用户名/密码、错误提示、登录后跳转 |
| 管理端 · 文章管理 `/admin/articles` | ✅ 完成 | 新建/编辑/删除、封面 URL 或上传、Markdown 编辑、文档导入 |
| 管理端 · 分类管理 `/admin/categories` | ✅ 完成 | 树形分类增删改 |
| 管理端 · 标签管理 `/admin/tags` | ✅ 完成 | 标签增删改 |
| 404 | ✅ 完成 | — |
| 全局 · 请求封装 / 鉴权 | ✅ 完成 | axios 实例、Bearer 注入、Result 解包、401 跳登录 |
| 全局 · mock 体系 | ✅ 完成 | `VITE_USE_MOCK` 默认 `true`，无 `.env.local` 时自动走 mock |

本次**未改动**管理端、登录、文章列表/详情的业务逻辑，只在导航栏各加了一个「AI 问答」入口。

---

## 2. 路由总览

| 路径 | 名称 | 组件 | 鉴权 |
| --- | --- | --- | --- |
| `/` | ArticleList | `views/public/ArticleList.vue` | 公开 |
| `/article/:id` | ArticleDetail | `views/public/ArticleDetail.vue` | 公开 |
| `/about` | About | `views/public/About.vue` | 公开 |
| `/ai` | AiChat | `views/public/AiChat.vue` | **公开（本次新增）** |
| `/login` | Login | `views/auth/Login.vue` | 公开 |
| `/admin` → `/admin/articles` | AdminArticleList | `views/admin/ArticleManage.vue` | 需登录 |
| `/admin/categories` | AdminCategoryList | `views/admin/CategoryManage.vue` | 需登录 |
| `/admin/tags` | AdminTagList | `views/admin/TagManage.vue` | 需登录 |
| `/:pathMatch(.*)*` | NotFound | `views/public/NotFound.vue` | 公开 |

---

## 3. 本次新增：AI 问答页面

### 3.1 新增文件

| 文件 | 行数 | 职责 |
| --- | --- | --- |
| `src/api/ai.js` | 139 | AI 接口封装：SSE 流式读取、非流式兜底、HTTP 错误码中文映射 |
| `src/mock/ai.js` | 148 | 本地 mock：按关键词命中预设答案，逐字回放模拟流式 |
| `src/views/public/AiChat.vue` | 547 | 问答页面：欢迎态、消息流、来源卡片、输入区、停止生成 |

### 3.2 改动文件

| 文件 | 改动 |
| --- | --- |
| `src/router/index.js` | 新增 `/ai` 路由（懒加载） |
| `src/views/public/ArticleList.vue` | 导航栏加「AI 问答」 |
| `src/views/public/ArticleDetail.vue` | 导航栏加「AI 问答」 |
| `src/views/public/About.vue` | 导航栏加「AI 问答」 |

均为 1–5 行的最小侵入式改动，无现有逻辑变更。

### 3.3 页面结构

```
┌─ header（logo + 文章列表 / 关于 / 清空对话）
├─ chat-scroll（100dvh 布局中的弹性滚动区）
│   ├─ 空状态：图标 + 标题 + 副标题 + 4 个示例问题
│   ├─ 消息流：user 右对齐蓝底 / assistant 左对齐白底 + 图标
│   │   ├─ thinking 态「正在检索站内文章…」
│   │   ├─ Markdown 正文 + 流式光标
│   │   └─ 来源卡片（可点击跳 /article/:id）
│   └─ 错误 el-alert
└─ composer（固定底部：textarea + 发送/停止 + 提示语）
```

### 3.4 关键实现点

| 点 | 做法 | 原因 |
| --- | --- | --- |
| 流式读取 | 原生 `fetch` + `response.body.getReader()` + `TextDecoder(stream:true)` | axios 基于 XHR，拿不到增量 body，SSE 必须自己读流 |
| SSE 解析 | 按 `\n\n` 切块，`\r\n` 归一为 `\n`，解析 `event:` / `data:` | 兼容网关改写换行；半包与心跳注释行直接忽略 |
| 事件协议 | `event: message` → `{content, finish, sessionId, sources}`；`event: error` → 抛错 | 与 `docs/API_SPEC.md` 及后端施工提示词一致 |
| 停止生成 | `AbortController` → `signal` 透传到 fetch 与 mock | 保留已生成内容；一个字都没拿到时提示「（已停止）」 |
| 断流兜底 | 未收到 `finish` 就结束，仍调 `onDone({interrupted:true})` | 网关超时/后端异常时界面不留死循环 |
| 响应式 | 流式消息用 `reactive()` 包裹后 push | 闭包持有的是代理对象，直接改原始对象不会触发视图更新 |
| 滚动 | `requestAnimationFrame` 合并 + `autoScroll` 阈值 80px | token 密集时避免每帧多次 layout；用户上翻查看历史时不强行拉回底部 |
| 输入法 | `keydown` 判断 `e.isComposing` | 中文输入法选词按 Enter 不应发送 |
| 上下文 | 只带最近 3 轮（`slice(-6)`） | 避免 prompt 无限膨胀，后端还会再截一次 |
| 清空对话 | `ElMessageBox.confirm` + abort + 重置 sessionId | 防止误触丢上下文 |

### 3.5 mock 行为

无 `.env.local` 时 `VITE_USE_MOCK` 默认 `true`，`askAiStream` 直接转 `mockAskStream`，不发任何网络请求。

按关键词命中 5 组预设答案，全部引用 `mock/data.js` 中 5 篇真实 mock 文章的标题与 id：

| 关键词 | 命中预设 | 引用来源 |
| --- | --- | --- |
| 博客 / 写了什么 / 有哪些 / 主题 / 分类 | 站点总览 | 文章 1、2、3 |
| vue / 组合式 / setup / vite / 前端 / 工程化 | 前端与工程化 | 文章 1、5 |
| spring / java / 多模块 / 后端 / jwt / maven / pom | 后端工程 | 文章 2 |
| 刻意练习 / 读书 / 阅读 / 书 | 读书笔记 | 文章 3 |
| 跑步 / 作息 / 睡眠 / 生活 / 运动 | 生活记录 | 文章 4 |
| 都不命中 | 兜底：「站内文章里没有找到相关内容」+ 说明覆盖主题 | 无 |

节奏模拟真实流式：首字延迟 320ms，之后每 24ms 吐 1–2 个字，结束时一次性给 `sources`。

---

## 4. 验证情况

### 4.1 生产构建

```
✓ built in 8.80s
dist/assets/AiChat-*.js            8.81 kB │ gzip: 5.64 kB
dist/assets/ArticleList-*.js       3.97 kB │ gzip: 1.99 kB
dist/assets/index-*.js         1,216.35 kB │ gzip: 391.45 kB
```

- 所有路由懒加载正常拆包，`AiChat` 独立 chunk 8.81 kB，未影响首屏
- 唯一警告：主 chunk 1.22 MB（Element Plus 全量引入所致，**本次改动前就存在**，与 AI 页面无关）

### 4.2 mock 逻辑实测

直接调用 `src/mock/ai.js` 的 `mockAskStream` 跑通 5 个问题 + 中断：

| 问题 | 输出字数 | 耗时 | 来源 |
| --- | --- | --- | --- |
| 这个博客都写了什么？ | 175 | 3.17s | 1、2、3 |
| Vue3 组合式 API 有哪些实践要点？ | 293 | 5.11s | 1、5 |
| Spring Boot 多模块工程怎么划分模块？ | 298 | 4.98s | 2 |
| 有什么关于读书的文章 | 143 | 2.74s | 3 |
| 今天天气怎么样 | 88 | 1.77s | 无（兜底话术） |
| 500ms 时 abort | 中断前已输出 12 字 | — | 正确抛 `AbortError` |

### 4.3 未验证项

- **浏览器端视觉与交互未做截图验收**：当前云端执行环境无浏览器设备（`device_type=vefaas`），无法截图或录制。已通过的是编译期检查 + mock 模块的逻辑验证，不等于像素级/交互级验收。
- 真实 SSE 链路未验证：后端 `blogs-ai` 模块尚未实现，`/api/v1/ai/chat/stream` 目前不存在。

---

## 5. 与后端契约的对齐与偏差

| 项 | 后端文档约定 | 前端当前实现 | 状态 |
| --- | --- | --- | --- |
| 流式接口 | `POST /api/v1/ai/chat/stream` | 同 | ✅ 对齐 |
| 事件格式 | `event: message` + `{content, finish, sessionId}` | 同，额外读 `sources` | ✅ 向后兼容（无 `sources` 时来源区不渲染） |
| 非流式接口 | `POST /api/v1/ai/chat` | 已封装 `askAi`，页面未用 | 🟡 预留 |
| 会话列表 | `GET /api/v1/ai/sessions` 等 2 个 | **未实现** | ⚠️ 本期不做（多轮靠前端本地 history 传递） |
| **鉴权** | `docs/API_SPEC.md` 标注「需登录」 | 页面为公开路由，**不发送 token** | ⚠️ **需确认**：若后端最终要求登录，前端需在请求头补 `Authorization`，或给 `/ai` 加路由守卫 |
| 限流 | 未约定 | 429 → 「提问太频繁了，歇一会儿再试」 | 🟡 待后端确定阈值 |

> 后端施工提示词（`docs/WORKBUDDY_PROMPT_AI_QA_LANGCHAIN4J.md`）中已把 AI 接口定为「匿名 + IP 限流」，与 `API_SPEC.md` 的「需登录」存在偏差，属于有意决策。**这一条需要在后端落地时最终确认**，前端按匿名实现，改动成本约 3 行。

---

## 6. 待办

| 优先级 | 事项 | 前置 |
| --- | --- | --- |
| P0 | 后端 `blogs-ai` 模块实现，产出真实 `/api/v1/ai/chat/stream` | 按施工提示词施工 |
| P0 | 建 `.env.local`（`VITE_USE_MOCK=false`）跑一次真实流式联调 | 后端就绪 |
| P1 | 确认 AI 接口鉴权口径，必要时前端补 token | 后端决策 |
| P2 | 文章详情页加「就本文提问」（需后端支持 `articleId` 过滤） | 后端扩展 |
| P2 | AI 对话历史持久化（`/ai/sessions`） | 后端扩展 |
| P2 | 主 chunk 体积优化（Element Plus 按需引入） | 独立优化项 |

---

## 7. 运行方式

### 方式一：mock 演示（当前默认，零依赖）

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173/ai
```

无需后端、无需 `.env.local`，问答页可完整演示（含流式打字、来源卡片、停止生成）。

### 方式二：连真实后端

```bash
cd frontend
cp .env.local.example .env.local   # 内含 VITE_USE_MOCK=false
npm run dev
```

dev 经 vite proxy 把 `/api` 转发到 `http://localhost:8080`（见 `vite.config.js`）。

### 方式三：生产构建

```bash
cd frontend
npm run build        # 产物在 dist/
npm run preview
```

---

## 8. 前端文件清单（27 个源文件，4362 行）

```
src/
├── api/            ai.js(139) articles.js auth.js categories.js files.js tags.js
├── mock/           ai.js(148) data.js index.js(360)
├── utils/          datetime.js docImport.js(373) markdown.js request.js
├── stores/         auth.js
├── router/         index.js(86)
├── layouts/        AdminLayout.vue
├── views/
│   ├── public/     AiChat.vue(547) ArticleList.vue(273) ArticleDetail.vue(186) About.vue(179) NotFound.vue
│   ├── admin/      ArticleManage.vue(837) CategoryManage.vue(269) TagManage.vue(159)
│   └── auth/       Login.vue
├── App.vue
└── main.js
```

其中本次新增 3 个文件共 834 行；改动 4 个文件共 8 行（1 个路由块 + 3 处导航按钮）。

---

## 附：一句话总结

AI 问答的前端部分已经是一个能跑、能演示、能等后端的完整页面：接口层按 SSE 协议写好了、mock 层让它在没有后端时也不空转、页面层把流式输出该有的细节（打字、光标、停止、来源、断流兜底、输入法）都覆盖了。剩下的是等后端把 `/api/v1/ai/chat/stream` 吐出来，然后把 `.env.local` 一建就能联调。
