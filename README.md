# 唐门 · SUGARDOOR

[唐门官网](https://tangmen-website.ccy54185.workers.dev/) 使用 Cloudflare Workers 托管静态资源和 API，账号和会话保存在 D1。生产站点通过 `npm run deploy:worker` 发布。旧 Pages 网址仅负责跳转。

**[部署、升级和管理员设置](LOGIN_DEPLOY.md)** · [登录页预览](docs/login.jpg) · [注册页预览](docs/register.jpg) · [后台预览](docs/admin.jpg)

![唐门火莲桌面展示页](docs/firelotus.jpg)

[五件新品](docs/collection.jpg) · [手机展示页](docs/firelotus-mobile.jpg) · [莲芯特写](docs/firelotus-detail.jpg)

| 路径 | 功能 |
| --- | --- |
| `/` | 首页、通知、入门申请和身份登记 |
| `/#launch` | 新品发布会，五件藏品可分别打开 |
| `/firelotus` | 唐门火莲，支持正面、俯视、合拢和莲芯特写 |
| `/firelotus?item=night` | 至尊夜聊丹 |
| `/firelotus?item=manual` | 《整活九式》修订版 |
| `/firelotus?item=orbit` | 年度聚首阵 2.0 |
| `/firelotus?item=echo` | 门规释义有声版的藏品介绍 |
| `/login#register` | 提交用户名、密码、职位，默认等待人工审核 |
| `/login` | 用户名和密码登录。已登录时可查看职位、更换头像或退出 |
| `/admin` | 独立超级管理员 `admin` 的登录入口。首次部署须配置 `ADMIN_PASSWORD` |

![管理后台，图中为本地示例数据](docs/admin.jpg)

## 新品展厅

在主图上左右滑动或按方向键切换新品。点击主图打开高清图集，按 Esc 返回。点击特写上的加号可直接放大对应部位。预约会打开本机邮件应用，需自行发送并等待练器阁回复。网站不收款，也不在 D1 中创建订单。

商品文案、特写标记位置和手记集中在 `public/catalog.js`。主图、缩略图、特写和标题字体保存在 `public/products/`。主图采用 3∶2 构图，特写上的标记通过原图宽高的百分比定位。替换图片后可在手机与桌面分别检查取景。

## 本地开发

使用 Node.js 22.19+ 或 24 LTS。在仓库根目录新建 `.dev.vars`，填写 `ADMIN_PASSWORD=` 和至少 16 位的独立测试密码。该文件已被 Git 忽略。

```sh
npm ci
npm run db:local
npm run dev:worker
```

按终端显示的地址打开网页。运行 `npm run dev` 可测试 Pages 入口。两种开发命令和 `npm run deploy:worker` 都会自动构建粒子脚本。使用 Pages 时请设置构建命令 `npm run build`、输出目录 `public`。运行 `npm test` 会启动隔离的 Miniflare 测试数据库，不连接线上 D1。

- `public/` 是唯一的静态发布目录。
- `server/worker.js` 提供 API 入口，`functions/api/[[path]].js` 复用相同逻辑。
- `schema.sql` 支持新建数据库和从原版升级。上线前请先备份已有数据库。

## 低性能设备

首页、火莲页和 3D 页会根据设备提供的 CPU、内存、触摸、节流和减少动态效果等信号选择轻量模式。轻量模式跳过持续动画和背景模糊，直接显示正文。`/tangmen-ultimate` 在轻量模式下不加载 Three.js，可在页面右下角手动选择画质。高画质渲染在首屏滚出视野或切换标签页时暂停。

首页接近成员区才请求名册，展开分组后才加载头像。通知面板关闭时仅刷新未读数，页面不可见时暂停轮询。

新品展厅不加载 Three.js。轻量模式优先使用小尺寸 WebP 图片，按需加载特写和手记插图。标题使用本站提供的 Noto Serif CJK SC 字体子集，[字体授权](public/products/OFL.txt)随项目保留。
