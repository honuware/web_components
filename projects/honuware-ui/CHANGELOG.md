# Changelog

What an app has to know, or change, when it takes a new version of `@honuware/ui`.

## Unreleased

- **`hw-video-watch`'s messages are headings.** When it can't show a video ("This video isn't available.", "The video couldn't be loaded.", "Too many tries. …"), the message is now the page's `h1`, as the video's title is when it can. **If your app adds a heading of its own for that case, remove it when you upgrade,** or the page has two `h1`s. If your app styles `.video-watch__title`, style `.video-watch__message` too.
- **The helpdesk's panel still says what it did for each answer after a reload.** That line is kept in the browser with the open conversation, under the same `localStorage` key, `ASSISTANT_CONVERSATION_STORAGE_KEY` (`hw.assistant.conversation`), so removing the key still forgets all of it. **If your app reads the key's value,** it's no longer always the conversation's id: once something was done it's `{"id":7,"steps":{"100":["Opened a page"]}}`.
