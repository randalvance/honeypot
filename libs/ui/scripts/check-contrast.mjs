// Checks non-text contrast (WCAG 2.2 SC 1.4.11, 3:1) in every theme: the
// colours that show where a control is and which one has focus. axe only
// checks text, so the story and page tests can't catch these.
//
// - `--ring` is the focus border (`focus-visible:border-ring`), the part of the
//   focus indicator that must stand out from every surface a control sits on.
//   The half-strength halo around it (`ring-3 ring-ring/50`) is extra emphasis
//   and isn't held to 3:1; no theme colour could reach it at 50%.
// - `--input` is the border of text fields, selects and checkboxes, and the
//   track of an unchecked switch, so it must stand out from those surfaces too.
//
// Usage: node scripts/check-contrast.mjs   (exits 1 on a failure)
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const themesDir = path.resolve(import.meta.dirname, "../src/themes");
const MIN = 3;

/** `--name: value;` declarations in a theme file, comments stripped. */
function tokens(file) {
	const css = readFileSync(path.join(themesDir, file), "utf8").replace(
		/\/\*[\s\S]*?\*\//g,
		"",
	);
	return new Map(
		[...css.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((m) => [
			m[1],
			m[2].trim(),
		]),
	);
}

function rgb(hex) {
	const m = /^#([0-9a-f]{6})$/i.exec(hex);
	if (!m) throw new Error(`expected #rrggbb, got ${hex}`);
	return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
}

function luminance([r, g, b]) {
	const lin = (channel) => {
		const c = channel / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

// Surfaces controls are drawn on, per token that marks them.
const checks = [
	{
		token: "ring",
		label: "focus ring",
		on: ["background", "card", "popover", "muted", "sidebar"],
	},
	{
		token: "sidebar-ring",
		label: "sidebar focus ring",
		on: ["sidebar", "sidebar-accent"],
	},
	{
		token: "input",
		label: "input border",
		on: ["background", "card", "popover", "sidebar"],
	},
];

const files = readdirSync(themesDir).filter(
	(f) => f.endsWith(".css") && f !== "index.css",
);
let failures = 0;
for (const file of files) {
	const t = tokens(file);
	const rows = [];
	for (const { token, label, on } of checks) {
		for (const surface of on) {
			const bg = rgb(t.get(surface));
			const ratio = contrast(rgb(t.get(token)), bg);
			const ok = ratio >= MIN;
			if (!ok) failures++;
			rows.push(
				`  ${ok ? "ok  " : "FAIL"} ${label} on ${surface}: ${ratio.toFixed(2)}:1`,
			);
		}
	}
	console.log(`${file.replace(".css", "")}\n${rows.join("\n")}`);
}

if (failures) {
	console.error(
		`\n${failures} pair(s) below ${MIN}:1. Adjust the theme tokens (see libs/ui/README.md).`,
	);
	process.exit(1);
}
console.log(`\nAll non-text pairs reach ${MIN}:1.`);
