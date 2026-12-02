# AGY 壁纸引擎 (`agy-wallpaper-engine`)

移植自 [`elysia395/dsh-wallpaper-engine`](https://github.com/elysia395/dsh-wallpaper-engine)（MIT License），为 Antigravity 桌面客户端带来本机 Wallpaper Engine 动态壁纸、液态玻璃外观与右上角拉绳吉祥物。

> [!IMPORTANT]
> **免责声明 (Disclaimer)**
>
> - 该插件是从 **DSH** 移植过来的 Antigravity 客户端适配版本，原项目为 [`elysia395/dsh-wallpaper-engine`](https://github.com/elysia395/dsh-wallpaper-engine)，GitHub 原作者是 **`elysia395`**（MIT License）。
> - 内置实时场景/网页渲染引擎 [`webwallgl`](https://www.npmjs.com/package/webwallgl)（位于 `vendor/webwallgl/`）版权归原作者 `oneincase` 所有（MIT License）。
> - 本仓库仅作跨客户端移植适配与学习交流使用，**若有侵权，请联系我将该资源下架！**（可通过提交 GitHub Issue 或联系 [@BluenOrange](https://github.com/BluenOrange)，收到通知后将第一时间下架处理。）

## 功能特性

- **全类型壁纸支持**：内置 `webwallgl@^3.1.1` 实时渲染 **Scene（场景）** 与 **Web（网页）** 壁纸，同时支持 **Video（视频，HTTP 206 Range 流式播放）**、**Picture 幻灯片** 与本地图片/视频上传。
- **拉绳吉祥物与壁纸仓库抽屉**：默认选中 **Gemini**，备用 **Claude** 与 **ChatGPT**，支持自定义 PNG 上传、拖拽定位、下拉拉绳展开右侧液态玻璃抽屉。
- **独立液态玻璃主题与外观预设**：内置 7 套预设，支持逐面透明度/模糊调节与一键开关（关闭后仅保留壁纸，不影响 Obsidian Prism / 原生界面）。
- **扩展能力**：点击/拖尾特效画布（静止自动 0fps）、3D 鼠标视差、自定义字体与光标颜色、会话头像、以及 `Alt+Shift+W` 快捷打开完整设置。
- **零 `app.asar` 侵入**：通过独立本地回环服务（`127.0.0.1`）+ CDP 实时挂载，不修改 `app.asar`，与 `obsidian-prism`、`agy-meme`、`agy-conv-stats`、`agy-codex-effort` 完美共存。

## 环境要求

- **Node.js `>= 22.0.0`**：用于运行守护进程、构建与安装脚本（已内置 `vendor/webwallgl/` 运行时产物，安装无需额外联网拉取依赖）。
- **Antigravity (AGY) 桌面客户端**：需开启本地 CDP 调试端口（存在 `DevToolsActivePort` 文件）以便守护进程实时挂载。
  - Windows：`%APPDATA%\Antigravity\DevToolsActivePort` 或 `%LOCALAPPDATA%\Antigravity\DevToolsActivePort`
  - macOS：`~/Library/Application Support/Antigravity/DevToolsActivePort`
  - Linux：`~/.config/Antigravity/DevToolsActivePort`
- **Steam Wallpaper Engine**（可选）：用于自动扫描本机创意工坊与预设壁纸；未安装也可直接使用内置默认壁纸或上传本地图片/视频。

## 安装到 Antigravity (AGY) 的步骤

### 1. 获取源码并安装插件

打开终端（Windows PowerShell / macOS / Linux），依次执行：

```powershell
# 1) 克隆本仓库到本地工作目录
git clone https://github.com/BluenOrange/agy-wallpaper-engine.git
cd agy-wallpaper-engine

# 2) 构建客户端注入脚本（生成 dist/client-bundle.js）
npm run build

# 3) 部署到 Antigravity 全局插件目录并启动守护进程
npm run install:plugin
```

`npm run install:plugin` 会自动完成以下操作：
- 将插件文件部署到 Antigravity 全局插件目录：
  - **Windows**：`%USERPROFILE%\.gemini\config\plugins\agy-wallpaper-engine`
  - **macOS / Linux**：`~/.gemini/config/plugins/agy-wallpaper-engine`
- 在后台启动守护进程（`sidecars/daemon/main.mjs`），并在 `~/.gemini/antigravity/sidecar_data/agy-wallpaper-engine` 初始化用户配置与上传目录（零 `app.asar` 修改）。

### 2. 验证安装与守护进程状态

```powershell
npm run status
```

确认返回的 JSON 结果中满足：
- `"installed": true`
- `"daemonAlive": true`
- `"health": { "ok": true, ... }`

### 3. 在 Antigravity 中开启 / 确认调试端口（关键）

由于本插件采用**零 `app.asar` 侵入**方案，守护进程会每 `2.5` 秒自动读取 `DevToolsActivePort` 并通过 CDP 将界面挂载到 Antigravity 窗口：

- **情况 A（已存在 `DevToolsActivePort`）**：如果你已经开启调试端口（或配合其他自带 `--remote-debugging-port=0` 维护的插件一起使用），安装完成后无需重启，客户端右上角会自动出现 **Gemini 拉绳吉祥物**，且 Antigravity 的 **插件管理 (Plugins)** 中会显示 **「壁纸引擎」**。
- **情况 B（未出现壁纸/吉祥物，且客户端未开启调试端口）**：请完全退出 Antigravity，并在启动时附加 `--remote-debugging-port=0` 参数重新打开：
  - **Windows**：右键 Antigravity 快捷方式 → **属性** → 在「目标」末尾加一个空格和 `--remote-debugging-port=0` 后启动。
  - **macOS**：终端执行 `open -a "/Applications/Antigravity.app" --args --remote-debugging-port=0`。

### 4. 让 Antigravity AI 助手代装（可选）

也可以直接在 Antigravity 对话框中把本仓库地址 `https://github.com/BluenOrange/agy-wallpaper-engine` 发给 AI，让它帮你克隆仓库并依次执行 `npm run build`、`npm run install:plugin` 和 `npm run status`。

## 常用维护命令

```powershell
# 查看插件与守护进程健康状态
npm run status

# 拉取更新后重新构建并热同步覆盖安装（自动重启守护进程）
git pull
npm run build
npm run install:plugin

# 运行回归冒烟测试（需本地存在 Steam Wallpaper Engine 壁纸用于完整库存校验）
npm test

# 卸载插件（默认保留 ~/.gemini/antigravity/sidecar_data/agy-wallpaper-engine 中的用户配置）
npm run uninstall:plugin
```

> 如需在卸载时一并清除用户配置与上传资产，可执行：  
> `node tools/install-plugin.cjs --uninstall --purge-data`

## 使用入口

- 点击客户端右上角 **拉绳吉祥物** 展开右侧壁纸仓库抽屉，或点击 **完整设置** 进入 6 页签设置中心。
- 按 `Alt+Shift+W` 随时呼出/关闭壁纸引擎设置窗口，或在 Antigravity 原生设置侧栏点击 **壁纸引擎**。

## 更新日志 (Changelog)

- **2026-12-01**：修复聊天栏底部出现黑底渐变遮罩的问题（隐去对话容器底部的 `pointer-events-none` 渐变层，并将玻璃模糊与边框精准作用于 `.surface-composer`，使 `[data-testid="agent-input-box"]` 与 `.surface-composer-card` 保持透明）。

## 目录结构

```text
agy-wallpaper-engine/
├── plugin.json                  # Antigravity 插件清单元数据
├── package.json                 # Node 脚本与依赖声明
├── LICENSE                      # MIT License（保留上游作者版权声明）
├── README.md                    # 插件说明与免责声明
├── assets/                      # 插件图标与拉绳吉祥物素材（Gemini / Claude / ChatGPT）
├── client/                      # 模块化前端注入源码（核心、玻璃层、壁纸层、扩展、拉绳、设置界面）
├── dist/                        # 构建产物（client-bundle.js）
├── scripts/                     # 客户端构建脚本（build-client.mjs）
├── server/                      # 本地 HTTP 媒体服务、设置存储、Steam WE 扫描与用户属性解析
├── sidecars/daemon/             # 常驻守护进程与 CDP 注入器
├── skills/wallpaper-engine/     # Antigravity 内置维护技能文档
├── test/                        # 冒烟测试（smoke.mjs）
├── tools/                       # 安装 / 状态检查 / 卸载脚本（install-plugin.cjs）
├── vendor/webwallgl/            # 内置 WebWallGL 引擎发行文件与 LICENSE
└── webwallgl/                   # 场景/网页壁纸实时渲染宿主页面与降级默认壁纸
```

## 致谢与免责声明 (Credits & Disclaimer)

- **原项目出处**：[`elysia395/dsh-wallpaper-engine`](https://github.com/elysia395/dsh-wallpaper-engine)（GitHub 作者：`elysia395`，MIT License）
- **渲染引擎**：[`webwallgl`](https://www.npmjs.com/package/webwallgl)（MIT License，Copyright (c) 2026 `oneincase`）
- **免责声明**：该插件是从 DSH 移植过来的 Antigravity 适配版本，GitHub 原作者是 `elysia395`。本项目仅用于个人学习与跨客户端体验交流，**若有侵权，请联系我将该资源下架！**
