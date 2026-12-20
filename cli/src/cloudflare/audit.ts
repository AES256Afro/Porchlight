/**
 * Reads the owner's Cloudflare account through their token, then runs the built-in rules on what it
 * read. Every request goes to Cloudflare's API (`client.ts`) and only reads, apart from one kind of
 * network lookup: for a zone whose `_porchlight-challenge` record proves it in this audit
 * (`checkOwnership`, invariant 1), the names its CNAME records point at outside the account are
 * looked up over DNS, to find records left pointing at services that are gone.
 *
 * Of Workers it reads names, custom domains, routes and whether each answers on workers.dev: never a
 * Worker's code, settings, bindings or secrets.
 */
import { checkOwnership, resolveDoh } from "../investigate/ownership.ts";
import { accountPath, CfClient, isCloudflareId, MAX_PAGES, zonePath, type CfAnswer, type Sleep } from "./client.ts";
import {
	auditTokenChecks,
	dnsChecks,
	emailChecks,
	firewallChecks,
	maskEmail,
	memberChecks,
	ownershipCheck,
	PERMISSIONS,
	PATHS,
	ruleChecks,
	tlsChecks,
	tokenChecks,
	type AccountContext,
	type ApiToken,
	type BotSettings,
	type CertificatePack,
	type CustomCertificate,
	type DnsRecord,
	type LookupResult,
	type Member,
	type Read,
	type RulesetRule,
	type WorkerEntry,
	type WorkerScript,
	type WorkersData,
	type ZoneData,
	workerChecks,
} from "./rules.ts";
import { CF_AREAS, CF_PLANS, type CfAccountReport, type CfCheck, type CfPermissionState, type CfPlan, type CfProgress, type CfReport, type CfZoneReport } from "./types.ts";

/** The zone settings the rules read, each with its own request (the batch endpoint is deprecated). */
export const SETTING_IDS = ["ssl", "ssl_automatic_mode", "always_use_https", "min_tls_version", "tls_1_3", "security_header", "automatic_https_rewrites", "security_level", "browser_check", "tls_client_auth"] as const;
/** Zones audited in one run, so an account of thousands does not run for an hour. */
export const MAX_ZONES = 200;
/** Names one zone may have looked up over DNS. */
const MAX_LOOKUPS = 40;

/** What the audit asks the token for, in the words of Cloudflare's token page, and why. */
export const READ_PERMISSIONS: { name: string; scope: "Zone" | "Account" | "User"; purpose: string }[] = [
	{ name: PERMISSIONS.zone, scope: "Zone", purpose: "the list of your domains and their plans" },
	{ name: PERMISSIONS.settings, scope: "Zone", purpose: "SSL/TLS mode, HTTPS, TLS versions, HSTS, Under Attack mode, Browser Integrity Check" },
	{ name: PERMISSIONS.dns, scope: "Zone", purpose: "DNS records (CAA, SPF, DKIM, DMARC, proxied or not) and DNSSEC" },
	{ name: PERMISSIONS.ssl, scope: "Zone", purpose: "Universal SSL, certificates and their expiry, authenticated origin pulls" },
	{ name: PERMISSIONS.waf, scope: "Zone", purpose: "which WAF managed rulesets are deployed, and custom rules that skip protections" },
	{ name: PERMISSIONS.bots, scope: "Zone", purpose: "Bot Fight Mode, Super Bot Fight Mode, and the AI crawler block, AI Labyrinth and managed robots.txt" },
	{ name: PERMISSIONS.redirects, scope: "Zone", purpose: "redirect rules and where each sends visitors" },
	{ name: PERMISSIONS.workersRoutes, scope: "Zone", purpose: "which Worker each route in a zone runs" },
	{ name: PERMISSIONS.workersScripts, scope: "Account", purpose: "your Workers' names, custom domains and workers.dev addresses; never their code, settings or secrets" },
	{ name: PERMISSIONS.members, scope: "Account", purpose: "account members, their roles and two-factor authentication" },
	{ name: PERMISSIONS.accountTokens, scope: "Account", purpose: "account-owned API tokens and how broad they are" },
	{ name: PERMISSIONS.userTokens, scope: "User", purpose: "your own API tokens and how broad they are" },
];

