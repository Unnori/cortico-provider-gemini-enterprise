// src/webui/browser-auth.ts
function googleAuthorizationUrl(value) {
  const url = new URL(value);
  if (url.origin !== "https://accounts.google.com" || url.pathname !== "/o/oauth2/v2/auth" || url.username || url.password)
    throw new Error("Invalid Google authorization URL");
  return url.href;
}
function openGoogleAuthorization(value, open) {
  open(googleAuthorizationUrl(value), "_blank", "noopener,noreferrer");
}

// src/locales/zh.json
var zh_default = {
  "provider.title": "Gemini Enterprise Agent Platform",
  "provider.description": "Google \u8D26\u53F7\u767B\u5F55\u3001\u9879\u76EE\u5F00\u901A\u3001\u9884\u8BBE\u533A\u57DF\u9009\u62E9\u4E0E\u53EF\u9009 429 \u81EA\u52A8\u6362\u533A\uFF0C\u652F\u6301\u539F\u751F Gemini \u56FE\u7247\u3001\u97F3\u9891\u3001\u89C6\u9891\u3001\u6587\u6863\u8F93\u5165\u3002",
  "tier.default.label": "\u4E0A\u6E38\u9ED8\u8BA4",
  "tier.minimal.label": "\u6781\u4F4E \xB7 MINIMAL",
  "tier.low.label": "\u4F4E \xB7 LOW",
  "tier.medium.label": "\u4E2D \xB7 MEDIUM",
  "tier.high.label": "\u9AD8 \xB7 HIGH",
  "tier.xhigh.label": "\u6781\u9AD8 \xB7 XHIGH",
  "tier.xhigh.note": "\u4EC5\u90E8\u5206\u6A21\u578B\u652F\u6301\uFF1B\u53EF\u5728\u300C\u6A21\u578B\u80FD\u529B\u4E0E\u8BA1\u4EF7\u300D\u67E5\u770B\u5F53\u524D\u6A21\u578B\u652F\u6301\u7684\u6863\u4F4D\u3002",
  "serviceTier.standard.label": "\u6807\u51C6\u6309\u91CF \xB7 Standard PayGo",
  "serviceTier.standard.note": "\u9ED8\u8BA4\u5171\u4EAB\u5BB9\u91CF\u6C60\uFF1Bglobal \u7AEF\u70B9\u4EAB\u6709\u8FD1 30 \u5929\u6D88\u8D39\u5206\u6863\uFF08Usage Tiers\uFF09\u3002",
  "serviceTier.priority.label": "\u4F18\u5148\u6309\u91CF \xB7 Priority PayGo\uFF081.8x\uFF09",
  "serviceTier.priority.note": "\u4EC5\u652F\u6301 global / us / eu\uFF1B\u9644\u5E26\u4F18\u5148\u961F\u5217\u8BF7\u6C42\u5934\uFF08\u7EA6 1.8 \u500D\u516C\u5F00\u4EF7\uFF09\uFF0C\u82E5\u88AB\u4E0A\u6E38\u964D\u7EA7\u4E3A Standard \u5219\u6309\u6807\u51C6\u4EF7\u4F30\u7B97\u3002",
  "config.project.title": "\u9879\u76EE ID",
  "config.location.title": "\u533A\u57DF",
  "config.location.desc": "\u4ECE\u5185\u7F6E\u9884\u8BBE Google Cloud \u533A\u57DF\u4E2D\u9009\u62E9\uFF0C\u65E0\u9700\u624B\u52A8\u8F93\u5165\u3002",
  "config.failover.title": "429 \u9650\u6D41\u65F6\u81EA\u52A8\u6362\u533A\u91CD\u8BD5",
  "config.failover.desc": "\u4F18\u5148\u4F7F\u7528\u5065\u5EB7\u533A\u57DF\u3002\u672A\u914D\u7F6E\u5FEB\u901F\u63A5\u624B\u65F6\uFF0C\u539F\u5730\u77ED\u91CD\u8BD5\u540E\u53EF\u5728\u9884\u7B97\u5185\u6362\u533A\u3002",
  "config.escalatePriorityOn429.title": "429 \u65F6\u5C1D\u8BD5\u4E00\u6B21 Priority PayGo",
  "config.escalatePriorityOn429.desc": "\u672A\u914D\u7F6E\u5FEB\u901F\u63A5\u624B\u65F6\uFF0C\u53EF\u5C06\u6700\u540E\u4E00\u6B21 Standard \u91CD\u8BD5\u6539\u4E3A Priority\uFF08\u7EA6 1.8 \u500D\uFF0C\u964D\u7EA7\u6309\u6807\u51C6\u4EF7\u4F30\u7B97\uFF09\u3002",
  "config.fallbackModelOn429.title": "429 \u65F6\u7531\u5907\u7528\u6A21\u578B\u5FEB\u901F\u63A5\u624B",
  "config.fallbackModelOn429.desc": "\u9996\u6B21 429 \u540E\u77ED\u6682\u7B49\u5F85\uFF0C\u6700\u591A\u91CD\u8BD5\u4E00\u6B21\uFF0C\u518D\u7531\u9644\u4EF6\u517C\u5BB9\u7684\u5907\u7528\u6A21\u578B\u63A5\u624B\u3002\u4E3B\u6A21\u578B\u51B7\u5374\u671F\u95F4\u76F4\u63A5\u4F7F\u7528\u5907\u7528\u6A21\u578B\u3002",
  "config.fallbackModel.title": "429 \u5907\u7528\u6A21\u578B ID",
  "config.fallbackModel.desc": "\u7559\u7A7A\u9ED8\u8BA4\u4F7F\u7528 gemini-3.8-flash\uFF1B\u4EC5\u586B\u5199\u4E0D\u542B\u8DEF\u5F84\u7684 gemini-... \u6A21\u578B ID\u3002",
  "availability.noProject": "\u8BF7\u5728 Google \u8D26\u53F7\u4E0E\u9879\u76EE\u9762\u677F\u9009\u62E9\u9879\u76EE\u3002",
  "availability.renameDraft": "\u5BBF\u4E3B\u7528 draft \u6807\u8BC6\u65B0\u5EFA\u8FDE\u63A5\uFF0C\u8BF7\u5148\u7ED9\u8FD9\u6761\u8FDE\u63A5\u6539\u540D\u3002",
  "panel.google.title": "Google \u8D26\u53F7\u3001\u9879\u76EE\u4E0E\u533A\u57DF",
  "panel.modelStudio.title": "\u6A21\u578B\u80FD\u529B\u4E0E\u8BA1\u4EF7",
  "panel.modelStudio.desc": "\u9009\u62E9\u5141\u8BB8\u53D1\u9001\u7684\u9644\u4EF6\uFF0C\u67E5\u770B\u5F53\u524D\u533A\u57DF\u548C\u670D\u52A1\u6863\u4F4D\u7684\u516C\u5F00\u5355\u4EF7\u3002",
  "panel.model.title": "\u6A21\u578B\u3001\u751F\u6210\u4E0E\u539F\u751F\u8F93\u5165",
  "panel.model.desc": "\u5148\u8BFB\u53D6\u6216\u9009\u7528\u6A21\u578B\uFF0C\u914D\u7F6E\u63A8\u7406\u5F3A\u5EA6\u3001\u670D\u52A1\u6863\u4F4D\u4E0E\u539F\u751F\u591A\u6A21\u6001\u8F93\u5165\u3002",
  "panel.inputs.title": "\u6A21\u578B\u539F\u751F\u8F93\u5165",
  "panel.pricing.title": "\u6210\u672C\u4E0E\u8BA1\u4EF7",
  "panel.customPricing.title": "\u81EA\u5B9A\u4E49\u62A5\u4EF7",
  "panel.balance.title": "\u7528\u91CF\u76D1\u63A7\u3001\u4F59\u989D\u4E0E\u8D60\u91D1",
  "ui.createConnectionFirst": "\u8BF7\u5148\u65B0\u5EFA\u4E00\u4E2A Gemini Enterprise \u8FDE\u63A5\u3002",
  "ui.auth.title": "Google \u8D26\u53F7\u6388\u6743",
  "ui.auth.desc": "\u90AE\u7BB1\u7528\u4E8E\u6807\u8BC6\u8D26\u53F7\u3002Cloud \u6743\u9650\u7528\u4E8E\u6309\u4F60\u7684\u64CD\u4F5C\u521B\u5EFA\u9879\u76EE\u3001\u5173\u8054\u8BA1\u8D39\u3001\u542F\u7528 API\u3001\u8C03\u7528\u6A21\u578B\u548C\u67E5\u8BE2\u7528\u91CF\u3002\u9ED8\u8BA4\u7531 Cortico Cloud Bridge \u4E2D\u8F6C\u6388\u6743\u7801\u548C\u5237\u65B0\u4EE4\u724C\uFF1B\u5BF9\u8BDD\u548C\u9644\u4EF6\u76F4\u53D1 Google\u3002\u51ED\u636E\u52A0\u5BC6\u4FDD\u5B58\uFF0C\u65E0\u6CD5\u5B89\u5168\u4FDD\u5B58\u65F6\u4EC5\u5728\u5185\u5B58\u4E2D\u4F7F\u7528\u3002",
  "ui.auth.encrypted": "\u672C\u673A\u51ED\u636E\u5DF2\u52A0\u5BC6\u3002",
  "ui.auth.draft": "\u8BF7\u4FDD\u5B58\u8FDE\u63A5\u4EE5\u4FDD\u7559\u767B\u5F55\u3002\u672A\u4FDD\u5B58\u7684\u51ED\u636E\u4EC5\u5728\u5185\u5B58\u4E2D\uFF0C\u95F2\u7F6E 30 \u5206\u949F\u6216\u91CD\u542F\u540E\u5931\u6548\u3002",
  "ui.auth.memory": "\u7CFB\u7EDF\u4FDD\u9669\u5E93\u4E0D\u53EF\u7528\u3002\u672C\u6B21\u51ED\u636E\u4EC5\u5728\u5185\u5B58\u4E2D\uFF0C\u91CD\u542F\u540E\u9700\u91CD\u65B0\u767B\u5F55\u6216\u5BFC\u5165\u3002",
  "ui.auth.locked": "\u65E0\u6CD5\u89E3\u5BC6\u6216\u9A8C\u8BC1\u672C\u673A\u51ED\u636E\u3002\u539F\u6587\u4EF6\u5DF2\u4FDD\u7559\uFF0C\u8BF7\u89E3\u9501\u7CFB\u7EDF\u4FDD\u9669\u5E93\u6216\u6062\u590D\u539F\u5BC6\u94A5\u540E\u91CD\u542F\u3002",
  "ui.auth.migration": "\u65E7\u51ED\u636E\u8FC1\u79FB\u672A\u5B8C\u6210\uFF0C\u78C1\u76D8\u4E0A\u53EF\u80FD\u4ECD\u6709\u660E\u6587\u3002\u8BF7\u89E3\u9501\u7CFB\u7EDF\u4FDD\u9669\u5E93\u6216\u914D\u7F6E\u72EC\u7ACB\u5BC6\u94A5\u540E\u91CD\u542F\u3002",
  "ui.auth.revoke": "\u64A4\u9500 Google \u6388\u6743",
  "ui.auth.revokeBody": "\u5C06\u76F4\u63A5\u5411 Google \u64A4\u9500\u5F53\u524D\u8D26\u53F7\u5BF9\u8BE5\u5E94\u7528\u7684\u6388\u6743\uFF0C\u5E76\u6E05\u9664\u672C\u673A\u767B\u5F55\u3002\u6B64\u64CD\u4F5C\u53EF\u80FD\u540C\u65F6\u65AD\u5F00\u8BE5 OAuth \u9879\u76EE\u7684\u5176\u4ED6\u5BA2\u6237\u7AEF\u548C\u8BBE\u5907\u3002\u53EA\u60F3\u5728\u6B64\u5904\u9000\u51FA\uFF0C\u8BF7\u53D6\u6D88\u540E\u9009\u300C\u672C\u673A\u9000\u51FA\u300D\u3002",
  "ui.auth.revoked": "Google \u5DF2\u786E\u8BA4\u64A4\u6743\u8BF7\u6C42\uFF0C\u672C\u673A\u5DF2\u9000\u51FA\u3002",
  "ui.auth.revokeFailed": "\u672A\u80FD\u5B8C\u6210\u64A4\u6743\u548C\u672C\u673A\u6E05\u7406\u3002\u8BF7\u68C0\u67E5 Google \u8D26\u53F7\u7684\u7B2C\u4E09\u65B9\u8FDE\u63A5\u548C\u672C\u673A\u72B6\u6001\u540E\u91CD\u8BD5\u3002",
  "ui.auth.privacy": "\u9690\u79C1\u653F\u7B56",
  "ui.auth.signIn": "\u767B\u5F55 Google",
  "ui.auth.reopenAuth": "\u91CD\u65B0\u6253\u5F00\u6388\u6743\u9875",
  "ui.auth.signOut": "\u672C\u673A\u9000\u51FA",
  "ui.auth.cancel": "\u53D6\u6D88\u7B49\u5F85",
  "ui.auth.openLink": "\u6253\u5F00 Google \u6388\u6743",
  "ui.auth.statusSignedIn": "\u5DF2\u767B\u5F55",
  "ui.auth.statusPending": "\u7B49\u5F85\u6388\u6743\u2026",
  "ui.auth.statusSignedOut": "\u672A\u767B\u5F55",
  "ui.auth.customOAuthChip": "\u81EA\u5B9A\u4E49 OAuth",
  "ui.auth.completeInBrowser": "\u8BF7\u5728\u6D4F\u89C8\u5668\u5B8C\u6210\u6388\u6743\uFF1B\u82E5\u9875\u9762\u672A\u6253\u5F00\uFF0C\u70B9\u51FB\u300C\u6253\u5F00 Google \u6388\u6743\u300D\u3002",
  "ui.auth.cannotOpenBrowser": "\u672A\u80FD\u81EA\u52A8\u6253\u5F00\u6D4F\u89C8\u5668\uFF0C\u8BF7\u70B9\u51FB\u300C\u6253\u5F00 Google \u6388\u6743\u300D\u3002",
  "ui.auth.signedOutCleared": "\u5DF2\u5728\u672C\u673A\u9000\u51FA\u3002\u5DF2\u4FDD\u5B58\u7684\u8FDE\u63A5\u53EF\u80FD\u4FDD\u7559\u9879\u76EE\u548C\u6A21\u578B\uFF0C\u91CD\u65B0\u767B\u5F55\u540E\u8BF7\u6838\u5BF9\u3002",
  "ui.auth.cancelled": "\u5DF2\u53D6\u6D88\u7B49\u5F85\u6388\u6743\u3002",
  "ui.auth.customSummary": "\u81EA\u5B9A\u4E49 OAuth \u684C\u9762\u5BA2\u6237\u7AEF",
  "ui.auth.customDesc": "\u4EC5\u5BFC\u5165\u4F60\u4FE1\u4EFB\u7684\u684C\u9762\u5BA2\u6237\u7AEF JSON\u3002\u6388\u6743\u7801\u548C\u5237\u65B0\u4EE4\u724C\u5C06\u53D1\u5F80\u5176\u4E2D\u7684 HTTPS \u6362\u7968\u5730\u5740\uFF0C\u672A\u6307\u5B9A\u65F6\u76F4\u53D1 Google\u3002\u5207\u6362\u5BA2\u6237\u7AEF\u4F1A\u5728\u672C\u673A\u9000\u51FA\uFF0C\u4E0D\u4F1A\u64A4\u9500\u539F\u6388\u6743\u3002",
  "ui.auth.pasteJsonRequired": "\u8BF7\u7C98\u8D34 Google \u684C\u9762\u5E94\u7528\u5BA2\u6237\u7AEF JSON\u3002",
  "ui.auth.importJson": "\u5BFC\u5165 JSON",
  "ui.auth.resetDefault": "\u6062\u590D\u5185\u7F6E\u9ED8\u8BA4",
  "ui.auth.importedCustom": "\u5DF2\u5BFC\u5165\u81EA\u5B9A\u4E49 OAuth \u5BA2\u6237\u7AEF\u5E76\u6E05\u7A7A\u65E7\u4F1A\u8BDD\uFF0C\u8BF7\u91CD\u65B0\u767B\u5F55 Google\u3002",
  "ui.auth.restoredDefault": "\u5DF2\u6062\u590D\u5185\u7F6E Cortico Cloud Bridge \u5BA2\u6237\u7AEF\u5E76\u6E05\u7A7A\u65E7\u4F1A\u8BDD\uFF0C\u8BF7\u91CD\u65B0\u767B\u5F55\u3002",
  "ui.project.title": "Google Cloud \u9879\u76EE",
  "ui.project.desc": "\u8BFB\u53D6\u5E76\u9009\u62E9\u5F53\u524D Google \u8D26\u53F7\u4E0B\u7684\u6D3B\u8DC3\u9879\u76EE\uFF0C\u6216\u6309\u9700\u65B0\u5EFA\u4E13\u7528\u9879\u76EE\u3002",
  "ui.project.none": "\u672A\u9009\u62E9\u9879\u76EE",
  "ui.project.existingField": "\u5DF2\u6709\u9879\u76EE",
  "ui.project.idField": "\u9879\u76EE ID",
  "ui.project.idPlaceholder": "\u9009\u62E9\u6216\u586B\u5199\u9879\u76EE ID",
  "ui.project.loadPlaceholder": "\u70B9\u51FB\u300C\u8BFB\u53D6\u9879\u76EE\u300D\u52A0\u8F7D\u5DF2\u6709\u9879\u76EE",
  "ui.project.chooseProject": "\u9009\u62E9\u9879\u76EE",
  "ui.project.loadBtn": "\u8BFB\u53D6\u9879\u76EE",
  "ui.project.useBtn": "\u4F7F\u7528\u6B64\u9879\u76EE",
  "ui.project.checkBtn": "\u68C0\u67E5\u5F00\u901A\u72B6\u6001",
  "ui.project.consoleLink": "Cloud \u63A7\u5236\u53F0",
  "ui.project.selectedMsg": "\u5DF2\u9009\u7528\u9879\u76EE\uFF1A{project}",
  "ui.project.usingMsg": "\u5DF2\u4F7F\u7528\u9879\u76EE\uFF1A{project}\uFF08{location}\uFF09",
  "ui.project.noneFound": "\u672A\u8BFB\u53D6\u5230\u53EF\u7528\u9879\u76EE\u3002\u82E5\u4E3A\u9996\u6B21\u4F7F\u7528 Google Cloud\uFF0C\u8BF7\u5148\u5728\u63A7\u5236\u53F0\u540C\u610F\u670D\u52A1\u6761\u6B3E\uFF0C\u6216\u5728\u4E0B\u65B9\u5C55\u5F00\u300C\u65B0\u5EFA Google Cloud \u9879\u76EE\u300D\u3002",
  "ui.project.loadedCount": "\u5DF2\u8BFB\u53D6 {count} \u4E2A\u53EF\u7528\u9879\u76EE\u3002",
  "ui.project.loadedAutoSelected": "\u5DF2\u8BFB\u53D6 1 \u4E2A\u9879\u76EE\u5E76\u81EA\u52A8\u9009\u7528\uFF1A{project}",
  "ui.project.loadedChoose": "\u5DF2\u8BFB\u53D6 {count} \u4E2A\u53EF\u7528\u9879\u76EE\uFF0C\u8BF7\u5728\u4E0B\u62C9\u6846\u4E2D\u9009\u62E9\u3002",
  "ui.project.checkResult": "\u8BA1\u8D39{billing}\uFF1BAgent Platform API {api}",
  "ui.project.stateEnabled": "\u5DF2\u542F\u7528",
  "ui.project.stateDisabled": "\u672A\u542F\u7528",
  "ui.project.createSummary": "\u65B0\u5EFA Google Cloud \u9879\u76EE",
  "ui.project.createDesc": "\u9879\u76EE ID \u987B\u5168\u7403\u552F\u4E00\uFF086\u201330 \u4F4D\u5C0F\u5199\u5B57\u6BCD\u3001\u6570\u5B57\u6216\u8FDE\u5B57\u7B26\uFF09\u3002",
  "ui.project.createIdField": "\u9879\u76EE ID",
  "ui.project.createNameField": "\u9879\u76EE\u540D\u79F0",
  "ui.project.createParentField": "\u7236\u8D44\u6E90\uFF08\u53EF\u9009\uFF09",
  "ui.project.createParentPlaceholder": "\u53EF\u7559\u7A7A\uFF1B\u7EC4\u7EC7\u8981\u6C42\u65F6\u586B organizations/\u6570\u5B57 \u6216 folders/\u6570\u5B57",
  "ui.project.createBtn": "\u521B\u5EFA\u9879\u76EE",
  "ui.project.createdMsg": "\u9879\u76EE\u5DF2\u521B\u5EFA\u5E76\u9009\u7528\uFF1A{project}",
  "ui.routing.title": "\u533A\u57DF\u8DEF\u7531\u4E0E 429 \u6545\u969C\u8F6C\u79FB",
  "ui.routing.desc": "\u6309\u9879\u76EE\u548C\u6A21\u578B\u6392\u961F\u3002\u8FDE\u7EED 429 \u540E\u51B7\u5374 30\u2013120 \u79D2\uFF0C\u4E0B\u4E00\u6B21\u8BF7\u6C42\u5148\u63A2\u6D4B\u4E00\u6B21\uFF0C\u6210\u529F\u540E\u9010\u6B65\u6062\u590D\u901F\u5EA6\u3002",
  "ui.routing.primaryField": "\u4E3B\u533A\u57DF",
  "ui.routing.primaryDesc": "\u4ECE\u5B98\u65B9\u9884\u8BBE\u533A\u57DF\u4E2D\u9009\u62E9\uFF0C\u65E0\u9700\u624B\u52A8\u586B\u5199\uFF1Bglobal \u4E3A\u5168\u7403\u6807\u51C6\u4EF7\u3002",
  "ui.routing.locationChanged": "\u5DF2\u5207\u6362\u533A\u57DF\uFF1A{location}",
  "ui.routing.failoverOn": "429 \u81EA\u52A8\u6362\u533A\u5DF2\u5F00\u542F",
  "ui.routing.singleRegion": "\u4EC5\u5355\u533A",
  "ui.routing.failoverToggle": "429 \u9650\u6D41\u65F6\u81EA\u52A8\u6362\u533A\u91CD\u8BD5",
  "ui.routing.failoverToggleTitle": "\u6309\u533A\u57DF\u5065\u5EB7\u72B6\u6001\u9009\u62E9\u7AEF\u70B9\uFF0C\u5728\u91CD\u8BD5\u9884\u7B97\u5185\u6362\u533A",
  "ui.routing.failoverDesc": "\u4F18\u5148\u4F7F\u7528\u5065\u5EB7\u533A\u57DF\uFF0C\u6362\u533A\u6210\u529F\u540E\u6CBF\u7528 3 \u5206\u949F\u3002\u672A\u914D\u7F6E\u5FEB\u901F\u63A5\u624B\u65F6\uFF0C\u539F\u5730\u91CD\u8BD5\u540E\u8FD8\u53EF\u6362\u533A\u3002\u975E global \u533A\u57DF\u7EA6\u8D35 10%\u3002",
  "ui.routing.supportedHint": "\u5F53\u524D\u6A21\u578B\u5B98\u65B9 PayGo \u652F\u6301\u533A\u57DF\uFF1A{locations}",
  "ui.routing.regionNotPaygoWarn": "\u4E3B\u533A\u57DF {location} \u4E0D\u5728 {model} \u5B98\u65B9 PayGo \u652F\u6301\u5217\u8868\uFF08{locations}\uFF09\u5185\uFF0C\u5EFA\u8BAE\u5207\u56DE global\u3002",
  "ui.routing.usageTierLink": "Usage Tier",
  "ui.routing.escalatePriorityToggle": "429 \u65F6\u5C1D\u8BD5\u4E00\u6B21 Priority PayGo",
  "ui.routing.escalatePriorityToggleTitle": "\u5728 Standard \u91CD\u8BD5\u9884\u7B97\u5185\u5C1D\u8BD5\u4E00\u6B21 Priority\uFF0C\u5FEB\u901F\u63A5\u624B\u4F18\u5148",
  "ui.routing.escalatePriorityDesc": "\u5728 global / us / eu \u5C06\u6700\u540E\u4E00\u6B21 Standard \u91CD\u8BD5\u6539\u4E3A Priority\uFF08\u7EA6 1.8 \u500D\uFF0C\u964D\u7EA7\u6309\u6807\u51C6\u4EF7\u4F30\u7B97\uFF09\u3002\u5931\u8D25\u6216\u964D\u7EA7\u540E\u6682\u505C\u81EA\u52A8\u5347\u6863 5 \u5206\u949F\u3002",
  "ui.routing.prioritySkipped": "\u5FEB\u901F\u63A5\u624B\u4F18\u5148\uFF0C\u81EA\u52A8\u5347\u6863\u6682\u4E0D\u751F\u6548\u3002\u624B\u52A8\u9009\u62E9\u7684 Priority \u6863\u4F4D\u4ECD\u4F1A\u4F7F\u7528\u3002",
  "ui.routing.fallbackModelToggle": "429 \u65F6\u7531\u5907\u7528\u6A21\u578B\u5FEB\u901F\u63A5\u624B",
  "ui.routing.fallbackModelToggleTitle": "\u4E3B\u6A21\u578B\u9996\u6B21 429 \u540E\u6700\u591A\u518D\u8BD5\u4E00\u6B21\uFF0C\u968F\u540E\u4F18\u5148\u5207\u6362\u6A21\u578B",
  "ui.routing.fallbackModelDesc": "\u9996\u6B21 429 \u540E\u77ED\u6682\u7B49\u5F85\uFF0C\u6700\u591A\u518D\u8BD5\u4E00\u6B21\u3002\u518D\u6B21\u53D7\u9650\u6216\u5904\u4E8E\u51B7\u5374\u671F\u65F6\uFF0C\u76F4\u63A5\u4EA4\u7ED9\u517C\u5BB9\u7684\u5907\u7528\u6A21\u578B\uFF0C\u6309\u5B9E\u9645\u6A21\u578B\u8BA1\u4EF7\u3002\u9644\u4EF6\u4E0D\u517C\u5BB9\u65F6\u4FDD\u7559\u539F\u9519\u8BEF\u3002",
  "ui.routing.sameModel": "\u5907\u7528\u6A21\u578B\u4E0E\u4E3B\u6A21\u578B\u76F8\u540C\uFF0C\u8BF7\u9009\u62E9\u53E6\u4E00\u4E2A\u6A21\u578B\u624D\u80FD\u5FEB\u901F\u63A5\u624B\u3002",
  "ui.routing.fallbackModelField": "\u5907\u7528\u6A21\u578B",
  "ui.routing.fallbackModelDefaultOption": "{model}\uFF08\u9ED8\u8BA4\uFF09",
  "ui.routing.fallbackModelSaved": "\u5DF2\u4FDD\u5B58 429 \u5907\u7528\u6A21\u578B\uFF1A{model}",
  "ui.routing.customFallbacksSummary": "\u81EA\u5B9A\u4E49\u5907\u7528\u533A\u57DF",
  "ui.routing.customFallbacksDesc": "\u7559\u7A7A\u5219\u6309 global \u2192 us \u2192 eu \u5C1D\u8BD5\uFF0C\u8DF3\u8FC7\u5DF2\u77E5\u4E0D\u652F\u6301\u7684\u5907\u7528\u533A\u57DF\u3002",
  "ui.routing.resetFallbacks": "\u6062\u590D\u9ED8\u8BA4\u5907\u7528\u533A\u57DF",
  "ui.routing.resetFallbacksDone": "\u5DF2\u6062\u590D\u9ED8\u8BA4\u5907\u7528\u533A\u57DF\u987A\u5E8F\u3002",
  "ui.routing.routeCustom": "\u8DEF\u7531\u94FE\u8DEF\uFF08\u81EA\u5B9A\u4E49\uFF09\uFF1A",
  "ui.routing.routeDefault": "\u8DEF\u7531\u94FE\u8DEF\uFF08\u9ED8\u8BA4\uFF09\uFF1A",
  "ui.routing.primarySuffix": "\u4E3B\u533A\u57DF",
  "ui.setup.title": "\u8BA1\u8D39\u3001API \u5F00\u901A\u4E0E\u6D4B\u8BD5",
  "ui.setup.desc": "\u4E3A\u6240\u9009\u9879\u76EE\u5173\u8054\u8BA1\u8D39\u8D26\u6237\u3001\u542F\u7528 Agent Platform API \u5E76\u53D1\u9001\u4E00\u6B21\u8FDE\u901A\u6027\u6D4B\u8BD5\u3002",
  "ui.setup.billingLink": "Cloud \u8BA1\u8D39\u9875",
  "ui.setup.billingField": "\u8BA1\u8D39\u8D26\u6237",
  "ui.setup.keepCurrentBilling": "\u6CBF\u7528\u9879\u76EE\u5F53\u524D\u8BA1\u8D39\u8D26\u6237",
  "ui.setup.loadBillingBtn": "\u8BFB\u53D6\u8BA1\u8D39\u8D26\u6237",
  "ui.setup.noBillingFound": "\u6CA1\u6709\u53EF\u7528\u8BA1\u8D39\u8D26\u6237\uFF0C\u8BF7\u5728 Google Cloud \u4E2D\u5B8C\u6210\u9996\u6B21\u5F00\u901A\u3002",
  "ui.setup.loadedBillingCount": "\u5DF2\u8BFB\u53D6 {count} \u4E2A\u53EF\u7528\u8BA1\u8D39\u8D26\u6237\u3002",
  "ui.setup.enableBtn": "\u5173\u8054\u8BA1\u8D39\u5E76\u542F\u7528 Agent Platform API",
  "ui.setup.selectProjectFirst": "\u8BF7\u5148\u9009\u62E9\u6216\u586B\u5199\u9879\u76EE ID\u3002",
  "ui.setup.confirmTitle": "\u542F\u7528 Gemini Enterprise Agent Platform API",
  "ui.setup.confirmBodyWithAccount": "\u4E3A\u9879\u76EE {project} \u542F\u7528 Gemini Enterprise Agent Platform API\uFF0C\u4F7F\u7528\u8BA1\u8D39\u8D26\u6237 {billing}\u3002\u540E\u7EED\u6A21\u578B\u8BF7\u6C42\u6309 Google Cloud \u4EF7\u683C\u8BA1\u8D39\u3002",
  "ui.setup.confirmBodyExisting": "\u4E3A\u9879\u76EE {project} \u542F\u7528 Gemini Enterprise Agent Platform API\uFF0C\u6CBF\u7528\u73B0\u6709\u8BA1\u8D39\u8D26\u6237\u3002\u540E\u7EED\u6A21\u578B\u8BF7\u6C42\u6309 Google Cloud \u4EF7\u683C\u8BA1\u8D39\u3002",
  "ui.setup.projectReady": "\u9879\u76EE {project} \u5DF2\u5C31\u7EEA\u3002",
  "ui.setup.testBtn": "\u6D4B\u8BD5\u6240\u9009\u6A21\u578B",
  "ui.setup.testOk": "\u8FDE\u63A5\u6210\u529F",
  "ui.setup.testFailed": "\u6D4B\u8BD5\u5931\u8D25",
  "ui.setup.testRunning": "\u6B63\u5728\u6D4B\u8BD5 {model}\u2026",
  "ui.setup.testElapsed": "\u8017\u65F6 {elapsed} \u79D2",
  "ui.setup.testRequested": "\u8BF7\u6C42\u6A21\u578B",
  "ui.setup.testReturned": "\u8FD4\u56DE\u7248\u672C",
  "ui.setup.testVersion": "Google \u8FD4\u56DE\u7684\u578B\u53F7\u9644\u5E26\u7248\u672C\u53F7\u3002",
  "ui.setup.testMismatch": "\u8FD4\u56DE\u7248\u672C\u4E0E\u8BF7\u6C42\u6A21\u578B\u4E0D\u540C\u3002Google \u53EF\u80FD\u89E3\u6790\u4E86\u7248\u672C\u522B\u540D\uFF0C\u6216\u5C06\u8BF7\u6C42\u8F6C\u7ED9\u4E86\u5176\u4ED6\u6A21\u578B\u3002",
  "ui.setup.testMissing": "Google \u672A\u8FD4\u56DE",
  "ui.setup.testTokens": "Token \u7528\u91CF",
  "ui.setup.testInput": "\u8F93\u5165 {count}",
  "ui.setup.testCached": "\u7F13\u5B58\u547D\u4E2D {count}",
  "ui.setup.testOutput": "\u56DE\u7B54 {count}",
  "ui.setup.testThoughts": "\u63A8\u7406 {count}",
  "ui.setup.testTotal": "\u5408\u8BA1 {count}",
  "ui.setup.diagnoseBtn": "429 \u8DEF\u7531\u8BCA\u65AD",
  "ui.setup.diagnoseRunning": "\u6B63\u5728\u63A2\u6D4B\u5404\u533A\u57DF\u8FDE\u901A\u6027\u4E0E 429 \u72B6\u6001\u2026",
  "ui.setup.diagnoseDone": "\u8BCA\u65AD\u5B8C\u6210\uFF1A{model}\uFF08\u5171\u63A2\u6D4B {count} \u9879\uFF09\u3002",
  "ui.setup.diagHeader": "429 \u8DEF\u7531\u8BCA\u65AD\u7ED3\u679C",
  "ui.setup.diagControlTag": "\u5BF9\u7167",
  "ui.setup.diagTierLabel": "\u901A\u9053 {tier}",
  "ui.setup.diagHintControlHealthy": "\u5F53\u524D\u6A21\u578B\u5728 global / us / eu \u5747\u8FD4\u56DE 429\uFF0Cgemini-3.8-flash \u5BF9\u7167\u8BF7\u6C42\u6210\u529F\u3002\u53EF\u5F00\u542F\u5907\u7528\u6A21\u578B\u5FEB\u901F\u63A5\u624B\u3002\u8BF7\u5728\u300C\u7528\u91CF\u76D1\u63A7\u300D\u8BFB\u53D6\u771F\u5B9E Usage Tier\u3002",
  "ui.setup.diagHintPriorityDowngraded": "\u5DF2\u8BF7\u6C42 Priority\uFF0C\u4F46 Google \u8FD4\u56DE Standard\uFF08ON_DEMAND\uFF09\uFF0C\u6309\u6807\u51C6\u4EF7\u4F30\u7B97\u3002",
  "ui.setup.diagHintSingleRegionUnsupported": "\u5F53\u524D\u4E3B\u533A\u57DF\u8FD4\u56DE 404\uFF0C\u4F46 global / us / eu \u6B63\u5E38\u54CD\u5E94\uFF1B\u8BF7\u5C06\u4E3B\u533A\u57DF\u5207\u6362\u4E3A global\u3002",
  "ui.setup.diagHintGlobalHealthy": "\u4E3B\u533A\u57DF global \u5F53\u524D\u54CD\u5E94\u6B63\u5E38\uFF0C\u4FDD\u6301 global \u53EF\u83B7\u6700\u9AD8\u5BB9\u91CF\u4E0E\u6807\u51C6\u5168\u7403\u4EF7\u3002",
  "ui.setup.diagHintFallbackHealthy": "\u5F53\u524D\u4E3B\u533A\u57DF\u53D7\u9650\uFF0C\u4F46\u5907\u9009\u591A\u533A\u57DF\uFF08us / eu\uFF09\u6B63\u5E38\u54CD\u5E94\uFF1B\u5EFA\u8BAE\u5F00\u542F\u4E0A\u65B9\u300C429 \u9650\u6D41\u65F6\u81EA\u52A8\u6362\u533A\u91CD\u8BD5\u300D\u3002",
  "ui.setup.diagHintAllThrottled": "\u6240\u6709\u63A2\u6D4B\u533A\u57DF\u5747\u8FD4\u56DE 429\u3002\u8BF7\u7A0D\u540E\u91CD\u8BD5\uFF0C\u6216\u5728\u300C\u7528\u91CF\u76D1\u63A7\u300D\u6BD4\u8F83\u541E\u5410\u548C\u9650\u989D\u3002\u4EC5\u51ED 429 \u65E0\u6CD5\u786E\u5B9A\u539F\u56E0\u3002",
  "ui.inputs.noModel": "\u672A\u9009\u62E9\u6A21\u578B",
  "ui.inputs.kindImage": "\u56FE\u7247",
  "ui.inputs.kindAudio": "\u97F3\u9891",
  "ui.inputs.kindVideo": "\u89C6\u9891",
  "ui.inputs.kindFile": "\u6587\u6863",
  "ui.inputs.officialSpec": "\u5B98\u65B9\u6587\u6863",
  "ui.inputs.helium": "Helium \u4EC5\u5BF9\u90E8\u5206\u5730\u533A\u5DF2\u9A8C\u8BC1\u7684\u4F01\u4E1A\u5BA2\u6237\u5F00\u653E\u3002\u652F\u6301 global \u548C us\uFF0C\u80FD\u5426\u8C03\u7528\u53D6\u51B3\u4E8E\u9879\u76EE\u6743\u9650\u3002",
  "ui.inputs.priceTable": "\u8BA1\u4EF7\u8868\u5DF2\u5217\u51FA\u56FE\u50CF\u3001\u97F3\u9891\u548C\u89C6\u9891\u8F93\u5165\u3002\u6587\u4EF6\u683C\u5F0F\u6309\u517C\u5BB9\u5217\u8868\u5904\u7406\uFF0C\u5B9E\u9645\u652F\u6301\u4EE5 Google \u54CD\u5E94\u4E3A\u51C6\u3002",
  "ui.inputs.unverified": "\u6682\u672A\u8BC6\u522B\u4E3A\u901A\u7528\u5BF9\u8BDD\u6A21\u578B\uFF0C\u539F\u751F\u9644\u4EF6\u4E0D\u53EF\u7528\u3002",
  "ui.inputs.compatible": "\u517C\u5BB9\u6A21\u5F0F",
  "ui.inputs.compatibleNote": "\u6682\u672A\u6536\u5F55\u8BE5\u578B\u53F7\uFF0C\u5148\u6309\u901A\u7528\u683C\u5F0F\u53D1\u9001\u3002\u5B9E\u9645\u652F\u6301\u8303\u56F4\u4EE5 Google \u54CD\u5E94\u4E3A\u51C6\u3002",
  "ui.inputs.catalog": "\u6A21\u578B\u76EE\u5F55",
  "ui.inputs.catalogNote": "\u8F93\u5165\u7C7B\u522B\u6765\u81EA Google \u6A21\u578B\u76EE\u5F55\uFF0C\u5177\u4F53\u683C\u5F0F\u6309\u517C\u5BB9\u5217\u8868\u5904\u7406\u3002",
  "ui.inputs.formatsSummary": "\u9644\u4EF6\u683C\u5F0F \xB7 {count} \u79CD",
  "ui.inputs.formatsNone": "\u6682\u65E0\u9644\u4EF6\u683C\u5F0F",
  "ui.inputs.noMimes": "\u5F53\u524D\u6A21\u578B\u6682\u65E0\u5DF2\u6838\u5B9E\u7684 MIME \u5217\u8868\u3002",
  "ui.inputs.reasoningLevels": "\u652F\u6301\u63A8\u7406\u6863\u4F4D\uFF1A",
  "ui.inputs.defaultTag": "\u9ED8\u8BA4",
  "ui.inputs.noReasoningLevels": "\u63A8\u7406\u6863\u4F4D\u5C1A\u672A\u6838\u5B9E\uFF0C\u8BF7\u4F7F\u7528\u300C\u4E0A\u6E38\u9ED8\u8BA4\u300D\u3002",
  "ui.model.fetchBtn": "\u8BFB\u53D6\u6A21\u578B\u5217\u8868",
  "ui.model.fetching": "\u6B63\u5728\u4ECE Model Garden \u8BFB\u53D6\u53EF\u7528\u6A21\u578B\u2026",
  "ui.model.fetchedCount": "\u5DF2\u8BFB\u53D6 {count} \u4E2A\u53EF\u7528\u6A21\u578B\u3002",
  "ui.model.choosePlaceholder": "\u9009\u62E9\u6A21\u578B\uFF08\u6216\u70B9\u51FB\u5DE6\u4FA7\u8BFB\u53D6\u5217\u8868\uFF09",
  "ui.model.manualSummary": "\u624B\u52A8\u586B\u5199\u5176\u4ED6\u6A21\u578B ID",
  "ui.model.manualDesc": "Model Garden \u672A\u5217\u51FA\u7684\u65B0\u6A21\u578B\u53EF\u76F4\u63A5\u8F93\u5165\u5B98\u65B9 ID\uFF08\u5982 gemini-4-neon\uFF09\u3002",
  "ui.model.manualPlaceholder": "gemini-...",
  "ui.model.manualApplyBtn": "\u5E94\u7528\u6A21\u578B ID",
  "ui.model.selectedMsg": "\u5DF2\u9009\u7528\u6A21\u578B\uFF1A{model}",
  "ui.model.reasoningField": "\u63A8\u7406\u5F3A\u5EA6",
  "ui.model.serviceTierField": "\u670D\u52A1\u6863\u4F4D",
  "ui.model.serviceTierDefault": "Standard PayGo\uFF081.0x \u9ED8\u8BA4\uFF09",
  "ui.model.serviceTierPriority": "Priority PayGo\uFF081.8x \u4F18\u5148\u901A\u9053\uFF09",
  "ui.model.inputsHeading": "\u539F\u751F\u591A\u6A21\u6001\u8F93\u5165",
  "ui.model.advancedSummary": "\u9AD8\u7EA7\u751F\u6210\u53C2\u6570",
  "ui.model.advancedCustomBadge": "\u5DF2\u81EA\u5B9A\u4E49",
  "ui.model.advancedDesc": "\u4EE5\u4E0B\u53C2\u6570\u7559\u7A7A\u5373\u6CBF\u7528\u6A21\u578B\u4E0E\u4E0A\u6E38\u9ED8\u8BA4\uFF0C\u666E\u901A\u4F7F\u7528\u65E0\u9700\u586B\u5199\u3002",
  "ui.model.temperatureField": "\u6E29\u5EA6\uFF08Temperature\uFF09",
  "ui.model.temperaturePlaceholder": "\u7559\u7A7A\u6CBF\u7528\u4E0A\u6E38\u9ED8\u8BA4",
  "ui.model.temperatureIgnored": "\u5F53\u524D Gemini 4 \u6A21\u578B\u56FA\u5B9A\u4E0A\u6E38\u9ED8\u8BA4\u91C7\u6837\uFF0C\u81EA\u5B9A\u4E49\u6E29\u5EA6\u4F1A\u88AB\u5FFD\u7565\u3002",
  "ui.model.maxTokensField": "\u6700\u5927\u8F93\u51FA token",
  "ui.model.maxTokensPlaceholder": "\u7559\u7A7A\u9ED8\u8BA4 8192\uFF08\u4E0A\u9650 {max}\uFF09",
  "ui.model.maxTokensPlaceholderPlain": "\u7559\u7A7A\u9ED8\u8BA4 8192",
  "ui.model.contextWindowField": "\u4E0A\u4E0B\u6587\u4E0A\u9650",
  "ui.model.contextWindowPlaceholder": "\u81EA\u52A8\u5339\u914D {window}",
  "ui.model.contextWindowPlaceholderPlain": "\u7559\u7A7A\u7531\u6A21\u578B\u58F0\u660E\u51B3\u5B9A",
  "ui.model.resetAdvancedBtn": "\u6062\u590D\u9ED8\u8BA4\u53C2\u6570",
  "ui.model.advancedSaved": "\u5DF2\u66F4\u65B0\u9AD8\u7EA7\u751F\u6210\u53C2\u6570\u3002",
  "ui.model.advancedReset": "\u5DF2\u6E05\u7A7A\u81EA\u5B9A\u4E49\u9AD8\u7EA7\u53C2\u6570\uFF0C\u6062\u590D\u6A21\u578B\u9ED8\u8BA4\u3002",
  "ui.pricing.selectModel": "\u9009\u62E9\u6A21\u578B\u540E\u81EA\u52A8\u663E\u793A\u4EF7\u683C",
  "ui.pricing.note": "\u5B9E\u9645\u6263\u8D39\u548C\u8D60\u91D1\u62B5\u6263\u4EE5 Google \u8D26\u5355\u4E3A\u51C6\u3002",
  "ui.pricing.refreshBtn": "\u5237\u65B0\u4EF7\u683C",
  "ui.pricing.refreshing": "\u6B63\u5728\u62C9\u53D6 Google Cloud \u6700\u65B0\u516C\u5F00\u4EF7\u683C\u2026",
  "ui.pricing.refreshedOk": "\u5DF2\u66F4\u65B0\u5F53\u524D\u6A21\u578B\u62A5\u4EF7\uFF08\u4EF7\u76EE\u8868\u5171 {count} \u4E2A\u6A21\u578B\uFF09\u3002",
  "ui.pricing.refreshMissing": "\u5DF2\u540C\u6B65 {count} \u4E2A\u6A21\u578B\uFF0C\u672A\u5339\u914D\u5230\u5F53\u524D\u6A21\u578B\u548C\u6863\u4F4D\u7684\u62A5\u4EF7\u3002",
  "ui.pricing.refreshFallback": "\u672A\u80FD\u66F4\u65B0\u4EF7\u76EE\u8868\uFF1A{error}\u3002\u4EC5\u663E\u793A\u5DF2\u6709\u6570\u636E\u3002",
  "ui.pricing.originLive": "\u5B98\u65B9\u4EF7\u76EE\u8868",
  "ui.pricing.originSnapshot": "\u5185\u7F6E\u5FEB\u7167",
  "ui.pricing.multiplierPill": "\u7EFC\u5408\u500D\u7387 \xD7{factor}",
  "ui.pricing.globalStandard": "global \xB7 1.0x",
  "ui.pricing.regionalRate": "{location} \xB7 \xD7{factor}",
  "ui.pricing.tierStandard": "Standard \xB7 1.0x",
  "ui.pricing.tierPriority": "Priority \xB7 \xD7{factor}",
  "ui.pricing.strategyRegional": "429 \u8DE8\u533A\u53C2\u8003\u4EF7",
  "ui.pricing.strategyPriority": "429 \u5355\u6B21 Priority \u6025\u6551",
  "ui.pricing.strategyFallback": "\u89E6\u53D1 429 \u5907\u7528\u6A21\u578B\uFF08{model}\uFF09",
  "ui.pricing.strategyRateFmt": "\u5165 ${input} \xB7 \u51FA ${output} \xB7 \u7F13\u5B58 ${cachedInput}",
  "ui.pricing.unitPerMillion": "USD / \u767E\u4E07 token",
  "ui.pricing.rateInput": "\u8F93\u5165",
  "ui.pricing.rateOutput": "\u8F93\u51FA \xB7 \u542B\u63A8\u7406",
  "ui.pricing.rateCache": "\u7F13\u5B58\u8BFB\u53D6",
  "ui.pricing.noPublicWithCustom": "\u6682\u65E0\u6B64\u6A21\u578B\uFF0F\u533A\u57DF\u7684\u5DF2\u6838\u5B9E\u516C\u5F00\u62A5\u4EF7\uFF1B\u4F30\u7B97\u4F7F\u7528\u6B64\u8FDE\u63A5\u7684\u81EA\u5B9A\u4E49\u62A5\u4EF7\u3002",
  "ui.pricing.noPublicPrice": "\u6682\u65E0\u6B64\u6A21\u578B\uFF0F\u533A\u57DF\u7684\u5DF2\u6838\u5B9E\u62A5\u4EF7\uFF1B\u4EC5\u8BB0\u5F55 token\uFF0C\u4E0D\u5C06\u672A\u77E5\u4EF7\u683C\u8BA1\u4E3A 0\u3002",
  "ui.pricing.promo": "\u8FD4\u8D60\u4F18\u60E0\uFF08\u622A\u81F3 {endsAt}\uFF09\uFF1A\u62B5\u6263\u8FD4\u8D60\u540E\u53C2\u8003\u4EF7 \u8F93\u5165 ${input} \xB7 \u8F93\u51FA ${output} \xB7 \u7F13\u5B58\u8BFB ${cachedInput} / \u767E\u4E07 token\u3002\u8FD4\u8D60\u5355\u72EC\u5165\u8D26\uFF0C\u4F30\u7B97\u4ECD\u91C7\u7528\u62B5\u6263\u524D\u516C\u5F00\u4EF7\u3002",
  "ui.pricing.customOverride": "\u5F53\u524D\u8FDE\u63A5\u8BBE\u7F6E\u4E86\u81EA\u5B9A\u4E49\u62A5\u4EF7\uFF0C\u76F8\u540C\u8BA1\u4EF7\u53E3\u5F84\u7684\u7528\u91CF\u4F30\u7B97\u5C06\u4F18\u5148\u4F7F\u7528\u81EA\u5B9A\u4E49\u89C4\u5219\u3002",
  "ui.pricing.officialLink": "Google \u5B98\u65B9\u4EF7\u683C",
  "ui.pricing.checkedAt": "\u6838\u5B9E\u4E8E {date}",
  "ui.pricing.readError": "\u4EF7\u683C\u8BFB\u53D6\u5931\u8D25",
  "ui.monitor.title": "Google Cloud \u7528\u91CF\u76D1\u63A7",
  "ui.monitor.desc": "\u6309\u5F53\u524D\u9879\u76EE\u548C\u6A21\u578B\u8BFB\u53D6\u6240\u6709\u533A\u57DF\u7684\u6307\u6807\u3002\u4E91\u7AEF\u4E0A\u62A5\u53EF\u80FD\u5EF6\u8FDF\u51E0\u5206\u949F\uFF0C\u76F8\u540C\u67E5\u8BE2\u7F13\u5B58 1 \u5206\u949F\u3002",
  "ui.monitor.consentTitle": "\u5141\u8BB8\u8BFB\u53D6 Google Cloud \u7528\u91CF\uFF1F",
  "ui.monitor.consentBody": "\u4E3A\u5C55\u793A\u5F53\u524D\u9879\u76EE\u548C\u6A21\u578B\u7684\u9650\u989D\u3001\u541E\u5410\u4E0E\u8BF7\u6C42\u7EDF\u8BA1\uFF0C\u6269\u5C55\u5C06\u76F4\u63A5\u67E5\u8BE2 Google Cloud Monitoring\u3002\u7ED3\u679C\u5728\u5185\u5B58\u4E2D\u590D\u7528 1 \u5206\u949F\u3002\u4EC5\u5728\u672C\u6B21\u767B\u5F55\u4F1A\u8BDD\u5185\u8BB0\u4F4F\u540C\u610F\uFF0C\u53D6\u6D88\u4E0D\u5F71\u54CD\u5BF9\u8BDD\u3002\u8BE6\u89C1\u8D26\u53F7\u533A\u7684\u9690\u79C1\u653F\u7B56\u3002",
  "ui.monitor.interval": "\u7EDF\u8BA1\u65F6\u6BB5",
  "ui.monitor.hours": "\u8FD1 {hours} \u5C0F\u65F6",
  "ui.monitor.read": "\u8BFB\u53D6\u76D1\u63A7",
  "ui.monitor.reading": "\u6B63\u5728\u8BFB\u53D6\u76D1\u63A7\u2026",
  "ui.monitor.noModel": "\u8BF7\u5148\u5728\u300C\u6A21\u578B\u4E0E\u751F\u6210\u300D\u9009\u62E9\u6A21\u578B\u3002",
  "ui.monitor.empty": "\u6682\u65E0\u6837\u672C",
  "ui.monitor.window": "\u7EDF\u8BA1\u65F6\u6BB5\uFF1A{start} \u81F3 {end}\uFF08\u672C\u5730\u65F6\u95F4\uFF09",
  "ui.monitor.limits": "PayGo \u9650\u989D",
  "ui.monitor.standard": "Standard \u9650\u989D",
  "ui.monitor.priority": "Priority \u9650\u989D",
  "ui.monitor.throughput": "\u6298\u7B97\u541E\u5410",
  "ui.monitor.latest": "\u6700\u8FD1\u6709\u6837\u672C\u7684\u5206\u949F",
  "ui.monitor.peak": "\u5206\u949F\u541E\u5410\u5CF0\u503C",
  "ui.monitor.ratio": "Standard \u5CF0\u503C {peak} TPM\uFF0C\u7EA6\u4E3A\u6700\u65B0 Standard \u9650\u989D\u7684 {ratio}\u3002\u9650\u989D\u4E0D\u4FDD\u8BC1\u8BF7\u6C42\u4E00\u5B9A\u6210\u529F\u3002",
  "ui.monitor.requests": "\u8BF7\u6C42\u7EDF\u8BA1",
  "ui.monitor.throttled": "HTTP 429 / \u5168\u90E8\u8BF7\u6C42",
  "ui.monitor.downgraded": "Priority \u964D\u7EA7\u6B21\u6570",
  "ui.monitor.down429": "\u5176\u4E2D {count} \u6B21\u8FD4\u56DE 429",
  "ui.monitor.limitHint": "\u9650\u989D\u53D6\u8FD1 24 \u5C0F\u65F6\u6700\u65B0\u6837\u672C\u3002TPM \u4E3A\u6298\u7B97 token/\u5206\u949F\uFF0C\u541E\u5410\u6309\u4E91\u7AEF\u53E3\u5F84\u7EDF\u8BA1\u3002",
  "ui.monitor.permission": "\u7F3A\u5C11\u8BFB\u53D6\u6743\u9650\u3002\u8BF7\u68C0\u67E5\u9879\u76EE\u7684 Monitoring Viewer \u89D2\u8272\u548C\u670D\u52A1\u4F7F\u7528\u6743\u9650\u3002",
  "ui.monitor.disabled": "\u5F53\u524D\u9879\u76EE\u5C1A\u672A\u542F\u7528 Cloud Monitoring API\u3002",
  "ui.monitor.auth": "Google \u6388\u6743\u5DF2\u5931\u6548\uFF0C\u8BF7\u91CD\u65B0\u767B\u5F55\u3002",
  "ui.monitor.partial": "\u4E91\u7AEF\u8FD4\u56DE\u7684\u6570\u636E\u4E0D\u5B8C\u6574\uFF0C\u5DF2\u9690\u85CF\u8BE5\u9879\u7EDF\u8BA1\u3002",
  "ui.monitor.throttledApi": "\u76D1\u63A7\u67E5\u8BE2\u88AB\u9650\u6D41\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5\u3002",
  "ui.monitor.unavailable": "\u76D1\u63A7\u67E5\u8BE2\u5931\u8D25\u6216\u8D85\u65F6\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002",
  "ui.balance.title": "\u8BA1\u8D39\u8D26\u6237\u4E0E\u8D60\u91D1",
  "ui.balance.desc": "\u6309\u9700\u8BFB\u53D6\u6240\u9009\u9879\u76EE\u7684\u8BA1\u8D39\u7ED1\u5B9A\u5143\u6570\u636E\uFF0C\u5E76\u63D0\u4F9B\u5B98\u65B9\u63A7\u5236\u53F0\u76F4\u8FBE\u5165\u53E3\u3002",
  "ui.balance.notQueried": "\u70B9\u51FB\u8BFB\u53D6\u72B6\u6001",
  "ui.balance.readBtn": "\u8BFB\u53D6\u8BA1\u8D39\u72B6\u6001",
  "ui.balance.remainingLabel": "\u8D60\u91D1\u5269\u4F59\u91D1\u989D",
  "ui.balance.notExposed": "Google \u516C\u5F00 API \u672A\u63D0\u4F9B",
  "ui.balance.billingStatusLabel": "\u8BA1\u8D39\u72B6\u6001",
  "ui.balance.clickToRead": "\u70B9\u51FB\u53F3\u4E0A\u89D2\u6309\u94AE\u8BFB\u53D6",
  "ui.balance.creditsLink": "\u67E5\u770B\u8D60\u91D1\u5269\u4F59\u4E0E\u6709\u6548\u671F",
  "ui.balance.reportsLink": "\u67E5\u770B\u8D39\u7528\u4E0E\u8D60\u91D1\u62B5\u6263\u62A5\u8868",
  "ui.balance.budgetsLink": "\u9884\u7B97\u4E0E\u544A\u8B66",
  "ui.balance.usageTierLink": "\u67E5\u770B\u4F7F\u7528\u5C42\u7EA7\uFF08Usage Tier\uFF09",
  "ui.balance.hint": "Google Cloud Billing \u516C\u5F00 REST API v1 \u4EC5\u8FD4\u56DE\u8BA1\u8D39\u7ED1\u5B9A\u3001\u8D26\u6237\u540D\u79F0\u4E0E\u5E01\u79CD\uFF0C\u4E0D\u8FD4\u56DE\u5B9E\u65F6\u8D60\u91D1\u4F59\u989D\uFF1B\u81EA\u52A8\u5316\u5BF9\u8D26\u9700\u5728\u63A7\u5236\u53F0\u5F00\u542F BigQuery \u8D26\u5355\u5BFC\u51FA\u3002\u65E5\u5E38\u4F30\u7B97\u53EF\u5728\u5BBF\u4E3B\u300C\u7528\u91CF\u300D\u9875\u67E5\u770B\u3002",
  "ui.balance.pillSignedOut": "\u672A\u767B\u5F55",
  "ui.balance.pillNoProject": "\u672A\u9009\u9879\u76EE",
  "ui.balance.pillEnabled": "\u8BA1\u8D39\u5DF2\u542F\u7528",
  "ui.balance.pillDisabled": "\u8BA1\u8D39\u672A\u542F\u7528",
  "ui.balance.statusLabel": "\u72B6\u6001",
  "ui.balance.signInFirst": "\u8BF7\u5148\u5728\u4E0A\u65B9\u767B\u5F55 Google \u8D26\u53F7\u3002",
  "ui.balance.selectProjectFirst": "\u8BF7\u5148\u5728\u4E0A\u65B9\u9009\u62E9 Google Cloud \u9879\u76EE\u3002",
  "ui.balance.projectLabel": "\u5F53\u524D\u9879\u76EE",
  "ui.balance.accountLabel": "\u8BA1\u8D39\u8D26\u6237",
  "ui.balance.accountNone": "\u672A\u7ED1\u5B9A",
  "ui.balance.currencyLabel": "\u5E01\u79CD / \u8D26\u6237\u72B6\u6001",
  "ui.balance.accountOpen": "\u5F00\u542F\u4E2D",
  "ui.balance.accountClosed": "\u5DF2\u5173\u95ED",
  "ui.balance.accountUnknown": "\u672A\u77E5",
  "ui.balance.unavailableApi": "\u6682\u4E0D\u652F\u6301 API \u76F4\u8BFB",
  "ui.balance.useLinksBelow": "\u8BF7\u70B9\u4E0B\u65B9\u94FE\u63A5\u76F4\u8FBE\u63A7\u5236\u53F0\u67E5\u770B"
};

