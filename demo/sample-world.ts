// What stands behind the demo's second recording ("sample results"): a made-up Cloudflare account, a
// made-up GitHub account, a made-up Mac, a scripted model and a scripted network, in place of the
// real ones. record.ts gives these to Porchlight's own server, so every answer in the recording is
// the product's, made from this data.
//
// Nothing here is real: names are reserved ones (example.test, example.com, .example), addresses are
// from the documentation ranges, and token- and key-shaped values are assembled at run time, so this
// repository's own secret scan has nothing to find.
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { MANAGED_RULESETS } from "../cli/src/cloudflare/rules.ts";
import { checkHost, type HostCheckOptions } from "../cli/src/host/check.ts";
import type { HostReport } from "../cli/src/host/types.ts";
import type { Net } from "../cli/src/investigate/tools.ts";
import { ToolMissingError, type ExecResult, type Runner } from "../cli/src/repos/exec.ts";
import { fakeCloudflareToken } from "../cli/test/cloudflare-fake.ts";
import { fakeGithubToken } from "../cli/test/github-fake.ts";
import { fakeAwsKeyId } from "../cli/test/helpers.ts";
import { STAND_IN_TOKEN, standInFetch } from "./stand-in-monitor.mjs";

/** The model every answer in the recording is labelled with: plainly not a real one. */
export const MODEL = { url: "http://localhost:11434", name: "sample-model" };
export const MONITOR_URL = "https://monitor.demo.invalid";
/** The domain the investigations and the ownership record are about. The stand-in monitor watches it too. */
export const PROVEN_DOMAIN = "example.test";
/** The value the stand-in monitor gives every domain's challenge record. */
const CHALLENGE_VALUE = "porchlight-verify=0123456789abcdef0123456789abcdef0123456789abcdef";

const DAY = 86_400_000;
type Json = Record<string, unknown>;

// ---------------------------------------------------------------------------------------------
// Cloudflare: one account, four zones on three plans.

const ACCOUNT_ID = "0a1b2c3d4e5f60718293a4b5c6d7e8f9";
const SELF_TOKEN_ID = "33333333333333333333333333333333";

interface Zone {
	id: string;
	name: string;
	plan: { legacy_id: string; name: string };
	settings: Json;
	records: Json[];
	dnssec: "active" | "disabled";
	/** Days until the certificate visitors get ends. */
	certificateDays: number;
	/** Managed WAF rulesets deployed. */
	waf: string[] | null;
	botFightMode: boolean | "denied";
	/** Every zone-settings read answers 403, as for a token whose zone permissions leave this zone out. */
	denySettings?: boolean;
}

const strongSettings = {
	ssl: "strict",
	always_use_https: "on",
	min_tls_version: "1.2",
	tls_1_3: "on",
	security_header: {
		strict_transport_security: {
			enabled: true,
			max_age: 31_536_000,
			include_subdomains: true,
			preload: false,
		},
	},
	automatic_https_rewrites: "on",
	security_level: "medium",
	browser_check: "on",
	tls_client_auth: "on",
};

const ZONES: Zone[] = [
	{
		id: "11111111111111111111111111111111",
		name: PROVEN_DOMAIN,
		plan: { legacy_id: "free", name: "Free Website" },
		settings: {
			ssl: "flexible",
			always_use_https: "off",
			min_tls_version: "1.0",
			tls_1_3: "on",
			security_header: { strict_transport_security: { enabled: false, max_age: 0 } },
			automatic_https_rewrites: "off",
			security_level: "medium",
			browser_check: "on",
			tls_client_auth: "off",
		},
		records: [
			{ type: "A", name: "example.test", content: "203.0.113.10", proxied: true },
			{ type: "A", name: "www.example.test", content: "203.0.113.10", proxied: true },
			{ type: "A", name: "origin.example.test", content: "203.0.113.10", proxied: false },
			{ type: "A", name: "nas.example.test", content: "10.20.0.5", proxied: false },
			{
				type: "CNAME",
				name: "assets.example.test",
				content: "old-shop-assets.s3-website.example",
				proxied: false,
			},
			{
				type: "CNAME",
				name: "status.example.test",
				content: "example-test.status-host.example",
				proxied: false,
			},
			{ type: "CNAME", name: "blog.example.test", content: "missing.example.test", proxied: true },
			{ type: "MX", name: "example.test", content: "mx.mail-host.example", proxied: false },
			{
				type: "TXT",
				name: "example.test",
				content: '"v=spf1 include:_spf.mail-host.example ~all"',
			},
			{
				type: "TXT",
				name: "_dmarc.example.test",
				content: '"v=DMARC1; p=none; rua=mailto:dmarc@example.test"',
			},
			{ type: "TXT", name: "_porchlight-challenge.example.test", content: `"${CHALLENGE_VALUE}"` },
		],
		dnssec: "disabled",
		certificateDays: 9,
		waf: null,
		botFightMode: false,
	},
	{
		id: "22222222222222222222222222222222",
		name: "example.com",
		plan: { legacy_id: "pro", name: "Pro Website" },
		settings: { ...strongSettings, ssl_automatic_mode: "custom", tls_1_3: "zrt" },
		records: [
			{ type: "A", name: "example.com", content: "198.51.100.7", proxied: true },
			{ type: "A", name: "www.example.com", content: "198.51.100.7", proxied: true },
			{
				type: "CNAME",
				name: "docs.example.com",
				content: "example-com.docs-host.example",
				proxied: true,
			},
			{ type: "CAA", name: "example.com", content: '0 issue "ca.example"' },
			{ type: "MX", name: "example.com", content: "mx.mail-host.example", proxied: false },
			{ type: "TXT", name: "example.com", content: '"v=spf1 include:_spf.mail-host.example -all"' },
			{
				type: "TXT",
				name: "_dmarc.example.com",
				content: '"v=DMARC1; p=reject; rua=mailto:dmarc@example.com"',
			},
			{ type: "TXT", name: "s1._domainkey.example.com", content: '"v=DKIM1; k=rsa; p=MIIB"' },
		],
		dnssec: "active",
		certificateDays: 70,
		waf: [MANAGED_RULESETS.cloudflare, MANAGED_RULESETS.owasp],
		botFightMode: "denied",
	},
	{
		id: "44444444444444444444444444444444",
		name: "shop.example",
		plan: { legacy_id: "business", name: "Business Website" },
		settings: {
			...strongSettings,
			ssl: "full",
			min_tls_version: "1.1",
			security_header: {
				strict_transport_security: {
					enabled: true,
					max_age: 86_400,
					include_subdomains: false,
					preload: false,
				},
			},
			tls_client_auth: "off",
		},
		records: [
			{ type: "A", name: "shop.example", content: "192.0.2.44", proxied: true },
			{ type: "A", name: "checkout.shop.example", content: "192.0.2.44", proxied: true },
			{ type: "A", name: "admin.shop.example", content: "192.0.2.45", proxied: false },
			{ type: "CNAME", name: "cdn.shop.example", content: "shop.example", proxied: true },
			{ type: "MX", name: "shop.example", content: "mx.mail-host.example", proxied: false },
			{
				type: "TXT",
				name: "shop.example",
				content: '"v=spf1 include:_spf.mail-host.example +all"',
			},
		],
		dnssec: "active",
		certificateDays: 41,
		waf: [MANAGED_RULESETS.cloudflare],
		botFightMode: true,
	},
	{
		id: "55555555555555555555555555555555",
		name: "intranet.example",
		plan: { legacy_id: "free", name: "Free Website" },
		settings: strongSettings,
		records: [
			{ type: "A", name: "intranet.example", content: "192.0.2.80", proxied: true },
			{ type: "TXT", name: "intranet.example", content: '"v=spf1 -all"' },
			{ type: "TXT", name: "_dmarc.intranet.example", content: '"v=DMARC1; p=reject"' },
		],
		dnssec: "disabled",
		certificateDays: 60,
		waf: [MANAGED_RULESETS.free],
		botFightMode: true,
		denySettings: true,
	},
];

