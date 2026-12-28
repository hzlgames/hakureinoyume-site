# 开发与部署

## 本地命令

- `npm run dev`：启动本地开发服务器。
- `npm run lint`：运行 ESLint，当前配置要求 0 warning。
- `npm run build`：构建 Next.js 应用。
- `npm run start`：以生产模式启动 Next.js server。
- `npm run deploy`：执行 `scripts/deploy.sh`，默认依次运行 `npm ci`、lint、Prisma 迁移、构建、systemd 重启和健康检查。

Prisma 相关命令通过 `npx prisma ...` 执行。当前仓库没有单独 npm script。

部署脚本可用环境变量调整：`SERVICE_NAME`、`HEALTH_URL`、`HEALTH_RETRIES`、`HEALTH_DELAY_SECONDS`，以及 `SKIP_LINT=1`、`SKIP_MIGRATE=1`、`SKIP_RESTART=1`、`SKIP_HEALTHCHECK=1`。

## 环境变量

- `DATABASE_URL`：PostgreSQL 连接串，Prisma 和 Better Auth 必需。
- `BETTER_AUTH_SECRET`：Better Auth 签名密钥，生产必须使用长随机值。
- `BETTER_AUTH_URL`：站点基础 URL，生产为 `https://hakureinoyume.com`。
- `SMTP_HOST`、`SMTP_PORT`、`SMTP_SECURE`、`SMTP_USER`、`SMTP_PASS`：验证邮件和密码重置邮件的 SMTP 配置。
- `AUTH_EMAIL_FROM`：认证邮件发件人。
- `ADMIN_EMAILS`：逗号分隔的管理员邮箱。新用户创建时命中该列表会获得 `admin` 角色。
- `NETEASE_API_BASE_URL`：网易云音乐 API 服务地址，默认开发值为 `http://localhost:3010`。生产应指向自托管 NeteaseCloudMusicApi Enhanced 或兼容服务，不建议把真实账号 cookie 发给公开演示站。
- `NETEASE_COOKIE_SECRET`：网易云 cookie 入库加密密钥。未设置时回退使用 `BETTER_AUTH_SECRET`。
- `ZJU_ACCOUNT_SECRET`：ZJU 密码和 Pintia Cookie 入库加密密钥。未设置时回退使用 `BETTER_AUTH_SECRET`。
- `ZJU_TOOL_DATA_DIR`：ZJU 工具任务产物根目录。未设置时默认使用仓库内 `.data/zju-tools/`，生产需要保证服务用户可写并纳入磁盘容量管理。
- `NODE_ENV=production`：生产服务使用。
- `PORT=3000`：systemd 服务中声明的端口。

生产服务从 `/etc/hakureinoyume-site.env` 加载环境变量。`.env.example` 记录了当前必需变量。

## 数据库与迁移

Prisma 配置在 `prisma.config.ts`，schema 在 `prisma/schema.prisma`，迁移在 `prisma/migrations/`。

部署前需要：

1. 配置 `DATABASE_URL`。
2. 对目标 PostgreSQL 执行迁移。
3. 确认生成的 Prisma client 与 schema 对齐。

常用命令：

- `npx prisma migrate deploy`：在生产或类生产环境应用已提交迁移。
- `npx prisma generate`：按 schema 生成 Prisma client。

## 生产运行

`deploy/hakureinoyume-site.service` 定义 systemd 服务：

- 工作目录：`/home/ubuntu/hakureinoyume-site`
- 启动命令：`/usr/local/bin/npm run start`
- 重启策略：失败后 5 秒重启
- 端口：3000

`Caddyfile` 定义公开入口：

- `hakureinoyume.com/LUMIEREdisplay` 跳转到带末尾斜杠的地址；`/LUMIEREdisplay/*` 剥离前缀后反向代理到独立 LUMIÈRE 服务 `127.0.0.1:5180`
- 其他请求反向代理到主站 `127.0.0.1:3000`
- 启用 zstd/gzip
- 设置基础安全响应头
- `www.hakureinoyume.com` 永久跳转到裸域名

LUMIÈRE 仓库位于 `/home/ubuntu/lumiere-virtual-lab`，由 `lumiere-virtual-lab.service` 独立运行，私有环境文件为 `/etc/lumiere-virtual-lab.env`（root 所有、0600）。前缀 `PUBLIC_BASE_PATH=/LUMIEREdisplay` 必须同时用于该项目的构建和运行时；来源为 `PUBLIC_ORIGINS=https://hakureinoyume.com`。其 AI Key 不与主站共享、不写入仓库。部署与更新步骤见该仓库 `docs/服务器部署.md`。主站部署不需要重建或重启该服务；维护 Caddy 时保留此分流规则，先验证配置再重载。

