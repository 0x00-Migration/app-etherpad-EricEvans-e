# Etherpad for Dopame OS

Etherpad 的 Dopame 桌面应用，支持文档编辑、版本回放、导出和聊天。

## 原项目

- 地址：[ether/etherpad](https://github.com/ether/etherpad)。
- 版本：`v3.3.22`。子模块固定在该标签对应的提交 `6fd6a8715c1a196087fb21859135e67a0e9125ec`，不同构建者因此会使用同一份上游源码。
- 许可证：Apache-2.0。根目录 `LICENSE` 保留上游许可证，源文件保留原作者署名。

## 改了什么

- 在 `index.html` 和 `src/` 实现适配 Dopame 的编辑界面。原版 ACE 编辑器和历史页面依赖可读写的 iframe 文档，当前运行时无法提供该能力。Pad、修订、HTML 导出、纯文本导出和聊天数据仍由 Etherpad 管理。应用使用 Dopame 的 `accessories-text-editor` 系统图标。
- [`0001`](patches/0001-appdata-plugin-state.patch) 和 [`0002`](patches/0002-appdata-minify-cache.patch) 将插件状态、链接和缓存目录移到应用数据目录。前端资源由后端提供。
- [`0003`](patches/0003-load-server-as-module.patch) 让适配层以模块方式加载上游服务器。
- [`0004`](patches/0004-dopame-editor-api.patch) 挂接本地 Pad、历史、导出和聊天接口。
- [`0005`](patches/0005-skip-pnpm-probe.patch) 在应用后端跳过上游启动时的 pnpm 版本探测。pnpm 只用于准备构建依赖。
- [`0006`](patches/0006-shared-service-socket.patch) 让访问同一应用数据目录的窗口连接同一 Etherpad 服务。独立预览由本地后端入口先提供页面，首次启动时显示准备状态。
- [`0007`](patches/0007-html-attributed-text.patch) 复用 Etherpad 的 HTML 解析器，保留编辑时输入的空格和格式。并发编辑通过 Etherpad changeset 合并。
- [`0008`](patches/0008-editor-empty-list-items.patch) 让编辑器和历史预览保留已保存的空列表项及原始空格。文件导出继续使用原版格式。
- [`0009`](patches/0009-embed-chinese-pdf-fonts.patch) 为原生 PDF 嵌入随包的 Noto Sans SC，保留中文的字形、加粗和可选择文本。
- [`0010`](patches/0010-record-dopame-save-checkpoints.patch) 在修订中记录保存请求和操作序号，支持断线重试，以及分开撤销同一次自动保存中的操作。

## 服务

- 随包带 Etherpad `3.3.22` 及其生产依赖和 RustyDB。首次启动将运行时解包到 `ACDE_APP_DATA/runtime/`，数据库保存在 `ACDE_APP_DATA/var/rusty.db`。
- 窗口通过同源 HTTP 请求访问 Dopame 分配的后端。Dopame OS 上各窗口的后端将请求转给 `ACDE_APP_DATA/service/ep.sock`，`flock` 确保一次只有一个进程打开数据库。无需配置监听地址、外部数据库或外部服务。
- 编辑内容在输入停顿 180 毫秒后保存。各窗口等待 Etherpad 服务通知修订或聊天变化，最长等待 15 秒后重新连接。
- Dopame OS 需要系统自带的 Bun 或 Node.js、`tar` 和 `flock`。acdev 0.1.3 的打包测试显示，`backend.files` 没有把指定目录中的普通运行时文件复制到安装包，因此只读运行时归档和界面资源放在构建会复制的 `public/` 下。

### 构建和运行

CI 构建环境使用 Git、Node.js 24、Corepack、Bun 1.4.5、`tar`、`zstd` 与 acdev 1.2.3。Windows 上可单窗口预览。首次启动时界面等待后端展开归档。

2026-12-04 已用赛事方公布的稳定 x86-64 安装镜像复测。该镜像上的双窗口同步、跨窗口聊天和关闭后重开 Pad 暂未通过。[安装镜像](https://dl.0x00.community/iso/dopameos-20261203T125313Z-x86_64.iso)

使用官方 acdev 1.2.3 安装脚本复现 CI 工具版本：

```sh
curl -fsSL https://raw.githubusercontent.com/0x00-Community/acdev/a232e29dee61f971d0408ff337aef6436e86ed31/scripts/release/install.sh \
  | sh -s -- --version 1.2.3 --no-modify-path
export PATH="$HOME/.acdev/bin:$PATH"
```

```sh
git submodule update --init --recursive
bun install --frozen-lockfile
bun run prepare:runtime
acdev check
acdev build
node --test tests/backend-data.test.mjs tests/prepare-etherpad.test.mjs tests/pad-update-signal.test.mjs
acdev test tests/etherpad.e2e.ts --bail --timeout 180000
```

构建产物在 `.acde/`。完整验收时，在 Dopame OS 桌面安装匹配平台的包并从应用列表启动。可在 Dopame OS 上从源代码构建后执行 `acdev install`，也可将 Actions 中的 `package-*` 内容放入 `~/.local/share/acde/packages/etherpad/`，重新进入桌面会话后打开 Etherpad。`bun run dev` 启动的独立预览仅提供一个窗口。

## 核心功能怎么验

1. **新建和格式化 Pad**。输入 `star-hunter-demo` 并点「新建 Pad」。在「文档正文」输入一行，按 Enter 换行后继续输入。选中两行，点「加粗」和「无序列表」。两行应变成独立的加粗项目，保存后重新打开仍保留格式。
2. **双窗口实时编辑**。在工具栏打开「参与者」，点「在另一窗口打开此 Pad」。确认两个窗口显示同一个 Pad 名。在窗口 A 输入一段文字，在窗口 B 再输入一段。另一窗口会自动显示新内容。
3. **时间滑块回放**。先输入第一段，等状态显示「已同步」，再输入第二段。点「打开历史版本」并向左拖动「时间滑块」。预览应显示只含第一段的版本。在播放按钮旁选择间隔，也可选择「按修订时间」。播放中切换速度会更新下一条修订的等待时间，重开历史页会保留所选速度。返回实时 Pad 后可继续协作。历史链接应包含当前修订。
4. **导出 HTML 和纯文本**。从工具栏打开「导入/导出」，分别选择「导出 HTML」和「导出纯文本」，预览后点「下载文件」。打开 `.html` 文件可看到加粗和列表，`.txt` 文件可读出正文。
5. **跨窗口聊天**。两个窗口打开同一个 Pad 后，在窗口 A 打开右下角的聊天面板，输入消息并点「发送」。窗口 B 展开聊天时会自动显示消息、发送者和时间。窗口 B 收起聊天时，入口显示未读条数，打开后清零。长聊天初次显示最近 100 条，可点「加载更早消息」继续查看。

复测编辑器时，先在一行中输两个普通空格，每按一次都等到「已同步」，再继续输入。确认文字留在原行，TXT 保留两个空格。再建立两条连续空行，点其中一行，按 `Home`、`End` 和上下箭头，确认光标停在相应行。分别在空行前和文末按 `Enter`，待保存后输入，确认文字写在紧接着的新行。用鼠标拖选一段文字并加粗，确认格式只应用到选区。

完整构建、自动化覆盖范围和比赛验收规则索引见[实现架构与验证记录](docs/architecture.md)及[Star Hunter 赛事与迁移文档索引](docs/competition-rules.md)。

2026-12-04 在 GitHub Actions 使用 acdev 1.2.3 通过 Linux `check`、`build`、8 项 Node.js 测试和 11 项单窗口 E2E。[CI 运行](https://github.com/0x00-Migration/app-etherpad-EricEvans-e/actions/runs/47297219711)

稳定镜像实测通过新建及格式编辑、行尾空格、历史滑块拖动及变速回放，以及通过系统对话框保存 HTML 和 TXT。该镜像为每个窗口的后端提供独立的临时数据目录，影响 Pad 持久化和协作。双向编辑和跨窗口聊天在较早的 1122 临时测试镜像通过。[验证记录](docs/architecture.md#自动化和实机验证)

## 新功能

在文档正文中，`Ctrl/Cmd+Shift+D` 复制整行，`Ctrl/Cmd+Shift+K` 删除整行，`Ctrl/Cmd+5` 切换删除线。用 `Ctrl/Cmd+Shift+L` 切换无序列表，`Ctrl/Cmd+Shift+N` 切换有序列表，`Tab` 和 `Shift+Tab` 调整缩进。`Ctrl/Cmd+S` 保存当前修订并留在编辑页。

- 「在另一窗口打开」通过 Dopame 的应用窗口 API 将当前 Pad 名称传给新窗口。
- HTML 和 TXT 提供预览和系统保存对话框。预览后可以选择文件名与保存位置。
- 导入/导出面板也支持 Etherpad 的 `.etherpad` 归档。导入归档时输入尚未使用的 Pad 名称，正文、修订历史、已保存修订和聊天会复制到新 Pad。Timeslider 可导出截至当前所选修订的归档。
- 可以从实时 Pad 或 Timeslider 导出 PDF 和 DOCX。选择实时 Pad 的导入文件也可打开 DOCX。转换由随包的 Etherpad 完成，无需安装其他办公软件。
- 用户设置中的「聊天始终显示」和「聊天和参与者合并」应用到聊天、参与者侧栏布局，并在同一用户重开 Pad 后继续生效。
- 实时 Pad 和 Timeslider 都可从「分享」复制可编辑链接、只读链接和嵌入代码。Timeslider 链接会打开所选修订。打开应用首页，把链接粘贴到 Pad 名称输入框，点「打开分享链接」。只读视图支持浏览历史和导出。

## 总管

- Pad 名称、文档编辑区、加粗与列表按钮、历史滑块、导出按钮、聊天输入框都有可访问名称或对应的原生语义角色。
- 五项验收均可通过界面操作。`open-pad` 用于窗口间传递 Pad 名称，应用暂未声明总管调用功能。

## AI 工具

- 使用 OpenAI Codex 辅助移植、编写测试和核对构建流程。
