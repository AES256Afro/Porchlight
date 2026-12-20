// Porchlight's interface as a public demo. The page is cli/ui as it ships, with a note and a script
// of the demo's own added (demo.css, demo.js); its questions are answered from what Porchlight's own
// server answered for made-up data (record.ts), or, where the answer depends on the page's filters,
// by Porchlight's own roadmap and export code.
//
// There are two recordings: Porchlight before anything is set up, and Porchlight with a made-up
// account, computer and model behind every page ("sample results"). A cookie the demo's script sets
// says which one a visitor is looking at, and a second one which of the sample projects is in use.
// Nothing can be scanned, changed or sent in either: every such request is refused with a word on
// where to get Porchlight. There is no session key, no secret and nothing kept on the server.
//
// /guide.html is the interactive demo: why use Porchlight, its pages as pictures with numbered parts,
// and tasks on a working copy of the page. Its files are in public/ (shoot-guide.mjs takes the pictures).
import {
	exportDomain,
	exportRepos,
	ExportError,
	parseFilter,
} from "../../cli/src/roadmap/export.ts";
import { buildRepoRoadmap } from "../../cli/src/roadmap/repos.ts";
import type { ScanReport } from "../../cli/src/repos/types.ts";
import type { ScanReport as MonitorReport } from "../../monitor/src/types.ts";
import recordedJson from "./recorded.json";
import sampleJson from "./recorded-sample.json";
import demoCss from "./demo.css?raw";
import demoJs from "./demo.js?raw";

interface Recorded {
	status: number;
	type: string;
	disposition?: string;
	body: string;
}

/** One recording, and what the Worker reads from it once. */
interface World {
	recorded: Record<string, Recorded>;
	/** The demo's own copy of the scan, for the roadmap and the exports worked out per filter. */
	report: ScanReport;
	/** The ids of the projects the recording has: the only ones a visitor can move between. */
	projects: string[];
}

function world(json: unknown): World {
	const recorded = json as Record<string, Recorded>;
	const listed = JSON.parse(recorded["/api/projects"]!.body) as { projects: { id: string }[] };
	return {
		recorded,
		report: JSON.parse(recorded.report!.body) as ScanReport,
		projects: listed.projects.map((project) => project.id),
	};
}

const EMPTY = world(recordedJson);
const SAMPLE = world(sampleJson);

/** The cookies demo.js and this Worker set: which recording, and which sample project is in use. */
const WORLD_COOKIE = "porchlight_demo_world";
const PROJECT_COOKIE = "porchlight_demo_project";

function cookie(request: Request, name: string): string | null {
	for (const part of (request.headers.get("cookie") ?? "").split(";")) {
		const at = part.indexOf("=");
		if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
	}
	return null;
}

const REPOSITORY = "https://github.com/AES256Afro/Porchlight";
/** The index of the owner's demos. */
const ALL_DEMOS = "https://getnerp.com/";
const REFUSED = `This is a demo with made-up data, so nothing here can be scanned, changed or sent. To use Porchlight on your own code, get it from ${REPOSITORY}.`;

/** The interface's files, as they ship. */
const files = import.meta.glob(
	["../../cli/ui/*.js", "../../cli/ui/*.css", "../../cli/ui/*.svg", "../../cli/ui/index.html"],
	{ query: "?raw", import: "default", eager: true },
) as Record<string, string>;
const asset = (name: string) => files[`../../cli/ui/${name}`];

const TYPES: Record<string, string> = {
	js: "text/javascript; charset=utf-8",
	css: "text/css; charset=utf-8",
	svg: "image/svg+xml",
	html: "text/html; charset=utf-8",
};

/** The same headers Porchlight's own server sends: the page loads nothing from anywhere else. */
const SECURITY_HEADERS = {
	"content-security-policy":
		"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
	"x-content-type-options": "nosniff",
	"x-frame-options": "DENY",
	"referrer-policy": "no-referrer",
	"cross-origin-resource-policy": "same-origin",
	// no-transform: the zone's own additions (an analytics beacon, script detection) stay out, as the
	// policy above would refuse them anyway.
	"cache-control": "no-store, no-transform",
};