## 动态 API 约束

认证、账号后台、背景管理、天气、日历代理和网易云音乐代理依赖 Next.js 动态 API、Node.js runtime、数据库、SMTP、外部 API 或文件系统能力。生产需要运行 `next start`，不能只依赖静态 `out/` 目录。

网易云播放器需要额外运行兼容 NeteaseCloudMusicApi Enhanced 的服务。本站只保存加密后的用户级网易云 cookie；当上游返回登录失效时，`/api/music/*` 会标记该用户的网易云登录态过期并提示重新扫码。

ZJU 工具直接在 Next.js Node runtime 内调用 `login-zju` 的 `COURSES`/`CLASSROOM`/`APILIB`/`ALT`/`ZDBK` 客户端、Pintia 和 WebPlus，覆盖学在浙大、智云课堂、图书馆和 WebPlus。本站只保存加密后的用户级 ZJU 密码和可选 Pintia Cookie；资料下载、自动刷课、测验答案、课堂转录和 WebPlus 存档任务会写入 `ZjuToolJob`，其中有文件产物的任务使用用户专属工作目录。生产环境需要执行迁移 `0005_zju_tools`，并确认 `ZJU_TOOL_DATA_DIR` 或默认 `.data/zju-tools/` 对服务进程可写。

`out/` 是生成产物，已在 ESLint 和 Git 忽略配置中排除。维护文档时不要把 `out/` 当作源码事实来源。

## 故障排查

- 注册或登录失败：检查 `DATABASE_URL`、Better Auth 环境变量和数据库迁移是否完成。
- 验证邮件或密码重置失败：检查 SMTP 变量和服务器出站邮件能力。
- 管理员无法进入 `/admin`：确认当前用户邮箱在 `ADMIN_EMAILS` 中，或数据库 `User.role` 已设为 `admin`。
- 登录后保存背景失败：检查 session 是否过期、用户是否为 admin、请求是否命中 `/api/background`，确认服务进程对 `public/backgrounds` 有写权限。
- 保存后首页仍显示预设时，先读取 `GET /api/background`，确认 `custom.src` 的 `?image=<mtime>` 已变化，再检查该地址是否返回可解码的 WebP。运行时文件 `public/backgrounds/admin-background.webp` 不入 Git，发布时需保留。
- 生产 API 404 或不可用：确认服务不是静态文件托管，必须是 `npm run start` 后由 Caddy 代理。
- ZJU 工具提示未保存账号：确认用户已登录本站并在 `/tools/ZJU_tools` 保存过学号和密码。保存账号会即时验证学在浙大登录，失败时检查账号密码、ZJU 登录状态和 `login-zju` 是否仍兼容当前登录流程。
- ZJU 工具任务失败：检查 ZJU 凭据是否有效、服务进程是否能写入 `ZJU_TOOL_DATA_DIR`，以及任务日志中的 HTTP 状态；自动刷课只产出日志与统计概览，不写下载文件。
- 样式异常优先检查 `src/app/globals.css` 中变量、`data-theme` 分支和响应式断点。检查首页自定义背景时确认图片解码成功、`body` 已设置 `--home-image`。


## ZJU 定时维护

火山回放转录的 PPT / Markdown / ZIP 从打包完成时间起保留 47 小时；其他工具按创建时间计算。清理保护进行中的导出并保留长期字幕下载描述。回放的未知提交恢复、分段状态和并发轮转见 [回放运维](zju-replay-transcripts.md)。

- 迁移 `0006_zju_tool_state` 保存用户级增量缓存、成绩和监控设置。
- `zju-artifact-cleanup.timer` 每分钟执行 `scripts/zju-maintenance.ts --cleanup-only`，独立于网页访问和成绩请求。任务文件从创建起 47 小时到期，在两天上限前留出余量。原文件与 ZIP 一起删除，成绩基线和资料缓存元数据不属于下载文件，不按两天清理。
- `zju-grade-monitor.timer` 每分钟检查启用监控的用户；使用北京时间，默认 08:00–24:00、间隔 3600 秒，最短可设 60 秒。不在部署时自动启用任何用户监控或发送测试通知。
- 两项 service 均使用现有 `/etc/hakureinoyume-site.env`，无需新建全局钉钉配置。钉钉设置由用户在网页保存并加密入库。
- 部署脚本在构建成功后安装并启用两个 timer。排障：`systemctl status zju-artifact-cleanup.timer zju-grade-monitor.timer`；清理失败查看对应 service 日志。成绩检查错误也在用户页面显示。
- 验证：`node --import tsx --test tests/zju-tools.test.ts`（打包、过期、SaveDoc、富文本、成绩计算）。

