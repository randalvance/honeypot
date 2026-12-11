/**
 * Mock file contents for the workspace folders. Only the files a thread talks
 * about are written out; the rest get a short stand-in from `stubFor`.
 */

/* ── Storefront Web ───────────────────────────────────────────────────── */

export const checkoutSpecBase = `import { expect, test } from "@playwright/test"

import { signIn } from "./support/auth"

test.describe("checkout", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, "shopper@primepaw.test")
    await page.goto("/cart")
  })

  test("shows the order total with tax", async ({ page }) => {
    await page.getByRole("button", { name: "Checkout" }).click()
    await page.getByLabel("Postcode").fill("94103")

    // Flaky since #1412: tax is fetched after the first render.
    await page.waitForTimeout(500)
    await expect(page.getByTestId("order-total")).toHaveText("$42.00")
  })

  test("completes with a saved card", async ({ page }) => {
    await page.getByRole("button", { name: "Checkout" }).click()
    await expect(page.frameLocator("#payment").getByText("Visa •••• 4242")).toBeVisible()
    await page.getByRole("button", { name: "Pay now" }).click()
    await expect(page).toHaveURL(/\\/orders\\/\\d+/)
  })
})
`

/** The same test in the worktree, as Tester left it. `profile` is the network profile it throttles to. */
export const checkoutSpecFixed = (profile: "slow-3g" | "fast-3g" = "slow-3g", note = "") => `import { expect, test } from "@playwright/test"

import { signIn } from "./support/auth"
import { throttle } from "./support/throttle"

test.describe("checkout", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, "shopper@primepaw.test")
    await page.goto("/cart")
  })

  test("shows the order total with tax", async ({ page }) => {
    // Reproduces the CI failure locally: the tax request takes over a second.
    await throttle(page, "${profile}")
    await page.getByRole("button", { name: "Checkout" }).click()

    const tax = page.waitForResponse((res) => res.url().includes("/api/tax") && res.ok())
    await page.getByLabel("Postcode").fill("94103")
    await tax
${note}
    await expect(page.getByTestId("order-total")).toHaveText("$42.00")
  })

  test("completes with a saved card", async ({ page }) => {
    await page.getByRole("button", { name: "Checkout" }).click()
    await expect(page.frameLocator("#payment").getByText("Visa •••• 4242")).toBeVisible()
    await page.getByRole("button", { name: "Pay now" }).click()
    await expect(page).toHaveURL(/\\/orders\\/\\d+/)
  })
})
`

export const throttleTs = `import type { Page } from "@playwright/test"

const profiles = {
  "slow-3g": { downloadThroughput: (500 * 1024) / 8, uploadThroughput: (500 * 1024) / 8, latency: 400 },
  "fast-3g": { downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8, latency: 150 },
} as const

export type NetworkProfile = keyof typeof profiles

/** Slow the page's network down, the way CI's shared runners do. Chromium only. */
export async function throttle(page: Page, profile: NetworkProfile) {
  const client = await page.context().newCDPSession(page)
  await client.send("Network.enable")
  await client.send("Network.emulateNetworkConditions", { offline: false, ...profiles[profile] })
}
`

export const waitForTaxTs = `import type { Page } from "@playwright/test"

/** Resolves once the tax for the current cart has come back. Start it before the action that asks for tax. */
export function waitForTax(page: Page) {
  return page.waitForResponse((res) => res.url().includes("/api/tax") && res.ok())
}
`

export const authSupportTs = `import type { Page } from "@playwright/test"

/** Signs in through the API and stores the session cookie, so tests skip the login form. */
export async function signIn(page: Page, email: string) {
  const res = await page.request.post("/api/test/session", { data: { email } })
  if (!res.ok()) throw new Error(\`Could not sign in as \${email}: \${res.status()}\`)
}
`

export const playwrightConfig = (retries: number, trace: string) => `import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? ${retries} : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    trace: "${trace}",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "pnpm start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
  },
})
`

