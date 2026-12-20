/**
 * The built-in rules: what is weak in a zone or an account, and how to repair it. Plain code, no
 * model, no network: they read what `audit.ts` fetched and nothing else. Each rule knows the zone's
 * plan, so a Free zone is never told to turn on a paid feature as if it were a fault. A value the
 * token could not read makes its rule `unknown`, never `passed` (invariant 5).
 *
 * Severities, reasons and fixes are set from Cloudflare's own documentation (November 2026); the
 * table in docs/CLOUDFLARE-AUDIT.md lists them with their sources.
 */
import type { Severity } from "../repos/types.ts";
import type { CfArea, CfChangeId, CfCheck, CfPlan, CfStatus } from "./types.ts";
import { dkimStrengthCheck } from "./dkim.ts";

/** A value read from Cloudflare, or why it could not be. */
export type Read<T> = { ok: true; value: T } | { ok: false; denied: boolean; message: string };

export interface DnsRecord {
	type: string;
	name: string;
	content: string;
	proxied?: boolean;
}

export interface CertificatePack {
	type?: string;
	status?: string;
	hosts?: string[];
	certificates?: { expires_on?: string; status?: string }[];
}

export interface CustomCertificate {
	status?: string;
	expires_on?: string;
	hosts?: string[];
}

export interface RulesetRule {
	id?: string;
	description?: string;
	expression?: string;
	action?: string;
	enabled?: boolean;
	action_parameters?: {
		id?: string;
		/** A skip rule: "current" skips the rest of this ruleset. */
		ruleset?: string;
		/** A skip rule: the phases it skips. */
		phases?: string[];
		/** A skip rule: the older security products it skips. */
		products?: string[];
		/** A redirect rule's target. */
		from_value?: { status_code?: number; target_url?: { value?: string; expression?: string }; preserve_query_string?: boolean };
	};
}

export interface BotSettings {
	fight_mode?: boolean;
	sbfm_definitely_automated?: string;
	using_latest_model?: boolean;
	/** "block", "only_on_ad_pages" or "disabled": the AI crawler block. */
	ai_bots_protection?: string;
	/** AI Labyrinth: "enabled" or "disabled". */
	crawler_protection?: string;
	/** Whether Cloudflare manages robots.txt's lines for AI crawlers. */
	is_robots_txt_managed?: boolean;
}

/** A Worker as the audit reads it: its name, and whether it answers on its workers.dev address. */
export interface WorkerScript {
	name: string;
	workersDev: Read<boolean>;
}

/** A custom domain attached to a Worker, or a zone's route to one. `worker` is null for a route that runs no Worker. */
export interface WorkerEntry {
	/** The hostname of a custom domain, or a route's pattern. */
	where: string;
	worker: string | null;
}

/** One account's Workers and every way in: custom domains, routes in its zones, workers.dev. */
export interface WorkersData {
	scripts: Read<WorkerScript[]>;
	domains: Read<WorkerEntry[]>;
	/** Routes in every zone of the account; not read whole when a zone was not audited or its routes were refused. */
	routes: Read<WorkerEntry[]>;
	/** The account's workers.dev subdomain; null when it has none, so nothing answers there. */
	subdomain: Read<string | null>;
	permissions: { scripts: string; routes: string };
}

export interface ZoneData {
	id: string;
	name: string;
	plan: CfPlan;
	/** "full" for a zone on Cloudflare's nameservers, "partial" for a CNAME setup, and so on. */
	type: string;
	settings: Record<string, Read<unknown>>;
	dnssec: Read<{ status?: string }>;
	universalSsl: Read<{ enabled?: boolean }>;
	certificatePacks: Read<CertificatePack[]>;
	customCertificates: Read<CustomCertificate[]>;
	records: Read<DnsRecord[]>;
	/** The managed-rules entry point's rules; an empty list when the zone has none. */
	waf: Read<RulesetRule[]>;
	bots: Read<BotSettings>;
	/** The custom WAF rules' entry point; an empty list when the zone has none. */
	customRules: Read<RulesetRule[]>;
	/** The redirect rules' entry point (Single Redirects); an empty list when the zone has none. */
	redirects: Read<RulesetRule[]>;
	/** Zone-level authenticated origin pulls. */
	zoneAop: Read<{ enabled?: boolean }>;
	/** Porchlight's ownership record: the token this computer keeps for the zone, if any. */
	ownershipToken: string | null;
	/** CNAME targets looked up over DNS, only for a zone whose ownership record proved it in this audit. */
	lookups: LookupResult;
}

export type LookupResult =
	| { state: "done"; checked: number; missing: string[]; failed: string[] }
	| { state: "off" }
	| { state: "not-proven" };

/** What the rules know about the rest of the account: the names in its other zones. */
export interface AccountContext {
	/** Zone name → the record names in it, for zones whose records were read. */
	zoneRecords: Map<string, Set<string>>;
	/** Every zone name in the account, read or not. */
	zoneNames: Set<string>;
	now: Date;
}

/** The click paths the fixes name. Each is listed in cli/ui/paths.js with its fixed address. */
export const PATHS = {
	sslOverview: "Cloudflare → SSL/TLS → Overview",
	edgeCertificates: "Cloudflare → SSL/TLS → Edge Certificates",
	originServer: "Cloudflare → SSL/TLS → Origin Server",
	dnsRecords: "Cloudflare → DNS → Records",
	dnsSettings: "Cloudflare → DNS → Settings",
	securitySettings: "Cloudflare → Security → Settings",
	securityRules: "Cloudflare → Security → Security rules",
	rules: "Cloudflare → Rules → Overview",
	workers: "Cloudflare → Workers & Pages",
	members: "Cloudflare → Manage Account → Members",
	accountTokens: "Cloudflare → Manage Account → Account API Tokens",
	userTokens: "Cloudflare → My Profile → API Tokens",
} as const;

/** The permission each kind of read needs, as Cloudflare names it when a token is made. */
export const PERMISSIONS = {
	zone: "Zone Read",
	settings: "Zone Settings Read",
	dns: "DNS Read",
	ssl: "SSL and Certificates Read",
	waf: "Zone WAF Read",
	bots: "Bot Management Read",
	redirects: "Single Redirect Read",
	workersRoutes: "Workers Routes Read",
	workersScripts: "Workers Scripts Read",
	members: "Account Settings Read",
	accountTokens: "Account API Tokens Read",
	userTokens: "API Tokens Read",
} as const;

/** Cloudflare's managed WAF rulesets, by the ID an execute rule names. */
export const MANAGED_RULESETS = {
	cloudflare: "efb7b8c949ac4650a09736fc376e9aee",
	owasp: "4814384a9e5d4991b9815dcfc25d2f1f",
	free: "77454fe2d30c4220b5701f6fdfb893ba",
} as const;

/** Six months: the shortest HSTS max-age worth having, and Cloudflare's own first step. */
const HSTS_MIN_AGE = 15_552_000;
const DAY = 86_400_000;
/** Hosting services where a name left pointing at a deleted site can be claimed by someone else. */
const TAKEOVER_SUFFIXES = [
	"herokuapp.com",
	"herokudns.com",
	"github.io",
	"s3.amazonaws.com",
	"s3-website",
	"cloudfront.net",
	"azurewebsites.net",
	"cloudapp.net",
	"cloudapp.azure.com",
	"trafficmanager.net",
	"blob.core.windows.net",
	"azureedge.net",
	"azurestaticapps.net",
	"netlify.app",
	"netlify.com",
	"surge.sh",
	"bitbucket.io",
	"ghost.io",
	"pantheonsite.io",
	"myshopify.com",
	"readthedocs.io",
	"fly.dev",
	"elasticbeanstalk.com",
	"wpengine.com",
	"zendesk.com",
	"helpscoutdocs.com",
	"webflow.io",
];
/** Names that are meant to be reached directly, so a DNS-only record for them is not a leak. */
const DIRECT_NAMES = /^(mail|smtp|imap|pop3?|mx\d*|autodiscover|autoconfig|webmail|ftp|sftp|vpn|ns\d*|_[a-z0-9_-]+)(\.|$)/i;

function check(
	id: string,
	area: CfArea,
	title: string,
	status: CfStatus,
	severity: Severity,
	detail: string,
	why: string,
	extra: { fix?: string[]; api?: string; items?: string[]; change?: CfChangeId; permission?: string } = {},
): CfCheck {
	return {
		id,
		area,
		title,
		status,
		severity,
		detail,
		why,
		...(extra.fix && status !== "passed" ? { fix: extra.fix } : {}),
		...(extra.api && status !== "passed" ? { api: extra.api } : {}),
		...(extra.items && extra.items.length > 0 ? { items: extra.items } : {}),
		...(extra.change && status === "failed" ? { change: extra.change } : {}),
		...(extra.permission && status === "unknown" ? { permission: extra.permission } : {}),
	};
}

/** A rule that could not run, because the token may not read what it needs or Cloudflare did not answer. */
function couldNot(id: string, area: CfArea, title: string, severity: Severity, why: string, read: { denied: boolean; message: string }, permission: string): CfCheck {
	return check(
		id,
		area,
		title,
		"unknown",
		severity,
		read.denied ? `This token may not read it. Give the token "${permission}" to check it.` : `Cloudflare did not answer: ${read.message}`,
		why,
		{ permission },
	);
}

function setting(zone: ZoneData, id: string): Read<unknown> {
	return zone.settings[id] ?? { ok: false, denied: false, message: "not read" };
}

function apex(zone: ZoneData): string {
	return zone.name.toLowerCase();
}

function sameName(a: string, b: string): boolean {
	return a.toLowerCase().replace(/\.$/, "") === b.toLowerCase().replace(/\.$/, "");
}

/**
 * A CNAME (partial) setup: another provider serves the zone's DNS, and Cloudflare holds only the
 * records it proxies. Rules about what the world reads from DNS cannot be judged from those, so
 * they are said as not applying here, never failed, and offer no change (CF-B5).
 */
function isPartial(zone: ZoneData): boolean {
	return zone.type === "partial";
}

function servedElsewhere(id: string, area: CfArea, title: string, severity: Severity, why: string, what: string): CfCheck {
	return check(id, area, title, "unavailable", severity, `This zone uses a CNAME (partial) setup, so its DNS is served by another provider: check ${what} there.`, why);
}

/** What stays the same in every outcome of one rule: its id, area, title and why it matters. */
interface RuleInfo {
	id: string;
	area: CfArea;
	title: string;
	why: string;
}

type Extra = Parameters<typeof check>[7];

/**
 * One rule, said once, with a method per outcome (RD-4): `rule.failed(severity, detail, extra)`, so a
 * status and a severity can never be swapped, and the id, area, title and reason are never retyped.
 */