## 站点导航回归

先启动本地生产模式预览，再运行以下脚本。Playwright 在浏览器内拦截 API，模拟访客、未验证用户和管理员，覆盖键盘搜索、主题、首页任务与日历、临时 2FA、登录回跳、换课、任务筛选、历史结果和手机后台。无需真实账号。

```bash
PLAYWRIGHT_MODULE=/path/to/playwright CHROMIUM_PATH=/path/to/chrome SITE_TEST_URL=http://127.0.0.1:3127 node tests/browser/site-navigation.mjs
```

`npm run lint` 检查项目源码、脚本和测试。Git 忽略的本机临时脚本目录 `local-scripts/` 同时排除在项目检查之外。

## 网易云播放器验证

播放器的状态边界、已确认根因和验证方法见 [播放器排查记录](netease-player-audit.md)。单元测试：

```bash
npx tsx --test tests/music-playback.test.ts tests/netease-protocol.test.ts tests/netease-service.test.ts
```

服务层测试加载 `.env` 以初始化 Prisma，但网络响应使用替身，不读写真实网易云账号。浏览器验证使用 `tests/browser/music-player.mjs`；先启动预览站点，再提供可用的 Playwright 安装位置与 Chromium 路径：

```bash
PLAYWRIGHT_MODULE=/path/to/playwright CHROMIUM_PATH=/path/to/chrome MUSIC_TEST_URL=http://127.0.0.1:3102 node tests/browser/music-player.mjs
```

`tests/browser/music-live.mjs` 提供真实音源/封面/暂停继续与登录后歌单读取的只读回归；可用 `MUSIC_SESSION_FILE` 指向隔离站内会话文件（`{ cookie }`），不得提交该文件。

内存较小的共享服务器，构建与浏览器应共用 `/tmp/hakurei-heavy-work.lock` 串行执行。`CIRCLE_NODE_TOTAL=2 NODE_OPTIONS=--max-old-space-size=640 npm run build -- --webpack` 使用一个静态生成 worker；启动预览前确认端口未占用。真实扫码验证使用独立测试数据库与测试站内会话，用户亲自扫码确认后再验证账号读取，测试产物不得包含明文凭据。无需新增数据库迁移或生产环境变量。

## 2FA 验证器

- 部署前执行 `npx prisma generate`、`npx prisma migrate deploy`，确认 `0007_two_factor_accounts` 已应用。
- 可设置独立的 `TWO_FACTOR_ENCRYPTION_KEY`（至少 32 字符的随机字符串），为空时使用 `BETTER_AUTH_SECRET`；通过 HKDF 派生专用加密密钥。应在首次保存前决定配置，之后保持稳定。
- 数据库备份和所选密钥应分开保管。直接更换密钥（包括从回退密钥切换到独立密钥）会导致已有数据无法解密；当前没有在线轮换工具，需要使用原密钥解密并重新加密，不能直接覆盖环境变量。
- `BETTER_AUTH_URL` 必须匹配对外访问的 origin，写接口会检查请求来源。摄像头要求 HTTPS 或 localhost。
- 保持服务器时间准确；页面用接口返回的服务器时间校准本地 TOTP。API 响应禁止缓存；不要在代理、APM 或调试日志中采集此接口的请求/响应正文。
- 验证命令：`npx tsx --test tests/two-factor.test.ts`、`npm run lint`、`npm run build`。实际保存、跨用户隔离及二维码浏览器行为应在隔离数据库与测试账号上验证。

## 直播共享字幕后台

新增迁移 `0010_live_subtitles`、`0011_subtitle_access_grants`、`0012_subtitle_partial_timing`；安装后台进程和字幕清理定时器前，按 [共享字幕运维说明](zju-live-subtitles.md) 配置服务端 ASR 密钥、FFmpeg 和预算。后台识别由独立服务执行，不能只启动 Next.js。测试使用独立数据库和站内会话，不修改生产用户、任务或服务。部署脚本安装并启用 `zju-live-subtitles.service` 和 `zju-live-subtitle-cleanup.timer`；更新后重启字幕 worker，租约和已确定字幕保留。主站部署保持 Caddy 的 `/LUMIEREdisplay/*` 分流及独立 LUMIÈRE 服务。


## 回放火山转录

迁移 `0013_replay_transcripts` 新增长期字幕缓存、分段请求记录及账户级 ASR 免配额标志。`zju-live-subtitles.service` 同时执行直播与回放，共享并发和每日预算；上线前确认标准版 `volc.seedasr.auc` 资源权限、FFprobe 与指定用户的配额设置。部署、取消边界及验证方法见 [回放转录运维](zju-replay-transcripts.md)。