export const useOrderTotalTs = `"use client"

import { useQuery } from "@tanstack/react-query"

import { fetchTax } from "./tax"

export interface OrderLine {
  sku: string
  quantity: number
  unitPrice: number
}

/**
 * The order's subtotal, tax and total. Tax is fetched once the postcode is
 * known (#1412), so \`total\` is undefined until that request settles.
 */
export function useOrderTotal(lines: OrderLine[], postcode: string | undefined) {
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)

  const tax = useQuery({
    queryKey: ["tax", postcode, subtotal],
    queryFn: () => fetchTax({ postcode: postcode!, subtotal }),
    enabled: Boolean(postcode),
    staleTime: 60_000,
  })

  return {
    subtotal,
    tax: tax.data?.amount,
    total: tax.data ? subtotal + tax.data.amount : undefined,
    isLoading: tax.isLoading,
  }
}
`

export const taxTs = `export interface TaxQuote {
  amount: number
  rate: number
  jurisdiction: string
}

export async function fetchTax(input: { postcode: string; subtotal: number }): Promise<TaxQuote> {
  const res = await fetch("/api/tax", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  })
  if (!res.ok) throw new Error(\`Tax lookup failed: \${res.status}\`)
  return res.json()
}
`

export const orderSummaryTsx = `"use client"

import { PriceTag } from "@/components/PriceTag"

import { useOrderTotal, type OrderLine } from "./useOrderTotal"

export function OrderSummary({ lines, postcode }: { lines: OrderLine[]; postcode?: string }) {
  const { subtotal, tax, total, isLoading } = useOrderTotal(lines, postcode)

  return (
    <dl className="order-summary">
      <dt>Subtotal</dt>
      <dd>
        <PriceTag amount={subtotal} />
      </dd>
      <dt>Tax</dt>
      <dd>{isLoading ? "Calculating…" : tax === undefined ? "Enter a postcode" : <PriceTag amount={tax} />}</dd>
      <dt>Total</dt>
      <dd data-testid="order-total">{total === undefined ? "—" : <PriceTag amount={total} />}</dd>
    </dl>
  )
}
`

export const appearanceTsx = `"use client"

import { useTheme } from "@/lib/theme"

const options = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const

/** Settings → Appearance. The choice is saved per user and applied before first paint. */
export function Appearance() {
  const { theme, setTheme } = useTheme()

  return (
    <fieldset className="settings-section">
      <legend>Appearance</legend>
      {options.map((option) => (
        <label key={option.value}>
          <input type="radio" name="theme" value={option.value} checked={theme === option.value} onChange={() => setTheme(option.value)} />
          {option.label}
        </label>
      ))}
    </fieldset>
  )
}
`

export const webReadme = `# Storefront Web

The customer-facing shop: catalogue, cart and checkout. Next.js 16 with the app router.

## Running it

\`\`\`bash
pnpm install
pnpm dev        # http://localhost:3000
\`\`\`

Copy \`.env.example\` to \`.env.local\` and fill in the payments sandbox keys first.

## Tests

| Command | What it runs |
| --- | --- |
| \`pnpm test\` | Unit tests (Vitest) |
| \`pnpm e2e\` | Playwright against a local build |
| \`pnpm e2e --project=mobile\` | The same tests at phone size |

Every pull request that changes what a customer sees needs a Playwright test.

## Layout

- \`src/app\`: routes.
- \`src/checkout\`: order totals, tax and the payment step.
- \`src/components\`: shared components. UI primitives come from \`shared-ui\`.
- \`src/legacy\`: the old cart. **Don't change it without asking**: three partners still embed it.
- \`e2e\`: Playwright tests, with fixtures and helpers in \`e2e/support\`.
`

export const webPackageJson = `{
  "name": "@primepaw/web",
  "version": "4.18.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "test": "vitest run",
    "e2e": "playwright test",
    "lint": "oxlint"
  },
  "dependencies": {
    "@primepaw/shared-ui": "workspace:*",
    "@tanstack/react-query": "^5.90.2",
    "next": "16.2.1",
    "react": "19.3.1",
    "react-dom": "19.3.1"
  },
  "devDependencies": {
    "@playwright/test": "1.65.2",
    "typescript": "~6.0.2",
    "vitest": "5.1.2"
  }
}
`

