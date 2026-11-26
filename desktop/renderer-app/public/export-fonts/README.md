# 离线导出字体

Noto Sans SC，来源：https://github.com/google/fonts/tree/main/ofl/notosanssc

`NotoSansSC-Regular.woff2` 和 `NotoSansSC-Bold.woff2` 使用 FontTools 4.65.0 从上游 `NotoSansSC[wght].ttf` 分别实例化为 400、700 字重，再用 Brotli 1.2.0 压缩。没有按单篇文档裁剪字符集，保留简体中文、拉丁字符及上游覆盖的其它字符。采用静态字体，避免 Chromium 的可变字体 PDF 输出差异。

授权见同目录 `OFL.txt`。独立 HTML 中同时包含字体数据和完整许可证。KaTeX 的字体、排版样式来自项目锁定的 KaTeX 依赖。

上游 TTF SHA-256：`a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`。

对共用字形的兼容字符额外复制字形并保留各自 Unicode 映射，避免 Chromium PDF 的 ToUnicode 映射将普通汉字复制为康熙部首。字形外观、字符覆盖和度量不变。

重新生成（维护时使用，不是应用运行依赖）：

```python
import copy, unicodedata
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
for weight, style in [(400, 'Regular'), (700, 'Bold')]:
    font = TTFont('NotoSansSC[wght].ttf')
    instantiateVariableFont(font, {'wght': weight}, inplace=True)
    cmap, order = font.getBestCmap(), list(font.getGlyphOrder())
    for cp, glyph in list(cmap.items()):
        normalized = unicodedata.normalize('NFKC', chr(cp))
        if len(normalized) != 1 or normalized == chr(cp) or cmap.get(ord(normalized)) != glyph:
            continue
        alias = f'{glyph}.u{cp:04X}'
        font['glyf'][alias] = copy.deepcopy(font['glyf'][glyph])
        font['hmtx'].metrics[alias] = font['hmtx'].metrics[glyph]
        if 'vmtx' in font:
            font['vmtx'].metrics[alias] = font['vmtx'].metrics[glyph]
        order.append(alias)
        for table in font['cmap'].tables:
            if table.isUnicode() and table.cmap.get(cp) == glyph:
                table.cmap[cp] = alias
    font.setGlyphOrder(order)
    font.flavor = 'woff2'
    font.save(f'NotoSansSC-{style}.woff2')
```
