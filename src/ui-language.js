const uiLanguage = (() => {
  const english = new Map(Object.entries({
    '实时协作文档': 'Collaborative text editor',
    'Pad 名称': 'Pad name',
    'Pad 名称或分享链接': 'Pad name or share link',
    '新建 Pad': 'New Pad',
    '打开分享链接': 'Open share link',
    '请输入有效的 Etherpad 分享链接。': 'Enter a valid Etherpad share link.',
    '无法连接 Etherpad 共享服务，请检查地址。': 'Could not connect to the shared Etherpad server. Check the address.',
    '返回本地': 'Return to local Pads',
    '最近打开': 'Recently opened',
    'Pad 工具栏': 'Pad toolbar',
    '格式工具栏': 'Formatting toolbar',
    'Pad 操作': 'Pad actions',
    '加粗': 'Bold',
    '加粗 (Ctrl+B)': 'Bold (Ctrl+B)',
    '斜体': 'Italic',
    '斜体 (Ctrl+I)': 'Italic (Ctrl+I)',
    '下划线': 'Underline',
    '下划线 (Ctrl+U)': 'Underline (Ctrl+U)',
    '删除线': 'Strikethrough',
    '有序列表': 'Numbered list',
    '无序列表': 'Bullet list',
    '缩进': 'Indent',
    '减少缩进': 'Outdent',
    '撤销': 'Undo',
    '撤销 (Ctrl+Z)': 'Undo (Ctrl+Z)',
    '重做': 'Redo',
    '重做 (Ctrl+Y)': 'Redo (Ctrl+Y)',
    '清除作者颜色': 'Clear authorship colors',
    '清除整篇的作者颜色': 'Clear authorship colors from the entire Pad',
    '清除当前正文的作者颜色。旧修订仍保留原有颜色。': 'Clear authorship colors from the current Pad. Earlier revisions retain their colors.',
    '清除颜色': 'Clear colors',
    '导入/导出': 'Import and export',
    '打开历史版本': 'Open Timeslider',
    '保存修订': 'Save revision',
    '设置': 'Settings',
    '分享': 'Share',
    '返回首页': 'Home',
    '参与者': 'Participants',
    '正在连接…': 'Connecting…',
    '行号': 'Line numbers',
    '文档正文': 'Pad content',
    '历史版本': 'Revision history',
    '历史回放设置': 'Playback settings',
    '关闭历史回放设置': 'Close playback settings',
    '跟随内容变化': 'Follow content changes',
    '历史版本播放控制': 'Revision playback controls',
    '导出 HTML': 'Export HTML',
    '导出纯文本': 'Export plain text',
    '导出 Markdown': 'Export Markdown',
    '导出此修订 Markdown': 'Export this revision as Markdown',
    'Markdown 导出': 'Markdown export',
    '导出 PDF': 'Export PDF',
    '导出 DOCX': 'Export DOCX',
    '导出此修订 PDF': 'Export this revision as PDF',
    '导出此修订 DOCX': 'Export this revision as DOCX',
    'PDF 导出': 'PDF export',
    'DOCX 导出': 'DOCX export',
    '正在生成文件…': 'Preparing file…',
    '其他窗口已修改 Pad，无法安全撤销这次编辑。': 'The Pad changed in another window. This edit could not be safely undone.',
    '文件已生成 · {0} KB': 'File ready · {0} KB',
    '导出 Etherpad 归档': 'Export Etherpad archive',
    '导出此修订 Etherpad 归档': 'Export this revision as an Etherpad archive',
    'Etherpad 归档': 'Etherpad archive',
    '导出此修订 HTML': 'Export this revision as HTML',
    '导出此修订纯文本': 'Export this revision as plain text',
    '返回实时 Pad': 'Return to live Pad',
    '播放修订': 'Play revisions',
    '暂停修订播放': 'Pause playback',
    '上一个修订': 'Previous revision',
    '下一个修订': 'Next revision',
    '时间滑块': 'Timeline',
    '暂无历史版本': 'No revisions yet',
    '作者颜色': 'Authorship colors',
    '播放速度': 'Playback speed',
    '100 毫秒/条': '100 ms / revision',
    '200 毫秒/条': '200 ms / revision',
    '500 毫秒/条': '500 ms / revision',
    '1000 毫秒/条': '1000 ms / revision',
    '按修订时间': 'Revision timing',
    '历史修订内容': 'Revision content',
    '对比修订': 'Compare revisions',
    '历史版本对比': 'Revision comparison',
    '关闭对比': 'Close comparison',
    '基准版本': 'Base revision',
    '对比版本': 'Target revision',
    '开始对比': 'Compare',
    '逐行差异': 'Line differences',
    '基准行': 'Base line',
    '对比行': 'Target line',
    '变化': 'Change',
    '正文': 'Content',
    '新增': 'Added',
    '删除': 'Removed',
    '未更改': 'Unchanged',
    '空行': 'Blank line',
    '修订 {0} 与 {1}：新增 {2} 行，删除 {3} 行。': 'Revisions {0} and {1}: {2} lines added, {3} removed.',
    '剩余 {0} 行可继续加载。': '{0} more lines are available.',
    '加载更多对比行': 'Load more comparison lines',
    '两个版本的文本相同。': 'The two revisions have identical text.',
    '正在对比修订…': 'Comparing revisions…',
    '选择两个修订以查看逐行变化。': 'Choose two revisions to compare their lines.',
    '请选择有效的修订编号。': 'Choose valid revision numbers.',
    '两个版本差异较大，请选择更接近的修订。': 'These revisions contain too many differences. Choose closer revisions.',
    '无法对比修订：{0}': 'Could not compare revisions. {0}',
    '共享服务需要更新后才能执行此操作。': 'Update the shared Etherpad server before using this operation.',
    '名称、正文或格式选项无效。': 'The Pad name, text or formatting options are invalid.',
    'Pad 名称或修订编号无效。': 'The Pad name or revision number is invalid.',
    'Pad 名称无效。': 'The Pad name is invalid.',
    '无法打开 Pad。': 'Could not open the Pad.',
    '此 Pad 只读。': 'This Pad is read-only.',
    '操作已取消。': 'The operation was cancelled.',
    '请等待当前操作完成。': 'Wait for the current operation to finish.',
    '该名称已被使用，请选择新的 Pad 名称。': 'That name is already in use. Choose another Pad name.',
    '修订编号超出历史范围。': 'The revision number is outside the Pad history.',
    '正在保存导出文件…': 'Saving the exported file…',
    '关闭': 'Close',
    '关闭导入导出': 'Close import and export',
    '导入 HTML、纯文本、Markdown、DOCX 或 Etherpad 归档': 'Import HTML, plain text, Markdown, DOCX or an Etherpad archive',
    '将此修订另存为新 Pad': 'Save this revision as a new Pad',
    '副本将使用修订 {0} 的正文和格式。': 'The copy will use the content and formatting of revision {0}.',
    'Markdown 文件为空。': 'The Markdown file is empty.',
    '无法读取 Markdown 文件，请确认文件使用 UTF-8 编码。': 'Could not read the Markdown file. Check that it is encoded as UTF-8.',
    '创建副本': 'Create copy',
    '另存为新 Pad': 'Save as new Pad',
    '请等待当前历史修订加载完成。': 'Wait for the selected revision to finish loading.',
    '创建副本失败：{0}': 'Could not create the copy. {0}',
    '选择导入文件': 'Choose a file to import',
    '导入 Etherpad 归档': 'Import Etherpad archive',
    '归档的修订历史和聊天记录将导入新的 Pad。': 'Import the archive’s revisions and chat into a new Pad.',
    '新 Pad 名称': 'New Pad name',
    '导入为新 Pad': 'Import as a new Pad',
    '导入文件': 'Import file',
    '下载文件': 'Download file',
    '制作脱敏副本': 'Create redacted copy',
    '电子邮箱': 'Email addresses',
    '中国大陆手机号': 'Mainland China mobile numbers',
    '自定义词（每行一个）': 'Custom terms (one per line)',
    '更新脱敏预览': 'Update redacted preview',
    '脱敏 TXT 导出': 'Redacted TXT export',
    '保存脱敏 TXT': 'Save redacted TXT',
    '[已脱敏]': '[REDACTED]',
    '已替换 {0} 处。请核对预览。': 'Replacements: {0}. Review the preview.',
    '未找到匹配项。请调整脱敏条件。': 'No matches found. Adjust the redaction options.',
    '条件已更改。请更新脱敏预览。': 'Options changed. Update the redacted preview.',
    '关闭设置': 'Close settings',
    '用户设置': 'User settings',
    'Pad 设置': 'Pad settings',
    '显示聊天': 'Show chat',
    '聊天始终显示': 'Always show chat',
    '聊天和参与者合并': 'Combine chat and participants',
    '淡化非活动作者颜色': 'Fade inactive authorship colors',
    '从右向左阅读': 'Read right to left',
    '深色模式': 'Dark mode',
    '字体': 'Font',
    '语言': 'Language',
    '默认': 'Default',
    '对其他用户强制这些设置': 'Enforce these settings for other users',
    '删除 Pad': 'Delete Pad',
    '使用删除令牌删除 Pad': 'Delete Pad with token',
    '关于': 'About',
    '由': 'Powered by',
    '提供': '',
    '分享此 Pad': 'Share this Pad',
    '关闭分享': 'Close sharing',
    '使用只读链接': 'Use a read-only link',
    '此选项只更改下方显示的链接和嵌入代码。请保留可编辑链接。': 'This changes the link and embed code below. Keep the editable link.',
    '链接': 'Link',
    '嵌入 URL': 'Embed URL',
    '复制': 'Copy',
    '保存 Pad 删除令牌': 'Save the Pad deletion token',
    '如果你丢失浏览器会话或更换设备，这是删除此 Pad 的唯一方式。此令牌只会在这里显示一次，请妥善保存。': 'Keep this token so you can delete this Pad if you lose your session or switch devices. It is shown once.',
    '我已保存': 'I saved it',
    '删除此 Pad？': 'Delete this Pad?',
    '删除后，Pad 的正文、历史版本和聊天记录都将无法恢复。': 'Deleting this Pad permanently removes its content, revisions and chat.',
    '删除令牌': 'Deletion token',
    '取消': 'Cancel',
    '确认删除': 'Delete',
    '关闭参与者': 'Close participants',
    '你的名称': 'Your name',
    '在另一窗口打开此 Pad': 'Open this Pad in another window',
    '聊天': 'Chat',
    'Pad 聊天': 'Pad chat',
    '打开聊天': 'Open chat',
    '打开聊天（{0} 条未读）': 'Open chat ({0} unread)',
    '加载更早消息': 'Load earlier messages',
    '聊天记录': 'Chat history',
    '关闭聊天': 'Close chat',
    '收起聊天': 'Minimize chat',
    '收起': 'Minimize',
    '聊天消息': 'Chat message',
    '输入消息…': 'Write a message…',
    '发送': 'Send',
    '作者颜色 {0}': 'Author color {0}',
    '本地更改尚未同步…': 'Local changes are being synced…',
    '还有更改等待同步…': 'More changes are waiting to sync…',
    '已同步 · 实时协作已开启': 'Synced · Live collaboration is active',
    '同步失败：{0}': 'Could not sync. {0}',
    '已连接 · 实时协作已开启': 'Connected · Live collaboration is active',
    '收到其他窗口的更新 · 已同步': 'Synced with another window',
    '连接中断：{0}': 'Disconnected. {0}',
    'Pad 名称仅支持 1–64 位字母、数字、下划线和连字符。': 'Use 1–64 letters, numbers, underscores or hyphens for the Pad name.',
    '正在启动 Etherpad…': 'Starting Etherpad…',
    '连接 Etherpad 超时，请重新打开应用。': 'Etherpad took too long to start. Open the app again.',
    '还有更改尚未保存，请检查连接。': 'Some changes are unsaved. Check your connection.',
    '打开已保存修订 {0}': 'Open saved revision {0}',
    '正在加载第 {0} 个版本…': 'Loading revision {0}…',
    '修订 {0}': 'Revision {0}',
    '修订 {0} / 共 {1}': 'Revision {0} of {1}',
    '未知作者': 'Unknown author',
    '协作者': 'Collaborator',
    '读取历史版本失败：{0}': 'Could not load the revision. {0}',
    'HTML 导出': 'HTML export',
    '纯文本导出': 'Plain text export',
    '已保存 {0}': 'Saved {0}',
    '已开始下载 {0}': 'Downloading {0}',
    '导出失败：{0}': 'Could not export. {0}',
    '文件超过 1 MB': 'This file exceeds 1 MB.',
    '已导入 {0}': 'Imported {0}',
    '导入失败：{0}': 'Could not import. {0}',
    '已复制到剪贴板': 'Copied to clipboard',
    '已复制': 'Copied',
    '请手动选择并复制': 'Select and copy the text manually.',
    '使用删除令牌删除此 Pad？': 'Delete this Pad with the token?',
    '这个修订已经保存': 'This revision is already saved.',
    '已保存修订': 'Revision saved',
    '请在 Dopame OS 桌面打开第二个窗口。': 'Open a second window on the Dopame OS desktop.',
  }))
  const bindings = new WeakMap()
  const attributes = ['aria-label', 'title', 'placeholder']
  let language = 'zh-CN'

  function get(message, ...values) {
    const template = language === 'en' ? (english.get(message) ?? message) : message
    return template.replace(/\{(\d+)\}/g, (placeholder, index) => values[index] ?? placeholder)
  }

  function read(node, attribute) {
    return attribute ? node.getAttribute(attribute) : node.textContent
  }

  function render(node, binding) {
    const value = binding.leading + get(binding.message, ...binding.values) + binding.trailing
    if (read(node, binding.attribute) !== value) {
      if (binding.attribute) node.setAttribute(binding.attribute, value)
      else node.textContent = value
    }
    binding.rendered = value
  }

  function bind(node, attribute, message, values, leading = '', trailing = '') {
    let entries = bindings.get(node)
    if (!entries) bindings.set(node, entries = new Map())
    const binding = {attribute, message, values, leading, trailing}
    entries.set(attribute, binding)
    render(node, binding)
  }

  function walkUi(callback) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    let node = walker.currentNode
    do { callback(node) } while ((node = walker.nextNode()))
  }

  function use(next) {
    const normalized = next === 'en' ? 'en' : 'zh-CN'
    if (normalized === language) return
    language = normalized
    document.documentElement.lang = language
    walkUi((node) => {
      for (const binding of bindings.get(node)?.values() || []) {
        if (read(node, binding.attribute) === binding.rendered) render(node, binding)
      }
    })
  }

  function initialize(initialLanguage) {
    walkUi((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const value = node.nodeValue
        const message = value.trim()
        if (english.has(message)) {
          bind(node, null, message, [], value.match(/^\s*/)[0], value.match(/\s*$/)[0])
        }
      } else {
        for (const attribute of attributes) {
          const message = node.getAttribute(attribute)
          if (english.has(message)) bind(node, attribute, message, [])
        }
      }
    })
    use(initialLanguage)
  }

  return {
    initialize, use, get,
    text: (node, message, ...values) => bind(node, null, message, values),
    label: (node, message, ...values) => bind(node, 'aria-label', message, values),
  }
})()
