# BranchRef

A branch's name, wherever one is shown.

- The 16px branch icon in `muted-foreground`, then the name as a 12px mono chip on `muted` with a 4px radius.
- `into` adds the branch it merges into: "`chore/react-19-3` into `main`".
- A long name truncates inside its chip, and the pair wraps onto a second line.
- `hideIcon` drops the icon when one is already next to it, such as in a section heading.

From `libs/ui/src/components/primepaw/branch-ref.tsx` in `@primepaw/ui`: `BranchRef`.
