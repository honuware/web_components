# @honuware/ui

Reusable, brand-free Angular UI + server-access framework — the shared component library behind the Knotty Yoga app, packaged for reuse by other Angular apps that talk to a compatible ("honuware") backend.

Published as **nine secondary entry points** under `@honuware/ui/*`; import only what you need — each is independently tree-shakeable (`sideEffects: false`).

## Install

```bash
npm install @honuware/ui
```

Peer dependencies (Angular 21 — install if you don't already have them): `@angular/animations`, `@angular/cdk`, `@angular/common`, `@angular/core`, `@angular/forms`, `@angular/material`, `@angular/router`, and `rxjs`. The library's only runtime dependency is `tslib`.

## Entry points

| Entry | What's in it |
|---|---|
| `@honuware/ui/foundation` | `ToastService`, `hw-confirm-dialog`, fuse animations, microsecond date-formatting utils, `sanitizeReturnUrl`, and the start/end entry rules (`endDateForStartDate`, `endAfterStartTimeMove`, `findStartEndColumns`). No internal deps. |
| `@honuware/ui/access` | The narrow `CrudAccess` / `AuthAccess` / `PhotoAccess` / `ImageUploadSettingsAccess` / `VideoAccess` / `LiveAccess` interfaces + `HONUWARE_*_ACCESS` tokens; framework DTOs (`DatabaseSchema`, `DataResults`, `ColumnDataInfo`, admin/photo types, `UserInfo`/`LoginInfo`…); the RFC 7807 stack (`ProblemDetails`, `ErrorService`); `CsrfInterceptor`; `PhotoUrlBuilder`; the request-serializing proxy + default HTTP implementations; and `provideHonuwareAccess()`. |
| `@honuware/ui/controls` | Schema-driven field controls (`hw-simple-text` / `-long-text` / `-simple-bool` / `-simple-enum` / `-simple-date`), `hw-date-time-pair` (a start and an end entered together), the `hw-composite-control` type dispatcher, and `hw-fk-picker`. |
| `@honuware/ui/photos` | `hw-photo-upload` — drag-drop, client-side resize/re-encode to JPEG, deferred-upload mode, `userMode` avatar path; it says before sending when an image is still over the server's upload limit. `prepareImageForUpload()`, the same shrink step, for an app that sends a file itself. `hw-image-upload-settings`, a card for an admin settings page that sets the upload limit (1–50 MB, 10 MB by default). |
| `@honuware/ui/auth` | `AuthService` + `AuthData`/permission helpers (`hasManageData` among them), the six route guards (`ManageDataGuard` takes the `manage_data` permission, which admin alone doesn't give), `ErrorInterceptor`, the login/register/check-email/verify pages (`hw-login` / `-register` / `-check-email` / `-verify`), the forgot-password pair (`hw-forgot-password` / `-reset-password`), `hw-external-sign-in-buttons` (**Continue with Google** and **Continue with Microsoft**, in each provider's button style, as plain links to the app's shared sign-in address; `externalSignInProvidersFor` turns a studio's `external_sign_in` setting into the buttons to show), the `AUTH_ROUTES` config token, and the `tryTokenLoginInitializer` bootstrap factory. |
| `@honuware/ui/crud` | The generic table editor: `DatabaseSchemaService`, table-binding utils, the `hw-table-view-control` / `hw-composite-row-control` containers (a row's start and end date columns, such as `starts_at_us` and `ends_at_us`, are entered together with `hw-date-time-pair`), the TableView/Edit/New pages, the `CRUD_EDITOR_ROUTES` token, and `hw-developer-tool-banner` (the "edits the raw data, with no undo" warning for the editor's page). |
| `@honuware/ui/video` | The video catalog's components, for a server that has opted into honuware's video routes. Watching: `hw-video-player` (a YouTube video or a file, from the server's playback descriptor, with the same controls for both, including `hw-video-practice-controls` for speed, loop and mirror, and `hw-video-chapters` when the video has any; `[controls]="false"` is the plain player), `hw-video-list` and `hw-video-watch`. Managing: `hw-video-manage`, with `hw-video-form`, `hw-video-chapter-editor` and `hw-video-share-dialog`. Also `parseVideoUrl` and `youtubeEmbedUrl`. |
| `@honuware/ui/live` | Live sessions, for a server that has opted into honuware's live routes. Watching: `hw-live-list` (what is on and coming up, in the visitor's time zone) and `hw-live-player` (the countdown, the broadcast, then the recording, without a reload). Joining on camera: `hw-raise-hand` and `hw-guest-stage`, which `hw-live-player` shows with `joining`, and `hw-guest-view`, one guest's picture for OBS. Hosting: `hw-host-queue` (who asks, who is on stage) and `hw-host-room` (the page the host keeps open, which sends each guest the host's camera and a sound mix without themselves). `PeerLink` is one direct connection, on the browser's own `RTCPeerConnection`. |
| `@honuware/ui/square` | `SquarePaymentService` (Web Payments SDK loader + card tokenizer) behind the `SQUARE_CONFIG` token. Depends on nothing internal. |
| `@honuware/ui/testing` | In-memory mocks for tests — `MockCrudAccess` (schema-driven store), `MockAuthAccess` (session simulator), `MockPhotoAccess`, `MockImageUploadSettingsAccess`, `MockVideoAccess`, `MockLiveAccess`, and `provideHonuwareAccessMock()`. `FakeVideoMedia` is video players that load nothing: provide it for `HONUWARE_VIDEO_MEDIA` in any spec that shows a video. `FakeLiveMedia` (a camera and microphone that aren't there) and `FakePeerLinks` (connections that connect nothing) do the same for `HONUWARE_LIVE_MEDIA` and `HONUWARE_PEER_LINKS` in any spec where somebody joins or hosts. |

**Layering** (an entry may import only the entries below it): foundation → access → {controls, photos, auth} → crud; `video` is on foundation + access + controls; `live` is on foundation + access + video; `square` is standalone; `testing` depends on access + auth, and on video and live for types.

## Configuring the framework

Library components inject **narrow tokens** rather than a concrete client, so you wire them once.

### Server access

```ts
import { provideHonuwareAccess } from '@honuware/ui/access';

providers: [
  // 'http' (default): the built-in request-serializing proxy over the standard
  // honuware endpoints, off a base path (HONUWARE_API_BASE, default '/api').
  provideHonuwareAccess(),
]
```

Or point the `HONUWARE_{CRUD,AUTH,PHOTO,VIDEO,LIVE}_ACCESS` tokens at your own client. For tests, use mock mode:

```ts
import { provideHonuwareAccessMock } from '@honuware/ui/testing';
providers: [provideHonuwareAccessMock({ crud: { schema } })]
```

### Config tokens

- **`AUTH_ROUTES`** (`@honuware/ui/auth`) — where login/register/change-password live + the post-login `returnUrl` allowlist. Guards, the auth pages, and `ErrorInterceptor` read it. Route `forgotPasswordPath` to `ForgotPasswordComponent` and `resetPasswordPath` to `ResetPasswordComponent` to turn on **Forgot password?**; the reset path must match the server's `password_reset_link` setting (default `reset-password`). Register reads `?email=` (pre-fills the field) and `?returnUrl=`, and the login page's **Register** link passes its own `returnUrl` on. The return path is kept in `localStorage` (`hw.auth.returnUrl`) through check-email and activation, which opens in a new tab, and the first sign-in without a `returnUrl` of its own goes there and forgets it. It passes through `sanitizeReturnUrl` when kept and when used.
- **`CRUD_EDITOR_ROUTES`** (`@honuware/ui/crud`) — the base path the generic table editor is mounted at.
- **`SQUARE_CONFIG`** (`@honuware/ui/square`) — the Square `applicationId` / `locationId` / `scriptUrl`.
- **`tryTokenLoginInitializer`** (`@honuware/ui/auth`) — wire into an `APP_INITIALIZER` (`deps: [AuthService]`) for silent re-auth at bootstrap.

Each token has a sensible root-provided default, so the minimal setup is `provideHonuwareAccess()` + a Material theme.

### Videos

Give `hw-video-list` the page a card opens (`watchPage`, default `/videos`), `hw-video-watch` a `videoId` or a `shareToken`, and `hw-video-manage` the page that opens a share link (`sharePage`, default `/videos/shared`; the token goes after it as one more path segment).

YouTube plays in a `https://www.youtube-nocookie.com` frame, controlled by messages, and no YouTube script is loaded. A site's security policy needs that host in `frame-src` and nothing in `script-src`; a video file needs its host in `media-src`.

### Live sessions

Give `hw-live-list` the page a session opens, and `hw-live-player` a `sessionId`; with `joining` it also lets a signed-in viewer ask to join. `hw-guest-view` goes on a bare page that OBS opens as a browser source, with the guest's `viewKey` (`createLiveGuestViewKey` in `LiveAccess` makes one).

The host needs `hw-host-queue` and, while guests are on, `hw-host-room` in a window that stays open. One window at a time can have a session's room. That is checked within one browser, and not between two computers.

Cameras need https (or `localhost`), and a site's `Permissions-Policy` header, if it has one, must allow `camera` and `microphone`. The connections between guests and host are direct, over the STUN or TURN servers the server names, so some networks block them; the components say so.

## Styling

The components use **Angular Material**, so a consumer **must** set up a Material theme — otherwise the components render unstyled:

```scss
// styles.scss
@use '@angular/material' as mat;
// … your mat.theme(...) definition / include
```

You don't need to define any CSS custom properties. The video components and a few others take their colours from `--theme-*` and `--radius-*` where a site defines them, and have fallbacks where it doesn't. Component styles are self-contained (inlined at build); there is no global stylesheet to import.

**Caveat (pre-"Website Makeover").** A handful of component styles still hardcode colors — an M2 indigo/pink palette assumption, plus semantic colors like `#f44336` (errors) and `#d1d5db` (card borders). A consumer whose Material theme differs will see these until the makeover moves them onto theme / CSS-variable hooks.

## License

Apache-2.0