// src/locales/en.json
var en_default = {
  "provider.title": "Gemini Enterprise Agent Platform",
  "provider.description": "Google Cloud sign-in, project setup, preset regions with optional 429 failover, and native Gemini image, audio, video, and document inputs.",
  "tier.default.label": "Upstream default",
  "tier.minimal.label": "Minimal \xB7 MINIMAL",
  "tier.low.label": "Low \xB7 LOW",
  "tier.medium.label": "Medium \xB7 MEDIUM",
  "tier.high.label": "High \xB7 HIGH",
  "tier.xhigh.label": "Extra high \xB7 XHIGH",
  "tier.xhigh.note": "Supported models only; see Model capabilities & pricing for available levels.",
  "serviceTier.standard.label": "Standard PayGo",
  "serviceTier.standard.note": "Default shared pool; global endpoint uses 30-day spend-based Usage Tiers.",
  "serviceTier.priority.label": "Priority PayGo (1.8x)",
  "serviceTier.priority.note": "Supported on global / us / eu only; sends the Priority header (~1.8x public price), and bills at standard rate if downgraded to ON_DEMAND.",
  "config.project.title": "Project ID",
  "config.location.title": "Location",
  "config.location.desc": "Choose a preset Google Cloud Agent Platform region without manual entry.",
  "config.failover.title": "Auto-failover region on HTTP 429",
  "config.failover.desc": "Prefer healthy regions. Without fast backup, try other regions within the retry budget after a local retry.",
  "config.escalatePriorityOn429.title": "Try Priority PayGo once on 429",
  "config.escalatePriorityOn429.desc": "Without fast backup, replace the last Standard retry with Priority (~1.8x, or Standard rates if downgraded).",
  "config.fallbackModelOn429.title": "Switch quickly to a backup model on 429",
  "config.fallbackModelOn429.desc": "After the first 429, wait briefly and retry at most once. Use a compatible backup if throttled again or while the primary cools down.",
  "config.fallbackModel.title": "429 fallback model ID",
  "config.fallbackModel.desc": "Defaults to gemini-3.8-flash when empty; enter a bare gemini-... model ID.",
  "availability.noProject": "Select a project in the Google account & project panel.",
  "availability.renameDraft": "The host uses draft for new connections. Rename this connection before use.",
  "ui.auth.draft": "Save this connection to keep your sign-in. Unsaved credentials stay in memory and expire after 30 minutes of inactivity or a restart.",
  "panel.google.title": "Google account, project & region",
  "panel.modelStudio.title": "Model capabilities & pricing",
  "panel.modelStudio.desc": "Choose which attachments to send and see public rates for this region and service tier.",
  "panel.model.title": "Model, generation & inputs",
  "panel.model.desc": "Load and select a model, choose reasoning depth, service tier, and native multimodal inputs.",
  "panel.inputs.title": "Native model inputs",
  "panel.pricing.title": "Model pricing",
  "panel.customPricing.title": "Custom pricing",
  "panel.balance.title": "Usage monitoring, billing and credits",
  "ui.createConnectionFirst": "Create a Gemini Enterprise connection first.",
  "ui.auth.title": "Google account",
  "ui.auth.desc": "Your email identifies the account. Cloud access lets you create projects, link billing, enable APIs, run models and check usage. By default, Cortico Cloud Bridge relays authorization codes and refresh tokens. Messages and attachments go directly to Google. Credentials are encrypted locally or kept in memory if secure storage is unavailable.",
  "ui.auth.encrypted": "Local credentials are encrypted.",
  "ui.auth.memory": "System credential storage is unavailable. Credentials are in memory only. Sign in or import again after restarting.",
  "ui.auth.locked": "Local credentials could not be verified or decrypted. Files were preserved. Unlock the system store or restore the original key and restart.",
  "ui.auth.migration": "Migration is incomplete. Older files may still contain plaintext. Unlock the system store or configure a separate key and restart.",
  "ui.auth.revoke": "Revoke Google access",
  "ui.auth.revokeBody": "This sends a revocation request directly to Google and signs you out here. Other devices and clients using this account and OAuth project may also be disconnected. To sign out here only, cancel and choose Sign out locally.",
  "ui.auth.revoked": "Google accepted the revocation request. Signed out locally.",
  "ui.auth.revokeFailed": "Could not complete revocation and local cleanup. Check your Google Account connections and local sign-in status before retrying.",
  "ui.auth.privacy": "Privacy Policy",
  "ui.auth.signIn": "Sign in with Google",
  "ui.auth.reopenAuth": "Reopen authorization page",
  "ui.auth.signOut": "Sign out locally",
  "ui.auth.cancel": "Cancel sign-in",
  "ui.auth.openLink": "Open Google authorization",
  "ui.auth.statusSignedIn": "Signed in",
  "ui.auth.statusPending": "Pending\u2026",
  "ui.auth.statusSignedOut": "Signed out",
  "ui.auth.customOAuthChip": "Custom OAuth",
  "ui.auth.completeInBrowser": "Complete authorization in your browser. If no page opens, select \u201COpen Google authorization\u201D.",
  "ui.auth.cannotOpenBrowser": "The browser could not be opened automatically. Select \u201COpen Google authorization\u201D.",
  "ui.auth.signedOutCleared": "Signed out locally. Check the saved project and model when you sign in again.",
  "ui.auth.cancelled": "Sign-in cancelled.",
  "ui.auth.customSummary": "Custom OAuth desktop client",
  "ui.auth.customDesc": "Import only trusted desktop client JSON. Codes and refresh tokens go to its HTTPS token endpoint, or to Google if omitted. Switching clients signs you out locally without revoking the previous grant.",
  "ui.auth.pasteJsonRequired": "Paste a Google Desktop OAuth client JSON first.",
  "ui.auth.importJson": "Import JSON",
  "ui.auth.resetDefault": "Use built-in default",
  "ui.auth.importedCustom": "Imported custom OAuth client and cleared previous session. Sign in with Google again.",
  "ui.auth.restoredDefault": "Restored built-in Cortico Cloud Bridge client and cleared previous session. Sign in again.",
  "ui.project.title": "Google Cloud project",
  "ui.project.desc": "Load and select an active project under your Google account, or create a dedicated project.",
  "ui.project.none": "No project",
  "ui.project.existingField": "Existing project",
  "ui.project.idField": "Project ID",
  "ui.project.idPlaceholder": "Select or enter a project ID",
  "ui.project.loadPlaceholder": "Click \u201CLoad projects\u201D to list existing projects",
  "ui.project.chooseProject": "Choose project",
  "ui.project.loadBtn": "Load projects",
  "ui.project.useBtn": "Use this project",
  "ui.project.checkBtn": "Check project",
  "ui.project.consoleLink": "Cloud Console",
  "ui.project.selectedMsg": "Selected project: {project}",
  "ui.project.usingMsg": "Using project: {project} ({location})",
  "ui.project.noneFound": "No active projects found. If this is your first time using Google Cloud, accept the Terms of Service in Google Cloud Console or create a new project below.",
  "ui.project.loadedCount": "Loaded {count} active project(s).",
  "ui.project.loadedAutoSelected": "Loaded 1 project and selected it: {project}",
  "ui.project.loadedChoose": "Loaded {count} active project(s). Choose one from the list.",
  "ui.project.checkResult": "Billing: {billing}; Agent Platform API: {api}",
  "ui.project.stateEnabled": "enabled",
  "ui.project.stateDisabled": "disabled",
  "ui.project.createSummary": "Create Google Cloud project",
  "ui.project.createDesc": "Project ID must be globally unique (6\u201330 lowercase letters, digits, or hyphens).",
  "ui.project.createIdField": "Project ID",
  "ui.project.createNameField": "Project name",
  "ui.project.createParentField": "Parent resource (optional)",
  "ui.project.createParentPlaceholder": "Optional: organizations/number or folders/number",
  "ui.project.createBtn": "Create project",
  "ui.project.createdMsg": "Created and selected project: {project}",
  "ui.routing.title": "Region routing & 429 failover",
  "ui.routing.desc": "Requests queue by project and model. After repeated 429s, the model cools down for 30\u2013120 seconds. The next request tests recovery once before gradually restoring speed.",
  "ui.routing.primaryField": "Primary region",
  "ui.routing.primaryDesc": "Choose from preset Google Cloud regions; global uses standard global pricing.",
  "ui.routing.locationChanged": "Region set to: {location}",
  "ui.routing.failoverOn": "429 failover on",
  "ui.routing.singleRegion": "Single region",
  "ui.routing.failoverToggle": "Auto-failover to another region on HTTP 429",
  "ui.routing.failoverToggleTitle": "Prefer healthy regions and switch within the retry budget",
  "ui.routing.failoverDesc": "Prefer healthy regions and keep a successful alternate for 3 minutes. Without fast backup, other regions can follow the local retry. Non-global regions cost ~10% more.",
  "ui.routing.supportedHint": "Official PayGo regions for this model: {locations}",
  "ui.routing.regionNotPaygoWarn": "Primary region {location} is outside the official PayGo list for {model} ({locations}); switching to global is recommended.",
  "ui.routing.usageTierLink": "Usage Tier",
  "ui.routing.escalatePriorityToggle": "Try Priority PayGo once on 429",
  "ui.routing.escalatePriorityToggleTitle": "Try Priority within the Standard retry budget unless fast backup takes precedence",
  "ui.routing.escalatePriorityDesc": "Replace the last Standard retry on global / us / eu with Priority (~1.8x, Standard rates if downgraded). Automatic escalation pauses for 5 minutes after failure or downgrade.",
  "ui.routing.prioritySkipped": "Fast backup takes precedence over automatic escalation. An explicitly selected Priority service tier still applies.",
  "ui.routing.fallbackModelToggle": "Switch quickly to a backup model on 429",
  "ui.routing.fallbackModelToggleTitle": "Retry the primary model at most once after a 429, then switch models",
  "ui.routing.fallbackModelDesc": "Wait briefly and retry at most once. If throttled again or cooling down, use the backup and its actual pricing. Incompatible attachments preserve the original error.",
  "ui.routing.sameModel": "The backup matches the primary model. Select another model to enable fast backup.",
  "ui.routing.fallbackModelField": "Backup model",
  "ui.routing.fallbackModelDefaultOption": "{model} (default)",
  "ui.routing.fallbackModelSaved": "Saved 429 fallback model: {model}",
  "ui.routing.customFallbacksSummary": "Customize fallback regions",
  "ui.routing.customFallbacksDesc": "Leave empty for global \u2192 us \u2192 eu, skipping known unsupported backup locations.",
  "ui.routing.resetFallbacks": "Reset to default fallbacks",
  "ui.routing.resetFallbacksDone": "Restored default fallback regions.",
  "ui.routing.routeCustom": "Route (custom):",
  "ui.routing.routeDefault": "Route (default):",
  "ui.routing.primarySuffix": "primary",
  "ui.setup.title": "Billing, API setup & test",
  "ui.setup.desc": "Link a billing account, enable Agent Platform API, and run a connectivity probe.",
  "ui.setup.billingLink": "Cloud Billing",
  "ui.setup.billingField": "Billing account",
  "ui.setup.keepCurrentBilling": "Keep current billing account",
  "ui.setup.loadBillingBtn": "Load billing accounts",
  "ui.setup.noBillingFound": "No open billing account. Complete initial billing setup in Google Cloud.",
  "ui.setup.loadedBillingCount": "Loaded {count} open billing account(s).",
  "ui.setup.enableBtn": "Configure billing and enable Agent Platform API",
  "ui.setup.selectProjectFirst": "Select or enter a project ID first.",
  "ui.setup.confirmTitle": "Enable Gemini Enterprise Agent Platform API",
  "ui.setup.confirmBodyWithAccount": "Enable Gemini Enterprise Agent Platform API for {project} using {billing}? Subsequent model requests incur Google Cloud charges.",
  "ui.setup.confirmBodyExisting": "Enable Gemini Enterprise Agent Platform API for {project} using its current billing account? Subsequent model requests incur Google Cloud charges.",
  "ui.setup.projectReady": "Project {project} is ready.",
  "ui.setup.testBtn": "Test selected model",
  "ui.setup.testOk": "Connected",
  "ui.setup.testFailed": "Test failed",
  "ui.setup.testRunning": "Testing {model}\u2026",
  "ui.setup.testElapsed": "Elapsed: {elapsed} s",
  "ui.setup.testRequested": "Requested model",
  "ui.setup.testReturned": "Returned version",
  "ui.setup.testVersion": "Google returned the model ID with a version suffix.",
  "ui.setup.testMismatch": "The returned version differs from the requested model. Google may have resolved an alias or routed the request to another model.",
  "ui.setup.testMissing": "Not reported by Google",
  "ui.setup.testTokens": "Token usage",
  "ui.setup.testInput": "Input {count}",
  "ui.setup.testCached": "Cached input {count}",
  "ui.setup.testOutput": "Answer {count}",
  "ui.setup.testThoughts": "Thinking {count}",
  "ui.setup.testTotal": "Total {count}",
  "ui.setup.diagnoseBtn": "Diagnose 429 routing",
  "ui.setup.diagnoseRunning": "Probing region availability and HTTP 429 status\u2026",
  "ui.setup.diagnoseDone": "Diagnosis complete: {model} ({count} probe(s)).",
  "ui.setup.diagHeader": "429 routing diagnosis",
  "ui.setup.diagControlTag": "Control",
  "ui.setup.diagTierLabel": "tier {tier}",
  "ui.setup.diagHintControlHealthy": "The selected model returned 429 on global / us / eu while gemini-3.8-flash succeeded. Consider fast backup. Read the actual Usage Tier under Usage monitoring.",
  "ui.setup.diagHintPriorityDowngraded": "Priority was requested but Google reported Standard (ON_DEMAND). Estimates use Standard rates.",
  "ui.setup.diagHintSingleRegionUnsupported": "The configured primary region returned 404 while global / us / eu succeeded; switch the primary region to global.",
  "ui.setup.diagHintGlobalHealthy": "The global endpoint responded normally; keeping global provides the largest capacity pool and standard global pricing.",
  "ui.setup.diagHintFallbackHealthy": "The primary region is throttled while fallback multi-region endpoints (us / eu) succeeded; enable 429 cross-region failover above.",
  "ui.setup.diagHintAllThrottled": "All probed regions returned HTTP 429. Retry later or compare throughput with limits under Usage monitoring. A 429 alone does not identify the cause.",
  "ui.inputs.noModel": "No model selected",
  "ui.inputs.kindImage": "Images",
  "ui.inputs.kindAudio": "Audio",
  "ui.inputs.kindVideo": "Video",
  "ui.inputs.kindFile": "Documents",
  "ui.inputs.officialSpec": "Official spec",
  "ui.inputs.helium": "Helium is limited to verified enterprise customers in select regions. Access depends on your project. Use global or us.",
  "ui.inputs.priceTable": "Google lists image, audio and video inputs in its price table. File formats use the compatibility list and may be rejected.",
  "ui.inputs.unverified": "This ID is not recognized as a general chat model. Native attachments are unavailable.",
  "ui.inputs.compatible": "Compatibility mode",
  "ui.inputs.compatibleNote": "This model has no verified format list yet. Google may reject some common formats.",
  "ui.inputs.catalog": "Model catalog",
  "ui.inputs.catalogNote": "Input categories come from Google\u2019s catalog. Individual formats use the compatibility list.",
  "ui.inputs.formatsSummary": "Attachment formats ({count})",
  "ui.inputs.formatsNone": "No attachment formats",
  "ui.inputs.noMimes": "No verified MIME types for this model.",
  "ui.inputs.reasoningLevels": "Reasoning levels:",
  "ui.inputs.defaultTag": "default",
  "ui.inputs.noReasoningLevels": "No verified reasoning levels for this model. Select \u201CUpstream default\u201D.",
  "ui.model.fetchBtn": "Load models",
  "ui.model.fetching": "Fetching available models from Model Garden\u2026",
  "ui.model.fetchedCount": "Loaded {count} available model(s).",
  "ui.model.choosePlaceholder": "Select a model (or load list first)",
  "ui.model.manualSummary": "Enter another model ID manually",
  "ui.model.manualDesc": "Enter any official Gemini model ID not listed in Model Garden (e.g. gemini-4-neon).",
  "ui.model.manualPlaceholder": "gemini-...",
  "ui.model.manualApplyBtn": "Use model ID",
  "ui.model.selectedMsg": "Selected model: {model}",
  "ui.model.reasoningField": "Reasoning depth",
  "ui.model.serviceTierField": "Service tier",
  "ui.model.serviceTierDefault": "Standard PayGo (1.0x default)",
  "ui.model.serviceTierPriority": "Priority PayGo (1.8x priority)",
  "ui.model.inputsHeading": "Native multimodal inputs",
  "ui.model.advancedSummary": "Advanced generation parameters",
  "ui.model.advancedCustomBadge": "Customized",
  "ui.model.advancedDesc": "Leave empty to use model and upstream defaults; not required for normal use.",
  "ui.model.temperatureField": "Temperature",
  "ui.model.temperaturePlaceholder": "Upstream default",
  "ui.model.temperatureIgnored": "This Gemini 4 model uses fixed upstream sampling; custom temperature is ignored.",
  "ui.model.maxTokensField": "Max output tokens",
  "ui.model.maxTokensPlaceholder": "Default 8192 (max {max})",
  "ui.model.maxTokensPlaceholderPlain": "Default 8192",
  "ui.model.contextWindowField": "Context window",
  "ui.model.contextWindowPlaceholder": "Auto {window}",
  "ui.model.contextWindowPlaceholderPlain": "Uses model declaration",
  "ui.model.resetAdvancedBtn": "Reset defaults",
  "ui.model.advancedSaved": "Updated advanced generation parameters.",
  "ui.model.advancedReset": "Cleared custom advanced parameters and restored defaults.",
  "ui.pricing.selectModel": "Select a model to view pricing",
  "ui.pricing.note": "See your Google Cloud invoice for final charges and credits.",
  "ui.pricing.refreshBtn": "Refresh prices",
  "ui.pricing.refreshing": "Fetching latest public rates from Google Cloud\u2026",
  "ui.pricing.refreshedOk": "Updated this model\u2019s rates ({count} models in the price list).",
  "ui.pricing.refreshMissing": "Synced {count} models. No matching rates for this model and tier.",
  "ui.pricing.refreshFallback": "Price refresh failed ({error}). Only previously available data is shown.",
  "ui.pricing.originLive": "Google price list",
  "ui.pricing.originSnapshot": "Built-in snapshot",
  "ui.pricing.multiplierPill": "Effective \xD7{factor}",
  "ui.pricing.globalStandard": "global \xB7 1.0x",
  "ui.pricing.regionalRate": "{location} \xB7 \xD7{factor}",
  "ui.pricing.tierStandard": "Standard \xB7 1.0x",
  "ui.pricing.tierPriority": "Priority \xB7 \xD7{factor}",
  "ui.pricing.strategyRegional": "429 regional estimate",
  "ui.pricing.strategyPriority": "429 Priority rescue",
  "ui.pricing.strategyFallback": "On 429 backup model ({model})",
  "ui.pricing.strategyRateFmt": "In ${input} \xB7 Out ${output} \xB7 Cache ${cachedInput}",
  "ui.pricing.unitPerMillion": "USD / 1M tokens",
  "ui.pricing.rateInput": "Input",
  "ui.pricing.rateOutput": "Output \xB7 incl. reasoning",
  "ui.pricing.rateCache": "Cache read",
  "ui.pricing.noPublicWithCustom": "No verified public price for this model/location. Estimates use this connection\u2019s custom pricing.",
  "ui.pricing.noPublicPrice": "No verified price for this model/location. Tokens are recorded without treating an unknown price as zero.",
  "ui.pricing.promo": "Credit promotion through {endsAt}: effective input ${input}, output ${output}, cache read ${cachedInput} / 1M tokens. Usage estimates use public pre-credit rates.",
  "ui.pricing.customOverride": "Custom pricing is configured for this connection and overrides public estimates for the same cost basis.",
  "ui.pricing.officialLink": "Google public pricing",
  "ui.pricing.checkedAt": "Checked {date}",
  "ui.pricing.readError": "Could not read pricing",
  "ui.monitor.title": "Google Cloud usage monitoring",
  "ui.monitor.desc": "All regions for the selected project and model. Metrics can lag by several minutes. Identical queries are cached for 1 minute.",
  "ui.monitor.consentTitle": "Allow Google Cloud usage monitoring?",
  "ui.monitor.consentBody": "To show limits, throughput and request counts for the selected project and model, the extension queries Google Cloud Monitoring directly. Results are reused in memory for one minute. Consent lasts for this session. Cancel to keep chatting without monitoring. See the Privacy Policy in Google account settings.",
  "ui.monitor.interval": "Time range",
  "ui.monitor.hours": "Last {hours} h",
  "ui.monitor.read": "Read metrics",
  "ui.monitor.reading": "Reading metrics\u2026",
  "ui.monitor.noModel": "Select a model under Model and generation first.",
  "ui.monitor.empty": "No samples",
  "ui.monitor.window": "Range: {start} to {end} (local time)",
  "ui.monitor.limits": "PayGo limits",
  "ui.monitor.standard": "Standard limit",
  "ui.monitor.priority": "Priority limit",
  "ui.monitor.throughput": "Weighted throughput",
  "ui.monitor.latest": "Latest sampled minute",
  "ui.monitor.peak": "Peak per minute",
  "ui.monitor.ratio": "Standard peaked at {peak} TPM, about {ratio} of the latest Standard limit. The limit does not guarantee availability.",
  "ui.monitor.requests": "Requests",
  "ui.monitor.throttled": "HTTP 429 / all requests",
  "ui.monitor.downgraded": "Priority downgrades",
  "ui.monitor.down429": "{count} returned HTTP 429",
  "ui.monitor.limitHint": "Limits use the latest sample in 24 hours. TPM means weighted tokens per minute, as reported by Google.",
  "ui.monitor.permission": "Check the project's Monitoring Viewer role and Service Usage permissions.",
  "ui.monitor.disabled": "Cloud Monitoring API is disabled for this project.",
  "ui.monitor.auth": "Google authorization expired. Sign in again.",
  "ui.monitor.partial": "Google returned incomplete data. Affected totals are hidden.",
  "ui.monitor.throttledApi": "Monitoring queries are rate limited. Try again later.",
  "ui.monitor.unavailable": "Monitoring request failed or timed out. Try again later.",
  "ui.balance.title": "Billing account & credits",
  "ui.balance.desc": "Read project billing metadata on demand and jump directly to official billing pages.",
  "ui.balance.notQueried": "Not queried",
  "ui.balance.readBtn": "Read billing status",
  "ui.balance.remainingLabel": "Remaining credits",
  "ui.balance.notExposed": "Not exposed by public API",
  "ui.balance.billingStatusLabel": "Billing status",
  "ui.balance.clickToRead": "Click \u201CRead billing status\u201D",
  "ui.balance.creditsLink": "View remaining credits",
  "ui.balance.reportsLink": "View cost & credit reports",
  "ui.balance.budgetsLink": "Budgets & alerts",
  "ui.balance.usageTierLink": "View Usage Tier",
  "ui.balance.hint": "Google Cloud Billing REST API v1 exposes account metadata and currency only\u2014not live credit balances. Open the official console links above to inspect remaining credits, or view estimated spend on the host Usage page.",
  "ui.balance.pillSignedOut": "Signed out",
  "ui.balance.pillNoProject": "No project",
  "ui.balance.pillEnabled": "Billing enabled",
  "ui.balance.pillDisabled": "Billing disabled",
  "ui.balance.statusLabel": "Status",
  "ui.balance.signInFirst": "Sign in to Google above first.",
  "ui.balance.selectProjectFirst": "Select a Google Cloud project above first.",
  "ui.balance.projectLabel": "Project",
  "ui.balance.accountLabel": "Billing account",
  "ui.balance.accountNone": "None",
  "ui.balance.currencyLabel": "Currency / status",
  "ui.balance.accountOpen": "Open",
  "ui.balance.accountClosed": "Closed",
  "ui.balance.accountUnknown": "Unknown",
  "ui.balance.unavailableApi": "Unavailable via API",
  "ui.balance.useLinksBelow": "Use the console links below"
};

