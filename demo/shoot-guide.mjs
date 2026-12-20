// Pictures of Porchlight's own pages for the interactive demo (demo/public/guide.html), taken from
// the demo with the sample results on. Start the demo first (cd demo && npx cf dev --port 5191), then:
//
//   PLAYWRIGHT_MODULE=/path/to/node_modules/playwright/index.mjs node demo/shoot-guide.mjs http://localhost:5191 OUT
//
// It writes one PNG per picture at twice the size the guide shows, and OUT/boxes.json: where each
// named part of a page sits, as a percentage of the picture, for the numbered pins in guide.js.
// Convert each PNG to a 1600px-wide JPEG in demo/public/guide/shots/:
//
//   for f in OUT/*.png; do sips -s format jpeg -s formatOptions 80 --resampleWidth 1600 "$f" --out "demo/public/guide/shots/$(basename "${f%.png}").jpg"; done
//
// The demo's own note and strips are hidden in the pictures: they explain the demo, not Porchlight.
import { writeFileSync } from "node:fs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const [base, out] = process.argv.slice(2);
if (!out) throw new Error("usage: shoot-guide.mjs <demo url> <out dir>");
const W = 1440;
const H = 1000;
const browser = await chromium.launch();
const ctx = await browser.newContext({
	viewport: { width: W, height: H },
	deviceScaleFactor: 2,
	colorScheme: "light",
	bypassCSP: true,
});
const host = new URL(base).hostname;
await ctx.addCookies([{ name: "porchlight_demo_world", value: "sample", domain: host, path: "/" }]);
const page = await ctx.newPage();
// The page refuses inline style; bypassCSP lets the hiding rule below in, for the pictures only.
const HIDE = ".demo-note,.demo-strip{display:none!important}";

/** @type {Record<string, Record<string, number[]>>} */
const boxes = {};

async function open(hash) {
	// A new hash alone keeps the page, and with it any dialog the last picture opened.
	await page.goto("about:blank");
	await page.goto(`${base}/${hash}`, { waitUntil: "networkidle" });
	await page.addStyleTag({ content: HIDE });
	await page.waitForTimeout(900);
}

/** Puts the first element with this text (or matching { css }) at the top of the window, less a margin. */
async function scrollTo(text, margin = 24) {
	const loc = (
		typeof text === "string" ? page.getByText(text, { exact: false }) : page.locator(text.css)
	).first();
	await loc.waitFor({ timeout: 15000 });
	await loc.evaluate((n, m) => {
		const y = n.getBoundingClientRect().top + scrollY - m;
		const main = document.querySelector("main");
		if (main && main.scrollHeight > main.clientHeight + 4)
			main.scrollTop += n.getBoundingClientRect().top - m;
		else scrollTo(0, y);
	}, margin);
	await page.waitForTimeout(500);
}

/** Records where each named part is: [left %, top %, width %, height %] of the window. */
async function measure(name, parts) {
	const found = {};
	for (const [key, text] of Object.entries(parts)) {
		const loc =
			typeof text === "string" ? page.getByText(text, { exact: false }) : page.locator(text.css);
		let box = null;
		for (const one of await loc.all()) {
			const b = await one.boundingBox();
			if (b && b.width > 0 && b.y + b.height > 0 && b.y < H) {
				box = b;
				break;
			}
		}
		found[key] = box
			? [box.x / W, box.y / H, box.width / W, box.height / H].map((v) => +(v * 100).toFixed(1))
			: null;
	}
	boxes[name] = found;
}

async function capture(name, parts = {}) {
	const leak = await page.evaluate(() =>
		/\/Users\/|\/private\/|chris|bigbox/i.test(document.body.innerText),
	);
	if (leak) throw new Error(`${name}: the page shows a local path or name`);
	await measure(name, parts);
	await page.screenshot({ path: `${out}/${name}.png` });
	console.log("shot", name);
}

// The guide's 14 pictures, and the parts of each that a numbered pin points at.
await open("#/overview");
await capture("overview", {
	nav: { css: "#nav" },
	project: { css: "#nav select, select" },
	live: "credentials look live",
	check: "Check everything",
	code: "154 findings, the worst critical",
	domains: "7 domains, 21 open findings",
	cloudflare: "34 findings across",
	mac: "23 findings",
	incomplete: "This scan is incomplete",
});
await scrollTo("Total findings", 90);
await capture("overview-2", {
	total: "Total findings",
	bar: "Critical 28",
	phases: "What to repair first",
	repos: "Most affected repositories",
	since: "Since the last scan",
	chart: "Findings in each kept scan",
});
await scrollTo("Folder that holds your projects", 40);
await capture("scan", {
	folder: "Folder that holds your projects",
	repos: "8 repositories in",
	depth: "How deep to look",
	quick: "Secrets in the files as they are now",
	deep: "As Standard, plus private data",
	checks: "Passwords and keys, with gitleaks",
	deps: "Packages with published security advisories",
	private: "Email addresses and phone numbers",
	history: "Git history to read",
	untracked: "Files git does not track, and changes",
});

