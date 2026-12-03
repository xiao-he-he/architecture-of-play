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
- 阅读笔记：选中摘录、手动记录、批注、段落定位、备份导入与导出。
- 笔记默认保存本地；主动选择后可署名或匿名共享，并可更新、撤回自己的共享版本。
- 本地托管字体；搜索在 Web Worker 中进行；无分析统计。

## 本地运行

需要 Node.js 22 或以上版本。

```sh
npm ci
npm run dev
```

完整笔记联调还需要在另一终端运行 `npm run notes:test-server`，
并复制 `.env.example` 为 `.env.local`。本地 API 使用持久化 SQLite 模拟 D1，
测试无需 Cloudflare 登录，也不会写入线上笔记。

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
`tests/notes.spec.ts` 检查选中摘录、批注、手动笔记、备份恢复、保存失败、
跨浏览器署名／匿名分享、更新与撤回，以及移动端和键盘访问。
`tests/notes-api.spec.ts` 检查真实数据库读写、幂等、筛选、来源限制和管理权限。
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

阅读内容仍以静态网站托管。共享笔记使用独立的 Cloudflare Worker + D1，
接口和迁移文件位于 `worker/`，数据库不放在 GitHub 仓库里。
浏览器只接收公共接口地址，Cloudflare 和 GitHub 管理密钥不会进入网站。

首次连接线上共享服务（需要已有 Cloudflare 登录）：

```powershell
npx wrangler login --scopes account:read user:read workers:write workers_scripts:write d1:write
./scripts/deploy-notes.ps1
```

部署脚本仅创建或复用 `architecture-of-play-notes` 数据库，执行增量迁移，
部署同名 Worker，并把公共 API 地址写入仓库变量 `NOTES_API_URL`。
随后推送 `main`，GitHub Actions 会使用该地址构建网站。
没有配置共享服务时，界面会明确提示未连接，本地笔记照常使用。

本地笔记存入 `aop-reading-notes-v1`。每条分享使用单独的随机管理凭证，
在上传之前先保存在本地；数据库仅保存凭证的 SHA-256 摘要。
匿名是省略公开署名，不代表经过身份验证。笔记以纯文本显示。
共享更新需要手动确认；编辑本地原稿不会自动上传。
删除已分享的本地笔记会先撤回公共版本，失败时保留本地笔记。
清理浏览器数据前请导出备份，备份包含用于撤回分享的管理凭证，应自行保管。

## 来源与字体

原著、原图与原始 PDF：© 2019 Taylor & Francis Group, LLC，作者 Christopher W. Totten。
原书内容的权利属于原权利人；数字排版不改变其版权归属。

内容组织参考 The Level Design Book：<https://book.leveldesignbook.com/>。
Newsreader 与 Noto Serif SC 字体使用 SIL Open Font License；
对应许可证随本地字体素材保留。
