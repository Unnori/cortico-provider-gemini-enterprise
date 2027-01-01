<p align="center">
  <img src="https://readme.sqnori.com/hero/gemini-enterprise.webp" width="170" alt="GCP 云桥" />
</p>

<h1 align="center">GCP 云桥</h1>

<p align="center">
  从你的 Google Cloud 项目，接通 Gemini。
</p>

<p align="center">
  简体中文 ｜ <a href="./README_en.md">English</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/badge?label=Cortico&amp;value=Provider%20API%20v6&amp;tone=lavender&amp;mode=dark" />
    <img src="https://readme.sqnori.com/svg/badge?label=Cortico&amp;value=Provider%20API%20v6&amp;tone=lavender&amp;mode=light" alt="Cortico Provider API v6" />
  </picture>
  <a href="https://www.npmjs.com/package/cortico-provider-gemini-enterprise">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/npm/cortico-provider-gemini-enterprise?mode=dark" />
      <img src="https://readme.sqnori.com/svg/npm/cortico-provider-gemini-enterprise?mode=light" alt="npm version" />
    </picture>
  </a>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/badge?label=License&amp;value=MIT&amp;tone=sky&amp;mode=dark" />
    <img src="https://readme.sqnori.com/svg/badge?label=License&amp;value=MIT&amp;tone=sky&amp;mode=light" alt="License MIT" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/badge?label=Node&amp;value=%3E%3D22&amp;tone=mint&amp;mode=dark" />
    <img src="https://readme.sqnori.com/svg/badge?label=Node&amp;value=%3E%3D22&amp;tone=mint&amp;mode=light" alt="Node >= 22" />
  </picture>
</p>

> **Cortico 分层与标签**：`kind = "provider"` · `api = 6` · Tags：`experimental`（直连 Google Cloud 官方接口与标准桌面 OAuth，不含非官方消费级协议）

---

<!-- UNNORI-GALLERY:START -->
<p align="center">
  <img src="https://img.sqnori.com/readme/screenshots/gemini-enterprise/01-cover.webp" width="840" alt="GCP 云桥 宣传首图" />
</p>
<!-- UNNORI-GALLERY:END -->

## ✨ 核心能力

GCP 云桥是为 Cortico 和 Coopanion 独立开发的模型供应商扩展。用 Google 账号登录后，选好项目、区域和模型，就可以让 Coo 使用 Gemini。可用型号取决于项目权限和区域，费用由 Google 计入所选项目。

| 能力模块 | 支持详情 | 状态 |
| :--- | :--- | :---: |
| **桌面 OAuth 与项目向导** | 在浏览器登录，读取或新建项目、关联计费账户并启用 Agent Platform API | ✅ |
| **自适应 429 限流与容灾** | 按模型排队、短重试、渐进冷却和恢复探测；可选备用模型快速接手、跨区与 Priority | ✅ |
| **Google Cloud 用量监控** | 读取 Usage Tier、PayGo 限额、分钟折算吞吐、429 比例及 Priority 降级次数 | ✅ |
| **原生多模态与推理** | 图片、音频、视频、PDF/纯文本与部分型号的 Office 文档；按模型提供 `MINIMAL` 至 `XHIGH` | ✅ |
| **费用估算与账单** | 按需刷新 Model Garden 公开单价，按区域和档位估算费用，查看计费状态并打开官方报表 | ✅ |

