# CheckList

The checks on a change, such as a CI run.

- A 12px medium heading in `muted-foreground` counts them: "Checks · 5 of 5 passed". A failure leads the count ("1 of 4 failed"), then anything running ("2 of 4 running"). `title` replaces the word "Checks".
- Under it, a bordered list with hairlines between rows. Each `CheckRow` is a 14px status icon, the name, then the status in words and its duration in `muted-foreground`.
- Passed is a `success` check, failed a `destructive` cross, running an `info` spinner, skipped a `muted-foreground` dash. The word is always there, so colour never carries it alone.
- A check with `href` links its name to the log, in a new tab.
- It renders nothing when there are no checks. Use `CheckRow` on its own inside a list you draw yourself.

From `libs/ui/src/components/primepaw/check-list.tsx` in `@primepaw/ui`: `CheckList`, `CheckRow`, `checkSummary`.
