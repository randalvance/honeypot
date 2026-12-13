# FileView

One file, read-only: where it is, whether it changed, and its contents. It fills the panel of a tab.

- A 36px bar on `background` with a hairline under it, 12px text. The path is a breadcrumb in `muted-foreground` with chevrons; the file's name is last, in `foreground` and medium. It is the view's heading.
- After the path: the change, as a mono letter and the word (Added in `success-foreground`, Modified in `warning-foreground`), then a `note` with an `info` dot when the file changed while open ("Tester updated this"). The note is announced.
- `actions` go at the end of the bar: an "Open in …" ghost button and a "…" menu. Markdown adds a Preview and Source switch before them.
- Code and text are highlighted with line numbers, 13px on a 20px line, and scroll both ways. Markdown renders in a 768px column. An image is centered on a checkerboard with its dimensions and size under it.
- `content.type: "none"` is for a binary file or one too large to load: "No preview for this file", the reason and size, and a Copy path button.
- `state`: `loading` shows skeleton lines, `error` says the file couldn't be loaded with a Retry button, and `deleted` says the file was deleted and to close the tab.

From `libs/ui/src/components/primepaw/file-view.tsx` in `@primepaw/ui`: `FileView`.