- **登录时认准应用名**：在宿主里选 **GCP 云桥**，到了 Google 授权页会看到 [Cortico Cloud Bridge](https://cortico-cloud.sqnori.com/)。使用内置客户端无需填写 API Key。授权码和令牌续期请求经过开发者的中转服务，对话与附件由本机直发 Google。也可导入自己的桌面 OAuth 客户端。
- **聊天遇到 429**：默认使用 `global` Standard PayGo。开启备用模型后，主模型首次受限只短暂等待并重试一次。
- **宿主 WebUI**：「Google 账号、项目与区域」「模型与生成」「模型能力与计价」「用量监控、余额与赠金」跟随宿主主题。

> <img src="https://img.sqnori.com/stickers/Nori_idea.webp" width="58" align="left" alt="Nori 亮起小灯泡" />
> <strong>聊天优先</strong>：在「区域路由与 429 限流策略」开启「429 时由备用模型快速接手」，默认备用模型为 `gemini-3.8-flash`。快速接手优先于自动升档。<br clear="left" />

---

## 🚀 安装与首次连接

需要支持 Provider API v6 的宿主、同一台电脑上的浏览器，以及有权使用 Google Cloud 项目和计费账户的 Google 账号。**模型测试和路由诊断会发出真实请求，可能产生费用。**

1. 打开 Coopanion，进入 **模型供应商 → 扩展市场**。
2. 展开 **「手动安装」→「从 npm 安装」**，填入包名（不要粘贴网址）：
   ```text
   cortico-provider-gemini-enterprise
   ```
   > 镜像尚未同步时，可从 [GitHub Releases](https://github.com/Unnori/cortico-provider-gemini-enterprise/releases) 下载 `.tgz`，解压后选择含 `package.json` 的 `package` 目录进行本地安装。
3. 安装后重启宿主，在 **模型供应商 → 新建** 中选择 **GCP 云桥**（英文界面显示 **Gemini Enterprise Agent Platform**）。
4. 按界面卡片顺序完成配置（无需先保存连接即可登录）：
   - **第 1 步 · 登录 Google**：点击 **「登录 Google」** 在本机系统浏览器完成授权（浏览器须与宿主运行在同一台电脑上；如未自动弹窗可点击「打开 Google 授权」或「重新打开授权页」）。
   - **第 2 步 · 选择或新建项目与区域**：点击 **「读取项目」** 选择活跃项目（首次使用 Google Cloud 请先通过面板链接同意条款），或在面板内新建项目；区域默认推荐 `global`（无需手填）。
   - **第 3 步 · 开通计费与 API**：点击 **「检查开通状态」** 分别查看计费、Agent Platform 和 Cloud Monitoring。要配置模型服务，选好账户后点击 **「关联计费并启用 Agent Platform API」**。需要统计用量时可勾选 **「同时启用 Cloud Monitoring API（可选）」**，默认关闭。向导保留现有有效计费关联。监控开通失败时，已完成的计费和模型服务配置仍然有效。
   - **第 4 步 · 选择模型并保存**：在「模型与生成」点击 **「获取模型列表」**，选择模型、推理强度和服务档位。需要验证时点击 **「测试所选模型」**。记得保存连接，草稿中的登录闲置 30 分钟或重启后就会失效。
     「测试所选模型」只发一次请求，显示耗时、实际通道、Google 返回的 `modelVersion` 和 token 用量。回答与推理分开统计。返回版本与请求 ID 不同会提醒，也可能是别名解析；缺失的版本不会用请求 ID 补填。

---

## 📖 429 重试、用量监控与费用估算

### 自适应 HTTP 429 限流与路由诊断

同一连接按项目和模型串行发送。429 后拉大发包间隔，成功后逐步缩短。重试耗尽后，模型冷却 30 秒；冷却结束时用下一条真实请求探测一次，再失败则延长到 60 秒、120 秒。冷却期间 Core 重提交共享同一状态，未发往 Google 的请求不计入上游尝试。

- **快速接手开启**：首次 429 通常退避 0.75–1.5 秒，再试一次。若再次受限、主模型仍在冷却，或 Google 的 `RetryInfo` 超出短等待预算，直接尝试备用模型。按实际模型记录来源、推理档位与费用；附件不兼容时保留原错误。取消和已开始输出的请求不切换模型。
- **快速接手关闭**：持续 429 时，单区最多 3 次，启用跨区时最多 4 次，包含可选的单次 Priority 尝试。混合认证、网络异常等情况单次生成最多 6 次上游请求。跨区默认 `global → us → eu`；换区成功后沿用 3 分钟，返回 404 的备用区排除 6 小时，非 `global` 区域约贵 10%。
- **自动升档**：可将最后一次 Standard 重试改为 `global` / `us` / `eu` 的 Priority PayGo（约 1.8 倍，降级按标准价估算）。失败或降级后暂停自动升档 5 分钟。手动选择 Priority 仍按所选档位请求。

**「429 路由诊断」**发送独立的模型请求，按 Google Cloud 计费，不影响聊天冷却。探测只能说明当时的可用性，无法从 429 推断 Usage Tier。

### Google Cloud 用量监控

在「用量监控、余额与赠金」选择近 1、12 或 24 小时，点击 **「读取监控」**。首次读取需同意，授权仅在本次登录期间有效。云桥复用 `cloud-platform` 范围，直接查询所选项目的 [Monitoring timeSeries.list](https://cloud.google.com/monitoring/api/ref_v3/rest/v3/projects.timeSeries/list)，不发模型请求。读取需要 `monitoring.timeSeries.list` 和 `serviceusage.services.use`。[监控读取](https://cloud.google.com/products/observability/pricing#api-pricing)超出免费量后可能单独计费。

已有连接遇到服务停用提示时，云桥会核对 Google 返回的服务、消费项目和所选项目的开通状态。核实后点击 **「一键启用监控」**，确认项目 ID，待启用生效后再次点击 **「读取监控」**。补开仅针对该项目的 `monitoring.googleapis.com`，不调整计费、模型或权限。没有按钮时，请按提示检查账号、消费项目和服务状态。可请管理员在 Google Cloud 开通；查询状态需要 `serviceusage.services.get`，启用还需 `serviceusage.services.enable`，跟踪操作请核对 `serviceusage.operations.get`。

- `paygo_limit`：展示最近 24 小时最新的 Standard / Priority 限额。Usage Tier 仅取 Standard 的 `TIER_n_LIMIT`；仅 TPS 换算为 TPM。
- `consumed_token_throughput`：按分钟汇总 Google 已折算的吞吐，显示最近样本、峰值以及 Standard 峰值与最新限额的比值。低于限额仍可能遇到 429。
- `model_invocation_count`：汇总当前项目、当前模型所有区域的请求，包含其他客户端和诊断请求。显示 429 次数与占比、Priority 降级次数及其中的 429 次数。指标可能延迟数分钟，相同查询在内存中缓存 1 分钟。无样本或查询失败时保留未知状态。

### 原生多模态输入与五档推理强度

- **已核实型号**：Gemini 3.8 Flash、4 Argon、4 Carbon、4 Hydrogen、4 Neon 和 [Gemini Helium](https://docs.cloud.google.com/gemini/platform/models/gemini/helium)。后四者也支持 Office 与 OpenDocument。Helium 的 ID 是 `gemini-helium`，使用 `global` 或 `us`，仅对部分地区已验证的企业客户开放。单次输出最多 65,536 token，不自动续写。
- **新模型怎么用**：点「获取模型」更新目录，也可以直接填写官方 ID。若目录明确列出输入类别，扩展按类别限制格式。尚未逐项核实的通用代际型号和官方价目表明确列有图像、视频、音频输入的新命名型号，可用兼容模式发送图片、音视频、PDF 和纯文本。Google 仍可能拒绝个别格式。手动关闭的通道在换模型后保持关闭。专用端点与无法识别的 ID 不会自动开放附件。
- **源字节直传与边界**：图片、音频、视频、PDF 与文档均以原生内嵌字节直发 Google 官方接口，不在本机做音频转写、视频抽帧或 PDF 抽字。单文件上限 **50 MiB**、单次请求附件合计 **128 MiB**；沿用最新投递批次策略（同回合工具循环保留附件，新批次消息到来后旧原始字节不再重复发送）。
- **推理档位**：已核实型号支持 LOW、MEDIUM、HIGH；Hydrogen、Neon 和 Helium 还支持 XHIGH。Helium 另有 MINIMAL，默认 HIGH。未核实型号请选择「上游默认」。上游拒绝附件时会显示错误，不会剥离附件重试。

### 费用估算与计费账户

- **刷新价格**：「模型能力与计价」按型号、区域和档位匹配 [Google 公开价目表](https://cloud.google.com/model-garden/pricing)，本机缓存 24 小时。手动刷新可跳过缓存。当前组合未命中时会明确提示；有内置快照就标注来源和日期，没有可用报价就只记录用量，不按固定倍率补价。
- **费用估算**：宿主显示赠金抵扣前的估算，不重复计算缓存输入和推理输出。跨区、Priority 或备用模型接手后，按实际区域、模型和响应中的通道估算。最终费用以 Google Cloud 账单为准。
- **计费账户直查**：「用量监控、余额与赠金」面板支持手动查询当前项目的计费状态、计费账户名称、开启状态与结算币种，并提供赠金、费用报表与预算告警入口。

> <img src="https://img.sqnori.com/stickers/Nori_peek.webp" width="58" align="left" alt="Nori 探头观察" />
> <strong>关于余额显示</strong>：Google Cloud 公开的 Cloud Billing REST API v1 暂不返回赠金剩余金额与账单实付余额，因此本面板如实保持金额未知，绝不把「已启用计费」「预算上限」或本机估算数字冒充为可用余额；面板初始化与轮询也绝不会偷偷拉取账单或发出付费推理请求。<br clear="left" />

---

## 🛡️ OAuth 中转与隐私安全边界

> <img src="https://img.sqnori.com/stickers/Nori_plead.webp" width="58" align="left" alt="Nori 认真提醒" />
> <strong>安全提醒</strong>：安装本扩展后，所有 Google Cloud 项目管理与模型对话均由你的电脑直连 Google 官方服务器；分享截图或日志前，请勿把宿主目录下的个人 OAuth 令牌文件发给他人。<br clear="left" />

- **授权与中转**：在系统浏览器登录，使用 PKCE S256、随机 `state` 和仅监听 `127.0.0.1` 的回调（5 分钟超时）。[内置客户端](./resources/desktop-oauth.json)不含 `client_secret`。登录时授权码和 PKCE 验证值、续期时刷新令牌，经 HTTPS POST 发给 Cloudflare Worker。Worker 验证请求、补入客户端凭据、转发给 Google 并返回响应。代码不记录授权载荷，平台可能保留请求元数据。详见[隐私政策](https://cortico-cloud.sqnori.com/privacy)。
- **本机保存**：令牌、账号邮箱及导入的 OAuth 客户端按连接用 AES-256-GCM 加密。默认由 Windows 凭据管理器、macOS 钥匙串或 Linux Secret Service 保管随机密钥。系统保险库或可选组件不可用且未配置独立密钥时，新凭据仅保存在内存中，重启后需重新登录或导入。模型目录和项目设置不在凭据加密范围内。
- **无桌面环境**：首次保存前，可由密钥管理工具向宿主进程注入 `CORTICO_GEMINI_ENTERPRISE_OAUTH_KEY`（32 个随机字节的标准 Base64，含填充）。此配置为新凭据显式选择外部密钥，按配置档派生独立密钥。勿将密钥放在扩展、配置档或其备份中。已有密文仍需原密钥；切换存储方式前先用原密钥退出并重置已导入的客户端。
- **升级到 0.3.0**：首次加载连接时逐个验证加密临时文件，再原子替换旧明文，不新建明文备份。旧版无法读取新格式，请勿用旧版打开已迁移的配置档。迁移失败时保留尚未替换的原文件（可能仍为明文）并暂停该连接。解锁保险库或恢复密钥后重启；密钥遗失时请到 [Google 账号](https://myaccount.google.com/connections) 撤权，再用新连接授权。自行管理旧备份。
- **连接与登录**：新建时可以先登录。保存前凭据只留在内存中，闲置 30 分钟或重启后失效。复制连接需独立登录，改名保留登录。请避开宿主用作草稿标识的连接名 `draft`。升级时，归属唯一的旧档案会移入连接目录；多个旧连接共用的档案保留在原处并标记为 `.ambiguous`，各连接需分别登录。
- **退出与撤权**：「本机退出」清除该连接的令牌和关联缓存。编辑器中的项目和模型选择可能尚未保存，重登后请核对。删除连接会一并删除目录内的凭据；旧备份和归属不明的历史档案需另行清理。若需终止 Google 授权，请在退出、删除或换号前使用「撤销 Google 授权」，这可能同时断开同一账号在该 OAuth 项目下的其他客户端。选择「恢复内置默认」可删除导入的客户端副本。`CORTICO_GEMINI_ENTERPRISE_OAUTH_CLIENT_FILE` 指定的源文件优先且由你自行管理；只使用换票地址可信的桌面客户端。
- **用量监控**：本次登录会话首次查询前征求同意。取消不会发送指标请求，也不影响模型对话。

---

## 🧩 Cortico 契约、Tags 与 Philosophy 对齐

- **契约与四层边界**：在 [package.json](./package.json) 声明 `cortico.kind = "provider"`、`cortico.api = 6`，在 [describe.json](./describe.json) 公开协议（`gemini`）、鉴权（`oauth`）、多模态输入、6 项 `reasoningTiers`（含上游默认）与 2 档 `serviceTiers`。运行期严格停留在 Provider 模型调用层，**不读写 `Memory`、`Persona` 或 `World` 内部状态**。
- **Tags 声明依据**：仅声明 `experimental`（持续打磨多级 429 抗压策略与新版 Gemini 4 特性）。由于全程接入 Google Cloud 官方企业级平台 API 与标准 OAuth，不触发 `unofficial-api`、`unsafe`、`sensitive-data` 或 `injection-risk` 警示标签。
- **Philosophy 三原则真实落点**：
  - **面向未来设计**：模型声明、区域路由、429 弹性退避、实时报价与编解码解耦分层，未知模型 ID 仍可按上游默认顺滑文本对话，不把能力写死在僵硬分支里。
  - **最小先验干预**：只在真实安全与防误扣费边界设硬门槛（本机回环回调、跨源/重定向拦截、拒收附件绝不静默丢弃、诊断与账单查询必须由你手动点击触发），不替用户自作主张改动计费绑定或隐式升级高价档位。
  - **诚实的认知论**：无法从官方 API 读到剩余赠金就直接标明未知；Priority 被上游降级为 `ON_DEMAND` 或触发备用模型回退时，全部按响应真实回执记录来源与费用，不虚报、不美化。

---

## ⚙️ 常用配置项

在 WebUI 中修改会自动同步写入当前端点配置；如通过配置文件托管，常用项如下：

| 配置项 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `options.project` | 空（面板读取/新建） | 目标 Google Cloud 项目 ID |
| `options.location` | `'global'` | 预设区域（Gemini 4 与 3.8 Flash 官方 PayGo 支持 `global` / `us` / `eu`） |
| `options.failoverOn429` | `false` | 优先健康区域，在预算内换区 |
| `options.failoverLocations` | `['global', 'us', 'eu']` | 可选：跨区故障转移备选区域顺序 |
| `options.escalatePriorityOn429` | `false` | 未启用快速接手时，最后一次重试可使用 Priority |
| `options.fallbackModelOn429` | `false` | 429 后最多短重试一次，再由兼容的备用模型接手 |
| `options.fallbackModel` | `'gemini-3.8-flash'` | 可选：备用模型 ID（裸 `gemini-...` 名称，不含路径） |
| `options.inputAudio` / `inputVideo` / `inputFiles` | `true`（随模型声明生效） | 分别控制原生音频、视频与 PDF/文档附件传入（图片与宿主 `multimodal` 双向同步） |
| `serviceTier` | `'standard'` | 服务档位：`standard`（标准按量 1.0x）或 `priority`（优先按量 1.8x，仅 `global`/`us`/`eu`） |
| `options.oauthProfile` | 自动生成 UUID | 端点凭据隔离配置档 ID（草稿、保存与改名沿用同一配置档） |

---

## 🧰 开发者参考、外部查询与本地验证

<details>
<summary>🔧 自建 OAuth 应用、外部只读能力查询、本地验证与官方文档索引</summary>

### 自建桌面 OAuth 应用准备
在 **Google Auth Platform** 创建 External 类型桌面 OAuth 客户端，所需权限范围：
```text
openid
https://www.googleapis.com/auth/userinfo.email
https://www.googleapis.com/auth/cloud-platform
```
建议在 OAuth 项目预备 Cloud Resource Manager API、Cloud Billing API、Service Usage API 与 Gemini Enterprise Agent Platform API（`aiplatform.googleapis.com`）。用户仍需在自己选择的项目启用模型服务和可选监控。管理接口的[配额项目](https://docs.cloud.google.com/docs/quotas/quota-project)取决于具体方法；无需向用户开放 OAuth 项目的 IAM 权限。

Testing 状态刷新令牌 7 天过期，长期小范围使用请依据 Google 小范围豁免切至 **In Production**（未验证应用终身最多支持 100 个不同账号）。配置优先级：`CORTICO_GEMINI_ENTERPRISE_OAUTH_CLIENT_FILE` 环境变量 > 本机导入配置 > 包内默认配置。

### 外部应用只读查询当前端点多模态能力
```js
const args = [{ name: '你的端点名', mimes: ['audio/wav', 'video/mp4', 'application/pdf'] }];
// llm:gemini-enterprise / model-studio / input-capabilities（支持框架声明的只读 GET）
const url = `/api/webui/providers/llm%3Agemini-enterprise/panels/model-studio/input-capabilities?args=${encodeURIComponent(JSON.stringify(args))}`;
const result = await fetch(url).then(res => res.json());
console.log(result.accepts);
```

### 本地构建与验证
```sh
pnpm install --frozen-lockfile
pnpm run verify   # 依次执行 build:webui（内容哈希 JS/CSS）+ 双端 typecheck + vitest 全量单测
```
在 Cortico 根目录执行 `pnpm describe:extension <扩展目录>` 与 `pnpm check:extension <扩展目录>`。所有单测完全离线，不连接 Google、不创建项目、不产生推理费用；安装后仍建议实测 OAuth 授权、项目准入及各类 World 扩展的原生多模态附件理解效果。

### 官方文档依据
- [桌面 OAuth](https://developers.google.com/identity/protocols/oauth2/native-app) ｜ [安装应用客户端身份](https://developers.google.com/identity/protocols/oauth2#installed) ｜ [OAuth 审核豁免](https://support.google.com/cloud/answer/13464323/)
- [项目创建](https://docs.cloud.google.com/resource-manager/reference/rest/v3/projects/create) ｜ [计费关联](https://docs.cloud.google.com/billing/docs/reference/rest/v1/projects/updateBillingInfo) ｜ [服务启用](https://docs.cloud.google.com/service-usage/reference/rest/v1/services/enable)
- [Model Garden 列表](https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/rest/v1beta1/publishers.models/list) ｜ [Gemini 原生接口](https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/models/inference) ｜ [排查 429](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/deploy/error-code-429) ｜ [Model Garden 计价](https://cloud.google.com/model-garden/pricing)
- 精确模型声明、来源与核实日期见 `src/catalog.ts`，变更历史见 [CHANGELOG.md](./CHANGELOG.md)。

</details>

<!-- 1. 明暗自适应四角星渐隐分割线 -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/divider?mode=dark" />
    <img src="https://readme.sqnori.com/svg/divider?mode=light" alt="divider" width="100%" />
  </picture>
</p>

<!-- 2. 云纪的 Cortico 扩展家族（Unnori Suite — 云端热更新卡片） -->
<details>
<summary>✨ 云纪的 Cortico 扩展家族（Unnori Suite）</summary>

<!-- UNNORI-SUITE:START -->
<p align="center">
  <a href="https://readme.sqnori.com/suite?from=cortico-provider-gemini-enterprise">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/suite?current=cortico-provider-gemini-enterprise&amp;mode=dark" />
      <img src="https://readme.sqnori.com/svg/suite?current=cortico-provider-gemini-enterprise&amp;mode=light" alt="云纪的 Cortico 扩展家族（实时目录）" width="100%" />
    </picture>
  </a>
</p>
<p align="center"><sub>云端实时热更新 — 点击上方卡片打开可点击的 GitHub / npm 传送门：<a href="https://readme.sqnori.com/suite?from=cortico-provider-gemini-enterprise">readme.sqnori.com/suite</a></sub></p>
<!-- UNNORI-SUITE:END -->

</details>

<!-- 3. 专属动态小纸条卡片（未上传定制池时自动回退 default.json） -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/note/@gemini-enterprise?mode=dark" />
    <img src="https://readme.sqnori.com/note/@gemini-enterprise?mode=light" alt="Cat Note" />
  </picture>
</p>

<!-- 4. 自制 OC 举牌计数器 -->
<p align="center">
  <img src="https://counter.sqnori.com/@Unnori.cortico-provider-gemini-enterprise?length=5&amp;height=112&amp;gap=2&amp;hd=1" alt="Visits" />
</p>

<!-- 5. 折叠赞赏区（微信赞赏 0% 抽成优先 + 爱发电备选 + 云端最新鸣谢卡片） -->
<!-- UNNORI-TIP:START -->
<details>
<summary>☕ 请猫猫喝杯奶茶（微信赞赏 · 爱发电与鸣谢名单）</summary>

<p align="center">
  <em>“有钱的捧个钱场，没钱的捧个人场～啥都不捧也可以～祝身体倍儿棒！”</em><br/>
  <strong>优先推荐微信赞赏（0% 平台抽成，直接到账个人钱包）</strong>；微信扫码可<strong>自定义金额</strong>并选择<strong>匿名</strong>或<strong>留言</strong>。
</p>

<p align="center">
  <img src="https://img.sqnori.com/2026/11/d2f19471e015c047bdeaf020ac6a3ea8.jpg" width="210" alt="米诺Minus 的微信赞赏码" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="https://img.sqnori.com/stickers/Nori_love.webp" width="196" alt="云纪递爱心表情包（画师：米画师 @十一飒）" />
</p>

<p align="center">
  也可前往官方爱发电支持（约 6% 平台抽成，同样支持自定义与留言）：<a href="https://ifdian.net/a/nori-studio">ifdian.net/a/nori-studio</a><br/>
  想上鸣谢名单的朋友，请在打赏/发电留言中写下希望展示的昵称；未留言则默认匿名致谢（保护隐私）。
</p>

<p align="center">
  <a href="https://readme.sqnori.com/sponsor?from=cortico-provider-gemini-enterprise">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/credits?mode=dark" />
      <img src="https://readme.sqnori.com/svg/credits?mode=light" alt="鸣谢名单（仅展示最新几位）" />
    </picture>
  </a>
</p>
<p align="center"><sub>独立赞助与完整鸣谢页（双语同步）：<a href="https://readme.sqnori.com/sponsor?from=cortico-provider-gemini-enterprise">readme.sqnori.com/sponsor</a></sub></p>

<p align="center">
  <sub>
    右侧表情包画师：米画师 <a href="https://www.mihuashi.com/profiles/368212">@十一飒</a> ｜ 约稿人：@云纪<br/>
    允许日常聊天用作表情包，<strong>严禁 AI 生图/训练投喂、冒作个人 OC 或任何商业用途</strong>，完整条款见 <a href="https://img.sqnori.com/stickers/LICENSE">stickers/LICENSE</a> 与 <a href="./ASSETS_LICENSE.md">ASSETS_LICENSE.md</a>。
  </sub>
</p>

</details>
<!-- UNNORI-TIP:END -->

<!-- 6. 轻量撒花感谢语 + 三 OC 联名署名章 + 分层版权一行说明 -->
<p align="center">
  <img src="https://img.sqnori.com/stickers/Nori_sparkle.webp" width="56" align="middle" alt="Nori 抱爱心撒花" />
  &nbsp;如果这个小扩展正好帮到你，欢迎点颗 Star 或在赞赏栏留句话，三只小家伙都会超开心～
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/crest?mode=dark" />
    <img src="https://readme.sqnori.com/svg/crest?mode=light" alt="Made with love by 云纪 &amp; 云洄 &amp; Gemini" />
  </picture>
</p>

<p align="center">
  <sub>
    云纪表情包（<code>Nori_*.webp</code>）画师：米画师 <a href="https://www.mihuashi.com/profiles/368212">@十一飒</a>（约稿人 @云纪，见 <a href="https://img.sqnori.com/stickers/LICENSE">stickers/LICENSE</a>）；其余装饰配图均为 AI 辅助生成（含二创改造形象），详见 <a href="./ASSETS_LICENSE.md">ASSETS_LICENSE.md</a>。
  </sub>
</p>
