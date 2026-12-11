# Dialog

A modal for confirmations and short forms, centered over a 10% black backdrop with a 4px blur.

- Panel: `popover`, `radius-xl`, 16px padding, 384px max width, a 10% hairline ring and a ghost icon-sm close button top right.
- The title is a question ("Delete “Reviewer”?"). The description says what else is affected and whether it can be undone.
- The footer strip (50% `muted`, top border) holds the actions, right-aligned: Cancel (`outline`) and then the action. Use `destructive` for deletes.
- Compose `DialogContent` with a `DialogHeader` (`DialogTitle`, `DialogDescription`) and a `DialogFooter`. The preview opens it non-modally so the page stays usable.

From `libs/ui/src/components/ui/dialog.tsx` in `@primepaw/ui`: `Dialog`, `DialogTrigger`, `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogFooter`, `DialogClose`.
