# Star Hunter 比赛规则与 Etherpad 迁移索引

核对日期为 2026-12-02。此页记录本项目实施和验收必须遵循的官方要求。赛事官方页面与推荐项目清单为准。

## 官方来源

- [Star Hunter 赛事说明](https://0x00.community/zh-CN/events/star-hunter/)
- [Star Hunter 推荐项目清单](https://0x00.community/zh-CN/events/star-hunter/projects/)
- [选手指南](https://0x00.community/zh-CN/events/star-hunter/guide/)
- 用户提供的本地流程副本：`E:\Users\Eric\Desktop\0x00\competition\流程.md`

已直接访问赛事页、推荐项目清单与选手指南。指南要求使用个人 GitHub 账号；每个认领项目由 `0x00-Migration` 创建独立公开仓库。改造放在适配层和 `patches/`，不直接改写 upstream 子模块；README 说明来源、版本、许可证、服务通信和每项核心功能验收步骤。每次 push 会运行 acdev 检查与构建，但最终验收以截止时 `main` 上的源码为准。

## Etherpad 项目卡片

官方推荐清单将 Etherpad 列为 A 档，项目分 30 分，记录为约 18,641 GitHub stars、Apache-2.0。迁移成功的核心功能清单为：

1. 新建 Pad，输入文字并设置加粗、列表等格式。
2. 两个窗口打开同一个 Pad，一边输入另一边实时出现。
3. 时间滑块回放历史版本。
4. 导出为 HTML 和纯文本。
5. 聊天框发的消息另一个窗口收到。

卡片上的迁移提示要求先确认 iframe + `contentEditable` 能否在 Dopame 运行。核心插件可能使用字符串路径动态 `require`，运行源码树必须完整随包；esbuild 是原生程序，前端应预先构建。

官方清单没有把 Etherpad 标成热身项目或不计分项目。项目分只有在干净验收环境中通过全部核心功能后才计入排名。Star 数只是入选门槛，不参与项目分。档位项目分为 A 30、B 20、C 10。加分项目分上限 20，总管能操作 +10、能调用 +15、新功能每个 +5。项目进清单后档位不再修改。

正式赛期为 12 月 4 日至 12 月 10 日。清单在 12 月 2 日开放认领，开赛前每人同时只能认领一个项目，开赛后最多两个。清单开放后可以提前开发，这不改变项目分规则。通过验收的 A 档项目另有 200 元迁移完成奖名额，该奖励和项目排名分是不同项目。

## 迁移验收规则

- 作品必须完整打包界面、后端、运行时和所需程序，并在一台新装、干净的 Dopame OS 上独立运行。只封装远程网页不符合要求。
- 评测 Agent 会按核心功能清单逐项验收，工程师随后逐项人工复核。任一清单项失败，作品不通过验收且没有项目分。
- 验收环境只预装项目卡片“现场安装”栏中声明的服务。数据库和缓存必须随应用打包或使用进程内实现。验收时可联网，但依赖用户填写密钥的第三方接口不能算核心功能。
- 验收按 12 月 4 日正式赛开始时的 Dopame OS 版本执行。正式赛期间不能使用验收环境自测。
- 截止时固定 `main` 分支版本，并按 GitHub 推送时间核对。评测方从源码重新打包。日常 CI 状态、Actions artifact 和本机开发结果不能代替最终源码验收。
- 上游项目迁移必须保留许可证和原作者署名，项目 README 按选手指南模板说明来源、版本、许可证、补丁用途、服务通信、五项功能操作与预期结果、AI 工具。

## 本仓库的复现和交付依据

- [README](../README.md)：源码准备、构建命令、五项人工验收步骤。
- [Etherpad 实现架构](architecture.md)：上游版本固定、适配接口、运行时打包和自动化覆盖范围。
- [原版界面与功能对照记录](original-etherpad-parity-notes.md)：用户反馈、截图观察、iframe 实测结果和已确认的 UI 方向。
- [原版界面与功能对齐计划](superpowers/plans/2026-12-02-etherpad-original-parity.md)：分阶段实现与验收任务。

## Dopame iframe 验证结果

2026-12-02 在 Dopame OS 的原生窗口里打开上游 `/p/:pad` 页面时，原版工具栏能显示，但 ACE 正文停在 `Loading`。最小测试表明 Dopame 当前运行时创建的 iframe，其 `contentWindow` 和 `contentDocument` 均为空，包括 `about:blank`、`srcdoc` 和同源页面。上游 ACE 初始化因此在 `frameReady()` 中对空对象调用 `removeEventListener` 并失败。

本项目继续复用 Etherpad 的数据模型、历史、changeset、作者与聊天 API，在 Dopame 主文档内使用 `contentEditable` 编辑器来适配该运行时限制。编辑器和界面按原版截图对齐。实现不能以远程网页或另一套无关数据存储替代 Etherpad。
