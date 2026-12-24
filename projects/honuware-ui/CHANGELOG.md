# Changelog

What an app has to know, or change, when it takes a new version of `@honuware/ui`.

## Unreleased

- **Finding videos (0.11.0).** New in `@honuware/ui/video`: `hw-video-library` (the stack of filters, with `hw-video-filter-stack`, `hw-video-filter` and `hw-video-card`), `hw-video-continue`, `hw-video-saved`, `hw-video-categories` and `hw-video-tags`. They need a server with honuware's video library routes. Nothing changes for an app that doesn't use them, except as below.
- **`VideoAccess` has new methods** (the library's questions, progress, saved videos and views, categories, tags and a tag's order). **If your app has its own implementation of `VideoAccess`, add them when you upgrade,** or it won't compile. `MockVideoAccess` has them all.
- **`hw-video-watch` and `hw-video-saved` link with the router**, as `hw-video-list` does. A spec that shows `hw-video-watch` now needs `provideRouter([])`.
- **`hw-video-watch` takes `signedIn`.** With it, the page keeps how far somebody got, opens where they left off, and shows **Save**, **Mark as watched** and **Next in**. Without it nothing changes and nothing is sent.
- **`hw-video-form` has Instructors, Category and Tags** when the server has them, and `hw-video-manage` has a filter stack and **Date** above its list. If your app sets `newDays` on `hw-video-library`, set it on `hw-video-manage` too. **If your app gives the server a studio time zone, give the same one to `hw-video-library`, `hw-video-manage`, `hw-video-continue` and `hw-video-saved` as `timeZone`,** or the date on a card can differ from the one **Date** has it under. `VideoSummary` gains optional `instructors`, `category`, `tags`, `added_at`, `saved`, `finished` and `position_ms`.

- **`VideoPlayerAdapter` has a new method, `openAt`:** where a video that hasn't played yet is to start, without starting it. Only an app with its own player adapter has to add it.
- **A video keeps playing when its viewer's session ends.** Saving how far they got carries the new `SIGNING_OUT_CAN_WAIT`, with which `ErrorInterceptor` lets a request fail without signing anybody out. An app with its own interceptor for a 401 should read it too.
- **`hw-video-watch`'s messages are headings.** When it can't show a video ("This video isn't available.", "The video couldn't be loaded.", "Too many tries. …"), the message is now the page's `h1`, as the video's title is when it can. **If your app adds a heading of its own for that case, remove it when you upgrade,** or the page has two `h1`s. If your app styles `.video-watch__title`, style `.video-watch__message` too.
- **The helpdesk's panel still says what it did for each answer after a reload.** That line is kept in the browser with the open conversation, under the same `localStorage` key, `ASSISTANT_CONVERSATION_STORAGE_KEY` (`hw.assistant.conversation`), so removing the key still forgets all of it. **If your app reads the key's value,** it's no longer always the conversation's id: once something was done it's `{"id":7,"steps":{"100":["Opened a page"]}}`.
- **The helpdesk's confirm card keeps the line breaks in its `lines`.** A text with several lines in it shows each on its own, as `message` already did. An app has nothing to change.
- **Signing in on `hw-login` dismisses a toast that's still showing,** so "Email verified — please log in." no longer follows somebody to the next page. **If your app shows a toast of its own as somebody signs in** (from `AuthService.authData$`, say), show it once the next page has opened, or it goes too.
