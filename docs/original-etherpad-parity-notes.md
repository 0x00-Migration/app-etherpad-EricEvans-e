# 原版 Etherpad 对照记录

## 反馈来源

2026-12-02，用户提供了 Etherpad `v3.3.22` 原版 Pad 页面截图，并指出当前 Dopame 迁移版视觉效果较差、功能不完整、界面没有对齐原项目，时间滑块没有达到回放历史版本的预期。

用户希望先体验迁移前的上游程序，查看原版功能，再与 Dopame 版本逐项比较，由用户指出差异后再进行改进。

## 原版截图中可见的界面

- 顶部编辑工具栏包含加粗、斜体、下划线、删除线、有序列表、无序列表、缩进、减少缩进、撤销、重做和作者显示控制。
- 右侧有协作、时间滑块、收藏、设置、分享、首页和参与者入口。
- Pad 正文使用带行号的宽编辑区。聊天默认收在右下角入口。
- 首次打开时会提示用户保存 Pad 删除令牌。
- Settings 以 User Settings 与 Pad-wide Settings 双列呈现，提供聊天、作者颜色、行号、RTL、深色模式、字体与语言选项，并显示删除与 About 区域。
- Share 面板提供只读链接开关、Pad 链接和嵌入 URL。

截图用于记录界面与交互基准，不保存截图中的令牌内容。

## 已确认的问题

1. 当前 Dopame 编辑器需要按原版重新核对布局、工具栏和主要操作入口。
2. 时间滑块需要提供可用的历史版本回放。用户当前体验认为这项功能尚未完成。
3. 当前核心验收通过不能替代原项目体验对照。后续应在原版和 Dopame 版本中完成相同操作，再整理差异清单。

## Dopame iframe 能力验证

2026-12-02 在当前 Dopame OS 虚拟机中直接打开 Etherpad `/p/etherpad-manual-qa`，原版 Pad 模板和工具栏能加载，ACE 正文停留在 “Loading”。控制台报错为 `TypeError: Cannot read properties of null (reading 'removeEventListener')`，堆栈来自上游 `ace.ts` 的 iframe `frameReady()` 清理回调。

在同一 Dopame 页面动态创建 `<iframe src="about:blank">` 后，iframe 节点存在，但 `contentWindow` 和 `contentDocument` 均为空，不能访问 iframe 内的 contentEditable 文档。这是运行时 iframe 文档能力限制，当前上游 ACE 编辑器不能直接启动。

用户确认使用 Dopame 风格，并对齐原版布局与操作。当前适配层使用顶层 `contentEditable`，复用 Etherpad 的数据、changeset 与修订 API。

## 已确认的优化方向

- 保留 Dopame 的配色与控件风格，对齐 Etherpad 原版的布局和操作。
- 先完成比赛五项功能，再补齐原版截图中可见的工具栏、设置和分享功能。
- Timeslider 使用独立页面，具备时间/修订滑块和播放控制。
- Settings 与 Share 页面按用户提供的两张原版截图逐项复刻功能。
- 原版 Timeslider 的历史回放不能简化为静态版本预览。
- Dopame Dock 曾因图标 SVG 路径不可用而显示空图标。配置切换为系统 `accessories-text-editor` 图标后，新构建不再打包该 SVG，Dock 实测显示图标。

## 开发 VM 实测与已知差异

- 2026-12-03 在新建 Pad 实测了比赛五项功能。Timeslider 使用单独的回放视图和带修订号的应用内链接，支持拖动滑块、步进、播放、暂停和按当前修订导出。[验证记录](architecture.md)
- 用户设置支持聊天布局、行号、RTL、深色模式、字体和中英文切换。离线作者背景可淡化，同一作者只要还有一个窗口在线，就保持在线状态。
- 分享面板提供可编辑链接、只读链接和嵌入代码。当前设备上的 Dopame 应用可在首页打开分享链接。跨设备连接和在外部站点嵌入取决于服务可达性。应用后端位于 Dopame 的同源代理内。
- 弹出面板与聊天采用 Colibris 的右侧缩放、透明度和 300 毫秒缓动参数，减少动态效果设置会缩短过渡。当前实现处理展开，关闭后立即隐藏。
- 原版 ACE 的跨编辑器插件和操作仍需逐项核验。当前桌面适配的文档、历史和聊天已保存到 Etherpad，导入和导出格式以界面列出的 HTML 和 TXT 为准。