function defineRule(rule: RuleInfo) {
	const { id, area, title, why } = rule;
	const result = (status: CfStatus, severity: Severity, detail: string, extra?: Extra): CfCheck => check(id, area, title, status, severity, detail, why, extra);
	return {
		result,
		passed: (severity: Severity, detail: string, extra?: Extra) => result("passed", severity, detail, extra),
		failed: (severity: Severity, detail: string, extra?: Extra) => result("failed", severity, detail, extra),
		unknown: (severity: Severity, detail: string, extra?: Extra) => result("unknown", severity, detail, extra),
		unavailable: (severity: Severity, detail: string, extra?: Extra) => result("unavailable", severity, detail, extra),
		couldNot: (severity: Severity, read: { denied: boolean; message: string }, permission: string) => couldNot(id, area, title, severity, why, read, permission),
		servedElsewhere: (severity: Severity, what: string) => servedElsewhere(id, area, title, severity, why, what),
	};
}

function txtValue(content: string): string {
	// Cloudflare returns TXT content quoted, sometimes as several quoted strings.
	const parts = [...content.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1] ?? "");
	return parts.length > 0 ? parts.join("") : content;
}

// ---------------------------------------------------------------------------------------------
// SSL/TLS
// ---------------------------------------------------------------------------------------------

export function tlsChecks(zone: ZoneData, context: AccountContext): CfCheck[] {
	const out: CfCheck[] = [];
	const ssl = setting(zone, "ssl");
	const sslWhy = "The encryption mode decides whether the connection from Cloudflare to your server is encrypted and whether your server's certificate is checked. Anything below Full (strict) lets someone on the path between Cloudflare and your server read or change traffic.";
	const sslModeRule = defineRule({ id: "ssl-mode", area: "tls", title: "SSL/TLS encryption mode", why: sslWhy });
	if (!ssl.ok) out.push(sslModeRule.couldNot("high", ssl, PERMISSIONS.settings));
	else {
		const mode = String(ssl.value);
		const auto = setting(zone, "ssl_automatic_mode");
		const automatic = auto.ok && auto.value === "auto";
		const note = automatic ? " Automatic SSL/TLS chose it; it moves up only once your server presents a valid certificate." : "";
		const fix = [
			"Install a certificate on your server that a browser would trust, or a free Cloudflare Origin CA certificate (Cloudflare → SSL/TLS → Origin Server).",
			"Then set the mode to Full (strict) in Cloudflare → SSL/TLS → Overview. Watch for 526 errors: they mean the server's certificate is not valid yet.",
		];
		const api = 'PATCH /zones/{zone_id}/settings/ssl with {"value":"strict"}';
		if (mode === "strict" || mode === "origin_pull") out.push(sslModeRule.passed("high", `Full (strict): Cloudflare encrypts to your server and checks its certificate.${note}`));
		// Offered from Full only: from Flexible or Off the server may not answer over HTTPS at all.
		else if (mode === "full") out.push(sslModeRule.failed("medium", `Full: Cloudflare encrypts to your server but accepts any certificate, even an expired or self-signed one.${note}`, { fix, api, change: "ssl-strict" }));
		else if (mode === "flexible") out.push(sslModeRule.failed("high", `Flexible: visitors connect to Cloudflare over HTTPS, but Cloudflare connects to your server over plain HTTP.${note}`, { fix, api }));
		else if (mode === "off") out.push(sslModeRule.failed("critical", "Off: no encryption at all, between visitors and Cloudflare or between Cloudflare and your server.", { fix, api }));
		else out.push(sslModeRule.unknown("high", `Cloudflare reported a mode Porchlight does not know: ${mode.slice(0, 40)}.`));
	}

	const https = setting(zone, "always_use_https");
	const httpsWhy = "Without it a visitor who types the address or follows an old http:// link stays on plain HTTP, where what they send can be read or changed.";
	const alwaysUseHttpsRule = defineRule({ id: "always-use-https", area: "tls", title: "Always Use HTTPS", why: httpsWhy });
	if (!https.ok) out.push(alwaysUseHttpsRule.couldNot("medium", https, PERMISSIONS.settings));
	else if (https.value === "on") out.push(alwaysUseHttpsRule.passed("medium", "On: plain HTTP requests are redirected to HTTPS."));
	else
		out.push(
			alwaysUseHttpsRule.failed("medium", "Off: pages are also served over plain HTTP.", {
				fix: ["Turn on Always Use HTTPS in Cloudflare → SSL/TLS → Edge Certificates. It needs an encryption mode other than Off."],
				api: 'PATCH /zones/{zone_id}/settings/always_use_https with {"value":"on"}',
				change: "always-use-https",
			}),
		);

	const minTls = setting(zone, "min_tls_version");
	const minWhy = "TLS 1.0 and 1.1 are deprecated (RFC 8996) and fail PCI DSS; browsers no longer use them, so allowing them only helps an attacker force a weaker connection.";
	const minTlsRule = defineRule({ id: "min-tls", area: "tls", title: "Minimum TLS version", why: minWhy });
	if (!minTls.ok) out.push(minTlsRule.couldNot("medium", minTls, PERMISSIONS.settings));
	else {
		const version = String(minTls.value);
		const good = version === "1.2" || version === "1.3";
		out.push(
			minTlsRule.result(good ? "passed" : "failed", "medium", good ? `TLS ${version} or newer.` : `TLS ${version.slice(0, 8)}: deprecated versions are still accepted.`, {
				fix: ["Set Minimum TLS Version to TLS 1.2 in Cloudflare → SSL/TLS → Edge Certificates. Very old clients (Android 4.3, Internet Explorer 10) can no longer connect."],
				api: 'PATCH /zones/{zone_id}/settings/min_tls_version with {"value":"1.2"}',
				change: "min-tls-1.2",
			}),
		);
	}

	const tls13 = setting(zone, "tls_1_3");
	const tls13Why = "TLS 1.3 removes the weak options of older versions and is faster. Cloudflare offers it on every plan.";
	const tls13Rule = defineRule({ id: "tls-1-3", area: "tls", title: "TLS 1.3", why: tls13Why });
	if (!tls13.ok) out.push(tls13Rule.couldNot("low", tls13, PERMISSIONS.settings));
	else {
		const on = tls13.value === "on" || tls13.value === "zrt";
		out.push(
			tls13Rule.result(on ? "passed" : "failed", "low", on ? "On." : "Off.", {
				fix: ["Turn on TLS 1.3 in Cloudflare → SSL/TLS → Edge Certificates."],
				api: 'PATCH /zones/{zone_id}/settings/tls_1_3 with {"value":"on"}',
				change: "tls-1.3",
			}),
		);
	}

	const header = setting(zone, "security_header");
	const hstsWhy = "HSTS tells browsers to use HTTPS only, so the first request of a visit cannot be quietly downgraded to HTTP. It is hard to undo: turn it on once every hostname works over HTTPS.";
	const hstsRule = defineRule({ id: "hsts", area: "tls", title: "HTTP Strict Transport Security (HSTS)", why: hstsWhy });
	if (!header.ok) out.push(hstsRule.couldNot("medium", header, PERMISSIONS.settings));
	else {
		const hsts = (header.value as { strict_transport_security?: { enabled?: unknown; max_age?: unknown; include_subdomains?: unknown; preload?: unknown } } | null)?.strict_transport_security;
		const fix = [
			"In Cloudflare → SSL/TLS → Edge Certificates, enable HSTS with a Max Age of 6 months, and raise it to 12 months once nothing breaks.",
			"Turn on includeSubDomains only when every subdomain works over HTTPS, and preload only after that, with 12 months.",
		];
		const api = 'PATCH /zones/{zone_id}/settings/security_header with {"value":{"strict_transport_security":{"enabled":true,"max_age":15552000,"include_subdomains":false,"preload":false,"nosniff":true}}}';
		if (!hsts || hsts.enabled !== true) out.push(hstsRule.failed("medium", "Off.", { fix, api, change: "hsts" }));
		else {
			const age = typeof hsts.max_age === "number" ? hsts.max_age : 0;
			const extras = [hsts.include_subdomains === true ? "includeSubDomains" : null, hsts.preload === true ? "preload" : null].filter(Boolean).join(", ");
			const months = Math.round(age / 2_592_000);
			if (age < HSTS_MIN_AGE) out.push(hstsRule.failed("low", `On, but with a max-age of ${age} seconds (about ${months} months).`, { fix, api }));
			else out.push(hstsRule.passed("medium", `On, max-age about ${months} months${extras ? `, ${extras}` : ""}.`));
		}
	}

	const rewrites = setting(zone, "automatic_https_rewrites");
	const rewritesWhy = "It rewrites http:// links in your pages to https:// where that works, so pages do not load scripts or images over plain HTTP (mixed content).";
	const httpsRewritesRule = defineRule({ id: "https-rewrites", area: "tls", title: "Automatic HTTPS Rewrites", why: rewritesWhy });
	if (!rewrites.ok) out.push(httpsRewritesRule.couldNot("low", rewrites, PERMISSIONS.settings));
	else
		out.push(
			httpsRewritesRule.result(rewrites.value === "on" ? "passed" : "failed", "low", rewrites.value === "on" ? "On." : "Off.", {
				fix: ["Turn on Automatic HTTPS Rewrites in Cloudflare → SSL/TLS → Edge Certificates."],
				api: 'PATCH /zones/{zone_id}/settings/automatic_https_rewrites with {"value":"on"}',
				change: "automatic-https-rewrites",
			}),
		);

	out.push(universalSslCheck(zone), certificateCheck(zone, context.now), aopCheck(zone));
	return out;
}

function universalSslCheck(zone: ZoneData): CfCheck {
	const why = "Universal SSL is the free certificate that lets visitors reach your proxied hostnames over HTTPS. Without it, or a certificate of your own, HTTPS to the zone fails.";
	const universalSslRule = defineRule({ id: "universal-ssl", area: "tls", title: "Universal SSL", why: why });
	const read = zone.universalSsl;
	if (!read.ok) return universalSslRule.couldNot("high", read, PERMISSIONS.ssl);
	if (read.value.enabled !== false) return universalSslRule.passed("high", "On.");
	const others = zone.certificatePacks.ok ? zone.certificatePacks.value.filter((pack) => pack.type !== "universal" && pack.status === "active").length : 0;
	const custom = zone.customCertificates.ok ? zone.customCertificates.value.filter((cert) => cert.status === "active").length : 0;
	if (others + custom > 0) return universalSslRule.passed("high", `Off, with ${others + custom} certificate${others + custom === 1 ? "" : "s"} of your own or advanced ones in its place.`);
	// A list that could not be read may hold the certificate in its place: that is not "none found" (R2B-7).
	if (!zone.certificatePacks.ok) return universalSslRule.couldNot("high", zone.certificatePacks, PERMISSIONS.ssl);
	if (!zone.customCertificates.ok) return universalSslRule.couldNot("high", zone.customCertificates, PERMISSIONS.ssl);
	return universalSslRule.failed("high", "Off, and no other active certificate was found.", {
		fix: ["Re-enable Universal SSL in Cloudflare → SSL/TLS → Edge Certificates, or upload a certificate of your own."],
		api: 'PATCH /zones/{zone_id}/ssl/universal/settings with {"enabled":true}',
	});
}

