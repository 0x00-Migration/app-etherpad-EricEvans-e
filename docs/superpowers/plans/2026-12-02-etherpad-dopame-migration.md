# Etherpad for Dopame Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 Etherpad v3.3.22 迁移为符合 0x00 Star Hunter 仓库规范的 Dopame app，并完整验收五项核心功能。

**Architecture:** 将上游固定为 `upstream/etherpad` 子模块，所有差异通过 `patches/` 应用到构建时生成的生产部署副本。Dopame Node backend 在自己的 acdev HTTP/Socket.IO 监听内启动 Etherpad；多窗口共用 backend，所有状态写入 `ACDE_APP_DATA`。

**Tech Stack:** Etherpad 3.3.22、Node.js 24、pnpm 12.4.2、Bun 1.4.5、acdev 0.1.3、Node HTTP、Socket.IO、acdev E2E。

---

## 文件结构和职责

- `upstream/etherpad/`：只读上游 git 子模块，固定 `v3.3.22` 的 gitlink 提交。
- `patches/`：针对部署副本应用的独立补丁，每个补丁只解决一类 Dopame 路径/运行问题。
- `scripts/prepare-etherpad.mjs`：安全清理并生成 `public/etherpad-runtime/`，部署生产依赖、应用补丁、创建上游要求的自引用模块链接。
- `backend/server.ts`：定位只读运行时，准备 appdata 配置，调用 Etherpad start/stop 生命周期。
- `acde.config.jsonc`：应用标识、`entry: "/"`、backend 端口、`multiple: true`、`fs` 私有数据能力。
- `.github/workflows/check.yml`：checkout submodules，准备 Node/Corepack pnpm 与 Bun/acdev，按顺序运行准备、check、build。
- `tests/etherpad.e2e.ts`：围绕真实 Etherpad 页面验证五项功能。
- `README.md`：比赛模板要求的来源、版本、许可证、补丁、服务、五项功能验收、总管能力和 AI 工具说明。
- `LICENSE`：上游 Apache-2.0 许可证原文。
- `docs/superpowers/specs/2026-12-02-etherpad-dopame-design.md`：经用户需求确认后的架构和范围。

## Task 1: 固定上游和许可证

**Files:** `.gitmodules`、`upstream/etherpad`、`LICENSE`、`patches/README.md`、`.github/workflows/check.yml`

- [ ] 将 `https://github.com/ether/etherpad.git` 添加为 `upstream/etherpad` 子模块。
- [ ] checkout `v3.3.22`，确认 `git rev-parse HEAD` 等于 `6fd6a8715c1a196087fb21859135e67a0e9125ec`，提交 gitlink 与 `.gitmodules`。
- [ ] 复制该版本的 Apache-2.0 LICENSE 到根目录，README 标记 Etherpad Foundation 和上游 URL。
- [ ] 更新 CI checkout 步骤启用 submodules，并检查 CI checkout 后上游 package.json 与版本标记一致。
- [ ] commit：`chore: pin Etherpad 3.3.22 upstream`。

## Task 2: 生产运行时准备和补丁

**Files:** `scripts/prepare-etherpad.mjs`、`patches/*.patch`、`.gitignore`、`package.json`

- [ ] 用 `corepack pnpm --dir upstream/etherpad install --frozen-lockfile` 安装已锁定的依赖。
- [ ] 运行 Etherpad workspace `deploy --prod` 到临时目录，再复制到 `public/etherpad-runtime/src` 和 `public/etherpad-runtime/node_modules` 的预期布局。
- [ ] 通过部署副本验证运行时解析 `ep_etherpad-lite/...` 自引用模块；为 `node_modules/ep_etherpad-lite` 建立相对 `src` 的 symlink/junction，并确保打包复制后仍可解析。
- [ ] 添加一个补丁把插件目录与插件清单写到 `ACDE_APP_DATA`；添加必要补丁把运行期 JS/cache 输出指到 appdata、把静态输入保持在只读 runtime。
- [ ] 脚本解析输出目标的绝对路径并确认其位于仓库 `public/` 下后才递归清理；使用全新临时部署目录，不修改子模块 tracked 文件。
- [ ] 将生成目录加入 `.gitignore`；在不准备运行时的空白状态下，`acdev check` 仍可检查 app 配置。
- [ ] commit：`build: stage patched Etherpad production runtime`。

