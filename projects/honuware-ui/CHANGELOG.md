# Changelog

What an app has to know, or change, when it takes a new version of `@honuware/ui`.

## Unreleased

- **`hw-video-watch`'s messages are headings.** When it can't show a video ("This video isn't available.", "The video couldn't be loaded.", "Too many tries. …"), the message is now the page's `h1`, as the video's title is when it can. **If your app adds a heading of its own for that case, remove it when you upgrade,** or the page has two `h1`s. If your app styles `.video-watch__title`, style `.video-watch__message` too.
