// What the demo's scripted model ("sample-model") answers in the second recording. No model wrote
// any of it: these are plain sentences about the made-up data, with every figure and name read from
// the prompt Porchlight's server sends (the same data a real model would be given), so the page
// never shows a claim the scan beside it contradicts. record.ts queues them in the order the server
// asks.
import type { Scripted } from "./sample-world.ts";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The data a prompt carries, between Porchlight's own markers. Every answer below is made from it,
 * so it can say only what the server sent the model: where the server cut the data to fit, the
 * answer covers the part that was sent and says so.
 */
function dataOf<T>(text: string): T {
	const start = text.indexOf("<<<DATA\n");
	return JSON.parse(text.slice(start + 8, text.indexOf("\nDATA>>>", start))) as T;
}

interface Incomplete {
	notCovered?: string[];
	cut?: string;
}

/** What the tasks ask an answer to start with, when the scan left something out. */
function incomplete(data: Incomplete): string[] {
	const missed = data.notCovered ?? [];
	return missed.length > 0 ? [`The scan was incomplete. ${missed.join(" ")}`, ""] : [];
}

/** Explain: one finding, in the three parts the task asks for, with the fix the data gives. */
export const explainFinding: Scripted = (prompt) => {
	const { finding } = dataOf<{ finding: { repo: string; location: string; steps?: string[] } }>(
		prompt,
	);
	const file = finding.location.replace(/:\d+$/, "");
	return [
		`What it is: a GitHub Actions workflow in ${finding.repo}, ${file}, starts on pull_request_target and then checks out the code of the pull request itself. That event runs with the repository's secrets and a token that can write.`,
		"",
		"How it could be abused: anyone who can open a pull request, from a fork included, can change a build script or a package script in their branch. The workflow then runs that code with the secrets in reach, so it can read them or push to the repository.",
		"",
		"How to fix it:",
		...(finding.steps ?? []).map((step, index) => `${index + 1}. ${step}`),
		"",
		"The data shows the pattern in the file. It does not show whether a pull request has already used it, so look through the workflow's past runs.",
	].join("\n");
};

interface RoadmapData extends Incomplete {
	totals: { actions: number; findings: number };
	phases: { phase: string; actions: number }[];
	actions: {
		phase: string;
		place: string;
		priority: string;
		title: string;
		findingsCleared: Record<string, number>;
	}[];
}

/** Summarise: fix this first, and why, from the roadmap actions the server sent. */
export const roadmapSummary: Scripted = (prompt) => {
	const data = dataOf<RoadmapData>(prompt);
	const cleared = (action: RoadmapData["actions"][number]) =>
		Object.values(action.findingsCleared).reduce((sum, n) => sum + n, 0);
	// The most pressing first, as the data orders them; among those, a critical one before a high one.
	const first = [...data.actions]
		.sort((a, b) => Number(b.priority === "critical") - Number(a.priority === "critical"))
		.slice(0, 5);
	const later = data.phases.filter((phase) => phase.phase !== "Fix now");
	return [
		...incomplete(data),
		`The roadmap has ${count(data.totals.actions, "action")} for ${count(data.totals.findings, "finding")}. I was given the ${data.actions.length} most pressing.`,
		"",
		"Fix these first:",
		...first.map(
			(action, index) =>
				`${index + 1}. ${action.place}: ${action.title}. It clears ${count(cleared(action), "finding")}, the worst of them ${action.priority}.`,
		),
		"",
		`What can wait: ${later.map((phase) => `${count(phase.actions, "action")} under ${phase.phase}`).join(", ")}. A credential in git history is the exception in any phase: it stays usable until it is rotated, whatever happens to the file.`,
	].join("\n");
};

interface ScanData extends Incomplete {
	filtered?: string;
	totals: { repositories: number; findings: number; critical: number; high: number };
	repositoriesWithFindings: {
		name: string;
		critical: number;
		high: number;
		medium: number;
		low: number;
	}[];
	findings: {
		repo: string;
		kind: string;
		severity: string;
		location: string;
		detail: string;
		fix?: string;
	}[];
	fixSteps: Record<string, string[]>;
}

export const ASK_QUESTION = "Which repository should I look at first, and why?";

