# FileTree

A folder tree for looking around a set of files. It sits on `sidebar`, in a panel beside what it opens.

- Rows are 26px and 13px, indented 16px a level: a chevron for folders, a 14px icon, then the name. Hover is 60% `sidebar-accent`. The file shown elsewhere (`activeId`) is solid `sidebar-accent`.
- A changed file's name and icon take a color and its row ends in a mono letter: `A` added (`success-foreground`), `M` modified (`warning-foreground`), `D` deleted (`destructive-foreground`, name struck through, can't be opened). The letter is read out as the word. A folder with changes inside ends in a 6px `warning` dot.
- Entries Git ignores are `muted-foreground`.
- A top-level folder can carry a `badge` after its name and is semibold: the branch of a worktree, or "Folder".
- A folder without `children` shows three skeleton rows when opened, until its entries arrive. `error` replaces them with the message in `destructive-foreground` and a Retry button. An empty folder says "Empty folder".
- A click or Space previews a file (`onOpen(node, "preview")`). A double-click or Enter keeps it (`"keep"`).
- `actions` fills two menus with the same items: right-click (Shift+F10) on the row, and a "…" button that shows on hover or focus.
- It is a grid of rows, so each row can hold a real button. Arrow keys move between rows, Right and Left open and close folders, Home and End jump, and typing a name goes to it.
- `trailing` on a node puts something at the end of its row, before the change mark: a `DiffStat`, a size. It isn't interactive.
- It doesn't scroll by itself. Put it in a scrolling container.

From `libs/ui/src/components/primepaw/file-tree.tsx` in `@primepaw/ui`: `FileTree`, `FileChangeMark`. Icons come from `FileTypeGlyph` (`file-icon.tsx`).
