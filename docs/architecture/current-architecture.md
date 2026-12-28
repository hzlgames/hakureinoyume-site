# 当前架构

## 技术栈

- Next.js App Router，源码入口在 `src/app`。
- React Client Component 承载首页交互、账号表单、后台表格、canvas 裁切和小宠物拖动。
- TypeScript 严格模式，路径解析使用 `moduleResolution: bundler`。
- 主题变量、公共布局和响应式样式在 `src/app/globals.css`，验证器专用样式在 `src/app/tools/2fa/two-factor.module.css`。
- 图标使用 `lucide-react`，图片使用 `next/image` 或静态 public 资源。
- Better Auth 提供账号、会话、邮箱验证、密码重置和管理员插件。
- Prisma 7 + PostgreSQL 存储用户、会话、账号、验证 token、管理员审计日志、网易云账号/网页歌单和 ZJU 工具数据。
- Nodemailer 负责认证邮件发送。
- 网易云播放器通过 `/api/music/*` 代理自托管 NeteaseCloudMusicApi Enhanced 或兼容服务，用户级网易云 cookie 加密入库。

## C4 视图

### Context

用户访问 `hakureinoyume.com`，Caddy 负责 HTTPS 入口和反向代理。Next.js 应用提供公开页面、账号页面、后台 API 和第三方数据代理 API。注册用户通过邮箱验证后登录，管理员通过 `/admin` 管理账号和站点背景。

### Container

- Web UI：`src/app/page.tsx` 渲染首页，实际交互在 `src/app/home-experience.tsx`。
- Auth UI：`/login`、`/register`、`/forgot-password`、`/reset-password` 处理账号登录、注册和密码重置。
- Admin UI：`src/app/admin/page.tsx` 管理当前账号信息、背景图预览/裁切/保存/重置、用户列表、角色、停用、会话撤销和密码重置。
- Tools UI 由 `/tools` 分发到 ZJU 合集和 2FA。ZJU 目录按学在浙大、智云课堂、教务与校园分组。每个工具都有独立地址和返回上级目录的入口。
- API Routes：`src/app/api/**/route.ts` 提供 Better Auth、后台用户管理、背景图、天气、节日日历、网易云音乐代理和 ZJU 工具接口。
- Data Layer：`prisma/schema.prisma` 定义 PostgreSQL schema，`src/lib/prisma.ts` 创建 Prisma client。
- Static Assets：`public/` 存放背景图、小宠物 spritesheet 和其他静态资源。
- Production Runtime：`next start` 运行动态 API，Caddy 代理到 `127.0.0.1:3000`。

### Component

- `src/app/_components/site-header.tsx` 提供导航、页面和工具搜索、主题及账号菜单。根布局在首次绘制前恢复主题，并提供跳过导航的链接。
- `src/app/tools/catalog.ts` 定义工具目录与快捷入口，`src/app/tools/_components.tsx` 提供通用标题、返回路径和分组。
- `src/app/tools/ZJU_tools/template.tsx` 在进入工具时先检查会话和 ZJU 账号，验证通过后再挂载工具及数据请求。API 仍独立检查会话、账号与资源归属。
- `src/app/_components/ui.tsx`：轻量 UI primitives，包括 `GlassPanel`、`DashboardCard`、`CardHeader`、`ProgressBar`。
- `src/app/_components/auth/auth-shell.tsx`：账号页面共享布局。
- `src/app/_components/interactive-mascot.tsx`：客户端小宠物组件，管理动画帧、拖动、悬停、点击、降级动效和视口约束。
- `src/app/_components/netease-player.tsx`：网易云播放器视图；`music/use-account.ts` 管理站内会话与二维码生命周期，`music/use-library.ts` 管理曲库请求与写入，`music/use-playback.ts` 连接独立的 `src/lib/music-playback.ts` 音频控制器。浏览列表与播放队列互不改写。
- `src/app/site-theme.ts` 提供站名与 `BackgroundResponse` 响应类型。主题选择与用户上传的首页图片独立生效。
- `src/lib/auth.ts`：Better Auth 配置，接入 Prisma adapter、邮箱密码登录、邮箱验证、密码重置和 admin 插件。
- `src/lib/auth-client.ts`：浏览器端 Better Auth client。
- `src/lib/admin.ts`：读取当前 session，提供 `requireAdmin()` 和 `auditAdminAction()`。
- `src/lib/email.ts`：通过 SMTP 发送验证和密码重置邮件。
- `src/lib/netease.ts`：网易云 API 调用、匿名 cookie 获取、用户级 cookie AES-256-GCM 加密存储、绑定站内用户/会话的二维码加密票据和登录态过期标记；`netease-protocol.ts` 集中处理上游状态、Cookie 与媒体 URL。
- `src/lib/zju/`：ZJU 服务层目录，`index.ts` 统一导出账号加密保存、`login-zju` 的 `COURSES`/`CLASSROOM`/`APILIB`/`ALT`/`ZDBK` 客户端封装，以及学在浙大、智云课堂、图书馆、WebPlus 和互动测验的数据读取与后端任务执行（资料下载、自动刷课、测验答案、课堂转录、通知存档）。
- `src/app/api/auth/[...all]/route.ts`：Better Auth 的 Next.js API handler。
- `src/app/api/admin/users/**`：管理员用户查询、角色切换、停用/恢复、会话撤销和密码重置。
- `src/app/api/background/route.ts`：读取、保存、删除管理员背景图，并记录审计日志。
- `src/app/api/weather/route.ts`：代理 Open-Meteo 当前天气。
- `src/app/api/calendar/route.ts`：聚合节假日来源并提供本地 fallback。
- `src/app/api/music/[...music]/route.ts`：代理网易云搜索、歌单、专辑、播放地址、歌词、二维码登录和用户网页歌单。
- `src/app/api/zju/**`：登录用户的 ZJU 账号、学在浙大课程/待办/成绩/资料/活动、智云课堂课程与录播、图书馆借阅与续借、互动测验和工具任务接口。账号接口只要求 Better Auth session；多数具体工具接口要求当前用户已有通过验证的 ZJU 账号，并按 `userId` 读取凭据或隔离任务。

