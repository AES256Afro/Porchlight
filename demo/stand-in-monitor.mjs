// A stand-in for the monitor's API (and for Ollama's two endpoints), with made-up domains and
// findings: seven domains on reserved names, each in a different situation (many findings and
// changes, scans that now fail, nothing to report, certificates about to end, leftover DNS records,
// and two still waiting for their ownership record). Two uses:
//   - imported, `standInFetch` answers like `fetch` does, so the demo recorder can give it to
//     Porchlight's own server in place of the network;
//   - run with `node demo/stand-in-monitor.mjs [port]`, it listens on 127.0.0.1 for a local
//     Porchlight to point PORCHLIGHT_MONITOR_URL at (with PORCHLIGHT_ADMIN_TOKEN=STAND_IN_TOKEN).
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

/** Not a secret: the stand-in answers anyone who sends it. */
export const STAND_IN_TOKEN = "stand-in-admin-token-0123456789abcdef0123";

const challenge = (name) => ({
	type: "TXT",
	name: `_porchlight-challenge.${name}`,
	value: "porchlight-verify=0123456789abcdef0123456789abcdef0123456789abcdef",
});
const initialDomains = () =>
	new Map([
		[
			"example.test",
			{
				name: "example.test",
				verified: true,
				verifiedAt: "2026-11-01T10:00:00Z",
				lastScanAt: "2026-11-20T09:00:00Z",
				lastScanStatus: "ok",
				errorStreak: 0,
			},
		],
		[
			"shop-with-a-rather-long-name.example",
			{
				name: "shop-with-a-rather-long-name.example",
				verified: true,
				verifiedAt: "2026-11-02T10:00:00Z",
				lastScanAt: "2026-11-20T08:00:00Z",
				lastScanStatus: "error",
				errorStreak: 3,
			},
		],
		[
			"new.example",
			{
				name: "new.example",
				verified: false,
				verifiedAt: null,
				lastScanAt: null,
				lastScanStatus: null,
				errorStreak: 0,
			},
		],
		[
			"clean.example",
			{
				name: "clean.example",
				verified: true,
				verifiedAt: "2026-10-12T10:00:00Z",
				lastScanAt: "2026-11-20T07:00:00Z",
				lastScanStatus: "ok",
				errorStreak: 0,
			},
		],
		[
			"certs.example.com",
			{
				name: "certs.example.com",
				verified: true,
				verifiedAt: "2026-09-03T10:00:00Z",
				lastScanAt: "2026-11-20T07:30:00Z",
				lastScanStatus: "ok",
				errorStreak: 0,
			},
		],
		[
			"campaign.example.net",
			{
				name: "campaign.example.net",
				verified: true,
				verifiedAt: "2026-06-21T10:00:00Z",
				lastScanAt: "2026-11-20T06:30:00Z",
				lastScanStatus: "ok",
				errorStreak: 0,
			},
		],
		[
			"staging.example.org",
			{
				name: "staging.example.org",
				verified: false,
				verifiedAt: null,
				lastScanAt: null,
				lastScanStatus: null,
				errorStreak: 0,
			},
		],
	]);
let domains = initialDomains();