function certificateCheck(zone: ZoneData, now: Date): CfCheck {
	const why = "An expired certificate makes browsers refuse the site. Certificates Cloudflare manages renew themselves about 30 days before they expire; one that gets close has failed to renew. Certificates you uploaded never renew themselves.";
	const certificatesRule = defineRule({ id: "certificates", area: "tls", title: "Edge certificates", why: why });
	if (!zone.certificatePacks.ok) return certificatesRule.couldNot("high", zone.certificatePacks, PERMISSIONS.ssl);
	const problems: { severity: Severity; line: string }[] = [];
	let soonest: number | null = null;
	const days = (iso: string | undefined) => {
		const time = iso ? Date.parse(iso) : Number.NaN;
		return Number.isNaN(time) ? null : Math.floor((time - now.getTime()) / DAY);
	};
	for (const pack of zone.certificatePacks.value) {
		const hosts = (pack.hosts ?? []).slice(0, 3).join(", ") || "this zone";
		const serving = !pack.status || pack.status === "active";
		// Cloudflare keeps a backup certificate beside every Universal one, issued and not deployed: that is its healthy state.
		const waiting = pack.status === "backup_issued" || pack.status?.startsWith("pending") || pack.status === "initializing";
		if (!serving && !waiting) problems.push({ severity: "medium", line: `${pack.type ?? "certificate"} pack for ${hosts}: ${pack.status}` });
		// Only a pack that is serving decides what visitors get. A backup, or a pack on its way in or out, has dates that do not matter.
		if (!serving) continue;
		for (const cert of pack.certificates ?? []) {
			const left = days(cert.expires_on);
			if (left === null) continue;
			soonest = soonest === null ? left : Math.min(soonest, left);
			if (left < 0) problems.push({ severity: "critical", line: `${hosts}: expired ${-left} days ago` });
			else if (left < 14) problems.push({ severity: "high", line: `${hosts}: expires in ${left} days and has not renewed` });
		}
	}
	for (const cert of zone.customCertificates.ok ? zone.customCertificates.value : []) {
		const left = days(cert.expires_on);
		if (left === null) continue;
		const hosts = (cert.hosts ?? []).slice(0, 3).join(", ") || "this zone";
		soonest = soonest === null ? left : Math.min(soonest, left);
		if (left < 0) problems.push({ severity: "critical", line: `Uploaded certificate for ${hosts}: expired ${-left} days ago` });
		else if (left < 14) problems.push({ severity: "high", line: `Uploaded certificate for ${hosts}: expires in ${left} days` });
		else if (left < 30) problems.push({ severity: "medium", line: `Uploaded certificate for ${hosts}: expires in ${left} days` });
	}
	// Uploaded certificates never renew themselves; a list that could not be read is not an empty one (R2B-7).
	const customs = zone.customCertificates;
	if (!customs.ok && problems.length > 0) problems.push({ severity: "low", line: "Uploaded certificates could not be read, so they were not checked." });
	if (problems.length === 0) {
		if (!customs.ok) return certificatesRule.couldNot("high", { denied: customs.denied, message: `${customs.message} (uploaded certificates)` }, PERMISSIONS.ssl);
		const detail = soonest === null ? "No certificate with an expiry date was listed." : `The soonest expires in ${soonest} days.`;
		return certificatesRule.passed("high", detail);
	}
	const order: Severity[] = ["critical", "high", "medium", "low"];
	const worst = order.find((severity) => problems.some((problem) => problem.severity === severity)) ?? "medium";
	return certificatesRule.failed(worst, `${problems.length} certificate${problems.length === 1 ? "" : "s"} expired, expiring or not active.`, {
		fix: [
			"Open Cloudflare → SSL/TLS → Edge Certificates and read the status of each certificate.",
			"For one Cloudflare manages, a renewal usually stalls on a CAA record that leaves out Cloudflare's certificate authorities, or on a hostname no longer pointing at Cloudflare.",
			"Replace an uploaded certificate before it expires.",
		],
		api: "GET /zones/{zone_id}/ssl/certificate_packs?status=all",
		items: problems.map((problem) => problem.line),
	});
}

function aopCheck(zone: ZoneData): CfCheck {
	const why = "Without authenticated origin pulls your server answers anyone who finds its address, so an attacker can skip Cloudflare's firewall and go straight to it. With them, your server only accepts connections that present Cloudflare's client certificate. Origins behind Cloudflare Tunnel are already protected this way.";
	const originPullsRule = defineRule({ id: "origin-pulls", area: "tls", title: "Authenticated origin pulls", why: why });
	const global = setting(zone, "tls_client_auth");
	const zoneLevel = zone.zoneAop;
	if (!global.ok && !zoneLevel.ok) return originPullsRule.couldNot("low", zoneLevel, PERMISSIONS.ssl);
	const on = (global.ok && global.value === "on") || (zoneLevel.ok && zoneLevel.value.enabled === true);
	if (on) return originPullsRule.passed("low", "On.");
	if (!global.ok || !zoneLevel.ok) {
		const missing = !global.ok ? global : (zoneLevel as { ok: false; denied: boolean; message: string });
		return originPullsRule.couldNot("low", missing, !global.ok ? PERMISSIONS.settings : PERMISSIONS.ssl);
	}
	const ssl = setting(zone, "ssl");
	const weakMode = ssl.ok && (ssl.value === "off" || ssl.value === "flexible");
	return originPullsRule.failed("low", weakMode ? "Off. They also need the encryption mode at Full or Full (strict) first." : "Off: neither the global nor the zone-level setting is on.", {
			fix: [
				"Install Cloudflare's origin-pull certificate on your server and set it to require client certificates (nginx: ssl_verify_client on).",
				"Then turn on Authenticated Origin Pulls in Cloudflare → SSL/TLS → Origin Server. Turning it on before the server is ready changes nothing; requiring the certificate on the server before turning it on breaks the site.",
			],
			api: 'PATCH /zones/{zone_id}/settings/tls_client_auth with {"value":"on"}',
		});
}

// ---------------------------------------------------------------------------------------------
// DNS
// ---------------------------------------------------------------------------------------------

export function dnsChecks(zone: ZoneData, context: AccountContext): CfCheck[] {
	const out: CfCheck[] = [dnssecCheck(zone)];
	const recordsWhy = "DNS records are public. A record can reveal the address of the server behind Cloudflare, publish an internal address, or keep pointing at a service you no longer use, which someone else can then claim.";
	if (!zone.records.ok) {
		for (const [id, title] of [
			["caa", "CAA records"],
			["origin-exposure", "Origin addresses behind proxied hosts"],
			["dns-only", "DNS-only records"],
			["internal-addresses", "Internal addresses in public DNS"],
			["dangling-internal", "Records pointing at names that do not exist in your zones"],
			["dangling-external", "Records pointing at services that may be gone"],
		] as const) {
			out.push(defineRule({ id, area: "dns", title, why: recordsWhy }).couldNot(id === "origin-exposure" || id === "dangling-external" ? "high" : "medium", zone.records, PERMISSIONS.dns));
		}
		return out;
	}
	const records = zone.records.value;
	out.push(caaCheck(zone, records), originExposureCheck(records), dnsOnlyCheck(records), internalAddressCheck(records), ...danglingChecks(zone, records, context));
	return out;
}

function dnssecCheck(zone: ZoneData): CfCheck {
	const why = "DNSSEC signs your DNS records, so a resolver can tell a forged answer from a real one. Without it, a poisoned cache can send visitors and mail to someone else's server.";
	const dnssecRule = defineRule({ id: "dnssec", area: "dns", title: "DNSSEC", why: why });
	if (zone.type === "partial") return dnssecRule.unavailable("medium", "This zone uses a CNAME (partial) setup, so its DNS is served elsewhere: turn on DNSSEC at that provider.");
	if (!zone.dnssec.ok) return dnssecRule.couldNot("medium", zone.dnssec, PERMISSIONS.dns);
	const status = zone.dnssec.value.status ?? "unknown";
	if (status === "active") return dnssecRule.passed("medium", "Active: the zone is signed and its DS record is at the registrar.");
	const pending = status === "pending";
	return dnssecRule.failed("medium", pending ? "Turned on in Cloudflare, but the DS record has not been added at your registrar yet, so it does not protect anything." : `Not on (${status.slice(0, 30)}).`, {
		fix: pending
			? ["Copy the DS record from Cloudflare → DNS → Settings and add it at your domain's registrar. Cloudflare Registrar adds it for you within a day or two."]
			: ["Select Enable DNSSEC in Cloudflare → DNS → Settings, then add the DS record it shows at your domain's registrar."],
		api: 'PATCH /zones/{zone_id}/dnssec with {"status":"active"}',
		// Already turned on and waiting for the registrar: there is nothing more to send to Cloudflare.
		...(pending ? {} : { change: "dnssec" as const }),
	});
}

function caaCheck(zone: ZoneData, records: DnsRecord[]): CfCheck {
	const why = "CAA records name the certificate authorities that may issue certificates for your domain. Without them any authority may, so a mistake or a fooled check at any one of them can produce a valid certificate for your site.";
	const caaRule = defineRule({ id: "caa", area: "dns", title: "CAA records", why: why });
	if (isPartial(zone)) return caaRule.servedElsewhere("low", "its CAA records");
	const caa = records.filter((record) => record.type === "CAA" && sameName(record.name, apex(zone)));
	if (caa.length > 0) {
		return caaRule.passed("low", `${caa.length} CAA record${caa.length === 1 ? "" : "s"} at ${zone.name}.`, { items: caa.map((record) => record.content.slice(0, 120)) });
	}
	return caaRule.failed("low", `No CAA record at ${zone.name}: any certificate authority may issue for it.`, {
		fix: [
			"Add CAA records in Cloudflare → DNS → Records for the authorities you use, such as `0 issue \"letsencrypt.org\"`.",
			"Once a zone has CAA records, Cloudflare adds the ones its own Universal SSL authorities need, so your edge certificates keep renewing.",
		],
		api: 'POST /zones/{zone_id}/dns_records with {"type":"CAA","name":"@","data":{"flags":0,"tag":"issue","value":"letsencrypt.org"}}',
	});
}

