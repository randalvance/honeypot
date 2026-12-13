# DiffView

What changed in one file, read-only. It fills the panel of a tab and is the sibling of `FileView`.

- Give it the two versions (`content.before`, `content.after`). It works out the lines itself, so it knows nothing about Git.
- The bar matches `FileView`: the path as a breadcrumb heading, the change (Added, Modified, Deleted, Renamed), a `DiffStat`, what is compared (`comparison`: "Working tree vs HEAD"), a `note` when it changed while open, then a Unified and Split switch and your `actions`.
- A removed line has a − in `destructive-foreground` and an added line a + in `success-foreground`. Their line numbers sit on a 15% tint of the same colour. The code itself is never tinted: syntax colours are tuned for `background` and would lose contrast.
- `unified` is one column with removed and added lines interleaved. `split` puts before on the left and after on the right, with a removed line next to the line that replaced it. Pass `layout` and `onLayoutChange` to share one choice across diffs; without them the view keeps its own.
- Three lines of context stay around each change. A longer unchanged stretch folds into a "Show 24 unchanged lines" row that opens in place.
- `previousPath` adds a line under the bar for a rename: the old path, an arrow, the new one. A rename with no edits says "No changes to show".
- `content.type`: `image` shows Before and After side by side with their dimensions; `binary` says "Binary file changed"; `large` says "Large diff not shown" with a "Load anyway" button (`onLoadLarge`).
- `state`: `loading` shows skeleton lines, and `error` says the changes couldn't be loaded, with Retry.
- It is a table with a caption, so assistive technology reads "Added" and "Removed" for each line.

From `libs/ui/src/components/primepaw/diff-view.tsx` in `@primepaw/ui`: `DiffView`, `diffLines`, `countDiff`.