const host = (i) => `service-${i}.internal-cluster-name.example.test`;
export const DOMAIN_REPORT = {
	domain: "example.test",
	takenAt: "2026-11-20T09:00:00Z",
	baseline: false,
	hostCount: 18,
	changes: [
		{ kind: "host_added", host: host(1) },
		{
			kind: "dns_changed",
			host: "example.test",
			record: "TXT",
			before: [
				"v=spf1 include:_spf.example-mail-provider.example include:servers.mcsv.example ~all",
			],
			after: [
				"v=spf1 include:_spf.example-mail-provider.example include:servers.mcsv.example include:another.example -all",
				"google-site-verification=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG",
			],
		},
		{ kind: "https_changed", host: host(2), before: "HTTP 200", after: "unreachable" },
	],
	newFindings: [],
	resolvedFindings: [
		{
			id: `missing-header:${host(7)}:x-content-type-options`,
			severity: "low",
			host: host(7),
			basis: "http",
			title: "Missing x-content-type-options header",
		},
	],
	findings: [
		{
			id: `dangling-cname:${host(3)}`,
			severity: "high",
			host: host(3),
			basis: "dns",
			title:
				"CNAME target abandoned-bucket-name-that-is-long.s3-website.example does not resolve; check for subdomain takeover",
		},
		{
			id: "cert-expiring:example.test",
			severity: "medium",
			host: "example.test",
			basis: "cert",
			title: "Latest certificate in CT logs expires 2026-11-30; no renewal logged yet",
		},
		{
			id: "weak-hsts:example.test",
			severity: "low",
			host: "example.test",
			basis: "http",
			title:
				"Strict-Transport-Security lasts 1 hour; use at least 180 days so browsers keep insisting on HTTPS",
		},
		{
			id: "insecure-cookies:example.test",
			severity: "low",
			host: "example.test",
			basis: "http",
			title:
				"Cookies set without the Secure flag, so a browser would also send them over plain HTTP: lang, theme",
		},
		{
			id: "no-dnssec:example.test",
			severity: "low",
			host: "example.test",
			basis: "apex",
			title:
				"DNSSEC is not enabled: DNS answers for this domain are not signed, so a forged one cannot be told apart",
		},
		{
			id: "weak-spf:example.test",
			severity: "medium",
			host: "example.test",
			basis: "apex",
			title: "The SPF record ends in +all, which lets any server send mail as this domain",
		},
		...["strict-transport-security", "content-security-policy", "permissions-policy"].map(
			(header, i) => ({
				id: `missing-header:${host(4 + i)}:${header}`,
				severity: i < 2 ? "medium" : "low",
				host: host(4 + i),
				basis: "http",
				title: `Missing ${header} header`,
			}),
		),
	],
	notes: [
		"6 of 18 known hosts were not checked this time: each scan checks 12, and the rest take turns in later scans.",
	],
};
DOMAIN_REPORT.newFindings = DOMAIN_REPORT.findings.slice(1, 3);

const finding = (id, severity, host, basis, title) => ({ id, severity, host, basis, title });