function isAddress(record: DnsRecord): boolean {
	return record.type === "A" || record.type === "AAAA";
}

function originExposureCheck(records: DnsRecord[]): CfCheck {
	const why = "Cloudflare hides the address of a proxied host. A DNS-only record with the same address publishes it anyway, and anyone can then reach the server directly, past Cloudflare's firewall and DDoS protection.";
	const originExposureRule = defineRule({ id: "origin-exposure", area: "dns", title: "Origin addresses behind proxied hosts", why: why });
	const proxiedAddresses = new Map<string, string>();
	for (const record of records) if (isAddress(record) && record.proxied === true) proxiedAddresses.set(record.content, record.name);
	const leaks = records.filter((record) => isAddress(record) && record.proxied === false && proxiedAddresses.has(record.content));
	if (leaks.length === 0) return originExposureRule.passed("high", "No DNS-only record shares an address with a proxied one.");
	return originExposureRule.failed("high", `${leaks.length} DNS-only record${leaks.length === 1 ? " publishes" : "s publish"} the address of a proxied host.`, {
		fix: [
			"Proxy these records too (orange cloud) in Cloudflare → DNS → Records, or move the service to another address.",
			"An address that has been public is known: once it is hidden, change it, or allow only Cloudflare's addresses to reach the server.",
		],
		items: leaks.map((record) => `${record.name} (${record.type} ${record.content}), the same address as proxied ${proxiedAddresses.get(record.content)}`),
	});
}

function dnsOnlyCheck(records: DnsRecord[]): CfCheck {
	const why = "A DNS-only (gray cloud) record sends visitors straight to the server, without Cloudflare's firewall, DDoS protection or HTTPS. That is right for mail and some other services, and a gap for a website.";
	const dnsOnlyRule = defineRule({ id: "dns-only", area: "dns", title: "DNS-only records", why: why });
	const mailHosts = new Set(records.filter((record) => record.type === "MX").map((record) => record.content.toLowerCase().replace(/\.$/, "").replace(/^\d+\s+/, "")));
	const direct = records.filter(
		(record) =>
			(isAddress(record) || record.type === "CNAME") &&
			record.proxied === false &&
			!DIRECT_NAMES.test(record.name) &&
			!mailHosts.has(record.name.toLowerCase()) &&
			!(isAddress(record) && isInternal(record.content)),
	);
	if (direct.length === 0) return dnsOnlyRule.passed("low", "Every A, AAAA and CNAME record for a website goes through Cloudflare's proxy, apart from mail and similar names.");
	return dnsOnlyRule.failed("low", `${direct.length} record${direct.length === 1 ? " skips" : "s skip"} Cloudflare's proxy. Check that each one is meant to be reached directly.`, {
		fix: ["For a website or an API, proxy the record (orange cloud) in Cloudflare → DNS → Records. Leave mail, VPN and similar services DNS-only."],
		items: direct.slice(0, 50).map((record) => `${record.name} (${record.type} ${record.content})`),
	});
}

/** Private, loopback, link-local, carrier-grade NAT, documentation and unique-local addresses. */
export function isInternal(address: string): boolean {
	const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address);
	if (v4) {
		const [a, b] = [Number(v4[1]), Number(v4[2])];
		return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
	}
	const v6 = address.toLowerCase();
	return v6 === "::1" || v6 === "::" || /^f[cd][0-9a-f]{2}:/.test(v6) || /^fe[89ab][0-9a-f]:/.test(v6);
}

function internalAddressCheck(records: DnsRecord[]): CfCheck {
	const why = "A public record holding an internal address tells everyone how your private network is laid out, and a leftover one can point at whatever later takes that address on someone else's network.";
	const internalAddressesRule = defineRule({ id: "internal-addresses", area: "dns", title: "Internal addresses in public DNS", why: why });
	const internal = records.filter((record) => isAddress(record) && isInternal(record.content));
	if (internal.length === 0) return internalAddressesRule.passed("medium", "No record holds a private, loopback or link-local address.");
	return internalAddressesRule.failed("medium", `${internal.length} record${internal.length === 1 ? " holds" : "s hold"} an internal address.`, {
		fix: ["Delete these records in Cloudflare → DNS → Records, or move them to private DNS (your router, Tailscale's MagicDNS, or a split-horizon zone)."],
		items: internal.map((record) => `${record.name} (${record.type} ${record.content})`),
	});
}

function cnameTarget(record: DnsRecord): string {
	return record.content.toLowerCase().replace(/\.$/, "");
}

/** The account zone a name falls under, if any. */
function zoneOf(name: string, zones: Set<string>): string | null {
	const labels = name.split(".");
	for (let i = 0; i < labels.length - 1; i++) {
		const candidate = labels.slice(i).join(".");
		if (zones.has(candidate)) return candidate;
	}
	return null;
}

function takeoverProne(target: string): boolean {
	return TAKEOVER_SUFFIXES.some((suffix) => target === suffix || target.endsWith(`.${suffix}`) || target.includes(`.${suffix}.`) || target.includes(`${suffix}.`));
}

/**
 * Whether a wildcard answers for a name, as DNS decides it: the wildcard at the closest existing
 * ancestor, and none above it. A name that exists, or has names below it, stops the search.
 */
function coveredByWildcard(target: string, owner: string, names: Set<string>): boolean {
	const labels = target.split(".");
	for (let i = 1; i < labels.length; i++) {
		const ancestor = labels.slice(i).join(".");
		if (ancestor !== owner && !ancestor.endsWith(`.${owner}`)) return false;
		if (names.has(`*.${ancestor}`)) return true;
		if (names.has(ancestor) || [...names].some((name) => name.endsWith(`.${ancestor}`) && !name.startsWith("*."))) return false;
	}
	return false;
}

function danglingChecks(zone: ZoneData, records: DnsRecord[], context: AccountContext): CfCheck[] {
	const cnames = records.filter((record) => record.type === "CNAME" && !record.name.toLowerCase().includes("_domainkey"));
	const inside: string[] = [];
	/** CNAMEs into a zone of the account whose records were not read (refused, or past the audit's limit). */
	const unread: string[] = [];
	const outside: DnsRecord[] = [];
	for (const record of cnames) {
		const target = cnameTarget(record);
		const owner = zoneOf(target, context.zoneNames);
		if (owner) {
			const names = context.zoneRecords.get(owner);
			if (!names) unread.push(`${record.name} → ${target} (the records of ${owner} were not read)`);
			else if (!names.has(target) && !coveredByWildcard(target, owner, names)) inside.push(`${record.name} → ${target}`);
		} else outside.push(record);
	}
	const insideWhy = "A CNAME that points at a name with no record of its own fails for every visitor, and if the name is created later by someone else's mistake it serves whatever they put there.";
	const danglingInternalRule = defineRule({ id: "dangling-internal", area: "dns", title: "Records pointing at names that do not exist in your zones", why: insideWhy });
	const unreadNote = unread.length > 0 ? ` ${unread.length} more point${unread.length === 1 ? "s" : ""} into a zone whose records were not read, so ${unread.length === 1 ? "it was" : "they were"} not checked.` : "";
	// A target in a zone that was not read was not seen: never a pass (CF-B1, invariant 5).
	const internalCheck =
		inside.length > 0
			? danglingInternalRule.failed("medium", `${inside.length} CNAME record${inside.length === 1 ? " points" : "s point"} at a name in your zones that has no record.${unreadNote}`, {
					fix: ["Delete these records in Cloudflare → DNS → Records, or create the names they point at."],
					items: [...inside, ...unread],
				})
			: unread.length > 0
				? danglingInternalRule.unknown("medium", `${unread.length} CNAME record${unread.length === 1 ? " points" : "s point"} into a zone of yours whose records were not read, so ${unread.length === 1 ? "it was" : "they were"} not checked.`, { items: unread })
				: danglingInternalRule.passed("medium", "Every CNAME into your own zones points at a name that has a record.");

	const outsideWhy = "A CNAME left pointing at a hosting service after the site there was deleted can be claimed by anyone who creates a site with that name: they then serve content, and can obtain certificates, under your domain (subdomain takeover).";
	const danglingExternalRule = defineRule({ id: "dangling-external", area: "dns", title: "Records pointing at services that may be gone", why: outsideWhy });
	const lines = outside.map((record) => `${record.name} → ${cnameTarget(record)}${takeoverProne(cnameTarget(record)) ? " (a service where names can be claimed)" : ""}`);
	const sorted = [...lines].sort((a, b) => Number(b.includes("(a service")) - Number(a.includes("(a service")));
	let externalCheck: CfCheck;
	if (outside.length === 0) {
		externalCheck = danglingExternalRule.passed("high", "No CNAME points outside your zones.");
	} else if (zone.lookups.state === "done") {
		const missing = zone.lookups.missing;
		// Every name not looked up is said; with none looked up at all, nothing was seen (CF-B2).
		const unseen = zone.lookups.failed.length > 0 || zone.lookups.checked === 0;
		externalCheck =
			missing.length === 0
				? danglingExternalRule.result(unseen ? "unknown" : "passed", "high", unseen ? (zone.lookups.failed.length > 0 ? `${zone.lookups.failed.length} of the names outside your zones could not be looked up, so those were not checked.` : "No name outside your zones was looked up, so none was checked.") : `All ${zone.lookups.checked} names outside your zones still exist.`, { items: zone.lookups.failed })
				: danglingExternalRule.failed("high", `${missing.length} CNAME record${missing.length === 1 ? " points" : "s point"} at a name that no longer exists.`, {
						fix: ["Delete these records in Cloudflare → DNS → Records now, before someone claims the name they point at. Re-create a record only once the service is set up again."],
						items: missing,
					});
	} else {
		const reason =
			zone.lookups.state === "not-proven"
				? "Porchlight looks names up only for a zone whose ownership record it has checked (see Proof of ownership below)."
				: "Looking these names up was turned off for this audit.";
		externalCheck = danglingExternalRule.unknown("high", `${outside.length} CNAME record${outside.length === 1 ? " points" : "s point"} outside your zones and ${outside.length === 1 ? "was" : "were"} not looked up. ${reason}`, {
			fix: ["Check each one still points at a site you run, or delete it in Cloudflare → DNS → Records."],
			items: sorted.slice(0, 50),
		});
	}
	return [internalCheck, externalCheck];
}

// ---------------------------------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------------------------------

