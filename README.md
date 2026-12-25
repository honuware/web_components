# honuware/web_components

Home of **`@honuware/ui`** — a reusable, brand-free Angular UI + server-access
framework. This repository is the standalone source for the component library
that also powers the Knotty Yoga app.

> **Provenance.** `@honuware/ui` was extracted from the private `knottyyoga`
> repository at commit `da7ec9f9ff7f46c9120194805ca4bb7d68426411`. The library
> is developed here going forward; knottyyoga consumes it as a published package.

The publishable library lives in [`projects/honuware-ui/`](projects/honuware-ui).
Its consumer-facing documentation (entry points, tokens, styling) is in the
[package README](projects/honuware-ui/README.md), which ships with the npm package.

## Requirements

- **Node** ≥ 20.19 (or ≥ 22.12) and **npm** 11+
- A local **Chrome** (headless) for the unit-test run
- **Angular 21** toolchain (installed via `npm install`)

## Getting started

```bash
npm install            # install the workspace toolchain + framework deps
npm run build          # ng build honuware-ui  -> dist/honuware-ui (all 13 entry points)
npm test               # ng test honuware-ui (headless Chrome, single run)
npm run lint           # ng lint honuware-ui (boundary rules enforced)
npm run pack           # npm pack ./dist/honuware-ui (inspect the tarball)
```

`npm run build` emits partial-Ivy FESM2022 bundles + typings for all thirteen
secondary entry points into `dist/honuware-ui`.

## Entry points

`@honuware/ui` is published as **thirteen secondary entry points**; import only
what you need (each is independently tree-shakeable, `sideEffects: false`):

| Entry | Summary |
|---|---|
| `@honuware/ui/foundation` | Toast, confirm-dialog, animations, date utils, `sanitizeReturnUrl` |
| `@honuware/ui/access` | `CrudAccess`/`AuthAccess`/`PhotoAccess`/`ImageUploadSettingsAccess`/`VideoAccess`/`LiveAccess` seams + tokens, DTOs, error stack, `CsrfInterceptor`, `PhotoUrlBuilder`, HTTP impls, `provideHonuwareAccess()` |
| `@honuware/ui/controls` | Schema-driven field controls, `hw-composite-control`, `hw-fk-picker` |
| `@honuware/ui/photos` | `hw-photo-upload` (drag-drop, client resize, deferred/avatar modes, upload-limit check), `prepareImageForUpload()`, `hw-image-upload-settings` |
| `@honuware/ui/auth` | `AuthService`, route guards, `ErrorInterceptor`, login/register/verify pages, `hw-new-password-field`, `AUTH_ROUTES` |
| `@honuware/ui/crud` | The generic table editor: `DatabaseSchemaService`, containers, pages, `CRUD_EDITOR_ROUTES` |
| `@honuware/ui/assistant` | The AI helpdesk's panel: `hw-assistant-dock`, `provideAssistant()` and the adapters' tokens (no internal deps) |
| `@honuware/ui/video` | `hw-video-player` (YouTube or a file, with speed, loop, mirror and chapters), `hw-video-list`, `hw-video-watch` (with what somebody watched and saved), `hw-video-library` with its stack of filters, `hw-video-continue`, `hw-video-saved`, `hw-video-manage` with its form, chapters and share links, `hw-video-categories`, `hw-video-tags` |
| `@honuware/ui/live` | `hw-live-list`, `hw-live-player` (countdown, broadcast, recording), joining on camera (`hw-raise-hand`, `hw-guest-stage`, `hw-guest-view` for OBS), `hw-host-queue` and `hw-host-room` |
| `@honuware/ui/square` | `SquarePaymentService` + `SQUARE_CONFIG` (no internal deps) |
| `@honuware/ui/theming` | `provideHonuwareTheming()`, `SiteBrandingService`: a site's colors, fonts, icon and words on the page (no Angular Material) |
| `@honuware/ui/theming-editor` | `hw-site-theme-editor`, `hw-site-fonts-editor`, `hw-color-picker`: the admin pages that change them |
| `@honuware/ui/testing` | In-memory `MockCrudAccess`/`MockAuthAccess`/`MockPhotoAccess`/`MockImageUploadSettingsAccess`/`MockSiteThemeAccess`/`MockVideoAccess`/`MockLiveAccess` + `FakeVideoMedia`/`FakeLiveMedia`/`FakePeerLinks` + `provideHonuwareAccessMock()` |

## Layering

An entry may import **only the entries below it** — enforced twice: by
ng-packagr's build-time cycle detection **and** by ESLint `no-restricted-imports`
(`eslint.config.mjs`):

```
foundation → access → { controls, photos, auth } → crud
                    → theming → theming-editor (also uses controls + photos)
assistant   (standalone — depends on nothing internal)
video       (on foundation + access + controls)
live        (on foundation + access + video)
square      (standalone — depends on nothing internal)
testing     (depends on access + auth + theming, and on video and live for types)
```

Library code may never import from a consuming app.

## Releasing a new version

Published to the public npm registry as `@honuware/ui` under 0.x semantics.
Releases are cut **by CI on a tag with provenance** (`.github/workflows/ci.yml`) —
never `npm publish` by hand. To cut a release:

```bash
# 1. Bump the version in the PUBLISHED manifest (not the workspace root package.json):
#    projects/honuware-ui/package.json  ->  "version": "0.1.1"
#    (patch for fixes, minor for additive features — 0.x, so no majors yet)

# 2. Commit the bump (and whatever change it ships):
git add -A && git commit -m "Release 0.1.1"
git push

# 3. Tag it, THEN push the tag — these are TWO separate commands.
#    `git tag` creates the tag locally; `git push origin <tag>` uploads it.
#    The tag MUST match the manifest version from step 1 (CI guards this).
git tag v0.1.1            # create the tag first
git push origin v0.1.1   # push the tag -> this is what triggers the publish
```

> **Publishing is a deliberate second step.** A plain `git push` (step 2) only
> runs CI checks — it does **not** publish. Only pushing a `v*` **tag** publishes.
>
> **`error: src refspec v0.1.1 does not match any`** when you run
> `git push origin v0.1.1` means you skipped `git tag v0.1.1` — the tag doesn't
> exist locally yet. Create it first (step 3). To move a tag you already made:
> `git tag -f v0.1.1 && git push -f origin v0.1.1`.

Pushing the tag runs the `verify` job then the `publish` job, which builds
`dist/honuware-ui`, checks the tag matches `dist/honuware-ui/package.json`, and
runs `npm publish --provenance --access public`. Watch it under the repo's
**Actions** tab; when green, `npm view @honuware/ui version` shows the new version.
(npm rejects republishing an existing version, so each release needs a new number.)

**Then upgrade the consumer** (knottyyoga): in that repo's `ui/`, run
`npm install @honuware/ui@<version> --save-exact`, re-run `ng build && ng test`,
and commit `package.json` + `package-lock.json`. (See `ui/README.md` there.)

### Publish gotchas (learned cutting 0.1.0)

- **Auth (`EOTP`):** the CI `NPM_TOKEN` must be a **granular token with the
  "Bypass two-factor authentication (2FA)" box checked** (npm removed legacy
  Automation tokens in Nov 2025; the bypass is a per-token checkbox now).
- **Provenance (`E422`):** `--provenance` requires `projects/honuware-ui/package.json`
  to declare a `repository.url` matching this repo — keep the `repository` field intact.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the layering rule, selector prefix,
test policy, and the local build/test/lint loop.

## License

Apache-2.0 — see [LICENSE](LICENSE) and [NOTICE](NOTICE).
