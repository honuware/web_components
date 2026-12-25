# @honuware/ui

Reusable, brand-free Angular UI + server-access framework — the shared component library behind the Knotty Yoga app, packaged for reuse by other Angular apps that talk to a compatible ("honuware") backend.

Published as **thirteen secondary entry points** under `@honuware/ui/*`; import only what you need — each is independently tree-shakeable (`sideEffects: false`).

## Install

```bash
npm install @honuware/ui
```

Peer dependencies (Angular 21 — install if you don't already have them): `@angular/animations`, `@angular/cdk`, `@angular/common`, `@angular/core`, `@angular/forms`, `@angular/material`, `@angular/router`, and `rxjs`. The library's own runtime dependencies, which npm installs with it, are `tslib` and the password meter's `@zxcvbn-ts/core`, `@zxcvbn-ts/language-common` and `@zxcvbn-ts/language-en` (loaded only when somebody starts to choose a password).

## Entry points

| Entry | What's in it |
|---|---|
| `@honuware/ui/foundation` | `ToastService`, `hw-confirm-dialog`, fuse animations, microsecond date-formatting utils, `sanitizeReturnUrl`, and the start/end entry rules (`endDateForStartDate`, `endAfterStartTimeMove`, `findStartEndColumns`). No internal deps. |
| `@honuware/ui/access` | The narrow `CrudAccess` / `AuthAccess` / `PhotoAccess` / `ImageUploadSettingsAccess` / `VideoAccess` / `LiveAccess` interfaces + `HONUWARE_*_ACCESS` tokens; framework DTOs (`DatabaseSchema`, `DataResults`, `ColumnDataInfo`, admin/photo types, `UserInfo`/`LoginInfo`…); the RFC 7807 stack (`ProblemDetails`, `ErrorService`); `CsrfInterceptor`; `PhotoUrlBuilder`; the request-serializing proxy + default HTTP implementations; and `provideHonuwareAccess()`. |
| `@honuware/ui/controls` | Schema-driven field controls (`hw-simple-text` / `-long-text` / `-simple-bool` / `-simple-enum` / `-simple-date`), `hw-date-time-pair` (a start and an end entered together), the `hw-composite-control` type dispatcher, and `hw-fk-picker`. |
| `@honuware/ui/photos` | `hw-photo-upload` — drag-drop, client-side resize/re-encode to JPEG, deferred-upload mode, `userMode` avatar path; it says before sending when an image is still over the server's upload limit. `prepareImageForUpload()`, the same shrink step, for an app that sends a file itself. `hw-image-upload-settings`, a card for an admin settings page that sets the upload limit (1–50 MB, 10 MB by default). |
| `@honuware/ui/auth` | `AuthService` + `AuthData`/permission helpers (`hasManageData` among them), the six route guards (`ManageDataGuard` takes the `manage_data` permission, which admin alone doesn't give), `ErrorInterceptor`, the login/register/check-email/verify pages (`hw-login` / `-register` / `-check-email` / `-verify`), the forgot-password pair (`hw-forgot-password` / `-reset-password`), `hw-new-password-field` (a form control for choosing a password, with the server's rules and a strength meter), `hw-external-sign-in-buttons` (**Continue with Google** and **Continue with Microsoft**, in each provider's button style, as plain links to the app's shared sign-in address; `externalSignInProvidersFor` turns a studio's `external_sign_in` setting into the buttons to show), the `AUTH_ROUTES` config token, and the `tryTokenLoginInitializer` bootstrap factory. |
| `@honuware/ui/crud` | The generic table editor: `DatabaseSchemaService`, table-binding utils, the `hw-table-view-control` / `hw-composite-row-control` containers (a row's start and end date columns, such as `starts_at_us` and `ends_at_us`, are entered together with `hw-date-time-pair`), the TableView/Edit/New pages, the `CRUD_EDITOR_ROUTES` token, and `hw-developer-tool-banner` (the "edits the raw data, with no undo" warning for the editor's page). |
| `@honuware/ui/assistant` | The AI helpdesk's panel, for a server with honuware's assistant routes: `hw-assistant-dock` (docked beside the page, floating over it, or a full-screen sheet on phones), the conversation in it with its confirm cards, and the runner that opens pages, fills forms, points at buttons and adds to the cart through the app's adapters. `provideAssistant()` wires it. Depends on nothing internal. |
| `@honuware/ui/video` | The video catalog's components, for a server that has opted into honuware's video routes. Watching: `hw-video-player` (a YouTube video or a file, from the server's playback descriptor, with the same controls for both, including `hw-video-practice-controls` for speed, loop and mirror, and `hw-video-chapters` when the video has any; `[controls]="false"` is the plain player), `hw-transcript-panel` (what is said, beside the player), `hw-video-list` and `hw-video-watch`. Finding: `hw-video-library` (a stack of filters the visitor builds, with `hw-video-filter-stack`, `hw-video-filter` and `hw-video-card` in it), `hw-video-transcript-search` (where a search's words are said), `hw-video-continue` and `hw-video-saved`. Managing: `hw-video-manage`, with `hw-video-form`, `hw-video-chapter-editor` and `hw-video-share-dialog`, and `hw-video-categories` and `hw-video-tags`. Also `parseVideoUrl` and `youtubeEmbedUrl`. |
| `@honuware/ui/live` | Live sessions, for a server that has opted into honuware's live routes. Watching: `hw-live-list` (what is on and coming up, in the visitor's time zone) and `hw-live-player` (the countdown, the broadcast, then the recording, without a reload). Joining on camera: `hw-raise-hand` and `hw-guest-stage`, which `hw-live-player` shows with `joining`, and `hw-guest-view`, one guest's picture for OBS. Hosting: `hw-host-queue` (who asks, who is on stage) and `hw-host-room` (the page the host keeps open, which sends each guest the host's camera and a sound mix without themselves). `PeerLink` is one direct connection, on the browser's own `RTCPeerConnection`. |
| `@honuware/ui/square` | `SquarePaymentService` (Web Payments SDK loader + card tokenizer) behind the `SQUARE_CONFIG` token. Depends on nothing internal. |
| `@honuware/ui/theming` | A site's look on the page: `provideHonuwareTheming()`, and `SiteBrandingService`, which applies the colors, fonts, icon and tab title an administrator chose and gives the app the site's name, words and images. No Angular Material, as every visitor downloads it. See [Theming](#theming). |
| `@honuware/ui/theming-editor` | The pages that change it: `hw-site-theme-editor` (words, colors with their contrast, fonts, and the whole look as a file) and `hw-site-fonts-editor` (font services, families and uploaded font files), with `hw-color-picker`. |
| `@honuware/ui/testing` | In-memory mocks for tests — `MockCrudAccess` (schema-driven store), `MockAuthAccess` (session simulator), `MockPhotoAccess`, `MockImageUploadSettingsAccess`, `MockSiteThemeAccess` (a site's look), `MockVideoAccess`, `MockLiveAccess`, and `provideHonuwareAccessMock()`. `FakeVideoMedia` is video players that load nothing: provide it for `HONUWARE_VIDEO_MEDIA` in any spec that shows a video. `FakeLiveMedia` (a camera and microphone that aren't there) and `FakePeerLinks` (connections that connect nothing) do the same for `HONUWARE_LIVE_MEDIA` and `HONUWARE_PEER_LINKS` in any spec where somebody joins or hosts. |

**Layering** (an entry may import only the entries below it): foundation → access → {controls, photos, auth} → crud; access → theming → theming-editor (which also uses controls and photos); `video` is on foundation + access + controls; `live` is on foundation + access + video; `assistant` and `square` are standalone; `testing` depends on access + auth + theming, and on video and live for types.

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

### The assistant

`@honuware/ui/assistant` is the panel for a server with honuware's `/api/assistant/*` routes. The app gives it the server access and the adapters to its own pages; leave out the ones it has no use for, and the assistant is told the site can't do that.

```ts
import { AssistantDockComponent, provideAssistant } from '@honuware/ui/assistant';

@Component({
  selector: 'app-helpdesk',
  imports: [AssistantDockComponent],
  template: '<hw-assistant-dock [privacyPolicyUrl]="null"></hw-assistant-dock>',
  styles: ':host { display: contents; }',
  providers: [HelpdeskApi, HelpdeskNavigation, HelpdeskCart, provideAssistant({
    api: HelpdeskApi, navigation: HelpdeskNavigation, cart: HelpdeskCart,
    // forms, anchors, pageContext
  })],
})
export class HelpdeskComponent {}
```

- **Load it on first open.** Provided in a component like this one that is itself loaded lazily, none of it is in the app's first download. Until then the app shows a small button of its own; to open the panel once it's loaded, call `AssistantDockService.open()` on the component's injector. Whether it was open before a reload is `open` in `localStorage`'s `hw.assistant.dock`, under 1,024 px always closed.
- **Keep that component in the shell,** outside the router's outlet: the conversation lives as long as it does. Call `AssistantService.reset()` at sign-out: it forgets the conversation, drops the page actions still to run and closes the panel, which loads for the next person when they open it.
- **Where it goes:** straight after the page's own area, in a flex container below the header. It puts itself on its side with `order`; the container turns to a column for the top and bottom:

```scss
.shell-body {
  display: flex;
  position: relative; // the floating panel and the button are placed in it

  &:has(.assistant-dock--docked:is(.assistant-dock--top, .assistant-dock--bottom)) {
    flex-direction: column;
  }
}

.page-area {
  flex: 1;
  min-width: 0;
  min-height: 0;
}
```

- **CSS variables,** each with a default: `--assistant-panel-z` (200: above sticky bars, below menus), `--assistant-sheet-z` (1050: the phone's sheet, over the header), and `--assistant-launcher-bottom` and `--assistant-launcher-right` (16px), to keep the button clear of a bar along the bottom.
- **Icons** need the Material Icons font, as the sign-in pages do.

A link in a reply is a link only when `GET /api/assistant/routes` lists its page for this person; any other is plain text, and so is all HTML. A confirm card shows `title`, and where the server sends them `lines`, `affected`, `unaffected`, `notifies` (lists of text) and `message`. Line breaks inside a text of `lines` and in `message` are kept. A cart action is `{ type: 'add_to_cart', lines: [...] }`, its lines for the app's cart adapter to read.

## Theming

A honuware server keeps a site's look: its colors, shapes and type as CSS custom properties, its fonts, its images and its words. Theming puts that look on the page and gives administrators two pages to change it. An app that doesn't call `provideHonuwareTheming()` is unchanged.

**1. Turn it on.** The app then starts in the look the browser saw last time, and in the server's as soon as it answers. If it doesn't answer, the app still starts, in the look it has.

```ts
import { provideHonuwareTheming } from '@honuware/ui/theming';

providers: [
  provideHonuwareAccess(),
  provideHonuwareTheming(),
]
```

| Option | Default | |
|---|---|---|
| `storageKey` | `honuwareSiteInfo` | The localStorage key the look is remembered under. |
| `homeScreenIcon` | `false` | Use the home-screen icon the server makes from the logo. It needs a server with `/api/site_icon/<size>`. |
| `loadAtStartup` | `true` | `false` leaves calling `SiteBrandingService.load()` to the app. |
| `access` | the server | Another `SiteThemeAccess`, such as `new MockSiteThemeAccess()` from `@honuware/ui/testing`, to run with no server. |

**2. Define the defaults, and use them.** The server sends only what the site has changed, so the app's stylesheet has a value for each role, under the server's names:

```scss
:root {
  --palette-primary-400: #5e2a8c;
  --theme-primary: var(--palette-primary-400);
  --theme-on-primary: #ffffff;
  --theme-inverse-surface: #2b1640; // the header band, and the phone's own bar
  --font-body: Inter, system-ui, sans-serif;
  // Material's buttons follow the site's color too:
  --mat-sys-primary: var(--theme-primary);
  --mat-sys-on-primary: var(--theme-on-primary);
}
```

**3. Show its name, words and images.** Each is empty until the site has one, so give your own:

```ts
branding = inject(SiteBrandingService);
// {{ branding.config.content.site_hero_headline || 'Welcome' }}
```

`config$` is the same as an observable. The tab title and icon are set for you; a title a page sets for itself is kept.

**4. Add the admin pages,** loaded only when they're opened, on routes only administrators reach:

```ts
{
  path: 'admin/site-look',
  canActivate: [AdminGuard],
  loadComponent: () => import('./site-look.component').then((m) => m.SiteLookComponent),
}
```

```html
<hw-site-theme-editor fontsLink="/admin/fonts" [hiddenFields]="['site_membership_blurb']">
  <!-- Optional: a tab of your own. -->
  <ng-template hwSiteThemeTab="Pictures"><app-pictures /></ng-template>
</hw-site-theme-editor>

<hw-site-fonts-editor themeLink="/admin/site-look" />
```

They need `provideRouter()` for their links, and the Material Icons font.

**What the server can do to the page.** Only set a custom property (`--…`), to a color, length, weight or font name; load a font from `https://` or `/api/site_font_face/`; and load an image from `https://` or `/api/site_asset/`. Anything else it sends is left out.

### Videos

Give `hw-video-list` the page a card opens (`watchPage`, default `/videos`), `hw-video-watch` a `videoId` or a `shareToken`, and `hw-video-manage` the page that opens a share link (`sharePage`, default `/videos/shared`; the token goes after it as one more path segment). `hw-video-watch` draws the page's `h1`: the video's title, or the message when it can't show one, so the page needs no heading of its own.

#### Finding videos

`hw-video-library` is the Videos page for a server with honuware's library routes. The visitor adds filters (**Instructor**, **Category**, **Tag**, **New Videos**, and **Haven't Watched** and **Saved** when `signedIn`), each narrowing the one before; the choices picked become groups to open, and the innermost group has a **Date** to pick a year, month and day in. Put it on a routed page: it keeps the stack, the search and what is open in the address (`stack`, `q`, `open`), so Back and a shared link bring the same view. Give it `watchPage`, `pageSize`, `newDays` (your app's setting for how long a video is new), `timeZone` (the studio's, as `America/New_York`, the same one your app gives the server; `UTC` without it, as on the server) and `signedIn`; signed in it also offers **Save this view**, and emits `viewSaved`. A **Haven't Watched** or **Saved** in the address of somebody who isn't signed in is left out.

```html
<hw-video-continue [signedIn]="signedIn()" />
<hw-video-library [signedIn]="signedIn()" watchPage="/videos" />
```

- `hw-video-continue` is a row of the videos somebody started and hasn't finished. It shows nothing when there are none.
- `hw-video-saved` is the **Saved** page: saved videos, and saved views that open `libraryPage` with their stack and search.
- `hw-video-watch` with `signedIn` keeps how far somebody got (about every 15 seconds, on pause and on leaving), opens where they left off with **Start over**, and has **Save**, **Mark as watched** and **Next in** a tag's order. Pass the `tag` query parameter a card's link carries as `tagId`, so that **Next in** follows the tag whose group they came from. Signed out, or from a share link, none of that shows and nothing about the viewer is sent. The position is sent as the tab closes too, but a browser may drop a request made then.
- `hw-video-player` has `startAt` (seconds), `seekTo()`, `openAt()` and `playFrom()`, and the outputs `position` and `startRefused` (`startAt` is past the end), for a page of your own.

#### What is said in the videos

For a server with honuware's transcript routes (`34d40e1` or later).

- `hw-video-watch` shows a video's transcript beside the player, or under it where the two don't fit side by side. It follows the video, a click on a line plays from there, and it has a search of its own. When somebody scrolls it, it stops following until they press **Follow the video**. It is never in front of any part of the player. A video without a transcript looks as it did, and so does one opened from a share link, for which the server doesn't give it.
- `hw-video-watch` takes `startAt`, the second to open at, as a number or as an address has it. Give it the address's `t`, so that `/videos/7?t=65` opens video 7 at 1:05. It comes before where somebody left off, and a new `t` moves the video that is showing. One past the video's end counts as none.
- `hw-video-library` with `searchTranscripts` also looks for a search in what is said, and lists the lines above the videos. Each is a link to the watch page with its second in `t`, so set `startAt` there first.
- `hw-video-transcript-search` is that list by itself, for a `search` somebody has finished typing: the server counts the searches that find nothing.
- `hw-transcript-panel` is the panel by itself, for a page of your own: give it `lines`, `language` and a `player`, which is a `hw-video-player` or anything with an `adapter` and a `playFrom()`. Place it beside the player, never over it: YouTube doesn't allow that.

```html
<hw-video-watch [videoId]="id()" [startAt]="t()" [signedIn]="signedIn()" />
<hw-video-library searchTranscripts [signedIn]="signedIn()" />
```

For managers: `hw-video-form` has **Instructors**, **Category** and **Tags**; `hw-video-categories` and `hw-video-tags` manage those lists, and **Put in order** on a tag sets the order its videos show in (drag, or the **Up** and **Down** buttons). `hw-video-manage` has the filter stack, **Haven't Watched** with it (and **Saved**, when the server says of each video whether it's saved), and **Date** above its list; give it `newDays` and `timeZone` too, so **New Videos** and **Date** mean the same there. `hw-video-continue` and `hw-video-saved` take both for their cards. For an instructor who doesn't manage videos, give `hw-video-manage` their `instructorPersonId` (it then lists their videos that are on the site, with **Edit** and **Chapters** only) and `hw-video-tags` `[canManage]="false"` (only **Put in order**).

`hw-video-filter-stack` is the row of filters by itself, for a list of your own: give it `filters` and a `suggest` function, and `suggestFromVideos` and `filterVideosByStack` do both over videos you already have. With `signedIn` it offers **Haven't Watched** and **Saved**; set `[offerSaved]="false"` if your videos don't have `saved`, or that filter leaves none.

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

You don't need to define any CSS custom properties. The assistant's panel, the video components, the two theming editors and a few others take their colors from the site's `--theme-*` roles (and `--radius-*`) where a site defines them, and have fallbacks where it doesn't (the editors use Material's system colors). Component styles are self-contained (inlined at build); there is no global stylesheet to import.

**Caveat (pre-"Website Makeover").** A handful of component styles still hardcode colors — an M2 indigo/pink palette assumption, plus semantic colors like `#f44336` (errors) and `#d1d5db` (card borders). A consumer whose Material theme differs will see these until the makeover moves them onto theme / CSS-variable hooks.

## License

Apache-2.0