export function emailChecks(zone: ZoneData): CfCheck[] {
	const whySpf = "SPF lists the servers allowed to send mail for your domain. Without it, or with a lax one, anyone can send mail that claims to come from you.";
	const spfRule = defineRule({ id: "spf", area: "email", title: "SPF", why: whySpf });
	const whyDmarc = "DMARC tells receiving mail servers what to do with mail that fails SPF and DKIM: deliver it, quarantine it or reject it. Without a policy, spoofed mail from your domain is delivered.";
	const dmarcRule = defineRule({ id: "dmarc", area: "email", title: "DMARC", why: whyDmarc });
	const whyDkim = "DKIM signs the mail you send, so receivers can tell it really came from you. DMARC relies on it.";
	const dkimRule = defineRule({ id: "dkim", area: "email", title: "DKIM", why: whyDkim });
	if (isPartial(zone)) {
		return [
			spfRule.servedElsewhere("medium", "its SPF record"),
			dmarcRule.servedElsewhere("medium", "its DMARC record"),
			dkimRule.servedElsewhere("medium", "its DKIM keys"),
		];
	}
	if (!zone.records.ok) {
		return [
			spfRule.couldNot("medium", zone.records, PERMISSIONS.dns),
			dmarcRule.couldNot("medium", zone.records, PERMISSIONS.dns),
			dkimRule.couldNot("medium", zone.records, PERMISSIONS.dns),
		];
	}
	const records = zone.records.value;
	const receivesMail = records.some((record) => record.type === "MX" && sameName(record.name, apex(zone)));
	const txt = (name: string) => records.filter((record) => record.type === "TXT" && sameName(record.name, name)).map((record) => txtValue(record.content));
	const out: CfCheck[] = [];

	const spf = txt(apex(zone)).filter((value) => /^v=spf1(\s|$)/i.test(value));
	const spfApi = 'POST /zones/{zone_id}/dns_records with {"type":"TXT","name":"@","content":"\\"v=spf1 -all\\""}';
	if (spf.length === 0) {
		out.push(
			spfRule.failed(receivesMail ? "medium" : "low", receivesMail ? "No SPF record, though the domain receives mail." : "No SPF record. The domain receives no mail; a record that allows no sender stops others sending as it.", {
				fix: receivesMail
					? ["Add a TXT record at the zone apex in Cloudflare → DNS → Records listing your mail provider, such as `v=spf1 include:_spf.google.com -all`. Your provider's help names the include."]
					: ["Add a TXT record at the zone apex in Cloudflare → DNS → Records: `v=spf1 -all`."],
				api: spfApi,
			}),
		);
	} else if (spf.length > 1) {
		out.push(spfRule.failed("medium", `${spf.length} SPF records: receivers treat that as an error and ignore them all.`, { fix: ["Merge them into one TXT record in Cloudflare → DNS → Records."], items: spf }));
	} else {
		const value = spf[0] ?? "";
		const all = /(^|\s)([-~?+]?)all(\s|$)/i.exec(value)?.[2];
		if (all === "+" || (all === "" && /\sall(\s|$)/i.test(value))) out.push(spfRule.failed("high", "The SPF record ends in +all: it allows every server on the internet to send as you.", { fix: ["Change `+all` to `-all` (or `~all` while you check) in Cloudflare → DNS → Records."], items: [value] }));
		else if (all === "?") out.push(spfRule.failed("medium", "The SPF record ends in ?all, which tells receivers nothing.", { fix: ["Change `?all` to `~all`, then `-all` once mail flows as it should."], items: [value] }));
		else if (all === undefined) out.push(spfRule.failed("low", "The SPF record has no `all` at the end, so mail from other servers is not marked.", { fix: ["End the record with `-all` or `~all`."], items: [value] }));
		else out.push(spfRule.passed("medium", `One SPF record, ending in ${all}all.`, { items: [value] }));
	}

	const dmarc = txt(`_dmarc.${apex(zone)}`).filter((value) => /^v=DMARC1/i.test(value));
	const dmarcApi = 'POST /zones/{zone_id}/dns_records with {"type":"TXT","name":"_dmarc","content":"\\"v=DMARC1; p=reject\\""}';
	// Delegated to a reporting service by CNAME: the policy is published at its target, which this audit
	// does not read. Not seen is not missing (CF-B6), and no record is offered beside the CNAME.
	const delegated = records.find((record) => record.type === "CNAME" && sameName(record.name, `_dmarc.${apex(zone)}`));
	if (dmarc.length === 0 && delegated) {
		out.push(
			dmarcRule.unknown("medium", `_dmarc is a CNAME to ${cnameTarget(delegated).slice(0, 120)}: the policy is published there, and Porchlight does not look it up.`, {
				fix: ["Check the policy at the service the CNAME names: it should reach `p=quarantine` or `p=reject`."],
				items: [`${delegated.name} → ${cnameTarget(delegated)}`],
			}),
		);
	} else if (dmarc.length === 0) {
		out.push(
			dmarcRule.failed("medium", "No DMARC record at _dmarc.", {
				fix: [
					receivesMail
						? "Add a TXT record named _dmarc in Cloudflare → DNS → Records, starting with `v=DMARC1; p=none; rua=mailto:you@yourdomain` to see reports, then move to `p=quarantine` and `p=reject`."
						: "Add a TXT record named _dmarc in Cloudflare → DNS → Records: `v=DMARC1; p=reject`.",
				],
				api: dmarcApi,
				// Only where there is no record at all: a record that exists is the owner's to change.
				change: "dmarc-monitor",
			}),
		);
	} else {
		const value = dmarc[0] ?? "";
		const policy = /(?:^|;)\s*p\s*=\s*(\w+)/i.exec(value)?.[1]?.toLowerCase();
		if (policy === "reject" || policy === "quarantine") out.push(dmarcRule.passed("medium", `Policy ${policy}.`, { items: [value] }));
		else
			out.push(
				dmarcRule.failed("low", policy === "none" ? "Policy none: reports only, spoofed mail is still delivered." : "The DMARC record has no policy (p=).", {
					fix: ["Once the reports show your own mail passing, change the policy to `p=quarantine`, then `p=reject`, in Cloudflare → DNS → Records."],
					items: [value],
				}),
			);
	}

	const dkim = records.filter((record) => record.name.toLowerCase().endsWith(`._domainkey.${apex(zone)}`) && (record.type === "TXT" || record.type === "CNAME"));
	if (dkim.length > 0) out.push(dkimRule.passed("medium", `${dkim.length} DKIM key${dkim.length === 1 ? "" : "s"} published.`, { items: dkim.slice(0, 10).map((record) => record.name) }));
	else if (receivesMail)
		out.push(
			dkimRule.failed("medium", "The domain receives mail but publishes no DKIM key under _domainkey.", {
				fix: ["Turn on DKIM signing at your mail provider and add the record it gives you in Cloudflare → DNS → Records."],
			}),
		);
	else out.push(dkimRule.passed("low", "No MX record and no DKIM key: if the domain sends no mail, the SPF and DMARC records above are what stop spoofing."));
	// How strong the keys are, from the same records (FT-5).
	const strength = dkimStrengthCheck(dkim.map((record) => ({ name: record.name, type: record.type, value: record.type === "TXT" ? txtValue(record.content) : record.content })));
	if (strength) out.push(strength);
	return out;
}

// ---------------------------------------------------------------------------------------------
// Firewall and bots
// ---------------------------------------------------------------------------------------------

export function firewallChecks(zone: ZoneData): CfCheck[] {
	const out: CfCheck[] = [];
	const wafWhy = "Managed rules block common attacks (SQL injection, cross-site scripting, exploits of known vulnerabilities) before they reach your server. Cloudflare updates them every week.";
	const wafManagedRule = defineRule({ id: "waf-managed", area: "firewall", title: "WAF managed rules", why: wafWhy });
	const executes = (id: string, rules: RulesetRule[]) => rules.find((rule) => rule.action === "execute" && rule.action_parameters?.id === id);
	if (!zone.waf.ok) {
		out.push(wafManagedRule.couldNot("high", zone.waf, PERMISSIONS.waf));
	} else if (zone.plan === "free") {
		const free = executes(MANAGED_RULESETS.free, zone.waf.value);
		if (free && free.enabled !== false) out.push(wafManagedRule.passed("high", "The Cloudflare Free Managed Ruleset is deployed."));
		else if (free)
			out.push(
				wafManagedRule.failed("high", "The Cloudflare Free Managed Ruleset is deployed but turned off.", {
					fix: ["Turn the Free Managed Ruleset back on in Cloudflare → Security → Settings, under Web application exploits."],
				}),
			);
		else
			out.push(
				wafManagedRule.unknown("high", "The Cloudflare Free Managed Ruleset is not listed among this zone's managed rules. Cloudflare may run it by default on Free zones; check that it is on.", {
					fix: ["Open Cloudflare → Security → Settings, filter by Web application exploits, and check that the Free Managed Ruleset is on."],
				}),
			);
	} else if (zone.plan === "unknown") {
		out.push(wafManagedRule.unknown("high", "The zone's plan could not be read, so Porchlight cannot say which managed rules it should have."));
	} else {
		const managed = executes(MANAGED_RULESETS.cloudflare, zone.waf.value);
		if (managed && managed.enabled !== false) out.push(wafManagedRule.passed("high", "The Cloudflare Managed Ruleset is deployed."));
		else
			out.push(
				wafManagedRule.failed("high", managed ? "The Cloudflare Managed Ruleset is deployed but turned off." : `The Cloudflare Managed Ruleset is not deployed, though the ${zone.plan} plan includes it.`, {
					fix: ["Turn on Cloudflare managed ruleset in Cloudflare → Security → Settings, under Web application exploits. Start with its default rules; they are chosen to block few legitimate requests."],
					api: 'PUT /zones/{zone_id}/rulesets/phases/http_request_firewall_managed/entrypoint with an execute rule for efb7b8c949ac4650a09736fc376e9aee',
				}),
			);
		const owaspWhy = "The OWASP Core Ruleset scores each request against many generic attack patterns. It catches more than the managed ruleset alone, and blocks more legitimate requests too, so run it in log mode first.";
		const wafOwaspRule = defineRule({ id: "waf-owasp", area: "firewall", title: "OWASP Core Ruleset", why: owaspWhy });
		const owasp = executes(MANAGED_RULESETS.owasp, zone.waf.value);
		out.push(
			owasp && owasp.enabled !== false
				? wafOwaspRule.passed("low", "Deployed.")
				: wafOwaspRule.failed("low", "Not deployed.", {
						fix: ["Turn on OWASP Core in Cloudflare → Security → Settings with the action set to Log, read the security events for a week, then set it to Block."],
					}),
		);
	}
	if (zone.plan === "free") out.push(defineRule({ id: "waf-owasp", area: "firewall", title: "OWASP Core Ruleset", why: "The OWASP Core Ruleset scores each request against many generic attack patterns." }).unavailable("low", "Not on the Free plan: it comes with Pro and above."));

	const level = setting(zone, "security_level");
	const levelWhy = "Cloudflare no longer scores visitors by threat, so the security level now only switches Under Attack mode, which shows a challenge page to every visitor. That is right during an attack and wrong otherwise: it blocks APIs, apps and search engines.";
	const securityLevelRule = defineRule({ id: "security-level", area: "firewall", title: "Security level (Under Attack mode)", why: levelWhy });
	if (!level.ok) out.push(securityLevelRule.couldNot("low", level, PERMISSIONS.settings));
	else if (level.value === "under_attack")
		out.push(
			securityLevelRule.failed("low", "Under Attack mode is on: every visitor gets a challenge page.", {
				fix: ["If the attack is over, turn Under Attack mode off in Cloudflare → Security → Settings. To keep it for some paths only, use a configuration rule."],
				api: 'PATCH /zones/{zone_id}/settings/security_level with {"value":"medium"}',
			}),
		);
	else out.push(securityLevelRule.passed("low", "Under Attack mode is off."));

	const bic = setting(zone, "browser_check");
	const bicWhy = "Browser Integrity Check turns away requests with headers that spam bots and attack tools commonly send, or leave out. It is on every plan and rarely blocks a real browser.";
	const browserCheckRule = defineRule({ id: "browser-check", area: "firewall", title: "Browser Integrity Check", why: bicWhy });
	if (!bic.ok) out.push(browserCheckRule.couldNot("low", bic, PERMISSIONS.settings));
	else
		out.push(
			browserCheckRule.result(bic.value === "on" ? "passed" : "failed", "low", bic.value === "on" ? "On." : "Off.", {
				fix: ["Turn on Browser integrity check in Cloudflare → Security → Settings. If an API client of yours is refused, skip it for that path with a configuration rule."],
				api: 'PATCH /zones/{zone_id}/settings/browser_check with {"value":"on"}',
				change: "browser-check",
			}),
		);

	out.push(botCheck(zone));
	out.push(...aiCrawlerChecks(zone));
	out.push(skipRuleCheck(zone));
	return out;
}

