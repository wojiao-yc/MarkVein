# 渲染稳定性回归

在 `desktop` 目录运行：

```powershell
npm run test:rendering
npm run test:semantic -w renderer-app
npm run build:renderer
```

`test:rendering` 使用项目自带 Electron 的真实 Chromium 布局引擎和应用的 Vite/CSS 配置，在隐藏窗口中运行，不读取或修改用户工作区。结果和应用截图写入被 Git 忽略的 `desktop/.rendering-test/`。仅检查应用外壳时可运行 `node tests/run-rendering.cjs --app-only`。

`node tests/run-rendering.cjs --scrollbar-only` 单独验证滚动条：通过 Chromium 调试协议发送真实鼠标按下、移动、停留、反向、释放事件，覆盖百万字符预览/源码、图片/公式/表格全部展开（含 400 行表格）和真实 App。检查每一步的滚动方向、停留与松手后的内容位置、滑块跟随、首尾边界、End 键和轨道点击。它不能用直接赋值 `scrollTop` 或 DOM 合成点击代替。

`node tests/run-rendering.cjs --interaction-only` 验证拖动过程中横向滚动条出现/消失（视口高度变化）仍保持鼠标捕获、未等待布局完成就从末尾快速反向拖动，以及表头/正文行互相拖动、首行拖柄悬停显示和排序撤销/重做。

覆盖百万字符混合文档的虚拟渲染、双向滚动、400 行表格内部滚动、图片/公式/表格源码反复展开与收起、全局源码往返、块前插入和撤销、表格单元格与源码编辑、行内公式编辑、窄布局、主题和只读切换、延迟/损坏图片以及不完整语法。另在真实 App 中点击源码/预览按钮，检查滚动边界、编辑器实例和撤销记录。位置断言容许 3–4 CSS 像素的字体和缩放取整误差；测试显式等待 CodeMirror 测量完成。

维护时需要保持的约束：

- 改变垂直结构的装饰必须由 `presentationDecorationsField` 直接提供，不能从 ViewPlugin 提供块控件，也不能用 CSS 把源码行压成零高度。
- 折叠块使用块级 replacement；展开时使用块级 widget 加可编辑源码。不要给块控件设置垂直 margin，间距使用 padding。
- 编辑区只由 `.cm-scroller` 滚动，上下文档留白属于 `.cm-content`。源码模式复用同一个 EditorShell 和 EditorView。
- 异步尺寸变化需要 `requestMeasure()`；图片加载前保留宽高比，在视口上方改变尺寸时保留后续文本位置。控件卸载必须清理 ResizeObserver 和图片回调。
- 源码切换按文档位置保留块顶端；不要强行滚动到控件下方的源码光标。未编辑、未主动滚动的全局往返恢复原预览锚点。
- `textMetricsExtension` 的外层文本标记让默认字体测量使用普通 `.cm-line`，避免采样标题/代码/带留白的段落后重估整篇文档。实际块高度仍交给 CodeMirror 测量，滚动测试会检查基准字号和行高不随视口变化。
- 右侧滑块由 `scrollbarExtension` 管理手势，滚动容器仍是 `.cm-scroller`。拖动使用当前已补偿位置加鼠标位移，不能在测量回调中重放旧的绝对滚动位置；首尾通过文档位置在测量后定位。原生竖向滑块隐藏，横向滚动保留，销毁或取消拖动必须释放捕获和监听器。
- 滚动区域的尺寸变化必须重新计算握持位置，不能直接取消拖动；从端点反向时必须先完成待处理的端点定位。超出轨道的位移不应累积为返回轨道时的一次额外滚动。
- 表格行拖柄使用包含表头的视觉行索引，单元格编辑仍使用原有 header/body 索引。行重排保留全部单元格内容，列对齐分隔行保持在表头下方；不要把正文行索引混用于拖柄和放置目标。
