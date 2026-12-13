# CodeBlock

A bordered code panel with a language header, a copy button and syntax colors taken from the `syntax-*` tokens, so it recolors with the theme.

- The header is 12px `muted-foreground` on 80% `muted`, with the language or filename in mono. The body is 14px JetBrains Mono on `syntax-background`, with 16px padding.
- Line numbers are optional: 32px wide, right-aligned, at 50% `muted-foreground`.
- Highlighting is Shiki with a CSS-variables theme. In this system's bundle Shiki carries TypeScript, TSX, JavaScript, JSX, JSON, shell, CSS, YAML and diff; other languages show as plain text. The app has every language.

From `libs/ui/src/components/ai-elements/code-block.tsx` in `@primepaw/ui`: `CodeBlock`, `CodeBlockHeader`, `CodeBlockTitle`, `CodeBlockFilename`, `CodeBlockActions`, `CodeBlockCopyButton`.