/** Permissions that let Porchlight make a change, each only after you approve the exact request. Optional. */
export const WRITE_PERMISSIONS: { name: string; scope: "Zone"; purpose: string }[] = [
	{ name: "DNS Write", scope: "Zone", purpose: "add Porchlight's _porchlight-challenge ownership record, a DMARC record that only reports, and turn on DNSSEC" },
	{ name: "Zone Settings Write", scope: "Zone", purpose: "turn on Always Use HTTPS, TLS 1.3, Automatic HTTPS Rewrites, Browser Integrity Check and HSTS, set the minimum TLS version to 1.2, and set the encryption mode to Full (strict)" },
];

/**
 * A link that opens Cloudflare's "Create token" page with the read permissions already ticked. It is
 * built here from fixed keys, never from a request. Cloudflare drops keys it does not know without
 * saying so, so the page lists every permission in words as well.
 */
export const TOKEN_TEMPLATE_URL = `https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=${encodeURIComponent(
	JSON.stringify(["zone", "zone_settings", "dns", "ssl_and_certificates", "firewall_services", "account_settings", "account_api_tokens"].map((key) => ({ key, type: "read" }))),
)}&accountId=*&zoneId=all&name=${encodeURIComponent("Porchlight audit (read only)")}`;

export interface AuditOptions {
	token: string;
	fetchFn?: typeof fetch;
	/** Look up where CNAME records point, for zones whose ownership record proves them in this audit. */
	lookups: boolean;
	/** The token this computer keeps for each domain's ownership record (investigate-domains.json). */
	ownershipTokens: Record<string, string>;
	onProgress?: (progress: CfProgress) => void;
	now?: () => Date;
	maxZones?: number;
	/** Waits out Cloudflare's rate limit. Tests pass one that only records the wait. */
	sleep?: Sleep;
}

export class CloudflareAuditError extends Error {}

interface RawZone {
	id?: unknown;
	name?: unknown;
	status?: unknown;
	paused?: unknown;
	type?: unknown;
	plan?: { legacy_id?: unknown; name?: unknown };
	account?: { id?: unknown; name?: unknown };
}

const NAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/**
 * The shape each answer must have before a rule reads it. An answer of another shape was not
 * understood, and its checks say Could not check (invariant 5) instead of stopping the whole audit.
 */
type Shape = (value: unknown) => boolean;
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const optionalArray = (value: unknown, item: Shape = () => true) => value === undefined || value === null || (Array.isArray(value) && value.every(item));
const listOf = (item: Shape): Shape => (value) => Array.isArray(value) && value.every(item);
const optionalString = (value: unknown) => value === undefined || value === null || typeof value === "string";
/** Record types whose content a rule reads; another type may come without it. */
const READ_CONTENT = new Set(["A", "AAAA", "CNAME", "TXT", "MX", "CAA"]);
const SHAPES = {
	object: isObject,
	packs: listOf((pack) => isObject(pack) && optionalString(pack.type) && optionalString(pack.status) && optionalArray(pack.hosts, (host) => typeof host === "string") && optionalArray(pack.certificates, isObject)),
	customs: listOf((cert) => isObject(cert) && optionalString(cert.status) && optionalString(cert.expires_on) && optionalArray(cert.hosts, (host) => typeof host === "string")),
	records: listOf((record) => isObject(record) && typeof record.type === "string" && typeof record.name === "string" && (typeof record.content === "string" || !READ_CONTENT.has(record.type))),
	members: listOf((member) => isObject(member) && (member.user === undefined || isObject(member.user)) && optionalArray(member.roles, isObject) && optionalArray(member.policies, (policy) => isObject(policy) && optionalArray(policy.permission_groups, isObject))),
	workers: listOf(isObject),
	routes: listOf((route) => isObject(route) && optionalString(route.pattern) && optionalString(route.script)),
	tokens: listOf((token) => isObject(token) && optionalString(token.name) && optionalArray(token.policies, (policy) => isObject(policy) && optionalArray(policy.permission_groups, isObject))),
} satisfies Record<string, Shape>;

