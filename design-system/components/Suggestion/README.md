# Suggestion

A pill-shaped prompt starter under the home composer; clicking it sends the text as a message.

- An `outline` sm Button with `radius-full` and 16px side padding. Group several in `Suggestions` (8px gap).
- The consumer provides `suggestion` (the exact text that will be sent) and `onClick(suggestion)`.
- Write each one the way a person would type it: "Fix the flaky checkout e2e test". No trailing period, and keep it under about 45 characters.
- Show three or four at a time, only on the empty home screen.

From `libs/ui/src/components/ai-elements/suggestion.tsx` in `@primepaw/ui`: `Suggestions`, `Suggestion`.
