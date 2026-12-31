# Mailbox Query · Hotmail / Outlook 邮箱快速查询

在 Windows 本地运行的中文单页应用。Vue 3、TypeScript、Vite 和 Element Plus 负责界面，MSAL Browser 5 负责 Microsoft 个人账户登录。浏览器直接调用 Microsoft Graph v1.0，没有本地邮件服务器、密码登录、测试邮箱入口或演示数据。

## Windows 启动

安装 Node.js 24 LTS（含 npm），使用近期版本的 Edge 或 Chrome。首次安装依赖和登录读信需要联网。

**双击项目根目录的 `start.cmd`**。脚本会在缺少 Vite 时执行 `npm.cmd ci`，然后启动应用并打开浏览器。已启动时直接访问 [http://localhost:5173/](http://localhost:5173/)。在启动窗口按 Ctrl+C 可停止服务。

也可在项目目录中打开 PowerShell 运行以下命令。

```powershell
npm.cmd ci
npm.cmd run dev
```

应用默认只监听 localhost，端口固定为 5173。打开页面、校验和粘贴邮箱不需要预先配置。**实际读信需要一个支持个人 Microsoft 账户的应用 Client ID，以及邮箱本人首次授权。** 不要直接双击 `index.html`。

## 一次性注册 Microsoft 应用

1. 登录 [Microsoft Entra 管理中心](https://entra.microsoft.com/)，选择可注册应用的目录。在 **Entra ID → 应用注册 → 新注册** 中填写名称，例如 Mailbox Query。若当前账户没有目录或注册权限，请由有权限的目录管理员注册并提供公开的客户端 ID。参见[注册应用的前提和步骤](https://learn.microsoft.com/zh-cn/entra/identity-platform/quickstart-register-app)。
2. 在 **支持的账户类型** 中选 **仅个人 Microsoft 帐户**。已注册应用也可以选择同时支持组织目录和个人 Microsoft 账户的类型。本项目使用 `consumers` 登录端点，只供个人邮箱使用。
3. 在 **重定向 URI** 中选择 **单页应用程序（SPA）**，填入下方完整地址并注册。已存在的应用可从 **身份验证 → 添加平台 → 单页应用程序** 添加并保存。不要选 Web 平台，无需开启隐式授权，也无需创建客户端密钥。参见[添加重定向 URI](https://learn.microsoft.com/zh-cn/entra/identity-platform/how-to-add-redirect-uri)。

   ```text
   http://localhost:5173/redirect.html
   ```

4. 打开 **API 权限 → 添加权限 → Microsoft Graph → 委托的权限**，搜索并勾选 **Mail.Read**，点击 **添加权限**。本项目专用的新应用若自动添加了 `User.Read`，可将其移除。不要添加应用程序权限、`Mail.ReadWrite` 或 `Mail.Send`。参见[配置委托权限](https://learn.microsoft.com/zh-cn/entra/identity-platform/quickstart-configure-app-access-web-apis)。
5. 在 **概述** 复制 **应用程序(客户端) ID**，它是带连字符的 GUID。请区别于对象 ID、租户 ID 和密钥。
6. 回到查询页，点右上角 **配置 Client ID**，粘贴这个公开 ID 并保存。对话框中也可以复制当前回调地址。输入邮箱后点击 **查询邮件**，在 Microsoft 官方弹窗确认账户和权限。授权后会自动按原条件加载邮件。

### 使用环境文件配置

也可在首次运行前将 [配置模板](.env.example) 复制为 `.env.local`，填入应用 ID 后启动。已存在 `.env.local` 时直接编辑该文件即可。

```powershell
Copy-Item -LiteralPath .env.example -Destination .env.local
notepad.exe .env.local
```

将 `VITE_MS_CLIENT_ID=` 等号右边填为公开的客户端 ID。每次修改环境文件后重启开发服务，若使用构建产物则重新构建。页面保存的 ID 优先于环境变量。更换应用会清理原应用的本地授权。所有 `VITE_` 变量均可能出现在浏览器端，切勿在其中放入密码、令牌或密钥。

## 查询和管理邮箱

- **输入** 支持直接输入地址、Ctrl+V、右键或长按粘贴，以及点右侧 **一键粘贴**。可粘贴 `name@outlook.com` 或 `name@hotmail.com----后半段`。每次只处理一个邮箱，截取第一个 `----` 左侧的地址，去除首尾空格并转换为小写。无效地址会提示，后半段不显示、不进入 Vue 状态、存储、日志或网络请求。优先复制纯邮箱即可。应用不会改写系统原始剪贴板或清除系统剪贴板历史。**清空** 只清除地址框。
- **数量与文件夹** 默认最新 5 条，快捷选项为 1、3、5、10、20 条。自定义接受 1 至 1000 的整数，如需 50 条请选自定义并填 50。支持收件箱和垃圾邮件箱。
- **授权和切换** 点击 **查询邮件** 或按回车。已缓存账户先静默获取令牌，首次登录在官方弹窗授权，授权成功自动继续查询。请使用微软账户返回的主邮箱地址，避免将别名和其他账户混用。若地址不匹配，将停止查询。清空输入后点 **Microsoft 官方授权登录** 可在微软账户选择页添加邮箱。
- **列表与详情** 列表按接收时间倒序，显示发件人、地址、主题、摘要、北京时间和已读状态。点击邮件打开右侧抽屉。**复制正文** 将可见正文的纯文本写入剪贴板。查看不会标为已读。切换时立即清空旧内容，丢弃迟到的请求结果。
- **刷新** 手动刷新和自动刷新沿用已提交的邮箱、数量及文件夹。修改筛选条件后点击查询以应用。自动刷新默认关闭，可选 15、30、60 秒，上次请求结束后再计时。后台标签页可能被浏览器延迟。授权失效时停止轮询，点击 **重新授权**。
- **解绑与清除** 在左侧选择已授权邮箱即可查询。单个 **解绑** 或 **清除缓存** 通过 MSAL 清理本地凭据，不删除邮件、不退出微软网站，也不会撤销微软端已有授权。若要撤销应用访问权，请在个人 Microsoft 账户的应用与服务权限页中移除该应用。其他打开的本应用标签会在账户或应用配置变化时重新载入。

## 接口、隐私和限制

| 模块 | 行为 |
| --- | --- |
| [授权](src/auth/microsoft.ts) | OAuth 2.0 授权码流与 PKCE，`loginPopup` 和 `acquireTokenSilent`，以账户 ID 区分授权。唯一显式申请的 Graph 权限为委托的 `Mail.Read`。MSAL 另带登录和续期所需的 `openid`、`profile`、`offline_access` 标准范围。 |
| [回调](redirect.html) | 独立的 MSAL 5 回调页，开发和构建均包含该入口。部署时保持精确的来源、端口、路径，不要为回调页设置 Cross-Origin-Opener-Policy。参考 [MSAL 回调桥](https://learn.microsoft.com/en-us/entra/msal/javascript/browser/redirect-bridge)。 |
| [请求](src/mail/graph.ts) | `GET /v1.0/me/mailFolders/{inbox 或 junkemail}/messages`，按需选择字段、每页最多 100 条，校验并跟随 Graph 的下一页地址。详情只在打开时调用 `GET /v1.0/me/messages/{id}?$select=body`。参考[列出邮件](https://learn.microsoft.com/zh-cn/graph/api/user-list-messages?view=graph-rest-1.0)和[获取邮件](https://learn.microsoft.com/zh-cn/graph/api/message-get?view=graph-rest-1.0)。 |
| [状态管理](src/mail/useMailbox.ts) | 列表与详情独立取消。单次 Graph 请求超时 30 秒。401 强制续期一次，持续 401 或 403 提示重新授权。429、503、504 优先遵循 Retry-After，否则指数退避加随机抖动，最多自动重试 3 次。参考 [Graph 限流说明](https://learn.microsoft.com/zh-cn/graph/throttling)。 |
| [正文过滤](src/mail/body.ts) | DOMPurify 仅保留基本排版标签，移除属性、脚本、表单、可点击链接、外部图片和跟踪资源。纯文本通过 textContent 显示。仅有图片的邮件可能没有可见文字，不下载附件。 |
| [输入](src/components/AddressInput.vue) | 常规粘贴在浏览器插入前拦截。一键粘贴仅在点击时读取剪贴板，立即提取地址。没有密码字段、密码传参或后台剪贴板监听。 |

邮件和正文只在当前页面内存中使用。应用不记录令牌、密码或正文，不自行复制令牌到其他存储。授权缓存由 MSAL 使用当前来源的 localStorage 管理，跨标签可用。缓存和微软登录会话的有效期取决于浏览器、登录选择及微软策略，关闭浏览器后可能需要重新授权。公用设备使用完请清除缓存并退出微软账户。请为本应用使用独立可信的来源，避免在同一主机与端口运行不受信任的页面。参见 [MSAL 缓存说明](https://learn.microsoft.com/en-us/entra/msal/javascript/browser/caching)。

## 测试、构建和预览

| 命令 | 用途 |
| --- | --- |
| `npm.cmd start` | 启动本地开发服务并打开默认浏览器 |
| `npm.cmd run dev` | 启动本地开发服务 |
| `npm.cmd run typecheck` | Vue 与 TypeScript 类型检查 |
| `npm.cmd test` | 运行 Vitest 隔离测试，测试输入、HTML 安全、分页、限流、账户切换、抽屉与复制等 |
| `npm.cmd run build` | 类型检查并构建到 `dist/` |
| `npm.cmd run preview` | 本地预览构建结果，需先停止占用 5173 的开发服务 |

测试中的固定响应只在 `tests/` 中运行，生产页面始终访问真实 Graph。要核验完整链路，请用本人邮箱授权后与 Outlook 网页端对照最新邮件，再查询垃圾邮件箱、打开详情、切换账户和解绑。

## 常见问题

- **弹窗没有打开** 允许 localhost 弹出窗口。首次保存 Client ID 后，重新点击查询。若取消登录，可在原页重试。
- **AADSTS50011 或回调失败** 核对单页应用平台和 `http://localhost:5173/redirect.html`，检查是否误用了 `127.0.0.1`、根地址、其他端口或额外斜杠。
- **拒绝访问** 核实注册应用支持个人 Microsoft 帐户，添加了 Mail.Read 委托权限，且登录的主地址受支持。确认邮箱已经开通 Outlook 服务。
- **剪贴板不可用** 允许浏览器剪贴板权限，或手动按 Ctrl+V、长按粘贴。复制失败时可以手动选取正文。
- **端口占用** 已有本项目实例时直接打开页面，否则先停止占用 5173 的本地服务。开发和预览使用同一个已注册的回调端口。
- **手机访问** 界面适配窄屏。手机的 localhost 指向手机本身。若需要从其他设备使用，请将 `dist` 放到本人控制的可信 HTTPS 站点根目录，并在微软应用中添加对应的 `https://你的域名/redirect.html` SPA 回调。不要直接向公网开放 Vite 开发服务器。
