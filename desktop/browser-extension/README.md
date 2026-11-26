# 收进 MarkVein / Collect into MarkVein

## 安装（Windows + Chrome / Edge）

1. 更新并启动 MarkVein。打开 **设置 → 通用 → 回答导入 → 打开扩展文件夹**。应用会将扩展复制到当前用户的应用数据目录，升级后可再次点击更新。
2. 打开 `chrome://extensions` 或 `edge://extensions`，启用「开发者模式」，点击「加载已解压的扩展」，选择刚打开的文件夹。不要删除或移动这个文件夹。
3. 复制扩展卡片上的 32 位 ID，回到 MarkVein「回答导入」粘贴并点击「连接」。也可在扩展弹窗的「首次连接桌面应用」复制 ID。
4. 连接操作仅在当前 Windows 用户下注册本机通信程序，不需要管理员权限。注册位置为 `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.markvein.collect`、Microsoft Edge 及 Chromium 对应位置。连接另一个 ID 会替换之前的授权。

## 使用

- 在 ChatGPT / DeepSeek 回答页面点击扩展。默认选择最新回答；也可以勾选多条消息或点击「全部消息」。单条消息和整组消息都按网页顺序导入。
- 网页必须已经加载要采集的内容。收起、尚未加载或虚拟滚动已移除的旧消息无法从 DOM 读取。等待回答生成完成再采集。
- 未识别的页面可以先选中文字，再打开扩展。DeepSeek 等页面改版后，如果只识别到回答，弹窗会提示提问缺失；可以通过页面选区补充。
- 点击「收进 MarkVein」。浏览器获取能够访问的图片，并通过本机通信送入桌面端；桌面应用未运行时会尝试启动。
- 在桌面端检查渲染结果与 Markdown。可直接修改 Markdown，查看标题、表格、代码和公式的结构提示。点击「导入新文档」保存，已有文档不会被覆盖。
- 图片保存为工作区内 `markvein-assets-*` 文件夹里的资源，Markdown 使用相对路径。复制文档时同时复制对应文件夹；交付时在 **设置 → 通用 → 导出与分页预览** 导出 PDF 或独立 HTML，即可打包资源。
- 不能读取、过大或不支持的图片会显示具体原因。保留正文、图片占位和可用的原图链接，检查后再次点击导入即可继续。
- 后续在 **设置 → 文档工具** 检查结构、资源，预览修复，再编辑和导出。

## 智能粘贴

在编辑器粘贴完整的富文本回答或 Markdown，自动显示转换预览；也可从设置中点击「预览剪贴板」。表格单元格中的粘贴仍使用矩形表格粘贴。代码块和公式源码中的粘贴保持原样。插入可以一次撤销；预览期间文档发生改变时会要求重新粘贴，避免覆盖新编辑。

转换读取 HTML 的标题、列表、引用、表格、代码和 KaTeX / MathJax 提供的 LaTeX 注释或属性。缺少公式源码时保留可读文本并提示，不能保证从视觉文本重建原始 LaTeX。合并单元格展开为普通 Markdown 表格；交互图、视频、嵌套表格和特殊文字排版有明确提示。预览不运行网页脚本或下载远程图片。

## 权限与限制

- `activeTab`、`scripting`：只在点击扩展后读取当前页面及选中的回答。
- `nativeMessaging`：发送给本机 `com.markvein.collect`。不上传到任何 MarkVein 服务。
- 无网页常驻脚本、无 `<all_urls>` 权限，不读取浏览器 Cookie 或聊天账号密钥。
- 图片采集可能受登录、跨域或过期地址限制。浏览器能读取的图会直接发送；其余公共 HTTP(S) 图片由桌面端无 Cookie 重试。内网地址不会由桌面端自动下载。
- 每次最多 100 条消息、200 张图片。正文约 2 MB，总消息上限 24 MB，单张图片 10 MB。大对话请分批。
- PNG / JPEG / GIF / WebP / AVIF / BMP 可保存。SVG、Canvas、交互图无法保证还原，会提示补充。
- 本版自动连接支持 Windows。浏览器外壳、私有 API 和账号登录流程没有硬编码依赖；网页结构变更时可用选区采集或智能粘贴。

## 开发与验证

在 `desktop` 中执行 `npm start` 启动。开发版本连接会记录当前 Electron 可执行文件和项目路径；移动项目、重新安装或改用打包版本后，请重新点击「连接」。开发版复制到用户数据目录的扩展也需在修改后重新打开扩展文件夹，并在浏览器管理页点击刷新。

测试：

```text
node --test tests/answer-import.test.cjs
node tests/run-document-tools.cjs
```

本机通信采用浏览器官方长度前缀 JSON 协议，宿主使用应用自带的 Electron Node 运行时，经命名管道送入当前 MarkVein。没有开放本地 HTTP 端口。安装包包含扩展、宿主及后端模块。

卸载扩展可在浏览器管理页「移除」。若还希望清理通信注册，可删除上述当前用户的 `com.markvein.collect` 注册项，以及 MarkVein 用户数据目录中的 `browser-import` 和 `MarkVein-browser-extension` 文件夹。

## English quick start

In MarkVein, open **Settings → General → Answer import → Open extension folder**. Enable Developer mode at `chrome://extensions` or `edge://extensions`, load that folder unpacked, then paste its extension ID into MarkVein and click **Connect**. Keep the folder in place. Windows registration needs no administrator rights.

Click the extension on an AI answer page, choose one answer or several loaded messages, and click **Collect into MarkVein**. Review the conversion in the desktop app and save a new document. If detection fails, select text on the page first. Formula source, images and interactive elements may be unavailable; the review identifies those limitations and preserves readable text/placeholders. Missing images do not prevent import. Use Document Tools for further checks and Export & Page Preview for PDF or standalone HTML delivery.

Official protocol references: [content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts), [native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging).