/* ── Shared UI ────────────────────────────────────────────────────────── */

export const sharedUiReadme = `# shared-ui

Buttons, badges and toasts shared by the storefront and the admin app.

Import from the package root:

\`\`\`tsx
import { Button } from "@primepaw/shared-ui"
\`\`\`

Colors come from \`src/tokens.css\`. Don't hard-code a hex value in a component.
`

/* ── Orders API ───────────────────────────────────────────────────────── */

export const migration0087 = `-- 0087_add_fulfillment_status.sql
-- Adds fulfillment tracking to orders.

ALTER TABLE orders
  ADD COLUMN fulfillment_status text NOT NULL DEFAULT 'pending';

-- Replaced by the status index below.
DROP INDEX IF EXISTS idx_orders_customer_created;

CREATE INDEX CONCURRENTLY idx_orders_fulfillment_status
  ON orders (fulfillment_status)
  WHERE fulfillment_status <> 'delivered';
`

export const ordersQueryGo = `package orders

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// ordersWithItems lists a customer's orders, newest first, with their line items.
// It relies on an index on (customer_id, created_at DESC).
const ordersWithItems = \`
SELECT o.id, o.created_at, o.fulfillment_status, i.sku, i.quantity, i.unit_price
FROM orders o
JOIN order_items i ON i.order_id = o.id
WHERE o.customer_id = $1
ORDER BY o.created_at DESC
LIMIT $2\`

type Row struct {
	ID        string
	CreatedAt time.Time
	Status    string
	SKU       string
	Quantity  int
	UnitPrice int64
}

func ListWithItems(ctx context.Context, db *pgxpool.Pool, customerID string, limit int) ([]Row, error) {
	rows, err := db.Query(ctx, ordersWithItems, customerID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []Row
	for rows.Next() {
		var r Row
		if err := rows.Scan(&r.ID, &r.CreatedAt, &r.Status, &r.SKU, &r.Quantity, &r.UnitPrice); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}
`

export const loginLimiterGo = `package middleware

import (
	"net"
	"net/http"
	"sync"
	"time"
)

// LoginLimiter allows five attempts a minute from one IP address.
// It is the only rate limiter in the service: the public API has none.
type LoginLimiter struct {
	mu   sync.Mutex
	seen map[string][]time.Time
}

func NewLoginLimiter() *LoginLimiter {
	return &LoginLimiter{seen: map[string][]time.Time{}}
}

func (l *LoginLimiter) Wrap(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip, _, _ := net.SplitHostPort(r.RemoteAddr)
		if !l.allow(ip, time.Now()) {
			w.Header().Set("Retry-After", "60")
			http.Error(w, "too many attempts", http.StatusTooManyRequests)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (l *LoginLimiter) allow(ip string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	recent := l.seen[ip][:0]
	for _, t := range l.seen[ip] {
		if now.Sub(t) < time.Minute {
			recent = append(recent, t)
		}
	}
	if len(recent) >= 5 {
		l.seen[ip] = recent
		return false
	}
	l.seen[ip] = append(recent, now)
	return true
}
`

export const apiReadme = `# Orders API

The Go service behind \`/api/orders\`, refunds and sessions.

\`\`\`bash
make dev     # runs on :8080 against the local Postgres
make test    # run this before proposing a merge
\`\`\`

Migrations live in \`db/migrations\`. On a large table, create indexes with \`CREATE INDEX CONCURRENTLY\`.

The p95 budget for \`/api/orders\` is **150ms**.
`

/* ── Infrastructure ───────────────────────────────────────────────────── */

export const rdsMainTf = `resource "aws_db_instance" "orders" {
  identifier     = "\${var.environment}-orders"
  engine         = "postgres"
  engine_version = "17.4"
  instance_class = var.instance_class

  allocated_storage     = 100
  max_allocated_storage = 500
  storage_type          = "gp3"
  storage_encrypted     = true

  db_subnet_group_name   = var.subnet_group
  vpc_security_group_ids = var.security_group_ids

  backup_retention_period = var.environment == "production" ? 14 : 3
  deletion_protection     = var.environment == "production"
  skip_final_snapshot     = var.environment != "production"

  tags = {
    Service     = "orders"
    Environment = var.environment
  }
}
`

