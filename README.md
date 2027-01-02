<p align="center">
  <img src="https://readme.sqnori.com/hero/gemini-enterprise.webp" width="72" alt="GCP 云桥" />
</p>

<h1 align="center">GCP 云桥 · cortico-provider-gemini-enterprise</h1>

<p align="center">
  简体中文 ｜ <a href="./README_en.md">English</a>
</p>

<!-- UNNORI-BADGES:START -->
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
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/badge?label=Code&amp;value=MIT&amp;tone=sky&amp;mode=dark" />
    <img src="https://readme.sqnori.com/svg/badge?label=Code&amp;value=MIT&amp;tone=sky&amp;mode=light" alt="Code: MIT" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/badge?label=Node&amp;value=%3E%3D22&amp;tone=mint&amp;mode=dark" />
    <img src="https://readme.sqnori.com/svg/badge?label=Node&amp;value=%3E%3D22&amp;tone=mint&amp;mode=light" alt="Node >= 22" />
  </picture>
</p>
<!-- UNNORI-BADGES:END -->

GCP 云桥让你用自己的 Google Cloud 项目，把 Gemini 接到 Cortico / Coopanion 里。图片、音频、视频、PDF 和办公文档都能直接传给模型，429 备用模型、用量监控和公开价估算则是按需再开的选配。

上手只需要支持 Provider API v6 的宿主、和宿主在同一台电脑上的浏览器，以及能操作项目和计费账户的 Google 账号。用内置客户端不需要自己申请 API Key；用量监控和几项 429 容灾策略默认都是关着的，头一次连接可以先跳过，跑通聊上再说。

