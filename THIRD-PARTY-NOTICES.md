# Third-party notices

`src/gemini-codec.ts`, `src/signatures.ts`, `src/attachment-window.ts` and `src/http.ts` are adapted from cortico-provider-opencode, copyright 云纪, under the MIT license reproduced in LICENSE. They are copied into this independent package; there is no runtime dependency on the OpenCode provider or service.

The runtime imports Cortico framework interfaces and generation transport from the host. Cortico is provided by Pal AI Lab under the MIT license.

Bundled UI icons are sourced from Phosphor Icons (`@phosphor-icons/core@2.1.1`, duotone subset) under the MIT license; see `assets/icons/phosphor/LICENSE.txt` and `ASSETS_LICENSE.md`.

The Google G on the sign-in button is a trademark of Google LLC. It comes from the [official Google sign-in assets](https://developers.google.com/static/identity/images/signin-assets.zip) and is used under the [branding guidelines](https://developers.google.com/identity/branding-guidelines). It is not covered by the package MIT license.

The optional system credential adapter uses [@napi-rs/keyring](https://github.com/Brooooooklyn/keyring-node) (MIT), distributed separately with its own license and platform-specific binaries.