export const infraReadme = `# Infrastructure

Terraform 1.12 with Terragrunt. One folder per environment under \`environments/\`, shared modules under \`modules/\`.

- **Never apply to production from a laptop.** Plans only; the pipeline applies.
- A change to staging needs a CloudTrail check first, so drift isn't mistaken for a diff.

\`\`\`bash
cd environments/staging
terragrunt plan
\`\`\`
`

/* ── Design System ────────────────────────────────────────────────────── */

export const dsButtonTsx = `import type { ButtonHTMLAttributes } from "react"

type Variant = "primary" | "secondary" | "danger"

// TODO(tokens): these should come from src/tokens/colors.css.
const background: Record<Variant, string> = {
  primary: "#2563eb",
  secondary: "#e5e7eb",
  danger: "#dc2626",
}

const foreground: Record<Variant, string> = {
  primary: "#ffffff",
  secondary: "#111827",
  danger: "#ffffff",
}

export function Button({ variant = "primary", style, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      style={{
        background: background[variant],
        color: foreground[variant],
        borderRadius: "var(--radius-md)",
        padding: "6px 12px",
        ...style,
      }}
    />
  )
}
`

export const dsReadme = `# Design System

Tokens and components for every Primepaw product.

- All colors come from \`src/tokens/colors.css\`. Components must not hard-code a hex value.
- Every component needs a Storybook story and passes the accessibility checks.

\`\`\`bash
pnpm storybook
\`\`\`
`

/* ── Stand-ins ────────────────────────────────────────────────────────── */

const pascal = (name: string) =>
  name
    .replace(/\.[^.]+$/, "")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join("")
const camel = (name: string) => {
  const p = pascal(name)
  return p ? p[0].toLowerCase() + p.slice(1) : "value"
}

