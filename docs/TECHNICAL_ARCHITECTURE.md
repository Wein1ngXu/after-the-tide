# 技术架构 · 阶段 1

## 分层

| 位置 | 职责 |
|---|---|
| src/core/base.ts | 楼层表、建筑目录、占格、旋转、承载、Materials 接口与内存库存 |
| src/core/explore.ts | Dive 移动与耗氧、气闸距离、Interior 房间图与可达性 |
| src/view/geometry.ts、modules.ts、platform.ts | 基础几何合批、构件生成、基座与楼层可见性 |
| src/view/world.ts、sea.ts、city.ts | WebGL 资源、正交相机、拾取、海面与沉没城区 |
| src/ui | 操作面板、SVG 图标、室内侧剖面、响应式样式与文本 |
| src/main.ts | 输入、场景生命周期、时间步与往返 |
| tools/build.mjs | 将程序、样式和 Three.js 许可打包到 index.html |
| tests | 规则、离线浏览器和横屏多点触控验证 |

规则不引用 DOM 或 Three.js。数据在模块顶部集中配置。单位由楼层、种类、左后角网格坐标 x/z 和顺时针四分之一圈数 turn 标识，正 Y 向上。水下使用 x 与向下为正的深度，显示时取负 Y。文件名小写，类型与类名使用 PascalCase，字段和函数使用 camelCase。中文仅用于显示与报错。

## 数据与资源生命周期

一次会话一座 Base 和一份 Interior，每次自基地出发新建 Dive。离开室内回到原 Dive，只有水下场景推进氧气。切场景、失焦和触点释放清理输入。静态几何使用共享立方体与圆柱，合并为顶点色网格，用三角形区间保留拾取关系。重建平台时释放旧几何，海面材质与唯一 WebGL 渲染器复用。首次下潜才创建城市，保留以供往返。室内隐藏画布、用内联 SVG 绘制固定剖面、用定位的 DOM 按钮保留原门编号和触控，不加载外部图片、字体或联网资源。

## 扩展边界

库存由 Materials.spend 和 refund 接入。先校验，再扣料，最后写占地。未来可给规则层加事件用于任务和统计，不在渲染器里更新资源。迁移 Creator 时保留 core 和数值表，用 Creator 的 Mesh、相机、触控、UI 代替 Three.js 和 DOM，按场景规划 Asset Bundle。当前浏览器工程不能直接导入微信开发者工具。

室内房间只从 Interior 的 current、visited、opened 与 neighbor 读取状态。SVG 剖面和 HTML 门按钮共享坐标；视图根据访问状态显示关闭、常亮和高亮三档照明，不改写领域状态。