### Deployment

生产环境由 `deploy/hakureinoyume-site.service` 定义 systemd 服务，在 `/home/ubuntu/hakureinoyume-site` 内执行 `npm run start`。`Caddyfile` 将主站请求反向代理到本机 3000 端口，并把 `www` 跳转到裸域名。`/LUMIEREdisplay/*` 由 Caddy 剥离前缀后转发至独立的 LUMIÈRE 虚仿服务（`/home/ubuntu/lumiere-virtual-lab`、`lumiere-virtual-lab.service`、本机 5180），不经过 Next.js。其页面、资源、AI 接口和 WebSocket 均在该前缀下，与主站 API 分开路由。

## 路由与接口

- `/`：首页，展示仪表盘式个人站。
- `/admin`：账号后台和背景图管理。
- `/login`：邮箱密码登录，支持重发验证邮件入口。
- `/register`：创建账号，注册后需要邮箱验证。
- `/forgot-password`：发起密码重置邮件。
- `/reset-password`：使用 token 设置新密码。
- `/tools`：工具箱入口页。
- `/tools/2fa` 支持访客在本机临时生成 TOTP，登录后可管理自己的验证器账号、查看密钥、批量导入及删除。
- `/tools/ZJU_tools` 提供公开工具目录。登录后可验证、更新或移除自己的 ZJU 账号及可选 Pintia Cookie，已验证时通过标题旁的账号设置进入表单。具体工具允许在目标页完成验证。
- `/tools/ZJU_tools/courses.zju`：学在浙大工具索引页，需要当前用户已有通过验证的 ZJU 账号。
- `/tools/ZJU_tools/courses.zju/todos`：待办中心，读取学在浙大与可选 Pintia 待办。
- `/tools/ZJU_tools/courses.zju/scores`：成绩查询，按课程读取作业和考试分数。
- `/tools/ZJU_tools/courses.zju/materials`：课程资料，按课程读取资料、选择文件、创建下载任务并管理任务产物。
- `/tools/ZJU_tools/courses.zju/autoplay`：自动刷课，按拟真倍速分段上报观看进度，自动完成视频/页面/资料活动，作为可取消的后端任务运行。
- `/tools/ZJU_tools/courses.zju/quiz`：测验答案，读取进行中的互动测验列表，并通过可取消的后端任务读取题目参考答案。
- `/tools/ZJU_tools/classroom.zju`：智云课堂录播，复制回放链接，或导出 PPT 截图与字幕的 Markdown 转录任务。
- `/tools/ZJU_tools/classroom.zju/live`：直播与回放播放器，复用账号门禁、页面组件和统一任务系统；`live.ts` 管理用户隔离的客户端，`live-core.ts` 负责目录、取流和每批最多四门课的直播检测。
- `/tools/ZJU_tools/lib.zju`：图书馆借阅，查询在借图书与到期状态并续借。
- `/tools/ZJU_tools/webplus.zju`：WebPlus 通知存档，保存通知页面 HTML 与全部附件并还原附件原名。
- `/api/auth/[...all]`：Better Auth 统一认证接口，支持登录、注册、登出、邮箱验证、密码重置等动作。
- `GET /api/admin/users`：管理员分页搜索用户并读取最近审计日志。
- `POST /api/admin/users/[userId]/role`：管理员修改用户角色，允许 `admin` 和 `user`。
- `POST /api/admin/users/[userId]/ban`：管理员停用或恢复用户；停用时撤销该用户现有会话。
- `DELETE /api/admin/users/[userId]/sessions`：管理员撤销用户全部会话。
- `POST /api/admin/users/[userId]/password`：管理员为用户重置密码。
- `GET /api/background` 返回 `custom` 元信息或空值。其 `src` 为 `/api/background?image=<mtime>`，服务端从固定路径读取 WebP，缺失时返回 404。
- `POST /api/background`：管理员上传 webp data URL，写入 `public/backgrounds/admin-background.webp`。
- `DELETE /api/background`：管理员删除自定义背景图。
- `GET /api/weather`：返回指定经纬度或默认上海位置的当前天气。
- `GET /api/calendar`：返回指定年份的节假日和纪念日数据。
- `/api/music/*`：网易云音乐代理，支持账号状态、二维码登录/登出、搜索、专辑歌曲、用户歌单、网页歌单增删排序、歌单歌曲、播放地址、收藏和歌词；公开访问使用匿名网易云 cookie，用户绑定网易云后使用加密保存的用户级 cookie。`GET /api/music/likes` 返回当前网易云账号已收藏的歌曲 ID；`song-url` 同时返回匹配歌曲的元数据、试听标记与地址有效期；二维码开始接口返回 `ticket`，检查接口必须同时提交 `key` 和 `ticket`。
- `GET /api/two-factor`：返回当前用户解密后的账号列表和服务器时间，供登录浏览器内存中的 OTPAuth 生成验证码；响应为 `private, no-store`。
- `POST /api/two-factor`：验证、加密并原子批量保存账号；HMAC 去重，按用户行锁限制最多 500 条。
- `PATCH /api/two-factor/[id]`：仅修改当前用户账号的名称和服务商（可清空），重新加密保存，保留密钥、算法、周期、位数与去重指纹。
- `DELETE /api/two-factor/[id]`：仅删除当前用户所属的账号，写请求校验 Origin。错误不回显密钥或底层存储详情。
- `GET|PUT|DELETE /api/zju/account`：读取、验证保存、删除当前登录用户的 ZJU 凭据。密码和 Pintia Cookie 只加密入库，不回传明文；更新已有账号时可不重传密码，也可清除已保存的 Pintia Cookie。
- `GET /api/zju/courses`：读取当前用户的学在浙大课程列表，要求已验证 ZJU 账号。
- `GET /api/zju/courses/todos`：读取可靠待办，合并学在浙大和可选 Pintia 待办，要求已验证 ZJU 账号。
- `GET /api/zju/courses/[courseId]/scores`：读取指定课程的作业和考试分数，要求已验证 ZJU 账号。
- `GET /api/zju/courses/[courseId]/materials`：读取指定课程的资料列表，要求已验证 ZJU 账号。
- `GET /api/zju/courses/[courseId]/activities`：读取指定课程可自动完成的活动（视频/页面/资料）及完成状态，供自动刷课挑选，要求已验证 ZJU 账号。
- `GET /api/zju/quiz/courses`：读取测验答案工具可选课程列表，包含所有学期和课程状态（含已结束课程），不依赖学期 `is_active` 标记；要求已验证 ZJU 账号，并使用当前用户的 `COURSES` 客户端。
- `GET /api/zju/quiz/courses/[courseId]/classrooms`：读取指定课程中进行中的互动列表，要求已验证 ZJU 账号，并使用当前用户的 `COURSES` 客户端。
- `GET /api/zju/quiz/classrooms/[classroomId]/answers`：读取指定互动的题目、选项和参考答案，要求已验证 ZJU 账号，并使用当前用户的 `COURSES` 客户端；页面读取答案时通过 `courses.zju/quiz` 任务运行。
- `GET /api/zju/classroom/courses`：读取智云课堂课程列表，要求已验证 ZJU 账号。
- `GET /api/zju/classroom/live?action=today|courses|lessons|streams`：使用当前用户的 `CLASSROOM` 客户端查询直播、课程、课节与播放画面。课程缓存 5 分钟，目录和今日直播缓存 1 分钟，`refresh=1` 绕过缓存；直播签名链接不缓存。回放链接经 `replay-playback.ts` 使用当前智云用户身份生成官方 `t` 播放鉴权参数，每次响应重新签名，目录缓存保留上游原数据。缓存按用户和凭据指纹隔离，客户端最多保留 50 个、单客户端目录最多 200 条。
- `POST /api/zju/jobs` 支持 `classroom.zju/live-scan`，刷新并检测我的课程直播；结果包含直播课节、检测失败课程和检测数量，可通过统一任务接口轮询及取消。
- `GET /api/zju/classroom/courses/[courseId]/videos`：读取指定智云课堂课程的录播列表与回放链接，要求已验证 ZJU 账号；回放 URL 按调用者自己的智云用户与租户身份即时添加 `t` 播放鉴权，保留上游 CDN 签名参数。
- `GET /api/zju/library/loans`：读取当前用户的图书馆在借图书与到期/可续借状态，要求已验证 ZJU 账号。
- `POST /api/zju/library/renew`：按条码续借选中的图书，要求已验证 ZJU 账号。
- `GET|POST /api/zju/jobs`：列出当前用户最近 ZJU 工具任务，或创建任务（课程资料下载 `courses.zju/materialDown`、自动刷课 `courses.zju/autoplay`、测验答案 `courses.zju/quiz`、课堂转录 `classroom.zju/transcript`、WebPlus 存档 `webplus.zju/archive`），要求已验证 ZJU 账号。API 输出会过滤内部工作目录和文件绝对路径。
- `GET|DELETE /api/zju/jobs/[jobId]`：读取或取消当前用户自己的任务，要求已验证 ZJU 账号；任务输出同样只暴露前端需要的文件名、大小等信息。
- `GET /api/zju/jobs/[jobId]/files/[fileName]`：下载当前用户任务生成的资料文件，要求已验证 ZJU 账号，只允许读取该任务工作目录内的文件。

