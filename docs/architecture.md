# Etherpad 在 Dopame OS 中的实现

## 上游源码

应用使用 `upstream/etherpad` 子模块中的 Etherpad `v3.3.22`，固定在提交 `6fd6a8715c1a196087fb21859135e67a0e9125ec`。构建脚本会同时核对版本和提交，再把生产依赖部署到临时目录，并在那里依序应用补丁。子模块中的上游文件保持原样。

固定发布标签对应的提交，可以让不同构建者使用同一份上游源码并复现构建。

## 界面与 Etherpad 数据

`index.html` 和 `src/` 提供适配 Dopame 的界面。上游 ACE 编辑器和历史页面需要访问当前运行时不支持的 iframe 文档，因此应用实现了自己的编辑器、历史滑块、导出预览和聊天面板，同时继续使用 Etherpad 的服务和数据 API。

`adapter/dopame-routes.cjs` 在 Etherpad Express 服务中注册同源路由，通过 Etherpad 内部 API 新建和读写 Pad、读取和恢复修订、读取和追加聊天消息，以及导出 HTML 和纯文本。`adapter/changeset.cjs` 把界面提交的 HTML 转成 Etherpad changeset。同一 Pad 有基于旧修订提交的并发编辑时，适配层会依次合并中间 changeset，再追加修订。服务按 Pad 排队处理写入。

窗口通过 `/updates` 等待修订或聊天变化。保存或发送消息后，Etherpad worker 唤醒等待中的窗口请求；没有变化时，请求最多等待 15 秒再重连。编辑器在输入停顿 180 毫秒后提交内容。服务仍用 Etherpad changeset 合并并发写入，正文修订和聊天记录保存在 RustyDB。

## 后端与多个窗口

`acde.config.jsonc` 允许同时打开多个应用窗口，每个窗口可能有自己的后端进程。在 Dopame OS 中，后端通过 `ACDE_APP_DATA/service/ep.sock` 共用 Etherpad worker。`backend/shared-server.js` 使用 `owner.lock` 上的 `flock`，确保同一时间只有一个 worker 打开 RustyDB。持有服务的窗口关闭后，仍打开的窗口可以接管并启动 worker。应用数据目录还保存数据库、设置、凭据、插件状态、缓存和解包后的 Etherpad 运行时。

Windows 独立预览使用内嵌后端，可用于单窗口检查。完整的多窗口验收需要 Dopame OS 桌面。

## 构建和安装包

`bun run prepare:runtime` 部署 Etherpad 生产依赖，按文件名顺序应用 `patches/*.patch`，并将当前平台的 `runtime.tar.gz` 写入生成目录 `public/etherpad-runtime/`。脚本会在包元数据中记录上游提交、平台、架构和归档哈希，还会把界面文件和适配器（包括更新通知器）复制到 `public/etherpad-ui/`。

`acde.config.jsonc` 使用 Dopame 的 `accessories-text-editor` 系统图标，避免 Dock 依赖包内 SVG 路径。安装包包含这些 `public/` 文件。首次启动时，`backend/server.js` 把 Etherpad 运行时解包到应用数据目录，建立 Etherpad 所需的自引用链接，再启动后端服务。运行期数据保存在应用数据目录，不写入只读安装包。

## 自动化和实机验证

GitHub Actions 使用 Ubuntu 24.04、Node.js 24、Bun 1.4.5 和 acdev 0.1.3。CI 准备运行时、执行六项 Node.js 打包、数据和更新通知测试、运行 `acdev check --platform linux` 和 `acdev build`，最后执行 `tests/etherpad.e2e.ts`。

自动化界面测试覆盖单窗口中新建和格式化 Pad、历史回放、HTML 和纯文本导出、五次远端修订通知、远端聊天通知，以及同一基础修订上的并发编辑。远端修订和聊天都要求在 400 毫秒内显示，并检查两份并发编辑都保留。完整双窗口操作仍需在 Dopame OS 桌面验收。

GitHub Actions 运行 [46774738797](https://github.com/0x00-Migration/app-etherpad-EricEvans-e/actions/runs/46774738797) 通过并验证了提交 `07b5ec3` 的比赛安装包。该运行使用的代码早于本次更新通知改动。工作流上传的安装包保留 30 天。
