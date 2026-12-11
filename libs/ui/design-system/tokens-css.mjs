// Compiles design-system/tokens.json to tokens.css, laid out as the Design
// System page compiles it ("tokens.css as compiled" in the type's format.md):
//
//   :root, [data-theme="<first>"] { colors and shadows }
//   [data-theme="<id>"] { what differs from the first theme, and aliases }
//   :root { spacing, radius, size, --font-<key> }
//   .<style> { … } per type style
//   @font-face per font file
//
// The artifact is read-only ("editing": "code"), so the page never writes this
// file: sync-tokens.mjs does, on every `pnpm design-system`.

const escapeName = (name) => name.replace(/\./g, "\\.")
const alias = (value) => (typeof value === "string" ? value.replace(/^\{(.+)\}$/, "var(--$1)") : value)
const length = (value) => (typeof value === "number" ? `${value}px` : value)

/**
 * @param {object} tokens  tokens.json, parsed
 * @param {{ title: string, fontUrl?: (file: string) => string }} options
 *   fontUrl maps a `type.fonts[].file` path to the url written in @font-face.
 *   The default keeps it relative, which resolves next to tokens.css.
 */
export function tokensCss(tokens, { title, fontUrl = (file) => file }) {
  const themes = tokens.color.themes.map((t) => t.id)
  const [first, ...rest] = themes
  const themed = [...tokens.color.tokens, ...(tokens.shadow?.tokens ?? [])]
  const valueIn = (token, theme) =>
    typeof token.value === "string" ? token.value : (token.value[theme] ?? token.value[first])
  const decl = (name, value) => `  --${escapeName(name)}: ${value};`

  const firstBlock = themed.map((t) => decl(t.name, alias(valueIn(t, first))))
  const themeBlocks = rest.map((theme) => {
    const lines = themed
      .filter((t) => {
        const value = valueIn(t, theme)
        return value !== valueIn(t, first) || /^\{.+\}$/.test(value)
      })
      .map((t) => decl(t.name, alias(valueIn(t, theme))))
    return `[data-theme="${theme}"] {\n${lines.join("\n")}\n}`
  })

  const other = Object.entries(tokens)
    .filter(([family, value]) => !["color", "shadow", "type"].includes(family) && Array.isArray(value?.tokens))
    .flatMap(([, family]) => family.tokens)
    .map((t) => decl(t.name, length(typeof t.value === "string" || typeof t.value === "number" ? t.value : t.value[first])))
  const families = Object.entries(tokens.type.families).map(([key, stack]) => `  --font-${key}: ${stack};`)

  const styles = tokens.type.groups.flatMap((group) =>
    group.styles.map((style) => {
      const props = [
        `font-family: var(--font-${style.family ?? group.family});`,
        `font-size: ${length(style.fontSize)};`,
        style.lineHeight != null && `line-height: ${style.lineHeight};`,
        style.fontWeight != null && `font-weight: ${style.fontWeight};`,
        style.letterSpacing != null && `letter-spacing: ${length(style.letterSpacing)};`,
        style.fontStyle && `font-style: ${style.fontStyle};`,
      ].filter(Boolean)
      return `.${escapeName(style.name)} { ${props.join(" ")} }`
    }),
  )

  const fonts = tokens.type.fonts.map((font) =>
    [
      "@font-face {",
      `  font-family: "${font.family}";`,
      `  src: url("${fontUrl(font.file)}") format("woff2");`,
      `  font-weight: ${font.weight};`,
      `  font-style: ${font.style ?? "normal"};`,
      "  font-display: swap;",
      "}",
    ].join("\n"),
  )

  return [
    `/* ${title} — generated from tokens.json */`,
    `:root, [data-theme="${first}"] {\n${firstBlock.join("\n")}\n}`,
    ...themeBlocks,
    `:root {\n${[...other, ...families].join("\n")}\n}`,
    ...styles,
    ...fonts,
    "",
  ].join("\n\n")
}
