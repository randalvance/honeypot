// Renders every design-system/components/<Name>/preview.html in headless
// Chromium the way the Design System page does (tokens.css as published, bundle.css, the
// libraries, bundle.js, then the preview) and fails on a script error, a
// React error or an empty preview.
//
//   node design-system/check.mjs [--theme <id>] [--screenshots <dir>]
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { tokensCss } from "./tokens-css.mjs";

const { values: args } = parseArgs({
	options: { theme: { type: "string" }, screenshots: { type: "string" } },
});
const here = import.meta.dirname;
const dsRoot = path.resolve(here, "../../../design-system");
const components = path.join(dsRoot, "components");
const read = (file) => readFileSync(path.join(dsRoot, file), "utf8");

const tokens = JSON.parse(read("tokens.json"));
const theme = args.theme ?? tokens.color.themes[0].id;
const head = `<style>${tokensCss(tokens, { title: tokens.name, fontUrl: (file) => path.join(dsRoot, file) })}</style>
<style>${read("components/bundle.css")}</style>
<script>${read("components/lib/react.js")}</script>
<script>${read("components/lib/react-dom.js")}</script>
<script>${read("components/bundle.js")}</script>`;

const tmp = mkdtempSync(path.join(os.tmpdir(), "ds-check-"));
if (args.screenshots) mkdirSync(args.screenshots, { recursive: true });
const browser = await chromium.launch();
const failures = [];
const names = readdirSync(components).filter((n) =>
	existsSync(path.join(components, n, "preview.html")),
);

for (const name of names) {
	const preview = readFileSync(
		path.join(components, name, "preview.html"),
		"utf8",
	);
	const height = Number(
		/height=(\d+)/.exec(preview.split("\n")[0])?.[1] ?? 120,
	);
	const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(preview)?.[1] ?? preview;
	const extraHead = /<head[^>]*>([\s\S]*)<\/head>/i.exec(preview)?.[1] ?? "";
	const file = path.join(tmp, `${name}.html`);
	writeFileSync(
		file,
		`<!doctype html><html data-theme="${theme}"><head><meta charset="utf-8">${head}${extraHead}</head><body>${body}</body></html>`,
	);

	const page = await browser.newPage({
		viewport: { width: 960, height: Math.max(height, 200) },
	});
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	await page.goto(`file://${file}`);
	await page.waitForTimeout(name === "Cover" ? 100 : 1000);
	// Content in #root, or portaled to <body> (dialogs, menus).
	const rendered = await page.evaluate(() =>
		[...document.body.querySelectorAll("*")].some(
			(el) =>
				!["SCRIPT", "STYLE"].includes(el.tagName) &&
				el.id !== "root" &&
				el.getBoundingClientRect().height > 0,
		),
	);
	if (!rendered) errors.push("nothing rendered");
	if (args.screenshots)
		await page.screenshot({
			path: path.join(args.screenshots, `${name}.png`),
			fullPage: true,
		});
	await page.close();
	if (errors.length) failures.push(`${name}: ${errors.join(" | ")}`);
	console.log(`${errors.length ? "✗" : "✓"} ${name}`);
}

await browser.close();
if (failures.length) {
	console.error(
		`\n${failures.length} preview(s) failed in ${theme}:\n${failures.join("\n")}`,
	);
	process.exit(1);
}
console.log(`\nAll ${names.length} previews render in ${theme}.`);
