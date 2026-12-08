// A made-up repository scan for the demo: eight repositories, and no values (no report ever holds
// one). It has one of each thing a scan can report: vulnerable packages in five ecosystems, secrets
// of six kinds found in history, in the current files and on this computer only, private data,
// GitHub Actions workflow risks, findings triage ranked lower (with its note), and what a scan could
// not cover. `earlierReport` is the scan a day before, so the Overview has something new and
// something fixed to show.
//
// The private-data, workflow and triage findings are made by Porchlight's own code from made-up
// matches and a made-up workflow file, so their words are the product's.
//
// Run directly: node demo/make-demo-report.mjs <out.json> <root>
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { namedFindings, photoFinding, placeOf, privateFindings } from "../cli/src/repos/private.ts";
import { triageSecret } from "../cli/src/repos/triage.ts";
import { workflowFindings } from "../cli/src/repos/workflows.ts";

const SEVERITIES = ["critical", "high", "medium", "low"];
/** Name, installed version, the advisory's fix, the file that declares it, and a release clear of every advisory. */
const PACKAGES = [
	["lodash", "4.17.20", "4.17.21", "package-lock.json"],
	["next", "15.2.6", "16.0.1", "package-lock.json"],
	["axios", "1.6.0", "1.7.4", "package-lock.json", "1.8.2"],
	["tinyorm", "0.4.1", "0.5.0", "package-lock.json"],
	["pillow", "12.3.0", "12.4.1", "api/requirements.txt"],
	["express", "4.18.2", "4.21.2", "package-lock.json"],
	["leftpad", "1.0.0", null, "package-lock.json"],
	["example.com/demo/router", "1.4.0", "1.4.2", "services/gateway/go.mod"],
	["demo-parser", "0.9.3", "0.9.7", "tools/importer/Cargo.lock", "0.10.1"],
	["demo-rack-helper", "2.1.0", "2.1.5", "Gemfile.lock"],
	["demo-yaml", "5.3", null, "services/worker/poetry.lock"],
];
export const REPOSITORIES = [
	"shop",
	"api",
	"marketing-site",
	"infra",
	"mobile-app",
	"docs",
	"billing",
	"clean-one",
];
const TOOLS = [
	{ tool: "gitleaks", status: "ok", version: "8.30.1", installHint: "brew install gitleaks" },
	{ tool: "osv-scanner", status: "ok", version: "2.7.1", installHint: "brew install osv-scanner" },
];
/** Deep's checks without the model's analysis, and files git does not track read too. */
const CHOICES = {
	preset: "custom",
	secrets: true,
	dependencies: true,
	privateData: true,
	history: "all",
	localFiles: true,
	skip: ["archive-2019"],
	analyse: false,
};

/** gitleaks' own first sentence for each rule, as a report's title carries it. */
const SECRET_RULES = {
	"aws-access-token": "Identified a pattern that may indicate AWS credentials",
	"generic-api-key": "Detected a Generic API Key",
	"github-pat": "Uncovered a GitHub Personal Access Token",
	"slack-webhook-url": "Discovered a Slack Webhook",
	"private-key": "Identified a Private Key",
	"stripe-access-token": "Found a Stripe Access Token",
};

const commit = (n) => (0xabcdef12 + n).toString(16);

/** A secret as gitleaks.ts reports one: ranked by Porchlight's own triage, and never with its value. */
function secret(ruleId, file, line, place) {
	const source = place.source ?? "history";
	return {
		tool: "gitleaks",
		kind: "secret",
		ruleId,
		title: SECRET_RULES[ruleId],
		location: `${file}:${line}`,
		detail: placeOf({ source, ...place }),
		source,
		...triageSecret(ruleId, file, source === "local"),
	};
}

