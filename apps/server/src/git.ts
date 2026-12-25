import { execFile } from "node:child_process";
import { devNull } from "node:os";

/**
 * `GIT_CONFIG_COUNT`-indexed variables, the one way env can carry config without a file.
 * Pairs the server inherited (an operator's URL-scoped http.extraHeader, say) come first,
 * so `pairs` wins where both name one key: in git, the later value does.
 */
export function gitConfig(
	pairs: Readonly<Record<string, string>>,
): Record<string, string> {
	const entries = [...inheritedConfig(), ...Object.entries(pairs)];
	return {
		GIT_CONFIG_COUNT: String(entries.length),
		...Object.fromEntries(
			entries.flatMap(([key, value], index) => [
				[`GIT_CONFIG_KEY_${index}`, key],
				[`GIT_CONFIG_VALUE_${index}`, value],
			]),
		),
	};
}

function inheritedConfig(): [string, string][] {
	const count = Number(process.env.GIT_CONFIG_COUNT ?? "0");
	const pairs: [string, string][] = [];
	for (let index = 0; index < (Number.isFinite(count) ? count : 0); index++) {
		const key = process.env[`GIT_CONFIG_KEY_${index}`];
		const value = process.env[`GIT_CONFIG_VALUE_${index}`];
		if (key !== undefined && value !== undefined) pairs.push([key, value]);
	}
	return pairs;
}

/**
 * Variables for the git an agent runs. It reads no config, ignore file, or attributes file from the developer's
 * home folder, which the agent cannot open, and git stops on a config file it cannot open.
 */
export function agentGitEnv(
	pairs: Readonly<Record<string, string>> = {},
): Record<string, string> {
	return {
		GIT_CONFIG_GLOBAL: devNull,
		GIT_CONFIG_NOSYSTEM: "1",
		...gitConfig({
			"core.excludesFile": devNull,
			"core.attributesFile": devNull,
			...pairs,
		}),
	};
}

const pointsGitElsewhere = new Set([
	"GIT_DIR",
	"GIT_WORK_TREE",
	"GIT_INDEX_FILE",
	"GIT_OBJECT_DIRECTORY",
	"GIT_COMMON_DIR",
	"GIT_ALTERNATE_OBJECT_DIRECTORIES",
	"GIT_NAMESPACE",
]);

/** A git process that failed. The message holds stderr's first line, and `stderr` all of it. */
export class GitError extends Error {
	readonly stderr: string;
	constructor(message: string, stderr: string) {
		super(message);
		this.stderr = stderr;
	}
}

/** Runs git in `cwd` and resolves with its trimmed output, or rejects with a `GitError`. */
export function git(
	cwd: string,
	args: readonly string[],
	options: {
		readonly signal?: AbortSignal;
		readonly env?: Readonly<Record<string, string>>;
		readonly config?: Readonly<Record<string, string>>;
	} = {},
): Promise<string> {
	const env = {
		...Object.fromEntries(
			Object.entries(process.env).filter(
				([key]) => !pointsGitElsewhere.has(key),
			),
		),
		GIT_TERMINAL_PROMPT: "0",
		GIT_CONFIG_NOSYSTEM: "1",
		// No hooks on Honeypot's own git. The developer's global hooksPath must not run here.
		...gitConfig({ "core.hooksPath": devNull, ...options.config }),
		...options.env,
	};
	return new Promise((resolve, reject) => {
		execFile(
			"git",
			args,
			// `git status` in a folder full of new files can print more than execFile's 1 MiB default.
			{ cwd, env, signal: options.signal, maxBuffer: Number.POSITIVE_INFINITY },
			(error, stdout, stderr) => {
				if (error === null) return resolve(stdout.trim());
				const detail = stderr.trim().split("\n")[0] || error.message;
				reject(new GitError(`git ${args[0]}: ${detail}`, stderr.trim()));
			},
		);
	});
}
