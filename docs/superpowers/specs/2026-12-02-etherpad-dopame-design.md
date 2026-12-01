# Etherpad for Dopame 迁移设计

## 目标

在 Dopame 中交付可运行的 Etherpad 单机应用，保留 Etherpad 的原生编辑、Socket.IO 协作、时间滑块、导出和聊天能力，并按 0x00 Star Hunter 比赛的仓库结构、许可证和 README 要求提交。

## 范围与验收

1. 新建 pad，输入文字，并能使用加粗和列表格式。
2. 同一个 Etherpad 应用的两个窗口打开同一 pad；一侧编辑后另一侧实时收到更新。
3. 可以用时间滑块浏览 pad 历史版本。
4. 可以从 Etherpad 页面导出 HTML 和纯文本。
5. 一个窗口发送聊天消息，另一窗口收到消息。

逐条操作步骤和预期结果写入项目根目录 README，作为现场验收清单。

## 上游与许可证

- 上游：`https://github.com/ether/etherpad`。
- 人工可读版本：正式发布标签 `v3.3.22`。
- 可复现来源：子模块 gitlink 固定为 `v3.3.22` 指向的提交；子模块本身保持干净，适配变更放在 `patches/`。
- 复制上游 Apache-2.0 LICENSE，并在 README 标明上游地址、标签、提交和适配补丁。

## 架构

- Etherpad 按推荐结构作为 `upstream/etherpad` 子模块。
- 构建脚本在临时部署副本上运行生产依赖部署并应用 `patches/`；不直接改写子模块文件。打包产物写入被忽略的 `public/etherpad-runtime/`。
- 当前仓库与比赛 CI 固定使用的 acdev 0.1.3 配置 schema 接受 `backend.entry`、`backend.port` 和静态 `public` 目录，但不接受 `backend.files`。因此把随包只读 Etherpad 运行时暂存到 `public/etherpad-runtime/`，并用 README 记录这一兼容原因和构建命令；不向 config 填入会被 `acdev check` 拒绝的字段。
- app backend 使用 Node HTTP server 监听 acdev 配置的应用端口，并在同一进程内调用 Etherpad 的 `start()`。这样 Etherpad 的 Express 与 Socket.IO 共用 acdev 的私有监听适配，WebSocket 不绕过 Dopame，也不依赖固定主机 TCP 端口。
- 应用配置 `entry: "/"`，由 Etherpad backend 提供主页、pad、timeslider 和导出路由；启用 `multiple: true`，确保多个窗口访问同一个后端实例和数据库。
- `ACDE_APP_DATA` 存放应用配置、数据库、会话密钥、插件安装状态、插件目录和运行缓存。随包源文件与生产依赖只读。
- 后端最后一个窗口关闭时调用 Etherpad 的 `stop()`，清理 Socket.IO、HTTP 和数据库资源。

## 适配原则

- 保留 Etherpad 上游 UI 和协作协议，避免重写编辑器或另造实时同步机制。
- 补丁仅重定向上游默认写入只读安装目录的路径，并确保生产缓存目录可写。
- 外部插件在线安装不作为核心验收依赖；核心 Etherpad 不预装额外插件。
- 默认只在本机 Dopame app 窗口内提供服务；不创建公网监听或固定 TCP 端口。

## 构建和验证

- 使用 Node.js 24、Corepack 管理的 pnpm 12.4.2 安装上游依赖。
- 构建前由仓库脚本生成生产部署目录、应用补丁和自引用模块链接。
- CI 初始化子模块，运行 `bun install`、生产运行时准备、`acdev check --platform linux` 和 `acdev build`。
- 开发机完成五项功能的运行验收；acdev 自动化用例覆盖可稳定定位的创建、格式、timeslider、导出、聊天和双窗口同步行为。

## 关键提交

1. 设计、计划和上游固定版本。
2. 可复现的运行时准备与 acdev backend 启动。
3. 完整五项功能验收、README 和比赛构建流程。