/**
 * The design-system bundle: every export of @primepaw/ui as `window.Primepaw`.
 * Built as one classic script by build.mjs; React comes from `window.React`.
 */
import "./bundle.css";
import { themes } from "@ui/themes/registry";

export * from "@ui/index";
// Every Lucide icon, for previews and designs: `Primepaw.Lucide.PlusIcon`.
export * as Lucide from "lucide-react";

// The design-system page sets only `data-theme` on <html>. The library's `dark:`
// variant keys off `data-appearance`, so mirror it from the theme.
function syncAppearance() {
	const root = document.documentElement;
	const id = root.dataset.theme ?? "vscode-dark";
	const appearance =
		themes.find((theme) => theme.id === id)?.appearance ?? "dark";
	if (root.dataset.appearance !== appearance)
		root.dataset.appearance = appearance;
}
syncAppearance();
new MutationObserver(syncAppearance).observe(document.documentElement, {
	attributes: true,
	attributeFilter: ["data-theme"],
});
