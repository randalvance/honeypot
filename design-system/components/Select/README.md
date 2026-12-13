# Select

A dropdown trigger that picks one value from a short list: model, workspace, tracker.

- Trigger: 32px (28px at `sm`), 10px left and 8px right padding, a 16px `muted-foreground` chevron. Placeholder text is `muted-foreground`.
- The list is a `popover` menu with a `shadow-md` and a 10% hairline ring. Items are 14px with 6px padding, and the chosen item shows a trailing check.
- Compose `SelectTrigger` (with a `SelectValue`) and `SelectContent` holding `SelectItem`s; an item may start with an EntityIcon. The preview holds one list open.
- In headers, the app strips the border until hover (`border-transparent`) so the trigger reads as text.

From `libs/ui/src/components/ui/select.tsx` in `@primepaw/ui`: `Select`, `SelectTrigger`, `SelectValue`, `SelectContent`, `SelectItem`, `SelectGroup`, `SelectLabel`, `SelectSeparator`.
