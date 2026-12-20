import { defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// The public demo of Porchlight's interface, with made-up data and nothing behind it that can
// change. It needs no secret and no database. Its one binding serves public/: the interactive demo
// (guide.html), the only files not built from cli/ui.
export default defineConfig(() => ({
	worker: {
		name: "porchlight-demo",
		compatibilityDate: "2026-11-17",
		// The roadmap code it bundles from cli/ imports node:path.
		compatibilityFlags: ["nodejs_compat"],
		entrypoint,
		// The Worker answers every request, so the guide's files get the demo's security headers.
		assets: { runWorkerFirst: true, htmlHandling: "none", notFoundHandling: "none" },
		env: { ASSETS: { type: "assets" } },
		// porchlight.getnerp.com is the address to give out: some work networks block theengineers.xyz.
		// The old name stays so links already published keep working.
		domains: ["porchlight.getnerp.com", "porchlight.theengineers.xyz"],
		observability: { enabled: true },
	},
}));
