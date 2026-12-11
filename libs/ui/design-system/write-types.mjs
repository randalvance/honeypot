// Writes design-system/components/index.d.ts from the library's types.
//
// The Design System page reads it as documentation: each component's
// `<Name>Props` becomes the props table on its API card. For every PascalCase
// component @primepaw/ui exports, this lists the props the library declares
// itself (its own, plus cva variants) and names the DOM or Radix props it
// passes through, instead of inlining hundreds of inherited attributes.
// Uses the `typescript` package (TS 6) for its compiler API.
import { writeFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const here = import.meta.dirname;
const libRoot = path.resolve(here, "..");
const outFile = path.resolve(
	libRoot,
	"../../design-system/components/index.d.ts",
);
const srcDir = path.join(libRoot, "src") + path.sep;

const configPath = path.join(libRoot, "tsconfig.json");
const { config } = ts.readConfigFile(configPath, ts.sys.readFile);
const parsed = ts.parseJsonConfigFileContent(config, ts.sys, libRoot);
const program = ts.createProgram({
	rootNames: [path.join(srcDir, "index.ts")],
	options: parsed.options,
});
const checker = program.getTypeChecker();
const index = program.getSourceFile(path.join(srcDir, "index.ts"));
const exports = checker.getExportsOfModule(checker.getSymbolAtLocation(index));

const flags =
	ts.TypeFormatFlags.NoTruncation |
	ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope |
	ts.TypeFormatFlags.UseSingleQuotesForStringLiteralType;
const typeText = (type, node) =>
	checker
		.typeToString(type, node, flags)
		.replace(/import\("[^"]+"\)\./g, "")
		.replace(/\s+/g, " ");
const isOwn = (decl) => decl.getSourceFile().fileName.startsWith(srcDir);
const ownerName = (decl) => {
	const owner = decl.parent;
	return owner &&
		(ts.isInterfaceDeclaration(owner) || ts.isTypeAliasDeclaration(owner))
		? owner.name.text
		: null;
};
const docOf = (symbol) =>
	ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim();

const lines = [];
const others = [];
for (const symbol of [...exports].sort((a, b) =>
	a.name.localeCompare(b.name),
)) {
	const target =
		symbol.flags & ts.SymbolFlags.Alias
			? checker.getAliasedSymbol(symbol)
			: symbol;
	const decl = target.valueDeclaration ?? target.declarations?.[0];
	if (!decl) continue;
	const isValue =
		target.flags & (ts.SymbolFlags.Function | ts.SymbolFlags.Variable);
	const signature = isValue
		? checker.getTypeOfSymbolAtLocation(target, decl).getCallSignatures()[0]
		: undefined;
	const isComponent =
		/^[A-Z]/.test(symbol.name) && signature && signature.parameters.length <= 1;
	if (!isComponent) {
		if (isValue) others.push(symbol.name);
		continue;
	}

	const props = signature.parameters[0];
	const propsType = props
		? checker.getTypeOfSymbolAtLocation(props, decl)
		: undefined;
	const own = [];
	const inherited = new Set();
	for (const prop of propsType?.getProperties() ?? []) {
		const decls = prop.declarations ?? [];
		if (decls.length && decls.every((d) => !isOwn(d))) {
			const owner = ownerName(decls[0]);
			if (owner) inherited.add(owner);
			continue;
		}
		const optional = prop.flags & ts.SymbolFlags.Optional ? "?" : "";
		const type = typeText(
			checker.getTypeOfSymbolAtLocation(prop, decl),
			decl,
		).replace(/ \| undefined$/, "");
		const doc = docOf(prop);
		if (doc) own.push(`  /** ${doc.replace(/\s*\n\s*/g, " ")} */`);
		own.push(
			`  ${/^[\w$]+$/.test(prop.name) ? prop.name : JSON.stringify(prop.name)}${optional}: ${type};`,
		);
	}

	const summary = docOf(target);
	const extendsNote = inherited.size
		? `  // Also takes the props of: ${[...inherited].filter((n) => !/^(DOMAttributes|AriaAttributes|Attributes|RefAttributes)$/.test(n)).join(", ") || "the underlying element"}.`
		: null;
	if (summary) lines.push(`/** ${summary.replace(/\s*\n\s*/g, " ")} */`);
	lines.push(
		`export interface ${symbol.name}Props {`,
		...own,
		...(extendsNote ? [extendsNote] : []),
		"}",
	);
	lines.push(
		`export declare function ${symbol.name}(props: ${symbol.name}Props): React.ReactElement;`,
		"",
	);
}

const header = `// @primepaw/ui as window.Primepaw: generated from libs/ui by \`pnpm design-system\`. Do not edit.
//
// Every export of the library is on window.Primepaw. Components are listed
// with the props they declare; each also takes the props of the element or
// Radix part it renders, named in its "Also takes" line. Compose them the way
// the library does (Select + SelectTrigger + SelectContent + SelectItem, and so
// on); see each card's preview.
import type * as React from "react";

`;
const footer = `
// Also exported (functions, hooks and constants): ${others.join(", ")}.

declare global {
  interface Window {
    Primepaw: typeof import("./index");
  }
}
`;
writeFileSync(outFile, header + lines.join("\n") + footer);
console.log(
	`index.d.ts: ${lines.filter((l) => l.startsWith("export interface")).length} components`,
);
