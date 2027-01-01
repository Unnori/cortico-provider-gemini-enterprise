<p align="center">
  <img src="https://readme.sqnori.com/hero/gemini-enterprise.webp" width="170" alt="Gemini Enterprise Agent Platform" />
</p>

<h1 align="center">Gemini Enterprise Agent Platform · cortico-provider-gemini-enterprise</h1>

<p align="center">
  Use Gemini in Cortico or Coopanion with your own Google Cloud project. Send attachments, monitor usage and estimate costs.
</p>

<p align="center">
  <a href="./README.md">简体中文</a> ｜ English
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

> **Cortico Layer &amp; Tags**: `kind = "provider"` · `api = 6` · Tags: `experimental` (Official Google Cloud APIs &amp; standard desktop OAuth only — no unofficial consumer endpoints)

---

<!-- UNNORI-GALLERY:START -->
<p align="center">
  <img src="https://img.sqnori.com/readme/screenshots/gemini-enterprise/01-cover-en.webp" width="840" alt="Gemini Enterprise Agent Platform Cover" />
</p>
<!-- UNNORI-GALLERY:END -->

## ✨ Highlights

This independent provider lets your Coo use Gemini. Sign in with Google, then choose a project, region and model. Model access depends on the project and region. Google bills the selected project.

| Capability | Details | Status |
| :--- | :--- | :---: |
| **Desktop OAuth &amp; Project Setup** | Sign in through your browser, list or create projects, link billing and enable the Agent Platform API | ✅ |
| **Adaptive HTTP 429 handling** | Per-model pacing, short retries, cooldown and recovery probes; optional fast backup, regional failover and Priority | ✅ |
| **Cloud Monitoring** | Usage Tier, PayGo limits, weighted minute throughput, HTTP 429 rate and Priority downgrades | ✅ |
| **Native Multimodal &amp; Reasoning** | Images, audio, video, PDFs, text and model-specific Office files; `MINIMAL` through `XHIGH` where supported | ✅ |
| **Costs &amp; Billing** | Refresh public Model Garden prices, estimate costs by region and tier, check billing status and open Google’s reports | ✅ |

