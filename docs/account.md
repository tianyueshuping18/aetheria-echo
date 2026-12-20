# 账号与云存档

## 三种存档

| 方式 | 存在哪 | 是否跨设备 | 备注 |
|---|---|---|---|
| 浏览器本地 | `localStorage['aetheria-echo.save']` | 否 | 默认；自动保存 |
| 本地账号 | `localStorage['ae.account.profiles']` | 否（同一浏览器） | 多份存档，PIN 保护 |
| Google 账号 + Drive | 你的 Google Drive 隐藏应用文件夹 `appDataFolder` | 是 | 需要配置 OAuth Client ID |

导出/导入 JSON 在「设置 → 存档」里，始终可用。

## 本地账号

1. 打开「设置 → 账号与云存档」。
2. 输入账号名（≥2 字符）和 4–8 位数字 PIN，点「创建」。
3. 之后在新浏览器/新会话里输入同样的名字与 PIN，点「登录」，会导入该账号的存档。
4. 每次自动保存（12s）都会写回当前本地账号。

- PIN 用 WebCrypto SHA-256 加盐哈希后保存在本机，不存明文。
- 本地账号**不加密**存档内容；同一台电脑上能读 localStorage 的人仍能读存档。
- 忘记 PIN 无法找回，但可以用「导出 JSON」备份。

## Google 登录 / Drive 云存档

代码已完整实现，但需要你提供自己的 **Google OAuth Web Client ID**（应用所有者一次性配置，不需要服务器）。

### 一次性配置

1. 打开 [Google Cloud Console](https://console.cloud.google.com/) → 新建/选择项目。
2. 「API 和服务」→「库」→ 启用 **Google Drive API**。
3. 「OAuth 权限请求页」：External / Testing 即可，填应用名与测试用户（把要登录的 Google 邮箱加进去）。
4. 「凭据」→「创建凭据」→「OAuth 客户端 ID」→ 类型 **Web 应用**。
5. 「已获授权的 JavaScript 来源」添加：
   - `https://tianyueshuping18.github.io`
   - 本地调试再加 `http://127.0.0.1:8787`
6. 复制 Client ID（形如 `1234567890-xxxx.apps.googleusercontent.com`）。
7. 在游戏「设置 → 账号与云存档 → Google OAuth Client ID」里粘贴并保存。

### 使用

1. 点「Google 登录 / 绑定 Drive」，选自己的 Google 账号并同意 Drive 应用文件夹权限。
2. 如果云端已有存档且比本地新，会自动下载并刷新；否则把当前进度上传。
3. 换设备打开同一个网址，填入 Client ID（同一个应用），登录同一个 Google 账号，即可恢复进度。
4. 之后每 60 秒自动上传一次；也可以点「立即同步」手动双向同步（云端新 → 下载，本地新 → 上传）。

### 权限与隐私

- Scope：`openid email profile https://www.googleapis.com/auth/drive.appdata`。
- `drive.appdata` 只能访问本应用自己的隐藏文件夹，读不到用户的其他 Drive 文件。
- Access token 只放在 `sessionStorage`（关标签页即失效），不写进仓库、不写进导出存档。
- 登录状态会显示邮箱；邮箱只存本机 localStorage，用于下次显示。
- 没有游戏服务器：联机仍然走 WebRTC P2P，云存档只走 Google Drive。

### 限制

- OAuth 应用处于 Testing 时，只有加进测试用户的邮箱能登录；公开发布需要 Google 验证（Drive 敏感 scope）。
- Access token 约 1 小时过期，过期后点一次 Google 登录即可。
- 没有实现 refresh token / 后台同步；关闭页面后不会自动上传。
- 本机没有 Client ID，因此 Google 实连未在本轮验证；本地账号与导出导入已实测。配置 Client ID 后可按上面步骤验证。
