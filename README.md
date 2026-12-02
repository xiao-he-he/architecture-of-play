# 空间与关卡

《建筑视角下的关卡设计》数字阅读网站，以认真编排的书籍为目标。

在线阅读：<https://xiao-he-he.github.io/architecture-of-play/>

暖纸色、朱红强调、Noto Serif SC 中文正文与标题、Newsreader 英文原文；
正文最多 720px。无滚动入场、视差、渐变或内容卡片。

## 内容

基于工作区提供的 Christopher W. Totten《An Architectural Approach to Level Design》
第二版（CRC Press，2019）。默认阅读完整中文译文，可随时切换英文原文。
中文内容由 AI 辅助翻译，并统一建筑与关卡设计术语。阅读导引独立标注。

- 卷首、引言、13 章、结语和原书索引。
- 约 17.5 万英文词、381 幅原书插图、两张可横向阅读的表格。
- 正文、各级标题、图注、两张表格、练习、访谈、注释与索引提供中文。
- 原书印刷页码、完整 PDF 对照入口、可展开尾注；插图保留原貌。
- 中文全文与英文原文检索、段落级跳转、键盘检索。
- 自动记录阅读位置、本地书签、语言切换、三档字号、深色与专注模式。
- 中文正文首行缩进两字符；被跨页插图打断的同一段落连续排版。
- 手机目录抽屉、页内目录、前后章导航、图片放大。
- 本地托管字体；搜索在 Web Worker 中进行；运行时无分析统计或第三方服务。

## 本地运行

需要 Node.js 22 或以上版本。

```sh
npm ci
npm run dev
```

生产构建与验证：

```sh
npm run build
npx playwright install chromium
npm test
npm run preview
```

`tests/reading.spec.ts` 验证正文与素材完整性、搜索跳转、断点续读、书签、
注释、图片放大、章节切换、窄屏布局、主题偏好和减少动态效果设置。
`tests/translation.spec.ts` 验证全书翻译完整性、原文对应、脚注和强调标记、
中文缩进、英文术语搜索及语言切换后的阅读位置。
`tests/accessibility.spec.ts` 使用 axe-core 检查桌面、手机、深色模式和弹窗。
客观排版检查不能替代真人连续阅读的主观体验评价。

## 更新内容

`public/book/` 是中文阅读数据；`public/book/en/` 是逐段对应的原文。
`src/` 是阅读界面，中文与原文共享段落编号、图像路径和原书页码。
原始工作区 PDF 不会被 Git 收录；网站使用 `public/book/original.pdf`。

仅在替换原书或调整提取规则时，重新生成英文文字和图片（此操作会覆盖当前中文数据）：

```sh
python -m pip install PyMuPDF Pillow
python scripts/extract-book.py
```

提取脚本使用文字坐标、字体和原书图注重建结构；插图裁切保留矢量注记。
已存在的插图会复用。`DESIGN.md` 记录了按阶段执行的设计判断。

翻译流程按段落分批，可从中断位置继续。需要 Python `requests`、
已有服务商的 `OPENAI_API_KEY`，以及 `BOOK_TRANSLATION_API_BASE`、
`BOOK_TRANSLATION_MODEL`，或本机已有的 Codex 服务商配置：

```sh
python scripts/translate-book.py run --workers 6
python scripts/translate-book.py status
python scripts/translate-book.py finalize
python scripts/subset-font.py
```

`scripts/translation-glossary.json` 统一术语与重点标题。
批次缓存放在被忽略的 `tmp/translations/`，密钥不进入代码或发布资产。
字体子集脚本需要 `fonttools[woff]` 与 `tmp/fonts/noto-serif-sc.ttf`。

## GitHub Pages

`.github/workflows/deploy.yml` 在推送 `main` 时执行浏览器测试、构建及部署。
仓库的 Pages 发布来源需要为 **GitHub Actions**。
使用哈希路由和相对资源路径，项目子目录下也可直接刷新、分享章节与段落链接。

网站不需要数据库、服务端密钥或付费托管。

## 来源与字体

原著、原图与原始 PDF：© 2019 Taylor & Francis Group, LLC，作者 Christopher W. Totten。
原书内容的权利属于原权利人；数字排版不改变其版权归属。

内容组织参考 The Level Design Book：<https://book.leveldesignbook.com/>。
Newsreader 与 Noto Serif SC 字体使用 SIL Open Font License；
对应许可证随本地字体素材保留。
