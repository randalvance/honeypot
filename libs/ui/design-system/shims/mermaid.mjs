// Stands in for `mermaid` in the design-system bundle only (the real one is
// about 3 MB). Diagrams in messages show their source instead.
const escapeHtml = (text) =>
	text.replace(
		/[&<>]/g,
		(c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c],
	);

export default {
	initialize() {},
	async render(_id, source) {
		return { svg: `<pre>${escapeHtml(source)}</pre>` };
	},
};
