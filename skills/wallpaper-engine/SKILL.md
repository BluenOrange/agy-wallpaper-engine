---
name: wallpaper-engine
description: 管理与维护 AGY 壁纸引擎插件（agy-wallpaper-engine）：检查本地 Steam Wallpaper Engine 扫描、守护进程与 HTTP/CDP 挂载状态，构建并同步部署到插件目录，或无痕卸载还原。
---

# AGY 壁纸引擎（wallpaper-engine）维护指南

插件部署目录位于 `~/.gemini/config/plugins/agy-wallpaper-engine`（Windows 为 `%USERPROFILE%\.gemini\config\plugins\agy-wallpaper-engine`），用户配置与上传资产保存在 `~/.gemini/antigravity/sidecar_data/agy-wallpaper-engine`。

## 常用操作

### 1. 检查运行与挂载状态
```powershell
node "$env:USERPROFILE\.gemini\config\plugins\agy-wallpaper-engine\tools\install-plugin.cjs" --status
```
或在源码仓库根目录执行：
```powershell
npm run status
```

### 2. 构建并重新安装同步（在源码仓库根目录执行）
```powershell
npm run build
npm run install:plugin
```

### 3. 运行回归冒烟测试（在源码仓库根目录执行）
```powershell
npm test
```

### 4. 卸载插件（保留用户配置）
```powershell
node "$env:USERPROFILE\.gemini\config\plugins\agy-wallpaper-engine\tools\install-plugin.cjs" --uninstall
```

## 快捷键与设置入口
- 点击右上角 **Gemini 拉绳吉祥物** 打开右侧壁纸仓库抽屉，或点击 **完整设置** 进入 6 页签设置中心。
- 按 `Alt+Shift+W` 随时呼出/关闭壁纸引擎设置窗口，或在 Antigravity 原生设置侧栏点击 **壁纸引擎**。
