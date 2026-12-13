# PromptInput

The Triage composer: a prompt and nothing else, with mic and send as round buttons bottom right.

- A `card` surface with an `input` border, `radius-2xl` and `shadow-sm`. On focus it gets the 3px `ring` halo. Text is 15px, and the field is at least 56px tall.
- The default placeholder is "Ask Triage anything — it picks the workspace, agent and model". Deliberately, there are no workspace, agent or model pickers: Triage decides.
- Mic is a ghost icon-sm `PromptInputButton`, and send is `PromptInputSubmit` (`status` switches it to stop). While listening it turns `destructive` with a stop square, and the footer shows five pulsing `destructive` bars and "Listening…".
- Send is a `primary` icon-sm button with an up arrow, and turns into a stop square while a reply streams.
- On the home screen it sits in a 672px column (`content-home`) under the `display` question.

From `libs/ui/src/components/ai-elements/prompt-input.tsx` in `@primepaw/ui`: `PromptInput`, `PromptInputBody`, `PromptInputTextarea`, `PromptInputFooter`, `PromptInputTools`, `PromptInputButton`, `PromptInputSubmit`.