/** Text Cloudflare gives about a rule, as text: no control characters, cut short. */
function ruleText(value: unknown, max = 160): string {
	return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim().slice(0, max) : "";
}

function aiCrawlerChecks(zone: ZoneData): CfCheck[] {
	const training = defineRule({
		id: "ai-training",
		area: "firewall",
		title: "AI training crawlers are blocked",
		why: "Crawlers that collect pages to train AI models (GPTBot, ClaudeBot, CCBot and others) copy the whole site. Cloudflare can block the ones it knows, on every plan.",
	});
	const labyrinth = defineRule({
		id: "ai-labyrinth",
		area: "firewall",
		title: "AI Labyrinth",
		why: "AI Labyrinth sends crawlers that ignore robots.txt into generated pages that waste their time, and helps Cloudflare recognize them.",
	});
	const robots = defineRule({
		id: "robots-managed",
		area: "firewall",
		title: "Cloudflare manages robots.txt for AI crawlers",
		why: "With a managed robots.txt Cloudflare adds the lines that ask AI crawlers not to train on the site, and keeps them current as new crawlers appear.",
	});
	const where = PATHS.securitySettings;
	if (!zone.bots.ok) return [training.couldNot("medium", zone.bots, PERMISSIONS.bots), labyrinth.couldNot("low", zone.bots, PERMISSIONS.bots), robots.couldNot("low", zone.bots, PERMISSIONS.bots)];
	const bots = zone.bots.value;
	const out: CfCheck[] = [];
	const protection = bots.ai_bots_protection;
	if (protection === "block") out.push(training.passed("medium", "Blocked."));
	else if (protection === "only_on_ad_pages")
		out.push(training.failed("low", "Blocked only on pages that show ads.", { fix: [`In ${where}, filtered by Bot traffic, set Block AI bots to "Block on all pages".`] }));
	else if (protection === "disabled")
		out.push(training.failed("medium", "AI training crawlers may read every page.", { fix: [`In ${where}, filtered by Bot traffic, set Block AI bots to "Block on all pages".`], api: 'PUT /zones/{zone_id}/bot_management with {"ai_bots_protection":"block"}' }));
	else out.push(training.unknown("medium", "Cloudflare's answer did not say whether AI crawlers are blocked."));

	const maze = bots.crawler_protection;
	if (maze === "enabled") out.push(labyrinth.passed("low", "On."));
	else if (maze === "disabled") out.push(labyrinth.failed("low", "Off.", { fix: [`Turn on AI Labyrinth in ${where}, filtered by Bot traffic.`] }));
	else out.push(labyrinth.unknown("low", "Cloudflare's answer did not say whether AI Labyrinth is on."));

	const managed = bots.is_robots_txt_managed;
	if (managed === true) out.push(robots.passed("low", "On."));
	else if (managed === false) out.push(robots.failed("low", "Off: robots.txt says nothing Cloudflare adds about AI crawlers.", { fix: [`Turn on "Instruct AI bot traffic with robots.txt" in ${where}, filtered by Bot traffic.`] }));
	else out.push(robots.unknown("low", "Cloudflare's answer did not say whether it manages robots.txt."));
	return out;
}

/** Phases and older products that hold the zone's bot and security protections. */
const PROTECTION_PHASES = new Set(["http_request_sbfm", "http_request_firewall_managed", "http_request_firewall_custom", "http_ratelimit", "http_request_sanitize"]);
const PROTECTION_PRODUCTS = new Set(["bic", "hot", "securityLevel", "uaBlock", "zoneLockdown", "waf", "rateLimit"]);
/** Fields that narrow a rule below a whole host: a path, a client, an address, a header or a cookie. */
const NARROWING_FIELDS = /\b(http\.request\.(uri|full_uri|method|headers|cookies)|http\.user_agent|http\.cookie|http\.referer|ip\.src|ip\.geoip|cf\.client\.bot|cf\.verified_bot_category|cf\.bot_management|raw\.http\.request)/;

/**
 * A custom rule that skips bot or security protections for every request to a host. Such a rule turns
 * off Bot Fight Mode, the AI crawler block and managed rules for that host without the settings
 * saying so: the settings read "on", and nothing applies.
 */
function skipRuleCheck(zone: ZoneData): CfCheck {
	const rule = defineRule({
		id: "waf-skip-scope",
		area: "firewall",
		title: "No custom rule skips protections for a whole host",
		why: "A skip rule that matches every request to a host turns off what it skips for that host, bots and AI crawlers included, while the zone's settings still say those protections are on.",
	});
	if (!zone.customRules.ok) return rule.couldNot("medium", zone.customRules, PERMISSIONS.waf);
	const wide: string[] = [];
	for (const item of zone.customRules.value) {
		if (item.enabled === false || item.action !== "skip") continue;
		const params = item.action_parameters ?? {};
		const skipped = [...(params.phases ?? []).filter((phase) => PROTECTION_PHASES.has(phase)), ...(params.products ?? []).filter((product) => PROTECTION_PRODUCTS.has(product)), ...(params.ruleset === "current" ? ["the remaining custom rules"] : [])];
		const expression = ruleText(item.expression, 300);
		if (skipped.length === 0 || NARROWING_FIELDS.test(expression)) continue;
		wide.push(`${ruleText(item.description, 80) || "a rule with no description"}: skips ${skipped.join(", ")} when ${expression || "(no expression)"}`);
	}
	const count = zone.customRules.value.length;
	if (wide.length === 0) return rule.passed("medium", count === 0 ? "The zone has no custom rules." : `${count} custom rule${count === 1 ? "" : "s"}; none skips protections for a whole host.`);
	return rule.failed("medium", `${wide.length} skip rule${wide.length === 1 ? " matches" : "s match"} every request to a host.`, {
		items: wide,
		fix: [`In ${PATHS.securityRules}, narrow each rule listed to the paths, addresses or clients that need it (a webhook path, a monitor's address), or end it with a rule that blocks AI crawlers again.`],
	});
}

// ---------------------------------------------------------------------------------------------
// Rules: redirects
// ---------------------------------------------------------------------------------------------