function cloudflareApi(now: Date) {
	const iso = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
	const envelope = (result: unknown, status = 200) =>
		Response.json(
			{
				success: status < 400,
				errors:
					status < 400
						? []
						: [
								{
									code: status,
									message:
										status === 403 ? "Unauthorized to access requested resource" : "Not found",
								},
							],
				messages: [],
				result,
				result_info: { page: 1, total_pages: 1 },
			},
			{ status },
		);
	const list = (items: unknown[], url: URL) => {
		const perPage = Number(url.searchParams.get("per_page") ?? "20");
		const page = Number(url.searchParams.get("page") ?? "1");
		return Response.json({
			success: true,
			errors: [],
			messages: [],
			result: items.slice((page - 1) * perPage, page * perPage),
			result_info: {
				page,
				per_page: perPage,
				total_pages: Math.max(1, Math.ceil(items.length / perPage)),
				total_count: items.length,
			},
		});
	};
	const account = { id: ACCOUNT_ID, name: "Example Trading Ltd" };
	const everyZone = { "com.cloudflare.api.account.zone.*": "*" };
	const tokens = [
		{
			id: "66666666666666666666666666666666",
			name: "ci deploy",
			status: "active",
			issued_on: iso(-400),
			last_used_on: iso(-2),
			policies: [
				{
					effect: "allow",
					resources: everyZone,
					permission_groups: [{ name: "Zone Settings Write" }, { name: "DNS Write" }],
				},
			],
		},
		{
			id: "77777777777777777777777777777777",
			name: "old migration script",
			status: "active",
			issued_on: iso(-500),
			last_used_on: iso(-300),
			expires_on: iso(30),
			policies: [
				{
					effect: "allow",
					resources: { [`com.cloudflare.api.account.zone.${ZONES[1]!.id}`]: "*" },
					permission_groups: [{ name: "DNS Read" }],
				},
			],
		},
	];
	const userTokens = [
		{
			id: SELF_TOKEN_ID,
			name: "Porchlight audit",
			status: "active",
			issued_on: iso(-20),
			policies: [
				{ effect: "allow", resources: everyZone, permission_groups: [{ name: "Zone Read" }] },
			],
		},
	];
	const members = [
		{
			status: "accepted",
			user: { email: "alex@example.com", two_factor_authentication_enabled: false },
			roles: [{ name: "Super Administrator - All Privileges" }],
		},
		{
			status: "accepted",
			user: { email: "sam@example.com", two_factor_authentication_enabled: true },
			roles: [{ name: "Administrator" }],
		},
		{
			status: "pending",
			user: { email: "contractor@example.org", two_factor_authentication_enabled: false },
			roles: [{ name: "Administrator Read Only" }],
		},
	];
	// As a real account answers with status=all: the certificate in use, the backup Cloudflare keeps beside
	// it, and an old pack on its way out.
	const packs = (zone: Zone) => {
		const hosts = [zone.name, `*.${zone.name}`];
		return [
			{
				type: "universal",
				status: "backup_issued",
				hosts,
				certificates: [{ expires_on: iso(5), status: "backup_issued" }],
			},
			{
				type: "universal",
				status: "active",
				hosts,
				certificates: [{ expires_on: iso(zone.certificateDays), status: "active" }],
			},
			{
				type: "universal",
				status: "pending_deletion",
				hosts,
				certificates: [{ expires_on: iso(-9), status: "expired" }],
			},
		];
	};

	// AI crawler settings, custom rules, redirect rules and Worker routes, by zone.
	const ai: Record<string, Json> = {
		"11111111111111111111111111111111": { ai_bots_protection: "disabled", crawler_protection: "disabled", is_robots_txt_managed: false },
		"44444444444444444444444444444444": { ai_bots_protection: "block", crawler_protection: "enabled", is_robots_txt_managed: true },
	};
	const customRules: Record<string, Json[]> = {
		"11111111111111111111111111111111": [
			{
				id: "c1",
				description: "let the uptime checker through",
				action: "skip",
				enabled: true,
				expression: '(http.host eq "status.example.test")',
				action_parameters: { phases: ["http_request_sbfm"], products: ["bic"] },
			},
		],
		"44444444444444444444444444444444": [
			{
				id: "c2",
				description: "payment webhook",
				action: "skip",
				enabled: true,
				expression: '(http.request.uri.path eq "/webhooks/payments")',
				action_parameters: { phases: ["http_request_sbfm"] },
			},
		],
	};
	const redirects: Record<string, Json[]> = {
		"22222222222222222222222222222222": [
			{
				id: "r1",
				description: "old docs",
				action: "redirect",
				enabled: true,
				expression: '(http.host eq "help.example.com")',
				action_parameters: { from_value: { status_code: 301, target_url: { value: "http://docs.example.com/" } } },
			},
		],
		"44444444444444444444444444444444": [
			{
				id: "r2",
				description: "www to apex",
				action: "redirect",
				enabled: true,
				expression: '(http.host eq "www.shop.example")',
				action_parameters: { from_value: { status_code: 301, target_url: { expression: 'concat("https://shop.example", http.request.uri.path)' } } },
			},
		],
	};
	const routes: Record<string, Json[]> = {
		"44444444444444444444444444444444": [{ id: "w1", pattern: "shop.example/api/*", script: "shop-api" }],
	};
	// Workers: one on a route, one on its own domain that still answers on workers.dev, one with no way
	// in, and a custom domain left pointing at a Worker that was deleted.
	const workersDev: Record<string, boolean> = { "shop-api": false, "status-page": true, "old-cron": false };
	const workerDomains = [
		{ id: "d1", hostname: "status.example.com", service: "status-page", zone_name: "example.com", environment: "production" },
		{ id: "d2", hostname: "beta.example.com", service: "beta-site", zone_name: "example.com", environment: "production" },
	];

	return (url: URL, method: string): Response => {
		const path = url.pathname.slice("/client/v4".length);
		// The recording only reads. A change would mean the recorder approved one, which it never does.
		if (method !== "GET")
			throw new Error(
				`The sample Cloudflare account was asked to change something: ${method} ${path}`,
			);
		if (path === "/user/tokens/verify")
			return envelope({ id: SELF_TOKEN_ID, status: "active", expires_on: iso(160) });
		if (path === "/accounts") return list([account], url);
		if (path === "/zones")
			return list(
				ZONES.map((zone) => ({
					id: zone.id,
					name: zone.name,
					status: "active",
					paused: false,
					type: "full",
					plan: zone.plan,
					account,
				})),
				url,
			);
		if (path === `/accounts/${ACCOUNT_ID}/members`) return list(members, url);
		if (path === `/accounts/${ACCOUNT_ID}/tokens`) return list(tokens, url);
		if (path === "/user/tokens") return list(userTokens, url);
		if (path === `/accounts/${ACCOUNT_ID}/workers/scripts`) return envelope(Object.keys(workersDev).map((id) => ({ id })));
		if (path === `/accounts/${ACCOUNT_ID}/workers/domains`) return envelope(workerDomains);
		if (path === `/accounts/${ACCOUNT_ID}/workers/subdomain`) return envelope({ subdomain: "example-team" });
		const script = new RegExp(`^/accounts/${ACCOUNT_ID}/workers/scripts/([a-z-]+)/subdomain$`).exec(path);
		if (script && script[1]! in workersDev) return envelope({ enabled: workersDev[script[1]!], previews_enabled: false });
		const found = /^\/zones\/([0-9a-f]{32})(\/.*)$/.exec(path);
		const zone = found ? ZONES.find((candidate) => candidate.id === found[1]) : undefined;
		if (!found || !zone) return envelope(null, 404);
		const rest = found[2]!;
		const setting = /^\/settings\/([a-z_0-9]+)$/.exec(rest);
		if (setting) {
			if (zone.denySettings) return envelope(null, 403);
			const value = zone.settings[setting[1]!];
			return value === undefined ? envelope(null, 404) : envelope({ id: setting[1], value });
		}
		if (rest === "/dnssec") return envelope({ status: zone.dnssec });
		if (rest === "/ssl/universal/settings") return envelope({ enabled: true });
		if (rest === "/ssl/certificate_packs") return envelope(packs(zone));
		if (rest === "/custom_certificates") return list([], url);
		if (rest === "/dns_records") return list(zone.records, url);
		if (rest === "/rulesets/phases/http_request_firewall_managed/entrypoint") {
			return zone.waf
				? envelope({
						rules: zone.waf.map((id) => ({
							action: "execute",
							enabled: true,
							action_parameters: { id },
						})),
					})
				: envelope(null, 404);
		}
		if (rest === "/bot_management")
			return zone.botFightMode === "denied"
				? envelope(null, 403)
				: envelope({ fight_mode: zone.botFightMode, ...(ai[zone.id] ?? {}) });
		if (rest === "/rulesets/phases/http_request_firewall_custom/entrypoint")
			return customRules[zone.id] ? envelope({ rules: customRules[zone.id] }) : envelope(null, 404);
		if (rest === "/rulesets/phases/http_request_dynamic_redirect/entrypoint")
			return redirects[zone.id] ? envelope({ rules: redirects[zone.id] }) : envelope(null, 404);
		if (rest === "/workers/routes") return envelope(routes[zone.id] ?? []);
		if (rest === "/origin_tls_client_auth/settings")
			return envelope({ enabled: zone.settings.tls_client_auth === "on" });
		return envelope(null, 404);
	};
}