/** The other scanned domains: one with nothing to report, one about certificates, one about leftover DNS, one whose scans now fail. */
const CLEAN_REPORT = {
	domain: "clean.example",
	takenAt: "2026-11-20T07:00:00Z",
	baseline: false,
	hostCount: 3,
	changes: [],
	newFindings: [],
	resolvedFindings: [],
	findings: [],
	notes: [],
};
const CERTS_REPORT = {
	domain: "certs.example.com",
	takenAt: "2026-11-20T07:30:00Z",
	baseline: false,
	hostCount: 5,
	changes: [
		{
			kind: "issuer_added",
			host: "pay.certs.example.com",
			issuer: "Example Trust Services CA",
			names: ["pay.certs.example.com"],
		},
	],
	newFindings: [],
	resolvedFindings: [],
	findings: [
		finding(
			"cert-expired:legacy.certs.example.com",
			"high",
			"legacy.certs.example.com",
			"cert",
			"Latest certificate in CT logs expired 2026-11-12; no replacement logged",
		),
		finding(
			"cert-expiring:certs.example.com",
			"medium",
			"certs.example.com",
			"cert",
			"Latest certificate in CT logs expires 2026-11-27; no renewal logged yet",
		),
		finding(
			"cert-expiring:api.certs.example.com",
			"medium",
			"api.certs.example.com",
			"cert",
			"Latest certificate in CT logs expires 2026-12-02; no renewal logged yet",
		),
		finding(
			"caa-unlisted-issuer:certs.example.com:example-trust.example",
			"medium",
			"certs.example.com",
			"cert",
			"The certificate log lists a certificate from Example Trust Services CA (for pay.certs.example.com), which this domain's CAA record does not allow. If you use this authority, add it to the record; if not, and it was not issued before the record changed or allowed by a CAA record on that name or where its CNAME points, it may be mis-issued",
		),
		finding(
			"https-failed:legacy.certs.example.com",
			"medium",
			"legacy.certs.example.com",
			"http",
			"HTTPS fails on this host: the certificate or the TLS handshake was refused. Visitors see a warning or no page",
		),
	],
	notes: [],
};
CERTS_REPORT.newFindings = CERTS_REPORT.findings.slice(1, 2);
const CAMPAIGN_REPORT = {
	domain: "campaign.example.net",
	takenAt: "2026-11-20T06:30:00Z",
	baseline: false,
	hostCount: 6,
	changes: [
		{ kind: "host_removed", host: "spring-sale.campaign.example.net" },
		{
			kind: "https_changed",
			host: "launch.campaign.example.net",
			before: "HTTP 200",
			after: "unreachable",
		},
	],
	newFindings: [],
	resolvedFindings: [],
	findings: [
		finding(
			"dangling-cname:launch.campaign.example.net",
			"high",
			"launch.campaign.example.net",
			"dns",
			"CNAME target launch-2025.pages-host.example does not resolve; check for subdomain takeover",
		),
		finding(
			"dangling-cname:survey.campaign.example.net",
			"high",
			"survey.campaign.example.net",
			"dns",
			"CNAME target campaign-survey.forms-host.example does not resolve; check for subdomain takeover",
		),
		finding(
			"redirect-offsite:campaign.example.net",
			"low",
			"campaign.example.net",
			"http",
			"The front page redirects outside campaign.example.net, to www.example.net; Porchlight does not follow it, so check that the site is yours",
		),
		finding(
			"version-header:assets.campaign.example.net",
			"low",
			"assets.campaign.example.net",
			"http",
			"Response headers name the software and its version (Server: nginx/1.18.0), which tells anyone which advisories apply",
		),
		finding(
			"no-caa:campaign.example.net",
			"low",
			"campaign.example.net",
			"apex",
			"No CAA record on this name; a CAA record on a parent domain, which is not checked, may still limit who can issue",
		),
	],
	notes: [],
};
CAMPAIGN_REPORT.newFindings = CAMPAIGN_REPORT.findings.slice(0, 1);
/** The last scan that worked, before three in a row failed. */
const SHOP_REPORT = {
	domain: "shop-with-a-rather-long-name.example",
	takenAt: "2026-11-17T08:00:00Z",
	baseline: false,
	hostCount: 4,
	changes: [],
	newFindings: [],
	resolvedFindings: [],
	findings: [
		finding(
			"weak-hsts:shop-with-a-rather-long-name.example",
			"medium",
			"shop-with-a-rather-long-name.example",
			"http",
			"Strict-Transport-Security has max-age=0, which tells browsers to stop insisting on HTTPS",
		),
		finding(
			"script-readable-cookies:checkout.shop-with-a-rather-long-name.example",
			"low",
			"checkout.shop-with-a-rather-long-name.example",
			"http",
			"Sign-in cookies set without the HttpOnly flag, so a script on the page can read them: session",
		),
	],
	notes: [],
};
const REPORTS = new Map(
	[DOMAIN_REPORT, CLEAN_REPORT, CERTS_REPORT, CAMPAIGN_REPORT, SHOP_REPORT].map((report) => [
		report.domain,
		report,
	]),
);

