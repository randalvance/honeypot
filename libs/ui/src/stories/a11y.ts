/**
 * Story parameters that switch off individual axe rules for one story.
 * Every story still runs the other rules. Keep the reason in a comment at the call site.
 */
export function skipA11yRules(...rules: string[]) {
	return {
		a11y: { config: { rules: rules.map((id) => ({ id, enabled: false })) } },
	};
}