export function ruleChecks(zone: ZoneData): CfCheck[] {
	const rule = defineRule({
		id: "redirect-rules",
		area: "rules",
		title: "Redirect rules send visitors to https",
		why: "A redirect to a plain http address undoes Always Use HTTPS for that path: the next request can be read and changed on the way. The list also shows where each redirect sends visitors, so a forgotten one stands out.",
	});
	if (!zone.redirects.ok) return [rule.couldNot("low", zone.redirects, PERMISSIONS.redirects)];
	const items: string[] = [];
	const plain: string[] = [];
	for (const item of zone.redirects.value) {
		if (item.action !== "redirect") continue;
		const from = item.action_parameters?.from_value ?? {};
		const value = ruleText(from.target_url?.value, 200);
		const expression = ruleText(from.target_url?.expression, 200);
		const target = value || (expression ? `an address built by ${expression}` : "a target Cloudflare did not give");
		const line = `${ruleText(item.description, 80) || "a rule with no description"}: ${ruleText(item.expression, 160) || "(no expression)"} → ${typeof from.status_code === "number" ? `${from.status_code} ` : ""}${target}${item.enabled === false ? " (off)" : ""}`;
		items.push(line);
		if (item.enabled !== false && (/^http:\/\//i.test(value) || /"http:\/\//i.test(expression))) plain.push(line);
	}
	if (plain.length > 0) {
		return [
			rule.failed("medium", `${plain.length} of ${items.length} redirect rule${items.length === 1 ? "" : "s"} send${plain.length === 1 ? "s" : ""} visitors to plain http.`, {
				items: plain,
				fix: [`In ${PATHS.rules}, open Redirect Rules and change each target listed to https.`],
			}),
		];
	}
	return [rule.passed("low", items.length === 0 ? "The zone has no redirect rules." : `${items.length} redirect rule${items.length === 1 ? "" : "s"}, none to plain http.`, { items })];
}

// ---------------------------------------------------------------------------------------------
// Workers
// ---------------------------------------------------------------------------------------------

/**
 * Each Worker and how it is reached: a custom domain, a route in a zone, or its workers.dev address.
 * A Worker on its own domain that still answers on workers.dev is reached past the zone's WAF, bot and
 * AI-crawler settings; a domain or route left pointing at a Worker that is gone fails every request; a
 * Worker with no way in is often left over.
 */
export function workerChecks(data: WorkersData): CfCheck[] {
	const devRule = defineRule({
		id: "workers-dev",
		area: "workers",
		title: "Workers on their own domain do not also answer on workers.dev",
		why: "A Worker's workers.dev address is outside your zones, so the zone's WAF, bot and AI-crawler settings do not apply there. Once a Worker has its own domain, the workers.dev address is a second way in that nobody watches.",
	});
	const targetRule = defineRule({
		id: "worker-targets",
		area: "workers",
		title: "Every custom domain and route points at a Worker in the account",
		why: "A custom domain or route whose Worker was deleted or renamed answers every request with an error.",
	});
	const unreachableRule = defineRule({
		id: "worker-unreachable",
		area: "workers",
		title: "Every Worker has a way in",
		why: "A Worker with no custom domain, no route and no workers.dev address can run only from a schedule or another Worker's binding. One that does neither is left over, and its code and settings stay in the account.",
	});
	if (!data.scripts.ok) {
		return [devRule.couldNot("low", data.scripts, data.permissions.scripts), targetRule.couldNot("medium", data.scripts, data.permissions.scripts), unreachableRule.couldNot("low", data.scripts, data.permissions.scripts)];
	}
	const scripts = data.scripts.value;
	const names = new Set(scripts.map((script) => script.name));
	const entries = (read: Read<WorkerEntry[]>) => (read.ok ? read.value.filter((entry) => entry.worker !== null) : []);
	const ways = (name: string) => [...entries(data.domains).filter((entry) => entry.worker === name), ...entries(data.routes).filter((entry) => entry.worker === name)].map((entry) => entry.where);
	/** Whether the Worker answers on workers.dev: never when the account has no workers.dev subdomain. */
	const onDev = (script: WorkerScript): Read<boolean> => (data.subdomain.ok && data.subdomain.value === null ? { ok: true, value: false } : script.workersDev);
	const devAddress = (name: string) => (data.subdomain.ok && data.subdomain.value ? `${name}.${data.subdomain.value}.workers.dev` : "its workers.dev address");
	const unreadEntries = !data.domains.ok ? { read: data.domains, permission: data.permissions.scripts } : !data.routes.ok ? { read: data.routes, permission: data.permissions.routes } : null;
	const out: CfCheck[] = [];

	// On workers.dev as well as its own domain.
	if (unreadEntries) out.push(devRule.couldNot("low", unreadEntries.read, unreadEntries.permission));
	else {
		const both: string[] = [];
		const unknown: string[] = [];
		const inventory: string[] = [];
		for (const script of scripts) {
			const own = ways(script.name);
			const dev = onDev(script);
			inventory.push(`${script.name}: ${[...own, ...(dev.ok && dev.value ? [devAddress(script.name)] : [])].slice(0, 6).join(", ") || "no way in"}${dev.ok ? "" : " (workers.dev not read)"}`);
			if (own.length === 0) continue;
			if (!dev.ok) unknown.push(script.name);
			else if (dev.value) both.push(`${script.name}: ${own.slice(0, 3).join(", ")} and ${devAddress(script.name)}`);
		}
		if (both.length > 0)
			out.push(
				devRule.failed("low", `${both.length} Worker${both.length === 1 ? " answers" : "s answer"} on workers.dev as well as on ${both.length === 1 ? "its" : "their"} own domain.`, {
					items: both,
					fix: [`In ${PATHS.workers}, open each Worker listed, then Settings, then Domains & Routes, and disable workers.dev. In the Worker's own configuration, set workers_dev to false so the next deploy keeps it off.`],
				}),
			);
		else if (unknown.length > 0) out.push(devRule.unknown("low", `Cloudflare did not say whether ${unknown.length} Worker${unknown.length === 1 ? "" : "s"} with a domain of ${unknown.length === 1 ? "its" : "their"} own also answer${unknown.length === 1 ? "s" : ""} on workers.dev.`, { items: unknown }));
		else out.push(devRule.passed("low", scripts.length === 0 ? "The account has no Workers." : `${scripts.length} Worker${scripts.length === 1 ? "" : "s"}; how each is reached is listed below.`, { items: inventory }));
	}

	// Domains and routes whose Worker is gone.
	if (unreadEntries) out.push(targetRule.couldNot("medium", unreadEntries.read, unreadEntries.permission));
	else {
		const orphans = [...entries(data.domains), ...entries(data.routes)].filter((entry) => !names.has(entry.worker as string)).map((entry) => `${entry.where} → ${entry.worker}`);
		out.push(
			orphans.length > 0
				? targetRule.failed("medium", `${orphans.length} custom domain${orphans.length === 1 ? " or route points" : "s or routes point"} at a Worker that is not in the account.`, {
						items: orphans,
						fix: [`In ${PATHS.workers}, deploy the Worker again under that name, or remove the custom domain or route.`],
					})
				: targetRule.passed("medium", "Every custom domain and route points at a Worker in the account."),
		);
	}

	// Workers with no way in.
	if (unreadEntries) out.push(unreachableRule.couldNot("low", unreadEntries.read, unreadEntries.permission));
	else {
		const unread = scripts.filter((script) => ways(script.name).length === 0 && !onDev(script).ok);
		const closed = scripts.filter((script) => {
			const dev = onDev(script);
			return ways(script.name).length === 0 && dev.ok && !dev.value;
		});
		if (closed.length > 0)
			out.push(
				unreachableRule.failed("low", `${closed.length} Worker${closed.length === 1 ? " has" : "s have"} no custom domain, no route and no workers.dev address. Delete ${closed.length === 1 ? "it" : "each"} if no schedule or binding uses it.`, {
					items: closed.map((script) => script.name),
					fix: [`In ${PATHS.workers}, check each Worker listed for a Cron Trigger or another Worker's binding to it, and delete it if it has neither.`],
				}),
			);
		else if (unread.length > 0) out.push(unreachableRule.unknown("low", `Cloudflare did not say whether ${unread.length} Worker${unread.length === 1 ? "" : "s"} without a domain or route answer${unread.length === 1 ? "s" : ""} on workers.dev.`, { items: unread.map((script) => script.name) }));
		else out.push(unreachableRule.passed("low", scripts.length === 0 ? "The account has no Workers." : "Every Worker has a custom domain, a route or a workers.dev address."));
	}
	return out;
}

function botCheck(zone: ZoneData): CfCheck {
	const why = "Bot Fight Mode (Free) and Super Bot Fight Mode (Pro and above) challenge traffic that matches known bots: scrapers, credential stuffers and vulnerability scanners. Both can also challenge your own scripts and monitoring, so check them after turning it on.";
	const botFightModeRule = defineRule({ id: "bot-fight-mode", area: "firewall", title: "Bot protection", why: why });
	if (zone.plan === "enterprise") return botFightModeRule.unavailable("low", "Enterprise zones use Bot Management, which Porchlight does not judge.");
	if (!zone.bots.ok) return botFightModeRule.couldNot("low", zone.bots, PERMISSIONS.bots);
	if (zone.plan === "free") {
		const on = zone.bots.value.fight_mode === true;
		return botFightModeRule.result(on ? "passed" : "failed", "low", on ? "Bot Fight Mode is on." : "Bot Fight Mode is off.", {
			fix: ["Turn on Bot fight mode in Cloudflare → Security → Settings, filtered by Bot traffic. It cannot be skipped for a path, so leave it off if it challenges an API client of yours."],
			api: 'PUT /zones/{zone_id}/bot_management with {"fight_mode":true}',
			// Not offered as a change: a real account answered this request with HTTP 400 (docs/CLOUDFLARE-AUDIT.md).
		});
	}
	if (zone.plan === "unknown") return botFightModeRule.unknown("low", "The zone's plan could not be read.");
	const action = zone.bots.value.sbfm_definitely_automated;
	const on = typeof action === "string" && action !== "allow";
	return botFightModeRule.result(on ? "passed" : "failed", "low", on ? `Super Bot Fight Mode: definitely automated traffic is set to ${action}.` : "Super Bot Fight Mode lets definitely automated traffic through.", {
		fix: ["In Cloudflare → Security → Settings, filtered by Bot traffic, set Definitely automated to Managed Challenge, then Block once the security events show no traffic of yours. Keep it at Allow if the zone serves a Cloudflare Tunnel."],
		api: 'PUT /zones/{zone_id}/bot_management with {"sbfm_definitely_automated":"managed_challenge"}',
	});
}

// ---------------------------------------------------------------------------------------------
// Porchlight's ownership record
// ---------------------------------------------------------------------------------------------

export function ownershipCheck(zone: ZoneData): CfCheck {
	const why = "Porchlight looks a domain up on the network (where its records point, its HTTPS) only once the domain's _porchlight-challenge TXT record proves it is yours. The record changes nothing else and can be deleted at any time.";
	const ownershipRecordRule = defineRule({ id: "ownership-record", area: "ownership", title: "Porchlight ownership record", why: why });
	if (isPartial(zone)) return ownershipRecordRule.servedElsewhere("low", "Porchlight's _porchlight-challenge record");
	if (!zone.records.ok) return ownershipRecordRule.couldNot("low", zone.records, PERMISSIONS.dns);
	const names = [`_porchlight-challenge.${apex(zone)}`, `_securityx-challenge.${apex(zone)}`];
	const values = zone.records.value.filter((record) => record.type === "TXT" && names.some((name) => sameName(record.name, name))).map((record) => txtValue(record.content));
	const token = zone.ownershipToken;
	if (token && values.some((value) => value === `porchlight-verify=${token}` || value === `securityx-verify=${token}`)) {
		return ownershipRecordRule.passed("low", "Published, and it holds the token this computer keeps for the zone.");
	}
	const detail =
		values.length > 0
			? "A challenge record is published, but it does not hold the token this computer keeps. Porchlight can add one that does."
			: "Not published. With DNS edit permission Porchlight can add it, once you approve the exact request.";
	return ownershipRecordRule.failed("low", detail, {
		fix: [`Add a TXT record named _porchlight-challenge in Cloudflare → DNS → Records holding the value Porchlight shows, or let Porchlight add it (the token needs "DNS Write").`],
		api: 'POST /zones/{zone_id}/dns_records with {"type":"TXT","name":"_porchlight-challenge","content":"\\"porchlight-verify=…\\""}',
		change: "ownership-record",
	});
}

// ---------------------------------------------------------------------------------------------
// Accounts and tokens
// ---------------------------------------------------------------------------------------------

export interface Member {
	status?: string;
	user?: { email?: string; two_factor_authentication_enabled?: boolean };
	roles?: { name?: string }[];
	policies?: { permission_groups?: { name?: string }[] }[];
}

export interface ApiToken {
	id?: string;
	name?: string;
	status?: string;
	issued_on?: string;
	last_used_on?: string;
	expires_on?: string;
	condition?: { request_ip?: { in?: string[] } };
	policies?: { effect?: string; resources?: Record<string, unknown>; permission_groups?: { name?: string }[] }[];
}

/** An email as the page shows it: the first letter and the domain, enough for the owner to tell who it is. */
export function maskEmail(email: string | undefined): string {
	if (!email || !email.includes("@")) return "a member without an email";
	const [local, domain] = email.split("@") as [string, string];
	return `${local.slice(0, 1)}…@${domain}`;
}

function roleNames(member: Member): string[] {
	const names = (member.roles ?? []).map((role) => role.name ?? "");
	for (const policy of member.policies ?? []) for (const group of policy.permission_groups ?? []) names.push(group.name ?? "");
	return names.filter(Boolean);
}

export function memberChecks(members: Read<Member[]>): CfCheck[] {
	const twoFactorWhy = "An account member without two-factor authentication can be taken over with a password alone, from a phishing page or another site's leak, and with them your domains.";
	const member2faRule = defineRule({ id: "member-2fa", area: "account", title: "Two-factor authentication for members", why: twoFactorWhy });
	const adminWhy = "Super Administrators can do anything, including removing everyone else. Each one is a way in; keep two, so one can recover the other.";
	const superAdminsRule = defineRule({ id: "super-admins", area: "account", title: "Super Administrators", why: adminWhy });
	if (!members.ok) {
		return [
			member2faRule.couldNot("high", members, PERMISSIONS.members),
			superAdminsRule.couldNot("low", members, PERMISSIONS.members),
		];
	}
	const accepted = members.value.filter((member) => member.status !== "pending" && member.status !== "rejected");
	const without = accepted.filter((member) => member.user?.two_factor_authentication_enabled === false);
	const unknown = accepted.filter((member) => typeof member.user?.two_factor_authentication_enabled !== "boolean");
	const out: CfCheck[] = [];
	if (without.length > 0) {
		out.push(
			member2faRule.failed("high", `${without.length} of ${accepted.length} members ${without.length === 1 ? "has" : "have"} no two-factor authentication.`, {
				fix: ["Ask each one to turn on two-factor authentication in their own Cloudflare profile, or remove them in Cloudflare → Manage Account → Members.", "Super Administrators can require it for every member from the same page."],
				items: without.map((member) => maskEmail(member.user?.email)),
			}),
		);
	} else if (unknown.length > 0) {
		out.push(member2faRule.unknown("high", `Cloudflare did not say whether ${unknown.length} of ${accepted.length} members use it.`, { items: unknown.map((member) => maskEmail(member.user?.email)) }));
	} else {
		out.push(member2faRule.passed("high", `All ${accepted.length} members use it.`));
	}
	const admins = accepted.filter((member) => roleNames(member).some((name) => /super administrator/i.test(name)));
	const pending = members.value.filter((member) => member.status === "pending");
	const roleItems = accepted.map((member) => `${maskEmail(member.user?.email)}: ${roleNames(member).slice(0, 4).join(", ") || "no role listed"}`);
	if (admins.length > 2 || pending.length > 0) {
		const parts = [admins.length > 2 ? `${admins.length} Super Administrators` : null, pending.length > 0 ? `${pending.length} invitation${pending.length === 1 ? "" : "s"} not yet accepted` : null].filter(Boolean);
		out.push(
			superAdminsRule.failed("low", `${parts.join(" and ")}.`, {
				fix: ["In Cloudflare → Manage Account → Members, give people the narrowest role that does their job, and revoke invitations nobody will accept."],
				items: [...roleItems, ...pending.map((member) => `${maskEmail(member.user?.email)}: invited, not accepted`)],
			}),
		);
	} else {
		out.push(superAdminsRule.passed("low", `${admins.length} Super Administrator${admins.length === 1 ? "" : "s"}, no open invitations.`, { items: roleItems }));
	}
	return out;
}

const ALL_RESOURCES = /^com\.cloudflare\.api\.(account\.zone\.\*|account\.\*|user\.\*)$/;

/** Whether a token can change things across every zone or account, and how it is limited. */
export function tokenBreadth(token: ApiToken): { writes: string[]; everywhere: boolean; ipLimited: boolean; expires: boolean } {
	const writes = new Set<string>();
	let everywhere = false;
	for (const policy of token.policies ?? []) {
		if (policy.effect === "deny") continue;
		const groups = (policy.permission_groups ?? []).map((group) => group.name ?? "");
		const writing = groups.filter((name) => /\b(write|edit|admin)\b/i.test(name));
		for (const name of writing) writes.add(name);
		const resources = Object.keys(policy.resources ?? {});
		if (writing.length > 0 && resources.some((resource) => ALL_RESOURCES.test(resource) || resource.endsWith(".*"))) everywhere = true;
	}
	return { writes: [...writes], everywhere, ipLimited: (token.condition?.request_ip?.in?.length ?? 0) > 0, expires: typeof token.expires_on === "string" && token.expires_on !== "" };
}

/** What Cloudflare said about the token Porchlight audits with, and the token as its own list shows it. */
export interface AuditToken {
	status: string;
	expiresOn?: string;
	/** The token's entry in the list of tokens, with its permissions; null when the list does not hold it. */
	own: Read<ApiToken | null>;
	/** The permission that reads that list. */
	permission: string;
	/** The permissions Porchlight's own changes need, which a token kept for them may hold. */
	changePermissions: string[];
}

/**
 * The audit token itself: active, not about to expire, and unable to change anything. An audit only
 * reads, so a token that can write is a key to the account kept on this computer for no reason the
 * audit needs; the two write permissions Porchlight's approved changes use are said apart.
 */
export function auditTokenChecks(token: AuditToken, now: Date): CfCheck[] {
	const active = defineRule({ id: "audit-token-active", area: "account", title: "The audit token is active", why: "An audit with a token Cloudflare no longer accepts reads nothing." });
	const expiry = defineRule({
		id: "audit-token-expiry",
		area: "account",
		title: "The audit token has an end date, not too close",
		why: "A token with no end date works for whoever finds it for as long as nobody deletes it. One that ends within two weeks stops the audit then.",
	});
	const readOnly = defineRule({
		id: "audit-token-read-only",
		area: "account",
		title: "The audit token can only read",
		why: "The audit only reads. A token that can also change the account lets anyone who copies it from this computer change your zones, DNS or Workers.",
	});
	const out: CfCheck[] = [];
	out.push(token.status === "active" ? active.passed("high", "Cloudflare says it is active.") : active.failed("high", `Cloudflare says it is ${ruleText(token.status, 30) || "not active"}.`, { fix: [`Make a new token in ${PATHS.userTokens} and save it under Settings → Cloudflare.`] }));

	const ends = Date.parse(token.expiresOn ?? "");
	const renew = [`In ${PATHS.userTokens} (or ${PATHS.accountTokens} for an account token), roll the token or make a new one with an end date, and save it under Settings → Cloudflare.`];
	if (Number.isNaN(ends)) out.push(expiry.failed("low", "It never expires.", { fix: renew }));
	else {
		const days = Math.floor((ends - now.getTime()) / DAY);
		const date = new Date(ends).toISOString().slice(0, 10);
		if (days <= 3) out.push(expiry.failed("high", `It expires in ${Math.max(days, 0)} day${days === 1 ? "" : "s"}, on ${date}; the audit stops then.`, { fix: renew }));
		else if (days <= 14) out.push(expiry.failed("medium", `It expires in ${days} days, on ${date}; the audit stops then.`, { fix: renew }));
		else out.push(expiry.passed("medium", `It expires on ${date}.`));
	}

	if (!token.own.ok) out.push(readOnly.couldNot("high", token.own, token.permission));
	else if (token.own.value === null) out.push(readOnly.unknown("high", "The token was not in the list of tokens it can read, so its permissions are not known.", { permission: token.permission }));
	else {
		const writes = tokenBreadth(token.own.value).writes;
		const beyond = writes.filter((name) => !token.changePermissions.includes(name));
		const fix = [`In ${PATHS.userTokens}, make a new token with Read permissions only, save it under Settings → Cloudflare, and delete this one. Make Porchlight's approved changes with a second token, kept only while you make them, or make them in Cloudflare's dashboard.`];
		if (beyond.length > 0) out.push(readOnly.failed("critical", `It can change the account: ${beyond.slice(0, 6).join(", ")}${beyond.length > 6 ? ", …" : ""}.`, { fix }));
		else if (writes.length > 0) out.push(readOnly.failed("medium", `It holds ${writes.join(" and ")}, which only Porchlight's approved changes use; the audit itself needs none.`, { fix }));
		else out.push(readOnly.passed("high", "Every permission it holds is a read."));
	}
	return out;
}

export function tokenChecks(id: string, title: string, tokens: Read<ApiToken[]>, permission: string, path: string, now: Date, selfId?: string): CfCheck {
	const why = "An API token that can change every zone, with no address limit and no end date, is as good as your password to whoever finds it in a repository, a CI log or an old laptop. Unused tokens are risk with no benefit.";
	const rule = defineRule({ id, area: "account", title, why });
	if (!tokens.ok) return rule.couldNot("medium", tokens, permission);
	const items: string[] = [];
	let worst: Severity | null = null;
	const raise = (severity: Severity) => {
		const order: Severity[] = ["low", "medium", "high", "critical"];
		if (worst === null || order.indexOf(severity) > order.indexOf(worst)) worst = severity;
	};
	for (const token of tokens.value) {
		if (token.status && token.status !== "active") continue;
		const name = (token.name ?? "unnamed token").slice(0, 80);
		const self = selfId !== undefined && token.id === selfId ? " (the token Porchlight uses)" : "";
		const breadth = tokenBreadth(token);
		if (breadth.everywhere && breadth.writes.length > 0 && !breadth.ipLimited && !breadth.expires) {
			raise("medium");
			items.push(`${name}${self}: can change every zone or account (${breadth.writes.slice(0, 4).join(", ")}${breadth.writes.length > 4 ? ", …" : ""}) from any address, with no end date`);
		}
		const last = Date.parse(token.last_used_on ?? "");
		const issued = Date.parse(token.issued_on ?? "");
		const idleDays = Number.isNaN(last) ? (Number.isNaN(issued) ? null : Math.floor((now.getTime() - issued) / DAY)) : Math.floor((now.getTime() - last) / DAY);
		if (!self && idleDays !== null && idleDays > 180) {
			raise("low");
			items.push(`${name}: ${Number.isNaN(last) ? "never used" : "not used"} in ${idleDays} days`);
		}
	}
	const count = tokens.value.length;
	if (worst === null) return rule.passed("medium", `${count} token${count === 1 ? "" : "s"}, none with broad rights left open, none unused for six months.`);
	return rule.failed(worst, `${items.length} token${items.length === 1 ? " needs" : "s need"} attention.`, {
		fix: [`In ${path}, delete tokens nobody uses, and give the rest only the zones and permissions they need, a client IP address filter and an end date.`],
		items,
	});
}
