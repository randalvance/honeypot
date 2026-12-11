import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [react(), tailwindcss()],
	resolve: {
		alias: [
			{
				find: /^@\//,
				replacement: `${path.resolve(import.meta.dirname, "./src")}/`,
			},
			// @primepaw/ui is consumed as source, and its files import each other through this alias.
			{
				find: /^@ui\//,
				replacement: `${path.resolve(import.meta.dirname, "../../libs/ui/src")}/`,
			},
		],
	},
	server: { host: "127.0.0.1", port: 5180, strictPort: true },
});