/** Ask about this scan: the repository with the most critical findings, from the counts in the data. */
export const askFirstRepository: Scripted = (prompt) => {
	const data = dataOf<ScanData>(prompt);
	const [top, second] = data.repositoriesWithFindings as [
		ScanData["repositoriesWithFindings"][number],
		ScanData["repositoriesWithFindings"][number],
	];
	const total = (repo: typeof top) => repo.critical + repo.high + repo.medium + repo.low;
	const example = data.findings.find((finding) => finding.repo === top.name && finding.fix);
	return [
		`Start with ${top.name}. It has the most critical findings in this scan: ${top.critical} critical and ${top.high} high, out of ${total(top)}.`,
		"",
		`${second.name} comes next, with ${second.critical} critical and ${second.high} high.`,
		...(example
			? ["", `A first repair in ${top.name}: ${example.fix} (${example.location}).`]
			: []),
		"",
		`The scan lists ${count(data.totals.findings, "finding")} in ${count(data.repositoriesWithFindings.length, "repository", "repositories")}, ${data.totals.critical} of them critical. I was given the ${data.findings.length} most severe in full, and the counts for each repository.`,
		"",
		"The scan was incomplete, so a low count is a count of what was read. The Not covered list on the page says what was left out.",
	].join("\n");
};

export const FOLLOW_UP_QUESTION = "How much of that is packages, and how much is secrets?";

/**
 * The follow-up in the same discussion. The data of the first message holds the most severe findings
 * only, so the answer counts those and says what it cannot count.
 */
export const followUpKinds: Scripted = (_prompt, conversation) => {
	const data = dataOf<ScanData>(conversation);
	const packages = data.findings.filter((finding) => finding.kind === "vulnerability").length;
	const secrets = data.findings.filter((finding) => finding.kind === "secret").length;
	const other = data.findings.length - packages - secrets;
	return [
		`I can only split what I was given: the ${data.findings.length} most severe of the ${data.totals.findings} findings. Of those, ${packages} are vulnerable packages, ${secrets} are secrets and ${other} are of another kind.`,
		"",
		"That says the most severe end of the scan is packages. It says nothing about the rest: the data has no count by kind for the whole scan, so I do not know how many secrets it lists in all.",
		"",
		"The Findings page can answer this exactly. Its filter by kind counts every finding, not only the part a model is sent.",
	].join("\n");
};

interface AuditData extends Incomplete {
	zonesAudited: number;
	account: { title: string; status: string; severity: string; seen: string }[];
	zones: {
		zone: string;
		plan: string;
		problems: number;
		checks: { title: string; status: string; severity: string; seen: string }[];
	}[];
}

/** The Cloudflare analysis, from the zones and account checks the server sent. */
export const cloudflareAnalysis: Scripted = (prompt) => {
	const data = dataOf<AuditData>(prompt);
	const zone = data.zones[0]!;
	const failed = zone.checks.filter((check) => check.status === "failed");
	const high = failed.filter((check) => check.severity === "high");
	const unknown = zone.checks.filter((check) => check.status === "unknown");
	const unavailable = zone.checks.filter((check) => check.status === "unavailable");
	const account = data.account.filter((check) => check.status === "failed");
	return [
		`The audit read ${count(data.zonesAudited, "zone")}. I was given ${data.zones.length === data.zonesAudited ? "all of them" : `${count(data.zones.length, "zone")}, the one with the most problems`}: ${zone.zone}, on the ${zone.plan} plan, with ${count(zone.problems, "problem")}. This covers that zone and the account.`,
		"",
		`Fix first in ${zone.zone}, all high:`,
		...high.map((check, index) => `${index + 1}. ${check.title}. ${check.seen}`),
		"",
		"Order matters for the encryption mode. Put a valid certificate on the origin server before setting Full (strict), or the site stops loading. Turn HSTS on only once every subdomain answers over HTTPS, and start with a short max-age.",
		"",
		"Quick and safe: Always Use HTTPS, the minimum TLS version and Automatic HTTPS Rewrites are single settings.",
		...(account.length > 0
			? ["", `On the account: ${account.map((check) => check.seen).join(" ")}`]
			: []),
		...(unknown.length > 0
			? [
					"",
					`Could not be checked, so unknown and not a pass: ${unknown.map((check) => check.title).join(", ")}.`,
				]
			: []),
		...(unavailable.length > 0
			? [
					"",
					`Not on this zone's plan: ${unavailable.map((check) => check.title).join(", ")}. A paid plan would add it.`,
				]
			: []),
	].join("\n");
};