// ---------------------------------------------------------------------------------------------
// DNS over HTTPS: the ownership record, the audit's CNAME lookups and the investigation's lookups.

/**
 * Where the names of the proven domain point. The investigation refuses a private address and the
 * IPv4 documentation ranges alike, so its hosts sit in the IPv6 documentation range (3fff::/20),
 * which it takes for a public address.
 */
const HOST_ADDRESS: Record<string, string> = {
	"example.test": "3fff:0:0:1::10",
	"www.example.test": "3fff:0:0:1::10",
	"staging.example.test": "3fff:0:0:1::22",
	"intranet.example.test": "10.20.0.5",
};
const TYPE_CODE: Record<string, number> = {
	A: 1,
	NS: 2,
	CNAME: 5,
	SOA: 6,
	MX: 15,
	TXT: 16,
	AAAA: 28,
	CAA: 257,
};
const DNS: Record<string, string[]> = {
	"TXT _porchlight-challenge.example.test": [`"${CHALLENGE_VALUE}"`],
	"TXT example.test": ['"v=spf1 include:_spf.mail-host.example ~all"'],
	"TXT _dmarc.example.test": ['"v=DMARC1; p=none; rua=mailto:dmarc@example.test"'],
	"MX example.test": ["10 mx.mail-host.example."],
	"NS example.test": ["ns1.dns-host.example.", "ns2.dns-host.example."],
	"AAAA example.test": ["3fff:0:0:1::10"],
	"AAAA www.example.test": ["3fff:0:0:1::10"],
	"AAAA staging.example.test": ["3fff:0:0:1::22"],
	"A intranet.example.test": ["10.20.0.5"],
};
/** Names that do not exist: the audit reads these as records left pointing at nothing. */
const NO_SUCH_NAME = new Set(["old-shop-assets.s3-website.example"]);

