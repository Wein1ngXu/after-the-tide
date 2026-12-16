# 《潮汐之后》技术选型报告 · 2026-12-16

## 项目约束与决定

空 Git 仓库，Windows、Node 26.14、npm 11.21、Chrome 可用。PATH、卸载注册和常用安装目录未找到三款编辑器、微信开发者工具。预算优先投入玩法验证。首发微信，第二目标抖音。首先看小游戏导出与移动端风险，其次看独立开发迭代成本。以下是工程判断，没有同机帧率排名。

| 维度 | Cocos Creator 3.8 LTS | Godot 4 | Unity |
|---|---|---|---|
| 3D 与 2.5D | 正交相机、网格、Canvas 可覆盖三个场景 | Node3D 和 2D 独立，侧视方便 | 3D、正交、UI 工具充分，现阶段用不到复杂渲染 |
| 微信 | 构建面板直接选择微信小游戏，有 wx 运行时适配 | 查到第三方转换链，要单独验证模板与 SDK | 微信团队提供 Unity/团结转换 SDK，需核对具体编辑器与插件版本 |
| 抖音 | 直接导出，有 tt 适配 | 抖音官方有接入插件，需匹配版本 | 官方 WebGL 转换方案，需匹配插件 |
| 手机性能风险 | 控制节点和绘制批次，避免透明海面多层覆盖 | Web 导出需关注 WASM、WebGL 2、内存和模板兼容 | 关注 WASM 加载、首包和堆峰值，需要裁剪 |
| 加载 | Asset Bundle 按场景分组，后续接分包与远端缓存 | PackedScene、ResourceLoader、PCK 需结合转换链 | Addressables / AssetBundle 功能完整，配置较多 |
| Codex 协作 | TS 规则可脱离编辑器测试，场景序列化交给编辑器 | GDScript 和文本场景易改，平台模板需额外维护 | C# 可测，资源引用、插件和导出依赖编辑器 |
| 成本 | 灰模无需付费素材，TS 入门负担低 | MIT，学习引擎与微信适配两部分 | Personal 有资格条件，额外学习构建链与包配置 |

## 验证依据和边界

- 对照 [Creator 下载记录](https://www.cocos.com/creator-download)、[引擎发布记录](https://github.com/cocos/cocos-engine/releases) 和 npm 的 @cocos/creator-types，选择可复查的 3.8.8 基线。远端 3.8.8 tag 指向 411f98df，v3.8.9 为查到的分支，不能据此确定稳定编辑器版本。
- 阅读 [微信发布步骤](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-wechatgame.html)、[抖音发布步骤](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-bytedance-mini-game.html)，对照[抖音平台说明](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/game-engine/cocos-laya-egret)。实际读取该 tag 的 [构建配置](https://github.com/cocos/cocos-engine/blob/3.8.8/cc.config.json)、[微信](https://github.com/cocos/cocos-engine/blob/3.8.8/pal/minigame/wechat.ts) 和 [抖音](https://github.com/cocos/cocos-engine/blob/3.8.8/pal/minigame/bytedance.ts) 源码，核实平台条件、wx 和 tt 对象绑定。[社区分包问题](https://forum.cocos.org/t/topic/173610) 只作为回归线索，首轮先关引擎分离和 WASM 分包。
- 交叉参考 [Godot Web 导出](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html)、[微信转换示例](https://github.com/AnranS/godot_for_minigame)、[抖音 Godot 指引](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/game-engine/godot/godot-engine-integration-guide)、[微信 Unity SDK](https://github.com/wechat-miniprogram/minigame-tuanjie-transform-sdk)、[抖音 Unity 指引](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/game-engine/rd-to-SCgame/open-capacity/sc_webgl_overall) 和 [Unity 计划](https://unity.com/products)。

## 推荐执行方案

正式小游戏优先验证 Creator 3.8.8 + TypeScript。当前用纯 TS 维护数值、房间图和场景描述，本地浏览器以 Three.js 正交 3D 和 2D 界面验证十项灰模操作，打包成可双击的离线入口。只引入一个渲染依赖。代价是后续需把渲染、输入、界面重接 Creator，故不在浏览器做正式材质、持久化或平台 API。

发布能力目前核实到源码。正式锁定前，用 Creator 导出含正交相机、批量方块、触控和跨场景加载的最小工程，先微信后抖音。导入各自开发者工具，记录编辑器、基础库、包大小、冷启动、切后台恢复。至少一台中低端 Android 和一台 iPhone 测 10 次往返后的内存与帧率，目标稳定 30 FPS。若失败，先定位兼容性和批次，保留可移植规则再复评选型。浏览器结果不能替代这一项。