/** A made-up workflow with each risk workflows.ts knows. */
const WORKFLOW = `name: preview
on:
  pull_request_target:
    types: [opened, synchronize]
permissions: write-all
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: \${{ github.event.pull_request.head.sha }}
      - uses: example-org/setup-toolchain@v2
      - uses: example-org/upload-preview@main
      - run: echo "Preview for \${{ github.event.pull_request.title }}"
`;

/** What each repository has beyond its packages and its first two secrets. */
function extras(name, r) {
	const history = (i, day) => ({
		source: "history",
		commit: commit(r * 7 + i),
		date: `2026-11-${day}`,
	});
	if (name === "shop")
		return [
			secret("stripe-access-token", "src/payments/client.ts", 14, history(20, "03")),
			secret("stripe-access-token", ".env", 3, { source: "local" }),
			...privateFindings([
				...[4, 9, 15].map((line) => ({
					ruleId: "private-payment-card-test",
					file: "tests/checkout.test.ts",
					line,
					source: "files",
				})),
				{ ruleId: "private-email", file: "package.json", line: 6, source: "files" },
			]),
		];
	if (name === "api")
		return [
			secret("github-pat", "scripts/release.sh", 22, history(21, "05")),
			secret("private-key", "deploy/keys/staging.pem", 1, history(22, "02")),
			secret("generic-api-key", "docs/examples/curl.md", 31, { source: "files" }),
			...privateFindings(
				Array.from({ length: 40 }, (_, i) => ({
					ruleId: i % 2 ? "private-email" : "private-phone",
					file: "data/export/customers-2025.csv",
					line: i + 2,
					...history(23, "08"),
				})),
			),
			...namedFindings([{ path: "support/captures/login-flow.har", ...history(24, "04") }]),
		];
	if (name === "marketing-site")
		return [
			secret("slack-webhook-url", "netlify/functions/notify.js", 8, history(25, "09")),
			photoFinding({ path: "public/team/office-party.jpg", source: "files" }),
			...privateFindings([
				{ ruleId: "private-gps", file: "src/data/store-locator.json", line: 12, source: "files" },
				{ ruleId: "private-gps", file: "src/data/store-locator.json", line: 19, source: "files" },
			]),
		];
	if (name === "infra")
		return [
			...workflowFindings(".github/workflows/preview.yml", WORKFLOW),
			secret("aws-access-token", "terraform/terraform.tfvars", 5, { source: "local" }),
			...privateFindings([
				{ ruleId: "private-ip", file: "ansible/inventory.ini", line: 3, source: "files" },
				{ ruleId: "private-ip", file: "ansible/inventory.ini", line: 4, source: "files" },
				{
					ruleId: "private-internal-name",
					file: "ansible/inventory.ini",
					line: 7,
					source: "files",
				},
				{ ruleId: "private-tailnet-name", file: "docs/runbook.md", line: 41, source: "files" },
			]),
		];
	if (name === "mobile-app")
		return [
			secret("generic-api-key", "ios/Pods/Analytics/Config.plist", 17, history(26, "10")),
			...workflowFindings(
				".github/workflows/release.yml",
				"on: push\njobs:\n  ship:\n    runs-on: macos-latest\n    steps:\n      - uses: example-org/sign-and-upload@v3\n",
			),
		];
	if (name === "docs")
		return privateFindings([
			{
				ruleId: "private-email-example",
				file: "guides/api/authentication.md",
				line: 58,
				source: "files",
			},
			{
				ruleId: "private-us-ssn-example",
				file: "guides/forms/validation.md",
				line: 23,
				source: "files",
			},
		]);
	if (name === "billing")
		return [
			...privateFindings([
				{
					ruleId: "private-iban",
					file: "src/invoices/templates/footer.html",
					line: 12,
					...history(27, "06"),
				},
				{
					ruleId: "private-us-ssn",
					file: "migrations/2024_backfill.sql",
					line: 88,
					...history(28, "01"),
				},
				{
					ruleId: "private-iban-example",
					file: "spec/fixtures/accounts.yml",
					line: 5,
					source: "files",
				},
			]),
			...namedFindings([{ path: "docs/hr/payslip-march.pdf", ...history(29, "07") }]),
		];
	return [];
}