- **Check the app name**: Google shows [Cortico Cloud Bridge](https://cortico-cloud.sqnori.com/) when you use the built-in client. No API key is required. The developer’s relay handles code exchange and token renewal. Messages and attachments go directly to Google. You can also import your own desktop OAuth client.
- **Chat during throttling**: Defaults to `global` Standard PayGo. With fast backup enabled, the primary gets one short retry after a 429.
- **Host WebUI**: *Google account, project &amp; region*, *Model &amp; generation*, *Model capabilities &amp; pricing*, and *Usage monitoring, billing and credits* follow the host theme.

> <img src="https://img.sqnori.com/stickers/Nori_idea.webp" width="58" align="left" alt="Nori lightbulb idea" />
> <strong>For chat</strong>: Enable “Switch quickly to a backup model on 429” under Region routing &amp; 429 failover. The default backup is `gemini-3.8-flash`. Fast backup takes precedence over automatic Priority escalation.<br clear="left" />

---

## 🚀 Install and Connect

You need a host that supports Provider API v6, a browser on the same computer and a Google account with access to a Cloud project and billing account. **Model tests and routing diagnostics send real requests and may incur charges.**

1. Open Coopanion and go to **Model connections → Extension market**.
2. Expand **Manual install → Install from npm** and enter the package name (not a URL):
   ```text
   cortico-provider-gemini-enterprise
   ```
   > If your registry mirror is behind, download the `.tgz` from [GitHub Releases](https://github.com/Unnori/cortico-provider-gemini-enterprise/releases), extract it and install from the `package` folder containing `package.json`.
3. Restart the host, open **Model connections → New**, and choose **Gemini Enterprise Agent Platform**.
4. Walk through the four panels in order (you can sign in before saving the connection):
   - **Step 1 · Sign in with Google**: Click **Sign in with Google** to authorize in your local browser (the browser must run on the same computer as the host; use *Open Google authorization* or *Reopen authorization page* if needed).
   - **Step 2 · Pick or create a project &amp; region**: Click **Load projects** to choose an active project (first-time Cloud users should accept Google Cloud terms via the console link first), or create one inline. Leave the region on `global` unless you need residency pinning.
   - **Step 3 · Check billing and API access**: Check billing, Agent Platform and Cloud Monitoring separately. To configure model access, select an open account and click **Configure billing and enable Agent Platform API**. Select **Also enable the Cloud Monitoring API (optional)** if you want usage metrics. This box is unchecked by default. The wizard preserves any active billing link. If monitoring fails, completed billing and model setup stays in place.
   - **Step 4 · Select a model and save**: Click **Fetch model list**, then choose a model, reasoning depth and service tier. Optionally run **Test selected model**. Save the connection. Draft credentials expire after 30 minutes of inactivity or a restart.
     **Test selected model** sends one request and shows elapsed time, served tier, Google’s `modelVersion` and token usage, with answer and thinking tokens listed separately. A different version triggers a notice and may reflect alias resolution. A missing version is never filled in with the requested ID.

---

## 📖 429 Retries, Usage and Cost Estimates

### Adaptive HTTP 429 handling and routing diagnosis

Each connection serializes requests per project and model. A 429 increases spacing; successes gradually reduce it. Exhausting retries starts a 30-second cooldown. The next real request after cooldown tests recovery once. Repeated failures extend the cooldown to 60 and then 120 seconds. Core resubmissions share this state. A local rejection adds no upstream attempt.

- **Fast backup enabled**: After a 429, wait about 0.75–1.5 seconds and retry once. Another 429, an active cooldown, or a `RetryInfo` delay exceeding the short wait budget sends the request to the backup. Model attribution and pricing follow the actual route. Incompatible attachments preserve the original error. Cancelled requests and partial replies never switch models.
- **Fast backup disabled**: Repeated 429s allow up to 3 attempts on one region or 4 with regional failover, including the optional Priority attempt. Mixed failures including authentication and network errors are capped at 6 upstream attempts per generation. Regional failover defaults to `global → us → eu`. A successful alternate stays preferred for 3 minutes. A 404 excludes an alternate region for 6 hours. Non-global regions cost about 10% more.
- **Automatic escalation**: Replace the last Standard retry with Priority on `global` / `us` / `eu` (~1.8x, Standard rates if downgraded). A failure or downgrade pauses automatic escalation for 5 minutes. Explicit Priority selection still applies.

**429 routing diagnosis** sends independent, billable probes without changing chat cooldowns. Probe results indicate availability at that moment; they cannot establish Usage Tier.

### Google Cloud usage monitoring

Under *Usage monitoring, billing and credits*, choose the last 1, 12 or 24 hours and click **Read metrics**. Consent lasts for the current login. The panel reuses `cloud-platform` and calls [Monitoring timeSeries.list](https://cloud.google.com/monitoring/api/ref_v3/rest/v3/projects.timeSeries/list) on demand without invoking a model. Reads require `monitoring.timeSeries.list` and `serviceusage.services.use`. Google may [charge for reads](https://cloud.google.com/products/observability/pricing#api-pricing) beyond the free allowance.

If Google reports a disabled service, the panel checks the service, consumer and selected project's API status. When they match, click **Enable monitoring**, verify the project ID, then click **Read metrics** again once activation takes effect. This only enables `monitoring.googleapis.com` on that project. Billing, models and IAM grants stay unchanged. If the button is unavailable, check the account, consumer and service or contact your administrator. Checking status requires `serviceusage.services.get`; enabling the API requires `serviceusage.services.enable`. Check `serviceusage.operations.get` for operation tracking.

- `paygo_limit`: latest Standard and Priority limits reported in the last 24 hours. Only the Standard `TIER_n_LIMIT` label determines Usage Tier. Only TPS is converted to TPM.
- `consumed_token_throughput`: latest sampled minute, peak, and Standard peak relative to the latest Standard limit. Google already weights these tokens. Requests can still return 429 below the limit.
- `model_invocation_count`: project-wide requests for the selected model across all regions, including other clients and diagnostics. Shows the 429 count and rate, Priority downgrades and 429s among those downgrades. Metrics can lag by several minutes. Identical reads are cached in memory for 1 minute. Missing or failed metrics remain unknown.

### Native Multimodal Inputs &amp; Five Reasoning Tiers

- **Verified models**: Gemini 3.8 Flash, 4 Argon, 4 Carbon, 4 Hydrogen, 4 Neon and [Gemini Helium](https://docs.cloud.google.com/gemini/platform/models/gemini/helium). The last four also accept Office and OpenDocument files. Use `gemini-helium` in `global` or `us`. Google limits Helium to verified enterprise customers in select regions. This provider returns one segment of up to 65,536 tokens.
- **New models**: Fetch the catalog or enter the official ID. Explicit catalog input categories narrow the accepted formats. Recognized general-purpose versioned IDs and new single-name models with image, video and audio inputs listed in Google's price table can use common images, audio, video, PDF and plain-text files in compatibility mode. Google may reject some formats. Disabled inputs stay off across model changes. Dedicated endpoints and unrecognized IDs do not automatically receive attachments.
- **Raw Inline Bytes &amp; Limits**: Sends original image, audio, video, PDF, and document bytes directly to Google's native API without local transcription, frame extraction, or PDF text stripping. Enforces **50 MiB per file** and **128 MiB per request**, using the latest-delivery-batch policy (kept across the active tool loop, not re-sent once newer user turns arrive).
- **Reasoning**: Verified models offer LOW, MEDIUM and HIGH. Hydrogen, Neon and Helium also offer XHIGH. Helium adds MINIMAL and defaults to HIGH. Select *Upstream default* for unverified models. Media refusals are reported rather than silently retried as text.

### Cost Estimates and Billing

- **Refresh prices**: The provider matches the selected model, region and service tier against [Google’s public price list](https://cloud.google.com/model-garden/pricing). Manual refresh bypasses the 24-hour cache. Missing matches are reported separately from a successful fetch. The panel shows a dated built-in snapshot where available. Otherwise only usage is recorded; missing rates are never extrapolated.
- **Cost estimates**: The host estimates costs before credits, counting cached input and thinking tokens only once. After a retry or fallback, estimates use the region, model and service tier that handled the request. Your Google Cloud bill is the final record.
- **Manual Billing Status**: The *Usage monitoring, billing and credits* panel reads project billing linkage, account name, open state, and settlement currency, with links to Google Cloud Console.

> <img src="https://img.sqnori.com/stickers/Nori_peek.webp" width="58" align="left" alt="Nori peeking" />
> <strong>Billing Transparency Note</strong>: Google Cloud's public Cloud Billing REST API v1 does not expose remaining Free Trial credits or live billed spend. The panel therefore leaves remaining balance explicitly unknown rather than misrepresenting billing status, budget caps, or local estimates as available credit—and panel loads or polling never query billing or invoke paid inference automatically.<br clear="left" />

---

## 🛡️ OAuth Relay &amp; Privacy Boundaries

> <img src="https://img.sqnori.com/stickers/Nori_plead.webp" width="58" align="left" alt="Nori cautious reminder" />
> <strong>Security Reminder</strong>: All Google Cloud management and Gemini inference traffic goes directly from your computer to Google's official endpoints. Keep your local OAuth token files private when sharing logs or troubleshooting.<br clear="left" />

- **Sign-in** uses the system browser, PKCE S256, random `state` and a five-minute callback on `127.0.0.1`. The [bundled client](./resources/desktop-oauth.json) contains no client secret. The Cloudflare Worker receives the code and PKCE verifier at sign-in or the refresh token at renewal via HTTPS POST. It validates the request, adds client credentials, forwards it to Google and returns the response. The code does not log credential payloads. Cloudflare may retain request metadata. See the [Privacy Policy](https://cortico-cloud.sqnori.com/privacy).
- **Storage**: AES-256-GCM protects saved tokens, account email and imported client credentials per connection. Windows Credential Manager, macOS Keychain or Linux Secret Service holds a random key by default. Without a working store or optional native module and no external key, new credentials stay in memory. Sign in or import again after restart. Model catalogs and project settings are outside this encryption boundary.
- **Headless use**: Before first use, a secret manager can inject `CORTICO_GEMINI_ENTERPRISE_OAUTH_KEY` into the host process (32 random bytes encoded as standard padded Base64). This explicitly selects an external key for new profiles. Each profile derives its own key. Keep the secret separate from the package, profile and backups. Existing ciphertext requires the original key. To change backends, sign out and reset imported credentials with the original key available first.
- **Upgrading to 0.3.0**: When a connection first loads, the extension verifies each encrypted temporary file before atomically replacing its plaintext original. It creates no plaintext backup. Earlier versions cannot read the new format. Avoid opening a migrated profile with an older version. Failed migration blocks the profile and may leave an original file unencrypted. Unlock the store or restore the key and restart. If the key is lost, revoke access in [Google Account connections](https://myaccount.google.com/connections) and use a new connection. Manage old backups separately.
- **Connections**: You can sign in before saving. Unsaved credentials stay in memory and expire after 30 minutes of inactivity or a restart. Copies require a separate sign-in. Renaming preserves the login. Avoid the name `draft`, which the host uses for unsaved connections. On upgrade, profiles with one owner move into the connection directory. Shared legacy profiles stay in place with an `.ambiguous` marker. Sign in separately on each connection.
- **Disconnecting**: *Sign out locally* clears tokens and related caches. Check the saved project and model when you sign in again. Deleting a connection removes credentials in its directory. Backups and ambiguous legacy profiles need separate cleanup. To end the Google grant, choose *Revoke Google access* before signing out, deleting the connection or switching accounts. This may disconnect other clients for the same account and OAuth project. *Use built-in default* deletes the imported client copy. An external `CORTICO_GEMINI_ENTERPRISE_OAUTH_CLIENT_FILE` takes precedence and remains under your control. Only use trusted desktop client token endpoints.
- **Usage monitoring** asks for consent before the first query each session. Cancelling sends no metrics request and leaves chat available.

---

## 🧩 Cortico Contract, Tags &amp; Philosophy

- **Layer Contract &amp; Isolation**: Declares `cortico.kind = "provider"` and `cortico.api = 6` in [package.json](./package.json) alongside [describe.json](./describe.json) (`gemini` protocol, `oauth` auth, multimodal inputs, 6 `reasoningTiers` including the upstream default, and 2 `serviceTiers`). Operates strictly within the Provider boundary and never reads or mutates `Memory`, `Persona`, or `World` state.
- **Declared Tags**: Declares only `experimental` while multi-stage 429 resilience and newer Gemini 4 features mature. Because it uses official Google Cloud APIs and standard OAuth exclusively, no warning or `unofficial-api` tags apply.
- **Philosophy in Practice**:
  - **Future-facing architecture**: Model declarations, regional routing, 429 backoff/failover, live pricing, and codec logic stay cleanly separated; unlisted model IDs still work for text under upstream defaults without brittle model-name hacks.
  - **Minimal prior intervention**: Enforces hard safety and billing boundaries only (loopback-only OAuth, redirect blocking, strict refusal of silent attachment drops, explicit user confirmation for billing/diagnostics) without silently mutating billing links or upgrading tiers.
  - **Honest epistemology**: Leaves credit balances unknown when Google provides no API, and attributes downgraded `ON_DEMAND` responses or backup-model fallbacks using actual upstream receipts rather than requested settings.

---

## ⚙️ Configuration

Changes in the WebUI save cleanly to your endpoint config; for declarative or manual setups, key options include:

| Option | Default | Description |
| :--- | :--- | :--- |
| `options.project` | Empty (pick/create in UI) | Target Google Cloud project ID |
| `options.location` | `'global'` | Preset region (`global` / `us` / `eu` officially support Gemini 4 &amp; 3.8 Flash PayGo) |
| `options.failoverOn429` | `false` | Prefer healthy regions and switch within the retry budget |
| `options.failoverLocations` | `['global', 'us', 'eu']` | Opt-in: ordered list of failover regions |
| `options.escalatePriorityOn429` | `false` | Allow Priority on the final retry when fast backup is off |
| `options.fallbackModelOn429` | `false` | Try a compatible backup after at most one short retry on 429 |
| `options.fallbackModel` | `'gemini-3.8-flash'` | Opt-in: bare `gemini-...` backup model ID |
| `options.inputAudio` / `inputVideo` / `inputFiles` | `true` (bounded by model) | Per-media native input toggles (images stay two-way synced with host `multimodal`) |
| `serviceTier` | `'standard'` | Service tier: `standard` (1.0x) or `priority` (1.8x on `global`/`us`/`eu`) |
| `options.oauthProfile` | Generated UUID | Per-endpoint credential isolation profile (kept across drafts, saves, and renames) |

---

## 🧰 Developer Reference, External Queries &amp; Local Verification

<details>
<summary>🔧 Custom OAuth setup, read-only capability query, local checks &amp; official docs</summary>

### Custom Desktop OAuth App Setup
Create an External Desktop OAuth client in **Google Auth Platform** with scopes:
```text
openid
https://www.googleapis.com/auth/userinfo.email
https://www.googleapis.com/auth/cloud-platform
```
We recommend preparing Cloud Resource Manager API, Cloud Billing API, Service Usage API and Gemini Enterprise Agent Platform API (`aiplatform.googleapis.com`) on the OAuth host project. Users still enable model access and optional monitoring on their own projects. The [quota project](https://docs.cloud.google.com/docs/quotas/quota-project) for management requests depends on the method. Users need no IAM grants on the OAuth host project.

Testing mode expires refresh tokens after 7 days; move to **In Production** under Google's small-scale personal exemption (up to 100 unique accounts lifetime unverified). Precedence: `CORTICO_GEMINI_ENTERPRISE_OAUTH_CLIENT_FILE` &gt; locally imported JSON &gt; bundled default.

### External Read-Only Multimodal Capability Query
```js
const args = [{ name: 'your-endpoint-name', mimes: ['audio/wav', 'video/mp4', 'application/pdf'] }];
// llm:gemini-enterprise / model-studio / input-capabilities (framework-declared read-only GET)
const url = `/api/webui/providers/llm%3Agemini-enterprise/panels/model-studio/input-capabilities?args=${encodeURIComponent(JSON.stringify(args))}`;
const result = await fetch(url).then(res => res.json());
console.log(result.accepts);
```

### Build &amp; Verify Locally
```sh
pnpm install --frozen-lockfile
pnpm run verify   # Builds content-hashed WebUI JS/CSS, runs dual tsconfig checks, and executes vitest
```
Run `pnpm describe:extension <dir>` and `pnpm check:extension <dir>` from a Cortico root checkout. Unit tests are fully offline and never contact Google, create projects, or incur inference charges; verify live OAuth sign-in, project access, and multimodal attachment handling with your Worlds after installation.

### Official Documentation
- [Desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app) ｜ [Installed App Identity](https://developers.google.com/identity/protocols/oauth2#installed) ｜ [OAuth Verification Exemptions](https://support.google.com/cloud/answer/13464323/)
- [Projects Create](https://docs.cloud.google.com/resource-manager/reference/rest/v3/projects/create) ｜ [Update Billing Info](https://docs.cloud.google.com/billing/docs/reference/rest/v1/projects/updateBillingInfo) ｜ [Enable Services](https://docs.cloud.google.com/service-usage/reference/rest/v1/services/enable)
- [Model Garden List](https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/rest/v1beta1/publishers.models/list) ｜ [Gemini Inference](https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/models/inference) ｜ [Error Code 429](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/deploy/error-code-429) ｜ [Model Garden Pricing](https://cloud.google.com/model-garden/pricing)
- Verified model declarations and dates live in `src/catalog.ts`; release history lives in [CHANGELOG.md](./CHANGELOG.md).

</details>

<!-- 1. Adaptive four-pointed star divider -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/divider?mode=dark" />
    <img src="https://readme.sqnori.com/svg/divider?mode=light" alt="divider" width="100%" />
  </picture>
</p>

<!-- 2. Unnori Suite (Live cloud SVG card) -->
<details>
<summary>✨ Unnori's Cortico Extension Suite</summary>

<!-- UNNORI-SUITE-EN:START -->
<p align="center">
  <a href="https://readme.sqnori.com/suite?lang=en&amp;from=cortico-provider-gemini-enterprise">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/suite?current=cortico-provider-gemini-enterprise&amp;mode=dark&amp;lang=en" />
      <img src="https://readme.sqnori.com/svg/suite?current=cortico-provider-gemini-enterprise&amp;mode=light&amp;lang=en" alt="Unnori's Cortico Extension Suite (Live Directory)" width="100%" />
    </picture>
  </a>
</p>
<p align="center"><sub>Live cloud directory — click the card above to open clickable GitHub &amp; npm links at <a href="https://readme.sqnori.com/suite?lang=en&amp;from=cortico-provider-gemini-enterprise">readme.sqnori.com/suite</a>.</sub></p>
<!-- UNNORI-SUITE-EN:END -->

</details>

<!-- 3. Bespoke dynamic studio note card (English &amp;lang=en; falls back cleanly to built-in English pool until custom pool is uploaded) -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/note/@gemini-enterprise?mode=dark&amp;lang=en" />
    <img src="https://readme.sqnori.com/note/@gemini-enterprise?mode=light&amp;lang=en" alt="Studio Note" />
  </picture>
</p>

<!-- 4. Custom OC visit counter -->
<p align="center">
  <img src="https://counter.sqnori.com/@Unnori.cortico-provider-gemini-enterprise?length=5&amp;height=112&amp;gap=2&amp;hd=1" alt="Visits" />
</p>

<!-- 5. Collapsible tip jar (Afdian recommended for international users + WeChat 0% fee + Credits preview) -->
<!-- UNNORI-TIP-EN:START -->
<details>
<summary>☕ Buy the Little Fox a Milk Tea (Afdian, WeChat Tip &amp; Credits)</summary>

<p align="center">
  <em>"Support with a tip if you can, or just stop by and say hi—no pressure at all, wishing you good health!"</em><br/>
  <strong>Recommended for international users — Afdian:</strong> <a href="https://ifdian.net/a/nori-studio">ifdian.net/a/nori-studio</a> (supports custom amounts &amp; messages; ~6% platform fee, whereas WeChat Pay below has <strong>0% fee</strong>).
</p>

<p align="center">
  <img src="https://img.sqnori.com/2026/11/d2f19471e015c047bdeaf020ac6a3ea8.jpg" width="210" alt="WeChat Tip QR Code" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="https://img.sqnori.com/stickers/Nori_love.webp" width="196" alt="Nori Love Sticker (Artist: MihuaShi @十一飒)" />
</p>

<p align="center">
  <strong>WeChat Pay (0% platform fee, straight to personal wallet):</strong> supports custom amounts, <strong>anonymous tips</strong>, and optional messages.<br/>
  Want to be in the credits? Leave your preferred display name in the message — otherwise I'll keep you anonymous to respect your privacy.
</p>

<p align="center">
  <a href="https://readme.sqnori.com/sponsor?lang=en&amp;from=cortico-provider-gemini-enterprise">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/credits?mode=dark&amp;lang=en" />
      <img src="https://readme.sqnori.com/svg/credits?mode=light&amp;lang=en" alt="Supporters &amp; Credits (Latest Only)" />
    </picture>
  </a>
</p>
<p align="center"><sub>Standalone sponsor &amp; full credits page: <a href="https://readme.sqnori.com/sponsor?lang=en&amp;from=cortico-provider-gemini-enterprise">readme.sqnori.com/sponsor</a></sub></p>

<p align="center">
  <sub>
    Sticker artist: MihuaShi <a href="https://www.mihuashi.com/profiles/368212">@十一飒</a> | Commissioner: @云纪 (Nori)<br/>
    Free for personal chat stickers; <strong>no AI training/generation, no claiming as your own OC, and no commercial use</strong>. See <a href="https://img.sqnori.com/stickers/LICENSE">stickers/LICENSE</a> &amp; <a href="./ASSETS_LICENSE.md">ASSETS_LICENSE.md</a>.
  </sub>
</p>

</details>
<!-- UNNORI-TIP-EN:END -->

<!-- 6. Thank-you line + English Studio Crest -->
<p align="center">
  <img src="https://img.sqnori.com/stickers/Nori_sparkle.webp" width="56" align="middle" alt="Nori Sparkle" />
  &nbsp;If this extension helped you out, a Star or a quick note makes all three of us super happy!
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/crest?mode=dark&amp;lang=en" />
    <img src="https://readme.sqnori.com/svg/crest?mode=light&amp;lang=en" alt="Made with love by Nori, Yuni &amp; Gemini" />
  </picture>
</p>

<p align="center">
  <sub>
    Commissioned Nori stickers (<code>Nori_*.webp</code>) by MihuaShi <a href="https://www.mihuashi.com/profiles/368212">@十一飒</a> (commissioned by @云纪, see <a href="https://img.sqnori.com/stickers/LICENSE">stickers/LICENSE</a>); other decorative visuals are AI-generated (including fan-art adaptations)—see <a href="./ASSETS_LICENSE.md">ASSETS_LICENSE.md</a>.
  </sub>
</p>
