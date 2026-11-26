# 设置、主题与阅读字体

2026-09-15：设置窗口采用统一导航、页标题和分隔设置行，减少嵌套卡片。控件、选中状态、字体、边框和背景跟随主题；窄窗口改为横向导航。文档工具仍在设置内，大纲保持原样，导出仍从设置进入。

## 六套内置主题

| 主题 | 风格 |
| --- | --- |
| 素白 / Default Light | 冷白、石墨文字、雾蓝强调色 |
| 石墨 / Graphite | 炭灰、柔白文字、冷蓝强调色 |
| 琥珀纸 / Paper Amber | 暖纸色，舒展宋体 |
| 雾松 / Mist Pine | 冷绿、黑体、清晰留白 |
| 墨蓝 / Ink Tide | 深海墨蓝、明亮蓝色强调 |
| 紫雾 / Violet Mist | 紫灰、衬线、中英混排 |

在 **设置 → 外观** 切换。主题卡片展示背景、侧栏、字体与代码颜色的缩略预览，当前主题显示选中状态。六套主题均可启用自定义强调色；关闭开关恢复主题原色。调色器在开启时展开。导入主题继续使用自己的 CSS 配色规则。

新主题也覆盖终端、菜单、图片 / 公式控件、表格、代码、选择区域及文档工具。英文界面显示英文名称与说明。

## 正文与代码字体

在 **设置 → 编辑器 → 字体与布局** 独立选择：

- 正文：跟随主题、现代黑体、书籍宋体、人文楷体、Georgia 中英混排、等宽正文。正文与标题同步。
- 代码：跟随主题、Consolas、Cascadia Code、JetBrains Mono、Fira Code。代码块与行内代码共用字体设置。
- 中英文预览立即更新；“跟随主题”按钮同时清除两个覆盖项。

字体偏好保存在 `yc-doc.editor-fonts.v1`，切换主题不会覆盖显式选择，损坏或未知配置回退到跟随主题。只使用系统已有字体，未安装的首选字体按列表回退，不下载字体。此设置负责编辑器阅读排版；PDF / HTML 导出继续使用导出面板的字体和排版选项。

字体变化不会重建文档或写入 Markdown；重新测量前后保留可见原文位置，不修改选区与撤销历史。公式仍由 KaTeX 的数学字体绘制。

## 验证

运行 `node --test renderer-app/src/editor/__tests__/*.test.js`、`node tests/run-document-tools.cjs` 与 `node tests/run-rendering.cjs`。设置测试位于 `renderer-app/tests/settings-ui.js`，通过隔离工作区的隐藏 Electron 窗口验证主题、字体、持久化数据、源码往返、长文滚动、撤销与小窗口布局。截图和结果在 `.rendering-test/document-tools/`。

本次 31 项单元测试、18 项设置 / 文档工具界面测试，以及长文与特殊内容渲染回归通过。

## 终端后续方向（本次未实现）

终端：优先做脚本产物预览与插入、代码块结果回填、可复现报告。现有终端具备桌面 PTY、JS worker、Shell / PowerShell 执行基础；Python 需要明确的解释器调度、任务退出状态和产物管理。用户主动运行后再预览插入，不因打开或导入文档而执行代码。

## 智能粘贴与浏览器采集

已实现完整回答转换预览、公式源码提取、结构检查、原始文本切换、可编辑 Markdown 和图片保存。浏览器扩展可选择已加载的单条回答、多条消息或页面选区，保留来源链接后导入新文档。首次安装步骤和限制见 [浏览器导入说明](browser-extension/README.md)。

## 本轮设置调整

- 左上角改用程序图标，移除品牌下方「偏好设置」和页面顶部「工作空间 / 偏好设置」。
- 文档工具使用与其他设置一致的页标题、留白和主题颜色。
- 编辑区宽度改为 520–1160 px 滑杆，附实时文字换行预览；重启后保留选择，变化时维持编辑器阅读位置。
- 设置、导出、表格粘贴和终端选择器使用主题化选项列表，支持方向键、Home / End、回车、Escape、首字母查找及点击外部关闭。
- 导出仍在设置中，右侧仍只有原样的大纲。

本轮验证：31 项编辑器单元测试、6 项导入后端／本机通信测试、28 项设置／文档工具／导入界面测试、22 项渲染回归，以及 PDF 和离线 HTML 全套导出检查。采集器使用受控 ChatGPT / DeepSeek 页面结构验证；未代用户安装到日常浏览器，也未读取登录账号中的真实对话。

参考：[Chrome 页面内容脚本](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts)、[用户触发的 activeTab 权限](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)、[浏览器与桌面应用通信](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)、[KaTeX 输出格式](https://katex.org/docs/options.html)、[ChatGPT 分享链接](https://help.openai.com/en/articles/7925741-chatgpt-shared-links-faq)。


字体与布局现已合并为一组：正文、代码字体选择器与宽度滑杆共用一份标题／正文／代码预览。设置页在页标题下方和主要设置分组之间保留主题色细分隔线；组内选项使用留白区分，不逐行加线。弹出选项先按最终宽度排版，再根据上下可用空间限制高度；短列表自然展开，只有实际溢出的列表显示滚动条。
