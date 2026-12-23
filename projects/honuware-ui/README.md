# @honuware/ui

Reusable, brand-free Angular UI + server-access framework — the shared component library behind the Knotty Yoga app, packaged for reuse by other Angular apps that talk to a compatible ("honuware") backend.

Published as **ten secondary entry points** under `@honuware/ui/*`; import only what you need — each is independently tree-shakeable (`sideEffects: false`).

## Install

```bash
npm install @honuware/ui
```

Peer dependencies (Angular 21 — install if you don't already have them): `@angular/animations`, `@angular/cdk`, `@angular/common`, `@angular/core`, `@angular/forms`, `@angular/material`, `@angular/router`, and `rxjs`. The library's only runtime dependency is `tslib`.

## Entry points

| Entry | What's in it |
|---|---|
| `@honuware/ui/foundation` | `ToastService`, `hw-confirm-dialog`, fuse animations, microsecond date-formatting utils, `sanitizeReturnUrl`, and the start/end entry rules (`endDateForStartDate`, `endAfterStartTimeMove`, `findStartEndColumns`). No internal deps. |
| `@honuware/ui/access` | The narrow `CrudAccess` / `AuthAccess` / `PhotoAccess` / `ImageUploadSettingsAccess` interfaces + `HONUWARE_*_ACCESS` tokens; framework DTOs (`DatabaseSchema`, `DataResults`, `ColumnDataInfo`, admin/photo types, `UserInfo`/`LoginInfo`…); the RFC 7807 stack (`ProblemDetails`, `ErrorService`); `CsrfInterceptor`; `PhotoUrlBuilder`; the request-serializing proxy + default HTTP implementations; and `provideHonuwareAccess()`. |
| `@honuware/ui/controls` | Schema-driven field controls (`hw-simple-text` / `-long-text` / `-simple-bool` / `-simple-enum` / `-simple-date`), `hw-date-time-pair` (a start and an end entered together), the `hw-composite-control` type dispatcher, and `hw-fk-picker`. |
| `@honuware/ui/photos` | `hw-photo-upload` — drag-drop, client-side resize/re-encode to JPEG, deferred-upload mode, `userMode` avatar path; it says before sending when an image is still over the server's upload limit. `prepareImageForUpload()`, the same shrink step, for an app that sends a file itself. `hw-image-upload-settings`, a card for an admin settings page that sets the upload limit (1–50 MB, 10 MB by default). |
| `@honuware/ui/auth` | `AuthService` + `AuthData`/permission helpers (`hasManageData` among them), the six route guards (`ManageDataGuard` takes the `manage_data` permission, which admin alone doesn't give), `ErrorInterceptor`, the login/register/check-email/verify pages (`hw-login` / `-register` / `-check-email` / `-verify`), the forgot-password pair (`hw-forgot-password` / `-reset-password`), `hw-external-sign-in-buttons` (**Continue with Google** and **Continue with Microsoft**, in each provider's button style, as plain links to the app's shared sign-in address; `externalSignInProvidersFor` turns a studio's `external_sign_in` setting into the buttons to show), the `AUTH_ROUTES` config token, and the `tryTokenLoginInitializer` bootstrap factory. |
| `@honuware/ui/crud` | The generic table editor: `DatabaseSchemaService`, table-binding utils, the `hw-table-view-control` / `hw-composite-row-control` containers (a row's start and end date columns, such as `starts_at_us` and `ends_at_us`, are entered together with `hw-date-time-pair`), the TableView/Edit/New pages, the `CRUD_EDITOR_ROUTES` token, and `hw-developer-tool-banner` (the "edits the raw data, with no undo" warning for the editor's page). |
| `@honuware/ui/square` | `SquarePaymentService` (Web Payments SDK loader + card tokenizer) behind the `SQUARE_CONFIG` token. Depends on nothing internal. |
| `@honuware/ui/theming` | A site's look on the page: `provideHonuwareTheming()`, and `SiteBrandingService`, which applies the colors, fonts, icon and tab title an administrator chose and gives the app the site's name, words and images. No Angular Material, as every visitor downloads it. See [Theming](#theming). |
| `@honuware/ui/theming-editor` | The pages that change it: `hw-site-theme-editor` (words, colors with their contrast, fonts, and the whole look as a file) and `hw-site-fonts-editor` (font services, families and uploaded font files), with `hw-color-picker`. |
| `@honuware/ui/testing` | In-memory mocks for tests — `MockCrudAccess` (schema-driven store), `MockAuthAccess` (session simulator), `MockPhotoAccess`, `MockImageUploadSettingsAccess`, `MockSiteThemeAccess` (a site's look), and `provideHonuwareAccessMock()`. |

**Layering** (an entry may import only the entries below it): foundation → access → {controls, photos, auth} → crud; access → theming → theming-editor (which also uses controls and photos); `square` is standalone; `testing` depends on access + auth + theming.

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

Or point the three `HONUWARE_{CRUD,AUTH,PHOTO}_ACCESS` tokens at your own client. For tests, use mock mode:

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

## Styling

The components use **Angular Material**, so a consumer **must** set up a Material theme — otherwise the components render unstyled:

```scss
// styles.scss
@use '@angular/material' as mat;
// … your mat.theme(...) definition / include
```

Only the two theming editors read CSS custom properties: the site's own `--theme-*` roles, with Material's system colors where there are none. For everything else you don't need to define any `--vars`. Component styles are self-contained (inlined at build); there is no global stylesheet to import.

**Caveat (pre-"Website Makeover").** A handful of component styles still hardcode colors — an M2 indigo/pink palette assumption, plus semantic colors like `#f44336` (errors) and `#d1d5db` (card borders). A consumer whose Material theme differs will see these until the makeover moves them onto theme / CSS-variable hooks.

## License

Apache-2.0
