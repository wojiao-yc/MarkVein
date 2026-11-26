<div align="center">

[简体中文](README.md) | **English**

<img src="MarkVein.png" width="104" alt="MarkVein icon" />

# MarkVein

**Give your ideas a place. Keep your words your own.**

A local-file Markdown workspace with WYSIWYG editing.<br />
Write, organize, present and share, all from the same document.

<p>
  <img alt="Windows x64" src="https://img.shields.io/badge/Windows-x64-5268ad?style=flat-square" />
  <img alt="Electron 36" src="https://img.shields.io/badge/Electron-36-313844?style=flat-square" />
  <img alt="Vue 3" src="https://img.shields.io/badge/Vue-3-347461?style=flat-square" />
  <img alt="CodeMirror 6" src="https://img.shields.io/badge/CodeMirror-6-7056a3?style=flat-square" />
  <img alt="Experimental" src="https://img.shields.io/badge/status-experimental-697386?style=flat-square" />
</p>

[Download for Windows](https://github.com/wojiao-yc/MarkVein/releases/tag/v0.2.1-preview.1) · [Screenshots](#screenshots) · [Features](#from-an-idea-to-a-finished-document) · [Get started](#get-started) · [The story](#the-story-a-vibe-coding-experiment-six-months-apart) · [Report an issue](https://github.com/wojiao-yc/MarkVein/issues)

</div>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/workspace-dark-en.png" />
  <img src="docs/images/workspace-light-en.png" alt="MarkVein running in English: local files, Markdown editing, equations, tables and a document outline" width="100%" />
</picture>

## From an idea to a finished document

MarkVein reads and writes local `.md` files. Start with plain text, add tables, images, equations, code and document links, then shape it into something ready to read, present or share.

| Write and organize | Read and share |
| :--- | :--- |
| **WYSIWYG editing**: edit directly in the preview and switch to Markdown source whenever you need it | **Three modes**: Source, Preview and Present, from writing to presenting |
| **Tabs and splits**: drag tabs into horizontal, vertical or nested panes, or move them to another window | **Document outline**: navigate headings and drag a section together with its children |
| **Local workspace**: file tree, folder management, autosave and multi-window conflict handling | **Connected notes**: Wiki Links and backlinks, with an option to hide the backlinks panel |
| **Rich content**: syntax-highlighted code, KaTeX math, images, tables, lists and blockquotes | **Numbering and references**: figure, table and equation numbers update as you reorder content |
| **Spreadsheet paste**: review Excel or web tables before converting them or filling a cell range | **Document checks**: inspect resources, references and Markdown, and review fixes before applying them |
| **Content import**: smart paste and a browser extension with conversion previews | **Export**: page previews, PDF and standalone HTML with embedded images, fonts and attachments |

The app also includes six built-in themes, custom accent colors, separate body and code fonts, adjustable editor width, Chinese and English interfaces, and an integrated local PTY terminal.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/images/workspace-light-en.png" alt="Markdown editing in the Default Light theme" /></td>
    <td width="50%"><img src="docs/images/workspace-dark-en.png" alt="Markdown editing in the Graphite theme" /></td>
  </tr>
  <tr>
    <td align="center">Default Light · clear and quiet</td>
    <td align="center">Graphite · charcoal with soft blue accents</td>
  </tr>
</table>

### Beyond the editor

| Multiple documents | Markdown source |
| :---: | :---: |
| [![Side-by-side documents](docs/images/split-en.png)](docs/images/split-en.png) | [![Source editing](docs/images/source-en.png)](docs/images/source-en.png) |
| Arrange tabs and keep references beside your draft | Switch source and preview in the same document |

| Presentation mode | Document tools |
| :---: | :---: |
| [![Chapter-based presentation](docs/images/presentation-en.png)](docs/images/presentation-en.png) | [![Figures and equations inventory](docs/images/tools-en.png)](docs/images/tools-en.png) |
| Present by section with an outline and page navigation | Inspect figures and equations and jump to their source |

| Page preview and export | Six themes |
| :---: | :---: |
| [![PDF and HTML page preview](docs/images/export-en.png)](docs/images/export-en.png) | [![Appearance settings](docs/images/themes-en.png)](docs/images/themes-en.png) |
| Adjust layout before exporting PDF or standalone HTML | Choose a reading palette and personalize the accent color |

| Custom accent color | Applied to your workspace |
| :---: | :---: |
| [![Custom accent color picker](docs/images/custom-color-en.png)](docs/images/custom-color-en.png) | [![Workspace with a custom accent](docs/images/custom-workspace-en.png)](docs/images/custom-workspace-en.png) |
| Choose a color visually or enter HEX and RGB values | Tabs, outlines, selections and controls follow your palette |

| Body and code font settings | Your typography in the editor |
| :---: | :---: |
| [![Font and editor width settings](docs/images/fonts-en.png)](docs/images/fonts-en.png) | [![Georgia body text and Consolas code](docs/images/font-workspace-en.png)](docs/images/font-workspace-en.png) |
| Choose body and code fonts independently, with a shared layout preview | Font choices apply to body text, headings and code |

These are screenshots of the actual app, with English interface labels and sample documents. Click an image to view it at full size. The [Chinese README](README.md) has matching Chinese screenshots.

## Get started

### Download and try it

**[Download MarkVein 0.2.1 for Windows x64](https://github.com/wojiao-yc/MarkVein/releases/download/v0.2.1-preview.1/MarkVein-0.2.1-setup.exe)** · [Release notes and checksums](https://github.com/wojiao-yc/MarkVein/releases/tag/v0.2.1-preview.1)

Run the installer after downloading. You do not need Node.js, Python or the source code. Switch between Chinese and English in Settings.

This is a preview release. The installer is not code-signed, so Windows may show an unknown-publisher notice.

### Develop locally

Install Node.js 20 or a newer supported version, npm and Git, then run these commands in PowerShell:

```powershell
git clone https://github.com/wojiao-yc/MarkVein.git
cd MarkVein/desktop
npm install
npm run dev
```

`npm run dev` starts both Vite and Electron. By default, MarkVein creates a `MarkVein-Workspace` folder in your system Documents directory. You can select another workspace in the app.

The first dependency installation needs internet access. The integrated terminal uses the native `node-pty` module; if installation reports a native build failure, install the build prerequisites indicated by that error.

### Build a Windows EXE

From the `desktop` directory:

```powershell
npm run pack:win
```

The installer is written to:

```text
desktop/dist/MarkVein-0.2.1-setup.exe
```

Share this installer with testers. For an unpacked build, run `npm run pack:dir` and archive the **entire** `desktop/dist/win-unpacked` folder. Recipients can extract it and run `MarkVein.exe`. The first build may download Electron and packaging tools.

### Your first document

1. Create a Markdown file in the file tree or open an existing document.
2. Use **＋** to open a new tab. Drag a tab to an editor edge to create a split.
3. Navigate with the outline and switch between Source, Preview and Present.
4. Inspect content in **Settings → Document Tools**. Open **Settings → General → Document Export** to preview pages and export.

Browser capture requires loading the bundled Chrome / Edge extension. See the [browser import guide](desktop/browser-extension/README.md#english-quick-start) for initial setup.

## The story: a vibe coding experiment six months apart

I started this project on a whim in **late 2025**. The question was simple: **could I build a WYSIWYG Markdown editor entirely through vibe coding, without writing the code myself?**

At first, features came together one by one. As the project grew more complex, though, the AI of the time started losing its grip on the codebase. Some important bugs resisted every attempt at a fix, especially rendering jumps caused by changes in vertical layout. Expanding content, switching to source or scrolling could suddenly shift the view. Those problems became a real barrier to moving forward.

**Just six months later, I came back to the same problems, and AI could solve them with ease.**

That before-and-after experience said more to me than any capability description. Seeing it walk through something that had once stalled the whole project reminded me of that *One-Punch Man* moment:

> **“Excuse me, coming through.”**

<p align="center">
  <img src="docs/images/one-punch-man-excuse-me.png" width="317" alt="The One-Punch Man “excuse me, coming through” scene, using the screenshot supplied by the project author" /><br />
  <sub>“Excuse me, coming through.” — Screenshot supplied by the project author. One-Punch Man: original story by ONE, art by Yusuke Murata. Rights belong to their respective owners.</sub>
</p>

MarkVein has also become a personal record of how AI-assisted programming has changed. Try it out, and feel free to bring specific bugs or ideas to the discussion.

## Development and verification

The renderer uses **Vue 3 + CodeMirror 6 + Vite**. **Electron** provides desktop capabilities, **KaTeX** renders math, and **xterm + node-pty** power the terminal.

```text
MarkVein/
├── docs/images/                  # Localized app screenshots and README images
└── desktop/
    ├── main.cjs                  # Desktop windows, workspace and native capabilities
    ├── preload.cjs               # Desktop IPC bridge
    ├── editor-windows.cjs        # Multi-window and file revision coordination
    ├── document-export.cjs       # PDF, resource access and export
    ├── browser-extension/        # Browser content capture
    ├── renderer-app/src/         # Editor, UI, themes and export layout
    ├── renderer-app/tests/       # Browser UI regression suites
    └── tests/                    # Electron and backend regression suites
```

Run these commands from `desktop`:

```powershell
# Unit tests
node --test renderer-app/src/editor/__tests__/*.test.js tests/*.test.cjs

# Real Electron UI checks; run these suites one at a time
node tests/run-editor-workspace.cjs
node tests/run-document-tools.cjs
npm run test:rendering
npm run test:export

# Production renderer
npm run build:renderer
```

UI suites use isolated workspaces and hidden windows. Results and screenshots go to the Git-ignored `desktop/.rendering-test/` directory. They cover long-document scrolling, content expansion, source round trips, tables, split panes, multi-window saving, document tools and export.

| More detail | Documentation |
| :--- | :--- |
| Tabs, splits and multiple windows | [Editor workspace](desktop/EDITOR-WORKSPACE.md) |
| PDF, pagination and offline HTML | [Document export](desktop/EXPORT.md) |
| Spreadsheet paste, sections and checks | [Document tools](desktop/DOCUMENT-TOOLS.md) |
| Themes, fonts and preferences | [Settings](desktop/SETTINGS.md) |
| Web content and AI answer capture | [Browser import](desktop/browser-extension/README.md) |
| Rendering regression and maintenance constraints | [Testing](desktop/tests/README.md) |

The detailed engineering documents are primarily in Chinese; the browser import guide includes an English quick start.

## Feedback

MarkVein is an experimental project under active iteration. Please report issues through [GitHub Issues](https://github.com/wojiao-yc/MarkVein/issues), with reproduction steps, the mode and theme you used, and a minimal Markdown sample or screenshot when possible.

## Acknowledgments

Thanks to Electron, Vue, CodeMirror, KaTeX, Marked, Prism, xterm, node-pty, pdf-lib and their contributors. The Noto Sans SC fonts used for offline export are documented in the [font notes](desktop/renderer-app/public/export-fonts/README.md) and distributed with their [license](desktop/renderer-app/public/export-fonts/OFL.txt).