function planOf(zone: RawZone): CfPlan {
	const id = typeof zone.plan?.legacy_id === "string" ? zone.plan.legacy_id.toLowerCase() : "";
	if ((CF_PLANS as readonly string[]).includes(id)) return id as CfPlan;
	const name = typeof zone.plan?.name === "string" ? zone.plan.name.toLowerCase() : "";
	return CF_PLANS.find((plan) => name.startsWith(plan)) ?? "unknown";
}

export async function auditCloudflare(options: AuditOptions): Promise<CfReport> {
	const fetchFn = options.fetchFn ?? fetch;
	const now = options.now ?? (() => new Date());
	const client = new CfClient(options.token, fetchFn, undefined, options.sleep);
	const evidence = new Map<string, boolean>();
	const note = (permission: string, answer: CfAnswer<unknown>) => {
		if (answer.ok || answer.missing) evidence.set(permission, true);
		else if (answer.denied && !evidence.get(permission)) evidence.set(permission, false);
	};
	const read = <T>(permission: string, answer: CfAnswer<T>, shape: Shape, missingAs?: T): Read<T> => {
		note(permission, answer);
		if (answer.ok) {
			// Half a list is not the list: a check that passed on it would pass on what it never saw.
			if (answer.truncated) return { ok: false, denied: false, message: `the list is longer than the ${MAX_PAGES} pages Porchlight reads, so it was not read whole` };
			if (!shape(answer.result)) return { ok: false, denied: false, message: "its answer was not in the form Porchlight expects" };
			return { ok: true, value: answer.result };
		}
		if (answer.missing && missingAs !== undefined) return { ok: true, value: missingAs };
		return { ok: false, denied: answer.denied, message: answer.message };
	};

	const verified = await client.verify();
	if (!verified.ok) throw new CloudflareAuditError(verified.message ?? `Cloudflare says this token is ${verified.status ?? "not active"}`);

	const notCovered: string[] = [
		"The Global API Key and how members sign in (single sign-on, passkeys): Cloudflare's API does not show them.",
		"Rate limiting rules, Page Rules, configuration rules and what most custom rules do: of your own rules Porchlight reads skip rules and redirect rules.",
		"Workers' code, settings, bindings, Cron Triggers and secrets (only how each is reached), and Pages, R2, Zero Trust and Tunnel settings.",
		"Your origin servers themselves. Porchlight reads Cloudflare's settings; it does not connect to your sites.",
		"DNS at providers other than Cloudflare, and your registrar's settings (registrar lock, contact details).",
	];

	const zoneList = await client.list<RawZone>("/zones", {}, 50);
	note(PERMISSIONS.zone, zoneList);
	if (!zoneList.ok) notCovered.unshift(zoneList.denied ? `Every domain: this token may not list zones. Give it "${PERMISSIONS.zone}".` : `Every domain: Cloudflare did not list the zones (${zoneList.message}).`);
	if (zoneList.ok && zoneList.truncated) notCovered.unshift(`Zones beyond the first ${zoneList.result.length}: Cloudflare's list of zones is longer than the ${MAX_PAGES} pages Porchlight reads.`);
	const rawZones = (zoneList.ok ? zoneList.result : []).filter((zone) => isCloudflareId(zone.id) && typeof zone.name === "string" && NAME.test(zone.name.toLowerCase()));
	const limit = options.maxZones ?? MAX_ZONES;
	const audited = rawZones.slice(0, limit);
	if (rawZones.length > limit) notCovered.unshift(`${rawZones.length - limit} of your ${rawZones.length} zones: an audit covers the first ${limit}.`);

	const total = audited.length + 1;
	const datas: { raw: RawZone; data: ZoneData }[] = [];
	const routesByZone = new Map<string, Read<WorkerEntry[]>>();
	for (const [index, raw] of audited.entries()) {
		const id = raw.id as string;
		const name = (raw.name as string).toLowerCase();
		options.onProgress?.({ done: index, total, current: name });
		const settingReads = await Promise.all(SETTING_IDS.map((setting) => client.get<{ value?: unknown }>(zonePath(id, `/settings/${setting}`))));
		const [dnssec, universal, packs, customs, records, waf, bots, zoneAop, custom, redirects, routes] = await Promise.all([
			client.get<{ status?: string }>(zonePath(id, "/dnssec")),
			client.get<{ enabled?: boolean }>(zonePath(id, "/ssl/universal/settings")),
			client.get<CertificatePack[]>(zonePath(id, "/ssl/certificate_packs"), { status: "all" }),
			client.list<CustomCertificate>(zonePath(id, "/custom_certificates"), {}, 50),
			client.list<DnsRecord>(zonePath(id, "/dns_records"), {}, 100),
			client.get<{ rules?: RulesetRule[] }>(zonePath(id, "/rulesets/phases/http_request_firewall_managed/entrypoint")),
			client.get<BotSettings>(zonePath(id, "/bot_management")),
			client.get<{ enabled?: boolean }>(zonePath(id, "/origin_tls_client_auth/settings")),
			client.get<{ rules?: RulesetRule[] }>(zonePath(id, "/rulesets/phases/http_request_firewall_custom/entrypoint")),
			client.get<{ rules?: RulesetRule[] }>(zonePath(id, "/rulesets/phases/http_request_dynamic_redirect/entrypoint")),
			client.get<unknown>(zonePath(id, "/workers/routes")),
		]);
		const settings: ZoneData["settings"] = {};
		for (const [i, setting] of SETTING_IDS.entries()) {
			const answer = settingReads[i]!;
			// A setting the zone does not have yet (Automatic SSL/TLS before its roll-out) is simply not there.
			if (!answer.ok && answer.missing) {
				note(PERMISSIONS.settings, answer);
				continue;
			}
			const value = read(PERMISSIONS.settings, answer, isObject);
			settings[setting] = value.ok ? { ok: true, value: (value.value as { value?: unknown } | null)?.value } : value;
		}
		const wafRead = read(PERMISSIONS.waf, waf, SHAPES.object, { rules: [] });
		// A phase with no rules yet has no entry point: Cloudflare answers 404, which is an empty list.
		const entryRules = (permission: string, answer: CfAnswer<{ rules?: RulesetRule[] }>): Read<RulesetRule[]> => {
			const value = read(permission, answer, SHAPES.object, { rules: [] });
			if (!value.ok) return value;
			const rules = value.value.rules ?? [];
			return Array.isArray(rules) && rules.every(isObject) ? { ok: true, value: rules } : { ok: false, denied: false, message: "its answer was not in the form Porchlight expects" };
		};
		const routeRead = read(PERMISSIONS.workersRoutes, routes, SHAPES.routes);
		routesByZone.set(id, routeRead.ok ? { ok: true, value: (routeRead.value as { pattern?: unknown; script?: unknown }[]).map((route) => ({ where: cleanText(route.pattern, 200) || "a route with no pattern", worker: typeof route.script === "string" && route.script !== "" ? cleanText(route.script, 64) : null })) } : routeRead);
		datas.push({
			raw,
			data: {
				id,
				name,
				plan: planOf(raw),
				type: typeof raw.type === "string" ? raw.type : "full",
				settings,
				dnssec: read(PERMISSIONS.dns, dnssec, SHAPES.object),
				universalSsl: read(PERMISSIONS.ssl, universal, SHAPES.object),
				certificatePacks: read(PERMISSIONS.ssl, packs, SHAPES.packs),
				customCertificates: read(PERMISSIONS.ssl, customs, SHAPES.customs, []),
				records: withContent(read(PERMISSIONS.dns, records, SHAPES.records)),
				waf: wafRead.ok ? { ok: true, value: Array.isArray(wafRead.value.rules) ? wafRead.value.rules : [] } : wafRead,
				bots: read(PERMISSIONS.bots, bots, SHAPES.object),
				customRules: entryRules(PERMISSIONS.waf, custom),
				redirects: entryRules(PERMISSIONS.redirects, redirects),
				zoneAop: read(PERMISSIONS.ssl, zoneAop, SHAPES.object),
				ownershipToken: options.ownershipTokens[name] ?? null,
				lookups: { state: options.lookups ? "not-proven" : "off" },
			},
		});
	}

	const context: AccountContext = {
		zoneNames: new Set(rawZones.map((zone) => (zone.name as string).toLowerCase())),
		zoneRecords: new Map(datas.filter(({ data }) => data.records.ok).map(({ data }) => [data.name, new Set((data.records as { ok: true; value: DnsRecord[] }).value.map((record) => record.name.toLowerCase()))])),
		now: now(),
	};

	if (options.lookups) {
		for (const { data } of datas) data.lookups = await lookUpTargets(data, context, fetchFn);
	}

	const zones: CfZoneReport[] = datas.map(({ raw, data }) => ({
		id: data.id,
		name: data.name,
		plan: data.plan,
		planName: typeof raw.plan?.name === "string" ? raw.plan.name.slice(0, 60) : data.plan,
		status: typeof raw.status === "string" ? raw.status : "unknown",
		paused: raw.paused === true,
		accountId: isCloudflareId(raw.account?.id) ? raw.account.id : "",
		checks: sortChecks(guarded("zone", () => [...tlsChecks(data, context), ...dnsChecks(data, context), ...emailChecks(data), ...firewallChecks(data), ...ruleChecks(data), ownershipCheck(data)])),
	}));

	options.onProgress?.({ done: audited.length, total, current: "account members and API tokens" });
	const accountList = await client.list<{ id?: unknown; name?: unknown }>("/accounts", {}, 50);
	note(PERMISSIONS.members, accountList);
	// Without the list, only accounts that own an audited zone are known; the rest, and their members and
	// tokens, would vanish without a word (B69).
	if (!accountList.ok || accountList.truncated) {
		const why = !accountList.ok ? (accountList.denied ? `this token may not list accounts. Give it "${PERMISSIONS.members}".` : `Cloudflare did not list the accounts (${accountList.message}).`) : `Cloudflare's list of accounts is longer than the ${MAX_PAGES} pages Porchlight reads.`;
		notCovered.unshift(`Accounts that own none of the audited zones, with their members and API tokens: ${why}`);
	}
	const accountsSeen = new Map<string, string>();
	// Cloudflare names a personal account "<email>'s Account": the email is masked as a member's is (S35).
	const accountName = (name: unknown) => (typeof name === "string" ? name.slice(0, 100).replace(/[^\s@'"<>(),;:]+@[^\s@'"<>(),;:]+\.[a-z]{2,}/gi, (email) => maskEmail(email)) : "Account");
	if (accountList.ok) for (const account of accountList.result) if (isCloudflareId(account.id)) accountsSeen.set(account.id, accountName(account.name));
	for (const raw of rawZones) if (isCloudflareId(raw.account?.id) && !accountsSeen.has(raw.account.id)) accountsSeen.set(raw.account.id, accountName(raw.account.name));

	const accounts: CfAccountReport[] = [];
	/** The token lists read, to find the audit token's own entry. */
	const tokenLists: Read<ApiToken[]>[] = [];
	for (const [id, name] of accountsSeen) {
		const members = read(PERMISSIONS.members, await client.list<Member>(accountPath(id, "/members"), {}, 50), SHAPES.members);
		const tokens = read(PERMISSIONS.accountTokens, await client.list<ApiToken>(accountPath(id, "/tokens"), {}, 50), SHAPES.tokens);
		if (verified.kind === "account") tokenLists.push(tokens);
		const workers = await readWorkers(client, id, rawZones, audited, routesByZone, read);
		accounts.push({
			id,
			name,
			checks: sortChecks(
				guarded("account", () => [...memberChecks(members), tokenChecks("account-tokens", "Account API tokens", tokens, PERMISSIONS.accountTokens, PATHS.accountTokens, context.now, verified.id), ...workerChecks(workers)]),
			),
		});
	}
	const userChecks: CfCheck[] = [];
	if (verified.kind === "user") {
		const tokens = read(PERMISSIONS.userTokens, await client.list<ApiToken>("/user/tokens", {}, 50), SHAPES.tokens);
		tokenLists.push(tokens);
		userChecks.push(...guarded("account", () => [tokenChecks("user-tokens", "Your API tokens", tokens, PERMISSIONS.userTokens, PATHS.userTokens, context.now, verified.id)]));
	}
	// The audit token's own entry: found in a list that was read, or the first list's failure.
	const found = tokenLists.flatMap((list) => (list.ok ? list.value : [])).find((token) => verified.id !== undefined && token.id === verified.id);
	const unread = tokenLists.find((list) => !list.ok);
	const own: Read<ApiToken | null> = found ? { ok: true, value: found } : unread && !unread.ok ? unread : tokenLists.length === 0 ? { ok: false, denied: false, message: "no list of tokens was read" } : { ok: true, value: null };
	userChecks.unshift(
		...guarded("account", () =>
			auditTokenChecks(
				{
					status: verified.status ?? "active",
					...(verified.expiresOn ? { expiresOn: verified.expiresOn } : {}),
					own,
					permission: verified.kind === "user" ? PERMISSIONS.userTokens : PERMISSIONS.accountTokens,
					changePermissions: WRITE_PERMISSIONS.map((permission) => permission.name),
				},
				context.now,
			),
		),
	);
	options.onProgress?.({ done: total, total, current: "" });

	const permissions: CfPermissionState[] = READ_PERMISSIONS.filter((permission) => permission.scope !== "User" || verified.kind === "user").map((permission) => ({
		...permission,
		granted: evidence.has(permission.name) ? (evidence.get(permission.name) as boolean) : null,
	}));
	if (!options.lookups) notCovered.push("Where CNAME records outside your zones point: looking them up was turned off for this audit.");

	return {
		checkedAt: now().toISOString(),
		token: { status: verified.status ?? "active", kind: verified.kind, ...(verified.expiresOn ? { expiresOn: verified.expiresOn } : {}) },
		permissions,
		accounts,
		userChecks,
		zones,
		zonesSkipped: Math.max(0, rawZones.length - audited.length),
		notCovered,
		lookups: options.lookups,
	};
}

type ReadFn = <T>(permission: string, answer: CfAnswer<T>, shape: Shape, missingAs?: T) => Read<T>;

/** Text Cloudflare gives (a name, a pattern), as text: no control characters, cut short. */
function cleanText(value: unknown, max: number): string {
	return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim().slice(0, max) : "";
}

/** A Worker's name as Cloudflare allows it, and as Porchlight puts it in an address. */
const WORKER_NAME = /^[A-Za-z0-9_-]{1,64}$/;
/** Workers whose workers.dev setting is read, so a huge account still ends its audit. */
const MAX_WORKERS = 200;

/**
 * One account's Workers and every way in. Routes live in zones: they are known whole only when every
 * zone of the account was audited and its routes were read.
 */
async function readWorkers(client: CfClient, accountId: string, rawZones: RawZone[], audited: RawZone[], routesByZone: Map<string, Read<WorkerEntry[]>>, read: ReadFn): Promise<WorkersData> {
	const permissions = { scripts: PERMISSIONS.workersScripts, routes: PERMISSIONS.workersRoutes };
	const [scriptList, domainList, subdomain] = await Promise.all([
		client.get<unknown>(accountPath(accountId, "/workers/scripts")),
		client.get<unknown>(accountPath(accountId, "/workers/domains")),
		client.get<{ subdomain?: unknown }>(accountPath(accountId, "/workers/subdomain")),
	]);
	const scriptsRead = read(PERMISSIONS.workersScripts, scriptList, SHAPES.workers);
	let scripts: Read<WorkerScript[]>;
	if (!scriptsRead.ok) scripts = scriptsRead;
	else {
		const named = (scriptsRead.value as { id?: unknown }[]).map((script) => cleanText(script.id, 64)).filter((name) => name !== "");
		const out: WorkerScript[] = [];
		for (const [index, name] of named.entries()) {
			if (!WORKER_NAME.test(name)) out.push({ name, workersDev: { ok: false, denied: false, message: "its name is not one Porchlight puts in an address" } });
			else if (index >= MAX_WORKERS) out.push({ name, workersDev: { ok: false, denied: false, message: `only the first ${MAX_WORKERS} Workers are asked` } });
			else {
				const dev = read(PERMISSIONS.workersScripts, await client.get<{ enabled?: unknown }>(accountPath(accountId, `/workers/scripts/${name}/subdomain`)), SHAPES.object);
				out.push({ name, workersDev: !dev.ok ? dev : typeof dev.value.enabled === "boolean" ? { ok: true, value: dev.value.enabled } : { ok: false, denied: false, message: "its answer did not say" } });
			}
		}
		scripts = { ok: true, value: out };
	}
	const domainsRead = read(PERMISSIONS.workersScripts, domainList, SHAPES.workers);
	const domains: Read<WorkerEntry[]> = domainsRead.ok
		? { ok: true, value: (domainsRead.value as { hostname?: unknown; service?: unknown }[]).map((domain) => ({ where: cleanText(domain.hostname, 253) || "a domain with no name", worker: cleanText(domain.service, 64) || null })) }
		: domainsRead;
	// No workers.dev subdomain (404) means nothing answers there.
	const subRead = read(PERMISSIONS.workersScripts, subdomain, SHAPES.object, {});
	const sub: Read<string | null> = subRead.ok ? { ok: true, value: /^[a-z0-9-]{1,63}$/.test(String(subRead.value.subdomain ?? "")) ? String(subRead.value.subdomain) : null } : subRead;

	const zonesOfAccount = rawZones.filter((zone) => zone.account?.id === accountId);
	const auditedIds = new Set(audited.map((zone) => zone.id));
	const routeReads = zonesOfAccount.map((zone) => routesByZone.get(zone.id as string));
	const notRead = routeReads.find((value) => value !== undefined && !value.ok);
	const routes: Read<WorkerEntry[]> = zonesOfAccount.some((zone) => !auditedIds.has(zone.id))
		? { ok: false, denied: false, message: "not every zone of the account was audited, so its routes were not all read" }
		: notRead && !notRead.ok
			? notRead
			: { ok: true, value: routeReads.flatMap((value) => (value?.ok ? value.value : [])) };
	return { scripts, domains, routes, subdomain: sub, permissions };
}

/**
 * Looks up, over DNS, the names a zone's CNAME records point at outside the account. Only once the
 * zone's ownership record proves it in this audit (invariant 1); a lookup of that record that fails
 * proves nothing, and nothing else is looked up.
 */
async function lookUpTargets(zone: ZoneData, context: AccountContext, fetchFn: typeof fetch): Promise<LookupResult> {
	if (!zone.records.ok || !zone.ownershipToken) return { state: "not-proven" };
	let proven = false;
	try {
		proven = await checkOwnership(zone.name, zone.ownershipToken, fetchFn);
	} catch {
		proven = false;
	}
	if (!proven) return { state: "not-proven" };
	const targets = new Map<string, string[]>();
	for (const record of zone.records.value) {
		if (record.type !== "CNAME" || record.name.toLowerCase().includes("_domainkey")) continue;
		const target = record.content.toLowerCase().replace(/\.$/, "");
		if ([...context.zoneNames].some((name) => target === name || target.endsWith(`.${name}`))) continue;
		targets.set(target, [...(targets.get(target) ?? []), record.name]);
	}
	const missing: string[] = [];
	const failed: string[] = [];
	// A name that is not one Porchlight may look up (an underscore label, say) was not checked: it is
	// said, so the rule cannot pass on names it never saw (CF-B2).
	for (const [target, names] of targets) {
		if (NAME.test(target)) continue;
		targets.delete(target);
		failed.push(`${names.join(", ")} → ${target.slice(0, 120)}: not a name Porchlight looks up`);
	}
	let checked = 0;
	for (const [target, names] of [...targets].slice(0, MAX_LOOKUPS)) {
		checked++;
		try {
			const answer = await resolveDoh(target, "A", fetchFn);
			if (answer.status === 3) missing.push(`${names.join(", ")} → ${target} (no such name)`);
		} catch (err) {
			failed.push(`${target}: ${err instanceof Error ? err.message.slice(0, 120) : "lookup failed"}`);
		}
	}
	if (targets.size > MAX_LOOKUPS) failed.push(`${targets.size - MAX_LOOKUPS} more names were not looked up (the limit is ${MAX_LOOKUPS} a zone)`);
	return { state: "done", checked, missing, failed };
}

/** DNS records with content: a type no rule reads may come without it, and is then read as empty. */
function withContent(read: Read<DnsRecord[]>): Read<DnsRecord[]> {
	return read.ok ? { ok: true, value: read.value.map((record) => (typeof record.content === "string" ? record : { ...record, content: "" })) } : read;
}

/**
 * A last guard: should a rule still meet an answer it cannot read, the zone or account says so as
 * one check that could not run, instead of the whole audit stopping (CF-B7). Never a pass.
 */
function guarded(kind: "zone" | "account", checks: () => CfCheck[]): CfCheck[] {
	try {
		return checks();
	} catch {
		return [
			{
				id: `${kind}-unread`,
				area: kind === "zone" ? "tls" : "account",
				title: kind === "zone" ? "This domain's settings" : "This account's members and tokens",
				status: "unknown",
				severity: "high",
				detail: "Cloudflare answered in a form Porchlight did not understand, so these checks could not run. Audit again; if it stays, the answer has changed shape.",
				why: "A check that could not read its answer is never counted as passed.",
			},
		];
	}
}

const STATUS_ORDER = { failed: 0, unknown: 1, unavailable: 2, passed: 3 };
const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };

/** Problems first, worst first; then what could not be checked; then the rest, by area. */
export function sortChecks(checks: CfCheck[]): CfCheck[] {
	return [...checks].sort(
		(a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || CF_AREAS.indexOf(a.area) - CF_AREAS.indexOf(b.area),
	);
}

/** Every check of a report: zones, then accounts, then the user's. */
export function allChecks(report: CfReport): CfCheck[] {
	return [...report.zones.flatMap((zone) => zone.checks), ...report.accounts.flatMap((account) => account.checks), ...report.userChecks];
}

export function cfCounts(checks: CfCheck[]): { failed: number; unknown: number; passed: number; unavailable: number; bySeverity: Record<string, number> } {
	const bySeverity: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
	let failed = 0;
	let unknown = 0;
	let passed = 0;
	let unavailable = 0;
	for (const item of checks) {
		if (item.status === "failed") {
			failed++;
			bySeverity[item.severity] = (bySeverity[item.severity] ?? 0) + 1;
		} else if (item.status === "unknown") unknown++;
		else if (item.status === "passed") passed++;
		else unavailable++;
	}
	return { failed, unknown, passed, unavailable, bySeverity };
}