/**
 * The note on every page: what this is, where the real thing is, and the way back to the other
 * demos. Static, in the page's own markup; demo.js adds the switch between the two recordings to it.
 */
const NOTE = `<aside class="demo-note" id="demo-note" aria-label="About this demo"><p><strong>Demo</strong> with made-up repositories and domains. Porchlight runs on your own computer.</p><p class="demo-links"><a href="/guide.html">Interactive demo</a> <a href="${REPOSITORY}" rel="noopener noreferrer">Get it on GitHub</a> <a href="${ALL_DEMOS}" rel="noopener noreferrer">All demos</a></p></aside>`;
const page = asset("index.html")!
	.replace(
		"</head>",
		`\t<link rel="stylesheet" href="/demo.css" />\n\t\t<script type="module" src="/demo.js"></script>\n\t</head>`,
	)
	.replace("</body>", `\t${NOTE}\n\t</body>`);

/**
 * What the real server would ask another computer for (GitHub's list of repositories, the search for
 * a model to download) or look for on this one (a folder for a project): refused like a change.
 */
const LOOKUPS = new Set(["/api/github/repos", "/api/model/local/search", "/api/projects/preview"]);

interface Env {
	/** public/: the interactive demo (guide.html and guide/), the only files not built from cli/ui. */
	ASSETS: { fetch(request: Request): Promise<Response> };
}

/**
 * A file of the interactive demo, with the same headers as the rest of the demo. Its pictures do not
 * change between deploys of one version, so it may be cached for a while, unlike the recordings.
 */
async function guideFile(request: Request, env: Env): Promise<Response> {
	const file = await env.ASSETS.fetch(request);
	if (!file.ok) return json({ error: "Not found" }, 404);
	const headers = new Headers(file.headers);
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
	headers.set("cache-control", "public, max-age=600, no-transform");
	return new Response(file.body, { status: file.status, headers });
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname === "/healthz") return text("ok\n", "text/plain; charset=utf-8");
		const shown = cookie(request, WORLD_COOKIE) === "sample" ? SAMPLE : EMPTY;
		if (!url.pathname.startsWith("/api/")) {
			if (request.method !== "GET" && request.method !== "HEAD")
				return json({ error: "Method not allowed" }, 405);
			if (url.pathname === "/") return text(page, TYPES.html!);
			if (url.pathname === "/guide.html" || url.pathname.startsWith("/guide/"))
				return guideFile(request, env);
			if (url.pathname === "/demo.css") return text(demoCss, TYPES.css!);
			if (url.pathname === "/demo.js") return text(demoJs, TYPES.js!);
			// What each sample project's folder holds, for demo.js to show: the product's page does not list it.
			if (url.pathname === "/demo-projects.json")
				return json(JSON.parse(shown.recorded.projects?.body ?? "{}"));
			const name = url.pathname.slice(1);
			const body = /^[\w-]+\.(js|css|svg)$/.test(name) ? asset(name) : undefined;
			return body === undefined
				? json({ error: "Not found" }, 404)
				: text(body, TYPES[name.split(".").at(-1)!]!);
		}
		try {
			return request.method === "GET"
				? answer(shown, request, url)
				: await change(shown, request, url);
		} catch (err) {
			if (err instanceof ExportError) return json({ error: err.message }, 400);
			// A malformed percent-escape in the address is the asker's mistake: 400 with the demo's
			// own headers, never a 500 from Cloudflare's error page without them.
			if (err instanceof URIError) return json({ error: "The address is malformed." }, 400);
			throw err;
		}
	},
} satisfies ExportedHandler<Env>;

/**
 * The recorded state or project list with the project in use put in: the visitor's choice among the
 * recording's own projects, else the one the recording ended on.
 */