/** Plausible contents for a file nobody wrote out by hand, from its path. */
export function stubFor(path: string): string {
  const name = path.split("/").pop() ?? path
  const ext = name.includes(".") ? (name.split(".").pop() ?? "") : name.toLowerCase()
  const folder = path.split("/").slice(-2, -1)[0] ?? "app"
  switch (ext) {
    case "tsx":
      return name.includes(".stories.")
        ? `import type { Meta, StoryObj } from "@storybook/react"\n\nimport { ${pascal(name.replace(".stories", ""))} } from "./${name.replace(".stories.tsx", "")}"\n\nconst meta = { component: ${pascal(name.replace(".stories", ""))} } satisfies Meta<typeof ${pascal(name.replace(".stories", ""))}>\nexport default meta\n\nexport const Default: StoryObj<typeof meta> = {}\n`
        : `import type { ReactNode } from "react"\n\nexport interface ${pascal(name)}Props {\n  children?: ReactNode\n  className?: string\n}\n\nexport function ${pascal(name)}({ children, className }: ${pascal(name)}Props) {\n  return (\n    <div className={className} data-component="${camel(name)}">\n      {children}\n    </div>\n  )\n}\n`
    case "ts":
      return name.endsWith(".spec.ts") || name.endsWith(".test.ts")
        ? `import { expect, test } from "@playwright/test"\n\ntest("${name.replace(/\.(spec|test)\.ts$/, "")} loads", async ({ page }) => {\n  await page.goto("/${name.replace(/\.(spec|test)\.ts$/, "")}")\n  await expect(page.getByRole("main")).toBeVisible()\n})\n`
        : `/** ${pascal(name)} helpers for ${folder}. */\nexport interface ${pascal(name)}Options {\n  locale?: string\n  signal?: AbortSignal\n}\n\nexport function ${camel(name)}(input: string, options: ${pascal(name)}Options = {}) {\n  const { locale = "en-US" } = options\n  return input.trim().toLocaleLowerCase(locale)\n}\n`
    case "js":
      return `// Legacy module. Partners still embed this: ask before changing it.\n(function (window) {\n  function ${camel(name)}(el) {\n    this.el = el\n    this.items = []\n  }\n\n  ${camel(name)}.prototype.add = function (sku, quantity) {\n    this.items.push({ sku: sku, quantity: quantity || 1 })\n  }\n\n  window.${pascal(name)} = ${camel(name)}\n})(window)\n`
    case "go":
      return name.endsWith("_test.go")
        ? `package ${folder}\n\nimport "testing"\n\nfunc Test${pascal(name.replace("_test", ""))}(t *testing.T) {\n\tt.Run("returns newest first", func(t *testing.T) {\n\t\t// Covered by the integration suite: make test\n\t})\n}\n`
        : `package ${folder}\n\nimport (\n\t"context"\n\t"net/http"\n)\n\n// ${pascal(name)} wires ${name.replace(".go", "")} into the service.\ntype ${pascal(name)} struct {\n\tnext http.Handler\n}\n\nfunc (h *${pascal(name)}) ServeHTTP(w http.ResponseWriter, r *http.Request) {\n\tctx := context.WithValue(r.Context(), ctxKey("${camel(name)}"), true)\n\th.next.ServeHTTP(w, r.WithContext(ctx))\n}\n\ntype ctxKey string\n`
    case "sql":
      return `-- ${name}\n\nALTER TABLE orders\n  ADD COLUMN IF NOT EXISTS ${camel(name.replace(/^\d+_/, "")).replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)} text;\n`
    case "json":
      return name === "tsconfig.json"
        ? `{\n  "compilerOptions": {\n    "target": "ES2023",\n    "module": "ESNext",\n    "moduleResolution": "Bundler",\n    "jsx": "preserve",\n    "strict": true,\n    "noEmit": true,\n    "paths": { "@/*": ["./src/*"] }\n  },\n  "include": ["src", "e2e"]\n}\n`
        : name === "package.json"
          ? `{\n  "name": "${folder}",\n  "version": "1.0.0",\n  "main": "index.js",\n  "license": "MIT"\n}\n`
          : `[\n  { "id": "ord_1042", "sku": "LEASH-RED-M", "quantity": 1, "unitPrice": 1800 },\n  { "id": "ord_1043", "sku": "BOWL-STEEL-L", "quantity": 2, "unitPrice": 1200 }\n]\n`
    case "yml":
    case "yaml":
      return `name: ${name.replace(/\.ya?ml$/, "")}\n\non:\n  pull_request:\n  push:\n    branches: [main]\n\njobs:\n  ${name.replace(/\.ya?ml$/, "")}:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v5\n      - uses: pnpm/action-setup@v4\n      - run: pnpm install --frozen-lockfile\n      - run: pnpm ${name.startsWith("e2e") ? "e2e" : "test"}\n`
    case "tf":
      return `variable "environment" {\n  type        = string\n  description = "staging or production"\n}\n\nvariable "instance_class" {\n  type    = string\n  default = "db.t4g.medium"\n}\n`
    case "hcl":
      return `include "root" {\n  path = find_in_parent_folders()\n}\n\ninputs = {\n  environment = "${folder}"\n}\n`
    case "css":
      return `:root {\n  --color-brand: #2563eb;\n  --color-danger: #dc2626;\n  --radius-md: 6px;\n}\n\nbody {\n  margin: 0;\n  font-family: Inter, system-ui, sans-serif;\n}\n`
    case "md":
      return `# ${name.replace(".md", "")}\n\nNotes for ${folder}.\n`
    case "sh":
      return `#!/usr/bin/env bash\nset -euo pipefail\n\n# Lists preview stacks whose pull request closed more than 14 days ago.\naws cloudformation list-stacks --stack-status-filter CREATE_COMPLETE \\\n  --query "StackSummaries[?starts_with(StackName, 'preview-pr-')].StackName" --output text\n`
    case "mod":
      return `module github.com/primepaw/api\n\ngo 1.25\n\nrequire (\n\tgithub.com/jackc/pgx/v5 v5.7.4\n\tgithub.com/go-chi/chi/v5 v5.2.1\n)\n`
    case "makefile":
      return `.PHONY: dev test\n\ndev:\n\tgo run ./cmd/api\n\ntest:\n\tgo test ./...\n`
    case "dockerfile":
      return `FROM golang:1.25 AS build\nWORKDIR /src\nCOPY . .\nRUN go build -o /out/api ./cmd/api\n\nFROM gcr.io/distroless/base-debian12\nCOPY --from=build /out/api /api\nENTRYPOINT ["/api"]\n`
    case "gitignore":
      return `node_modules\n.next\ndist\n.env.local\nplaywright-report\ntest-results\n`
    case "local":
    case "env":
      return `PAYMENTS_PUBLIC_KEY=pk_test_••••••••\nPAYMENTS_SECRET_KEY=sk_test_••••••••\nTAX_API_URL=http://localhost:8080/api/tax\n`
    default:
      return `${name}\n`
  }
}

