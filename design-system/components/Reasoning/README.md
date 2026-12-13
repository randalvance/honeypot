# Reasoning

A collapsible "Thought for N seconds" line above an assistant reply, holding the model's reasoning in `muted-foreground`.

- The trigger is 14px `muted-foreground` with a brain icon and a chevron, and turns `foreground` on hover.
- While streaming, the label is a Shimmer reading "Thinking...". After that it reads "Thought for N seconds".
- Keep it collapsed by default. The reasoning supports the answer and never replaces it.

From `libs/ui/src/components/ai-elements/reasoning.tsx` in `@primepaw/ui`: `Reasoning`, `ReasoningTrigger`, `ReasoningContent`.