const open = (r) => ({
	high: r.findings.filter((f) => f.severity === "high").length,
	medium: r.findings.filter((f) => f.severity === "medium").length,
	low: r.findings.filter((f) => f.severity === "low").length,
});
const HISTORY = [
	{
		takenAt: DOMAIN_REPORT.takenAt,
		baseline: false,
		changes: DOMAIN_REPORT.changes,
		newFindings: DOMAIN_REPORT.newFindings,
		resolvedFindings: DOMAIN_REPORT.resolvedFindings,
		openFindings: open(DOMAIN_REPORT),
		hostCount: 18,
		notes: DOMAIN_REPORT.notes,
	},
	{
		takenAt: "2026-11-19T09:00:00Z",
		baseline: false,
		changes: [],
		newFindings: [],
		resolvedFindings: [],
		openFindings: { high: 1, medium: 2, low: 2 },
		hostCount: 17,
		notes: [],
	},
	{
		takenAt: "2026-11-18T09:00:00Z",
		baseline: false,
		changes: [{ kind: "host_removed", host: "old.example.test" }],
		newFindings: [],
		resolvedFindings: [
			{
				id: "cert-expired:old.example.test",
				severity: "high",
				host: "old.example.test",
				basis: "cert",
				title: "Latest certificate in CT logs expired 2026-11-01; no replacement logged",
			},
		],
		openFindings: { high: 1, medium: 2, low: 2 },
		hostCount: 17,
		notes: [],
	},
	{
		takenAt: "2026-11-17T09:00:00Z",
		baseline: true,
		changes: [],
		newFindings: [],
		resolvedFindings: [],
		openFindings: { high: 2, medium: 2, low: 2 },
		hostCount: 18,
		notes: [],
	},
];
/** A scan's line in a domain's history, as the monitor keeps it. */
const entry = (report, more = {}) => ({
	takenAt: report.takenAt,
	baseline: report.baseline,
	changes: report.changes,
	newFindings: report.newFindings,
	resolvedFindings: report.resolvedFindings,
	openFindings: open(report),
	hostCount: report.hostCount,
	notes: report.notes,
	...more,
});
const quiet = (takenAt, openFindings, hostCount, more = {}) => ({
	takenAt,
	baseline: false,
	changes: [],
	newFindings: [],
	resolvedFindings: [],
	openFindings,
	hostCount,
	notes: [],
	...more,
});
const HISTORIES = new Map([
	["example.test", HISTORY],
	[
		"clean.example",
		[
			entry(CLEAN_REPORT),
			quiet("2026-11-19T07:00:00Z", { high: 0, medium: 0, low: 0 }, 3),
			quiet("2026-11-18T07:00:00Z", { high: 0, medium: 0, low: 0 }, 3, {
				resolvedFindings: [
					finding(
						"missing-header:clean.example:strict-transport-security",
						"medium",
						"clean.example",
						"http",
						"Missing strict-transport-security header",
					),
				],
			}),
			quiet("2026-11-17T07:00:00Z", { high: 0, medium: 1, low: 0 }, 3, { baseline: true }),
		],
	],
	[
		"certs.example.com",
		[
			entry(CERTS_REPORT),
			quiet("2026-11-19T07:30:00Z", { high: 1, medium: 3, low: 0 }, 5),
			quiet("2026-11-13T07:30:00Z", { high: 1, medium: 3, low: 0 }, 5, {
				newFindings: CERTS_REPORT.findings.slice(0, 1).concat(CERTS_REPORT.findings.slice(4)),
			}),
			quiet("2026-11-06T07:30:00Z", { high: 0, medium: 2, low: 0 }, 5, { baseline: true }),
		],
	],
	[
		"campaign.example.net",
		[
			entry(CAMPAIGN_REPORT),
			quiet("2026-11-19T06:30:00Z", { high: 1, medium: 0, low: 3 }, 7),
			quiet("2026-11-18T06:30:00Z", { high: 1, medium: 0, low: 3 }, 7, { baseline: true }),
		],
	],
	[
		"shop-with-a-rather-long-name.example",
		[
			entry(SHOP_REPORT),
			quiet("2026-11-16T08:00:00Z", { high: 0, medium: 1, low: 1 }, 4, { baseline: true }),
		],
	],
]);