function withProject(
	shown: World,
	request: Request,
	path: "/api/projects" | "/api/state",
): unknown {
	const state = JSON.parse(shown.recorded[path]!.body) as Record<string, unknown>;
	const projects = (path === "/api/state" ? state.projects : state) as { current: string | null };
	const chosen = cookie(request, PROJECT_COOKIE);
	if (chosen === "none") projects.current = null;
	else if (chosen !== null && shown.projects.includes(chosen)) projects.current = chosen;
	return state;
}

/** A question the page asks. */
function answer(shown: World, request: Request, url: URL): Response {
	const { recorded, report } = shown;
	const path = url.pathname;
	const query = url.searchParams;
	const filter = () =>
		parseFilter({
			severity: query.get("severity"),
			kind: query.get("kind"),
			match: query.get("q"),
			repo: query.get("repo"),
		});

	if (path === "/api/repos/roadmap") return json({ roadmap: buildRepoRoadmap(report, filter()) });
	if (path === "/api/repos/export") {
		const file = exportRepos(
			report,
			{ content: query.get("content") ?? undefined, format: query.get("format") ?? undefined },
			filter(),
		);
		return download(file.body, file.contentType, file.filename);
	}
	if (path === "/api/repos/sbom")
		return download(
			JSON.stringify(sbom(report), null, "\t"),
			"application/vnd.cyclonedx+json",
			`porchlight-sbom-${report.scannedAt.slice(0, 10)}.cdx.json`,
		);
	// Whatever folder or depth is asked about, the demo has the one folder of eight repositories.
	if (path === "/api/repos/preview")
		return replay(recorded[Object.keys(recorded).find((key) => key.startsWith(path))!]!);
	// The Activity page asks again and again for the lines after the last one it has.
	if (path === "/api/activity") {
		const all = JSON.parse(recorded["/api/activity?after=0"]!.body) as {
			lines: { n: number }[];
			last: number;
		};
		const after = Number(query.get("after") ?? 0);
		return json({ lines: all.lines.filter((line) => line.n > after), last: all.last });
	}
	if (path === "/api/state" || path === "/api/projects")
		return json(withProject(shown, request, path));
	const domainExport = /^\/api\/domains\/([^/]+)\/export$/.exec(path);
	if (domainExport) {
		const kept = recorded[`/api/domains/${decodeURIComponent(domainExport[1]!)}`];
		const domainReport = kept
			? (JSON.parse(kept.body) as { report?: MonitorReport | null }).report
			: null;
		if (!domainReport)
			return json(
				{ error: "This domain has not been scanned yet, so there is nothing to export." },
				404,
			);
		const file = exportDomain(domainReport, {
			content: query.get("content") ?? undefined,
			format: query.get("format") ?? undefined,
		});
		return download(file.body, file.contentType, file.filename);
	}
	// One discussion, one investigation or one format of an export is recorded under its whole
	// address; everything else under its path alone, whatever the page adds to it. Only the page's
	// own questions are answered this way, never the recording's two other entries.
	const kept = path.startsWith("/api/")
		? (recorded[`${path}${url.search}`] ?? recorded[path])
		: undefined;
	if (kept) return replay(kept);
	if (LOOKUPS.has(path)) return json({ error: REFUSED }, 403);
	const hosts = /^\/api\/domains\/([^/]+)\/hosts$/.exec(path);
	if (hosts && recorded[`/api/domains/${decodeURIComponent(hosts[1]!)}`])
		return json({ error: `${decodeURIComponent(hosts[1]!)} has not been scanned yet` }, 404);
	if (path.startsWith("/api/domains/")) return json({ error: "Domain is not registered" }, 404);
	return json({ error: "This part of Porchlight is not in the demo." }, 404);
}

/**
 * Something the page asks to change or start. Only where the page is remembered, how it looks and
 * which of the recording's projects is in use are accepted. The first two are kept nowhere; the
 * project is kept in the visitor's own cookie.
 */