## 数据与状态

- PostgreSQL 是账号、会话、审计日志、网易云播放器状态和 ZJU 工具状态的数据源。
- `TwoFactorAccount` 存储 AES-256-GCM 加密账号和用户内 HMAC 指纹；AAD 绑定用户及行 ID，删除用户时级联删除。迁移为 `0007_two_factor_accounts`，详见 ADR 0007。
- Prisma schema 位于 `prisma/schema.prisma`，生成客户端位于 `src/generated/prisma/`。
- 迁移位于 `prisma/migrations/`，当前包括认证初始化、网易云账号、网页歌单、歌单排序和 ZJU 工具表。
- 管理员自定义背景图以文件方式存储在 `public/backgrounds/admin-background.webp`。
- 背景图 API 使用文件 mtime 生成查询参数版本，避免浏览器长期缓存旧图。
- Better Auth 会话存储在数据库 `session` 表，并通过 Next.js cookie 维持浏览器登录态。
- 网易云 cookie 存储在 `NeteaseAccount`，使用 `NETEASE_COOKIE_SECRET` 加密，未设置时回退 `BETTER_AUTH_SECRET`；网页歌单存储在 `WebMusicPlaylist` 和 `WebMusicPlaylistSong`。
- ZJU 凭据存储在 `ZjuAccount`，学号明文用于识别，密码和 Pintia Cookie 使用 AES-256-GCM 加密，默认使用 `ZJU_ACCOUNT_SECRET`，未设置时回退 `BETTER_AUTH_SECRET`。保存时会用同一组学号密码尝试多个 `courses.zju` 请求，任意请求成功后更新 `lastValidatedAt`；用户删除或修改账号前，`lastValidatedAt` 作为已验证状态。
- ZJU 工具任务存储在 `ZjuToolJob`，记录输入、输出、日志、状态、退出码和用户专属工作目录。资料下载、课堂转录（Markdown 与 PPT 截图）和 WebPlus 存档（HTML 与附件）的产物默认写入 `.data/zju-tools/<userId>/<jobId>/`，可通过 `ZJU_TOOL_DATA_DIR` 覆盖根目录；测验答案任务也导出 HTML；自动刷课只产出日志与结构化输出。
- `ADMIN_EMAILS` 中的邮箱在用户创建前 hook 中自动获得 `admin` 角色。
- 全站主题使用 `localStorage` 中的 `hakurei-color-mode`，通过根节点 `data-theme` 切换。首页在图片解码成功后才应用自定义背景，离开页面时清理。

