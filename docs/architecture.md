# Etherpad 在 Dopame OS 中的实现

## 上游源码

应用使用 `upstream/etherpad` 子模块中的 Etherpad `v3.3.22`，固定在提交 `6fd6a8715c1a196087fb21859135e67a0e9125ec`。构建脚本会同时核对版本和提交，再把生产依赖部署到临时目录，并在那里依序应用补丁。子模块中的上游文件保持原样。

固定发布标签对应的提交，可以让不同构建者使用同一份上游源码并复现构建。

## 界面与 Etherpad 数据

`index.html` 和 `src/` 提供适配 Dopame 的界面。上游 ACE 编辑器和历史页面需要访问当前运行时不支持的 iframe 文档，因此应用实现了自己的编辑器、独立 Timeslider 视图、导出预览和聊天面板，同时继续使用 Etherpad 的服务和数据 API。Timeslider 打开时读取修订范围，播放逐条等待修订加载完成。历史 URL 保留正在查看的修订，返回实时 Pad 后继续使用最新文档。固定聊天与聊天和参与者合并设置在重开 Pad 时重新应用。

`adapter/dopame-routes.cjs` 在 Etherpad Express 服务中注册同源路由，通过 Etherpad 内部 API 新建和读写 Pad、读取和恢复修订、读取和追加聊天消息，以及导出 HTML 和纯文本。修订号传入历史 HTML 导出前会转换成数字，避免 Etherpad 将字符串修订号当作范围边界。HTML 导入器会为原版编辑器追加空段落，适配层保存普通编辑时会去掉这段导入填充，保留用户实际输入的空行。`adapter/changeset.cjs` 把界面提交的 HTML 转成 Etherpad changeset。同一 Pad 有基于旧修订提交的并发编辑时，适配层会依次合并中间 changeset，再追加修订。服务按 Pad 排队处理写入。

窗口通过 `/updates` 等待修订或聊天变化。保存或发送消息后，Etherpad worker 唤醒等待中的窗口请求。没有变化时，请求最多等待 15 秒再重连。编辑器在输入停顿 180 毫秒后提交内容。服务用 Etherpad changeset 合并并发写入，正文修订和聊天记录保存在 RustyDB。

打开 Pad 时，界面按 `chatHead` 分开加载历史消息和订阅新消息。`GET /dopame/api/pads/:padId/chat?before=…&limit=…` 初次读取最近 100 条，之后向前按 20 条一页翻阅。游标沿用 Etherpad 的消息索引，跳过缺失的旧记录。发消息时，Etherpad 的 `ChatMessage.customMetadata` 记录发送窗口，会话身份相同的两个窗口也能分别显示未读。向聊天顶部插入旧记录时，界面按列表高度变化维持阅读位置。收到新消息时，只在列表接近底部的情况下跟随到底部。

## 后端与多个窗口

`acde.config.jsonc` 允许同时打开多个应用窗口，每个窗口可能有自己的后端进程。在 Dopame OS 中，后端通过 `ACDE_APP_DATA/service/ep.sock` 共用 Etherpad worker。`backend/shared-server.js` 使用 `owner.lock` 上的 `flock`，确保同一时间只有一个 worker 打开 RustyDB。持有服务的窗口关闭后，仍打开的窗口可以接管并启动 worker。应用数据目录还保存数据库、设置、凭据、插件状态、缓存和解包后的 Etherpad 运行时。

Windows 独立预览使用内嵌后端，可用于单窗口检查。完整的多窗口验收需要 Dopame OS 桌面。

## 构建和安装包

`bun run prepare:runtime` 部署 Etherpad 生产依赖，按文件名顺序应用 `patches/*.patch`，并将当前平台的 `runtime.tar.gz` 写入生成目录 `public/etherpad-runtime/`。脚本在包元数据中记录上游提交、平台、架构和归档哈希，再把界面和适配器复制到 `public/etherpad-ui/`。

构建时用 esbuild 处理应用 CSS 并内联到生成页。应用启动后挂载这份样式。编辑器从 DOM 结构计算行号，历史页从修订的纯文本计算行号。两处都避免在更新正文时同步读取布局。作者颜色从 Etherpad 生成的 CSS 规则提取，应用到每段带作者标记的正文。历史接口按请求还原单个修订，读取该修订对应的作者和时间。

历史页从随包的 Etherpad 静态资源读取字体。字体、行号、播放速度和是否跟随内容变化由用户分别设置。开启跟随时，当某一修订改动的文本行超出当前可见范围，正文滚动到该行，标题和播放控制仍留在窗口顶部。历史页复用实时 Pad 的用户与 Pad 设置面板和分享面板。分享链接附带当前修订。只读链接通过 `/read-only/:readOnlyId` 打开，返回时回到只读正文。

实时正文和历史修订都使用 Etherpad 的 HTML 和 TXT 文档导出器。HTML 带文档声明、UTF-8 编码与标题。TXT 导出将列表层级转成缩进和列表标记。

应用调用 Etherpad 原生归档导入器和导出器读写 `.etherpad` 文件。归档导入必须使用尚未存在的 Pad 名称。上游导入器先验证归档记录，再写入正文、修订、聊天和作者记录。历史归档截至所选修订，使用上游的聊天时间界限，并过滤较晚的修订书签。