/** Send to a model: a repair plan for the findings the filter shows, grouped by repository. */
export const repairPlan: Scripted = (prompt) => {
	const data = dataOf<ScanData>(prompt);
	const repos = [...new Set(data.findings.map((finding) => finding.repo))];
	const blocks = repos.flatMap((repo) => {
		const fixes = new Map<string, string>();
		for (const finding of data.findings)
			if (finding.repo === repo && finding.fix && !fixes.has(finding.fix))
				fixes.set(finding.fix, finding.location);
		return [
			repo,
			...[...fixes].flatMap(([fix, file]) => [
				`- ${fix}. File: ${file}.`,
				...(data.fixSteps[fix] ?? []).map((step) => `  ${step}`),
			]),
			"  Check: reinstall, run the tests, then scan this repository again.",
			"",
		];
	});
	return [
		...incomplete(data),
		`This plan covers only part of the scan: ${data.filtered ?? "what was sent"}. I was given ${data.findings.length} of those ${data.totals.findings} findings, in ${count(repos.length, "repository", "repositories")}.`,
		"",
		...blocks,
		"Every repair here is a package upgrade. Where a step says the change is a major version, read the changelog first. I have not invented a version or a command: each one is from the scan's own suggested fix.",
	].join("\n");
};

/**
 * Deeper analysis: one judgement per item, from the item the server sends (the finding and the
 * evidence Porchlight gathered). The verdict follows the evidence field by field, the way the task
 * describes each verdict.
 */
export const judgeItem: Scripted = (prompt) => {
	const line = prompt.split("\n").find((candidate) => candidate.startsWith("{"));
	const item = JSON.parse(line ?? "{}") as {
		kind?: string;
		location?: string;
		package?: string;
		rule?: string;
		rankingNote?: string;
		foundIn?: string;
		evidence?: {
			declared?: string;
			uses?: { file: string }[];
			usedInFiles?: number;
			onlyInTests?: boolean;
		};
		suggestedFix?: { title?: string };
	};
	const fix = item.suggestedFix?.title;
	if (item.kind === "vulnerability") {
		const evidence = item.evidence;
		const used = evidence?.usedInFiles ?? 0;
		if (used > 0 && !evidence?.onlyInTests) {
			return JSON.stringify({
				verdict: "confirmed",
				reason: `${item.package} is a ${evidence?.declared ?? "dependency"} and ${evidence?.uses?.[0]?.file ?? "the repository's own code"} imports it.`,
				steps: [
					fix ?? `Upgrade ${item.package} in ${item.location}.`,
					"Run the tests, then commit the manifest and the lockfile together.",
				],
			});
		}
		if (used > 0) {
			return JSON.stringify({
				verdict: "unlikely",
				reason: `Only test code imports ${item.package} (${evidence?.uses?.[0]?.file}).`,
				steps: [
					fix ?? `Upgrade ${item.package} in ${item.location}.`,
					"It does not ship, so this can go with the next routine update.",
				],
			});
		}
		return JSON.stringify({
			verdict: "likely",
			reason: `${item.location} lists ${item.package}, but no file of the repository's own was found importing it, so the evidence does not show the vulnerable part in use.`,
			steps: [
				fix ?? `Upgrade ${item.package} in ${item.location}.`,
				"If nothing uses the package, remove it instead.",
			],
		});
	}
	if (item.kind === "workflow") {
		return JSON.stringify({
			verdict: "confirmed",
			reason: `The rule matched the workflow file itself, at ${item.location}.`,
			steps: [
				fix ?? "Change the workflow as the roadmap says.",
				"Check the workflow's past runs for pull requests from people outside the project.",
			],
		});
	}
	if (item.kind === "secret") {
		const committed = (item.foundIn ?? "").startsWith("commit");
		return JSON.stringify({
			verdict: item.rankingNote ? "unlikely" : "likely",
			reason: item.rankingNote
				? `Porchlight's note points away from a live key: ${item.rankingNote.replace(/^Ranked lower: /, "")}.`
				: `The rule ${item.rule} matches a known key format, in a file where a real key could live (${item.location}).`,
			steps: committed
				? [
						"Rotate the key at its provider: git history keeps it readable after the file is cleaned.",
						"Take it out of the file and read it from the environment or a secret store.",
					]
				: [
						"Check whether the key is in use, and rotate it if it is.",
						"Keep it out of git: read it from the environment or a secret store.",
					],
		});
	}
	return JSON.stringify({
		verdict: "likely",
		reason: `The rule ${item.rule} matched in ${item.location}; there is no file content to judge from, only the rule, the path and the count.`,
		steps: [
			"Open the file and check whether the data is about real people.",
			"If it is, remove it and purge it from git history.",
		],
	});
};

