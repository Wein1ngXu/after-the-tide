# 潮汐之后 · 阶段 1 试玩

**双击 index.html**，用支持 WebGL 2 的 Chrome 或 Edge 打开。文件可独立复制和离线运行。推荐电脑或横屏。刷新即重置。

1. 左侧选 01 主甲板，选集装箱，点中部空格。按 R 或点旋转，绿色时确认建造。用拆除工具回收。顶部可切换等距、剖面和分层。
2. 右上角下潜探索。用 WASD、方向键或屏幕方向按钮向右下游到橙色菱形。深度约 14 米，靠近后按 E 或点进入泵站。到海面可补氧。
3. 点开门进入相邻房间，点箭头原路返回。入口大厅可离开建筑，回到水下后右上角返回基地。

## 开发

本机验证环境为 Windows、Node 26.14、npm 11.21 和 Chrome。直接试玩无需执行下面的命令。使用 PowerShell，推荐 Node 24 或更高版本以直接运行 TS 规则测试。

```powershell
npm.cmd ci
npm.cmd run verify
```

单独更新试玩版用 `npm.cmd run build`。不要直接编辑生成的 index.html。完整检查会执行类型检查、规则测试、构建、桌面浏览器和触控模拟，浏览器测试使用本机 Chrome，截图写入 .test-output。开发依赖与缓存不需要分发。

## 文档

- [项目设定](docs/PROJECT_BIBLE.md) · [玩法与参数](docs/GAME_DESIGN.md) · [美术方向](docs/ART_DIRECTION.md)
- [引擎选型](docs/ENGINE_SELECTION.md) · [技术架构](docs/TECHNICAL_ARCHITECTURE.md)
- [灰模验收单](docs/GRAYBOX_SPEC.md) · [开发路线](docs/DEVELOPMENT_ROADMAP.md) · [决策记录](docs/DECISIONS_LOG.md)
