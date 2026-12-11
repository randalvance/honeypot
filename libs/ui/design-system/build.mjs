// Builds the Design System artifact's component files from @primepaw/ui:
//
//   design-system/components/bundle.js        every library export as window.Primepaw
//   design-system/components/bundle.css       the library's Tailwind build (no font files)
//   design-system/components/lib/react.js     React as window.React
//   design-system/components/lib/react-dom.js react-dom + react-dom/client as window.ReactDOM
//
// Each is one classic script (IIFE), the format the Design System page loads
// before the previews. Run with `pnpm design-system` from the repo root.
import { readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { build } from "vite"

const here = import.meta.dirname
const libRoot = path.resolve(here, "..")
const outDir = path.resolve(libRoot, "../../design-system/components")
const NAMESPACE = "Primepaw"
// Scripts load in this order on the page: React, then ReactDOM, then the bundle.
// Later scripts take React from the globals the earlier ones set, through
// CommonJS stand-ins (an external would leave `require("react")` in the
// CommonJS parts of react-dom and the libraries).
const fromGlobal = (find, file) => ({ find, replacement: path.join(here, "shims", file) })
const globalReact = fromGlobal(/^react$/, "react-global.cjs")
const globalReactDom = [fromGlobal(/^react-dom$/, "react-dom-global.cjs"), fromGlobal(/^react-dom\/client$/, "react-dom-global.cjs")]

// Design-system-only stand-ins that keep bundle.js under 6 MB (see each file).
const shims = [
  { find: /^shiki$/, replacement: path.join(here, "shims/shiki.mjs") },
  { find: /^mermaid$/, replacement: path.join(here, "shims/mermaid.mjs") },
]

async function buildScript({ entry, fileName, name = "_lib", globals = [], css = false }) {
  await build({
    configFile: false,
    root: libRoot,
    logLevel: "warn",
    plugins: [react(), ...(css ? [tailwindcss()] : [])],
    resolve: { alias: [{ find: /^@ui\//, replacement: `${path.join(libRoot, "src")}/` }, ...globals, ...shims] },
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      outDir,
      emptyOutDir: false,
      minify: true,
      sourcemap: false,
      // Keep fonts, images and wasm inside the one script.
      assetsInlineLimit: () => true,
      lib: {
        entry: path.join(here, entry),
        formats: ["iife"],
        name,
        fileName: () => fileName,
        cssFileName: "bundle",
      },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  })
}

// The page inlines these scripts, so they must not contain a literal `</script`
// or `<!--`, and the artifact service refuses files containing U+FFFD (the
// replacement character), which some dependencies use in strings. All three
// only occur inside strings or regexes, where the escapes mean the same thing.
function makeInlineSafe(file, header = "") {
  const full = path.join(outDir, file)
  const code = readFileSync(full, "utf8")
    .replaceAll("</script", "<\\/script")
    .replaceAll("<!--", "\\x3C!--")
    .replaceAll("�", "\\uFFFD")
  writeFileSync(full, header + code)
  return code.length
}

rmSync(path.join(outDir, "lib"), { recursive: true, force: true })

await buildScript({ entry: "react.ts", fileName: "lib/react.js" })
await buildScript({ entry: "react-dom.ts", fileName: "lib/react-dom.js", globals: [globalReact] })
await buildScript({
  entry: "entry.ts",
  fileName: "bundle.js",
  name: NAMESPACE,
  globals: [globalReact, ...globalReactDom],
  css: true,
})

// The page lists components in this header's order. Each has a card under
// design-system/components/<Name>/.
const components = JSON.parse(readFileSync(path.join(here, "components.json"), "utf8"))
const header = `/* @ds-bundle: ${JSON.stringify({ format: 4, namespace: NAMESPACE, components: Object.keys(components).map((name) => ({ name })) })} */\n`

const sizes = {
  "lib/react.js": makeInlineSafe("lib/react.js"),
  "lib/react-dom.js": makeInlineSafe("lib/react-dom.js"),
  "bundle.js": makeInlineSafe("bundle.js", header),
  "bundle.css": readFileSync(path.join(outDir, "bundle.css"), "utf8").length,
}
for (const [file, size] of Object.entries(sizes)) {
  console.log(`${file.padEnd(18)} ${(size / 1024).toFixed(0).padStart(6)} KB`)
}
if (sizes["bundle.js"] > 6 * 1024 * 1024) throw new Error("bundle.js is over the page's 6 MB limit")

await import("./write-types.mjs")
await import("./sync-tokens.mjs")