实时 Pad 和 Timeslider 使用 Etherpad 的进程内转换器生成 PDF 和 DOCX，界面以二进制写入系统文件选择器。DOCX 导入复用上游的 Mammoth 转换器，解析后写入现有 Pad 修订。Dopame VM 已验证 DOCX 保存和导回，以及历史 PDF 只包含所选修订的文字。

PDF 遇到使用标准字体的中文片段时，嵌入随运行包分发的 Noto Sans SC 普通或粗体字形。斜体保留倾斜样式，英文字段继续使用上游字体。构建测试核对字体和 SIL Open Font License，导出测试检查嵌入字体及 Unicode 映射。[字体来源和许可证](../assets/pdf-fonts/README.md)

清除作者颜色通过 Pad 的 `/authorship` 接口保存仅变更作者属性的修订。局部清除按原修订的文本映射选区，跳过 Etherpad 内部的列表标记。与其他编辑并发时，适配层通过 changeset 合并，两种操作使用同一写入队列。撤销和重做反向应用对应的作者属性修订。

自动保存可以在一个请求中提交多项本地编辑。后端为各操作写入独立的 Etherpad 修订，窗口按修订撤销和重做。回放反向变更时会合入其他窗口的修改。正文不变的格式操作使用属性变更，保留原字符和作者归属。

修订记录包含保存请求 ID 和操作序号。连接中断后可重发同一请求，后端通过已保存的记录继续处理剩余操作。如果收到保存响应前用户继续编辑，下一次保存会用返回的 changeset 将本地草稿与远端正文对齐。

`acde.config.jsonc` 使用 Dopame 的 `accessories-text-editor` 系统图标，避免 Dock 依赖包内 SVG 路径。安装包包含这些 `public/` 文件。首次启动时，`backend/server.js` 把 Etherpad 运行时解包到应用数据目录，建立 Etherpad 所需的自引用链接，再启动后端服务。运行期数据保存在应用数据目录，不写入只读安装包。

## 自动化和实机验证

GitHub Actions 使用 Ubuntu 24.04、Node.js 24、Bun 1.4.5 和 acdev 0.1.3。CI 准备运行时、执行六项 Node.js 打包、数据和更新通知测试、运行 `acdev check --platform linux` 和 `acdev build`，最后执行 `tests/etherpad.e2e.ts`。

自动化界面测试覆盖生成首页的内联样式、新建 Pad、编辑器首字符与保存重试、加粗和列表格式、撤销重做、行号、聊天折叠、保存修订、历史预览作者着色、时间滑块拖动与播放、慢速修订请求下不跳过版本、返回实时 Pad、HTML 和纯文本导出、Settings、固定聊天偏好重开后恢复、聊天与参与者合并布局、只读 Share、五次远端修订通知、远端聊天通知、更新轮询瞬时失败后的连接状态恢复，以及同一基础修订上的并发编辑。远端修订和聊天都要求在 400 毫秒内显示，并检查两份并发编辑都保留。单窗口自动化不替代 Dopame 桌面的双窗口实机验收。

2026-12-03 在本地 Dopame OS x86-64 开发 VM 安装 Linux 构建。测试使用新建的 `vm-release-qa-20261203`，实测加粗和列表、双窗口双向编辑、跨窗口聊天、鼠标拖动历史滑块、按顺序播放修订、历史链接重载，以及经系统对话框保存 HTML 和 TXT。关闭先启动的窗口后，另一个窗口接管共享 worker，`/health` 返回 200，正文和聊天记录仍可读取。该轮日志未再出现 Stylo panic。正式验收将由赛事方在干净环境中复建。

同日在另一个全新 Dopame OS x86-64 开发 VM 中安装了提交 `56a1db9` 的 CI 包。用一个没有 Etherpad 数据的新账户，从应用菜单启动。实测通过键盘换行并分别加粗两行，两行转换为独立列表项，两个窗口双向编辑与跨窗聊天，历史滑块回退和 8 个修订的顺序播放，以及通过系统对话框保存并检查 HTML 与 TXT。环境只安装了比赛应用及桌面测试工具，Etherpad 首次启动自动解包并使用系统自带依赖。[对应 CI 包](https://github.com/0x00-Migration/app-etherpad-EricEvans-e/actions/runs/46965796876)

2026-12-03 将聊天改动随 Linux 构建安装到本地 Dopame 开发 VM。两个窗口相互输入和收发消息，折叠时收到的消息计为未读。重开同一 Pad 后从 105 条历史消息中加载末尾 100 条，向上翻阅时另一窗口发送新消息，当前滚动位置保持在原处。加载旧消息后，标题栏的收起按钮仍可点击。此次还实测了键盘输入、加粗和列表、从第 0 到第 9 个修订的顺序播放，以及经系统保存对话框导出并检查 HTML 和 TXT 文件。聊天回归测试同时在 Linux 与 Windows 的 acdev 0.1.3 上通过。

同日在开发 VM 的第 8 个修订打开两列设置，复制只读历史链接，在应用首页粘贴后跳回修订 8。重载后仍显示该修订，并保留只读状态。自动化还覆盖可编辑历史链接和关闭弹层后恢复焦点。

GitHub Actions 上传的安装包保留 30 天。[构建记录](https://github.com/0x00-Migration/app-etherpad-EricEvans-e/actions)
