import { useCallback, useEffect, useState } from "react";

const shownMs = 8000;

/**
 * What a page says when its answer lost to an earlier one. The request's card leaves as soon as
 * the list is fresh, so the page holds the line instead.
 */
export function useConflictNotice(): {
	notice: React.ReactNode;
	onConflict: () => void;
} {
	const [at, setAt] = useState<number | undefined>();
	useEffect(() => {
		if (at === undefined) return;
		const timer = setTimeout(() => setAt(undefined), shownMs);
		return () => clearTimeout(timer);
	}, [at]);
	const onConflict = useCallback(() => setAt(Date.now()), []);
	return {
		onConflict,
		notice:
			at === undefined ? null : (
				<p role="status" className="rounded-md bg-muted px-3 py-2 text-sm">
					<span className="font-medium">Answered in another window.</span>{" "}
					<span className="text-muted-foreground">
						The first answer stands.
					</span>
				</p>
			),
	};
}
