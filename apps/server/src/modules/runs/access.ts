import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";

/**
 * The folders one run or one chat turn may touch. Every other path on the machine is closed to it.
 * The store that starts the agent builds it, and a runtime adapter enforces it.
 */
export interface FolderAccess {
	/** Folders the agent reads and writes. */
	readonly write: readonly string[];
	/** Folders the agent reads and never writes. */
	readonly read: readonly string[];
	/**
	 * Git's own storage for the agent's branch. Only the agent's commands reach it, so that `git add`
	 * and `git commit` work. Its file tools never do.
	 */
	readonly commands: {
		readonly read: readonly string[];
		readonly write: readonly string[];
	};
}

export type FileToolVerdict =
	/** The call stays inside the folders. The runtime's own permission checks still apply. */
	| { readonly kind: "pass" }
	/** A read inside a read-only folder, which the runtime would not approve by itself. */
	| { readonly kind: "allow" }
	| { readonly kind: "deny"; readonly reason: string };

const pathInputs: Readonly<
	Record<string, { readonly field: string; readonly writes: boolean }>
> = {
	Read: { field: "file_path", writes: false },
	Glob: { field: "path", writes: false },
	Grep: { field: "path", writes: false },
	Edit: { field: "file_path", writes: true },
	MultiEdit: { field: "file_path", writes: true },
	Write: { field: "file_path", writes: true },
	NotebookEdit: { field: "notebook_path", writes: true },
};

/**
 * Decides one call of a file tool against the folders. It resolves `..` and symlinks first,
 * so a path that leaves the folders by either is denied. A tool it does not know passes.
 */
export function checkFileTool(
	access: FolderAccess,
	cwd: string,
	tool: string,
	input: unknown,
): FileToolVerdict {
	const shape = pathInputs[tool];
	if (shape === undefined) return { kind: "pass" };
	const fields: Record<string, unknown> =
		typeof input === "object" && input !== null ? { ...input } : {};
	const given = fields[shape.field];
	// Glob and Grep search the working folder when they name no path.
	let target = typeof given === "string" && given !== "" ? given : cwd;
	if (tool === "Glob" && typeof fields.pattern === "string") {
		const start = globStart(fields.pattern);
		if (start === undefined) {
			return deny(access, tool, fields.pattern, shape.writes);
		}
		target = isAbsolute(start) ? start : join(target, start);
	}
	const path = real(resolve(cwd, expandHome(target)));
	if (shape.writes) {
		return within(path, access.write)
			? { kind: "pass" }
			: deny(access, tool, path, true);
	}
	if (within(path, access.write)) return { kind: "pass" };
	if (within(path, access.read)) return { kind: "allow" };
	return deny(access, tool, path, false);
}

/** What the agent is told up front, so a refusal later is no surprise. */
export function describeAccess(access: FolderAccess): string {
	const list = (folders: readonly string[]) =>
		folders.map((folder) => `\`${folder}\``).join(", ");
	return [
		`You read and write only in ${list(access.write)}.`,
		access.read.length > 0
			? `You read and never write ${list(access.read)}.`
			: "",
		"Honeypot closes every other folder on this machine to your file tools and to the commands you run. A command that reaches outside fails with `Operation not permitted`, and it has no network. When that happens, do not look for another way. Say what you could not reach.",
	]
		.filter((line) => line !== "")
		.join(" ");
}

function deny(
	access: FolderAccess,
	tool: string,
	path: string,
	writes: boolean,
): FileToolVerdict {
	const allowed = writes ? access.write : [...access.write, ...access.read];
	return {
		kind: "deny",
		reason: `Honeypot blocked ${tool} on ${path}. This agent ${writes ? "writes" : "reads"} only in ${allowed.join(", ")}. Do not look for another way to reach it.`,
	};
}

/**
 * The fixed folder a glob pattern starts from. Undefined when the part after the first wildcard can leave that folder:
 * it climbs with `..`, or a brace holds an absolute or home path.
 */
function globStart(pattern: string): string | undefined {
	const segments = expandHome(pattern).split("/");
	const firstWild = segments.findIndex((segment) => /[*?[\]{}]/.test(segment));
	const fixed =
		firstWild === -1 ? segments.slice(0, -1) : segments.slice(0, firstWild);
	const rest = firstWild === -1 ? [] : segments.slice(firstWild);
	if (/\.\.|[{,][/~]/.test(rest.join("/"))) return undefined;
	return fixed.join("/") || (pattern.startsWith("/") ? "/" : ".");
}

function expandHome(path: string): string {
	return path === "~" || path.startsWith("~/")
		? join(homedir(), path.slice(1))
		: path;
}

/** The path with every symlink resolved. A part that does not exist yet stays as written under its resolved parent. */
/** The path with its symlinks resolved, as far as it exists. */
export function real(path: string): string {
	try {
		return realpathSync.native(path);
	} catch {
		const parent = dirname(path);
		return parent === path ? path : join(real(parent), basename(path));
	}
}

function within(path: string, folders: readonly string[]): boolean {
	return folders.some((folder) => {
		const root = real(resolve(folder));
		return (
			path === root || path.startsWith(root.endsWith(sep) ? root : root + sep)
		);
	});
}