function doh(url: URL): Response {
	const name = (url.searchParams.get("name") ?? "").toLowerCase();
	const type = url.searchParams.get("type") ?? "A";
	if (NO_SUCH_NAME.has(name)) return Response.json({ Status: 3 });
	const data = DNS[`${type} ${name}`];
	if (data)
		return Response.json({
			Status: 0,
			Answer: data.map((value) => ({ name, type: TYPE_CODE[type], TTL: 300, data: value })),
		});
	// A name outside the proven domain that a CNAME points at: it exists.
	if (type === "A" && !name.endsWith(PROVEN_DOMAIN) && !name.startsWith("_"))
		return Response.json({ Status: 0, Answer: [{ name, type: 1, TTL: 300, data: "192.0.2.1" }] });
	return Response.json({ Status: 0 });
}

// ---------------------------------------------------------------------------------------------
// GitHub: the repositories one token can see, each set up differently.

interface Repo {
	full_name: string;
	sizeKb: number;
	pushedAt: string;
	private?: boolean;
	archived?: boolean;
	admin?: boolean;
	security: Record<string, { status: string }> | null;
	protection: [status: number, body: unknown];
	rules: unknown[];
	vulnerabilityAlerts: boolean;
	dependabot: [status: number, body: unknown];
	secrets: [status: number, body: unknown];
	code: [status: number, body: unknown];
	workflow: unknown;
	forkPolicy: string;
	keys: unknown[];
	hooks: unknown[] | "denied";
}

const wellSet = (name: string): Repo => ({
	full_name: `example-org/${name}`,
	sizeKb: 1_200 + name.length * 731,
	pushedAt: `2026-11-${String(10 + name.length).padStart(2, "0")}T09:30:00Z`,
	security: {
		secret_scanning: { status: "enabled" },
		secret_scanning_push_protection: { status: "enabled" },
	},
	protection: [404, { message: "Branch not protected" }],
	rules: [
		{ type: "pull_request", parameters: { required_approving_review_count: 1 } },
		{ type: "non_fast_forward" },
		{ type: "deletion" },
	],
	vulnerabilityAlerts: true,
	dependabot: [200, []],
	secrets: [200, []],
	code: [200, []],
	workflow: { default_workflow_permissions: "read", can_approve_pull_request_reviews: false },
	forkPolicy: "first_time_contributors",
	keys: [],
	hooks: [],
});