async function change(shown: World, request: Request, url: URL): Promise<Response> {
	const { recorded } = shown;
	if (request.method === "POST" && url.pathname === "/api/view") {
		const body = (await request.json().catch(() => ({}))) as { view?: unknown };
		return json({ view: typeof body.view === "string" ? body.view : "#/overview" });
	}
	if (request.method === "POST" && url.pathname === "/api/settings") {
		const state = JSON.parse(recorded["/api/state"]!.body) as {
			appearance: string;
			answers: string;
		};
		const body = (await request.json().catch(() => ({}))) as {
			appearance?: unknown;
			answers?: unknown;
		};
		return json({
			appearance: typeof body.appearance === "string" ? body.appearance : state.appearance,
			answers: typeof body.answers === "string" ? body.answers : state.answers,
		});
	}
	if (request.method === "POST" && url.pathname === "/api/projects/use") {
		const body = (await request.json().catch(() => ({}))) as { id?: unknown };
		const id = body.id ?? null;
		// Only a project the recording has, or none: nothing a visitor types is kept or sent back.
		if (id !== null && !(typeof id === "string" && shown.projects.includes(id)))
			return json({ error: "Choose a project" }, 400);
		const state = JSON.parse(recorded["/api/projects"]!.body) as { current: string | null };
		state.current = id as string | null;
		const response = json(state);
		// A session cookie, like the one that chooses the recording: gone when the browser is closed.
		response.headers.set(
			"set-cookie",
			`${PROJECT_COOKIE}=${id ?? "none"}; Path=/; Secure; SameSite=Lax`,
		);
		return response;
	}
	return json({ error: REFUSED }, 403);
}

/** What kind of package each lockfile of the demo scan lists, for the SBOM's package addresses. */
const PACKAGE_TYPES: Record<string, string> = {
	"requirements.txt": "pypi",
	"poetry.lock": "pypi",
	"go.mod": "golang",
	"Cargo.lock": "cargo",
	"Gemfile.lock": "gem",
};

/** The vulnerable packages of the demo scan as a small CycloneDX file, as the real one would list them among the rest. */
function sbom(report: ScanReport) {
	const repos = report.repos.map((repo) => {
		const name = repo.path.split("/").at(-1)!;
		const packages = new Map<
			string,
			{ "bom-ref": string; type: "library"; name: string; version: string; purl: string }
		>();
		for (const finding of repo.findings) {
			if (finding.kind !== "vulnerability") continue;
			const at = finding.detail.lastIndexOf("@");
			const [pkg, version] = [finding.detail.slice(0, at), finding.detail.slice(at + 1)];
			const purl = `pkg:${PACKAGE_TYPES[finding.location.split("/").at(-1)!] ?? "npm"}/${pkg}@${version}`;
			packages.set(purl, {
				"bom-ref": `${name}:${purl}`,
				type: "library",
				name: pkg,
				version,
				purl,
			});
		}
		return {
			type: "application",
			"bom-ref": `repository:${name}`,
			name,
			components: [...packages.values()],
		};
	});
	return {
		bomFormat: "CycloneDX",
		specVersion: "1.5",
		version: 1,
		metadata: {
			timestamp: report.scannedAt,
			tools: { components: [{ type: "application", name: "porchlight (demo)" }] },
			component: { type: "application", "bom-ref": "porchlight:root", name: "projects" },
		},
		components: repos,
	};
}

function replay(answer: Recorded): Response {
	return new Response(answer.body, {
		status: answer.status,
		headers: {
			...SECURITY_HEADERS,
			"content-type": answer.type,
			...(answer.disposition ? { "content-disposition": answer.disposition } : {}),
		},
	});
}

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { ...SECURITY_HEADERS, "content-type": "application/json; charset=utf-8" },
	});
}

function text(body: string, type: string): Response {
	return new Response(body, { headers: { ...SECURITY_HEADERS, "content-type": type } });
}

function download(body: string, type: string, filename: string): Response {
	return new Response(body, {
		headers: {
			...SECURITY_HEADERS,
			"content-type": type,
			"content-disposition": `attachment; filename="${filename}"`,
		},
	});
}