/** One name of a domain's inventory, as the monitor lists it. Addresses are from the documentation ranges. */
const hostView = (report, name, i, more = {}) => ({
	name,
	probed: true,
	checkedAt: report.takenAt,
	dns: { a: [`203.0.113.${10 + i}`], aaaa: [], cname: [] },
	cert: { notBefore: "2026-09-01T00:00:00Z", notAfter: "2026-12-30T00:00:00Z" },
	https: { ok: true, status: 200 },
	findings: report.findings.filter((f) => f.host === name).length,
	...more,
});
const unreachable = { https: { ok: false, error: "the connection timed out" } };
const dangling = (target) => ({
	dns: { a: [], aaaa: [], cname: [target] },
	cert: null,
	https: null,
});
const INVENTORIES = new Map([
	[
		"example.test",
		{
			hosts: [
				hostView(DOMAIN_REPORT, "example.test", 0, {
					cert: { notBefore: "2026-09-01T00:00:00Z", notAfter: "2026-11-30T00:00:00Z" },
				}),
				...Array.from({ length: 17 }, (_, i) =>
					hostView(DOMAIN_REPORT, host(i + 1), i + 1, {
						...(i + 1 === 2 ? unreachable : {}),
						...(i + 1 === 3
							? dangling("abandoned-bucket-name-that-is-long.s3-website.example")
							: {}),
						// Twelve are checked each scan; the rest wait their turn (the report's note says so).
						...(i + 1 >= 12 ? { probed: false, checkedAt: "2026-11-19T09:00:00Z" } : {}),
					}),
				),
			],
			gone: [{ name: "old.example.test", since: "2026-11-18T09:00:00Z" }],
		},
	],
	[
		"clean.example",
		{
			hosts: ["clean.example", "www.clean.example", "mail.clean.example"].map((name, i) =>
				hostView(CLEAN_REPORT, name, i + 40),
			),
			gone: [],
		},
	],
	[
		"certs.example.com",
		{
			hosts: [
				hostView(CERTS_REPORT, "certs.example.com", 50, {
					cert: { notBefore: "2026-08-29T00:00:00Z", notAfter: "2026-11-27T00:00:00Z" },
				}),
				hostView(CERTS_REPORT, "api.certs.example.com", 51, {
					cert: { notBefore: "2026-09-03T00:00:00Z", notAfter: "2026-12-02T00:00:00Z" },
				}),
				hostView(CERTS_REPORT, "legacy.certs.example.com", 52, {
					cert: { notBefore: "2026-08-14T00:00:00Z", notAfter: "2026-11-12T00:00:00Z" },
					https: { ok: false, error: "the certificate has expired" },
				}),
				hostView(CERTS_REPORT, "pay.certs.example.com", 53),
				hostView(CERTS_REPORT, "www.certs.example.com", 54),
			],
			gone: [],
		},
	],
	[
		"campaign.example.net",
		{
			hosts: [
				hostView(CAMPAIGN_REPORT, "campaign.example.net", 60, { https: { ok: true, status: 301 } }),
				hostView(CAMPAIGN_REPORT, "assets.campaign.example.net", 61),
				hostView(
					CAMPAIGN_REPORT,
					"launch.campaign.example.net",
					62,
					dangling("launch-2025.pages-host.example"),
				),
				hostView(
					CAMPAIGN_REPORT,
					"survey.campaign.example.net",
					63,
					dangling("campaign-survey.forms-host.example"),
				),
				hostView(CAMPAIGN_REPORT, "www.campaign.example.net", 64),
				hostView(CAMPAIGN_REPORT, "newsletter.campaign.example.net", 65),
			],
			gone: [{ name: "spring-sale.campaign.example.net", since: "2026-11-20T06:30:00Z" }],
		},
	],
	[
		"shop-with-a-rather-long-name.example",
		{
			hosts: ["", "www.", "checkout.", "static."].map((label, i) =>
				hostView(SHOP_REPORT, `${label}shop-with-a-rather-long-name.example`, i + 70),
			),
			gone: [],
		},
	],
]);
const PAGE_SIZE = 200;

const view = (d) => ({
	...d,
	openFindings: REPORTS.has(d.name) ? open(REPORTS.get(d.name)) : null,
	challenge: challenge(d.name),
});

/** Puts the domains back as they started; the recorder calls it so a run does not depend on an earlier one. */
export function resetStandIn() {
	domains = initialDomains();
}

/**
 * Answers one request the way the monitor would. `path` is the URL's path, `body` the parsed JSON
 * body of a POST, `authorization` the header as sent, `query` the URL's search parameters.
 *
 * @returns {{ status: number, body: unknown }}
 */
