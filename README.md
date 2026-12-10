# Etherpad for Dopame OS

Etherpad 的 Dopame 桌面应用，支持实时编辑、版本回放、导出和聊天。安装后可在同一桌面开两个窗口协作，也可连接自托管服务，通过链接与另一台设备上的参与者一起编辑。

设置项、编辑快捷键、历史回放、导入导出和跨设备分享见[使用手册](docs/user-guide.md)。

## 原项目

- 地址：[ether/etherpad](https://github.com/ether/etherpad)。
- 版本：`v3.3.22`。子模块固定在该标签对应的提交 `6fd6a8715c1a196087fb21859135e67a0e9125ec`，不同构建者因此会使用同一份上游源码。
- 许可证：Apache-2.0。根目录 `LICENSE` 保留上游许可证，源文件保留原作者署名。

## 改了什么

- 在 `index.html` 和 `src/` 实现适配 Dopame 的编辑器和 Timeslider。上游 ACE 编辑器依赖可读写的 iframe 文档，因此 Dopame 版将正文放在应用页面的编辑区。Pad、修订、HTML 导出、纯文本导出和聊天数据仍由 Etherpad 管理。应用使用 Dopame 的 `accessories-text-editor` 系统图标。
- [`0001`](patches/0001-appdata-plugin-state.patch) 和 [`0002`](patches/0002-appdata-minify-cache.patch) 将插件状态、链接和缓存目录移到应用数据目录。前端资源由后端提供。
- [`0003`](patches/0003-load-server-as-module.patch) 让适配层以模块方式加载上游服务器。
- [`0004`](patches/0004-dopame-editor-api.patch) 挂接本地 Pad、历史、导出和聊天接口。
- [`0005`](patches/0005-skip-pnpm-probe.patch) 在应用后端跳过上游启动时的 pnpm 版本探测。pnpm 只用于准备构建依赖。
- [`0006`](patches/0006-shared-service-socket.patch) 让访问同一应用数据目录的窗口连接同一 Etherpad 服务。独立预览由本地后端入口先提供页面，首次启动时显示准备状态。
- [`0007`](patches/0007-html-attributed-text.patch) 复用 Etherpad 的 HTML 解析器，保留编辑时输入的空格和格式。并发编辑通过 Etherpad changeset 合并。
- [`0008`](patches/0008-editor-empty-list-items.patch) 让编辑器和历史预览保留已保存的空列表项及原始空格。文件导出继续使用原版格式。
- [`0009`](patches/0009-embed-chinese-pdf-fonts.patch) 为原生 PDF 嵌入随包的 Noto Sans SC，保留中文的字形、加粗和可选择文本。
- [`0010`](patches/0010-record-dopame-save-checkpoints.patch) 在修订中记录保存请求和操作序号，支持断线重试，以及分开撤销同一次自动保存中的操作。
- 在首页名称框和正文编辑区补齐鼠标定位与选区行为，正文光标随输入和移动亮起。文档标题与正文纸面左缘对齐，保存状态放在同一行右侧。
- 用户设置保存在应用内，Pad 设置随文档保存。后台刷新带上作者身份，快速切换时顺序保存改动，避免旧响应覆盖最后一次选择。
- 可选的共享服务复用 Etherpad 的正文、修订和聊天数据。另一台设备的 Dopame 应用或普通浏览器可通过可编辑或只读链接加入同一个 Pad。

## 服务

- **随包带的服务**为 Etherpad `3.3.22`、其生产依赖和 RustyDB。窗口通过同源请求访问 Dopame 后端，后端经应用数据目录的 AF_UNIX 套接字 `service/ep.sock` 共用 Etherpad 进程。`flock` 确保一次只有一个进程打开数据库。运行时解包到 `runtime/`，数据库保存在 `var/rusty.db`。默认使用 `ACDE_APP_DATA`。稳定镜像把该路径放在临时文件系统时，应用使用可持久化的私有目录 `backend/`。
- **现场安装的服务**无。比赛的五项核心功能均使用随包后端。跨设备协作时，由用户另行启动共享服务，参与者连接同一地址。
- 编辑内容在输入停顿 180 毫秒后保存。各窗口等待 Etherpad 服务通知修订或聊天变化，最长等待 15 秒后重新连接。
- 应用使用 Dopame OS 自带的 JavaScript 运行时、`tar` 和 `flock`。构建把只读运行时归档和界面资源放入包内的 `web/`。

## 安装与启动

1. 从 GitHub Actions 下载目标 `main` 提交的 Linux x86-64 `package-<提交号>` 安装包。[构建与安装包](https://github.com/0x00-Migration/app-etherpad-EricEvans-e/actions)
2. 用 Dopame 的桌面用户解压。将包里的 `package.json`、`backend/` 和 `web/` 一起放入该用户的 `~/.local/share/acde/packages/etherpad/`，保留目录结构。
3. 在 Dopame 的应用列表打开「Etherpad」。初次启动会显示「正在启动 Etherpad…」。等「新建 Pad」可用后即可开始。安装包已包含核心功能依赖。

### 构建和运行

比赛包在 Linux x86-64 构建。构建环境使用 Git、Node.js 24、Corepack、Bun 1.4.5、`tar` 和 `zstd`。以下安装命令复现 GitHub Actions 的 acdev 版本。1209 镜像的实测使用 acdev 1.2.3-ces.11。[1209 实测记录](docs/architecture.md#20261209-评测镜像)

```sh
curl -fsSL https://dl.0x00.community/ces/acdev/ces-7/install.sh \
  | sh -s -- --version 1.2.3-ces.7 --no-modify-path
export PATH="$HOME/.acdev/bin:$PATH"
```

```sh
git submodule update --init --recursive
bun install --frozen-lockfile
bun run prepare:runtime
acdev check --platform linux
acdev build
node --test tests/*.test.*
acdev test tests/etherpad.e2e.ts --bail --timeout 180000
```

构建产物在 `.acde/`，按上文的安装步骤放入 Dopame 用户目录。如果直接在 Dopame OS 上从源码构建，可执行 `acdev install`。`bun run dev` 提供单窗口开发预览。双窗口协作请在完整 Dopame OS 桌面验证。

## 核心功能怎么验

在 Dopame 桌面从应用列表启动 Etherpad。验收使用本地模式，首页没有显示共享服务器地址。

1. **新建和格式化 Pad**。输入未使用的名称，例如 `star-hunter-demo`，点「新建 Pad」。在删除令牌提示中保存令牌，再点「我已保存」。在「文档正文」输入「议题一」和「议题二」，各占一行。选中两行，依次点「加粗」和「无序列表」，核对两项均已加粗并等待「已同步」。
2. **双窗口实时编辑**。在窗口 A 的工具栏打开「参与者」，点「在另一窗口打开此 Pad」。确认两个窗口显示同一个 Pad。A 和 B 依次在末尾追加不同的文字，每次等到「已同步」，再确认对方窗口自动出现相同的文字。
3. **时间滑块回放**。点「打开历史版本」，拖动「时间滑块」退回到两窗追加文字之前。确认预览仅含早期内容。点「播放修订」，观察预览逐条更新并到达最新修订，两窗追加的文字都应出现。点「返回实时 Pad」回到正文。播放可暂停，也可在「播放速度」切换间隔。
4. **导出 HTML 和纯文本**。在实时 Pad 打开「导入/导出」，选择「导出 HTML」，核对预览后点「下载文件」，在系统保存对话框确认。关闭预览，再打开「导入/导出」，选择「导出纯文本」并保存。打开两份文件，均应包含双窗口追加的文字，HTML 还应保留加粗与列表。
5. **跨窗口聊天**。在 A 和 B 展开右下角聊天。A 输入「窗口 A 已收到」并点「发送」，确认 B 自动显示内容、发送者和时间。B 发另一条消息，确认 A 也能收到。

**重开与第二轮。** 在「设置」打开「深色模式」，等正文同步，关闭全部 Etherpad 窗口。重新启动，从「最近打开」进入同一 Pad，检查正文、加粗列表、历史、聊天和深色模式均保留。用新名称重复第 1 步，再打开原 Pad 重复第 2–5 步。导出时可换文件名，保留两轮的检查结果。

光标、选区、连续空行和行尾空格的专项复测见使用手册。[编辑器复测](docs/user-guide.md#比赛验收)

五项核心功能在 Dopame 1205 镜像完成两轮本地复测，并在 1209 镜像通过桌面复测。GitHub Actions 检查并构建 Linux 包，运行 Node.js 测试和单窗口 E2E。正式验收由主办方按截止时 `main` 的源码重建。[1205 实测记录](docs/architecture.md#20261205-公开镜像) · [1209 实测记录](docs/architecture.md#20261209-评测镜像) · [赛事规则索引](docs/competition-rules.md)

## 新功能

- **脱敏 TXT 导出。** 分享文档前，在当前设备替换常见邮箱、中国大陆手机号和指定词。输入并保存一行 `qa@example.test / 138-0013-8000 / 项目代号`，再输入另一行「保留正文」。打开「导入/导出」→「导出纯文本」→「制作脱敏副本」，将「项目代号」填入自定义词，再点「更新脱敏预览」。预览应显示替换 3 处，并保留「保留正文」和换行。保存脱敏 TXT，核对文件与预览一致，原 Pad 和历史修订仍保留原值。[操作步骤](docs/user-guide.md#制作脱敏-txt-副本)

- **历史版本对比。** Etherpad 上游提供 `createDiffHTML` API。Dopame 版在 Timeslider 新增双修订逐行对比界面，方便查看两次保存之间的正文变化。先保存一行「旧预算」并记下修订号，再把它改成「新预算」，另起一行写「新增议题」并等待保存。打开历史，点「对比修订」，填写两次保存的编号，再点「开始对比」。表格应显示 1 行删除和 2 行新增，两列行号分别对应两版。对比只读取历史正文，可关闭对比并继续回放。[操作步骤](docs/user-guide.md#对比两个历史版本)

- **Markdown 导入和导出。** 把下列示例保存为 `.md`，再从「导入/导出」选择该文件。应看到加粗标题、加粗正文和嵌套列表，且原有的历史修订仍在。

  ~~~markdown
  # 迁移记录

  **已完成** Dopame 打包

  - 核心功能
    - 双窗口协作
  ~~~

  点「导出 Markdown」并保存 `.md` 文件，核对强调和列表。用 Timeslider 选择较早修订再导出，文件应只包含该版本。[操作步骤](docs/user-guide.md#markdown-导入和导出)

- **将历史修订另存为新 Pad。** 在 Timeslider 选择需要保留的版本，点「另存为新 Pad」，输入未使用的名称并创建。新 Pad 应包含所选修订的正文和格式，从此版本开始自己的历史。源 Pad、后续正文和聊天不变；源聊天与旧修订不会复制。只读 Pad 不显示可用的创建操作。[操作步骤](docs/user-guide.md#将历史修订另存为新-pad)

## 与上游的使用差异

- Dopame 版用适配的编辑器和历史页，保留 Etherpad 的文档、修订、协作和聊天数据。可用的快捷键和格式见使用手册。[编辑与历史](docs/user-guide.md#编辑协作和聊天)
- 导入支持 Markdown、HTML、TXT、DOCX 和 `.etherpad`。归档导入会创建新 Pad。实时 Pad 与历史修订都支持 Markdown、HTML、TXT、PDF、DOCX 和 Etherpad 归档导出，文件经系统保存对话框写入所选位置。[导入与导出](docs/user-guide.md#导入与导出)

Markdown 转换使用 Marked 18.4.1，许可证随界面资源安装在 `THIRD-PARTY-LICENSES/marked-LICENSE.md`。
- Dopame 应用内从首页打开分享链接。要让其他设备加入同一 Pad，双方须连接同一个共享服务。只读链接支持查看、回放和导出。[链接操作](docs/user-guide.md#通过链接与另一台设备协作)

### 在不同设备上编辑同一个 Pad

在负责保存共享 Pad 的机器上完成 `bun run prepare:runtime`，然后启动共享服务。将示例 IP 换成服务器的局域网地址，参与者访问 `http://192.168.1.20:9001/`。

```sh
ETHERPAD_SHARED_DATA="$HOME/.local/share/etherpad-shared" \
ETHERPAD_SHARED_HOST=192.168.1.20 \
ETHERPAD_SHARED_PORT=9001 \
  bun run serve:shared
```

`ETHERPAD_SHARED_DATA` 是必填的绝对路径，用于保存数据库、Pad 历史和聊天。监听地址和端口默认是 `127.0.0.1:9001`。局域网协作时，参与者使用同一个可访问的服务器地址。

1. A 在 Dopame 首页填入服务器地址，点「打开分享链接」。首页显示服务器地址后新建 Pad，按提示保存删除令牌，输入一段文字，等状态显示「已同步」。
2. A 在「分享」里复制自动生成的编辑链接。B 在 Dopame 首页粘贴完整链接并点「打开分享链接」，或在普通浏览器中直接打开。B 应看到 A 已保存的文字。
3. A 和 B 各自输入一段文字并发送聊天消息，确认对方自动收到。两端可查看同一份历史并导出 HTML 和 TXT。
4. A 勾选「使用只读链接」，复制新链接。B 打开后可阅读、回放和导出。若要验证关闭 A 后的保存行为，B 使用编辑链接打开 Pad，再关闭 A，B 应仍能保存。

若打不开，先用浏览器访问链接中的服务器首页。也可访问同一地址下的 `/health`，确认服务返回 `status: pass`。服务可达时，确认复制了完整地址，包含 `#` 及其后的内容。保持服务器地址和数据库目录一致，服务重启后仍可使用旧链接。点 Dopame 首页的「返回本地」可切回随包后端，原有本地 Pad 在这里打开。需要把已有的本地 Pad 移到共享服务时，可先导出 `.etherpad` 归档，再从共享服务导入为新 Pad。

已在两台 Dopame 稳定镜像虚拟机和 Chromium 上验证。两台虚拟机经过本地测试网络访问同一服务。[跨设备实测记录](docs/architecture.md#跨设备共享服务)

## 总管

2026-12-10 在 Dopame 1209 镜像上使用 `deepseek-ai/DeepSeek-V4.1-Flash` 复测。总管按控件名称完成五项核心功能，并通过自然语言直接调用全部六个应用 Actions。[1209 总管实测](docs/architecture.md#1209-总管实测)

### 总管能操作

按「核心功能怎么验」走界面。Pad 名称和正文为文本框，加粗、列表、第二窗口和导出为具名按钮，「时间滑块」是滑块，「聊天消息」为文本框。系统保存对话框可按窗口标题识别。在使用默认文件名与位置时，可按 Enter 确认保存。

### 总管能调用

应用在 `acde.config.jsonc` 声明以下动作，页面用 `acde:actions` 注册处理器。先用未占用的 Pad 名称创建测试文档，按页面提示保存删除令牌，再测试其他动作。修订编号从 1 开始，以 Timeslider 显示为准。需要第 3 个修订时，先追加一段正文并等待保存。

| 动作 | 示例参数 | 预期结果 |
| --- | --- | --- |
| `create_formatted_pad` | `{"padId":"score-demo","text":"议题一\n旧预算","boldFirstLine":true,"listType":"unordered"}` | 新建两项无序列表，首项加粗。返回修订编号，页面提示保存删除令牌。 |
| `open_pad_in_second_window` | `{"padId":"score-demo"}` | 在 Dopame 桌面打开同一 Pad 的第二个窗口。两边输入后可在对端看到改动。 |
| `play_pad_history` | `{"padId":"score-demo","revision":1,"endRevision":3}` | 当文档有至少 3 个修订时，从第 1 个修订逐条播放至第 3 个。省略 `endRevision` 时定位到一个修订。 |
| `export_pad` | `{"padId":"score-demo","format":"html"}` | 在系统 Downloads 目录生成 HTML 文件并返回文件名。用 `"format":"text"` 导出 TXT。指定 `revision` 可选历史版本。 |
| `send_pad_chat_message` | `{"padId":"score-demo","text":"已同步本次议题"}` | 发送消息，另一窗口展开聊天可查看。 |
| `compare_pad_revisions` | `{"padId":"score-demo","baseRevision":2,"comparisonRevision":3}` | 打开逐行对比，返回新增、删除和未更改的行数。用实际保存过的两个修订编号。 |

也可以用自然语言验证。例如让总管「新建名为 score-demo 的 Pad，把『议题一』和『旧预算』设为两项无序列表，首项加粗」，随后让它「播放 score-demo 从第 1 到第 3 个修订」或「把 score-demo 的最新正文导出为 HTML」。预期结果见上表。

在本地 Dopame 测试虚拟机运行 `acdev action etherpad play_pad_history '{"padId":"score-demo","revision":1}' --session vm`，可检查系统处理器的返回结果。调用沿用当前 Pad 的访问权限。创建遇到同名 Pad 会返回 `pad_exists`，发送聊天会追加消息，导出会新建带时间戳的文件。回放、对比和打开窗口读取已有 Pad。

## AI 工具

- 使用 OpenAI Codex 辅助移植、编写测试和核对构建流程。
- 使用 `deepseek-ai/DeepSeek-V4.1-Flash` 复测 Dopame 总管的界面操作与 Actions 调用。