[安装与首次连接](#安装与首次连接) · [遇到 429 或报错](#遇到-429-或报错) · [多模态、监控与计费说明](#多模态监控与计费说明) · [账号、中转与本机凭据](#账号中转与本机凭据) · [配置与技术参考](#配置与技术参考)

---

<!-- UNNORI-GALLERY:START -->
<p align="center">
  <img src="https://img.sqnori.com/readme/screenshots/gemini-enterprise/01-cover.webp" width="840" alt="GCP 云桥 宣传首图" />
</p>

<p align="center"><sub>配置跑通后，「Google 账号、项目与区域」三张卡片依次变成就绪状态，下方「模型能力与计价」会列出当前型号支持哪些附件以及公开单价。</sub></p>
<!-- UNNORI-GALLERY:END -->

## 安装与首次连接

动手前先看两件事，省得中途卡住或误扣费：

- **授权和数据去向**：用内置客户端登录时，Google 授权页会显示应用名 [Cortico Cloud Bridge](https://cortico-cloud.sqnori.com/)。登录时的授权码、PKCE 验证值，以及令牌续期时的刷新令牌，会经开发者的 Cloudflare Worker 转发给 Google；你的聊天内容、附件和所有项目管理请求始终由本机直发 Google，不经过中转。想自己托管 OAuth 的话，展开面板里的「自定义 OAuth 桌面客户端」导入你自己的桌面客户端 JSON，或者用环境变量指定文件即可。
- **哪些操作会扣费**：读取项目、检查开通状态和刷新公开价目表都不会发模型请求。模型服务开通以后，连通性测试、429 路由诊断和日常对话都会向你选中的 Google Cloud 项目发送真实请求，费用由 Google 计入该项目账单。

### 安装扩展

1. 打开 Coopanion，进入 **模型供应商 → 扩展市场**。
2. 展开 **「手动安装」→「从 npm 安装」**，填入下面的包名，不要粘贴网址：
   ```text
   cortico-provider-gemini-enterprise
   ```
   > 镜像还没同步上时，可以先去 [GitHub Releases](https://github.com/Unnori/cortico-provider-gemini-enterprise/releases) 下 `.tgz`，解压后挑里面带 `package.json` 的 `package` 目录本地安装。
3. 装完重启宿主，在 **模型供应商 → 新建** 里选 **GCP 云桥**，英文界面里叫 **Gemini Enterprise Agent Platform**。

### 顺着面板完成首次连接

你可以先登录再保存连接，四块面板都会跟着宿主切换浅深主题。另外别把这条连接起名叫 `draft`，宿主拿这个名字标记还没保存的新建草稿，起这个名字会被拦下来。

1. **登录 Google**
   - 在「Google 账号、项目与区域」里点击「登录 Google」，在同机系统浏览器里完成授权。本机回调只监听 `127.0.0.1`，5 分钟超时；如果浏览器没自动弹出来，用面板里的「打开 Google 授权」或「重新打开授权页」手动拉起就行。
   - 切回面板看见脱敏邮箱和就绪边框，登录就成了。还没保存的草稿凭据只留在内存里，闲置 30 分钟或重启宿主就会清掉，配完记得保存。
2. **挑项目、定区域**
   - 点「读取项目」从活跃项目里挑一个，或者展开「新建 Google Cloud 项目」在线新建。头一回用 Google Cloud 的话，先点面板里的链接同意服务条款。
   - 区域默认留 `global` 就好，全球标准价，容量池也最大，没有数据驻留要求不用换单区域。再点「检查开通状态」，计费、Agent Platform API 和 Cloud Monitoring 三项状态会分开列出来。
3. **关联计费并开通模型服务**
   - 项目还没就绪的话，选好计费账户，已有有效关联直接沿用就行，然后点击「关联计费并启用 Agent Platform API」，在弹窗里核对后确认。
   - 想看限额和 429 比例，可以顺手勾上「同时启用 Cloud Monitoring API（可选）」。这一项默认关闭，不勾完全不影响聊天；就算监控开通没成功，前面配好的计费和模型服务照样生效，不用重来。
4. **挑好模型、测通再保存**
   - 到「模型与生成」点「获取模型列表」，选定型号、推理强度和服务档位；当前型号支持到哪一档，下方「模型能力与计价」都会直接标出来。
   - 确认过前面的计费说明后，可以点击「测试所选模型」发一次极短真实请求。看到「连接成功」、耗时、返回通道、Google 回传的 `modelVersion`，以及分开列出的回答和推理 token 数，说明本机到 Google 推理端点已经通了。Google 返回的版本和请求 ID 不一样时界面会提醒你，缺失时也不会拿请求 ID 凑数。确认无误后保存连接。

---

## 遇到 429 或报错

聊到一半撞上 429，或者面板里冒出红字，先别急着卸扩展重装。动手调策略或做探测之前，先核对默认状态和计费边界。

云桥默认走 `global` 的 Standard PayGo，429 备用模型、自动换区和自动升档 Priority 均默认关闭。开启自动换区时，非 `global` 区域公开单价约贵 10%；开启自动升档 Priority 时，公开单价约 1.8 倍。模型连通测试与路由诊断都会向当前所选 Google Cloud 项目发送真实请求并按公开价计费；读取用量监控不发模型请求，首次查询会先弹窗征求本次登录会话同意，超出 Google Cloud 免费量后可能单独收取监控查询费。

> <img src="https://img.sqnori.com/stickers/Nori_idea.webp" width="58" align="left" alt="Nori 亮起小灯泡" />
> <strong>怕聊天卡顿的话</strong>：在「区域路由与 429 限流策略」里勾上「429 时由备用模型快速接手」，默认备用模型是 `gemini-3.8-flash`。打开这项后，快速接手会排在自动升档 Priority 前面。<br clear="left" />

### 频繁撞上 HTTP 429 限流

- **默认排队和冷却**：不用配置，默认生效。同一条连接按项目和模型排队发请求，遇到 429 会自己把发包间隔拉宽，顺了再慢慢缩回去。重试耗尽后，当前模型进入 30 秒冷却，到期时拿下一条真实请求探一次，要是还受限就依次拉到 60 秒、120 秒。冷却期里 Core 的重提交共享这份状态，本地拦下的那次不会多算一次上游尝试。
- **备用模型快速接手**：默认关闭。勾上「429 时由备用模型快速接手」以后，主模型头一次撞 429 通常等 0.75–1.5 秒、最多再试一次；要是还被限、主模型仍在冷却，或者 Google 给的 `RetryInfo` 要求等太久，就直接改由附件兼容的备用模型接手，来源、推理档位和费用都按实际跑的那个模型记。备用模型吃不下当前附件时，云桥保留原报错，不会悄悄丢掉附件；已经取消或已经开始输出的回复也不会半路换模型。
- **自动换区重试**：默认关闭，关闭快速接手时才生效。持续 429 单区最多试 3 次，开启「429 限流时自动换区重试」后最多 4 次，其中包含可选的一次 Priority；认证和网络故障混在一起时，单次生成封顶 6 次上游请求。默认按 `global → us → eu` 顺着切，切到健康的备用区会沿用 3 分钟，返回 404 的备用区排除 6 小时，非 `global` 区域公开单价约贵 10%。
- **自动升档 Priority**：默认关闭，同样在关闭快速接手时生效。勾选「429 时尝试一次 Priority PayGo」，会把最后一次 Standard 重试换成 `global` / `us` / `eu` 的 Priority PayGo，公开价约 1.8 倍，被上游降级为 `ON_DEMAND` 则按标准价估算。只要失败或被降级，自动升档会暂停 5 分钟；你自己手动选的 Priority 档位不受暂停影响。
- **分不清是哪里堵了**：可点击「429 路由诊断」，把多区域节点和对照模型分别探一遍。这轮探测不动聊天冷却，只说明探测那一刻通不通，没法靠 429 反推 Usage Tier。

### 对照屏幕提示排查

先找跟眼前提示对得上的那一行，通常改一项设置或核对一个权限就能恢复：

| 屏幕提示或现象 | 先查什么、怎么恢复 |
| :--- | :--- |
| 连接名为 `draft` 时提示改名 | 宿主拿 `draft` 标未保存的新建连接。先在宿主里给这条连接换个名字，再继续登录或保存。 |
| 无法解密或验证本机凭据 | 系统保险库锁着，或者环境变量 `CORTICO_GEMINI_ENTERPRISE_OAUTH_KEY` 跟加密时那一份对不上。原密文云桥动都没动，解锁保险库或换回原密钥重启就行。密钥真丢了，先去 [Google 账号](https://myaccount.google.com/connections) 撤权，再新建连接重登。 |
| 系统保险库不可用，凭据仅留内存 | 当前环境没有可用的系统凭据库或可选原生模块，也没配外部密钥，登录后只在本次进程有效，重启要重登。无桌面环境可以在首次保存前注入 `CORTICO_GEMINI_ENTERPRISE_OAUTH_KEY`。 |
| 选定单区域返回 404 | 这个单区域没开放当前模型。把主区域切回 `global` 就行；Gemini 4 与 3.8 Flash 官方 PayGo 支持 `global` / `us` / `eu`，`gemini-helium` 只支持 `global` / `us`。 |
| 读取监控提示服务停用 | 监控关着完全不影响模型聊天。核对提示里的消费项目跟所选项目一致后，可以点击「一键启用监控」并确认项目 ID，单独把 `monitoring.googleapis.com` 补开，计费、模型和权限都不会动，生效后再点击「读取监控」。没看到按钮的话，查一下 `serviceusage.services.get`、`serviceusage.services.enable` 和 `serviceusage.operations.get` 这三项权限。 |
| Google 拒绝使用该配额项目 | 核对当前项目和账号有没有 `serviceusage.services.use` 权限，读监控还要有 `monitoring.timeSeries.list`。 |
| 附件被拒收或开关不可选 | 上游拒收附件时云桥会直接报错，不会悄悄剥掉附件改发纯文本。先看单文件有没有超过 50 MiB、单次请求附件合计有没有超过 128 MiB，再去「模型能力与计价」核对当前型号支不支持、对应类别有没有勾上。 |

---

## 多模态、监控与计费说明

### 原生多模态输入与推理强度

- **已核实型号**：Gemini 3.8 Flash、4 Argon、4 Carbon、4 Hydrogen、4 Neon 与 [Gemini Helium](https://docs.cloud.google.com/gemini/platform/models/gemini/helium)。后四款除了图片、音频、视频、PDF 和纯文本，还支持 Office 与 OpenDocument。`gemini-helium` 只向部分地区已验证的企业客户开放，支持 `global` 和 `us`，单次输出最多 65,536 token，不会自动续写。
- **新型号和兼容模式**：点「获取模型列表」就能刷新目录，也可以直接填官方模型 ID。目录写明了输入类别的型号，云桥按目录收窄格式；还没逐项核实的通用代际型号，以及官方价目表明确列了图像、视频、音频输入的新命名型号，可以用兼容模式发常见图片、音视频、PDF 和纯文本，Google 仍可能拒收个别格式。你手动关掉的附件通道，换模型后会保持关闭；专用端点和认不出的 ID 不会自动放开附件。
- **源字节直传和发送窗口**：附件按原始内嵌字节直发 Google 官方接口，不在本机做音频转写、视频抽帧或 PDF 抽字。单文件上限 50 MiB，单次请求附件合计上限 128 MiB。原始字节只跟着最新这一批消息和它的工具循环发送，等你有新消息进来，旧附件不会再反复重发。
- **推理档位**：已核实型号支持 `LOW`、`MEDIUM`、`HIGH`；Hydrogen、Neon 和 Helium 多一档 `XHIGH`；Helium 还有 `MINIMAL`，默认 `HIGH`。未核实的型号选「上游默认」就好，不支持的档位保存或校验时会直接拦下；当前型号支持哪几档、默认是哪一档，「模型能力与计价」里都会直接写明。

### Google Cloud 用量监控

读取监控复用 `cloud-platform` 范围直接调用 [Monitoring timeSeries.list](https://cloud.google.com/monitoring/api/ref_v3/rest/v3/projects.timeSeries/list)，不发模型请求，需要 `monitoring.timeSeries.list` 和 `serviceusage.services.use` 权限。每次登录后头一回查询都会弹窗征求同意，授权只在本次登录会话有效，点了取消既不发请求也不影响聊天；[超出免费量](https://cloud.google.com/products/observability/pricing#api-pricing)后 Google 可能单独计费。

确认过上面的权限和计费边界后，展开默认收起的「用量监控、余额与赠金」面板，选近 1、12 或 24 小时，再点击「读取监控」，就能看到下面三组指标：

- `paygo_limit`：近 24 小时最新的 Standard / Priority 限额。Usage Tier 只认 Standard 的 `TIER_n_LIMIT` 标签，只有 TPS 会换算成 TPM。
- `consumed_token_throughput`：按分钟汇总 Google 已折算的吞吐，列出最近样本、峰值，以及 Standard 峰值占最新限额的比例。就算没顶到限额，上游仍可能返回 429。
- `model_invocation_count`：汇总所选项目里当前模型在所有区域的请求，包括其他客户端和诊断请求，给出 429 次数和占比、Priority 降级次数以及降级里的 429 次数。云端指标会晚几分钟才上来，同样的查询在内存里缓存 1 分钟；查不到样本或查询失败时，界面如实保持未知。

### 公开单价、费用估算与计费状态

- **公开单价和场景切换**：「模型能力与计价」按型号、区域和服务档位去对 [Google 公开价目表](https://cloud.google.com/model-garden/pricing)，本机缓存 24 小时，想看最新价可以点「刷新价格」跳过缓存。打开 429 换区、Priority、备用模型，或者遇到超过 200K 上下文分档时，三栏上方会出现原地场景切换。价目表没对上时会明确提醒；有内置快照就标出来源和日期，实在没有可用报价就只记 token，不拿固定倍率硬算。
- **估算口径和计费查询**：宿主显示的是赠金抵扣前的公开价估算，不会重复算缓存输入和推理输出；实际走了换区、Priority 或备用模型时，按上游真实回执算，最终扣费以 Google Cloud 账单为准。「用量监控、余额与赠金」里还能手动查看项目有没有绑计费、计费账户名、开启状态和结算币种，并附了直达赠金、费用报表和预算告警的控制台入口。

> <img src="https://img.sqnori.com/stickers/Nori_peek.webp" width="58" align="left" alt="Nori 探头观察" />
> <strong>为什么余额这一格留白</strong>：Google Cloud 公开的 Cloud Billing REST API v1 没返回赠金还剩多少、账单实付还剩多少。云桥宁可把余额标成未知，也不拿「已启用计费」「预算上限」或本地估算凑数；平时打开面板或轮询也不会私下拉账单、发付费推理请求。<br clear="left" />

---

## 账号、中转与本机凭据

> <img src="https://img.sqnori.com/stickers/Nori_plead.webp" width="58" align="left" alt="Nori 认真提醒" />
> <strong>发日志前留个心眼</strong>：你的项目管理和模型对话全是由本机直连 Google 官方接口。往外发排障日志或截图前，别把宿主连接目录下的个人 OAuth 凭据文件一并打包出去。<br clear="left" />

- **授权和中转边界**：在系统浏览器里走 PKCE S256 和随机 `state` 登录，回调只监听本机 `127.0.0.1`，5 分钟超时。[内置客户端](./resources/desktop-oauth.json)本身不含 `client_secret`。登录时的授权码与 PKCE 验证值、续期时的刷新令牌会经 HTTPS POST 交给 Cloudflare Worker，由 Worker 核验、补齐客户端凭据再转发给 Google 并把响应带回来。Worker 代码不记授权载荷，云平台自身可能保留请求元数据，详情见[隐私政策](https://cortico-cloud.sqnori.com/privacy)。
- **本机加密和目录隔离**：令牌、账号邮箱和导入的客户端凭据按连接各自存在连接目录内的 `.gemini-enterprise-oauth/<oauthProfile>/`，用 AES-256-GCM 加密，不会去读别的连接目录，也不跨目录共用档案。随机密钥默认交给 Windows 凭据管理器、macOS 钥匙串或 Linux Secret Service 保管；系统凭据库或可选原生模块不可用、又没配外部密钥时，新凭据只留在内存里，重启得重登或重新导入。模型目录缓存和项目设置不在凭据加密范围里。
- **无桌面环境**：首次保存前，可以让密钥管理工具往宿主进程注入 `CORTICO_GEMINI_ENTERPRISE_OAUTH_KEY`，格式为 32 个随机字节的标准 Base64 且带填充，云桥会按配置档派生独立密钥。别把密钥放进扩展目录、配置档或备份里；旧密文还得靠原密钥解，打算换存储方式前，趁原密钥还在，先退出并重置已导入的客户端。
- **复制、改名和本机退出**：复制连接需要重新登录，改名会保留登录。「本机退出」只清理当前连接的本机令牌和关联缓存，不会撤销 Google 端授权，也不会牵连同一账号下的其他客户端；重登后记得再看一眼项目和模型有没有选对。自己另外留过备份的，需要单独清理。
- **删除连接、撤权和自定义客户端**：在宿主里删除连接，会把该连接目录内的本机凭据和对应的系统密钥条目一起清掉。如果想彻底终止 Google 端授权，趁退出、删连接或换号之前使用「撤销 Google 授权」并在弹窗确认；这步可能把同一账号在这个 OAuth 项目下的其他客户端一并断开。点「恢复内置默认」会清空导入的客户端副本；要是设了环境变量 `CORTICO_GEMINI_ENTERPRISE_OAUTH_CLIENT_FILE`，就以那个源文件为准，由你自行管理，只挑换票地址可信的桌面客户端来用。

---

## 配置与技术参考

<details>
<summary>展开查看常用配置项、Cortico 契约、自建 OAuth 与本地验证命令</summary>

<!-- UNNORI-REFERENCE:START -->
### 常用配置项

在 WebUI 里改动的选项会自动写回当前端点配置；如果你用配置文件管理，常用字段如下：

| 配置项 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `options.project` | 空，面板读取或新建 | 目标 Google Cloud 项目 ID |
| `options.location` | `'global'` | 预设区域，Gemini 4 与 3.8 Flash 官方 PayGo 支持 `global` / `us` / `eu` |
| `options.failoverOn429` | `false` | 优先健康区域，关闭快速接手时在预算内换区重试，非 `global` 约贵 10% |
| `options.failoverLocations` | `['global', 'us', 'eu']` | 可选：跨区故障转移的备选区域顺序 |
| `options.escalatePriorityOn429` | `false` | 关闭快速接手时，最后一次 Standard 重试可改用 Priority，约 1.8x |
| `options.fallbackModelOn429` | `false` | 429 后最多短重试一次，再由附件兼容的备用模型接手 |
| `options.fallbackModel` | `'gemini-3.8-flash'` | 可选：备用模型 ID，填裸 `gemini-...` 名称，不含路径 |
| `options.inputAudio` / `inputVideo` / `inputFiles` | `true`，受模型声明约束 | 分别控制原生音频、视频与 PDF/文档附件传入，图片直接对应宿主 `multimodal` 字段 |
| `serviceTier` | `'standard'` | 服务档位，可选 `standard` 1.0x 或 `priority` 1.8x，仅限 `global` / `us` / `eu` |
| `options.oauthProfile` | 自动生成 UUID | 端点凭据隔离配置档 ID，草稿、保存与改名沿用同一配置档 |

### Cortico 契约、Tags 与 Philosophy

- **契约与边界**：在 [package.json](./package.json) 声明 `cortico.kind = "provider"`、`cortico.api = 6` 与 `cortico.tags = []`，在 [describe.json](./describe.json) 声明 `gemini` 协议、`oauth` 鉴权、多模态输入、6 项 `reasoningTiers` 含上游默认，以及 2 档 `serviceTiers`。运行期只停留在 Provider 层，不读写 `Memory`、`Persona`、`World` 或其他连接的目录，WebUI 样式和 DOM 全部收在自身面板根节点里，不碰宿主其他区块。
- **Tags 说明**：声明空数组 `[]`。全程直连 Google Cloud 官方企业级平台 API 与标准桌面 OAuth，不走非官方消费级协议，也不触发任何警示标签。
- **Philosophy 落点**：
  - 面向未来设计：模型声明、区域路由、429 退避、实时报价和编解码拆开维护，列表里还没收录的新模型 ID 照样能按上游默认正常聊天。
  - 最小先验干预：只在安全和防误扣费的硬边界设门槛，包括本机回环回调、禁止重定向泄密、拒收附件不静默丢弃，以及诊断与账单查询全由手动触发，不会私下替你改绑计费或升到高价档。
  - 诚实的认知论：官方 API 没给剩余赠金就明明白白显示未知；Priority 被降级为 `ON_DEMAND` 或切到备用模型时，照上游真实回执记来源和费用。

### 自建桌面 OAuth 应用

在 **Google Auth Platform** 创建 External 类型的桌面 OAuth 客户端，勾选这三条权限范围：

```text
openid
https://www.googleapis.com/auth/userinfo.email
https://www.googleapis.com/auth/cloud-platform
```

建议在 OAuth 项目提前备好 Cloud Resource Manager API、Cloud Billing API、Service Usage API，以及 `aiplatform.googleapis.com` 对应的 Gemini Enterprise Agent Platform API。用户仍要在自己挑的项目里开通模型服务和可选监控；管理接口的[配额项目](https://docs.cloud.google.com/docs/quotas/quota-project)取决于具体方法，不需要给用户开 OAuth 项目的 IAM 权限。Testing 状态下刷新令牌 7 天过期，个人长期小范围自用可以按 Google 豁免切到 **In Production**，未验证应用终身最多支持 100 个不同账号。配置优先级为 `CORTICO_GEMINI_ENTERPRISE_OAUTH_CLIENT_FILE` > 本机导入 JSON > 包内默认配置。

### 外部只读查询当前端点多模态能力

```js
const args = [{ name: '你的端点名', mimes: ['audio/wav', 'video/mp4', 'application/pdf'] }];
// llm:gemini-enterprise / model-studio / input-capabilities，支持框架声明的只读 GET
const url = `/api/webui/providers/llm%3Agemini-enterprise/panels/model-studio/input-capabilities?args=${encodeURIComponent(JSON.stringify(args))}`;
const result = await fetch(url).then(res => res.json());
console.log(result.accepts);
```

### 本地构建与验证

```sh
pnpm install --frozen-lockfile
pnpm run verify   # 依次执行 build:webui、双端 typecheck 与 vitest 全量单测
```

在 Cortico 根目录执行 `pnpm describe:extension <扩展目录>` 与 `pnpm check:extension <扩展目录>`。所有单测全部离线跑完，不连 Google、不建项目、不花推理费；装进宿主后，仍建议实地过一遍 OAuth 授权、项目准入以及各 World 里的多模态附件效果。

### 官方文档依据

- [桌面 OAuth](https://developers.google.com/identity/protocols/oauth2/native-app) ｜ [安装应用客户端身份](https://developers.google.com/identity/protocols/oauth2#installed) ｜ [OAuth 审核豁免](https://support.google.com/cloud/answer/13464323/)
- [项目创建](https://docs.cloud.google.com/resource-manager/reference/rest/v3/projects/create) ｜ [计费关联](https://docs.cloud.google.com/billing/docs/reference/rest/v1/projects/updateBillingInfo) ｜ [服务启用](https://docs.cloud.google.com/service-usage/reference/rest/v1/services/enable)
- [Model Garden 列表](https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/rest/v1beta1/publishers.models/list) ｜ [Gemini 原生接口](https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/models/inference) ｜ [排查 429](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/deploy/error-code-429) ｜ [Model Garden 计价](https://cloud.google.com/model-garden/pricing)
- 精确模型声明与核实日期见 `src/catalog.ts`，版本变更记录见 [CHANGELOG.md](./CHANGELOG.md)。
<!-- UNNORI-REFERENCE:END -->

</details>

<!-- 1. 明暗自适应四角星渐隐分割线 -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/divider?mode=dark" />
    <img src="https://readme.sqnori.com/svg/divider?mode=light" alt="divider" width="100%" />
  </picture>
</p>

<!-- 2. 云纪作坊的其他作品 -->
<details>
<summary>云纪作坊的其他作品（Unnori Suite）</summary>

<!-- UNNORI-SUITE:START -->
<p align="center">
  <a href="https://readme.sqnori.com/suite?from=cortico-provider-gemini-enterprise">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/suite?current=cortico-provider-gemini-enterprise&amp;mode=dark" />
      <img src="https://readme.sqnori.com/svg/suite?current=cortico-provider-gemini-enterprise&amp;mode=light" alt="云纪的 Cortico 扩展家族（实时目录）" width="100%" />
    </picture>
  </a>
</p>
<p align="center"><sub><a href="https://readme.sqnori.com/suite?from=cortico-provider-gemini-enterprise">查看其他扩展的 GitHub 和 npm 页面</a></sub></p>
<!-- UNNORI-SUITE:END -->

</details>

<!-- UNNORI-NOTE:START -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/note/@gemini-enterprise?mode=dark" />
    <img src="https://readme.sqnori.com/note/@gemini-enterprise?mode=light" alt="云纪作坊的随机小纸条" />
  </picture>
</p>
<!-- UNNORI-NOTE:END -->

<!-- UNNORI-COUNTER:START -->
<p align="center">
  <img src="https://counter.sqnori.com/@Unnori.cortico-provider-gemini-enterprise?length=5&amp;height=112&amp;gap=2&amp;hd=1" alt="访问次数" />
</p>
<!-- UNNORI-COUNTER:END -->

<!-- 5. 折叠赞赏区：手写说明与权属条款留在槽外，仅动态鸣谢卡片位于槽内 -->
<details>
<summary>请狐狸喝杯奶茶（微信赞赏 · 爱发电与鸣谢名单）</summary>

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

<!-- UNNORI-TIP:START -->
<p align="center">
  <a href="https://readme.sqnori.com/sponsor?from=cortico-provider-gemini-enterprise">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/credits?mode=dark" />
      <img src="https://readme.sqnori.com/svg/credits?mode=light" alt="鸣谢名单（仅展示最新几位）" />
    </picture>
  </a>
</p>
<!-- UNNORI-TIP:END -->

<p align="center"><sub>独立赞助与完整鸣谢页（双语同步）：<a href="https://readme.sqnori.com/sponsor?from=cortico-provider-gemini-enterprise">readme.sqnori.com/sponsor</a></sub></p>

<p align="center">
  <sub>
    右侧表情包画师：米画师 <a href="https://www.mihuashi.com/profiles/368212">@十一飒</a> ｜ 约稿人：@云纪<br/>
    允许日常聊天用作表情包，<strong>严禁 AI 生图/训练投喂、冒作个人 OC 或任何商业用途</strong>，完整条款见 <a href="https://img.sqnori.com/stickers/LICENSE">stickers/LICENSE</a> 与 <a href="./ASSETS_LICENSE.md">ASSETS_LICENSE.md</a>。
  </sub>
</p>

</details>

<!-- 6. 手写感谢语、作坊章与分层权属说明 -->
<p align="center">
  <img src="https://img.sqnori.com/stickers/Nori_sparkle.webp" width="56" align="middle" alt="Nori 抱爱心撒花" />
  &nbsp;如果这个小扩展正好帮到你，欢迎点颗 Star 或在赞赏栏留句话，我们都会超开心～
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/crest?mode=dark" />
    <img src="https://readme.sqnori.com/svg/crest?mode=light" alt="云纪作坊 / Unnori Studio" />
  </picture>
</p>

<p align="center">
  <sub>
    云纪表情包（<code>Nori_*.webp</code>）画师：米画师 <a href="https://www.mihuashi.com/profiles/368212">@十一飒</a>（约稿人 @云纪，见 <a href="https://img.sqnori.com/stickers/LICENSE">stickers/LICENSE</a>）；界面图标另行许可，其余装饰配图均为 AI 辅助生成（含二创改造形象），详见 <a href="./ASSETS_LICENSE.md">ASSETS_LICENSE.md</a>。
  </sub>
</p>