// src/webui/i18n.ts
var PLACEHOLDER_RE = /\{([A-Za-z0-9_.-]+)\}/g;
function pickLang(language, table) {
  return language === "zh" || language === "zh-Hant" ? table.zh : table.en;
}
function formatClientMessage(template, vars) {
  if (!vars) return template;
  return template.replace(PLACEHOLDER_RE, (raw, name) => {
    if (!Object.prototype.hasOwnProperty.call(vars, name)) return raw;
    const val = vars[name];
    return val === void 0 || val === null ? raw : String(val);
  });
}
function createClientI18n(language) {
  const base = { ...pickLang(language, { zh: zh_default, en: en_default }) };
  let merged = base;
  return {
    isZh: language === "zh" || language === "zh-Hant",
    applyOverlay(overlay) {
      if (!overlay) {
        merged = base;
        return;
      }
      merged = { ...base, ...overlay };
    },
    t(key, vars) {
      return formatClientMessage(merged[key] ?? base[key] ?? key, vars);
    }
  };
}

// src/webui/session-bus.ts
var clearedListeners = /* @__PURE__ */ new Set();
var changedListeners = /* @__PURE__ */ new Set();
function emitSessionCleared(instanceName) {
  for (const listener of clearedListeners) listener(instanceName);
}
function onSessionCleared(listener) {
  clearedListeners.add(listener);
  return {
    dispose() {
      clearedListeners.delete(listener);
    }
  };
}
function emitEntryChanged(instanceName) {
  for (const listener of changedListeners) listener(instanceName);
}
function onEntryChanged(listener) {
  changedListeners.add(listener);
  return {
    dispose() {
      changedListeners.delete(listener);
    }
  };
}

