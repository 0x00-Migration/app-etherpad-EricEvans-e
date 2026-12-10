# Star Hunter 赛事与 Etherpad 迁移索引

赛事规则索引于 2026-12-06 核对，项目工具链记录于 2026-12-10 更新。实施与验收以赛事官网、推荐项目清单、选手指南及 Dopame 开发文档的当前内容为准。

## 官方文档与教程

### 赛事与项目

- [Star Hunter 赛事说明](https://0x00.community/zh-CN/events/star-hunter/)。赛事范围、日程、报名、干净环境验收、计分、奖项和提交规则。
- [推荐项目清单](https://0x00.community/zh-CN/events/star-hunter/projects/#sh-026)。难度评分、“迁移前先读”、逐项目核心验收功能。链接定位到 Etherpad 项目卡片。
- [选手指南](https://0x00.community/zh-CN/events/star-hunter/guide/)。领取 GitHub 仓库、安装 acdev、迁移目录结构、README 模板和提交步骤。
- [0x00 文档首页](https://0x00.community/zh-CN/docs/)。社区文档导航。
- [acdev 官方项目说明](https://0x00.community/zh-CN/projects/acdev/)。指向开发套件源码仓库。
- [acdev 源码与说明](https://github.com/0x00-Community/acdev)。项目 README 链接到 docs.dopame.ai 的完整 CLI 和 API 文档。

### Dopame 开发文档

- [Dopame Developer Docs](https://docs.dopame.ai/zh/)。开发工具与运行时文档入口。
- [First app](https://docs.dopame.ai/start/first-app.md)。从创建应用、添加能力到检查和构建的入门教程。
- [Windows](https://docs.dopame.ai/guide/window.md)。窗口独立状态、窗口事件和窗口相关能力。
- [Local install](https://docs.dopame.ai/guide/install.md)。安装、启动和卸载本地应用包。
- [Backend](https://docs.dopame.ai/guide/backend.md)。后端入口、同源请求、Unix socket、Bun/Node 运行时、进程生命周期与打包。
- [项目配置](https://docs.dopame.ai/reference/config.md)。配置字段及 backend/public 的范围。
- [Files and folders](https://docs.dopame.ai/guide/files.md)。应用私有数据、文件选择器和数据持久化。
- [Assets and icons](https://docs.dopame.ai/guide/assets.md)。`public/` 静态文件和图标的打包方式。
- [Web compatibility](https://docs.dopame.ai/reference/web.md)。DOM、iframe、网络和运行时 API 支持情况。
- [Testing](https://docs.dopame.ai/guide/testing.md)。acdev/test、多窗口或桌面测试、控件语义、截图与文件选择器验证。
- [acdev VM](https://docs.dopame.ai/guide/dev.md)。本地开发会话、Dopame 桌面和虚拟机运行方式。
- 官方文档的 Markdown 索引包含完整教程和 API 参考。[文档索引](https://docs.dopame.ai/llms.txt)

## Etherpad 官方项目卡片

- 项目：[ether/etherpad](https://github.com/ether/etherpad)。官网记录 18,641 stars、Apache-2.0。
- 档位为 A，项目基础分 30。卡片难度细项为后端形态 2、数据层 0、外部程序 0、进程与实时 2、页面 2、界面 0、功能改造 0、规模 1，合计 7，按官网规则落在 A 档。
- 卡片列出的原生模块为 esbuild，迁移提示说明它是原生程序，可在构建时预先处理前端。

核心功能清单逐项必须可用。

1. 新建 Pad，输入文字并设置加粗、列表等格式。
2. 两个窗口打开同一个 Pad，一边输入另一边实时出现。
3. 时间滑块回放历史版本。
4. 导出为 HTML 和纯文本。
5. 聊天框发的消息另一个窗口收到。

五项按安装后的本地模式验收，由随包 Etherpad 提供数据和协作。跨设备协作可用自托管共享服务复验，参与者用编辑链接进入同一个 Pad。两项复验的操作步骤都在项目 README 中。[本地验收](../README.md#核心功能怎么验) · [跨设备复验](../README.md#在不同设备上编辑同一个-pad)

## 赛事迁移规则

作品需同时满足完整打包、在干净 Dopame OS 上独立运行、核心清单每项可用。评测 Agent 按清单逐项测试，工程师再人工复核，缺一项即不通过。验收环境仅额外安装卡片列明的“现场安装”服务。需要用户提供密钥的第三方服务不构成核心功能。

正式赛从 2026 年 12 月 4 日开始，提交截止为北京时间 12 月 10 日 23:59:59。认领后可提前开发。截止时记录各仓库 `main` 分支并按 GitHub 推送时间确定版本。评测方从该源码重新打包，在干净环境验收。[官方赛程](https://0x00.community/zh-CN/events/star-hunter/#timeline)

评为「优秀」的项目计入排名，A/B/C 档的基础分为 30/20/10。「优秀」要求一次装好、退出重开后保留数据和设置、稳定跑完两轮核心功能，以及 README 与实测一致。总管能操作 +10、总管能调用 +15，分别验收。新功能每项 +5，最多 +20，由主办方评定。[计分规则](https://0x00.community/zh-CN/events/star-hunter/#scoring) · [加分细则](https://0x00.community/zh-CN/events/star-hunter/projects/#bonus)

领取仓库应使用个人 GitHub 账号，每个项目有独立的 `0x00-Migration` 公开仓库。README 按选手指南模板记载原项目地址、版本、许可证、变更及原因、随包与现场服务及通信、每条核心功能的操作与预期、AI 工具。保留上游 LICENSE 和署名。比赛仓库 `main` 受保护，不可 force push 或删除。

## 官网“迁移前先读”要求

Etherpad 卡片的完整提示为“编辑器是 iframe + contentEditable，先确认在 Dopame 里能输入；核心插件用字符串路径动态 require，源码树要整棵带上；esbuild 是原生程序，可以预先构建好前端。”据此需核对以下实施证据。

- **编辑器运行能力**。先在 Dopame 页面内检查 iframe 的 `contentWindow`、`contentDocument` 和实际输入。2026-12-02 在当前 Dopame OS 创建 `about:blank`、`srcdoc` 和同源 iframe 后，三个页面的内部文档对象均为空。上游 ACE 因而在 `frameReady()` 停在 Loading。此环境改用顶层 `contentEditable`，仍将修订、changeset、作者、历史、导出和聊天交给 Etherpad。若运行时支持发生变化，应重新运行这个输入检查。
- **历史页渲染**。2026-12-03 在开发 VM 上观察到 Stylo 0.22 在历史链接重载和更新时丢帧。适配版使用构建阶段生成的内联 CSS，从 Etherpad 的历史文本生成行号，并把作者颜色绑定到对应文本片段。应用完成这些调整后，开发 VM 的历史链接重载、拖动和逐条播放期间未出现同类日志。
- **动态加载**。核心插件经字符串路径 `require`，所以仅把服务器入口打成一个 JS 文件不够。最终 Linux 包内必须存在上游完整源码树、`node_modules`、插件清单与动态运行时需要的静态文件。`scripts/prepare-etherpad.mjs` 将 `upstream/etherpad/src` 完整部署进运行时归档；生成后比对上游非依赖文件清单。
- **esbuild**。Dopame 卡片把 esbuild 列为原生模块。构建应在 Linux x86-64 准备平台匹配的原生依赖，且在 Dopame OS 运行路径验证其加载；若前端产物可在构建阶段生成，则预构建并确认功能一致。
- **路径与服务**。本地模式的页面用同源 `/dopame/api/...` 请求。Dopame 运行时把后端的 `listen(port)` 改写为应用私有 AF_UNIX socket。若运行时为各窗口启动独立后端，Etherpad 的各后端会通过同一个数据目录下的 `service/ep.sock` 共用服务。跨设备模式使用 README 所述的可选共享服务。
- **文件与数据**。需要运行时按路径读取的文件必须随安装包按原相对路径提供。赛事指南写明可通过 `backend.files` 声明，保留目录结构、符号链接和执行位。许可证允许的服务随包运行，数据写入应用数据目录，随进程生命周期正常停止。禁止随包分发的服务只在卡片列为“现场安装”时按可配置地址连接。
- **页面 API**。运行时没有可读写的 iframe 文档，`confirm()` 恒为 false，`prompt()` 恒为 null；依赖功能需换成页面内操作和对话框。外部链接交系统浏览器，分享链接等须提供应用内打开入口。页面来源是 `http://acde.local`。
- **验收可访问性**。按钮、链接、输入、下拉、列表项和对话框使用正确原生语义和可读名字，加载、错误和完成状态写成文字。双窗口按同一用户测试，验收检查页面语义而非屏幕坐标。

### 工具版本与文件打包核验

2026-12-08 合入主办方的 CI 适配，GitHub Actions 使用官方 CES 安装脚本与 acdev `1.2.3-ces.7`。2026-12-10 的 Dopame 1209 桌面复测使用 `1.2.3-ces.11`。[CI 适配提交](https://github.com/0x00-Migration/app-etherpad-EricEvans-e/pull/1) · [1209 复测](architecture.md#20261209-评测镜像)

2026-12-03 使用 acdev 2.0.0 实测，配置检查通过，构建器拒绝含 `backend` 的项目，`--web-root` 也受此限制。当时按赛事通知使用 acdev 1.2.3 稳定版构建，CI 安装脚本固定于发布提交 `a232e29`。

acdev 0.1.3 的 Backend 与 `acde.config.jsonc` 参考只列 `backend.entry`、`backend.port` 和应用的 `public`，没有说明 `backend.files`。对该版本做了最小项目检查：`acdev check` 接受 `backend.files`，但 `acdev build` 没把指定目录放进 `backend/`。因此 Etherpad 包把运行时归档和 UI 文件放在 `public/`，并在应用数据目录展开归档；仅配置 `backend.files` 不足以保证文件被打包。

提交 `56a1db9` 的 Linux CI 产物包含全部 779 个上游非依赖源码文件和 esbuild 的 Linux x86-64 可执行文件。该包在新建的本地 Dopame VM 完成首次安装和五项功能验证。在该环境探测的 `srcdoc` iframe 仍无法访问内部文档，顶层编辑区可键入文字并保存格式。[验证构建](https://github.com/0x00-Migration/app-etherpad-EricEvans-e/actions/runs/46965796876)

CI 的打包测试逐项核对上游 Git 跟踪的 `src/` 文件。Linux x86-64 构建还检查归档包含该平台的 esbuild 二进制。

2026-12-04，存储修复提交 `a5a3587` 通过本地 Linux 检查和 GitHub Actions 构建及测试。两处均使用 acdev 1.2.3。[CI 与安装包](https://github.com/0x00-Migration/app-etherpad-EricEvans-e/actions/runs/47309672962)

20261203 稳定镜像最初为各窗口提供独立的临时后端目录。应用包使用 Dopame 私有目录保存共享数据库后，在同一镜像上通过五项核心功能复测，也验证了关闭全部窗口后恢复正文和聊天。1122 临时测试镜像的结果保留为历史记录。[架构和验证记录](architecture.md#20261203-稳定镜像)

## 本仓库复现与实现记录

- [README](../README.md)：源码复现、构建命令和五项人工验收步骤。
- [使用手册](user-guide.md)：设置项、导入导出、历史回放和跨设备分享。
- [Etherpad 实现架构](architecture.md)：上游版本固定、打包、适配 API 与测试覆盖。
- [原版界面与功能对照记录](original-etherpad-parity-notes.md)：用户截图、iframe 实测和 UI 差异。
- [原版界面对齐计划](superpowers/plans/2026-12-02-etherpad-original-parity.md)：分阶段设计与验收范围。

## 后续每次提交的核验项

提交前检查 `git -C upstream/etherpad status --short` 为空，`git submodule status` 与钉住的发布提交一致；运行 `bun run prepare:runtime` 后核对归档源码、原生依赖和许可证；运行 Windows/Linux `acdev check`、Linux `acdev build`、Node 打包与数据测试、`acdev test`。双窗口协作和聊天必须在完整 Dopame OS 桌面中验证，单窗口 E2E 不能代替。
