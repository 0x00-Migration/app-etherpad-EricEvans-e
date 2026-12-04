# Etherpad 原版界面与功能对齐计划

## 目标

计划实施内容已完成。当前自动化与 Dopame VM 验证结果见[架构与验证记录](../../architecture.md#自动化和实机验证)。

在保留 Dopame 视觉样式的基础上，对齐 Etherpad `v3.3.22` Pad 编辑页的布局与截图可见功能。比赛要求的五项功能继续作为必须验收项。历史入口进入独立 Timeslider 页面，支持拖动浏览、逐条前后移动、连续播放、暂停、播放速度和返回实时 Pad。

用户已确认的截图范围包括顶部格式工具栏、右侧 Pad 操作、Settings 两列选项、Share 的只读链接与嵌入地址、Pad 行号、折叠式聊天和首次创建时的删除令牌提示。按阶段验证和单独提交。比赛在截止时读取 `main`，经完整验证的提交保留历史并进入该分支。

## 上游实现参考

- 工具栏默认配置见 `upstream/etherpad/settings.json.template` 和 `src/node/utils/toolbar.ts`。
- 格式、撤销重做、缩进、清除作者属性、Timeslider、保存修订、弹窗命令见 `src/static/js/pad_editbar.ts`。
- Timeslider 页面结构与播放条见 `src/templates/timeslider.html`、`src/static/js/broadcast_slider.ts` 和 `src/static/js/broadcast.ts`。
- Settings、Share、参与者和删除令牌结构见 `src/templates/pad.html`、`src/static/js/pad_editor.ts`、`src/static/js/pad_userlist.ts` 与 `src/node/db/PadDeletionManager.ts`。

## 运行时约束与已确认路线

2026-12-02 在当前 Dopame OS 上实测，普通 DOM 页面可用，动态创建的 iframe 节点没有 `contentWindow` 和 `contentDocument`。直接运行上游 `/p/:pad` 页面时，Pad 工具栏加载，但 ACE 编辑器初始化在 `frameReady()` 的清理回调中因空 frame document 报错，正文停在 “Loading”。

当前迁移用顶层 `contentEditable` 支持 Dopame OS，继续使用 Etherpad 的数据、changeset 和修订 API。用户确认保留 Dopame 视觉风格，并对齐原版布局及截图中的操作。

## 实施任务

### 1. API 与数据边界

- 添加 Timeslider 元数据接口，返回修订编号、时间、作者名称和颜色、保存修订标记及当前 head。每个修订正文继续通过 Etherpad 历史 API 加载。
- 添加保存修订接口，调用 Etherpad 保存修订 API。Timeslider 与 Pad 工具栏使用同一保存标记数据。
- 添加 Pad settings 读写接口，使用 `Pad.getPadSettings()` 和 `Pad.setPadSettings()`，验证用户设置与 Pad-wide 设置的字段，并按原版权限语义限制 Pad-wide 设置。
- 添加作者在线状态记录与清理。客户端关闭 Pad 或退出前注销，失联状态在租约到期后移除。
- 添加删除令牌的创建、一次性展示和校验删除接口。删除操作由界面确认后执行，服务端验证 Etherpad 删除令牌。
- 扩展只读链接状态，打开后隐藏编辑工具并拒绝写接口。分享对话框显示当前 Pad 链接和嵌入地址。
- 扩展修订 API，支持读取作者属性着色的历史 HTML。编辑区导出 HTML/纯文本继续走 Etherpad 的 HTML/text API。

### 2. Pad 编辑页

- 将编辑页改为窗口宽度布局，顶部工具栏分为左侧格式操作和右侧 Pad 操作，正文使用宽编辑画布和动态行号 gutter，聊天默认折叠在窗口右下角。
- 对齐截图可见的格式操作，包括加粗、斜体、下划线、删除线、有序列表、无序列表、缩进、减少缩进、撤销、重做和清除作者属性。
- 添加原版右侧操作，包括导入/导出、打开独立 Timeslider、保存修订、Settings、Share、返回首页和参与者列表。
- 导入支持 Etherpad 当前适配层能安全处理的 HTML 与纯文本文件。导出保留现有 HTML/TXT 保存流程。
- 保持实时保存、并发 changeset 合并、聊天更新通知和远端选择位置。远端更新到达时不覆盖本地未保存文本或当前选区。
- 设置项包含聊天开关、固定聊天与参与者栏、聊天和参与者合并、作者颜色、淡化非活动作者、行号、从右向左、深色模式、字体和界面语言。Pad-wide 设置使用相同的字段模型并显示独立分栏。
- Share 设置只读链接并生成可复制的 URL 和嵌入代码。编辑链接继续可编辑。
- 删除 Pad 和使用删除令牌删除 Pad 均有独立操作与确认流程。创建 Pad 时显示一次性令牌说明，并确保令牌值不进入日志。

### 3. 独立 Timeslider 页面

- 进入 Timeslider 时保存实时编辑状态，并导航到同一 Pad 的独立回放视图。页面显示 Pad 名、当前修订时间、作者、可拖动时间轨、保存修订标记、播放/暂停、前后修订步进、播放速度、作者颜色和行号设置。
- 每次移动滑块时加载对应修订内容。播放会按选定速度逐条推进，实时模式按修订时间差推进。到达 head 时停止。
- 返回实时 Pad 时回到当前最新正文，不把回放内容写回实时 Pad。
- 在 Timeslider 中保存 HTML/TXT 导出仍导出当前查看修订，并返回 Pad 的操作可用。

### 4. 验收

- 自动化覆盖比赛五项功能、所有可见工具栏操作、设置读取与持久化、只读分享、保存修订、时间拖动与播放、删除令牌验证和删除后的 Pad 不存在。
- 原生 Dopame OS 双窗口验收双向同步、参与者列表、聊天、返回/独立 Timeslider 页面、保存修订标记与 Settings/Share。
- Windows 独立预览复核插入光标、窗口宽度布局、工具提示和可访问名称。
- 运行 Node 打包/数据测试、`acdev check --platform linux`、`acdev check --platform windows`、`acdev build` 与完整 `acdev test`。

## 分阶段提交

1. 已提交 Etherpad 协作更新性能修复 `8ab7b31`。
2. 已提交 Dock 系统图标修复 `b1aad61`。
3. Pad 主界面、工具栏、编辑格式、撤销/重做、行号和折叠聊天作为独立功能提交。
4. 修订元数据、保存修订和独立 Timeslider 播放页面作为独立功能提交。
5. Settings、Pad-wide Settings、Share、Import/Export、作者属性、在线参与者和删除令牌作为独立功能提交。
6. 更新比赛 README 与架构说明，运行 Linux/Windows 构建和完整验收，并单独提交收尾修复。

用户已授权提交并推送。实测结果和已知差异见[原版对照记录](../../original-etherpad-parity-notes.md)。