// src/webui/icons-data.ts
var PHOSPHOR_ICONS = {
  "arrow-up-right": [["M192,64V168L88,64Z", "0.2"], ["M192,56H88a8,8,0,0,0-5.66,13.66L128.69,116,58.34,186.34a8,8,0,0,0,11.32,11.32L140,127.31l46.34,46.35A8,8,0,0,0,200,168V64A8,8,0,0,0,192,56Zm-8,92.69-38.34-38.34h0L107.31,72H184Z"]],
  "caret-right": [["M176,128,96,208V48Z", "0.2"], ["M181.66,122.34l-80-80A8,8,0,0,0,88,48V208a8,8,0,0,0,13.66,5.66l80-80A8,8,0,0,0,181.66,122.34ZM104,188.69V67.31L164.69,128Z"]],
  "check-circle": [["M224,128a96,96,0,1,1-96-96A96,96,0,0,1,224,128Z", "0.2"], ["M173.66,98.34a8,8,0,0,1,0,11.32l-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35A8,8,0,0,1,173.66,98.34ZM232,128A104,104,0,1,1,128,24,104.11,104.11,0,0,1,232,128Zm-16,0a88,88,0,1,0-88,88A88.1,88.1,0,0,0,216,128Z"]],
  "warning": [["M215.46,216H40.54C27.92,216,20,202.79,26.13,192.09L113.59,40.22c6.3-11,22.52-11,28.82,0l87.46,151.87C236,202.79,228.08,216,215.46,216Z", "0.2"], ["M236.8,188.09,149.35,36.22h0a24.76,24.76,0,0,0-42.7,0L19.2,188.09a23.51,23.51,0,0,0,0,23.72A24.35,24.35,0,0,0,40.55,224h174.9a24.35,24.35,0,0,0,21.33-12.19A23.51,23.51,0,0,0,236.8,188.09ZM222.93,203.8a8.5,8.5,0,0,1-7.48,4.2H40.55a8.5,8.5,0,0,1-7.48-4.2,7.59,7.59,0,0,1,0-7.72L120.52,44.21a8.75,8.75,0,0,1,15,0l87.45,151.87A7.59,7.59,0,0,1,222.93,203.8ZM120,144V104a8,8,0,0,1,16,0v40a8,8,0,0,1-16,0Zm20,36a12,12,0,1,1-12-12A12,12,0,0,1,140,180Z"]],
  "x-circle": [["M224,128a96,96,0,1,1-96-96A96,96,0,0,1,224,128Z", "0.2"], ["M165.66,101.66,139.31,128l26.35,26.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32ZM232,128A104,104,0,1,1,128,24,104.11,104.11,0,0,1,232,128Zm-16,0a88,88,0,1,0-88,88A88.1,88.1,0,0,0,216,128Z"]]
};