const REPOS: Repo[] = [
	{
		...wellSet("shop"),
		security: {
			secret_scanning: { status: "disabled" },
			secret_scanning_push_protection: { status: "disabled" },
		},
		rules: [],
		vulnerabilityAlerts: false,
		dependabot: [403, { message: "Dependabot alerts are disabled for this repository." }],
		secrets: [404, { message: "Secret scanning is disabled on this repository." }],
		workflow: { default_workflow_permissions: "write", can_approve_pull_request_reviews: true },
		forkPolicy: "first_time_contributors_new_to_github",
		keys: [
			{ id: 1, title: "ci deploy key", read_only: false },
			{ id: 2, title: "mirror (read)", read_only: true },
		],
		hooks: [
			{
				id: 1,
				active: true,
				config: { url: "http://hooks.example.net/receive", insecure_ssl: "0" },
			},
			{ id: 2, active: true, config: { url: "https://ci.example.org/github", insecure_ssl: "1" } },
			{
				id: 3,
				active: true,
				config: { url: "https://chat.example.com/notify", insecure_ssl: "0" },
			},
		],
	},
	{
		...wellSet("api"),
		secrets: [
			200,
			[
				{
					number: 1,
					secret_type: "github_personal_access_token",
					secret_type_display_name: "GitHub Personal Access Token",
				},
				{
					number: 2,
					secret_type: "slack_incoming_webhook_url",
					secret_type_display_name: "Slack Incoming Webhook URL",
				},
			],
		],
		code: [
			200,
			[
				{ number: 1, rule: { id: "js/sql-injection", security_severity_level: "high" } },
				{ number: 2, rule: { id: "js/path-injection", security_severity_level: "medium" } },
				{ number: 3, rule: { id: "js/path-injection", security_severity_level: "medium" } },
			],
		],
		dependabot: [
			200,
			[
				{ security_advisory: { severity: "critical" } },
				{ security_advisory: { severity: "high" } },
				{ security_advisory: { severity: "high" } },
				{ security_advisory: { severity: "medium" } },
			],
		],
	},
	{
		...wellSet("billing"),
		private: true,
		security: { dependabot_security_updates: { status: "disabled" } },
		protection: [
			403,
			{ message: "Upgrade to GitHub Pro or make this repository public to enable this feature." },
		],
		rules: [],
		secrets: [404, { message: "Secret scanning is disabled on this repository." }],
		code: [403, { message: "Advanced Security must be enabled for this repository to use code scanning." }],
	},
	{ ...wellSet("infra"), hooks: "denied" },
	wellSet("docs"),
	{ ...wellSet("marketing-site"), admin: false },
	{ ...wellSet("archive-2019"), archived: true },
];

function githubApi(url: URL): Response {
	const json = (body: unknown, status = 200) =>
		new Response(status === 204 ? null : JSON.stringify(body), {
			status,
			headers: { "content-type": "application/json" },
		});
	const page = (items: unknown[]) => {
		const perPage = Number(url.searchParams.get("per_page") ?? "30");
		const n = Number(url.searchParams.get("page") ?? "1");
		return json(items.slice((n - 1) * perPage, n * perPage));
	};
	if (url.pathname === "/user/repos") {
		return page(
			REPOS.map((repo) => ({
				full_name: repo.full_name,
				private: repo.private === true,
				fork: false,
				archived: repo.archived === true,
				default_branch: "main",
				size: repo.sizeKb,
				pushed_at: repo.pushedAt,
				permissions: { admin: repo.admin !== false, push: true, pull: true },
			})),
		);
	}
	const found = /^\/repos\/([^/]+\/[^/]+)(\/.*)?$/.exec(url.pathname);
	const repo = found ? REPOS.find((candidate) => candidate.full_name === found[1]) : undefined;
	if (!found || !repo) return json({ message: "Not Found" }, 404);
	switch (found[2] ?? "") {
		case "":
			return json({
				full_name: repo.full_name,
				private: repo.private === true,
				default_branch: "main",
				...(repo.security ? { security_and_analysis: repo.security } : {}),
			});
		case "/branches/main/protection":
			return json(repo.protection[1], repo.protection[0]);
		case "/rules/branches/main":
			return page(repo.rules);
		case "/vulnerability-alerts":
			return json(null, repo.vulnerabilityAlerts ? 204 : 404);
		case "/dependabot/alerts":
			return json(repo.dependabot[1], repo.dependabot[0]);
		case "/secret-scanning/alerts":
			return json(repo.secrets[1], repo.secrets[0]);
		case "/code-scanning/alerts":
			return json(repo.code[1], repo.code[0]);
		case "/actions/permissions":
			return json({ enabled: true, allowed_actions: "all" });
		case "/actions/permissions/workflow":
			return json(repo.workflow);
		case "/actions/permissions/fork-pr-contributor-approval":
			return json({ approval_policy: repo.forkPolicy });
		case "/keys":
			return page(repo.keys);
		case "/hooks":
			return repo.hooks === "denied"
				? json({ message: "Resource not accessible by personal access token" }, 403)
				: page(repo.hooks);
		default:
			return json({ message: "Not Found" }, 404);
	}
}

// ---------------------------------------------------------------------------------------------
// The model: it answers what the recorder scripted, in order.

/**
 * An answer, or one made from what the model is sent: the last message, and the whole conversation
 * (a follow-up's data is in the first message). An investigation cites evidence ids it reads there.
 */
export type Scripted = string | ((prompt: string, conversation: string) => string);

// ---------------------------------------------------------------------------------------------
// The network an investigation reaches: canned answers for the hosts of the proven domain.

const PAGES: Record<
	string,
	{ status: number; statusText: string; headers: [string, string][]; body: string }
