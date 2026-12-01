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

- **Node.js `>= 22.0.0`**（用于运行守护进程、构建与安装脚本；内置 `vendor/webwallgl` 运行时产物，安装无需额外联网拉取依赖）
- **Antigravity 桌面客户端**（需开启/存在 CDP `DevToolsActivePort` 以便守护进程实时挂载）
- **Steam Wallpaper Engine**（可选；用于自动扫描本地创意工坊与预设壁纸，也支持直接上传本地图片/视频）

## 安装与常用命令

```powershell
git clone https://github.com/BluenOrange/agy-wallpaper-engine.git
cd agy-wallpaper-engine

# 构建客户端 bundle（生成 dist/client-bundle.js）
npm run build

# 部署插件到 ~/.gemini/config/plugins/agy-wallpaper-engine 并启动守护进程
npm run install:plugin

# 检查插件安装与守护进程健康状态
npm run status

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