// src/webui/icons.ts
var SVG_NS = "http://www.w3.org/2000/svg";
function renderPathsSvg(doc, paths, size = 18, className = "") {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 256 256");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "currentColor");
  svg.setAttribute("aria-hidden", "true");
  svg.style.flexShrink = "0";
  if (className) svg.setAttribute("class", className);
  for (const entry of paths) {
    const path = doc.createElementNS(SVG_NS, "path");
    path.setAttribute("d", entry[0]);
    if (entry.length > 1 && entry[1]) path.setAttribute("opacity", entry[1]);
    svg.appendChild(path);
  }
  return svg;
}
function svgIcon(doc, id, size = 18, className = "") {
  return renderPathsSvg(doc, PHOSPHOR_ICONS[id], size, className);
}

// src/webui/ui-kit.ts
function makePill(ui, text, tone = "plain", opts) {
  const hasIcon = Boolean(opts?.icon);
  const cls = `un-geap-pill${opts?.mono ? " mono" : ""}${opts?.noDot || hasIcon ? " no-dot" : ""}`;
  const el = ui.h("span", cls);
  el.dataset.tone = tone;
  if (opts?.icon) {
    el.append(svgIcon(document, opts.icon, 13, "un-geap-icon"));
  }
  el.append(document.createTextNode(text));
  return el;
}
function makeExtLink(ui, label, href) {
  const link = ui.h("a", "un-geap-link");
  if (href) link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.append(document.createTextNode(label), svgIcon(document, "arrow-up-right", 13, "un-geap-icon"));
  return link;
}
function makeKvItem(ui, label, value, opts) {
  const item = ui.h("div", "un-geap-kv-item");
  const valCls = `un-geap-kv-value${opts?.mono ? " mono" : ""}${opts?.muted ? " muted" : ""}`;
  item.append(ui.h("div", "un-geap-kv-label", label), ui.h("div", valCls, value));
  if (opts?.sub) item.append(ui.h("div", "un-geap-kv-sub", opts.sub));
  return item;
}
function makeFold(ui, label) {
  const el = ui.h("details", "un-geap-fold");
  const summary = ui.h("summary", "un-geap-fold-summary");
  const caret = svgIcon(document, "caret-right", 13, "un-geap-icon un-geap-fold-caret");
  const labelEl = ui.h("span", "un-geap-fold-label", label);
  const badgeWrap = ui.h("span", "un-geap-fold-tail");
  summary.append(caret, labelEl, badgeWrap);
  el.append(summary);
  return { el, summary, labelEl, badgeWrap };
}

// src/webui/model-studio-panel.ts
var LIVE_STALE_MS = 24 * 60 * 60 * 1e3;
function studioIcon(kind) {
  const paths = {
    image: "M5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18V6Q3 4 5 4ZM3 16L9 10L15 16L18 13L21 16M16 8h.5",
    audio: "M3 10V14M7.5 6V18M12 3V21M16.5 8V16M21 10V14",
    video: "M5 5H14Q16 5 16 7V17Q16 19 14 19H5Q3 19 3 17V7Q3 5 5 5ZM16 10L22 6V18L16 14",
    file: "M6 3H14L19 8V21H5V3ZM13 3V9H19M9 13H15M9 17H13",
    star: "M10 3Q11 12 19 13Q11 14 10 22Q9 14 2 13Q9 12 10 3ZM19 2V8M16 5H22"
  };
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "un-geap-studio-icon");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", paths[kind]);
  svg.append(path);
  return svg;
}
var modelStudioPanel = {
  async mount(ctx) {
    const { ui, root, signal } = ctx;
    const i18n = createClientI18n(ctx.language);
    const name = ctx.scope.instance;
    if (!name) return;
    root.classList.add("un-geap-root");
    const card = ui.h("section", "un-geap-card is-ticket un-geap-studio");
    const head = ui.h("div", "un-geap-card-head un-geap-studio-head");
    const modelChipWrap = ui.h("div", "un-geap-studio-title");
    const specSourceWrap = ui.h("div", "un-geap-badges");
    const modeNote = ui.h("p", "un-geap-desc");
    head.append(modelChipWrap, specSourceWrap);
    const switches = ui.h("div", "un-geap-switch-grid");
    switches.setAttribute("role", "group");
    const thinking = ui.h("div", "un-geap-tiers-row");
    const formatsFold = makeFold(ui, i18n.t("ui.inputs.formatsNone"));
    const formatList = ui.h("div", "un-geap-mime-list");
    formatsFold.el.append(formatList);
    const divider = ui.h("hr", "un-geap-divider");
    const priceHead = ui.h("div", "un-geap-card-head");
    const priceHeadMain = ui.h("div", "un-geap-head-main");
    const priceTitle = ui.h("div", "un-geap-subhead-title", i18n.t("panel.pricing.title"));
    const priceNote = ui.h("p", "un-geap-desc", i18n.t("ui.pricing.note"));
    priceHeadMain.append(priceTitle);
    const priceHeadRight = ui.h("div", "un-geap-badges");
    const priceBadges = ui.h("div", "un-geap-desc un-geap-tabular");
    priceHeadMain.append(priceBadges);
    const refreshPriceBtn = ui.button(i18n.t("ui.pricing.refreshBtn"), {
      size: "sm",
      onClick: () => {
        void refreshLivePricing(true);
      }
    });
    priceHeadRight.append(refreshPriceBtn);
    priceHead.append(priceHeadMain, priceHeadRight);
    const rates = ui.h("div", "un-geap-price-grid");
    const priceMissing = ui.h("p", "un-geap-desc un-geap-no-price");
    const refreshStatus = ui.h("div", "un-geap-desc");
    refreshStatus.setAttribute("role", "status");
    const strategyList = ui.h("div", "un-geap-strategy-list");
    strategyList.hidden = true;
    const promotion = ui.h("div", "un-geap-banner warn");
    const override = ui.h("div", "un-geap-banner info");
    const footer = ui.h("div", "un-geap-meta-footer");
    const priceSource = ui.h("div", "un-geap-badges");
    footer.append(priceSource, priceNote);
    const message = ui.msgline();
    message.setAttribute("role", "status");
    card.append(
      head,
      modeNote,
      switches,
      thinking,
      formatsFold.el,
      divider,
      priceHead,
      refreshStatus,
      priceMissing,
      rates,
      strategyList,
      promotion,
      override,
      footer
    );
    root.append(card, message);
    let hostImageSwitch = null;
    let hostModelInput = null;
    let syncingHostImage = false;
    let modelInputTimer;
    const boundHostNodes = /* @__PURE__ */ new WeakSet();
    signal.addEventListener("abort", () => {
      if (modelInputTimer !== void 0) {
        clearTimeout(modelInputTimer);
        modelInputTimer = void 0;
      }
    }, { once: true });
    function locateHostModelBody() {
      const flow = root.closest(".connection-flow");
      if (!flow) return null;
      const candidateSwitch = flow.querySelector('input.connection-switch[type="checkbox"]');
      return candidateSwitch?.closest(".foldbody") ?? null;
    }
    function syncHostImageToggle(enabled, notifyDraft) {
      if (!hostImageSwitch || hostImageSwitch.checked === enabled) return;
      syncingHostImage = true;
      try {
        hostImageSwitch.checked = enabled;
        if (notifyDraft) hostImageSwitch.dispatchEvent(new Event("change"));
      } finally {
        syncingHostImage = false;
      }
    }
    function enhanceHostModelBlock() {
      const modelBody = locateHostModelBody();
      if (!modelBody) return;
      const switchEl = modelBody.querySelector('input.connection-switch[type="checkbox"]');
      hostImageSwitch = switchEl;
      const toggleRow = switchEl?.closest("label");
      if (toggleRow && !toggleRow.hidden) {
        toggleRow.hidden = true;
      }
      const modelFieldRow = Array.from(modelBody.children).find(
        (el) => el.classList.contains("connection-field") && el.querySelector('input[type="text"]')
      );
      const fetchRow = Array.from(modelBody.children).find(
        (el) => el.classList.contains("rowbar") && el.classList.contains("connection-test")
      );
      if (modelFieldRow && fetchRow && modelBody.dataset.geapReordered !== "1") {
        modelBody.dataset.geapReordered = "1";
        modelFieldRow.before(fetchRow);
      }
      hostModelInput = modelFieldRow?.querySelector('input[type="text"]') ?? null;
      if (!modelBody.querySelector(".un-geap-host-advanced")) {
        const directChildren = Array.from(modelBody.children);
        const optionalNodes = [];
        let firstOptional = null;
        for (let i = 0; i < directChildren.length; i++) {
          const el = directChildren[i];
          const isNumericField = el.classList.contains("connection-field") && Boolean(el.querySelector('input[type="number"]'));
          if (isNumericField) {
            firstOptional ??= el;
            optionalNodes.push(el);
            const nextEl = directChildren[i + 1];
            if (nextEl && nextEl.classList.contains("msgline")) {
              optionalNodes.push(nextEl);
              i++;
            }
          }
        }
        if (firstOptional && optionalNodes.length > 0) {
          const wrap = ui.h("div", "un-geap-root un-geap-host-advanced");
          const advFold = makeFold(ui, i18n.t("ui.model.advancedSummary"));
          const advDesc = ui.h("p", "un-geap-desc", i18n.t("ui.model.advancedDesc"));
          advFold.el.append(advDesc);
          firstOptional.before(wrap);
          for (const node of optionalNodes) advFold.el.append(node);
          wrap.append(advFold.el);
          const numericInputs = optionalNodes.map((node) => node.querySelector('input[type="number"]')).filter((el) => Boolean(el));
          const updateCustomBadge = () => {
            const hasAny = numericInputs.some((input) => input.value.trim() !== "");
            advFold.badgeWrap.replaceChildren();
            if (hasAny) {
              advFold.badgeWrap.append(makePill(ui, i18n.t("ui.model.advancedCustomBadge"), "accent", { noDot: true }));
            }
          };
          for (const input of numericInputs) {
            input.addEventListener("input", updateCustomBadge, { signal });
            input.addEventListener("change", updateCustomBadge, { signal });
          }
          updateCustomBadge();
        }
      }
      const scheduleSync = (delayMs) => {
        if (signal.aborted) return;
        if (modelInputTimer !== void 0) {
          clearTimeout(modelInputTimer);
          modelInputTimer = void 0;
        }
        ++reqSeq;
        const fire = () => {
          if (signal.aborted) return;
          previous = "";
          emitEntryChanged(name);
        };
        if (delayMs <= 0) queueMicrotask(fire);
        else modelInputTimer = setTimeout(fire, delayMs);
      };
      if (hostModelInput && !boundHostNodes.has(hostModelInput)) {
        boundHostNodes.add(hostModelInput);
        hostModelInput.addEventListener("input", () => scheduleSync(180), { signal });
        hostModelInput.addEventListener("change", () => scheduleSync(0), { signal });
      }
      if (hostImageSwitch && !boundHostNodes.has(hostImageSwitch)) {
        boundHostNodes.add(hostImageSwitch);
        hostImageSwitch.addEventListener("change", () => {
          if (syncingHostImage || signal.aborted) return;
          scheduleSync(0);
        }, { signal });
      }
      for (const select of modelBody.querySelectorAll("select")) {
        if (boundHostNodes.has(select)) continue;
        boundHostNodes.add(select);
        select.addEventListener("change", () => scheduleSync(0), { signal });
      }
    }
    let busy = false;
    let reading = false;
    let pendingRead = false;
    let refreshingLive = false;
    let autoRefreshAttempted = false;
    let previous = "";
    let reqSeq = 0;
    let currentQuote = "";
    let focusKind = "";
    function paint(state) {
      i18n.applyOverlay(state.localeOverlay);
      enhanceHostModelBlock();
      const imageInput = state.inputs.find((item) => item.kind === "image");
      if (imageInput?.available) {
        syncHostImageToggle(imageInput.enabled, false);
      }
      modelChipWrap.replaceChildren(studioIcon("star"), ui.h("span", "", state.model || i18n.t("ui.inputs.noModel")));
      specSourceWrap.replaceChildren();
      modeNote.textContent = "";
      if (state.declaration) {
        const url2 = new URL(state.declaration.source);
        if (url2.origin === "https://docs.cloud.google.com") {
          specSourceWrap.append(makeExtLink(ui, i18n.t("ui.inputs.officialSpec"), url2.href));
        }
        specSourceWrap.append(ui.h("span", "un-geap-desc un-geap-tabular", state.declaration.checkedAt));
        if (state.model === "gemini-helium") modeNote.textContent = i18n.t("ui.inputs.helium");
      } else if (state.inputMode !== "unsupported") {
        const catalog = state.inputMode === "catalog";
        specSourceWrap.append(makePill(ui, i18n.t(catalog ? "ui.inputs.catalog" : "ui.inputs.compatible"), "accent"));
        modeNote.textContent = i18n.t(catalog ? "ui.inputs.catalogNote" : state.inputMode === "priceTable" ? "ui.inputs.priceTable" : "ui.inputs.compatibleNote");
      } else if (state.model) {
        modeNote.textContent = i18n.t("ui.inputs.unverified");
      }
      const focused = switches.querySelector(":focus")?.dataset.kind;
      switches.replaceChildren();
      switches.hidden = !state.model;
      switches.setAttribute("aria-label", i18n.t("ui.model.inputsHeading"));
      const labels = {
        image: i18n.t("ui.inputs.kindImage"),
        audio: i18n.t("ui.inputs.kindAudio"),
        video: i18n.t("ui.inputs.kindVideo"),
        file: i18n.t("ui.inputs.kindFile")
      };
      for (const input of state.inputs) {
        const tile = ui.h("div", "un-geap-switch-tile");
        tile.dataset.kind = input.kind;
        const toggle = ui.checkbox(labels[input.kind], {
          checked: input.enabled,
          disabled: !input.available,
          onChange: (enabled) => {
            if (busy) return;
            busy = true;
            ++reqSeq;
            focusKind = input.kind;
            previous = "";
            message.textContent = "";
            for (const field of switches.querySelectorAll("input")) field.disabled = true;
            if (input.kind === "image") {
              syncHostImageToggle(enabled, true);
            }
            void ctx.invoke("set-input", [{ name, model: state.model, kind: input.kind, enabled }]).then(async () => {
              if (signal.aborted) return;
              emitEntryChanged(name);
              await ctx.refresh();
            }).catch((error) => {
              if (!signal.aborted) {
                if (input.kind === "image") syncHostImageToggle(input.enabled, true);
                message.textContent = String(error);
                message.classList.add("bad");
              }
            }).finally(() => {
              busy = false;
              if (!signal.aborted) void show().catch(() => {
              });
            });
          }
        });
        toggle.input.dataset.kind = input.kind;
        toggle.input.setAttribute("role", "switch");
        toggle.el.prepend(studioIcon(input.kind));
        toggle.el.append(toggle.input);
        tile.append(toggle.el);
        switches.append(tile);
        if (input.kind === (focused ?? focusKind) && (focused || document.activeElement === document.body)) {
          toggle.input.focus({ preventScroll: true });
        }
      }
      focusKind = "";
      const allMimes = state.inputs.flatMap((input) => input.mimes);
      formatsFold.el.hidden = !allMimes.length;
      formatsFold.labelEl.textContent = allMimes.length ? i18n.t("ui.inputs.formatsSummary", { count: allMimes.length }) : i18n.t("ui.inputs.formatsNone");
      formatList.replaceChildren();
      for (const input of state.inputs) {
        if (!input.mimes.length) continue;
        const row = ui.h("div", "un-geap-format-row");
        row.append(ui.h("strong", "", labels[input.kind]), ui.h("span", "", input.mimes.join(" \xB7 ")));
        formatList.append(row);
      }
      thinking.replaceChildren();
      if (state.thinking?.levels.length) {
        thinking.append(ui.h("span", "", i18n.t("ui.inputs.reasoningLevels")));
        for (const level of state.thinking.levels) {
          const isDefault = state.thinking.defaultLevel === level;
          thinking.append(
            makePill(
              ui,
              isDefault ? `${level.toUpperCase()} \xB7 ${i18n.t("ui.inputs.defaultTag")}` : level.toUpperCase(),
              isDefault ? "accent" : "plain",
              { mono: true, noDot: !isDefault }
            )
          );
        }
      } else if (state.model) {
        thinking.append(ui.h("span", "un-geap-desc", i18n.t("ui.inputs.noReasoningLevels")));
      }
      const p = state.pricing;
      const quote = JSON.stringify([p.model, p.location, p.serviceTier]);
      if (quote !== currentQuote) refreshStatus.textContent = "";
      currentQuote = quote;
      priceTitle.textContent = i18n.t("panel.pricing.title");
      priceNote.textContent = i18n.t("ui.pricing.note");
      refreshPriceBtn.textContent = i18n.t("ui.pricing.refreshBtn");
      priceBadges.replaceChildren();
      if (p.status === "available") priceBadges.textContent = i18n.t("ui.pricing.unitPerMillion");
      if (p.model && p.status === "available" && p.multipliers) {
        const isGlobal = p.location === "global";
        const { region, serviceTier, combined } = p.multipliers;
        priceBadges.textContent = [
          isGlobal ? "global" : i18n.t("ui.pricing.regionalRate", { location: p.location, factor: region }),
          p.serviceTier === "priority" ? i18n.t("ui.pricing.tierPriority", { factor: serviceTier }) : "Standard",
          ...region !== 1 && serviceTier !== 1 ? [i18n.t("ui.pricing.multiplierPill", { factor: combined })] : [],
          i18n.t("ui.pricing.unitPerMillion")
        ].join("  /  ");
      }
      rates.replaceChildren();
      priceMissing.textContent = "";
      if (p.status === "available" && p.rates) {
        for (const [label, value] of [
          [i18n.t("ui.pricing.rateInput"), p.rates.input],
          [i18n.t("ui.pricing.rateOutput"), p.rates.output],
          [i18n.t("ui.pricing.rateCache"), p.rates.cachedInput]
        ]) {
          const column = ui.h("div", "un-geap-quote");
          column.append(ui.h("span", "un-geap-desc", label), ui.h("strong", "", `$${value}`));
          rates.append(column);
        }
      } else {
        priceMissing.textContent = i18n.t(!p.model ? "ui.pricing.selectModel" : p.customPricing ? "ui.pricing.noPublicWithCustom" : "ui.pricing.noPublicPrice");
      }
      strategyList.replaceChildren();
      const sRates = p.strategyRates;
      const appendStrategy = (label, r) => {
        const row = ui.h("div", "un-geap-strategy-row");
        row.append(
          ui.h("span", "", label),
          ui.h("span", "un-geap-strategy-rates", i18n.t("ui.pricing.strategyRateFmt", {
            input: r.input,
            output: r.output,
            cachedInput: r.cachedInput
          }))
        );
        strategyList.append(row);
      };
      if (sRates?.regionalFailover) {
        appendStrategy(i18n.t("ui.pricing.strategyRegional"), sRates.regionalFailover);
      }
      if (sRates?.priorityRescue) {
        appendStrategy(i18n.t("ui.pricing.strategyPriority"), sRates.priorityRescue);
      }
      if (sRates?.backupModel) {
        appendStrategy(i18n.t("ui.pricing.strategyFallback", { model: sRates.backupModel.model }), sRates.backupModel.rates);
      }
      strategyList.hidden = strategyList.childElementCount === 0;
      promotion.textContent = p.promotion ? i18n.t("ui.pricing.promo", {
        endsAt: p.promotion.endsAt,
        input: p.promotion.rates.input,
        output: p.promotion.rates.output,
        cachedInput: p.promotion.rates.cachedInput
      }) : "";
      override.textContent = p.customPricing ? i18n.t("ui.pricing.customOverride") : "";
      priceSource.replaceChildren();
      if (p.status === "available") {
        const origin = i18n.t(p.pricingOrigin === "live" ? "ui.pricing.originLive" : "ui.pricing.originSnapshot");
        priceSource.append(ui.h("span", "un-geap-desc un-geap-tabular", `${origin} \xB7 ${p.checkedAt}`));
      }
      const url = new URL(p.source);
      if (url.protocol === "https:" && ["cloud.google.com", "docs.cloud.google.com"].includes(url.hostname)) {
        priceSource.append(makeExtLink(ui, i18n.t("ui.pricing.officialLink"), url.href));
      }
    }
    async function refreshLivePricing(force) {
      if (refreshingLive || signal.aborted) return;
      refreshingLive = true;
      refreshPriceBtn.disabled = true;
      const quote = currentQuote;
      refreshStatus.classList.remove("bad");
      if (force) {
        refreshStatus.textContent = i18n.t("ui.pricing.refreshing");
      }
      try {
        const res = await ctx.invoke("refresh-pricing", [{ name, force }]);
        if (signal.aborted || currentQuote !== quote) return;
        if (res.refresh.error) {
          refreshStatus.textContent = i18n.t("ui.pricing.refreshFallback", { error: res.refresh.error });
          refreshStatus.classList.add("bad");
        } else if (force) {
          const matched = res.state.pricing.status === "available" && res.state.pricing.pricingOrigin === "live";
          refreshStatus.textContent = i18n.t(matched ? "ui.pricing.refreshedOk" : "ui.pricing.refreshMissing", { count: res.refresh.modelCount });
        }
      } catch (error) {
        if (!signal.aborted && currentQuote === quote) {
          refreshStatus.textContent = i18n.t("ui.pricing.refreshFallback", { error: String(error) });
          refreshStatus.classList.add("bad");
        }
      } finally {
        refreshingLive = false;
        if (!signal.aborted) {
          refreshPriceBtn.disabled = false;
          void show();
        }
      }
    }
    async function show() {
      if (signal.aborted) return;
      if (reading || busy) {
        pendingRead = true;
        return;
      }
      pendingRead = false;
      reading = true;
      const seq = ++reqSeq;
      try {
        const state = await ctx.invoke("studio-state", [{ name }]);
        if (signal.aborted || seq !== reqSeq) return;
        const snapshot = JSON.stringify(state);
        if (snapshot !== previous) {
          previous = snapshot;
          paint(state);
        } else {
          enhanceHostModelBlock();
        }
        const stale = !state.pricing.liveStatus?.active || !state.pricing.liveStatus.fetchedAt || Date.now() - state.pricing.liveStatus.fetchedAt >= LIVE_STALE_MS;
        if (!autoRefreshAttempted && stale) {
          autoRefreshAttempted = true;
          void refreshLivePricing(false);
        }
      } catch (error) {
        previous = "";
        if (!signal.aborted && seq === reqSeq) {
          message.textContent = String(error);
          message.classList.add("bad");
        }
      } finally {
        reading = false;
        if (pendingRead && !busy && !signal.aborted) void show();
      }
    }
    enhanceHostModelBlock();
    ctx.own(onSessionCleared((instance) => {
      if (instance === name) {
        previous = "";
        void show().catch(() => {
        });
      }
    }));
    ctx.own(onEntryChanged((instance) => {
      if (instance === name) {
        ++reqSeq;
        previous = "";
        void show().catch(() => {
        });
      }
    }));
    await show();
    ctx.interval(() => {
      if (!busy) void show().catch((error) => {
        if (!signal.aborted) message.textContent = String(error);
      });
    }, 2e3);
  }
};