> = {
	"GET https://example.test/": {
		status: 200,
		statusText: "OK",
		headers: [
			["Server", "nginx/1.18.0"],
			["Content-Type", "text/html; charset=utf-8"],
			["X-Powered-By", "Express"],
			["Set-Cookie", "lang=en; Path=/"],
		],
		body: "<!doctype html>\n<html><head><title>Example Trading</title></head>\n<body><h1>Example Trading</h1><p>Made-up page for the demo.</p></body></html>\n",
	},
	"GET http://example.test/": {
		status: 301,
		statusText: "Moved Permanently",
		headers: [
			["Server", "nginx/1.18.0"],
			["Location", "https://example.test/"],
		],
		body: "",
	},
	"GET https://staging.example.test/": {
		status: 200,
		statusText: "OK",
		headers: [
			["Server", "nginx/1.18.0"],
			["Content-Type", "text/html"],
		],
		body: '<html><head><title>Index of /</title></head>\n<body><h1>Index of /</h1><pre><a href="../">../</a>\n<a href="backup/">backup/</a>\n<a href="config.old">config.old</a>\n<a href="index.html">index.html</a>\n</pre></body></html>\n',
	},
	"HEAD https://example.test/.well-known/security.txt": {
		status: 404,
		statusText: "Not Found",
		headers: [["Server", "nginx/1.18.0"]],
		body: "",
	},
};
const OPEN_PORTS = new Set(["example.test:22", "example.test:443"]);

// ---------------------------------------------------------------------------------------------
// The computer: canned answers of macOS's own tools, and a home folder made for the check to read.

/** The base64 body of an OpenSSH private key file with this cipher: enough of the format to read it, nothing more. */
function opensshKey(cipher: string): string {
	const length = Buffer.alloc(4);
	length.writeUInt32BE(cipher.length);
	const body = Buffer.concat([
		Buffer.from("openssh-key-v1\0", "latin1"),
		length,
		Buffer.from(cipher, "latin1"),
		Buffer.alloc(48, 7),
	]).toString("base64");
	const marker = ["OPENSSH", "PRIVATE", "KEY"].join(" ");
	return `-----BEGIN ${marker}-----\n${body}\n-----END ${marker}-----\n`;
}

const NETSTAT = `Active Internet connections (including servers)
Proto Recv-Q Send-Q  Local Address          Foreign Address        (state)          rxbytes      txbytes  rhiwat  shiwat          process:pid    state  options           gencnt    flags   flags1 usecnt rtncnt fltrs
tcp4       0      0  127.0.0.1.4747         *.*                    LISTEN                 0            0  131072  131072             node:500  00100 00000106 000000000005d791 00000001 00000800      1      0 000000
tcp4       0      0  *.22                   *.*                    LISTEN                 0            0  131072  131072           launchd:1  00100 00000006 000000000005d791 00000001 00000800      1      0 000000
tcp6       0      0  *.22                   *.*                    LISTEN                 0            0  131072  131072           launchd:1  00100 00000006 000000000005d791 00000001 00000800      1      0 000000
tcp4       0      0  *.5000                 *.*                    LISTEN                 0            0  131072  131072     ControlCenter:765  00100 00000006 000000000005d791 00000001 00000800      1      0 000000
tcp4       0      0  *.7000                 *.*                    LISTEN                 0            0  131072  131072     ControlCenter:765  00100 00000006 000000000005d791 00000001 00000800      1      0 000000
tcp4       0      0  *.49206                *.*                    LISTEN                 0            0  131072  131072          rapportd:778  00100 00000006 000000000005d791 00000001 00000800      1      0 000000
tcp4       0      0  192.168.1.20.8888      *.*                    LISTEN                 0            0  131072  131072     Some Dev Serve:900  00100 00000006 000000000005d791 00000001 00000800      1      0 000000
tcp4       0      0  *.5432                 *.*                    LISTEN                 0            0  131072  131072          postgres:910  00100 00000006 000000000005d791 00000001 00000800      1      0 000000
`;
const PS =
	"    1 /sbin/launchd\n  500 /opt/homebrew/bin/node\n  765 /System/Library/CoreServices/ControlCenter.app/Contents/MacOS/ControlCenter\n  778 /usr/libexec/rapportd\n  900 /Applications/Some Dev Server.app/Contents/MacOS/server\n  910 /opt/homebrew/opt/postgresql@17/bin/postgres\n";

/** A made-up advisory against a package installed on the made-up Mac, in osv-scanner's own output shape. */
function advisory(
	source: string,
	ecosystem: string,
	name: string,
	version: string,
	id: string,
	summary: string,
	fixed: string,
	score: string,
) {
	return {
		source: { path: source },
		packages: [
			{
				package: { name, version, ecosystem },
				vulnerabilities: [
					{
						id,
						summary,
						affected: [
							{ package: { name, ecosystem }, ranges: [{ type: "SEMVER", events: [{ fixed }] }] },
						],
					},
				],
				groups: [{ ids: [id], max_severity: score }],
			},
		],
	};
}