// ---------------------------------------------------------------------------------------------
// Investigations: each turn is one JSON object, as the engine asks.

const step = (
	thought: string,
	tool: string,
	args: Record<string, unknown>,
	rationale: string,
): string =>
	JSON.stringify({
		thought,
		findings: [],
		action: { tool, args, rationale },
		done: false,
		summary: "",
	});

/** The evidence ids a prompt shows, in the order they were captured. */
function evidenceIds(seen: string[], prompt: string): string[] {
	for (const [, id] of prompt.matchAll(/evidence_id="(ev_[0-9a-f]+)"/g))
		if (!seen.includes(id!)) seen.push(id!);
	return seen;
}

/** Wraps a run's answers so every one notes the evidence ids its prompt showed; the last cites them. */
function withEvidence(turns: (string | ((ids: string[]) => string))[]): Scripted[] {
	const seen: string[] = [];
	return turns.map((turn): Scripted => (prompt) => {
		const ids = evidenceIds(seen, prompt);
		return typeof turn === "string" ? turn : turn(ids);
	});
}

export const SURFACE_GOAL =
	"Map what this website exposes to the internet and report misconfigurations, with evidence.";

/**
 * The first run: what example.test exposes. Each HTTP request and TCP connection waits for the
 * owner; record.ts approves all but the last, and one is refused by Porchlight itself (a name that
 * points into a private network).
 */
