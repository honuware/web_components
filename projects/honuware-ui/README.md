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
| `@honuware/ui/access` | The narrow `CrudAccess` / `AuthAccess` / `PhotoAccess` / `ImageUploadSettingsAccess` interfaces + `HONUWARE_*_ACCESS` tokens; framework DTOs (`DatabaseSchema`, `DataResults`, `ColumnDataInfo`, admin/photo types, `UserInfo`/`LoginInfo`…); the RFC 7807 stack (`ProblemDetails`, `ErrorService`); `CsrfInterceptor`; `PhotoUrlBuilder`; the request-serializing proxy + default HTTP implementations; and `provideHonuwareAccess()`. |
| `@honuware/ui/controls` | Schema-driven field controls (`hw-simple-text` / `-long-text` / `-simple-bool` / `-simple-enum` / `-simple-date`), `hw-date-time-pair` (a start and an end entered together), the `hw-composite-control` type dispatcher, and `hw-fk-picker`. |
| `@honuware/ui/photos` | `hw-photo-upload` — drag-drop, client-side resize/re-encode to JPEG, deferred-upload mode, `userMode` avatar path; it says before sending when an image is still over the server's upload limit. `prepareImageForUpload()`, the same shrink step, for an app that sends a file itself. `hw-image-upload-settings`, a card for an admin settings page that sets the upload limit (1–50 MB, 10 MB by default). |
| `@honuware/ui/auth` | `AuthService` + `AuthData`/permission helpers (`hasManageData` among them), the six route guards (`ManageDataGuard` takes the `manage_data` permission, which admin alone doesn't give), `ErrorInterceptor`, the login/register/check-email/verify pages (`hw-login` / `-register` / `-check-email` / `-verify`), the forgot-password pair (`hw-forgot-password` / `-reset-password`), `hw-external-sign-in-buttons` (**Continue with Google** and **Continue with Microsoft**, in each provider's button style, as plain links to the app's shared sign-in address; `externalSignInProvidersFor` turns a studio's `external_sign_in` setting into the buttons to show), the `AUTH_ROUTES` config token, and the `tryTokenLoginInitializer` bootstrap factory. |
| `@honuware/ui/crud` | The generic table editor: `DatabaseSchemaService`, table-binding utils, the `hw-table-view-control` / `hw-composite-row-control` containers (a row's start and end date columns, such as `starts_at_us` and `ends_at_us`, are entered together with `hw-date-time-pair`), the TableView/Edit/New pages, the `CRUD_EDITOR_ROUTES` token, and `hw-developer-tool-banner` (the "edits the raw data, with no undo" warning for the editor's page). |
| `@honuware/ui/assistant` | The AI helpdesk's panel, for a server with honuware's assistant routes: `hw-assistant-dock` (docked beside the page, floating over it, or a full-screen sheet on phones), the conversation in it with its confirm cards, and the runner that opens pages, fills forms, points at buttons and adds to the cart through the app's adapters. `provideAssistant()` wires it. Depends on nothing internal. |
| `@honuware/ui/square` | `SquarePaymentService` (Web Payments SDK loader + card tokenizer) behind the `SQUARE_CONFIG` token. Depends on nothing internal. |
| `@honuware/ui/testing` | In-memory mocks for tests — `MockCrudAccess` (schema-driven store), `MockAuthAccess` (session simulator), `MockPhotoAccess`, `MockImageUploadSettingsAccess`, and `provideHonuwareAccessMock()`. |

**Layering** (an entry may import only the entries below it): foundation → access → {controls, photos, auth} → crud; `assistant` and `square` are standalone; `testing` depends on access + auth.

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

A link in a reply is a link only when `GET /api/assistant/routes` lists its page for this person; any other is plain text, and so is all HTML. A confirm card shows `title`, and where the server sends them `lines`, `affected`, `unaffected`, `notifies` (lists of text) and `message`. A cart action is `{ type: 'add_to_cart', lines: [...] }`, its lines for the app's cart adapter to read.

## Styling

The components use **Angular Material**, so a consumer **must** set up a Material theme — otherwise the components render unstyled:

```scss
// styles.scss
@use '@angular/material' as mat;
// … your mat.theme(...) definition / include
```

You don't need to define any CSS custom properties. The assistant's panel and a few others take their colors from `--theme-*` and `--radius-*` where a site defines them, and have fallbacks where it doesn't. Component styles are self-contained (inlined at build); there is no global stylesheet to import.

**Caveat (pre-"Website Makeover").** A handful of component styles still hardcode colors — an M2 indigo/pink palette assumption, plus semantic colors like `#f44336` (errors) and `#d1d5db` (card borders). A consumer whose Material theme differs will see these until the makeover moves them onto theme / CSS-variable hooks.

## License

Apache-2.0
