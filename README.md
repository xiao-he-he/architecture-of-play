# 空间与关卡

《建筑视角下的关卡设计》数字阅读网站，以认真编排的书籍为目标。

在线阅读：<https://xiao-he-he.github.io/architecture-of-play/>

暖纸色、朱红强调、Newsreader 英文正文和思源宋体风格中文标题；
正文最多 720px。无滚动入场、视差、渐变或内容卡片。

## 内容

基于工作区提供的 Christopher W. Totten《An Architectural Approach to Level Design》
第二版（CRC Press，2019）。保留英文原文，中文用于界面、章节导航和明确标注的阅读导引。

- 卷首、引言、13 章、结语和原书索引。
- 约 17.5 万英文词、381 幅原书插图、两张可横向阅读的表格。
- 原书印刷页码、完整 PDF 对照入口、练习与可展开尾注。
- 全文搜索、中文术语、段落级跳转、键盘检索。
- 自动记录阅读位置、本地书签、三档字号、深色模式、专注模式。
- 手机目录抽屉、页内目录、前后章导航、图片放大。
- 本地托管字体；搜索在 Web Worker 中进行，无分析统计或第三方服务。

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
`tests/accessibility.spec.ts` 使用 axe-core 检查桌面、手机、深色模式和弹窗。
客观排版检查不能替代真人连续阅读的主观体验评价。

## 更新内容

`public/book/` 是可直接发布的内容资产；`src/` 是阅读界面。
原始工作区 PDF 不会被 Git 收录；网站使用 `public/book/original.pdf`。

安装 Python 的 PyMuPDF 与 Pillow 后，可以从原书重新生成文字和图片：

```sh
python -m pip install PyMuPDF Pillow
python scripts/extract-book.py
```

提取脚本使用文字坐标、字体和原书图注重建结构；插图裁切保留矢量注记。
已存在的插图会复用。`DESIGN.md` 记录了按阶段执行的设计判断。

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