## 关键约束

- 认证、数据库、邮件、背景图保存和第三方 API 代理依赖 Node.js runtime，因此相关 API 声明 `runtime = "nodejs"` 和动态行为或 revalidate。
- 生产不能只使用静态导出；动态 API 需要 `next start`。
- 生产必须设置 `DATABASE_URL`、`BETTER_AUTH_SECRET`、`BETTER_AUTH_URL`、SMTP 配置、`AUTH_EMAIL_FROM` 和 `ADMIN_EMAILS`。
- 网易云播放器依赖兼容 NeteaseCloudMusicApi Enhanced 的服务；生产建议设置 `NETEASE_API_BASE_URL` 和 `NETEASE_COOKIE_SECRET`。
- ZJU 工具依赖 `login-zju` 包（`COURSES`/`CLASSROOM`/`APILIB`/`ALT`/`ZDBK` 客户端）和 Node.js runtime，并直连学在浙大、智云课堂、图书馆 aleph 与 WebPlus 站点。WebPlus 通知解析与正文提取使用 Cheerio，对齐上游 SaveDoc。生产建议设置 `ZJU_ACCOUNT_SECRET`，任务产物目录需要服务进程可写。
- 管理后台权限只认 session user 的 `role === "admin"`。
- 全局 CSS 体量较大，新增视觉能力前优先复用现有变量和 primitives。


