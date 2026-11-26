<div align="center">

**简体中文** | [English](README.en.md)

<img src="MarkVein.png" width="104" alt="MarkVein 图标" />

# MarkVein

**让 Markdown 写作，看得见，也留得住。**

一个以本地文件为中心的所见即所得 Markdown 工作区。<br />
写作、整理、演示与交付，在同一份文档里完成。

<p>
  <img alt="Windows x64" src="https://img.shields.io/badge/Windows-x64-5268ad?style=flat-square" />
  <img alt="Electron 36" src="https://img.shields.io/badge/Electron-36-313844?style=flat-square" />
  <img alt="Vue 3" src="https://img.shields.io/badge/Vue-3-347461?style=flat-square" />
  <img alt="CodeMirror 6" src="https://img.shields.io/badge/CodeMirror-6-7056a3?style=flat-square" />
  <img alt="实验性项目" src="https://img.shields.io/badge/status-experimental-697386?style=flat-square" />
</p>

[下载 Windows 试用版](https://github.com/wojiao-yc/MarkVein/releases/tag/v0.2.1-preview.1) · [界面预览](#界面预览) · [功能](#从一个想法到一份完整文档) · [开始使用](#开始使用) · [项目缘起](#项目缘起一次跨越半年的-vibe-coding-实验) · [反馈问题](https://github.com/wojiao-yc/MarkVein/issues)

</div>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/workspace-dark-zh.png" />
  <img src="docs/images/workspace-light-zh.png" alt="MarkVein 实际界面：本地文件树、Markdown 文档、公式、表格与章节大纲" width="100%" />
</picture>

## 从一个想法，到一份完整文档

MarkVein 直接读写本地 `.md` 文件。你可以从普通文字开始，逐步加入表格、图片、公式、代码与文档链接，再将内容整理成适合阅读、演示或分享的成品。

| 写下与组织 | 阅读与交付 |
| :--- | :--- |
| **所见即所得编辑**：预览中直接编辑，随时切回 Markdown 源码 | **三种模式**：源码、预览、展示，覆盖写作与演示 |
| **多标签与分屏**：拖动标签建立左右、上下及嵌套分屏，也能移到新窗口 | **章节大纲**：跟随当前文档导航，拖动标题可移动整章及子章节 |
| **本地工作区**：文件树、文件夹管理、自动保存与多窗口冲突处理 | **文档连接**：Wiki Link 与反向链接；可在设置中隐藏反向链接栏 |
| **丰富内容**：代码高亮、KaTeX 公式、图片、表格、列表与引用 | **编号与引用**：图、表、公式自动编号，文内引用随重排更新 |
| **表格粘贴**：从 Excel 或网页粘贴，预览后转换或覆盖单元格区域 | **文档检查**：检查资源、引用和 Markdown，预览修改后再确认修复 |
| **内容导入**：智能粘贴、浏览器扩展采集与 Markdown 转换预览 | **导出分享**：分页预览、PDF 与内嵌图片、字体和附件的独立 HTML |

另外，应用提供六套内置主题、自定义强调色、正文与代码字体、编辑宽度、中英文界面，以及基于本地 PTY 的内置终端。

## 界面预览

从写下第一段话，到整理章节、展示内容和导出成品，下面按一次写作的过程看看 MarkVein。所有截图都来自实际应用，点击可查看大图。[查看英文界面 →](README.en.md#screenshots)

### 01 · 先把想法写下来

写作时，在预览里直接编辑，标题、表格和公式随输入呈现。需要检查语法或精确调整内容时，切回源码，继续编辑同一份 Markdown。

| 预览：专注内容与排版 | 源码：直接掌握文档结构 |
| :---: | :---: |
| [![预览：专注内容与排版](docs/images/workspace-light-zh.png)](docs/images/workspace-light-zh.png) | [![源码：直接掌握文档结构](docs/images/source-zh.png)](docs/images/source-zh.png) |

### 02 · 资料放在手边，长文理出头绪

对照笔记、整理资料时，把文档拖到旁边分屏打开。章节多了，就用大纲跳转或拖动整章；图表、公式和引用分散在各处时，文档工具可以汇总清单，并带你回到原文位置。

| 分屏：一边写，一边参考 | 文档工具：从清单回到原文 |
| :---: | :---: |
| [![分屏：一边写，一边参考](docs/images/split-zh.png)](docs/images/split-zh.png) | [![文档工具：从清单回到原文](docs/images/tools-zh.png)](docs/images/tools-zh.png) |

### 03 · 写完之后，讲给别人看

需要讲解内容时，切到展示模式，按章节推进。需要交付文件时，先在分页预览里检查纸张、边距和字号，再导出 PDF，或导出内嵌图片、字体与附件的独立 HTML。

| 展示：沿着章节讲清思路 | 导出：先看分页，再分享成品 |
| :---: | :---: |
| [![展示：沿着章节讲清思路](docs/images/presentation-zh.png)](docs/images/presentation-zh.png) | [![导出：先看分页，再分享成品](docs/images/export-zh.png)](docs/images/export-zh.png) |

### 04 · 找到舒服的写作环境

**先选一个底色。** 六套内置主题覆盖明亮、深色和纸感阅读风格。下图是石墨主题的实际编辑效果，以及完整的主题选择页。

| 石墨：安静的深色工作区 | 主题：选择适合自己的阅读底色 |
| :---: | :---: |
| [![石墨：安静的深色工作区](docs/images/workspace-dark-zh.png)](docs/images/workspace-dark-zh.png) | [![主题：选择适合自己的阅读底色](docs/images/themes-zh.png)](docs/images/themes-zh.png) |

**再加一点自己的颜色。** 通过调色板或 HEX／RGB 设定强调色，目录选中项、按钮和工作区会随之变化。左边调色，右边看它在文档里的样子。

| 选择颜色 | 看看它在工作区里的效果 |
| :---: | :---: |
| [![选择颜色](docs/images/custom-color-zh.png)](docs/images/custom-color-zh.png) | [![看看它在工作区里的效果](docs/images/custom-workspace-zh.png)](docs/images/custom-workspace-zh.png) |

**最后，把字调到顺眼。** 正文和代码可以分别选字体，编辑宽度也能一起调整。设置页提供实时排版预览；回到文档，标题、正文和代码会沿用你的选择。示例使用书籍宋体正文和 Consolas 代码字体。

| 选择字体与编辑宽度 | 回到文档，继续写作 |
| :---: | :---: |
| [![选择字体与编辑宽度](docs/images/fonts-zh.png)](docs/images/fonts-zh.png) | [![回到文档，继续写作](docs/images/font-workspace-zh.png)](docs/images/font-workspace-zh.png) |


## 开始使用

### 直接下载试用

**[下载 MarkVein 0.2.1 Windows x64 安装包](https://github.com/wojiao-yc/MarkVein/releases/download/v0.2.1-preview.1/MarkVein-0.2.1-setup.exe)** · [Release 说明与校验文件](https://github.com/wojiao-yc/MarkVein/releases/tag/v0.2.1-preview.1)

下载后运行安装包即可，无需安装 Node.js、Python 或下载源码。应用提供中文和 English 界面，可在设置中切换。

当前发布为试用版，安装包尚未进行代码签名，Windows 可能显示未知发布者提示。

### 本地开发

准备 Node.js 20 或更新的受支持版本、npm 和 Git，在 PowerShell 中执行：

```powershell
git clone https://github.com/wojiao-yc/MarkVein.git
cd MarkVein/desktop
npm install
npm run dev
```

`npm run dev` 会同时启动 Vite 与 Electron。应用默认在系统「文档」目录中创建 `MarkVein-Workspace`，也可以切换到自己的工作区。

首次安装依赖需要联网。内置终端依赖原生模块 `node-pty`；若安装过程提示本地编译失败，请按报错补齐对应的原生构建环境。

### 打包成 Windows EXE

在 `desktop` 目录中运行：

```powershell
npm run pack:win
```

安装包输出到：

```text
desktop/dist/MarkVein-0.2.1-setup.exe
```

将这个安装包发给试用者即可；对方无需安装 Node.js 或下载源码。

需要免安装目录时，运行 `npm run pack:dir`，将生成的 `desktop/dist/win-unpacked` **整个文件夹**压缩后分享，解压后运行 `MarkVein.exe`。首次打包可能下载 Electron 与打包工具。

### 第一次写作

1. 在文件树中新建 Markdown 文件，或打开已有文档。
2. 使用顶部 **＋** 打开新标签，将标签拖到编辑区边缘建立分屏。
3. 在右侧大纲中跳转章节；在源码、预览、展示模式间切换。
4. 在 **设置 → 文档工具** 检查内容，在 **设置 → 通用 → 文档导出** 预览分页并导出。

浏览器采集需要额外加载仓库附带的 Chrome / Edge 扩展，首次连接步骤见[浏览器导入说明](desktop/browser-extension/README.md)。

## 项目缘起：一次跨越半年的 Vibe Coding 实验

这是我在 **2025 年底**一时兴起做的项目。最初的想法很简单：**如果完全不亲自写代码，只靠纯 vibe coding，能不能做出一个所见即所得的 Markdown 编辑器？**

一开始，功能确实一点点长了出来。但随着项目越来越复杂，当时的 AI 逐渐难以掌控整个工程。一些真正影响体验的问题始终改不好，尤其是垂直结构渲染时的跳变：展开内容、切换源码或滚动文档，画面就可能突然跳一下。反复尝试后，这些重要的 bug 成了项目继续往前走的坎。

**结果仅仅半年过去，再回来看，同样的问题，AI 已经能轻松解决了。**

这种前后对比，比任何能力介绍都直观。曾经卡住整个项目的难题，再遇到时，有种《一拳超人》里那句台词的感觉：

> **「借过一下。」**

<p align="center">
  <img src="docs/images/one-punch-man-excuse-me.jpg" width="680" alt="《一拳超人》“抱歉让让，借个过啊”原始静态封面图" /><br />
  <sub>抱歉让让，借个过啊。<a href="https://www.bilibili.com/video/BV1DxePe3Ers/">原图出处</a> · 配图版权归原绘者及相关权利人所有。</sub>
</p>

MarkVein 也因此成为了我观察 AI 编程能力变化的一份记录。欢迎试用，也欢迎带着具体问题来交流。

## 开发与验证

前端使用 **Vue 3 + CodeMirror 6 + Vite**，桌面能力由 **Electron** 提供；公式使用 **KaTeX**，终端使用 **xterm + node-pty**。

```text
MarkVein/
├── docs/images/                  # README 实际界面与配图
└── desktop/
    ├── main.cjs                  # 桌面窗口、工作区与本地能力
    ├── preload.cjs               # 桌面通信桥接
    ├── editor-windows.cjs        # 多窗口与文件版本协调
    ├── document-export.cjs       # PDF、资源读取与导出
    ├── browser-extension/        # 浏览器内容采集扩展
    ├── renderer-app/src/         # 编辑器、界面、主题与导出排版
    ├── renderer-app/tests/       # 浏览器界面回归
    └── tests/                    # Electron 与后端回归
```

在 `desktop` 目录执行：

```powershell
# 单元测试
node --test renderer-app/src/editor/__tests__/*.test.js tests/*.test.cjs

# 实际 Electron 界面回归，建议逐项运行
node tests/run-editor-workspace.cjs
node tests/run-document-tools.cjs
npm run test:rendering
npm run test:export

# 生产构建
npm run build:renderer
```

界面回归使用隔离工作区与隐藏窗口，结果和截图写入被 Git 忽略的 `desktop/.rendering-test/`。覆盖内容包括长文滚动、特殊内容展开、源码往返、表格操作、分屏、多窗口保存、文档工具与导出。

| 进一步了解 | 文档 |
| :--- | :--- |
| 标签、分屏与多窗口 | [编辑工作区](desktop/EDITOR-WORKSPACE.md) |
| PDF、分页与离线 HTML | [文档导出](desktop/EXPORT.md) |
| 表格粘贴、章节整理与内容检查 | [文档工具](desktop/DOCUMENT-TOOLS.md) |
| 主题、字体与界面偏好 | [设置说明](desktop/SETTINGS.md) |
| 采集网页内容与 AI 回答 | [浏览器导入](desktop/browser-extension/README.md) |
| 渲染稳定性与维护约束 | [测试说明](desktop/tests/README.md) |

## 试用与反馈

这是一个持续迭代的实验性项目，欢迎通过 [Issues](https://github.com/wojiao-yc/MarkVein/issues) 反馈体验。请尽量附上复现步骤、使用模式和主题，以及能复现问题的最小 Markdown 示例或截图。

## 致谢

感谢 Electron、Vue、CodeMirror、KaTeX、Marked、Prism、xterm、node-pty、pdf-lib 等项目。离线导出所用 Noto Sans SC 字体的来源与授权见[字体说明](desktop/renderer-app/public/export-fonts/README.md)及[字体许可证](desktop/renderer-app/public/export-fonts/OFL.txt)。
