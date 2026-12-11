# DiffStat

The size of a change: lines added and removed, as `+14 −9`.

- 12px mono with tabular figures. Added is `success-foreground`, removed is `destructive-foreground`.
- A side with nothing is left out: `+12`, `−48`. When neither side has any, it reads `+0 −0` in `muted-foreground`.
- Assistive technology hears the words: "14 lines added, 9 lines removed".
- Put it at the end of a file row (the `trailing` slot of a `FileTree` node), a commit, or a summary line.

From `libs/ui/src/components/primepaw/diff-stat.tsx` in `@primepaw/ui`: `DiffStat`.
