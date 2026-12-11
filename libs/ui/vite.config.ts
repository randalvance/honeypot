import { readFileSync } from "node:fs"
import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

const here = import.meta.dirname
const pkg = JSON.parse(readFileSync(path.join(here, "package.json"), "utf8")) as {
  dependencies: Record<string, string>
  peerDependencies: Record<string, string>
}
// Every dependency stays external, including deep imports (`shiki/core`, `motion/react`).
const external = [...Object.keys(pkg.dependencies), ...Object.keys(pkg.peerDependencies), "react/jsx-runtime"]
const isExternal = (id: string) => external.some((dep) => id === dep || id.startsWith(`${dep}/`))

// Used by the library build and by Storybook (which loads this file).
export default defineConfig({
  root: here,
  plugins: [react(), tailwindcss()],
  resolve: {
    // `@ui/*` → src/*, the alias in components.json and tsconfig.json.
    alias: [{ find: /^@ui\//, replacement: `${path.resolve(here, "src")}/` }],
  },
  build: {
    outDir: path.join(here, "dist"),
    emptyOutDir: true,
    sourcemap: true,
    // Lets the CSS entry below be emitted as its own styles.css.
    cssCodeSplit: true,
    lib: {
      entry: {
        index: path.resolve(here, "src/index.ts"),
        // Precompiled CSS (Tailwind + tokens + themes + fonts) for apps without Tailwind.
        styles: path.resolve(here, "src/styles.css"),
      },
      formats: ["es"],
    },
    rolldownOptions: {
      external: isExternal,
    },
  },
})