export function standIn(method, path, body, authorization, query) {
	if (path === "/api/tags") return { status: 200, body: { models: [{ name: "demo:latest" }] } };
	if (authorization !== `Bearer ${STAND_IN_TOKEN}`)
		return { status: 401, body: { error: "Unauthorized" } };
	const parts = path.split("/").filter(Boolean);
	if (parts[0] !== "domains") return { status: 404, body: { error: "Not found" } };
	if (parts.length === 1 && method === "GET")
		return { status: 200, body: { domains: [...domains.values()].map(view) } };
	if (parts.length === 1 && method === "POST") {
		const name = body?.domain;
		if (typeof name !== "string" || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(name))
			return {
				status: 400,
				body: { error: 'Body must be {"domain": "example.com"} with a valid domain name' },
			};
		domains.set(name, {
			name,
			verified: false,
			verifiedAt: null,
			lastScanAt: null,
			lastScanStatus: null,
			errorStreak: 0,
		});
		return { status: 201, body: { domain: view(domains.get(name)) } };
	}
	const d = domains.get(decodeURIComponent(parts[1] ?? ""));
	if (!d) return { status: 404, body: { error: "Domain is not registered" } };
	if (parts.length === 2 && method === "GET")
		return {
			status: 200,
			body: { domain: view(d), report: REPORTS.get(d.name) ?? null, text: null },
		};
	if (parts.length === 2 && method === "DELETE") {
		domains.delete(d.name);
		return { status: 200, body: { deleted: d.name } };
	}
	if (parts[2] === "history" && method === "GET")
		return {
			status: 200,
			body: { domain: d.name, history: HISTORIES.get(d.name) ?? [] },
		};
	if (parts[2] === "hosts" && method === "GET") {
		const inventory = INVENTORIES.get(d.name);
		if (!inventory) return { status: 404, body: { error: `${d.name} has not been scanned yet` } };
		const page = Math.max(1, Number(query?.get("page") ?? 1) || 1);
		return {
			status: 200,
			body: {
				domain: d.name,
				takenAt: REPORTS.get(d.name).takenAt,
				total: inventory.hosts.length,
				page,
				pageSize: PAGE_SIZE,
				hosts: inventory.hosts.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
				gone: page === 1 ? inventory.gone : [],
			},
		};
	}
	if (parts[2] === "verify")
		return {
			status: 409,
			body: {
				error: "Verification TXT record not found. DNS changes can take a few minutes to appear.",
				challenge: challenge(d.name),
			},
		};
	if (parts[2] === "scan")
		return { status: 200, body: { report: REPORTS.get(d.name) ?? DOMAIN_REPORT, text: "" } };
	return { status: 404, body: { error: "Not found" } };
}

/** `standIn` with fetch's signature, for code that takes a fetch function. */
export async function standInFetch(input, init = {}) {
	const url = new URL(String(input));
	const headers = new Headers(init.headers);
	const body = typeof init.body === "string" && init.body ? JSON.parse(init.body) : undefined;
	const answer = standIn(
		init.method ?? "GET",
		url.pathname,
		body,
		headers.get("authorization") ?? undefined,
		url.searchParams,
	);
	return Response.json(answer.body, { status: answer.status });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const port = Number(process.argv[2] ?? 4796);
	createServer((req, res) => {
		let text = "";
		req.on("data", (chunk) => (text += chunk));
		req.on("end", () => {
			const url = new URL(req.url ?? "/", "http://x");
			const answer = standIn(
				req.method ?? "GET",
				url.pathname,
				text ? JSON.parse(text) : undefined,
				req.headers.authorization,
				url.searchParams,
			);
			res.writeHead(answer.status, { "content-type": "application/json" });
			res.end(JSON.stringify(answer.body));
		});
	}).listen(port, "127.0.0.1", () =>
		console.log(`Stand-in monitor on http://127.0.0.1:${port} (token: ${STAND_IN_TOKEN})`),
	);
}