/** macOS's tools as a Mac with a few things left open would answer them. `home` and `python` are the made-up ones. */
function sampleRunner(home: string, python: string): Runner {
	const programs: Record<string, (args: string[]) => Partial<ExecResult>> = {
		sw_vers: () => ({
			stdout: "ProductName:\t\tmacOS\nProductVersion:\t\t27.1\nBuildVersion:\t\t26B100\n",
		}),
		softwareupdate: () => ({
			stdout:
				"Software Update found the following new or updated software:\n* Label: macOS 27.2-26C50\n\tTitle: macOS 27.2, Version: 27.2, Size: 7000000KiB, Recommended: YES, Action: restart,\n* Label: Safari27.2-26C50\n\tTitle: Safari, Version: 27.2, Size: 190000KiB, Recommended: YES,\n",
		}),
		defaults: (args) => {
			if (args.includes("autoLoginUser"))
				return {
					code: 1,
					stderr:
						"The domain/default pair of (com.apple.loginwindow, autoLoginUser) does not exist",
				};
			if (args.includes("GuestEnabled")) return { stdout: "1\n" };
			return {
				stdout:
					"{\n    AutomaticCheckEnabled = 1;\n    AutomaticDownload = 1;\n    CriticalUpdateInstall = 0;\n    ConfigDataInstall = 1;\n}\n",
			};
		},
		fdesetup: () => ({ stdout: "FileVault is On." }),
		csrutil: () => ({ stdout: "System Integrity Protection status: enabled." }),
		// An answer the check does not recognise: shown as "Could not check", never as passed.
		spctl: () => ({ code: 1, stderr: "spctl: the assessment system could not be reached" }),
		"/usr/libexec/ApplicationFirewall/socketfilterfw": (args) => ({
			stdout:
				args[0] === "--getglobalstate"
					? "Firewall is disabled. (State = 0)"
					: "Firewall stealth mode is off",
		}),
		sysadminctl: () => ({ stderr: "screenLock delay is 3600 seconds" }),
		netstat: () => ({ stdout: NETSTAT }),
		ps: () => ({ stdout: PS }),
		plutil: (args) => {
			const file = args.at(-1)!;
			if (file.endsWith("com.example.backup.plist"))
				return {
					stdout: JSON.stringify({
						Label: "com.example.backup",
						ProgramArguments: ["/usr/local/bin/backup-agent", "--quiet"],
					}),
				};
			if (file.endsWith("com.example.updater.plist"))
				return {
					stdout: JSON.stringify({
						Label: "com.example.updater",
						Program: join(home, "Downloads", "updater-helper"),
					}),
				};
			if (file.endsWith("com.example.vpn.plist"))
				return {
					stdout: JSON.stringify({
						Label: "com.example.vpn",
						Program: "/Library/PrivilegedHelperTools/com.example.vpn.helper",
					}),
				};
			return { code: 1, stderr: "Property List error: Unexpected character" };
		},
		npm: () => ({
			code: 1,
			stdout: JSON.stringify({
				dependencies: {
					lodash: { version: "4.17.20" },
					"old-cli": { version: "1.0.0", dependencies: { minimist: { version: "1.2.5" } } },
					typescript: { version: "5.9.2" },
					"http-server": { version: "14.1.1" },
				},
			}),
		}),
		[python]: () => ({
			stdout: JSON.stringify([
				{ name: "requests", version: "2.25.1" },
				{ name: "pip", version: "25.2" },
				{ name: "black", version: "25.1.0" },
			]),
		}),
		"osv-scanner": (args) => {
			const dir = args.at(-1)!;
			const npm = join(dir, "npm-global", "package-lock.json");
			return {
				code: 1,
				stdout: JSON.stringify({
					results: [
						advisory(
							npm,
							"npm",
							"lodash",
							"4.17.20",
							"GHSA-demo-host-0001",
							"Demo advisory: command injection in lodash",
							"4.17.21",
							"7.2",
						),
						advisory(
							npm,
							"npm",
							"minimist",
							"1.2.5",
							"GHSA-demo-host-0002",
							"Demo advisory: prototype pollution in minimist",
							"1.2.6",
							"9.8",
						),
						advisory(
							join(dir, "python3", "requirements.txt"),
							"PyPI",
							"requests",
							"2.25.1",
							"GHSA-demo-host-0003",
							"Demo advisory: a header kept across a redirect in requests",
							"2.31.0",
							"6.1",
						),
					],
				}),
			};
		},
		brew: () => ({
			stdout: JSON.stringify({
				formulae: [
					{ name: "git", installed_versions: ["2.50.0"], current_version: "2.52.1" },
					{ name: "openssl@3", installed_versions: ["3.5.0"], current_version: "3.6.0" },
				],
				casks: [{ name: "example-editor", installed_versions: "4.1.0", current_version: "4.3.2" }],
			}),
		}),
	};
	return async (command, args) => {
		const program = programs[command];
		if (!program) throw new ToolMissingError(command);
		return { code: 0, stdout: "", stderr: "", ...program(args) };
	};
}

/** The made-up Mac's files: `computer` stands for its disk, `home` for its owner's folder. */
async function makeComputer(computer: string, home: string): Promise<void> {
	const chrome = "Library/Application Support/Google/Chrome/Default/Extensions";
	const files: [path: string, content: string, mode?: number][] = [
		[".ssh/id_ed25519", opensshKey("aes256-ctr"), 0o600],
		[".ssh/id_deploy", opensshKey("none"), 0o600],
		[".ssh/id_old_rsa", opensshKey("aes256-ctr"), 0o644],
		[".ssh/id_ed25519.pub", "ssh-ed25519 AAAA made-up-public-key"],
		[
			".ssh/config",
			"Host *\n  ForwardAgent yes\n\nHost lab-*\n  StrictHostKeyChecking no\n\nHost build\n  User git\n",
		],
		// Read by the check only to say that it holds a credential; the values are made up at run time.
		[
			".aws/credentials",
			`[default]\naws_access_key_id = ${fakeAwsKeyId()}\naws_secret_access_key = ${["wJalr", "XUtnFEMI", "K7MDENG", "bPxRfiCYzEXAMPLEKEY"].join("/")}\n`,
			0o644,
		],
		[
			".git-credentials",
			`https://demo:${["made", "up", "value", "0123456789"].join("-")}@git.example.com\n`,
			0o600,
		],
		[".npmrc", "//registry.npmjs.org/:_authToken=${NPM_TOKEN}\n"],
		[
			".docker/config.json",
			JSON.stringify({ credsStore: "osxkeychain", auths: { "registry.example.com": {} } }),
		],
		["Library/LaunchAgents/com.example.backup.plist", "x"],
		["Library/LaunchAgents/com.example.updater.plist", "x"],
		["Library/LaunchAgents/com.example.broken.plist", "x"],
		["Downloads/updater-helper", "#!/bin/sh\n", 0o755],
		[
			`${chrome}/${"a".repeat(32)}/2.4.1_0/manifest.json`,
			JSON.stringify({ name: "Coupon Finder", host_permissions: ["<all_urls>"] }),
		],
		[
			`${chrome}/${"b".repeat(32)}/1.0.0_0/manifest.json`,
			JSON.stringify({
				name: "Example Notes Clipper",
				permissions: ["https://notes.example.com/*"],
			}),
		],
		[
			"Library/Application Support/Firefox/Profiles/demo.default/extensions.json",
			JSON.stringify({
				addons: [
					{
						type: "extension",
						location: "app-profile",
						defaultLocale: { name: "Page Translator" },
						userPermissions: { origins: ["*://*/*"] },
					},
				],
			}),
		],
	];
	for (const [path, content, mode] of files) {
		const full = join(home, path);
		await mkdir(dirname(full), { recursive: true });
		await writeFile(full, content);
		if (mode !== undefined) await chmod(full, mode);
	}
	await chmod(join(home, ".ssh"), 0o700);
	const daemons = join(computer, "Library", "LaunchDaemons");
	await mkdir(daemons, { recursive: true });
	await writeFile(join(daemons, "com.example.vpn.plist"), "x");
	await mkdir(join(computer, "Library", "LaunchAgents"), { recursive: true });
	const bin = join(computer, "opt", "homebrew", "bin");
	await mkdir(bin, { recursive: true });
	await writeFile(join(bin, "python3"), "#!/bin/sh\n");
	await chmod(join(bin, "python3"), 0o755);
}

