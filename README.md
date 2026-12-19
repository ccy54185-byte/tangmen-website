# 唐门 · SUGARDOOR

唐门官网，使用原生 HTML、CSS 和 JavaScript，后端运行在 Cloudflare Workers 或 Pages Functions，账号和会话保存在 D1。

**[部署、升级和管理员设置](LOGIN_DEPLOY.md)** · [登录页预览](docs/login.jpg) · [注册页预览](docs/register.jpg) · [后台预览](docs/admin.jpg)

![唐门登录页](docs/login.jpg)

| 路径 | 功能 |
| --- | --- |
| `/` | 首页、通知、入门申请和身份登记 |
| `/login#register` | 提交用户名、密码、职位，默认等待人工审核 |
| `/login` | 用户名和密码登录。已登录时可查看职位、更换头像或退出 |
| `/admin` | 独立超级管理员 `admin` 的登录入口。首次部署须配置 `ADMIN_PASSWORD` |

![管理后台，图中为本地示例数据](docs/admin.jpg)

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