await open("#/findings");
await scrollTo({ css: "input[type=search]" }, 24);
await capture("findings", {
	search: { css: "input[type=search]" },
	chips: { css: "button:has-text('Critical')" },
	types: { css: "select" },
	newsince: "New since the last scan",
	total: "Total findings",
	first: "Demo advisory 3 in pillow",
	fix: "Upgrade pillow from",
	verdict: "Model: likely real",
	where: "api/requirements.txt",
	when: "Fix now",
});
await page.getByText("A pull_request_target workflow checks out", { exact: false }).first().click();
await page.waitForTimeout(700);
await scrollTo("A pull_request_target workflow checks out", 64);
await capture("finding", {
	title: "A pull_request_target workflow checks out",
	rule: "workflow-pr-target-checkout",
	due: "Overdue by",
	steps: "Fix the workflow .github/workflows/preview.yml",
	roadmap: "See this repair on the Roadmap",
	model: "Generated by sample-model",
	explain: { css: "button:has-text('Explain')" },
	status: "Your status and note",
});

await open("#/findings/by-repo");
await capture("by-repo", {
	tabs: { css: "button:has-text('By repository')" },
	send: { css: "button:has-text('Send to model')" },
	sbom: { css: "button:has-text('SBOM')" },
	export: { css: "button:has-text('Export')" },
	incomplete: "This scan is incomplete",
	ignores: "Some repositories tell the scanners",
	table: { css: "th:has-text('Repository')" },
	clean: "clean-one",
});

await open("#/roadmap");
await scrollTo({ css: "input[type=search]" }, 24);
await capture("roadmap", {
	buttons: { css: "button:has-text('Summarize')" },
	chart: "Findings each phase clears",
	phases: "actions clear 61 findings",
	lead: "Credentials that look live",
	repo: "7 actions",
	action: "Rotate the credential in",
	clears: "1 finding (1 high)",
	how: "Revoke or rotate it",
	links: "See this finding",
	leftpad: "Replace or mitigate leftpad",
});
await page.locator("button", { hasText: "Export" }).first().click();
await page.waitForTimeout(800);
await capture("export", {
	what: "What to export",
	format: "Format",
	md: "Markdown (.md)",
	html: "Printable page (.html)",
	mural: "Add a mural written by",
	where: "Save in shop-relaunch",
	download: "Your browser saves it",
});

await open("#/domains");
await capture("domains", {
	add: "Add a domain",
	list: "shop-with-a-rather-long-name",
	waiting: "Awaiting verification",
	buttons: "Explain changes",
	partial: "This scan could not see everything",
	changes: "Changes since the previous scan",
	findings: "Open findings (9",
	takeover: "does not resolve",
	scope: "Export scope",
});

await open("#/cloudflare");
await capture("cloudflare", {
	audit: "Audit again",
	token: "user token, expiring",
	counts: "Could not check",
	fix: "Fix what Porchlight can",
	byfix: "What is left, by fix",
	brief: "Copy all as a brief",
	ssl: "SSL/TLS encryption mode",
	steps: "Install a certificate on your server",
});

await open("#/host");
await capture("host", {
	check: "Check again",
	reads: "It only reads. It never changes",
	counts: "Could not check",
	commands: "Commands to fix these",
	copy: "Copy all",
	block: "softwareupdate --install --all",
	updates: "Software updates",
	how: "Install them in System Settings",
});

await open("#/settings/model");
await capture("settings-model", {
	inuse: "In use sample-model",
	local: "On this computer",
	other: "On another computer",
	api: "Through an API",
	none: "No model",
	test: "Send a test message",
	tasks: "A model for each task",
});

await open("#/investigate");
await page.getByText("Check how this domain's mail is protected", { exact: false }).first().click();
await page.waitForTimeout(1200);
await capture("investigation", {
	head: "example.test: Finished",
	goal: "Check how this domain's mail is protected",
	turns: "Turn 5 of 10",
	approved: "You approved every request",
	found: "What the model found",
	dmarc: "DMARC only reports",
	accept: { css: "button:has-text('Accept')" },
	summary: "Mail for example.test goes to one server",
	steps: "Ran dns_lookup MX",
});

await open("#/discussions");
await capture("discussions", {
	search: { css: "input[type=search]" },
	kinds: { css: "select" },
	first: "Cloudflare: analysis of the audit",
	sent: "Repair plan of the findings",
	ask: "Ask: Which repository",
	explain: "Explain: A pull_request_target",
	note: "An investigation a model ran is not listed here",
});

writeFileSync(`${out}/boxes.json`, JSON.stringify(boxes, null, 1));
await browser.close();
