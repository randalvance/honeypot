// tsc keeps path aliases as written, so emitted .d.ts files still import "@ui/…".
// Rewrite them to relative paths so the declarations resolve on their own.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const typesDir = path.resolve(process.argv[2] ?? "dist/types");

function* walk(dir) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const p = path.join(dir, entry.name);
		if (entry.isDirectory()) yield* walk(p);
		else if (p.endsWith(".d.ts")) yield p;
	}
}

let changed = 0;
for (const file of walk(typesDir)) {
	const src = readFileSync(file, "utf8");
	const out = src.replace(/(["'])@ui\/([^"']+)\1/g, (_, q, target) => {
		let rel = path
			.relative(path.dirname(file), path.join(typesDir, target))
			.split(path.sep)
			.join("/");
		if (!rel.startsWith(".")) rel = `./${rel}`;
		return `${q}${rel}${q}`;
	});
	if (out !== src) {
		writeFileSync(file, out);
		changed++;
	}
}
console.log(`Rewrote @ui/ imports in ${changed} declaration files`);