## Task 3: acdev backend 生命周期

**Files:** `backend/server.ts`、`acde.config.jsonc`、可能新增 `config/settings.jsonc`、`scripts/prepare-etherpad.mjs`

- [ ] backend 通过 `import.meta.url` 定位 app 包中的 `public/etherpad-runtime`，缺失时以明确错误提示先运行运行时准备脚本。
- [ ] 在 `ACDE_APP_DATA` 建立 settings、credentials、database、session key、plugin state 和 cache 目录；配置默认仅监听 backend 私有端口，不使用宿主固定 TCP 端口。
- [ ] 设置 Etherpad CLI args（settings、credentials、session key）后注册 `tsx/cjs`，加载部署副本 `src/node/server.ts`，手动调用 `start()` 并检查 `/health`。
- [ ] 监听 SIGTERM/SIGINT，调用 Etherpad `stop()` 并等待关闭完成；错误启动时关闭已打开资源并让 acdev 获得真实失败状态。
- [ ] 配置 `entry: "/"`、`multiple: true` 和 `fs: true`，保留受比赛 schema 支持的配置字段。
- [ ] `acdev check --platform linux`、`acdev check --platform windows`、`acdev build` 均成功；从生产包中的 backend 路径确认 runtime 可定位。
- [ ] commit：`feat: run Etherpad in the Dopame backend`。

## Task 4: 五项真实功能验收

**Files:** `tests/etherpad.e2e.ts`、必要时 `tests/helpers/etherpad.ts`、`README.md`

- [ ] 创建 pad 并写入唯一正文标记；通过 Etherpad 工具栏设置加粗和有序/无序列表；重载确认格式仍在。
- [ ] 在另一个 app window 进入同一 pad，分别在两个窗口输入唯一标记，等待两个方向都出现对方内容。
- [ ] 通过多个 changeset 创建至少两个历史版本；打开 timeslider，拖动时间滑块并确认旧内容与当前内容不同且可以返回当前版本。
- [ ] 通过真实 UI 导出 HTML、纯文本；读出下载内容，确认格式、文字和 pad 文本存在。
- [ ] 两窗口连接后在一个窗口发聊天消息，断言另一个窗口显示对应作者/内容。
- [ ] 每个测试使用唯一 pad id，清理只由该测试创建的数据；测试必须在完整 Dopame runtime 下运行，不能用 mock 替代 Etherpad/Socket.IO。
- [ ] `acdev test --bail` 全部通过；如 acdev test 单次仅提供一个 app 窗口，先用 acdev driver 探明第二窗口 API，再实现真实窗口协作测试。
- [ ] commit：`test: verify Etherpad collaboration and history`。

## Task 5: 比赛文档、CI 与最终提交

**Files:** `README.md`、`.github/workflows/check.yml`、`.gitignore`、`package.json`

- [ ] README 按比赛模板写原项目地址、标签和 commit、Apache-2.0、每个补丁用途、随包服务及通信方式、运行时准备命令、五条逐步验收和预期结果、总管能力、AI 工具使用说明。
- [ ] README 说明“acdev 0.1.3 不支持 `backend.files` 配置”的情况，并解释运行时为何放在受配置允许的 `public` 静态资源包目录；检查该限制在当前 pinned CI version 仍成立。
- [ ] CI 启用 submodule；使用 Node 24/Corepack pnpm 12.4.2 和 Bun 1.4.5；准备生产运行时后执行 `acdev check --platform linux` 与 `acdev build`，上传构建包。
- [ ] 核对 git diff 确认 `upstream/etherpad` 没有脏文件、patches 可从空副本重复应用，生成部署目录不被提交，许可证与署名齐全。
- [ ] `bun install --frozen-lockfile`、运行时准备、`acdev check --platform linux`、`acdev build` 和 `acdev test --bail` 全部通过。
- [ ] commit：`docs: document Etherpad migration and contest acceptance`。
- [ ] push 当前功能分支，检查仓库 Actions 中的 `acdev check` 与 `acdev build` 结果。

## 验收审查

对照用户列出的 1–5 条逐条复核运行时证据和 README 指引；不能用编译成功代替协作、历史、导出和聊天的运行结果。对比赛仓库结构核对 upstream gitlink、独立 patches、acde config、backend adapter、README、LICENSE 及 CI。