/** A stand-in picture: an inline SVG, so nothing is fetched. */
export const picture = (hue: number, w: number, h: number) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="hsl(${hue} 70% 42%)"/><circle cx="${w * 0.78}" cy="${h * 0.28}" r="${h * 0.38}" fill="hsl(${hue} 80% 58%)"/><rect x="${w * 0.08}" y="${h * 0.6}" width="${w * 0.44}" height="${h * 0.09}" rx="${h * 0.02}" fill="#fff"/><rect x="${w * 0.08}" y="${h * 0.74}" width="${w * 0.28}" height="${h * 0.05}" rx="${h * 0.015}" fill="hsl(${hue} 90% 88%)"/></svg>`,
  )}`

/** The orders fixture the checkout tests load. The fixed test needs the tax lines. */
export const ordersFixture = (withTax: boolean) => `{
  "customer": { "id": "cus_8842", "postcode": "94107" },
  "orders": [
    {
      "id": "ord_1041",
      "lines": [
        { "sku": "TEE-BLK-M", "name": "Everyday tee", "quantity": 2, "unitPrice": 18.0 },
        { "sku": "CAP-NVY", "name": "Dad cap", "quantity": 1, "unitPrice": 14.0 }
      ],
      "subtotal": 50.0${withTax ? `,
      "tax": { "rate": 0.0825, "amount": 4.13 },
      "total": 54.13` : ""}
    },
    {
      "id": "ord_1042",
      "lines": [{ "sku": "MUG-WHT", "name": "Enamel mug", "quantity": 4, "unitPrice": 9.5 }],
      "subtotal": 38.0${withTax ? `,
      "tax": { "rate": 0.0825, "amount": 3.14 },
      "total": 41.14` : ""}
    }
  ]
}
`

export const retrySupportTs = `import type { Page } from "@playwright/test"

/** Reload and try again when the total hasn't appeared. Hides the race instead of fixing it. */
export async function retryUntilTotal(page: Page, attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    const total = await page.getByTestId("order-total").textContent()
    if (total && total !== "$0.00") return total
    await page.reload()
    await page.waitForTimeout(1500)
  }
  throw new Error("The order total never appeared")
}
`

export const migration0088 = `-- 0088_restore_orders_customer_created_idx.sql
-- 0087 dropped this index by mistake. Without it, GET /api/orders scans the table.
-- CONCURRENTLY keeps writes going while it builds, so this can't run in a transaction.

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_customer_created
  ON orders (customer_id, created_at DESC);

ANALYZE orders;
`

export const runbookOnCall = `# On call

Who to page, and in what order.

1. The primary, through PagerDuty.
2. The secondary, after 10 minutes with no acknowledgement.
3. The infrastructure lead, for anything that touches production data.

## Before you change anything

- Check CloudTrail for who changed it last.
- Plans only against production. Applies go through the release train.
`

export const runbookIncident = `# RDS failover, 2 November 2026

**Impact:** 4 minutes of failed writes to orders.

## What happened

A minor version upgrade started inside the maintenance window and the writer failed over. The API's pool held dead connections for longer than the failover took.

## What we changed

- The pool now drops a connection after one failed health check.
- Upgrades are announced in #infra a day ahead.
`