export function surfaceRun(): Scripted[] {
	return withEvidence([
		step(
			"Start with where the domain points, without touching the site.",
			"dns_lookup",
			{ host: "example.test", record_type: "AAAA" },
			"Find the address the site is served from.",
		),
		step(
			"The apex has an address. Check which certificate authorities may issue for it.",
			"dns_lookup",
			{ host: "example.test", record_type: "CAA" },
			"A missing CAA record lets any authority issue.",
		),
		step(
			"No CAA record. Now read the front page's headers.",
			"http_request",
			{ url: "https://example.test/", method: "GET" },
			"The response headers show the server software and which security headers are set.",
		),
		step(
			"The front page answers. See what plain HTTP does.",
			"http_request",
			{ url: "http://example.test/", method: "GET" },
			"Plain HTTP should redirect to HTTPS.",
		),
		step(
			"HTTP redirects to HTTPS. Check whether SSH is reachable from the internet.",
			"tcp_connect",
			{ host: "example.test", port: 22 },
			"An open SSH port on a web server is worth knowing about.",
		),
		step(
			"Port 22 accepts connections. Look for a staging host, a common place for forgotten content.",
			"dns_lookup",
			{ host: "staging.example.test", record_type: "AAAA" },
			"See whether the name exists.",
		),
		step(
			"staging.example.test exists. Read its front page.",
			"http_request",
			{ url: "https://staging.example.test/", method: "GET" },
			"Staging sites are often less locked down.",
		),
		step(
			"The staging host lists its files. Try the intranet name as well.",
			"http_request",
			{ url: "https://intranet.example.test/", method: "GET" },
			"See whether an internal site answers from outside.",
		),
		step(
			"That name points into a private network, so it was refused. Last, check whether the database port is open.",
			"tcp_connect",
			{ host: "example.test", port: 3306 },
			"A database port open to the internet would be serious.",
		),
		(ids) =>
			JSON.stringify({
				thought: "The owner denied the last connection. There is enough evidence to report.",
				findings: [
					{
						title: "The staging site lists its files to anyone",
						severity: "high",
						description:
							"https://staging.example.test/ answers with a directory listing (Index of /) that names backup/ and config.old. Anyone can open them.",
						asset: "staging.example.test",
						evidence_ids: [ids[6]],
					},
					{
						title: "SSH accepts connections from the internet",
						severity: "medium",
						description:
							"Port 22 on example.test accepted a TCP connection. Nothing was sent. If SSH is only for administration, limit it to known addresses or a VPN.",
						asset: "example.test",
						evidence_ids: [ids[4]],
					},
					{
						title: "No Strict-Transport-Security header on the front page",
						severity: "medium",
						description:
							"The response from https://example.test/ has no Strict-Transport-Security header, so a browser does not insist on HTTPS on later visits.",
						asset: "example.test",
						evidence_ids: [ids[2]],
					},
					{
						title: "Response headers name the server software and its version",
						severity: "low",
						description:
							"The front page sends Server: nginx/1.18.0 and X-Powered-By: Express, which tells anyone which advisories apply.",
						asset: "example.test",
						evidence_ids: [ids[2], ids[3]],
					},
					// Cites evidence this run never captured: Porchlight discards it, and the page says one was not kept.
					{
						title: "The database is reachable from the internet",
						severity: "critical",
						description: "Port 3306 is open.",
						asset: "example.test",
						evidence_ids: ["ev_00000000"],
					},
				],
				action: null,
				done: true,
				summary:
					"example.test serves its site over HTTPS and redirects plain HTTP. The staging host lists its files, SSH is reachable from the internet, and the front page lacks HSTS and names its software. intranet.example.test points into a private network and was not investigated.",
			}),
	]);
}

export const MAIL_GOAL = "Check how this domain's mail is protected against spoofing.";

/** The second run: mail records. The owner approved the rest of the run at its start. */
export function mailRun(): Scripted[] {
	return withEvidence([
		step(
			"Start with where mail for the domain goes.",
			"dns_lookup",
			{ host: "example.test", record_type: "MX" },
			"The MX record names the mail servers.",
		),
		step(
			"One mail server. Read the SPF record.",
			"dns_lookup",
			{ host: "example.test", record_type: "TXT" },
			"SPF is published as a TXT record on the domain.",
		),
		step(
			"SPF ends in ~all. Read the DMARC policy.",
			"dns_lookup",
			{ host: "_dmarc.example.test", record_type: "TXT" },
			"DMARC says what receivers should do with mail that fails.",
		),
		step(
			"DMARC only reports. Check for a security contact while here.",
			"http_request",
			{ url: "https://example.test/.well-known/security.txt", method: "HEAD" },
			"A security.txt tells researchers where to report a problem.",
		),
		(ids) =>
			JSON.stringify({
				thought: "The mail records are read. Report.",
				findings: [
					{
						title: "DMARC only reports: spoofed mail is still delivered",
						severity: "medium",
						description:
							"The record at _dmarc.example.test is p=none. Receivers send reports but deliver mail that fails the checks. Move to p=quarantine once the reports show only your own senders.",
						asset: "example.test",
						evidence_ids: [ids[2]],
					},
					{
						title: "SPF ends in ~all",
						severity: "low",
						description:
							"The SPF record ends in ~all (soft fail). With DMARC at p=none this does not stop spoofed mail. Use -all once every sender is listed.",
						asset: "example.test",
						evidence_ids: [ids[1]],
					},
					{
						title: "No security.txt",
						severity: "info",
						description:
							"https://example.test/.well-known/security.txt answers 404, so there is no published contact for reporting a security problem.",
						asset: "example.test",
						evidence_ids: [ids[3]],
					},
				],
				action: null,
				done: true,
				summary:
					"Mail for example.test goes to one server. SPF soft-fails and DMARC only reports, so mail that pretends to come from the domain is still delivered. No DKIM selector was looked for.",
			}),
	]);
}
