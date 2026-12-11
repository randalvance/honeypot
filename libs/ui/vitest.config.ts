import path from "node:path"
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin"
import { playwright } from "@vitest/browser-playwright"
import { defineConfig, mergeConfig } from "vitest/config"

import viteConfig from "./vite.config"
import { themes } from "./src/themes/registry"

// Every story is a test: it must render without errors, pass its `play`
// function (if any) and pass the axe accessibility checks (a11y.test).
// Each story runs once per theme (a project per theme, e.g. `storybook:nord`),
// because contrast depends on the theme's colors. Run one theme with
// `vitest run --project storybook:nord`.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      projects: themes.map((theme) => ({
        extends: true,
        plugins: [
          storybookTest({
            configDir: path.join(import.meta.dirname, ".storybook"),
            storybookScript: "pnpm storybook --no-open",
          }),
        ],
        test: {
          name: `storybook:${theme.id}`,
          // Read by .storybook/preview.tsx to pick the theme the stories render in.
          env: { VITE_STORYBOOK_THEME: theme.id },
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({}),
            instances: [{ browser: "chromium" }],
          },
        },
      })),
    },
  }),
)
