// Stands in for `shiki` in the design-system bundle only. The full package
// carries every grammar (about 8 MB), more than the page's 6 MB limit for
// bundle.js. This one carries the languages the previews and the product use
// most, on Shiki's JavaScript regex engine (no wasm). Other languages render
// as plain text.
import { createHighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";

export * from "shiki/core";

const languages = {
	typescript: {
		name: "TypeScript",
		aliases: ["ts", "mts", "cts"],
		import: () => import("shiki/langs/typescript.mjs"),
	},
	tsx: {
		name: "TSX",
		aliases: [],
		import: () => import("shiki/langs/tsx.mjs"),
	},
	javascript: {
		name: "JavaScript",
		aliases: ["js", "mjs", "cjs"],
		import: () => import("shiki/langs/javascript.mjs"),
	},
	jsx: {
		name: "JSX",
		aliases: [],
		import: () => import("shiki/langs/jsx.mjs"),
	},
	json: {
		name: "JSON",
		aliases: [],
		import: () => import("shiki/langs/json.mjs"),
	},
	shellscript: {
		name: "Shell",
		aliases: ["bash", "sh", "shell", "zsh"],
		import: () => import("shiki/langs/shellscript.mjs"),
	},
	css: {
		name: "CSS",
		aliases: [],
		import: () => import("shiki/langs/css.mjs"),
	},
	yaml: {
		name: "YAML",
		aliases: ["yml"],
		import: () => import("shiki/langs/yaml.mjs"),
	},
	diff: {
		name: "Diff",
		aliases: [],
		import: () => import("shiki/langs/diff.mjs"),
	},
};

export const bundledLanguagesInfo = Object.entries(languages).map(
	([id, lang]) => ({ id, ...lang }),
);
export const bundledLanguages = Object.fromEntries(
	bundledLanguagesInfo.flatMap((lang) =>
		[lang.id, ...lang.aliases].map((key) => [key, lang.import]),
	),
);
export const bundledLanguagesAlias = {};
export const bundledThemes = {};
export const bundledThemesInfo = [];

// Languages may be passed by name; other inputs (grammar objects) pass through.
const resolveLang = (lang) =>
	typeof lang === "string" ? bundledLanguages[lang] : lang;
const resolveLangs = (langs = []) => langs.map(resolveLang).filter(Boolean);

export async function createHighlighter({
	langs,
	themes = [],
	...options
} = {}) {
	const highlighter = await createHighlighterCore({
		...options,
		engine: createJavaScriptRegexEngine(),
		// Only theme objects: this bundle carries no named themes. The library
		// passes its CSS-variables theme.
		themes: themes.filter((theme) => typeof theme !== "string"),
		langs: resolveLangs(langs),
	});
	const loadLanguage = highlighter.loadLanguage.bind(highlighter);
	highlighter.loadLanguage = (...input) => loadLanguage(...resolveLangs(input));
	return highlighter;
}