/** What a scanner could not cover in a repository, in the scanners' own words. */
function gaps(name) {
	if (name === "mobile-app")
		return {
			notCovered: [
				{
					tool: "gitleaks",
					message:
						"its history is cut short (a shallow clone), so commits older than the cut were not read",
				},
			],
		};
	if (name === "infra") return { settingFiles: [".gitleaksignore"], unreadFiles: 2 };
	if (name === "docs") return { settingFiles: ["osv-scanner.toml"] };
	return {};
}

export function demoReport(root, scannedAt = "2026-11-20T15:00:00.000Z") {
	const repos = REPOSITORIES.map((name, r) => {
		const findings = [];
		if (name !== "clean-one") {
			for (let i = 0; i < 6 + r * 3; i++) {
				const [pkg, version, fix, location, safe] = PACKAGES[(i + r) % PACKAGES.length];
				findings.push({
					tool: "osv-scanner",
					kind: "vulnerability",
					severity: SEVERITIES[(i + r) % 4],
					ruleId: `GHSA-${name.slice(0, 2)}${r}${i}-demo`,
					title: `Demo advisory ${i} in ${pkg}`,
					location,
					detail: `${pkg}@${version}`,
					...(fix ? { fixedIn: fix } : {}),
					...(safe ? { safeIn: safe } : {}),
				});
			}
			for (let i = 0; i < 2 + (r % 3); i++) {
				findings.push(
					i === 0
						? secret("aws-access-token", `src/config/settings-${r}.ts`, 10, {
								source: "history",
								commit: commit(r * 7),
								date: "2026-11-10",
							})
						: secret("generic-api-key", `tests/fixtures/sample-${i}.json`, 4 + i, {
								source: "history",
								commit: commit(r * 7 + i),
								date: `2026-11-1${i}`,
							}),
				);
			}
			findings.push(...extras(name, r));
		}
		return { path: `${root}/${name}`, findings, errors: [], ...gaps(name) };
	});
	return {
		format: 2,
		root,
		scannedAt,
		tools: TOOLS,
		repos,
		choices: CHOICES,
		depth: 3,
		skipped: ["archive-2019"],
		notSearched: [
			{
				name: "vendor/third-party-sdk",
				reason: "it is a repository in a folder named vendor, which is not searched",
			},
		],
	};
}

/**
 * The scan a day earlier: several of today's findings were not there yet (two packages, a key in the
 * current files, a workflow), and two since fixed were (an advisory and a key since rotated).
 */
export function earlierReport(root) {
	const report = demoReport(root, "2026-11-19T15:00:00.000Z");
	const repo = (name) => report.repos.find((entry) => entry.path.endsWith(`/${name}`));
	const shop = repo("shop");
	shop.findings = shop.findings.slice(2);
	shop.findings.push({
		tool: "osv-scanner",
		kind: "vulnerability",
		severity: "critical",
		ruleId: "GHSA-sh00-fixed-demo",
		title: "Demo advisory fixed since in express",
		location: "package-lock.json",
		detail: "express@4.17.1",
		fixedIn: "4.18.2",
	});
	const api = repo("api");
	api.findings = api.findings.filter((finding) => finding.location !== "docs/examples/curl.md:31");
	api.findings.push(
		secret("github-pat", "scripts/deploy.sh", 9, {
			source: "files",
		}),
	);
	const mobile = repo("mobile-app");
	mobile.findings = mobile.findings.filter((finding) => finding.kind !== "workflow");
	return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const [out, root] = process.argv.slice(2);
	const report = demoReport(root ?? "/home/demo/projects");
	writeFileSync(out, JSON.stringify(report, null, "\t"));
	console.log(`${report.repos.reduce((n, repo) => n + repo.findings.length, 0)} findings`);
}
