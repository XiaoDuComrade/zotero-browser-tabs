# Browser Tabs for Zotero 9

在 Zotero 主窗口里打开真正的网页内容标签页。页面位于 Gecko 的 `browser type="content"` 浏览上下文中，不会获得 Zotero 的 chrome 权限。

## 安装

1. 运行 `powershell -ExecutionPolicy Bypass -File .\build.ps1`。
2. Zotero 9 → 工具 → 插件 → 齿轮菜单 → 从文件安装插件。
3. 选择 `dist\browser-tabs-0.1.2.xpi`。

## 使用

- 工具 → 打开浏览器标签页
- 或按 `Ctrl+Alt+B`
- 地址栏支持完整 URL、域名和搜索词。
- 工具栏提供后退、前进、刷新、主页和“在系统浏览器中打开”。

## 当前边界

- 目标是 Zotero 9.x；未声明兼容尚未发布/验证的后续主版本。
- 这是网页查看器，不是完整 Firefox。没有扩展系统、书签管理器或 Zotero Connector 按钮。
- 部分 OAuth/SSO 网站会拒绝嵌入式浏览器；DRM、浏览器扩展、复杂下载流程也可能不可用。
- 当前版本不恢复 Zotero 重启前打开的网页标签。
- 插件使用 Zotero 的内部 `Zotero_Tabs.add()` 接口。该接口当前稳定可用，但不是完整文档化的公共插件 API，升级 Zotero 主版本时应做回归测试。

## 技术路线

1. 用 Zotero 9 bootstrapped plugin (`manifest.json` + `bootstrap.js`) 管理生命周期。
2. 用 `Zotero_Tabs.add({ type: "browser" })` 创建与 PDF 阅读器并列的主标签。
3. 在标签容器里挂载原生 XUL `<browser type="content">`，并启用 `maychangeremoteness`，让 Gecko 按目标 URL 切换到内容进程。
4. 通过 `nsIWebProgressListener` 同步地址、标题、加载和前进/后退状态。
5. 地址栏只生成 HTTP/HTTPS 导航，降低从特权插件 UI 主动触发危险协议的风险。