// ---------------------------------------------------------------------------------------------

/**
 * Everything the second recording's server is given in place of the world. `computer` and `home` are
 * folders the recorder made and will delete; `now` is the day the recording is made, so "ends in 9
 * days" stays true of what the page shows.
 */
export async function sampleWorld(folders: { computer: string; home: string }, now: Date) {
	await makeComputer(folders.computer, folders.home);
	const python = join(folders.computer, "opt", "homebrew", "bin", "python3");
	const cloudflare = cloudflareApi(now);
	const script: Scripted[] = [];
	const asked: string[] = [];
	const requests: string[] = [];
	const modelHost = new URL(MODEL.url).host;

	const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
		const url = new URL(String(input instanceof Request ? input.url : input));
		const method = init?.method ?? "GET";
		requests.push(`${method} ${url.host}${url.pathname}`);
		if (url.host === new URL(MONITOR_URL).host) return standInFetch(input, init);
		if (url.host === "cloudflare-dns.com") return doh(url);
		if (url.host === "api.cloudflare.com") return cloudflare(url, method);
		if (url.host === "api.github.com") {
			if (method !== "GET")
				throw new Error(
					`The sample GitHub account was asked to change something: ${method} ${url.pathname}`,
				);
			return githubApi(url);
		}
		if (url.host === modelHost) {
			if (url.pathname === "/api/tags")
				return Response.json({ models: [{ name: `${MODEL.name}:latest` }] });
			if (url.pathname === "/api/show")
				return Response.json({
					model_info: { "general.architecture": "sample", "sample.context_length": 32_768 },
				});
			if (url.pathname === "/api/chat") {
				const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as {
					messages: { content: string }[];
				};
				const prompt = body.messages.at(-1)!.content;
				asked.push(prompt);
				const next = script.shift();
				// A request nobody scripted would put words in the recording that nobody wrote: refuse it.
				if (next === undefined)
					return Response.json(
						{ error: "the sample model has no answer scripted for this request" },
						{ status: 500 },
					);
				const conversation = body.messages.map((message) => message.content).join("\n");
				return Response.json({
					message: { content: typeof next === "function" ? next(prompt, conversation) : next },
				});
			}
		}
		throw new Error(
			`The sample world has no ${url.host}: nothing in the recording may reach the network`,
		);
	}) as typeof fetch;

	const net: Net = {
		fetch: fetchFn,
		lookup: async (host) => {
			const address = HOST_ADDRESS[host];
			if (!address)
				throw Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: "ENOTFOUND" });
			return [address];
		},
		http: async ({ url, method }) => {
			const page = PAGES[`${method} ${url.href}`];
			if (!page)
				return {
					status: 404,
					statusText: "Not Found",
					httpVersion: "1.1",
					headers: [["Server", "nginx/1.18.0"]],
					body: "",
					truncated: false,
				};
			return { ...page, httpVersion: "1.1", truncated: false };
		},
		tcp: async ({ host, port }) =>
			OPEN_PORTS.has(`${host}:${port}`)
				? { open: true, detail: "" }
				: { open: false, detail: "ECONNREFUSED" },
	};

	const run = sampleRunner(folders.home, python);
	const hostCheck = (options: Omit<HostCheckOptions, "run">): Promise<HostReport> =>
		checkHost({
			...options,
			run,
			platform: "darwin",
			home: folders.home,
			systemRoot: folders.computer,
			pathEnv: dirname(python),
			now: () => now,
		});

	return {
		fetchFn,
		net,
		hostCheck,
		cloudflareToken: fakeCloudflareToken(),
		githubToken: fakeGithubToken(),
		monitorToken: STAND_IN_TOKEN,
		/** Queues the model's next answers, in the order it will be asked. */
		say: (...answers: Scripted[]) => void script.push(...answers),
		/** Answers queued and not yet asked for: none when the recorder and the server agree. */
		unsaid: () => script.length,
		/** Every prompt the model was sent, for the recorder to check what never goes to it. */
		asked,
		requests,
	};
}