## ZJU 上游对齐与文件生命周期（2026-09-13）

- `login-zju` 升级到 1.0.9；新增页面 `/tools/ZJU_tools/alt.zju`、`/tools/ZJU_tools/zdbk.zju`。
- `GET/POST /api/zju/evaluation`：列出当前用户待评课程、确认后创建评教任务。
- `GET/PUT/POST /api/zju/grades`：读取状态、保存监控设置、立即检查或测试通知。
- `GET/PUT /api/zju/courses/[courseId]/cache`：读取或初始化/导入当前用户的课程资料缓存。
- `ZjuToolState` 以 `(userId, key)` 隔离资料缓存、成绩基线/历史与监控配置；钉钉 Webhook/密钥沿用 AES-256-GCM 加密，不返回明文。带租约的数据库锁防止同用户并发检查或增量下载。
- `artifacts.ts` 统一 ZIP 生成与 47 小时有效期；`cleanup.ts` 删除到期目录和孤立目录。下载端点和序列化均检查过期，产物路径不向前端暴露。
- systemd 的独立清理/成绩监控定时器每分钟启动维护脚本；成绩检查根据用户时段和间隔决定是否执行。成绩通知全部成功后才更新基线，失败保留旧基线以便重试。
- 用户删除 ZJU 绑定时一并删除工具状态及监控配置；下载文件仍由统一清理处理。

## 智云共享直播字幕

直播页支持按实际课节共享教室音源识别、播放器字幕开关、刷新恢复与七天历史。`GET|POST /api/zju/classroom/live/subtitles` 提供已授权用户的增量字幕、窗口心跳与订阅，管理员可停止识别。独立后台进程通过 PostgreSQL 租约和代次协调，最多同时识别两节课；网页进程不运行 FFmpeg。数据模型、访问记录、下课转码过渡、预算和清理服务见 [共享字幕说明](../operations/zju-live-subtitles.md)。


## 回放共享转录

回放执行器在既有直播/回放共享并发限制内同时领取不同课节，每五段让出队列。分段状态区分 `prepared`、`submitting`、`submitted`、`rejected` 和 `succeeded`；`submissionHistory` 保留换 ID 的历史，未知云端提交通过服务器维护命令明确核对后恢复。第三方学校客户端日志用异步上下文隔离，不输出登录票据及原始请求地址。回放 ZIP 的有效期从打包完成起算，SRT/TXT 长期保存。

`ZjuReplayTranscript` 缓存每个实际课节的长期文本，`ZjuReplayTranscriptChunk` 持久记录标准版 ASR 的分段请求 ID，`ZjuToolJob.replayTranscriptId` 关联用户请求。`classroom-export.ts` 统一下载 PPT 并生成 Markdown / ZIP，火山选项只替换字幕来源并附 SRT/TXT。文本长期缓存与两天到期的文档压缩包分别处理；完成 ASR 后的未完成导出仍由课节租约领取，重启/打包失败不会重复调用 ASR。网页只创建、取消及授权下载；既有字幕 worker 同时处理直播与回放，共享 PostgreSQL 并发和预算锁。回放使用内存 WAV 小分段，已提交任务恢复时只查询原 ID，不保存媒体。下载重验学校课程权限，文本持久期独立于原工具产物清理。详见 [回放运维](../operations/zju-replay-transcripts.md)。
