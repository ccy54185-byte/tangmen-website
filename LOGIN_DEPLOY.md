# 唐门账号系统部署指南

## 当前生产站点

[官网](https://tangmen-website.ccy54185.workers.dev/) 和 [管理后台](https://tangmen-website.ccy54185.workers.dev/admin) 由独立 Worker `tangmen-website` 提供，沿用 D1 数据库 `tangmen-users`。切换域名后需要重新登录。更新网站请在项目根目录执行 `npm run deploy:worker`，管理员密钥在该 Worker 的 Secrets 中维护。

旧地址 `tangmen-website.pages.dev` 通过 302 跳转到 Workers，保留页面路径和查询参数。若需恢复跳转规则，可在仓库根目录执行下列命令。在独立目录中发布可避免打包主站的 Pages Functions。

```sh
(cd deploy/pages-redirect && ../../node_modules/.bin/wrangler pages deploy public --project-name tangmen-website --branch main)
```

以下为完整部署指南。方案 B 适用于另建 Pages 站点，在原项目使用该方案会覆盖跳转规则。不要把整个仓库当作静态网站发布。

## 1. 核对数据库和备份

在项目根目录使用 Node.js 22.19+ 或 24 LTS。首次部署运行以下命令。

```sh
npm ci
npx wrangler login
npx wrangler d1 list
```

仓库沿用了原来的 D1 名称 `tangmen-users` 和绑定 `DB`。核对当前 Cloudflare 账号和数据库 ID。若没有对应数据库，执行 `npx wrangler d1 create tangmen-users`，用返回的 ID 更新 `wrangler.toml` 和 `wrangler.worker.toml` 的 `database_id`。

**已有线上数据库时先导出备份。** GitHub 备份分支只保存源代码。导出的 SQL 包含敏感数据，请单独加密保存，勿放进 `public/`，勿上传 GitHub。每次备份请使用新文件名。

```sh
mkdir -p backups
npx wrangler d1 export DB --remote --output=backups/before-account-review.sql
```

在上线前执行以下命令。若旧站仍在接受注册，请在切换期间暂停旧版注册，或在切换完毕后再执行一次，补录切换期间创建的旧账号。

```sh
npx wrangler d1 execute DB --remote --file=schema.sql
```

该脚本创建缺失的表和索引，为尚无审核记录的原有用户补上“已通过”状态，并优先沿用已批准的身份。重复运行会保留审核结果和自动通过开关。原用户需要重新登录，首次验证旧密码成功时会升级哈希。旧令牌和 `JWT_SECRET` 不再使用。

## 2. 选择一种发布方式

### A. 使用 Cloudflare Workers

配置文件为 `wrangler.worker.toml`，静态文件来自 `public/`。下方发布命令会自动构建本站使用的 3D 脚本，后端代码由 Wrangler 打包。首次发布执行以下命令。

```sh
npm run deploy:worker
npx wrangler secret put ADMIN_PASSWORD --config wrangler.worker.toml
```

在提示符中输入密码，建议用密码管理器生成至少 24 位随机密码。部署后也可以在 Workers & Pages 中选择此 Worker，打开 Settings → Variables and Secrets，添加类型为 Secret 的 `ADMIN_PASSWORD` 并部署。后续更新只需运行 `npm run deploy:worker`。如果使用 Workers 的 Git 自动构建，把部署命令设为 `npm run deploy:worker`，确保使用 Workers 配置。

### B. 沿用 Cloudflare Pages

使用 `wrangler.toml` 和仓库根目录下的 `functions/`，构建命令设为 `npm run build`，以便将 3D 页面的脚本打包到本站。

1. 在 Workers & Pages 中打开现有 Pages 项目，或连接 GitHub 仓库新建 Pages 项目。项目根目录设为仓库根目录，构建输出目录设为 `public`。
2. 核对 D1 绑定名 `DB` 和目标数据库。在生产环境添加加密的 `ADMIN_PASSWORD`，保存并重新部署。预览环境应使用独立的测试数据库和密码。
3. 如采用命令行部署已有 Pages 项目，可在仓库根目录执行以下命令。项目名不同请替换，生产分支应与 Pages 设置一致。

```sh
npx wrangler pages secret put ADMIN_PASSWORD --project-name tangmen-website
npm run build
npx wrangler pages deploy public --project-name tangmen-website --branch main
```

## 3. 验收和日常使用

1. 打开站点的 `/login#register`，提交用户名、密码和职位。默认需人工审核，未批准时即使密码正确也无法登录。
2. 访问 `/admin`，账号固定为 `admin`，输入上一步配置的管理员密钥。密码未配置或去掉首尾空白后不足 16 位时后台禁止登录。管理员不需要注册。更换密钥并部署后，原管理会话失效。
3. 在“账号注册”中按用户名或职位搜索，查看申请时间和状态，选择“通过”或“拒绝”。打开“自动通过注册”只会影响之后的新注册。已拒绝的申请保留审核记录和用户名，不能用同名再次申请。
4. 通过后在 `/login` 输入用户名和密码。首页右上角会显示用户名，点击可更换头像或退出。头像在登录后上传，最大 1 MB，存为 D1 中的图片数据。
5. “注销”会清除该账号的密码哈希、头像和所有登录会话，移出公开成员列表。用户名、职位、申请与历史记录保留，不能重新注册同名账号。此操作无法从后台恢复。
6. “入门申请”与“身份登记”沿用首页原有业务。填写保人的入门申请需先由保人确认。身份登记获批后才公开展示。注册填写的职位不会授予管理权限。

### 安全与维护

- 在 Cloudflare 自定义域名的 SSL/TLS 设置中开启 **Always Use HTTPS**。除本地回环地址外，API 会拒绝 HTTP 请求。网站使用 HSTS 和内容安全策略，页面脚本只允许从本站加载。请保留静态目录中的 `_headers` 文件，避免额外注入脚本。
- 管理员密码仅设置在 Cloudflare Secret 中。网站在请求发出前清空密码输入框，不把密码或会话写入 Web Storage。浏览器的密码管理器独立工作，使用公共设备时请不要选择保存密码。不要在日志或跟踪工具中记录请求体、Cookie 或密钥。
- 密码使用 Web Crypto PBKDF2-SHA256、每账号独立随机盐和 100,000 次迭代。后台和接口不返回密码或哈希。不要把密钥写进 HTML、Wrangler 配置或提交记录。
- 会员会话 7 天，后台会话 1 小时。会话使用 HttpOnly、SameSite=Strict Cookie，HTTPS 下启用 Secure。生产站点请始终使用 HTTPS，前端和 API 使用同一域名。
- 每个来源 IP 每 5 分钟分别允许 10 次注册、20 次会员登录、8 次管理员登录，含成功请求。若出现 429 响应，请等待限流窗口结束。
- 请在生产环境检查 Workers CPU 用量及 D1 读写配额，尤其是密码验证和大头像场景。可用 `npx wrangler tail --config wrangler.worker.toml` 查看 Workers 日志。
- 备份分支为 `backup/before-member-approval-2d24f69`。原版不识别新密码格式和审核状态。需要回滚时请先保存当前数据，再用对应时间点的数据库备份恢复到独立 D1 并验证，避免旧版接口绕过审核或覆盖后续数据。
