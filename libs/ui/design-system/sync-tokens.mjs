// Updates design-system/tokens.json and design-system/fonts/ from the library:
//
// - color values per theme, from src/themes/*.css and the :root block in src/base.css
// - the radius scale, from each theme's --radius and the multipliers in src/base.css
// - the font files, from @fontsource-variable
// - meta (where the values came from, and when)
// - design-system/tokens.css, compiled from tokens.json (see tokens-css.mjs)
//
// Usage notes, the type scale, spacing, shadows and sizes are written by hand
// in tokens.json and kept as they are. A token the CSS adds is appended with
// an empty usage note, and one it drops is reported; both need a person.
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { tokensCss } from "./tokens-css.mjs";

const here = import.meta.dirname;
const libRoot = path.resolve(here, "..");
const dsRoot = path.resolve(libRoot, "../../design-system");
const tokensPath = path.join(dsRoot, "tokens.json");
const read = (file) => readFileSync(path.join(libRoot, file), "utf8");

/** `--name: value;` declarations in a CSS block body. */
function declarations(body) {
	const out = new Map();
	for (const m of body
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
		out.set(m[1], m[2].trim());
	}
	return out;
}
const isColor = (value) =>
	/^#[0-9a-f]{3,8}$/i.test(value) ||
	/^(rgba?|hsla?|oklch|oklab|lab|lch)\(/i.test(value);
const px = (n) => `${Number(n.toFixed(2))}px`;
const toPx = (value) => {
	const m = /^([\d.]+)(rem|px)$/.exec(value);
	if (!m) throw new Error(`Can't read length ${value}`);
	return Number(m[1]) * (m[2] === "rem" ? 16 : 1);
};

// Themes, in the registry's order, with their names.
const registry = read("src/themes/registry.ts");
const themes = [
	...registry.matchAll(/id:\s*"([^"]+)",\s*label:\s*"([^"]+)"/g),
].map((m) => ({ id: m[1], name: m[2] }));

const perTheme = new Map(); // token → { themeId: value }
const radius = {}; // themeId → px
for (const theme of themes) {
	const css = read(`src/themes/${theme.id}.css`);
	const block = new RegExp(
		`\\[data-theme="${theme.id}"\\]\\s*\\{([^}]*)\\}`,
	).exec(css);
	if (!block)
		throw new Error(
			`src/themes/${theme.id}.css has no [data-theme="${theme.id}"] block`,
		);
	for (const [name, value] of declarations(block[1])) {
		if (name === "radius") radius[theme.id] = toPx(value);
		else if (isColor(value))
			perTheme.set(name, {
				...perTheme.get(name),
				[theme.id]: value.toLowerCase(),
			});
	}
}

// Colors fixed across themes, and the radius multipliers.
const base = read("src/base.css");
const rootBlock = /^:root\s*\{([^}]*)\}/m.exec(base);
const fixed = new Map(
	[...declarations(rootBlock[1])].filter(([, value]) => isColor(value)),
);
const themeBlock = /@theme inline\s*\{([^}]*)\}/.exec(base);
const multipliers = new Map();
for (const [name, value] of declarations(themeBlock[1])) {
	if (!name.startsWith("radius-")) continue;
	const m = /^calc\(var\(--radius\)\s*\*\s*([\d.]+)\)$/.exec(value);
	multipliers.set(
		name,
		m ? Number(m[1]) : value === "var(--radius)" ? 1 : null,
	);
}

const before = readFileSync(tokensPath, "utf8");
const tokens = JSON.parse(before);
const changes = { changed: [], added: [], dropped: [] };

// Colors: update in place, keeping usage notes and order.
tokens.color.themes = themes;
tokens.color.note = tokens.color.note.replace(
	/(?<!libs\/ui\/)src\/themes/,
	"libs/ui/src/themes",
);
const source = new Map([
	...[...perTheme].map(([name, values]) => {
		const distinct = new Set(Object.values(values));
		return [
			name,
			distinct.size === 1 && Object.keys(values).length === themes.length
				? [...distinct][0]
				: values,
		];
	}),
	...fixed.entries(),
]);
for (const token of tokens.color.tokens) {
	if (!source.has(token.name)) {
		changes.dropped.push(token.name);
		continue;
	}
	const value = source.get(token.name);
	if (JSON.stringify(value) !== JSON.stringify(token.value))
		changes.changed.push(token.name);
	token.value = value;
	source.delete(token.name);
}
for (const [name, value] of source) {
	tokens.color.tokens.push({ name, value, usage: "" });
	changes.added.push(name);
}

// Radius: the default theme's px values; the note says how the others differ.
const defaultRadius = radius[themes[0].id];
for (const token of tokens.radius.tokens) {
	const multiplier = multipliers.get(token.name);
	if (multiplier == null) continue;
	const value = px(defaultRadius * multiplier);
	if (value !== token.value) changes.changed.push(token.name);
	token.value = value;
}
const byRadius = new Map();
for (const theme of themes)
	byRadius.set(radius[theme.id], [
		...(byRadius.get(radius[theme.id]) ?? []),
		theme.name,
	]);
const list = (names) =>
	names.length > 1
		? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
		: names[0];
tokens.radius.note = `All corners derive from one per-theme \`--radius\`: ${[
	...byRadius,
]
	.map(([value, names]) => `${px(value)} in ${list(names)}`)
	.join(
		", ",
	)}. Values here are the default theme's; bundle.css rescales them for ${list(
	themes
		.filter((theme) => radius[theme.id] !== defaultRadius)
		.map((theme) => theme.name),
)}.`;

// Fonts: the latin variable files the library imports.
const require = createRequire(path.join(libRoot, "package.json"));
const fonts = {
	"geist-latin-wght-normal.woff2":
		"@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
	"jetbrains-mono-latin-wght-normal.woff2":
		"@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
};
for (const [file, from] of Object.entries(fonts))
	copyFileSync(require.resolve(from), path.join(dsRoot, "fonts", file));

tokens.meta = {
	source: "github",
	repo: "primepaw-design",
	package: "libs/ui",
	paths: {
		tokens: ["libs/ui/src/themes/*.css", "libs/ui/src/base.css"],
		fonts: [
			"@fontsource-variable/geist",
			"@fontsource-variable/jetbrains-mono",
		],
		components: ["libs/ui/src/components"],
		docs: ["design-system/README.md"],
	},
	components: Object.fromEntries(
		Object.entries(
			JSON.parse(readFileSync(path.join(here, "components.json"), "utf8")),
		).map(([name, file]) => [name, `libs/ui/${file}`]),
	),
	// Kept from the last sync; set to today below only if the tokens changed.
	synced: tokens.meta?.synced,
};
// The date moves only when something else does, so a run that changes
// nothing leaves tokens.json as it was (CI fails if a run leaves a diff).
const serialize = () => `${JSON.stringify(tokens, null, 2)}\n`;
if (serialize() !== before)
	tokens.meta.synced = new Date().toISOString().slice(0, 10);

writeFileSync(tokensPath, serialize());
writeFileSync(
	path.join(dsRoot, "tokens.css"),
	tokensCss(tokens, { title: tokens.name }),
);

console.log(
	`tokens.json: ${tokens.color.tokens.length} colors × ${themes.length} themes, ${tokens.radius.tokens.length} radii`,
);
if (changes.changed.length)
	console.log(`  changed: ${changes.changed.join(", ")}`);
if (changes.added.length)
	console.warn(`  added (write a usage note): ${changes.added.join(", ")}`);
if (changes.dropped.length)
	console.warn(
		`  no longer in the CSS (remove if intended): ${changes.dropped.join(", ")}`,
	);
