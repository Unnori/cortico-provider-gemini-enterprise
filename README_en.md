<p align="center">
  <img src="https://readme.sqnori.com/hero/gemini-enterprise.webp" width="72" alt="Gemini Enterprise Agent Platform" />
</p>

<h1 align="center">Gemini Enterprise Agent Platform · cortico-provider-gemini-enterprise</h1>

<p align="center">
  <a href="./README.md">简体中文</a> ｜ English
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

This independent provider extension connects Cortico / Coopanion to Gemini through your own Google Cloud project. Images, audio, video, PDFs and office files go straight to the model, while HTTP 429 fallback, usage monitoring and public rate estimates stay optional.

You need a host supporting Provider API v6, a browser on the same computer as the host, and a Google account with access to a Cloud project and billing account. The built-in OAuth client requires no API key. Monitoring and all 429 failover toggles start off, so you can skip them on first setup and turn them on later only if you want them.

[Install and connect](#install-and-connect) · [When you hit 429 or errors](#when-you-hit-429-or-errors) · [Attachments, monitoring and billing](#attachments-monitoring-and-billing) · [Account, relay and local credentials](#account-relay-and-local-credentials) · [Configuration and reference](#configuration-and-reference)

---

<!-- UNNORI-GALLERY:START -->
<p align="center">
  <img src="https://img.sqnori.com/readme/screenshots/gemini-enterprise/01-cover-en.webp" width="840" alt="Gemini Enterprise Agent Platform Cover" />
</p>

<p align="center"><sub>Once setup completes, the three cards under Google account, project &amp; region show ready states in order, and Model capabilities &amp; pricing lists what attachments the selected model supports alongside its public rates.</sub></p>
<!-- UNNORI-GALLERY:END -->

## Install and connect

Check two things before you sign in or run a check:

- **Sign-in and data paths**: With the built-in client, Google's consent screen shows [Cortico Cloud Bridge](https://cortico-cloud.sqnori.com/). The developer's Cloudflare Worker relays only the authorization code and PKCE verifier at sign-in and the refresh token during token renewal. Your chats, attachments and Cloud project calls always travel directly from your computer to Google. If you prefer to self-host OAuth, expand **Custom OAuth desktop client** in the panel and import your own desktop client JSON, or point an environment variable at your file.
- **What costs money**: Listing projects, checking API status and refreshing the public price table send no model requests. Once model access is enabled, model connectivity checks, 429 routing diagnostics and chat all send real requests to your selected Google Cloud project, and Google bills that project.

### Install the extension

1. Open Coopanion and go to **Model connections → Extension market**.
2. Expand **Manual install → Install from npm** and enter the package name below, not a URL:
   ```text
   cortico-provider-gemini-enterprise
   ```
   > If your registry mirror lags behind, download the `.tgz` from [GitHub Releases](https://github.com/Unnori/cortico-provider-gemini-enterprise/releases), extract it and install locally from the `package` folder containing `package.json`.
3. Restart the host, open **Model connections → New**, and pick **Gemini Enterprise Agent Platform**.

### Walk through setup in order

You can sign in before saving the connection, and all four panels follow the host theme. Avoid naming a saved connection `draft`, which the host reserves for unsaved connections.

1. **Sign in with Google**
   - Under **Google account, project & region**, click **Sign in with Google** and finish authorization in a browser on the same machine. The local callback binds to `127.0.0.1` with a 5 minutes timeout; if the browser doesn't pop up on its own, use **Open Google authorization** or **Reopen authorization page**.
   - Seeing your masked email and a ready border means sign-in succeeded. Unsaved draft credentials stay in memory only and expire after 30 minutes of inactivity or a host restart, so save the connection once setup is done.
2. **Pick or create a project and region**
   - Click **Load projects** to choose an active project, or expand **Create Google Cloud project**. If this is your first time in Google Cloud, accept the terms via the link in the panel first.
   - Leave the region on `global` unless you need residency pinning: it carries standard global rates and the widest capacity pool. Click **Check project** to see billing, Agent Platform API and Cloud Monitoring status side by side.
3. **Link billing and turn on the model API**
   - If the project isn't ready yet, choose an open billing account or keep the existing active link, then click **Configure billing and enable Agent Platform API** and confirm the dialog.
   - Check **Also enable the Cloud Monitoring API (optional)** only if you want quota and 429 metrics. It starts off, skipping it never affects chat, and if monitoring fails to activate, your completed billing and model setup stays intact.
4. **Pick a model, verify and save**
   - Under **Model & generation**, click **Fetch model list**, then pick a model, reasoning depth and service tier; supported tiers show up directly below in **Model capabilities & pricing**.
   - Once you've reviewed the billing note above, you can click **Test selected model** to send one short real request. Seeing **Connected**, elapsed time, served tier, Google's `modelVersion`, and separate answer and thinking token counts confirms your machine can reach Google's inference endpoint. If Google returns a different version than requested, the panel flags it, and a missing version is never backfilled with the requested ID. Save the connection when everything looks right.

---

## When you hit 429 or errors

If chat starts hitting HTTP 429 or the panel shows a red notice, hold off on reinstalling. Check the defaults and billing boundaries before changing failover settings or running probes.

This provider defaults to `global` Standard PayGo, and fast backup, region failover and Priority escalation are all off by default. When region failover runs, non-`global` regions cost about 10% more; Priority escalation runs at about 1.8x public rates. Model connectivity checks and routing diagnostics send real requests to your selected Google Cloud project and incur charges at public rates. Reading usage monitoring metrics sends no model requests, requires consent for the current login session, and Google may bill reads beyond the free allowance.

> <img src="https://img.sqnori.com/stickers/Nori_idea.webp" width="58" align="left" alt="Nori lightbulb idea" />
> <strong>To keep chat responsive</strong>: Under Region routing &amp; 429 failover, turn on “Switch quickly to a backup model on 429”, which defaults to `gemini-3.8-flash`. When on, fast backup runs ahead of automatic Priority escalation.<br clear="left" />

### Frequent HTTP 429 throttling

- **Built-in pacing and cooldown**: Always on, no setup needed. Each connection queues requests per project and model. A 429 widens spacing; healthy replies gradually tighten it back. Once retries run out, that model enters a 30 seconds cooldown. The next real request tests recovery once, and further failures extend the cooldown to 60 seconds and then 120 seconds. Core resubmissions share this cooldown state, and locally rejected attempts never count against upstream retries.
- **Fast backup model**: Off by default. When **Switch quickly to a backup model on 429** is on, the primary waits about 0.75–1.5 seconds after the first 429 and retries at most once. Another 429, an active cooldown, or a Google `RetryInfo` delay longer than the short wait budget hands the request straight to the compatible backup model, recording model, reasoning tier and cost under the model that actually ran. If the backup cannot accept your attachments, the original error surfaces without dropping media. Cancelled or already streaming replies never switch mid-turn.
- **Region failover**: Off by default, and applies when fast backup is off. Repeated 429s allow up to 3 attempts on one region, or 4 with **Auto-failover to another region on HTTP 429** including an optional Priority try; mixed authentication and network errors cap at 6 upstream attempts per generation. The default order is `global → us → eu`. A healthy alternate stays preferred for 3 minutes, while a 404 benches that alternate for 6 hours. Non-`global` regions cost about 10% more.
- **Automatic Priority escalation**: Off by default, and also applies when fast backup is off. Enabling **Try Priority PayGo once on 429** turns the final Standard retry on `global` / `us` / `eu` into Priority PayGo at ~1.8x public rates, or Standard rates if downgraded to `ON_DEMAND`. Any failure or downgrade pauses automatic escalation for 5 minutes, without touching a Priority service tier you selected manually.
- **Pinpointing where throttling happens**: Click **Diagnose 429 routing** to probe multi-region endpoints and a control model separately. Probes leave chat cooldowns untouched, reflect only availability at that moment, and cannot prove your Usage Tier from a 429.

### Match the message on screen

Start with the check that matches what you're seeing before reinstalling anything:

| Message or symptom | What to check first and how to recover |
| :--- | :--- |
| Connection named `draft` is refused | The host reserves `draft` for unsaved connections. Rename the connection first, then sign in or save. |
| Local credentials could not be verified or decrypted | Your OS credential store is locked, or `CORTICO_GEMINI_ENTERPRISE_OAUTH_KEY` doesn't match the key that sealed the files. Ciphertext stays untouched, so unlock the store or restore the original key and restart. If the key is gone, revoke access in [Google Account connections](https://myaccount.google.com/connections) and sign in on a new connection. |
| System credential storage is unavailable, memory only | No working OS store or optional native module is available and no external key was provided, so sign-in lasts only until restart. On headless hosts, inject `CORTICO_GEMINI_ENTERPRISE_OAUTH_KEY` before saving the first time. |
| HTTP 404 on a single region | That region doesn't serve the chosen model. Switch the primary region back to `global`; Gemini 4 and 3.8 Flash PayGo support `global` / `us` / `eu`, while `gemini-helium` supports `global` / `us`. |
| Monitoring reports a disabled service | Chat keeps working with monitoring off. Once Google confirms `monitoring.googleapis.com` is disabled on your selected project, verify the project ID and click **Enable monitoring** to activate only that API while leaving billing, models and IAM untouched, then click **Read metrics** again once ready. If no button appears, check `serviceusage.services.get`, `serviceusage.services.enable` and `serviceusage.operations.get`. |
| Google denied use of the quota project | Check `serviceusage.services.use` on your account and project, plus `monitoring.timeSeries.list` when reading metrics. |
| Attachment refused or toggle disabled | Upstream media refusals always show as errors rather than silently retrying text-only. Check the 50 MiB per-file and 128 MiB per-request limits and make sure the category is supported and checked under **Model capabilities & pricing**. |

---

## Attachments, monitoring and billing

### Native multimodal inputs and reasoning depth

- **Verified models**: Gemini 3.8 Flash, 4 Argon, 4 Carbon, 4 Hydrogen, 4 Neon and [Gemini Helium](https://docs.cloud.google.com/gemini/platform/models/gemini/helium). The last four accept Office and OpenDocument files in addition to images, audio, video, PDF and plain text. `gemini-helium` is limited to verified enterprise customers in select regions on `global` or `us`, returning one segment of up to 65,536 tokens with no automatic continuation.
- **New models and compatibility mode**: Click **Fetch model list** to refresh the catalog, or type an official model ID directly. When the catalog declares explicit input types, the extension narrows accepted formats accordingly. Unverified general-purpose versioned IDs and newly named models whose price-table entries list image, video and audio inputs can send common image, audio, video, PDF and plain-text files in compatibility mode, though Google may still reject specific formats. Toggles you turn off stay off across model switches; dedicated endpoints and unrecognized IDs never auto-enable attachments.
- **Raw bytes and delivery window**: Attachments travel as raw inline bytes straight to Google's native API without local transcription, frame extraction or PDF text stripping, capped at 50 MiB per file and 128 MiB per request. Raw bytes attach only to the latest delivery batch and its active tool loop; once newer user turns arrive, older attachments are not sent again.
- **Reasoning depth**: Verified models support `LOW`, `MEDIUM` and `HIGH`; Hydrogen, Neon and Helium add `XHIGH`; Helium adds `MINIMAL`, defaulting to `HIGH`. Pick **Upstream default** for unverified models. Unsupported levels fail validation, and the supported tiers for your active model show right inside **Model capabilities & pricing**.

### Google Cloud usage monitoring

Usage monitoring reuses `cloud-platform` to call [Monitoring timeSeries.list](https://cloud.google.com/monitoring/api/ref_v3/rest/v3/projects.timeSeries/list) with no model requests, requiring `monitoring.timeSeries.list` and `serviceusage.services.use`. The first read in each login session asks for your consent; cancelling sends no request and leaves chat unaffected. Beyond Google Cloud's free allowance, Google may [charge for reads](https://cloud.google.com/products/observability/pricing#api-pricing).

After checking those permissions and limits, expand **Usage monitoring, billing and credits**, which starts collapsed, pick the last 1, 12 or 24 hours, and click **Read metrics** to view three series:

- `paygo_limit`: latest Standard and Priority limits reported in the last 24 hours. Usage Tier reads only the Standard `TIER_n_LIMIT` label, and only TPS converts to TPM.
- `consumed_token_throughput`: per-minute Google-weighted throughput showing the latest sample, peak, and Standard peak against the latest Standard limit. Even below that limit, requests can still hit 429.
- `model_invocation_count`: project-wide calls for the selected model across all regions, including other clients and probes, showing 429 count and rate, Priority downgrades and 429 responses within those downgrades. Cloud metrics can trail by several minutes, and identical reads stay cached in memory for 1 minute; missing or failed reads stay unknown.

### Public rates, cost estimates and billing status

- **Public rates and scenario tabs**: **Model capabilities & pricing** matches the active model, region and service tier against [Google's public price list](https://cloud.google.com/model-garden/pricing), cached locally for 24 hours; click **Refresh prices** to bypass the cache. Whenever 429 failover, Priority, a backup model or > 200K context pricing applies, compact scenario tabs appear above the three rate columns. Unmatched combinations are flagged plainly; dated built-in snapshots show their source and date, and missing quotes record tokens only without guessing multipliers.
- **Estimates and billing metadata**: The host estimates pre-credit cost without double-counting cached input or thinking tokens. When regional failover, Priority or a backup model handles a turn, the estimate follows the actual route and served tier; your Google Cloud invoice remains authoritative. **Usage monitoring, billing and credits** also lets you manually check billing linkage, account name, open state and settlement currency, with direct console links for credits, cost reports and budget alerts.

> <img src="https://img.sqnori.com/stickers/Nori_peek.webp" width="58" align="left" alt="Nori peeking" />
> <strong>Why remaining balance stays blank</strong>: Google Cloud's public Cloud Billing REST API v1 doesn't expose remaining Free Trial credits or live billed balance. Rather than dressing up billing status, budget caps or local estimates as available credit, the panel leaves balance explicitly unknown, and opening or polling panels never queries billing or triggers paid inference on its own.<br clear="left" />

---

## Account, relay and local credentials

> <img src="https://img.sqnori.com/stickers/Nori_plead.webp" width="58" align="left" alt="Nori cautious reminder" />
> <strong>Before sharing logs</strong>: All Google Cloud management and Gemini inference traffic runs directly from your computer to Google's official endpoints. Keep the local OAuth credential files inside your host connection folder out of any shared logs or screenshots.<br clear="left" />

- **Sign-in and relay**: Browser sign-in uses PKCE S256, random `state` and a local callback bound to `127.0.0.1` with a 5 minutes timeout. The [bundled client](./resources/desktop-oauth.json) ships with no `client_secret`. The Cloudflare Worker handles only the authorization code and PKCE verifier at sign-in and the refresh token during token renewal over HTTPS POST, validating the request, attaching client credentials, forwarding to Google and returning the response. Its code logs no credential payloads; Cloudflare may retain request metadata. See the [Privacy Policy](https://cortico-cloud.sqnori.com/privacy).
- **Local encryption and isolation**: Tokens, account email and imported client JSON sit encrypted with AES-256-GCM inside each connection's own `.gemini-enterprise-oauth/<oauthProfile>/` folder, never reading sibling connections or shared parent profiles. Windows Credential Manager, macOS Keychain or Linux Secret Service holds the random key by default. Without a working store or optional native module and with no external key set, new credentials stay in memory only until restart. Model catalog caches and project settings sit outside this encryption boundary.
- **Headless hosts**: Before first save, a secret manager can inject `CORTICO_GEMINI_ENTERPRISE_OAUTH_KEY`, formatted as 32 random bytes in standard padded Base64, to derive a per-profile key. Keep it out of the extension directory, profile and backups. Existing ciphertext still needs the original key; sign out and reset imported clients while that key is available before changing storage backends.
- **Copies, renames and local sign-out**: Copied connections need their own sign-in, while renaming keeps sign-in intact. **Sign out locally** clears only this connection's local tokens and caches without revoking your Google grant or touching other clients; double-check your project and model selections when signing back in. Any separate backups you made must be cleaned up yourself.
- **Deleting a connection, revoking access and custom clients**: When you delete the connection in the host, its local credential files and OS keyring entry are cleared together. To end the Google grant itself, choose **Revoke Google access** and confirm before signing out, deleting or switching accounts; doing so can disconnect other clients sharing the same account and OAuth project. **Use built-in default** clears any imported client copy. If `CORTICO_GEMINI_ENTERPRISE_OAUTH_CLIENT_FILE` is set, that file takes precedence under your control; stick to desktop clients whose HTTPS token endpoints you trust.

---

## Configuration and reference

<details>
<summary>Expand configuration keys, Cortico contract, custom OAuth setup &amp; local verification</summary>

<!-- UNNORI-REFERENCE:START -->
### Configuration keys

Edits in the WebUI write straight to the active endpoint config. Key fields for declarative setups:

| Option | Default | Description |
| :--- | :--- | :--- |
| `options.project` | Empty, pick or create in UI | Target Google Cloud project ID |
| `options.location` | `'global'` | Preset region; `global` / `us` / `eu` officially support Gemini 4 and 3.8 Flash PayGo |
| `options.failoverOn429` | `false` | Prefer healthy regions and switch within the retry budget when fast backup is off, non-`global` ~10% more |
| `options.failoverLocations` | `['global', 'us', 'eu']` | Opt-in: ordered list of failover regions |
| `options.escalatePriorityOn429` | `false` | Allow Priority at ~1.8x on the final Standard retry when fast backup is off |
| `options.fallbackModelOn429` | `false` | Try a compatible backup model after at most one short retry on 429 |
| `options.fallbackModel` | `'gemini-3.8-flash'` | Opt-in: bare `gemini-...` backup model ID without paths |
| `options.inputAudio` / `inputVideo` / `inputFiles` | `true`, bounded by model | Per-media native input toggles; images map directly to host `multimodal` |
| `serviceTier` | `'standard'` | Service tier: `standard` at 1.0x or `priority` at 1.8x, `global` / `us` / `eu` only |
| `options.oauthProfile` | Generated UUID | Per-endpoint credential isolation profile kept across drafts, saves and renames |

### Cortico contract, tags and Philosophy

- **Contract and isolation**: Declares `cortico.kind = "provider"`, `cortico.api = 6` and `cortico.tags = []` in [package.json](./package.json) alongside [describe.json](./describe.json) with `gemini` protocol, `oauth` auth, multimodal inputs, 6 `reasoningTiers` including upstream default, and 2 `serviceTiers`. Stays strictly in the Provider layer, never reads or mutates `Memory`, `Persona`, `World` or sibling connection folders, and scopes all WebUI styles and DOM inside its own panel roots.
- **Tags**: Declares an empty array `[]`. All traffic talks to official Google Cloud enterprise APIs through standard desktop OAuth, so no warning or unofficial-API tags apply.
- **Philosophy in practice**:
  - Future-facing architecture: Model declarations, regional routing, 429 backoff/failover, live pricing and codec logic stay decoupled so unlisted model IDs still work for text under upstream defaults.
  - Minimal prior intervention: Guards only real safety and billing boundaries, including loopback callback, redirect blocking, strict refusal of silent attachment drops, and explicit user confirmation for billing and probes, without silently rebinding billing or escalating tiers.
  - Honest epistemology: Leaves remaining credits unknown when Google exposes no API, and attributes downgraded `ON_DEMAND` replies or backup fallbacks from actual upstream receipts.

### Custom desktop OAuth client

Create an External Desktop OAuth client in **Google Auth Platform** with these scopes:

```text
openid
https://www.googleapis.com/auth/userinfo.email
https://www.googleapis.com/auth/cloud-platform
```

Enable Cloud Resource Manager API, Cloud Billing API, Service Usage API and Gemini Enterprise Agent Platform API, `aiplatform.googleapis.com`, on the OAuth host project. Users still enable model access and optional monitoring on their own selected projects; the [quota project](https://docs.cloud.google.com/docs/quotas/quota-project) for management APIs depends on the method, and users need no IAM roles on the OAuth host project. Testing mode expires refresh tokens after 7 days; move to **In Production** under Google's small-scale personal exemption, which allows up to 100 unique accounts lifetime unverified. Precedence is `CORTICO_GEMINI_ENTERPRISE_OAUTH_CLIENT_FILE` > locally imported JSON > bundled default.

### External read-only multimodal capability query

```js
const args = [{ name: 'your-endpoint-name', mimes: ['audio/wav', 'video/mp4', 'application/pdf'] }];
// llm:gemini-enterprise / model-studio / input-capabilities, framework-declared read-only GET
const url = `/api/webui/providers/llm%3Agemini-enterprise/panels/model-studio/input-capabilities?args=${encodeURIComponent(JSON.stringify(args))}`;
const result = await fetch(url).then(res => res.json());
console.log(result.accepts);
```

### Build and verify locally

```sh
pnpm install --frozen-lockfile
pnpm run verify   # Builds content-hashed WebUI JS/CSS, runs dual tsconfig checks, and executes vitest
```

Run `pnpm describe:extension <dir>` and `pnpm check:extension <dir>` from a Cortico root checkout. Unit tests run completely offline and never contact Google, create projects or incur inference charges; once installed, verify live OAuth sign-in, project setup and multimodal attachments with your Worlds.

### Official documentation

- [Desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app) ｜ [Installed App Identity](https://developers.google.com/identity/protocols/oauth2#installed) ｜ [OAuth Verification Exemptions](https://support.google.com/cloud/answer/13464323/)
- [Projects Create](https://docs.cloud.google.com/resource-manager/reference/rest/v3/projects/create) ｜ [Update Billing Info](https://docs.cloud.google.com/billing/docs/reference/rest/v1/projects/updateBillingInfo) ｜ [Enable Services](https://docs.cloud.google.com/service-usage/reference/rest/v1/services/enable)
- [Model Garden List](https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/rest/v1beta1/publishers.models/list) ｜ [Gemini Inference](https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/models/inference) ｜ [Error Code 429](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/deploy/error-code-429) ｜ [Model Garden Pricing](https://cloud.google.com/model-garden/pricing)
- Exact verified model declarations and dates live in `src/catalog.ts`; release history lives in [CHANGELOG.md](./CHANGELOG.md).
<!-- UNNORI-REFERENCE:END -->

</details>

<!-- 1. Adaptive four-pointed star divider -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/divider?mode=dark" />
    <img src="https://readme.sqnori.com/svg/divider?mode=light" alt="divider" width="100%" />
  </picture>
</p>

<!-- 2. More from Unnori Studio -->
<details>
<summary>More from Unnori Studio (Unnori Suite)</summary>

<!-- UNNORI-SUITE:START -->
<p align="center">
  <a href="https://readme.sqnori.com/suite?lang=en&amp;from=cortico-provider-gemini-enterprise">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/suite?current=cortico-provider-gemini-enterprise&amp;mode=dark&amp;lang=en" />
      <img src="https://readme.sqnori.com/svg/suite?current=cortico-provider-gemini-enterprise&amp;mode=light&amp;lang=en" alt="Unnori's Cortico Extension Suite (Live Directory)" width="100%" />
    </picture>
  </a>
</p>
<p align="center"><sub><a href="https://readme.sqnori.com/suite?lang=en&amp;from=cortico-provider-gemini-enterprise">Browse GitHub and npm links for other extensions</a></sub></p>
<!-- UNNORI-SUITE:END -->

</details>

<!-- UNNORI-NOTE:START -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/note/@gemini-enterprise?mode=dark&amp;lang=en" />
    <img src="https://readme.sqnori.com/note/@gemini-enterprise?mode=light&amp;lang=en" alt="Random note from Unnori Studio" />
  </picture>
</p>
<!-- UNNORI-NOTE:END -->

<!-- UNNORI-COUNTER:START -->
<p align="center">
  <img src="https://counter.sqnori.com/@Unnori.cortico-provider-gemini-enterprise?length=5&amp;height=112&amp;gap=2&amp;hd=1" alt="Visits" />
</p>
<!-- UNNORI-COUNTER:END -->

<!-- 5. Collapsible tip jar: handwritten note & copyright stay outside UNNORI-TIP markers -->
<details>
<summary>Buy the Little Fox a Milk Tea (Afdian, WeChat Tip &amp; Credits)</summary>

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

<!-- UNNORI-TIP:START -->
<p align="center">
  <a href="https://readme.sqnori.com/sponsor?lang=en&amp;from=cortico-provider-gemini-enterprise">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/credits?mode=dark&amp;lang=en" />
      <img src="https://readme.sqnori.com/svg/credits?mode=light&amp;lang=en" alt="Supporters &amp; Credits (Latest Only)" />
    </picture>
  </a>
</p>
<!-- UNNORI-TIP:END -->

<p align="center"><sub>Standalone sponsor &amp; full credits page: <a href="https://readme.sqnori.com/sponsor?lang=en&amp;from=cortico-provider-gemini-enterprise">readme.sqnori.com/sponsor</a></sub></p>

<p align="center">
  <sub>
    Sticker artist: MihuaShi <a href="https://www.mihuashi.com/profiles/368212">@十一飒</a> | Commissioner: @云纪 (Nori)<br/>
    Free for personal chat stickers; <strong>no AI training/generation, no claiming as your own OC, and no commercial use</strong>. See <a href="https://img.sqnori.com/stickers/LICENSE">stickers/LICENSE</a> &amp; <a href="./ASSETS_LICENSE.md">ASSETS_LICENSE.md</a>.
  </sub>
</p>

</details>

<!-- 6. Handwritten thank-you line, studio crest & layered copyright -->
<p align="center">
  <img src="https://img.sqnori.com/stickers/Nori_sparkle.webp" width="56" align="middle" alt="Nori Sparkle" />
  &nbsp;If this extension helped you out, a Star or a quick note would make our day!
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme.sqnori.com/svg/crest?mode=dark&amp;lang=en" />
    <img src="https://readme.sqnori.com/svg/crest?mode=light&amp;lang=en" alt="云纪作坊 / Unnori Studio" />
  </picture>
</p>

<p align="center">
  <sub>
    Commissioned Nori stickers (<code>Nori_*.webp</code>) by MihuaShi <a href="https://www.mihuashi.com/profiles/368212">@十一飒</a> (commissioned by @云纪, see <a href="https://img.sqnori.com/stickers/LICENSE">stickers/LICENSE</a>); UI icons are licensed separately, and other decorative visuals are AI-generated (including fan-art adaptations)—see <a href="./ASSETS_LICENSE.md">ASSETS_LICENSE.md</a>.
  </sub>
</p>
