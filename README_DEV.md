# 云端开发环境说明（README_DEV）

> 更新时间：2026-12-16
> 代码来源：https://github.com/JX360723/Blogs_java.git
> 当前状态：环境已搭好，后端 + 前端 + MySQL 全部跑通，可直接进入开发

## 1. 服务现状

| 服务 | 地址 | 状态 |
| --- | --- | --- |
| 后端 Spring Boot | http://localhost:8080 | ✅ 运行中，`/actuator/health` 返回 UP |
| 前端 Vite Dev | http://localhost:5173 | ✅ 运行中，`/api` 已代理到 8080 |
| MySQL 8.0 | 127.0.0.1:3306 / socket `/opt/mysql/run/mysqld.sock` | ✅ 运行中 |

默认管理员：`admin` / `<ADMIN_INIT_PASSWORD>`（由 `ADMIN_INIT_PASSWORD` 初始化）

## 2. 环境清单与路径

| 组件 | 版本 | 路径 |
| --- | --- | --- |
| JDK | Temurin 21.0.13.1 | `/opt/jdk21` |
| Maven | 3.9.16（mvnw 自动下载） | `/root/.m2/wrapper/dists/apache-maven-3.9.16` |
| Maven 本地仓库 | — | `/root/.m2/repository`（已配阿里云镜像 `/root/.m2/settings.xml`） |
| Node / npm | v22.23.2 / 10.9.8 | 系统自带 |
| MySQL | 8.0.46 | 数据目录 `/opt/mysql/data`，日志 `/opt/mysql/log/error.log` |
| 源码（主副本） | git 仓库 | `/Coze/Drive/Agent的新项目/Blogs_java` |
| 构建运行副本 | — | `/opt/work/Blogs_java` |

数据库连接：`blogs_db`，账号 `root` / `<DB_PASSWORD>`（仅本地开发用，已改为 `mysql_native_password` 兼容老驱动）。

## 3. 为什么有两份代码

项目目录 `/Coze/Drive/Agent的新项目/` 是云盘挂载，实测**写小文件约 0.6 秒/个**，`node_modules`、`target` 这类几万个小文件的目录放上去会让构建卡到不可用。

因此采用：

- **云盘项目目录**：源码、文档、脚本（协作与交付用，git 仓库在这里）
- **本地盘 `/opt/work/Blogs_java`**：实际编译、安装依赖、运行服务的地方

改完代码后执行同步脚本，把云盘源码刷到本地运行副本：

```bash
bash scripts/dev-sync.sh
```

## 4. 启动与停止

沙箱重启或进程退出后，按下面顺序拉起（当前均已运行）：

```bash
# 1. MySQL
/opt/mysql/start.sh

# 2. 后端（需要 JDK21 + 数据库环境变量）
/opt/work/Blogs_java/run-backend.sh

# 3. 前端
/opt/work/Blogs_java/run-frontend.sh
```

停止：

```bash
pkill -f blogs-admin-0.0.1-SNAPSHOT.jar
pkill -f "vite"
mysqladmin --socket=/opt/mysql/run/mysqld.sock -uroot -p"$DB_PASSWORD" shutdown
```

> 注意（重要）：
> 1. 直接 `nohup ... &` 启动的进程会随命令结束被沙箱回收，必须由 Agent 用后台任务方式执行。
> 2. 本沙箱的后台任务**单次最长约 20 分钟**，到点会被强制终止（报 `request timeout`），MySQL / 后端 / 前端会一起退出。这不是配置错误，是运行时限制。
> 3. 因此服务是"按需拉起"而非永久常驻：每次开始开发前先检查端口，没起来就让 Agent 重新执行上面三条命令，数据都在 `/opt/mysql/data`，不会丢。

## 5. 后端构建与运行参数

```bash
export JAVA_HOME=/opt/jdk21
export PATH=$JAVA_HOME/bin:$PATH
cd /opt/work/Blogs_java
./mvnw -DskipTests clean package
```

运行需要的环境变量（已固化在 `run-backend.sh`）：

| 变量 | 值 | 说明 |
| --- | --- | --- |
| `DB_USERNAME` | `root` | 数据库账号 |
| `DB_PASSWORD` | `<你的数据库密码>` | 数据库密码 |
| `JWT_SECRET` | 32 位以上随机串 | 不设置后端启动失败 |
| `ADMIN_INIT_PASSWORD` | `<你的管理员初始密码>` | 仅在 admin_user 表为空时创建 admin |
| `UPLOAD_DIR` | `/opt/work/Blogs_java/uploads` | 图片上传落盘目录 |

产物：`/opt/work/Blogs_java/blogs-admin/target/blogs-admin-0.0.1-SNAPSHOT.jar`

## 6. 前端

```bash
cd /opt/work/Blogs_java/frontend
npm install          # 已完成，83 个包
npm run dev          # http://localhost:5173
npm run build        # 已验证可成功产出 dist/
```

`frontend/.env.local`（已生成）：

```
VITE_API_BASE_URL=/api/v1
VITE_USE_MOCK=false
```

改成 `VITE_USE_MOCK=true` 可切回纯 mock 调试。

## 7. 已验证项（2026-12-16）

- [x] `mvn -DskipTests clean package` 五个模块 BUILD SUCCESS
- [x] `npm install` 完成、`npm run build` 成功
- [x] `GET /actuator/health` → `{"status":"UP"}`
- [x] `POST /api/v1/auth/login` 登录成功，返回 JWT
- [x] `POST /api/v1/admin/categories` 创建分类成功（id=1「技术笔记」）
- [x] `POST /api/v1/admin/articles` 创建并发布文章成功（id=1「第一篇测试文章」）
- [x] `GET /api/v1/articles` 公开列表返回该文章
- [x] 前端 5173 返回页面，`/api` 代理后端正常

> 库里现有 1 个分类 + 1 篇测试文章，是验证链路时写入的，可在后台删除。

## 8. 已知问题与注意事项

1. **云盘 IO 慢**：不要在项目目录里直接 `npm install` 或 `mvn package`，务必用 `/opt/work` 副本。
2. **沙箱进程不持久**：后台任务单次上限约 20 分钟，到点 MySQL / 后端 / 前端会一起被回收；下次开发前重新拉起即可，数据在 `/opt/mysql/data` 不会丢。
3. **MySQL 以 root 运行**：沙箱 overlay 文件系统不支持 chown，`mysql` 用户无法接管数据目录，故 `mysqld --user=root` 启动（仅开发环境）。
4. **仓库自带 `deploy/docker-compose.yml`**：本环境无 Docker，未使用；如需容器化部署请换带 Docker 的机器。
5. **JWT 密钥、数据库密码均为开发用弱值**：不要用于公网环境。

## 9. 项目结构速览

```
Blogs_java/
├── blogs-common      # 通用：Result 包络、异常、JWT 工具
├── blogs-model       # 实体 / DTO / VO
├── blogs-security    # Spring Security 配置与过滤器
├── blogs-core        # Mapper、Service 实现、管理员初始化
├── blogs-admin       # 启动模块 + Controller + application*.yml + db/schema.sql
├── frontend          # Vue3 + Vite + Element Plus + Pinia
├── deploy            # Docker Compose 部署（本环境未启用）
├── docs              # 项目计划、审计、已知问题、阶段文档
└── scripts           # 集成测试脚本
```

技术栈：Spring Boot 3.4.0 / Java 21 / MyBatis-Plus 3.5.9 / JWT / MySQL 8 / Vue 3.5 + Vite 5。