// src/webui/monitoring-card.ts
var issueLabels = {
  disabled: "ui.monitor.disabled",
  permission: "ui.monitor.permission",
  auth: "ui.monitor.auth",
  throttled: "ui.monitor.throttledApi",
  partial: "ui.monitor.partial",
  unavailable: "ui.monitor.unavailable"
};
function monitoringCard(ctx, name) {
  const { ui, signal } = ctx;
  const i18n = createClientI18n(ctx.language);
  const { t } = i18n;
  const locale = i18n.isZh ? "zh-CN" : "en-US";
  const number = new Intl.NumberFormat(locale).format;
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format;
  const time = new Intl.DateTimeFormat(locale, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format;
  const card = ui.h("section", "un-geap-card is-ticket");
  const header = ui.h("div", "un-geap-card-head");
  const title = ui.h("div", "un-geap-card-title");
  const controls = ui.h("div", "un-geap-badges un-geap-monitor-actions");
  const hours = ui.select({
    value: "12",
    options: [1, 12, 24].map((n) => ({ value: String(n), label: t("ui.monitor.hours", { hours: n }) }))
  });
  const read = ui.button(t("ui.monitor.read"), { size: "sm", onClick: () => {
    void load();
  } });
  const desc = ui.h("p", "un-geap-desc");
  const result = ui.h("div", "un-geap-monitor-result");
  const notice = ui.msgline();
  notice.setAttribute("role", "status");
  result.setAttribute("aria-live", "polite");
  controls.append(hours, read);
  header.append(title, controls);
  card.append(header, desc, result, notice);
  let revision = 0;
  function reset() {
    title.textContent = t("ui.monitor.title");
    desc.textContent = t("ui.monitor.desc");
    read.textContent = t("ui.monitor.read");
    read.disabled = false;
    hours.setAttribute("aria-label", t("ui.monitor.interval"));
    for (const option of hours.options) option.text = t("ui.monitor.hours", { hours: option.value });
    result.replaceChildren();
    notice.textContent = "";
    notice.classList.remove("bad");
  }
  reset();
  const clear = () => {
    revision++;
    reset();
  };
  hours.addEventListener("change", clear, { signal });
  const invalidate = (instance) => {
    if (instance === name) clear();
  };
  ctx.own(onSessionCleared(invalidate));
  ctx.own(onEntryChanged(invalidate));
  function render(data) {
    const { limits: { standard, priority }, throughput, requests, issues } = data;
    const tier = standard && /^TIER_(\d+)_LIMIT$/.exec(standard.type)?.[1];
    const scope = ui.h("div", "un-geap-badges");
    scope.append(
      makePill(ui, `Usage Tier ${tier ?? "\u2014"}`, tier ? "accent" : "plain", { noDot: true }),
      ui.h("span", "un-geap-desc", `${data.project} / ${data.model}`)
    );
    result.append(scope, ui.h("p", "un-geap-desc", t("ui.monitor.window", { start: time(data.start), end: time(data.end) })));
    const grid = ui.h("div", "un-geap-kv-grid");
    const add = (key, value, sub) => {
      grid.append(makeKvItem(ui, t(key), value ?? t("ui.monitor.empty"), { muted: !value, sub }));
    };
    const limit = (key, row) => {
      if (!row) return add(key);
      const tpm = row.unit === "TPS" ? ` \u2248 ${number(row.value * 60)} TPM` : "";
      add(key, `${number(row.value)} ${row.unit}${tpm}`, `${row.type} \xB7 ${time(row.at)}`);
    };
    if (!issues.limits) {
      limit("ui.monitor.standard", standard);
      limit("ui.monitor.priority", priority);
    }
    if (!issues.throughput) {
      add("ui.monitor.latest", throughput ? `${number(throughput.last)} TPM` : void 0, throughput ? time(throughput.lastAt) : void 0);
      add("ui.monitor.peak", throughput ? `${number(throughput.peak)} TPM` : void 0, throughput ? time(throughput.peakAt) : void 0);
    }
    if (!issues.requests) {
      const rate = requests?.total ? ` \xB7 ${percent(requests.throttled / requests.total)}` : "";
      add(
        "ui.monitor.throttled",
        requests ? `${number(requests.throttled)} / ${number(requests.total)}${rate}` : void 0,
        requests ? time(requests.lastAt) : void 0
      );
      add(
        "ui.monitor.downgraded",
        requests ? number(requests.downgraded) : void 0,
        requests ? t("ui.monitor.down429", { count: number(requests.downgraded429) }) : void 0
      );
    }
    if (grid.childElementCount) result.append(grid);
    const peak = throughput?.standardPeak;
    if (standard?.unit === "TPS" && standard.value > 0 && peak != null) {
      result.append(ui.h("p", "un-geap-desc", t("ui.monitor.ratio", {
        peak: number(peak),
        ratio: percent(peak / (standard.value * 60))
      })));
    }
    if (standard || priority || throughput) result.append(ui.h("p", "un-geap-desc", t("ui.monitor.limitHint")));
    const problems = /* @__PURE__ */ new Map();
    for (const metric of ["limits", "throughput", "requests"]) {
      const issue = issues[metric];
      if (issue) problems.set(issue, [...problems.get(issue) ?? [], t(`ui.monitor.${metric}`)]);
    }
    notice.classList.toggle("bad", problems.size > 0);
    notice.textContent = [...problems].map(([issue, fields]) => `${fields.join(" / ")}: ${t(issueLabels[issue])}`).join(" ");
  }
  async function load() {
    if (signal.aborted || read.disabled) return;
    const current = ++revision;
    read.disabled = true;
    result.replaceChildren();
    notice.classList.remove("bad");
    notice.textContent = t("ui.monitor.reading");
    try {
      const query = { name, hours: Number(hours.value) };
      let reply = await ctx.invoke("monitoring-status", [query]);
      if (signal.aborted || current !== revision) return;
      if (reply.status === "consent-required") {
        notice.textContent = "";
        const consent = await ui.confirm({ title: t("ui.monitor.consentTitle"), body: t("ui.monitor.consentBody") });
        if (signal.aborted || current !== revision) return;
        if (!consent) {
          reset();
          return;
        }
        reply = await ctx.invoke("monitoring-status", [{ ...query, consent: reply.session }]);
      }
      if (signal.aborted || current !== revision) return;
      i18n.applyOverlay(reply.localeOverlay);
      reset();
      if (reply.status === "ready") render(reply.snapshot);
      else notice.textContent = t(reply.status === "consent-required" ? "ui.monitor.consentTitle" : reply.status === "signed-out" ? "ui.balance.signInFirst" : reply.status === "no-project" ? "ui.balance.selectProjectFirst" : "ui.monitor.noModel");
    } catch {
      if (signal.aborted || current !== revision) return;
      read.disabled = false;
      notice.classList.add("bad");
      notice.textContent = t("ui.monitor.unavailable");
    }
  }
  return card;
}

// src/webui/cost-panels.ts
var balancePanel = {
  async mount(ctx) {
    const { ui, root, signal } = ctx;
    const name = ctx.scope.instance;
    if (!name) return;
    const i18n = createClientI18n(ctx.language);
    root.classList.add("un-geap-root");
    const card = ui.h("section", "un-geap-card is-ticket");
    const head = ui.h("div", "un-geap-card-head");
    const headMain = ui.h("div", "un-geap-head-main");
    const title = ui.h("div", "un-geap-card-title", i18n.t("ui.balance.title"));
    const desc = ui.h("p", "un-geap-desc", i18n.t("ui.balance.desc"));
    headMain.append(title, desc);
    const headRight = ui.h("div", "un-geap-badges");
    const refresh = ui.button(i18n.t("ui.balance.readBtn"), {
      size: "sm",
      onClick: () => {
        void show();
      }
    });
    headRight.append(makePill(ui, i18n.t("ui.balance.notQueried"), "plain"), refresh);
    head.append(headMain, headRight);
    const divider = ui.h("hr", "un-geap-divider");
    const grid = ui.h("div", "un-geap-kv-grid");
    grid.append(
      makeKvItem(ui, i18n.t("ui.balance.remainingLabel"), i18n.t("ui.balance.notExposed"), { muted: true }),
      makeKvItem(ui, i18n.t("ui.balance.billingStatusLabel"), i18n.t("ui.balance.clickToRead"), { muted: true })
    );
    const links = ui.rowbar();
    const creditsLink = makeExtLink(ui, i18n.t("ui.balance.creditsLink"), "https://console.cloud.google.com/billing/credits");
    const reportsLink = makeExtLink(ui, i18n.t("ui.balance.reportsLink"), "https://console.cloud.google.com/billing/reports");
    const budgetsLink = makeExtLink(ui, i18n.t("ui.balance.budgetsLink"), "https://console.cloud.google.com/billing/budgets");
    const usageTierLink = makeExtLink(ui, i18n.t("ui.balance.usageTierLink"), "https://console.cloud.google.com/agent-platform/dashboard");
    links.append(creditsLink, reportsLink, budgetsLink, usageTierLink);
    const hint = ui.h("p", "un-geap-desc", i18n.t("ui.balance.hint"));
    const message = ui.msgline();
    card.append(head, divider, grid, links, hint);
    root.append(monitoringCard(ctx, name), card, message);
    let billingRevision = 0;
    function safeConsoleHref(value, fallback) {
      if (!value) return fallback;
      try {
        const parsed = new URL(value);
        if (parsed.origin === "https://console.cloud.google.com") return parsed.href;
      } catch {
      }
      return fallback;
    }
    function updateExtLinkLabel(link, label) {
      const first = link.firstChild;
      if (first && first.nodeType === Node.TEXT_NODE) first.textContent = label;
    }
    function resetView(signedOut) {
      billingRevision++;
      refresh.disabled = false;
      card.classList.remove("is-ready");
      creditsLink.href = "https://console.cloud.google.com/billing/credits";
      reportsLink.href = "https://console.cloud.google.com/billing/reports";
      budgetsLink.href = "https://console.cloud.google.com/billing/budgets";
      usageTierLink.href = "https://console.cloud.google.com/agent-platform/dashboard";
      headRight.replaceChildren(makePill(ui, i18n.t(signedOut ? "ui.balance.pillSignedOut" : "ui.balance.notQueried"), "plain"), refresh);
      grid.replaceChildren(
        makeKvItem(ui, i18n.t("ui.balance.statusLabel"), i18n.t(signedOut ? "ui.balance.signInFirst" : "ui.balance.clickToRead"), { muted: true })
      );
      message.textContent = "";
      message.classList.remove("bad");
    }
    ctx.own(onSessionCleared((instance) => {
      if (instance === name) resetView(true);
    }));
    ctx.own(onEntryChanged((instance) => {
      if (instance === name) resetView(false);
    }));
    async function show() {
      if (signal.aborted || refresh.disabled) return;
      const current = ++billingRevision;
      refresh.disabled = true;
      message.textContent = "";
      message.classList.remove("bad");
      try {
        const state = await ctx.invoke("billing-status", [{ name }]);
        if (signal.aborted || current !== billingRevision) return;
        i18n.applyOverlay(state.localeOverlay);
        title.textContent = i18n.t("ui.balance.title");
        desc.textContent = i18n.t("ui.balance.desc");
        refresh.textContent = i18n.t("ui.balance.readBtn");
        hint.textContent = i18n.t("ui.balance.hint");
        updateExtLinkLabel(creditsLink, i18n.t("ui.balance.creditsLink"));
        updateExtLinkLabel(reportsLink, i18n.t("ui.balance.reportsLink"));
        updateExtLinkLabel(budgetsLink, i18n.t("ui.balance.budgetsLink"));
        updateExtLinkLabel(usageTierLink, i18n.t("ui.balance.usageTierLink"));
        creditsLink.href = safeConsoleHref(state.creditsUrl, "https://console.cloud.google.com/billing/credits");
        reportsLink.href = safeConsoleHref(state.reportsUrl, "https://console.cloud.google.com/billing/reports");
        budgetsLink.href = safeConsoleHref(state.budgetsUrl, "https://console.cloud.google.com/billing/budgets");
        usageTierLink.href = safeConsoleHref(state.usageTierUrl, "https://console.cloud.google.com/agent-platform/dashboard");
        card.classList.toggle("is-ready", state.status === "unavailable" && state.billingEnabled === true);
        const nextPill = state.status === "signed-out" ? makePill(ui, i18n.t("ui.balance.pillSignedOut"), "plain") : state.status === "no-project" ? makePill(ui, i18n.t("ui.balance.pillNoProject"), "warn", { icon: "warning" }) : state.billingEnabled ? makePill(ui, i18n.t("ui.balance.pillEnabled"), "ok", { icon: "check-circle" }) : makePill(ui, i18n.t("ui.balance.pillDisabled"), "danger", { icon: "x-circle" });
        headRight.replaceChildren(nextPill, refresh);
        grid.replaceChildren();
        if (state.status === "signed-out") {
          grid.append(makeKvItem(ui, i18n.t("ui.balance.statusLabel"), i18n.t("ui.balance.signInFirst"), { muted: true }));
          return;
        }
        if (state.status === "no-project") {
          grid.append(makeKvItem(ui, i18n.t("ui.balance.statusLabel"), i18n.t("ui.balance.selectProjectFirst"), { muted: true }));
          return;
        }
        const accountTitle = state.billingAccountDisplayName || state.billingAccount || i18n.t("ui.balance.accountNone");
        const accountSub = state.billingAccountDisplayName && state.billingAccount ? state.billingAccount : void 0;
        const openSuffix = state.billingAccountOpen === true ? i18n.t("ui.balance.accountOpen") : state.billingAccountOpen === false ? i18n.t("ui.balance.accountClosed") : "";
        const currencyLabel = state.currency ? openSuffix ? `${state.currency} \xB7 ${openSuffix}` : state.currency : openSuffix || i18n.t("ui.balance.accountUnknown");
        grid.append(
          makeKvItem(ui, i18n.t("ui.balance.projectLabel"), state.project, { mono: true }),
          makeKvItem(ui, i18n.t("ui.balance.accountLabel"), accountTitle, { mono: !state.billingAccountDisplayName, sub: accountSub }),
          makeKvItem(ui, i18n.t("ui.balance.currencyLabel"), currencyLabel),
          makeKvItem(ui, i18n.t("ui.balance.remainingLabel"), i18n.t("ui.balance.unavailableApi"), { muted: true, sub: i18n.t("ui.balance.useLinksBelow") })
        );
      } catch (error) {
        if (!signal.aborted && current === billingRevision) {
          message.textContent = String(error);
          message.classList.add("bad");
        }
      } finally {
        if (!signal.aborted && current === billingRevision) refresh.disabled = false;
      }
    }
  }
};

// src/locations.ts
var LOCATION_PATTERN = /^(global|us|eu|[a-z]+(?:-[a-z]+)+\d+)$/;
var PRESET_LOCATIONS = [
  { id: "global", labelZh: "global \xB7 \u5168\u7403\u8DEF\u7531\uFF08\u63A8\u8350\uFF0C\u53EF\u7528\u6027\u6700\u9AD8\u3001\u5168\u7403\u6807\u51C6\u4EF7\uFF09", labelEn: "global \xB7 Global endpoint (recommended, highest availability)", group: "global" },
  { id: "us", labelZh: "us \xB7 \u7F8E\u56FD\u591A\u533A\u57DF\uFF08\u6570\u636E\u9A7B\u7559\u7F8E\u56FD\uFF09", labelEn: "us \xB7 United States multi-region", group: "multi" },
  { id: "eu", labelZh: "eu \xB7 \u6B27\u76DF\u591A\u533A\u57DF\uFF08\u6570\u636E\u9A7B\u7559\u6B27\u76DF\uFF09", labelEn: "eu \xB7 European Union multi-region", group: "multi" },
  { id: "us-central1", labelZh: "us-central1 \xB7 \u7F8E\u56FD\u4E2D\u5317\u90E8\uFF08\u7231\u8377\u534E\uFF09", labelEn: "us-central1 \xB7 Iowa, USA", group: "americas" },
  { id: "us-east1", labelZh: "us-east1 \xB7 \u7F8E\u56FD\u4E1C\u90E8\uFF08\u5357\u5361\u7F57\u6765\u7EB3\uFF09", labelEn: "us-east1 \xB7 South Carolina, USA", group: "americas" },
  { id: "us-east4", labelZh: "us-east4 \xB7 \u7F8E\u56FD\u4E1C\u90E8\uFF08\u5317\u5F17\u5409\u5C3C\u4E9A\uFF09", labelEn: "us-east4 \xB7 Northern Virginia, USA", group: "americas" },
  { id: "us-east5", labelZh: "us-east5 \xB7 \u7F8E\u56FD\u4E1C\u90E8\uFF08\u4FC4\u4EA5\u4FC4\uFF09", labelEn: "us-east5 \xB7 Columbus, Ohio, USA", group: "americas" },
  { id: "us-south1", labelZh: "us-south1 \xB7 \u7F8E\u56FD\u5357\u90E8\uFF08\u8FBE\u62C9\u65AF\uFF09", labelEn: "us-south1 \xB7 Dallas, Texas, USA", group: "americas" },
  { id: "us-west1", labelZh: "us-west1 \xB7 \u7F8E\u56FD\u897F\u90E8\uFF08\u4FC4\u52D2\u5188\uFF09", labelEn: "us-west1 \xB7 Oregon, USA", group: "americas" },
  { id: "us-west4", labelZh: "us-west4 \xB7 \u7F8E\u56FD\u897F\u90E8\uFF08\u62C9\u65AF\u7EF4\u52A0\u65AF\uFF09", labelEn: "us-west4 \xB7 Las Vegas, Nevada, USA", group: "americas" },
  { id: "northamerica-northeast1", labelZh: "northamerica-northeast1 \xB7 \u52A0\u62FF\u5927\uFF08\u8499\u7279\u5229\u5C14\uFF09", labelEn: "northamerica-northeast1 \xB7 Montreal, Canada", group: "americas" },
  { id: "southamerica-east1", labelZh: "southamerica-east1 \xB7 \u5DF4\u897F\uFF08\u5723\u4FDD\u7F57\uFF09", labelEn: "southamerica-east1 \xB7 Sao Paulo, Brazil", group: "americas" },
  { id: "europe-west1", labelZh: "europe-west1 \xB7 \u6BD4\u5229\u65F6", labelEn: "europe-west1 \xB7 Belgium", group: "europe" },
  { id: "europe-west2", labelZh: "europe-west2 \xB7 \u82F1\u56FD\uFF08\u4F26\u6566\uFF09", labelEn: "europe-west2 \xB7 London, UK", group: "europe" },
  { id: "europe-west3", labelZh: "europe-west3 \xB7 \u5FB7\u56FD\uFF08\u6CD5\u5170\u514B\u798F\uFF09", labelEn: "europe-west3 \xB7 Frankfurt, Germany", group: "europe" },
  { id: "europe-west4", labelZh: "europe-west4 \xB7 \u8377\u5170", labelEn: "europe-west4 \xB7 Netherlands", group: "europe" },
  { id: "europe-west8", labelZh: "europe-west8 \xB7 \u610F\u5927\u5229\uFF08\u7C73\u5170\uFF09", labelEn: "europe-west8 \xB7 Milan, Italy", group: "europe" },
  { id: "europe-west9", labelZh: "europe-west9 \xB7 \u6CD5\u56FD\uFF08\u5DF4\u9ECE\uFF09", labelEn: "europe-west9 \xB7 Paris, France", group: "europe" },
  { id: "europe-west10", labelZh: "europe-west10 \xB7 \u5FB7\u56FD\uFF08\u67CF\u6797\uFF09", labelEn: "europe-west10 \xB7 Berlin, Germany", group: "europe" },
  { id: "europe-west12", labelZh: "europe-west12 \xB7 \u610F\u5927\u5229\uFF08\u90FD\u7075\uFF09", labelEn: "europe-west12 \xB7 Turin, Italy", group: "europe" },
  { id: "europe-north1", labelZh: "europe-north1 \xB7 \u82AC\u5170", labelEn: "europe-north1 \xB7 Finland", group: "europe" },
  { id: "europe-central2", labelZh: "europe-central2 \xB7 \u6CE2\u5170\uFF08\u534E\u6C99\uFF09", labelEn: "europe-central2 \xB7 Warsaw, Poland", group: "europe" },
  { id: "europe-southwest1", labelZh: "europe-southwest1 \xB7 \u897F\u73ED\u7259\uFF08\u9A6C\u5FB7\u91CC\uFF09", labelEn: "europe-southwest1 \xB7 Madrid, Spain", group: "europe" },
  { id: "asia-northeast1", labelZh: "asia-northeast1 \xB7 \u65E5\u672C\uFF08\u4E1C\u4EAC\uFF09", labelEn: "asia-northeast1 \xB7 Tokyo, Japan", group: "apac" },
  { id: "asia-northeast3", labelZh: "asia-northeast3 \xB7 \u97E9\u56FD\uFF08\u9996\u5C14\uFF09", labelEn: "asia-northeast3 \xB7 Seoul, South Korea", group: "apac" },
  { id: "asia-east1", labelZh: "asia-east1 \xB7 \u4E2D\u56FD\u53F0\u6E7E", labelEn: "asia-east1 \xB7 Taiwan", group: "apac" },
  { id: "asia-southeast1", labelZh: "asia-southeast1 \xB7 \u65B0\u52A0\u5761", labelEn: "asia-southeast1 \xB7 Singapore", group: "apac" },
  { id: "asia-south1", labelZh: "asia-south1 \xB7 \u5370\u5EA6\uFF08\u5B5F\u4E70\uFF09", labelEn: "asia-south1 \xB7 Mumbai, India", group: "apac" },
  { id: "australia-southeast1", labelZh: "australia-southeast1 \xB7 \u6FB3\u5927\u5229\u4E9A\uFF08\u6089\u5C3C\uFF09", labelEn: "australia-southeast1 \xB7 Sydney, Australia", group: "apac" },
  { id: "me-central1", labelZh: "me-central1 \xB7 \u5361\u5854\u5C14\uFF08\u591A\u54C8\uFF09", labelEn: "me-central1 \xB7 Doha, Qatar", group: "me" },
  { id: "me-central2", labelZh: "me-central2 \xB7 \u6C99\u7279\uFF08\u8FBE\u66FC\uFF09", labelEn: "me-central2 \xB7 Dammam, Saudi Arabia", group: "me" },
  { id: "me-west1", labelZh: "me-west1 \xB7 \u4EE5\u8272\u5217\uFF08\u7279\u62C9\u7EF4\u592B\uFF09", labelEn: "me-west1 \xB7 Tel Aviv, Israel", group: "me" }
];
var PRESET_LOCATION_IDS = PRESET_LOCATIONS.map((item) => item.id);
var MULTI_REGION_LOCATIONS = ["global", "us", "eu"];
var DEFAULT_FAILOVER_LOCATIONS = [...MULTI_REGION_LOCATIONS];
function locationId(value) {
  if (typeof value !== "string" || !LOCATION_PATTERN.test(value)) {
    throw new Error("Invalid Gemini Enterprise Agent Platform location");
  }
  return value;
}
function parseFailoverLocations(value) {
  if (!Array.isArray(value)) throw new Error("failoverLocations must be an array of location IDs");
  if (value.length > PRESET_LOCATIONS.length) throw new Error("Too many failover locations");
  const unique = [];
  for (const item of value) {
    const id = locationId(item);
    if (!unique.includes(id)) unique.push(id);
  }
  return unique;
}
function failoverCandidates(primary, configured, supported) {
  const first = locationId(primary);
  const pool = Array.isArray(configured) && configured.length > 0 ? parseFailoverLocations(configured) : DEFAULT_FAILOVER_LOCATIONS.filter((id) => !supported || supported.includes(id));
  const result = [first];
  for (const candidate of pool) {
    if (!result.includes(candidate)) result.push(candidate);
  }
  return result;
}

// src/webui/client.ts
function makeCardHeader(ui, step, title, desc) {
  const head = ui.h("div", "un-geap-card-head");
  const main = ui.h("div", "un-geap-head-main");
  const titleEl = ui.h("div", "un-geap-card-title");
  const titleNode = document.createTextNode(title);
  titleEl.append(ui.h("span", "un-geap-step", step), titleNode);
  const descEl = ui.h("p", "un-geap-desc", desc);
  main.append(titleEl, descEl);
  const badges = ui.h("div", "un-geap-badges");
  head.append(main, badges);
  return { head, badges, titleNode, descEl };
}
var googlePanel = {
  async mount(ctx) {
    const { ui, root, signal } = ctx;
    const i18n = createClientI18n(ctx.language);
    const name = ctx.scope.instance;
    if (!name) {
      root.append(ui.placeholder(i18n.t("ui.createConnectionFirst")));
      return;
    }
    root.classList.add("un-geap-root");
    const message = ui.msgline();
    message.setAttribute("role", "status");
    const progress = ui.h("div", "un-geap-progress");
    const authCard = ui.h("section", "un-geap-card");
    const authHead = makeCardHeader(ui, "1", i18n.t("ui.auth.title"), i18n.t("ui.auth.desc"));
    authHead.descEl.append(" ", makeExtLink(ui, i18n.t("ui.auth.privacy"), "https://cortico-cloud.sqnori.com/privacy"));
    const authActions = ui.rowbar();
    const loginButton = ui.button(i18n.t("ui.auth.signIn"), {
      onClick: () => {
        void run(async () => {
          const result = await invoke("login");
          if (signal.aborted) return;
          const url = googleAuthorizationUrl(result.url);
          loginLink.href = url;
          loginLink.hidden = false;
          message.textContent = i18n.t("ui.auth.completeInBrowser");
          try {
            openGoogleAuthorization(url, window.open.bind(window));
          } catch {
            message.textContent = i18n.t("ui.auth.cannotOpenBrowser");
          }
        });
      }
    });
    loginButton.classList.add("un-geap-google");
    const storageNotice = ui.h("p", "un-geap-desc");
    storageNotice.setAttribute("role", "status");
    const revokeButton = ui.button(i18n.t("ui.auth.revoke"), {
      onClick: () => void run(async () => {
        const session = state?.session;
        if (!session || !await ui.confirm({ title: i18n.t("ui.auth.revoke"), body: i18n.t("ui.auth.revokeBody"), danger: true }) || signal.aborted || session !== state?.session) return;
        try {
          await invoke("revoke", { session });
        } catch {
          throw new Error(i18n.t("ui.auth.revokeFailed"));
        }
        if (signal.aborted) return;
        resetLocalUi();
        await ctx.refresh();
        if (!signal.aborted) message.textContent = i18n.t("ui.auth.revoked");
      })
    });
    const logoutButton = ui.button(i18n.t("ui.auth.signOut"), {
      onClick: () => void run(async () => {
        await invoke("logout");
        if (signal.aborted) return;
        resetLocalUi();
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t("ui.auth.signedOutCleared");
      })
    });
    const cancelButton = ui.button(i18n.t("ui.auth.cancel"), {
      onClick: () => void run(async () => {
        await invoke("cancel-login");
        if (signal.aborted) return;
        loginLink.hidden = true;
        loginLink.removeAttribute("href");
        lastAuthError = void 0;
        message.textContent = i18n.t("ui.auth.cancelled");
      })
    });
    const loginLink = makeExtLink(ui, i18n.t("ui.auth.openLink"));
    loginLink.hidden = true;
    authActions.append(loginButton, logoutButton, revokeButton, cancelButton, loginLink);
    const customOAuthFold = makeFold(ui, i18n.t("ui.auth.customSummary"));
    const customOAuth = customOAuthFold.el;
    const oauthJson = ui.textarea({
      cls: "mono",
      placeholder: '{"installed":{"client_id":"....apps.googleusercontent.com","client_secret":"your-client-secret"}}'
    });
    const oauthCustomActions = ui.rowbar();
    const importClientButton = ui.button(i18n.t("ui.auth.importJson"), {
      size: "sm",
      onClick: () => void run(async () => {
        const text = oauthJson.value.trim();
        if (!text) throw new Error(i18n.t("ui.auth.pasteJsonRequired"));
        await invoke("import-json", { json: text });
        if (signal.aborted) return;
        oauthJson.value = "";
        customOAuth.open = false;
        resetLocalUi();
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t("ui.auth.importedCustom");
      })
    });
    const resetClientButton = ui.button(i18n.t("ui.auth.resetDefault"), {
      size: "sm",
      onClick: () => void run(async () => {
        await invoke("reset-client");
        if (signal.aborted) return;
        customOAuth.open = false;
        resetLocalUi();
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t("ui.auth.restoredDefault");
      })
    });
    oauthCustomActions.append(importClientButton, resetClientButton);
    customOAuth.append(
      ui.h("p", "un-geap-desc", i18n.t("ui.auth.customDesc")),
      oauthJson,
      oauthCustomActions
    );
    authCard.append(authHead.head, storageNotice, authActions, customOAuth);
    const projectCard = ui.h("section", "un-geap-card");
    const projectHead = makeCardHeader(ui, "2", i18n.t("ui.project.title"), i18n.t("ui.project.desc"));
    const project = ui.input({ cls: "mono", placeholder: i18n.t("ui.project.idPlaceholder") });
    const projects = ui.select({ options: [{ value: "", label: i18n.t("ui.project.loadPlaceholder") }] });
    projects.addEventListener("change", () => {
      if (!projects.value) return;
      project.value = projects.value;
      void run(async () => {
        const selected = projects.value;
        await invoke("select-project", { project: selected, location: location.value });
        if (signal.aborted) return;
        syncedProject = selected;
        emitEntryChanged(name);
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t("ui.project.selectedMsg", { project: selected });
      });
    }, { signal });
    const projectGrid = ui.h("div", "un-geap-two-col");
    projectGrid.append(
      ui.field(i18n.t("ui.project.existingField"), projects),
      ui.field(i18n.t("ui.project.idField"), project)
    );
    const projectActions = ui.rowbar();
    const listButton = ui.button(i18n.t("ui.project.loadBtn"), {
      onClick: () => void run(async () => {
        const rows = await invoke("projects");
        if (signal.aborted) return;
        projects.replaceChildren();
        projects.append(new Option(i18n.t("ui.project.chooseProject"), ""));
        for (const row of rows) {
          projects.append(new Option(`${row.displayName} (${row.projectId})`, row.projectId));
        }
        if (!rows.length) {
          message.textContent = i18n.t("ui.project.noneFound");
          return;
        }
        const current = project.value.trim();
        if (current && rows.some((row) => row.projectId === current)) {
          projects.value = current;
          message.textContent = i18n.t("ui.project.loadedCount", { count: rows.length });
          return;
        }
        if (!current && rows.length === 1 && rows[0].projectId) {
          const only = rows[0].projectId;
          projects.value = only;
          project.value = only;
          await invoke("select-project", { project: only, location: location.value });
          if (signal.aborted) return;
          syncedProject = only;
          emitEntryChanged(name);
          await ctx.refresh();
          if (signal.aborted) return;
          message.textContent = i18n.t("ui.project.loadedAutoSelected", { project: only });
          return;
        }
        message.textContent = i18n.t("ui.project.loadedChoose", { count: rows.length });
      })
    });
    const saveButton = ui.button(i18n.t("ui.project.useBtn"), {
      onClick: () => void run(async () => {
        const selected = project.value.trim();
        await invoke("select-project", { project: selected, location: location.value });
        if (signal.aborted) return;
        syncedProject = selected;
        syncedLocation = location.value;
        emitEntryChanged(name);
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t("ui.project.usingMsg", { project: selected, location: location.value });
      })
    });
    const checkButton = ui.button(i18n.t("ui.project.checkBtn"), {
      onClick: () => void run(async () => {
        const result = await invoke("check-project", { project: project.value.trim() });
        if (signal.aborted) return;
        message.textContent = i18n.t("ui.project.checkResult", {
          billing: result.billingEnabled ? i18n.t("ui.project.stateEnabled") : i18n.t("ui.project.stateDisabled"),
          api: result.apiEnabled ? i18n.t("ui.project.stateEnabled") : i18n.t("ui.project.stateDisabled")
        });
      })
    });
    const consoleLink = makeExtLink(ui, i18n.t("ui.project.consoleLink"), "https://console.cloud.google.com/");
    projectActions.append(listButton, saveButton, checkButton, consoleLink);
    const createFold = makeFold(ui, i18n.t("ui.project.createSummary"));
    const create = createFold.el;
    const newId = ui.input({ cls: "mono", placeholder: "my-gemini-project" });
    const displayName = ui.input({ placeholder: "Coopanion Gemini" });
    const parent = ui.input({ cls: "mono", placeholder: i18n.t("ui.project.createParentPlaceholder") });
    const createGrid = ui.h("div", "un-geap-two-col");
    createGrid.append(
      ui.field(i18n.t("ui.project.createIdField"), newId),
      ui.field(i18n.t("ui.project.createNameField"), displayName)
    );
    const createButton = ui.button(i18n.t("ui.project.createBtn"), {
      onClick: () => void run(async () => {
        const result = await invoke("create-project", {
          project: newId.value.trim(),
          displayName: displayName.value.trim(),
          parent: parent.value.trim()
        });
        if (signal.aborted) return;
        const createdId = result.projectId ?? "";
        if (createdId) {
          project.value = createdId;
          syncedProject = createdId;
          if (!Array.from(projects.options).some((opt) => opt.value === createdId)) {
            projects.append(new Option(`${result.displayName || createdId} (${createdId})`, createdId));
          }
          projects.value = createdId;
        }
        create.open = false;
        emitEntryChanged(name);
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t("ui.project.createdMsg", { project: createdId });
      })
    });
    const createBar = ui.rowbar();
    createBar.append(createButton);
    create.append(
      ui.h("p", "un-geap-desc", i18n.t("ui.project.createDesc")),
      createGrid,
      ui.field(i18n.t("ui.project.createParentField"), parent),
      createBar
    );
    projectCard.append(projectHead.head, projectGrid, projectActions, create);
    const routingCard = ui.h("section", "un-geap-card");
    const routingHead = makeCardHeader(ui, "3", i18n.t("ui.routing.title"), i18n.t("ui.routing.desc"));
    const location = ui.select({
      value: "global",
      options: PRESET_LOCATIONS.map((item) => ({ value: item.id, label: i18n.isZh ? item.labelZh : item.labelEn }))
    });
    location.addEventListener("change", () => {
      const selectedLocation = location.value;
      void run(async () => {
        await invoke("set-routing", { location: selectedLocation });
        if (signal.aborted) return;
        syncedLocation = selectedLocation;
        emitEntryChanged(name);
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t("ui.routing.locationChanged", { location: selectedLocation });
      });
    }, { signal });
    function ensureLocationOption(loc) {
      if (!loc) return;
      if (!Array.from(location.options).some((opt) => opt.value === loc)) {
        location.append(new Option(loc, loc));
      }
    }
    const primaryFieldWrap = ui.field(i18n.t("ui.routing.primaryField"), location);
    const primarySupportedNote = ui.h("p", "un-geap-desc", i18n.t("ui.routing.primaryDesc"));
    const regionWarnBanner = ui.h("div", "un-geap-banner warn");
    primaryFieldWrap.append(primarySupportedNote, regionWarnBanner);
    const routingOptions = ui.h("div", "un-geap-option-group");
    const failoverItem = ui.h("div", "un-geap-option-item");
    const failoverToggle = ui.checkbox(
      i18n.t("ui.routing.failoverToggle"),
      {
        title: i18n.t("ui.routing.failoverToggleTitle"),
        onChange: (enabled) => void run(async () => {
          await invoke("set-routing", { failoverOn429: enabled });
          if (signal.aborted) return;
          emitEntryChanged(name);
          await ctx.refresh();
        })
      }
    );
    const failoverDesc = ui.h("p", "un-geap-desc", i18n.t("ui.routing.failoverDesc"));
    const failoverChain = ui.h("div", "un-geap-chain");
    const failoverDetailsFold = makeFold(ui, i18n.t("ui.routing.customFallbacksSummary"));
    const failoverDetails = failoverDetailsFold.el;
    failoverDetails.append(
      ui.h("p", "un-geap-desc", i18n.t("ui.routing.customFallbacksDesc"))
    );
    const failoverGrid = ui.h("div", "un-geap-failover-grid");
    const resetFailoverButton = ui.button(i18n.t("ui.routing.resetFallbacks"), {
      size: "sm",
      onClick: () => void run(async () => {
        await invoke("set-routing", { failoverLocations: [] });
        if (signal.aborted) return;
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t("ui.routing.resetFallbacksDone");
      })
    });
    const failoverFooter = ui.rowbar();
    failoverFooter.append(resetFailoverButton);
    failoverDetails.append(failoverGrid, failoverFooter);
    failoverItem.append(failoverToggle.el, failoverDesc, failoverChain, failoverDetails);
    const escalatePriorityItem = ui.h("div", "un-geap-option-item");
    const escalatePriorityToggle = ui.checkbox(
      i18n.t("ui.routing.escalatePriorityToggle"),
      {
        title: i18n.t("ui.routing.escalatePriorityToggleTitle"),
        onChange: (enabled) => void run(async () => {
          await invoke("set-routing", { escalatePriorityOn429: enabled });
          if (signal.aborted) return;
          emitEntryChanged(name);
          await ctx.refresh();
        })
      }
    );
    const escalatePriorityDesc = ui.h("p", "un-geap-desc", i18n.t("ui.routing.escalatePriorityDesc"));
    escalatePriorityItem.append(escalatePriorityToggle.el, escalatePriorityDesc);
    const fallbackModelItem = ui.h("div", "un-geap-option-item");
    const fallbackModelToggle = ui.checkbox(
      i18n.t("ui.routing.fallbackModelToggle"),
      {
        title: i18n.t("ui.routing.fallbackModelToggleTitle"),
        onChange: (enabled) => void run(async () => {
          await invoke("set-routing", { fallbackModelOn429: enabled });
          if (signal.aborted) return;
          emitEntryChanged(name);
          await ctx.refresh();
        })
      }
    );
    const fallbackModelDesc = ui.h("p", "un-geap-desc", i18n.t("ui.routing.fallbackModelDesc"));
    const fallbackModelSelect = ui.select({ options: [] });
    fallbackModelSelect.addEventListener("change", () => {
      const selectedModel = fallbackModelSelect.value;
      void run(async () => {
        await invoke("set-routing", { fallbackModel: selectedModel });
        if (signal.aborted) return;
        emitEntryChanged(name);
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t("ui.routing.fallbackModelSaved", {
          model: selectedModel || (state?.defaultFallbackModel ?? "gemini-3.8-flash")
        });
      });
    }, { signal });
    const fallbackModelField = ui.field(i18n.t("ui.routing.fallbackModelField"), fallbackModelSelect);
    fallbackModelItem.append(fallbackModelToggle.el, fallbackModelDesc, fallbackModelField);
    routingOptions.append(fallbackModelItem, failoverItem, escalatePriorityItem);
    routingCard.append(routingHead.head, primaryFieldWrap, routingOptions);
    const setupCard = ui.h("section", "un-geap-card");
    const setupHead = makeCardHeader(ui, "4", i18n.t("ui.setup.title"), i18n.t("ui.setup.desc"));
    const billingLink = makeExtLink(ui, i18n.t("ui.setup.billingLink"), "https://console.cloud.google.com/billing");
    setupHead.badges.append(billingLink);
    const billing = ui.select({ options: [{ value: "", label: i18n.t("ui.setup.keepCurrentBilling") }] });
    const billingActions = ui.rowbar();
    const accountsButton = ui.button(i18n.t("ui.setup.loadBillingBtn"), {
      onClick: () => void run(async () => {
        const rows = await invoke("billing-accounts");
        if (signal.aborted) return;
        billing.replaceChildren(new Option(i18n.t("ui.setup.keepCurrentBilling"), ""));
        for (const row of rows) billing.append(new Option(`${row.displayName} (${row.name})`, row.name));
        if (!rows.length) {
          message.textContent = i18n.t("ui.setup.noBillingFound");
        } else {
          message.textContent = i18n.t("ui.setup.loadedBillingCount", { count: rows.length });
        }
      })
    });
    const enableButton = ui.button(i18n.t("ui.setup.enableBtn"), {
      variant: "primary",
      onClick: () => void run(async () => {
        const selectedProject = project.value.trim();
        const selectedLocation = location.value;
        const selectedBilling = billing.value;
        if (!selectedProject) throw new Error(i18n.t("ui.setup.selectProjectFirst"));
        const confirmed = await ui.confirm({
          title: i18n.t("ui.setup.confirmTitle"),
          body: selectedBilling ? i18n.t("ui.setup.confirmBodyWithAccount", { project: selectedProject, billing: selectedBilling }) : i18n.t("ui.setup.confirmBodyExisting", { project: selectedProject })
        });
        if (!confirmed || signal.aborted) return;
        await invoke("select-project", { project: selectedProject, location: selectedLocation });
        if (signal.aborted) return;
        syncedProject = selectedProject;
        syncedLocation = selectedLocation;
        await invoke("setup", { project: selectedProject, ...selectedBilling ? { billingAccount: selectedBilling } : {} });
        if (signal.aborted) return;
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t("ui.setup.projectReady", { project: selectedProject });
      })
    });
    const testBox = ui.h("div", "un-geap-test un-geap-tabular");
    testBox.setAttribute("role", "status");
    testBox.setAttribute("aria-atomic", "true");
    let testEpoch = 0;
    function clearTest() {
      testEpoch++;
      testBox.replaceChildren();
    }
    function elapsedLabel(ms) {
      return i18n.t("ui.setup.testElapsed", { elapsed: (ms / 1e3).toFixed(3) });
    }
    function renderTest(result) {
      const { model, modelVersion, usage } = result;
      const missing = i18n.t("ui.setup.testMissing");
      const header = ui.h("div", "un-geap-badges");
      header.append(
        makePill(ui, i18n.t("ui.setup.testOk"), "ok", { icon: "check-circle" }),
        ui.h("span", "un-geap-desc", elapsedLabel(result.elapsedMs))
      );
      if (result.status != null) header.append(ui.h("span", "un-geap-desc", `HTTP ${result.status}`));
      if (result.serviceTier) header.append(ui.h("span", "un-geap-desc", i18n.t("ui.setup.diagTierLabel", { tier: result.serviceTier })));
      const fields = ui.h("dl", "un-geap-test-fields");
      const row = (label, value) => {
        fields.append(ui.h("dt", "un-geap-desc", label), ui.h("dd", "", value));
      };
      row(i18n.t("ui.setup.testRequested"), model);
      row(i18n.t("ui.setup.testReturned"), modelVersion ?? missing);
      const counts = [];
      if (usage) {
        for (const [key, count] of [
          ["ui.setup.testInput", usage.input],
          ["ui.setup.testCached", usage.cached],
          ["ui.setup.testOutput", usage.output],
          ["ui.setup.testThoughts", usage.thoughts],
          ["ui.setup.testTotal", usage.total]
        ]) {
          if (count != null) counts.push(i18n.t(key, { count }));
        }
      }
      row(i18n.t("ui.setup.testTokens"), counts.join(" \xB7 ") || missing);
      testBox.replaceChildren(header, fields);
      if (modelVersion && modelVersion !== model) {
        const suffix = modelVersion.startsWith(model) ? modelVersion.slice(model.length) : "";
        const versionOnly = /^[-@](?:\d{3}|\d{4}-\d{2}-\d{2})$/.test(suffix);
        const warning = ui.h("div", `un-geap-banner ${versionOnly ? "info" : "warn"}`);
        if (!versionOnly) warning.append(svgIcon(document, "warning", 14, "un-geap-icon"), " ");
        warning.append(i18n.t(versionOnly ? "ui.setup.testVersion" : "ui.setup.testMismatch"));
        testBox.append(warning);
      }
    }
    const testButton = ui.button(i18n.t("ui.setup.testBtn"), {
      onClick: () => void run(async () => {
        if (!state?.model) return;
        const epoch = ++testEpoch;
        const started = performance.now();
        testBox.textContent = i18n.t("ui.setup.testRunning", { model: state.model });
        try {
          const result = await invoke("test-connection");
          if (signal.aborted || epoch !== testEpoch) return;
          if (result.model !== state.model) return clearTest();
          renderTest(result);
        } catch (error) {
          if (signal.aborted || epoch !== testEpoch) return;
          const header = ui.h("div", "un-geap-badges");
          header.append(
            makePill(ui, i18n.t("ui.setup.testFailed"), "danger"),
            ui.h("span", "un-geap-desc", elapsedLabel(performance.now() - started))
          );
          testBox.replaceChildren(header, ui.h("div", "", error instanceof Error ? error.message : String(error)));
        }
      })
    });
    const diagBox = ui.h("div", "un-geap-diag");
    diagBox.hidden = true;
    const diagnoseButton = ui.button(i18n.t("ui.setup.diagnoseBtn"), {
      onClick: () => void run(async () => {
        message.textContent = i18n.t("ui.setup.diagnoseRunning");
        const result = await invoke("diagnose-429");
        if (signal.aborted) return;
        renderDiagnosis(result);
        const total = result.probes.length + (result.controlProbe ? 1 : 0);
        message.textContent = i18n.t("ui.setup.diagnoseDone", { model: result.model, count: total });
      })
    });
    billingActions.append(accountsButton, enableButton, testButton, diagnoseButton);
    setupCard.append(setupHead.head, ui.field(i18n.t("ui.setup.billingField"), billing), billingActions, testBox, diagBox);
    function renderDiagnosis(result) {
      diagBox.replaceChildren();
      diagBox.hidden = false;
      diagBox.append(ui.h("div", "un-geap-diag-title", i18n.t("ui.setup.diagHeader")));
      const rowsWrap = ui.h("div", "un-geap-diag-list");
      const appendRow = (probe, isControl) => {
        const row = ui.h("div", "un-geap-diag-row");
        const left = ui.h("div", "un-geap-badges");
        left.append(makePill(ui, probe.location, probe.location === "global" ? "accent" : "plain", { mono: true, noDot: true }));
        if (isControl) {
          left.append(makePill(ui, `${i18n.t("ui.setup.diagControlTag")} \xB7 ${probe.model}`, "plain", { mono: true, noDot: true }));
        }
        const right = ui.h("div", "un-geap-badges");
        const statusTone = probe.ok ? "ok" : probe.status === 429 ? "warn" : "danger";
        const statusIcon = probe.ok ? "check-circle" : probe.status === 429 ? "warning" : "x-circle";
        const statusLabel = probe.status !== null ? `HTTP ${probe.status}` : probe.ok ? "OK" : "ERR";
        right.append(makePill(ui, statusLabel, statusTone, { mono: true, icon: statusIcon }));
        if (probe.serviceTier) {
          right.append(makePill(ui, i18n.t("ui.setup.diagTierLabel", { tier: probe.serviceTier }), "plain", { mono: true, noDot: true }));
        }
        right.append(ui.h("span", "un-geap-desc un-geap-tabular", `${(probe.elapsedMs / 1e3).toFixed(1)}s`));
        row.append(left, right);
        rowsWrap.append(row);
      };
      for (const probe of result.probes) appendRow(probe, false);
      if (result.controlProbe) appendRow(result.controlProbe, true);
      diagBox.append(rowsWrap);
      const hintKeyMap = {
        "control-model-healthy": { key: "ui.setup.diagHintControlHealthy", kind: "warn" },
        "priority-downgraded": { key: "ui.setup.diagHintPriorityDowngraded", kind: "warn" },
        "single-region-unsupported": { key: "ui.setup.diagHintSingleRegionUnsupported", kind: "warn" },
        "global-healthy": { key: "ui.setup.diagHintGlobalHealthy", kind: "ok" },
        "fallback-region-healthy": { key: "ui.setup.diagHintFallbackHealthy", kind: "info" },
        "all-throttled": { key: "ui.setup.diagHintAllThrottled", kind: "warn" }
      };
      for (const hint of result.hints) {
        if (!Object.hasOwn(hintKeyMap, hint)) continue;
        const entry = hintKeyMap[hint];
        diagBox.append(ui.h("div", `un-geap-banner ${entry.kind}`, i18n.t(entry.key)));
      }
    }
    const feedback = ui.h("div", "un-geap-feedback");
    feedback.append(progress, message);
    root.append(authCard, projectCard, routingCard, setupCard, feedback);
    let state;
    let working = false;
    let refreshing = false;
    let refreshSeq = 0;
    let wasSignedIn = false;
    let syncedProject;
    let syncedLocation;
    let lastAuthError;
    let lastFailoverSignature = "";
    let lastFallbackModelSignature = "";
    function resetLocalUi() {
      projects.replaceChildren(new Option(i18n.t("ui.project.loadPlaceholder"), ""));
      projects.value = "";
      project.value = "";
      syncedProject = "";
      newId.value = "";
      displayName.value = "";
      parent.value = "";
      create.open = false;
      billing.replaceChildren(new Option(i18n.t("ui.setup.keepCurrentBilling"), ""));
      billing.value = "";
      loginLink.hidden = true;
      loginLink.removeAttribute("href");
      progress.textContent = "";
      clearTest();
      diagBox.replaceChildren();
      diagBox.hidden = true;
      lastAuthError = void 0;
      wasSignedIn = false;
      emitSessionCleared(name);
    }
    const buttons = [
      loginButton,
      logoutButton,
      revokeButton,
      cancelButton,
      importClientButton,
      resetClientButton,
      listButton,
      saveButton,
      checkButton,
      createButton,
      accountsButton,
      enableButton,
      resetFailoverButton,
      testButton,
      diagnoseButton
    ];
    function paintFailover() {
      if (!state) return;
      const enabled = state.failoverOn429 === true;
      const primary = state.location || "global";
      const custom = Array.isArray(state.failoverLocations) ? state.failoverLocations : [];
      const supported = Array.isArray(state.modelSupportedLocations) ? state.modelSupportedLocations : null;
      if (supported && supported.length > 0 && state.model) {
        primarySupportedNote.textContent = i18n.t("ui.routing.supportedHint", { locations: supported.join(" / ") });
        regionWarnBanner.textContent = !supported.includes(primary) ? i18n.t("ui.routing.regionNotPaygoWarn", { location: primary, model: state.model, locations: supported.join(" / ") }) : "";
      } else {
        primarySupportedNote.textContent = i18n.t("ui.routing.primaryDesc");
        regionWarnBanner.textContent = "";
      }
      const escalatePriorityEnabled = state.escalatePriorityOn429 === true;
      escalatePriorityToggle.setChecked(escalatePriorityEnabled);
      escalatePriorityToggle.input.disabled = working || state.busy;
      const fallbackModelEnabled = state.fallbackModelOn429 === true;
      const fallbackModelValue = state.fallbackModel ?? "";
      const defaultFallback = state.defaultFallbackModel || "gemini-3.8-flash";
      const sameModel = (fallbackModelValue || defaultFallback) === state.model;
      fallbackModelDesc.textContent = i18n.t(fallbackModelEnabled && sameModel ? "ui.routing.sameModel" : "ui.routing.fallbackModelDesc");
      escalatePriorityDesc.textContent = i18n.t(fallbackModelEnabled && !sameModel ? "ui.routing.prioritySkipped" : "ui.routing.escalatePriorityDesc");
      const declared = Array.isArray(state.declaredModels) && state.declaredModels.length > 0 ? state.declaredModels : [defaultFallback];
      fallbackModelToggle.setChecked(fallbackModelEnabled);
      fallbackModelToggle.input.disabled = working || state.busy;
      fallbackModelField.hidden = !fallbackModelEnabled;
      fallbackModelSelect.disabled = working || state.busy;
      const fbSig = JSON.stringify([state.model, fallbackModelValue, declared, defaultFallback]);
      if (fbSig !== lastFallbackModelSignature) {
        lastFallbackModelSignature = fbSig;
        fallbackModelSelect.replaceChildren();
        fallbackModelSelect.append(new Option(i18n.t("ui.routing.fallbackModelDefaultOption", { model: defaultFallback }), ""));
        for (const id of declared) {
          if (id === state.model || id === defaultFallback) continue;
          fallbackModelSelect.append(new Option(id, id));
        }
        if (fallbackModelValue && !Array.from(fallbackModelSelect.options).some((opt) => opt.value === fallbackModelValue)) {
          fallbackModelSelect.append(new Option(fallbackModelValue, fallbackModelValue));
        }
        fallbackModelSelect.value = fallbackModelValue === defaultFallback ? "" : fallbackModelValue;
      }
      failoverToggle.setChecked(enabled);
      failoverToggle.input.disabled = working || state.busy;
      failoverDetails.hidden = !enabled;
      failoverChain.hidden = !enabled;
      resetFailoverButton.disabled ||= custom.length === 0;
      const usageTierHref = state.project ? `https://console.cloud.google.com/agent-platform/dashboard?project=${encodeURIComponent(state.project)}` : "https://console.cloud.google.com/agent-platform/dashboard";
      routingHead.badges.replaceChildren(
        makePill(ui, primary, primary === "global" ? "accent" : "plain", { mono: true, noDot: true }),
        makePill(
          ui,
          enabled ? i18n.t("ui.routing.failoverOn") : i18n.t("ui.routing.singleRegion"),
          enabled ? "ok" : "plain"
        ),
        makeExtLink(ui, i18n.t("ui.routing.usageTierLink"), usageTierHref)
      );
      if (!enabled) return;
      const chain = failoverCandidates(primary, custom, supported);
      const sig = JSON.stringify([primary, custom, supported, working || state.busy]);
      if (sig === lastFailoverSignature) return;
      lastFailoverSignature = sig;
      failoverChain.replaceChildren(
        ui.h("span", "un-geap-chain-label", custom.length > 0 ? i18n.t("ui.routing.routeCustom") : i18n.t("ui.routing.routeDefault"))
      );
      chain.forEach((loc, idx) => {
        if (idx > 0) failoverChain.append(svgIcon(document, "caret-right", 12, "un-geap-icon un-geap-chain-arrow"));
        failoverChain.append(ui.h("span", idx === 0 ? "un-geap-chain-node is-primary" : "un-geap-chain-node", loc));
      });
      failoverGrid.replaceChildren();
      const activeSet = new Set(custom);
      for (const preset of PRESET_LOCATIONS) {
        const isPrimary = preset.id === primary;
        const checked = !isPrimary && activeSet.has(preset.id);
        const box = ui.checkbox(isPrimary ? `${preset.id} (${i18n.t("ui.routing.primarySuffix")})` : preset.id, {
          checked,
          disabled: isPrimary || working || state.busy,
          title: i18n.isZh ? preset.labelZh : preset.labelEn,
          onChange: (nextChecked) => void run(async () => {
            const currentCustom = Array.isArray(state?.failoverLocations) ? [...state.failoverLocations] : [];
            const updated = nextChecked ? currentCustom.includes(preset.id) ? currentCustom : [...currentCustom, preset.id] : currentCustom.filter((id) => id !== preset.id);
            await invoke("set-routing", { failoverLocations: updated });
            if (signal.aborted) return;
            await ctx.refresh();
          })
        });
        failoverGrid.append(box.el);
      }
    }
    function paint() {
      if (!state) return;
      authCard.classList.toggle("is-ready", state.signedIn);
      authCard.classList.toggle("is-pending", !state.signedIn && state.pending);
      authHead.badges.replaceChildren();
      if (state.signedIn) {
        authHead.badges.append(makePill(ui, i18n.t("ui.auth.statusSignedIn"), "ok", { icon: "check-circle" }));
        if (state.email) authHead.badges.append(ui.h("span", "un-geap-email", state.email));
      } else if (state.pending) {
        authHead.badges.append(makePill(ui, i18n.t("ui.auth.statusPending"), "warn"));
      } else {
        authHead.badges.append(makePill(ui, i18n.t("ui.auth.statusSignedOut"), "plain"));
      }
      if (state.customClient) {
        authHead.badges.append(makePill(ui, i18n.t("ui.auth.customOAuthChip"), "accent", { noDot: true }));
      }
      projectCard.classList.toggle("is-ready", Boolean(state.project));
      projectHead.badges.replaceChildren(
        state.project ? makePill(ui, state.project, "accent", { mono: true }) : makePill(ui, i18n.t("ui.project.none"), "plain")
      );
      for (const button of buttons) button.disabled = working || state.busy;
      const locked = state.storage === "locked" || state.storage === "migration";
      const notice = locked ? i18n.t(state.storage === "migration" ? "ui.auth.migration" : "ui.auth.locked") : state.storage === "memory" ? i18n.t("ui.auth.memory") : state.draftLogin && (state.signedIn || state.customClient) ? i18n.t("ui.auth.draft") : state.storage === "system" || state.storage === "external" ? i18n.t("ui.auth.encrypted") : "";
      storageNotice.hidden = !notice;
      if (storageNotice.textContent !== notice) storageNotice.textContent = notice;
      customOAuth.hidden = locked || !!state.managedClient;
      resetClientButton.disabled ||= !state.customClient;
      location.disabled = working || state.busy;
      loginButton.disabled ||= !state.configured;
      loginButton.textContent = state.pending ? i18n.t("ui.auth.reopenAuth") : i18n.t("ui.auth.signIn");
      logoutButton.hidden = !state.signedIn;
      revokeButton.hidden = !state.signedIn || !state.session || state.pending;
      cancelButton.hidden = !state.pending;
      for (const button of [listButton, saveButton, checkButton, createButton, accountsButton, enableButton]) {
        button.disabled ||= !state.signedIn;
      }
      testButton.disabled ||= !state.signedIn || !state.project || !state.model;
      diagnoseButton.disabled ||= !state.signedIn || !state.project || !state.model;
      progress.textContent = state.progress ?? "";
      loginLink.hidden = !state.pending || !loginLink.hasAttribute("href");
      paintFailover();
      if (state.error && state.error !== lastAuthError) {
        lastAuthError = state.error;
        message.textContent = state.error;
        message.classList.add("bad");
      } else if (!state.error) {
        lastAuthError = void 0;
      }
    }
    async function invoke(method, values = {}) {
      return ctx.invoke(method, [{ name, ...values }]);
    }
    async function refresh() {
      if (refreshing || signal.aborted) return;
      refreshing = true;
      const seq = ++refreshSeq;
      try {
        const next = await invoke("status");
        if (signal.aborted || seq !== refreshSeq) return;
        if (state?.session && next.session && state.session !== next.session) resetLocalUi();
        if (state && (state.model !== next.model || state.project !== next.project || state.email !== next.email || state.session !== next.session || state.location !== next.location || state.serviceTier !== next.serviceTier || state.pending && !next.pending)) {
          clearTest();
          emitEntryChanged(name);
          diagBox.replaceChildren();
          diagBox.hidden = true;
        }
        state = next;
        i18n.applyOverlay(state.localeOverlay);
        if (wasSignedIn && !state.signedIn) {
          resetLocalUi();
        }
        wasSignedIn = state.signedIn;
        if (state.project !== syncedProject) {
          syncedProject = state.project;
          if (document.activeElement !== project) project.value = state.project;
        }
        const serverLocation = state.location || "global";
        if (serverLocation !== syncedLocation) {
          syncedLocation = serverLocation;
          ensureLocationOption(serverLocation);
          if (document.activeElement !== location) location.value = serverLocation;
        }
        paint();
      } catch (error) {
        if (!signal.aborted && seq === refreshSeq) {
          message.textContent = String(error);
          message.classList.add("bad");
        }
      } finally {
        refreshing = false;
      }
    }
    async function run(action) {
      if (working || signal.aborted) return;
      working = true;
      message.textContent = "";
      message.classList.remove("bad");
      paint();
      try {
        await action();
      } catch (error) {
        if (!signal.aborted) {
          message.textContent = error instanceof Error ? error.message : String(error);
          message.classList.add("bad");
        }
      } finally {
        working = false;
        if (!signal.aborted) await refresh();
      }
    }
    await refresh();
    ctx.own(onEntryChanged((instance) => {
      if (instance === name) void refresh();
    }));
    ctx.interval(() => {
      void refresh();
    }, 2e3);
  }
};
var client_default = {
  panels: { google: googlePanel, "model-studio": modelStudioPanel, balance: balancePanel }
};
export {
  client_default as default
};
