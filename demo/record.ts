// Records what Porchlight's own server answers for the demo data, for the demo Worker to serve.
// Run from the repository root: node demo/record.ts
//
// Two recordings, each of a server run here, on this computer, against made-up data: a scan of eight
// repositories that exist only as folders in a temporary directory, and the stand-in monitor in place
// of the network.
//   - src/recorded.json: Porchlight before anything else is set up. No model, token or project.
//   - src/recorded-sample.json: everything set up, from the made-up account, computer, model and
//     network in sample-world.ts. The recorder works the server the way an owner would (adds three
//     projects, audits, checks the computer, runs two investigations and answers their approvals,
//     asks the model), then records what the page reads.
// Every local path in an answer is replaced with /home/demo/…, and a recording is refused if a path,
// this computer's user name or one of the made-up tokens is left in it.
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { assistantConfig } from "../cli/src/assist/ollama.ts";
import { monitorConfig } from "../cli/src/monitor/client.ts";
import { History } from "../cli/src/repos/history.ts";
import { startUiServer, type UiOptions, type UiServer } from "../cli/src/ui/server.ts";
import { demoReport, earlierReport, REPOSITORIES } from "./make-demo-report.mjs";
import * as answers from "./sample-answers.ts";
import { MODEL, MONITOR_URL, PROVEN_DOMAIN, sampleWorld } from "./sample-world.ts";
import { resetStandIn, STAND_IN_TOKEN, standInFetch } from "./stand-in-monitor.mjs";

// A project's log and its file names carry the time of day in the computer's own time zone, which
// would say where the recording was made.
process.env.TZ = "UTC";

const DEMO_ROOT = "/home/demo/projects";
const DEMO_STATE = "/home/demo/.porchlight";
/** The stand-in monitor's domains: those it has scanned, and those still waiting for their ownership record. */
const SCANNED = [
	"example.test",
	"shop-with-a-rather-long-name.example",
	"clean.example",
	"certs.example.com",
	"campaign.example.net",
];
const WAITING = ["new.example", "staging.example.org"];

interface Recorded {
	status: number;
	type: string;
	disposition?: string;
	body: string;
}
// oxlint-disable-next-line typescript/no-explicit-any -- the recorder reads the server's answers as they come
type Answer = Recorded & { json: any };

function send(server: UiServer, method: string, path: string, body?: unknown): Promise<Answer> {
	const payload = body === undefined ? undefined : JSON.stringify(body);
	return new Promise((resolve, reject) => {
		const req = request(
			{
				host: "127.0.0.1",
				port: server.port,
				method,
				path,
				headers: {
					"x-porchlight-session": server.sessionKey,
					...(payload ? { "content-type": "application/json" } : {}),
				},
			},
			(res) => {
				let text = "";
				res.setEncoding("utf8");
				res.on("data", (chunk) => (text += chunk));
				res.on("end", () => {
					let json;
					try {
						json = JSON.parse(text);
					} catch {
						json = undefined;
					}
					resolve({
						status: res.statusCode ?? 0,
						type: String(res.headers["content-type"] ?? ""),
						...(res.headers["content-disposition"]
							? { disposition: String(res.headers["content-disposition"]) }
							: {}),
						body: text,
						json,
					});
				});
			},
		);
		req.on("error", reject);
		req.end(payload);
	});
}

/** A change the recorder makes while setting the second world up. One the server refuses stops the recording. */
async function post(server: UiServer, path: string, body: unknown = {}): Promise<Answer> {
	const answer = await send(server, "POST", path, body);
	if (answer.status >= 400)
		throw new Error(`POST ${path} was refused (${answer.status}): ${answer.body.slice(0, 300)}`);
	return answer;
}

async function until(
	read: () => Promise<Answer>,
	done: (answer: Answer) => boolean,
	what: string,
): Promise<Answer> {
	for (let attempt = 0; attempt < 1200; attempt++) {
		const answer = await read();
		if (done(answer)) return answer;
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
	throw new Error(`Timed out waiting for ${what}`);
}

/** What the page reads on every page, whatever is set up. */
function commonPaths(root: string): string[] {
	return [
		"/api/state",
		"/api/repos/report",
		"/api/repos/history",
		"/api/repos/scan",
		`/api/repos/preview?root=${encodeURIComponent(root)}&depth=3`,
		"/api/busy",
		"/api/activity?after=0",
		"/api/analysis",
		"/api/analysis/judgements",
		"/api/model",
		"/api/model/local",
		"/api/github",
		"/api/access",
		"/api/projects",
		"/api/cloudflare",
		"/api/cloudflare/token",
		"/api/investigate",
		"/api/discussions",
		"/api/host",
		// What the page has read since 0.10.0: due dates, first-seen dates, notes matching nothing, the
		// roadmap, connections, attention, the egress log, the OSV database and the model per task.
		"/api/attention",
		"/api/connections",
		"/api/egress",
		"/api/findings/due-policy",
		"/api/findings/orphans",
		"/api/findings/seen",
		"/api/model-tasks",
		"/api/repos/osv-database",
		"/api/repos/roadmap",
		// A mural already written for an export is asked for before one is started.
		"/api/repos/mural",
		// Since 0.11.0: the GitHub settings audit's state.
		"/api/github/audit",
		"/api/domains",
		// The scope file, and each domain with its history and the names its latest scan holds.
		"/api/domains/scope",
		...SCANNED.flatMap((domain) => [
			`/api/domains/${domain}`,
			`/api/domains/${domain}/history`,
			`/api/domains/${domain}/hosts`,
		]),
		...WAITING.flatMap((domain) => [`/api/domains/${domain}`, `/api/domains/${domain}/history`]),
	];
}

/** The same server, on the same made-up scan, for either recording. */
async function withServer<T>(
	work: string,
	options: (state: string) => Partial<UiOptions>,
	use: (server: UiServer, folders: { root: string; state: string }) => Promise<T>,
): Promise<T> {
	const root = join(work, "projects");
	const state = join(work, "state");
	for (const name of REPOSITORIES) await mkdir(join(root, name, ".git"), { recursive: true });
	await mkdir(state, { recursive: true, mode: 0o700 });
	const report = demoReport(root);
	await writeFile(join(state, "repo-scan.json"), JSON.stringify(report));
	const history = new History(state);
	await history.add(earlierReport(root));
	await history.add(report);
	resetStandIn();
	const server = await startUiServer({
		port: 0,
		reportPath: join(state, "repo-scan.json"),
		defaultRoot: root,
		monitor: monitorConfig({
			PORCHLIGHT_MONITOR_URL: MONITOR_URL,
			PORCHLIGHT_ADMIN_TOKEN: STAND_IN_TOKEN,
		}),
		assistant: null,
		assistantUnset: true,
		github: { dir: join(state, "github") },
		fetchFn: standInFetch as typeof fetch,
		tailnetAddress: () => null,
		accessPort: 0,
		...options(state),
	});
	try {
		return await use(server, { root, state });
	} finally {
		await server.close();
	}
}

async function record(server: UiServer, paths: string[]): Promise<Record<string, Recorded>> {
	const recorded: Record<string, Recorded> = {};
	for (const path of paths) {
		const { json: _json, ...answer } = await send(server, "GET", path);
		recorded[path] = answer;
	}
	return recorded;
}

/** The recording as text with this computer's paths replaced, refused if anything of this computer is left. */
function scrubbed(
	recorded: Record<string, Recorded>,
	places: [local: string, shown: string][],
	never: string[],
): string {
	let text = JSON.stringify(recorded);
	for (const [local, shown] of places) {
		text = text
			.split(local)
			.join(shown)
			.split(JSON.stringify(local).slice(1, -1))
			.join(shown)
			.split(encodeURIComponent(local))
			.join(encodeURIComponent(shown));
	}
	// A Windows path, escaped once or more inside JSON, counts too: the places above are written for macOS and Linux.
	const leaks = text.match(/\/(?:Users|private|var\/folders|tmp)\/[^"\\\s]*|\b[A-Za-z]:(?:\\\\)+(?:Users|Windows|ProgramData)\b[^"\s]{0,40}/g);
	if (leaks)
		throw new Error(
			`A local path is left in the recording: ${[...new Set(leaks)].slice(0, 3).join(", ")}`,
		);
	for (const word of [process.env.USER, process.env.LOGNAME, process.env.USERNAME, userInfo().username].filter(
		(value): value is string => typeof value === "string" && value.length > 2,
	)) {
		if (text.includes(word)) throw new Error("The recording names this computer's user");
	}
	// Made-up as they are, a token given to the server must never come back out of it.
	for (const value of never) {
		if (text.includes(value))
			throw new Error("The recording holds one of the tokens the server was given");
	}
	return text;
}

async function save(name: string, text: string): Promise<void> {
	const out = new URL(`./src/${name}`, import.meta.url);
	const parsed = JSON.parse(text) as Record<string, Recorded>;
	await writeFile(out, `${JSON.stringify(parsed, null, "\t")}\n`);
	console.log(
		`Recorded ${Object.keys(parsed).length} answers to ${out.pathname.split("/").slice(-3).join("/")}`,
	);
	for (const [path, answer] of Object.entries(parsed))
		if (answer.status >= 400) console.log(`  ${answer.status} ${path}`);
}

/** What Porchlight wrote in a project's own folder: each file's name, and the log's lines. */
async function projectFiles(folder: string): Promise<{ part: string; files: string[] }[]> {
	const own = join(folder, "Porchlight");
	const parts: { part: string; files: string[] }[] = [];
	for (const part of ["Exports", "Discussions", "Log"]) {
		parts.push({
			part,
			files: (await readdir(join(own, part)).catch(() => [] as string[])).sort(),
		});
	}
	return parts;
}

// ---------------------------------------------------------------------------------------------
// The first recording: nothing set up.

const work = await realpath(await mkdtemp(join(tmpdir(), "porchlight-demo-")));
try {
	const emptyWork = join(work, "empty");
	const empty = await withServer(
		emptyWork,
		() => ({}),
		async (server, { root, state }) => {
			const recorded = await record(server, commonPaths(root));
			// The demo's own copy of the stored report, for the roadmap and exports the Worker works out per filter.
			recorded["report"] = {
				status: 200,
				type: "application/json",
				body: JSON.stringify(demoReport(root)),
			};
			return scrubbed(
				recorded,
				[
					[root, DEMO_ROOT],
					[state, DEMO_STATE],
					[emptyWork, "/home/demo"],
				],
				[STAND_IN_TOKEN],
			);
		},
	);

	// -----------------------------------------------------------------------------------------
	// The second recording: everything set up, from made-up data.

	const sampleWork = join(work, "sample");
	const computer = join(sampleWork, "computer");
	const home = join(sampleWork, "home");
	const world = await sampleWorld({ computer, home }, new Date());
	const sample = await withServer(
		sampleWork,
		(state) => ({
			assistant: assistantConfig({
				PORCHLIGHT_LLM_URL: MODEL.url,
				PORCHLIGHT_LLM_MODEL: MODEL.name,
			}),
			assistantUnset: false,
			github: { dir: join(state, "github"), token: world.githubToken },
			cloudflareToken: world.cloudflareToken,
			fetchFn: world.fetchFn,
			investigateNet: world.net,
			hostCheck: world.hostCheck,
		}),
		async (server, { root, state }) => {
			const report = demoReport(root);
			// A little source in three repositories, so the deeper analysis has something to find and say:
			// a package the code imports, one only a test imports, and many that nothing imports.
			const source: Record<string, Record<string, string>> = {
				shop: {
					"package.json": JSON.stringify({
						name: "shop",
						dependencies: { lodash: "4.17.20", next: "15.2.6", axios: "1.6.0" },
						devDependencies: { leftpad: "1.0.0" },
					}),
					"src/cart.js":
						'import _ from "lodash";\nimport axios from "axios";\n\nexport const total = (lines) => _.sumBy(lines, "price");\n',
				},
				"marketing-site": {
					"package.json": JSON.stringify({
						name: "marketing-site",
						dependencies: { next: "15.2.6" },
						devDependencies: { express: "4.18.2" },
					}),
					"pages/index.js":
						'import Link from "next/link";\n\nexport default function Home() {\n\treturn null;\n}\n',
					"tests/preview-server.test.js": 'const express = require("express");\n',
				},
				infra: {
					"package.json": JSON.stringify({ name: "infra", dependencies: { express: "4.18.2" } }),
					"tools/status/server.js":
						'const express = require("express");\n\nexpress().listen(8080);\n',
				},
			};
			for (const [repo, files] of Object.entries(source)) {
				for (const [path, content] of Object.entries(files)) {
					await mkdir(dirname(join(root, repo, path)), { recursive: true });
					await writeFile(join(root, repo, path), content);
				}
			}

			// Three projects. Each is in use while a different part of the work is done, so each one's
			// folder ends up holding different files and a different log.
			const projects: { id: string; name: string; folder: string }[] = [];
			await mkdir(join(sampleWork, "audits"));
			for (const name of ["acme-audit", "shop-relaunch", "quarterly-review"]) {
				const folder = join(sampleWork, "audits", name);
				const added = await post(server, "/api/projects", { name, folder });
				projects.push({ id: added.json.added, name, folder });
			}
			const use = (name: string) =>
				post(server, "/api/projects/use", {
					id: projects.find((project) => project.name === name)!.id,
				});

			// --- acme-audit: the investigations of the proven domain.
			await use("acme-audit");
			await post(server, "/api/investigate/domains", { domain: PROVEN_DOMAIN });
			const verified = await post(server, "/api/investigate/verify", { domain: PROVEN_DOMAIN });
			if (verified.json.verified !== true)
				throw new Error("The sample domain's ownership record was not found");

			const investigation = () => send(server, "GET", "/api/investigate");
			// The owner's answers to the first run, by what is asked: all approved but the last connection.
			world.say(...answers.surfaceRun());
			const first = await post(server, "/api/investigate/start", {
				domain: PROVEN_DOMAIN,
				goal: answers.SURFACE_GOAL,
				maxTurns: 12,
			});
			const answered = new Set<string>();
			for (;;) {
				const state = await until(
					investigation,
					(reply) =>
						reply.json.active === null ||
						(reply.json.active.pending !== undefined &&
							!answered.has(reply.json.active.pending.stepId)),
					"the investigation",
				);
				if (state.json.active === null) break;
				const pending = state.json.active.pending;
				answered.add(pending.stepId);
				await post(server, "/api/investigate/approve", {
					run: first.json.run.id,
					step: pending.stepId,
					approve: !pending.description.endsWith(":3306"),
				});
			}
			const firstRun = (await send(server, "GET", `/api/investigate/run?id=${first.json.run.id}`))
				.json.run;
			const outcomes = firstRun.steps.map((step: { outcome: string }) => step.outcome).join(" ");
			// The run the page shows is the one written here: lookups, approved requests, one refused, one denied, then the report.
			if (
				firstRun.status !== "done" ||
				outcomes !== "ran ran ran ran ran ran ran refused denied no action" ||
				firstRun.findings.length !== 4 ||
				firstRun.discarded !== 1
			)
				throw new Error(
					`The first investigation did not go as scripted: ${firstRun.status}, ${outcomes}, ${firstRun.findings.length} findings`,
				);
			const finding = (title: RegExp) =>
				firstRun.findings.find((item: { title: string }) => title.test(item.title)).id;
			await post(server, "/api/investigate/finding", {
				run: firstRun.id,
				finding: finding(/staging/),
				status: "accepted",
			});
			await post(server, "/api/investigate/finding", {
				run: firstRun.id,
				finding: finding(/server software/),
				status: "dismissed",
			});
			await post(server, `/api/investigate/export?id=${firstRun.id}&format=md`);

			world.say(...answers.mailRun());
			const second = await post(server, "/api/investigate/start", {
				domain: PROVEN_DOMAIN,
				goal: answers.MAIL_GOAL,
				maxTurns: 10,
				approveAll: true,
			});
			await until(investigation, (reply) => reply.json.active === null, "the second investigation");
			const secondRun = (await send(server, "GET", `/api/investigate/run?id=${second.json.run.id}`))
				.json.run;
			if (secondRun.status !== "done" || secondRun.findings.length !== 3)
				throw new Error(`The second investigation did not go as scripted: ${secondRun.status}`);

			// --- shop-relaunch: the scan, with the model's answers and the owner's notes.
			await use("shop-relaunch");
			const critical = report.repos
				.find((repo: { path: string }) => repo.path.endsWith("/infra"))
				.findings.find((item: { ruleId: string }) => item.ruleId === "workflow-pr-target-checkout");
			world.say(answers.explainFinding);
			await post(server, "/api/assist/finding", {
				repo: "infra",
				ruleId: critical.ruleId,
				location: critical.location,
				detail: critical.detail,
			});
			world.say(answers.roadmapSummary);
			await post(server, "/api/assist/roadmap");
			world.say(answers.askFirstRepository);
			const asked = await post(server, "/api/assist/ask", { question: answers.ASK_QUESTION });
			world.say(answers.followUpKinds);
			await post(server, "/api/discussions/ask", {
				id: asked.json.discussion,
				question: answers.FOLLOW_UP_QUESTION,
			});
			world.say(answers.repairPlan);
			await post(server, "/api/repos/send", {
				target: "startup",
				content: "findings",
				purpose: "repair",
				severity: "critical",
			});
			await post(server, "/api/repos/export?content=roadmap&format=md");
			await post(server, "/api/repos/export?content=findings&format=csv&severity=critical");

			// The owner's status and note on a few findings, one of each kind of answer.
			const noted = (
				repo: string,
				match: (item: { ruleId: string; location: string }) => boolean,
			) => {
				const item = report.repos
					.find((entry: { path: string }) => entry.path.endsWith(`/${repo}`))
					.findings.find(match);
				return { repo, ruleId: item.ruleId, location: item.location, detail: item.detail };
			};
			const nextQuarter = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
			await post(server, "/api/findings/note", {
				...noted(
					"shop",
					(item) => item.ruleId === "stripe-access-token" && item.location.startsWith("src/"),
				),
				status: "rotated",
				note: "Rolled in the payment provider's dashboard. The old key no longer works.",
			});
			await post(server, "/api/findings/note", {
				...noted("api", (item) => item.ruleId === "github-pat"),
				status: "in-progress",
				note: "Being replaced with a deploy key.",
			});
			await post(server, "/api/findings/note", {
				...noted("docs", (item) => item.ruleId === "private-email-example"),
				status: "false-positive",
				note: "The address is the one the guide uses as its example.",
			});
			await post(server, "/api/findings/note", {
				...noted(
					"billing",
					(item) => item.ruleId.startsWith("GHSA-") && item.location === "Gemfile.lock",
				),
				status: "accepted",
				note: "The helper is only loaded by the nightly report job. Upgrade planned with the next Rails update.",
				until: nextQuarter,
			});

			// The deeper analysis of the first critical and high items, one judgement each.
			const limit = 40;
			world.say(...Array.from({ length: limit }, () => answers.judgeItem));
			await post(server, "/api/analysis", { limit, severities: ["critical", "high"] });
			const analysed = await until(
				() => send(server, "GET", "/api/analysis"),
				(reply) => JSON.stringify(reply.json).includes('"state":"done"'),
				"the deeper analysis",
			);
			if (JSON.stringify(analysed.json).includes('"failed":1'))
				throw new Error("The deeper analysis failed on an item");

			// --- quarterly-review: the account audits, the computer and a domain's scan.
			await use("quarterly-review");
			await post(server, "/api/cloudflare/audit", { lookups: true });
			const audit = await until(
				() => send(server, "GET", "/api/cloudflare"),
				(reply) => reply.json.status.state !== "running",
				"the Cloudflare audit",
			);
			if (audit.json.status.state !== "done")
				throw new Error(`The Cloudflare audit failed: ${audit.json.status.error}`);
			world.say(answers.cloudflareAnalysis);
			await post(server, "/api/assist/cloudflare");
			await post(server, "/api/cloudflare/export?format=md");

			await post(server, "/api/github/audit");
			const github = await until(
				() => send(server, "GET", "/api/github/audit"),
				(reply) => reply.json.status.state !== "running",
				"the GitHub audit",
			);
			if (github.json.status.state !== "done")
				throw new Error(`The GitHub audit failed: ${github.json.status.error}`);

			await post(server, "/api/host/check", { askApple: true, lookUpPackages: true });
			const host = await until(
				() => send(server, "GET", "/api/host"),
				(reply) => reply.json.status.state !== "running",
				"the check of the computer",
			);
			if (host.json.status.state !== "done")
				throw new Error(`The check of the computer failed: ${host.json.status.error}`);
			await post(server, "/api/domains/scope");

			if (world.unsaid() > 0)
				throw new Error(`${world.unsaid()} scripted answers were never asked for`);
			// The model is sent what the page shows and nothing else (invariant 13): none of the made-up tokens.
			for (const prompt of world.asked) {
				for (const value of [
					world.cloudflareToken,
					world.githubToken,
					STAND_IN_TOKEN,
					"porchlight-verify=",
				]) {
					if (prompt.includes(value)) throw new Error("A prompt to the sample model held a token");
				}
			}

			// The project the page opens with: the one with the most in it.
			await use("shop-relaunch");

			// Demo only: what each project's folder holds after the work above. The product's page does not
			// list a project's files (they are opened in Finder), so the demo's note shows them instead.
			// Read before the page's requests are recorded, which would add "exported as a download" lines.
			const folders: Record<
				string,
				{ name: string; parts: { part: string; files: string[] }[]; log: string }
			> = {};
			for (const project of projects) {
				const parts = await projectFiles(project.folder);
				const logs = parts.find((entry) => entry.part === "Log")!.files;
				folders[project.id] = {
					name: project.name,
					parts,
					log:
						logs.length > 0
							? await readFile(join(project.folder, "Porchlight", "Log", logs.at(-1)!), "utf8")
							: "",
				};
			}

			const discussions = (await send(server, "GET", "/api/discussions")).json.discussions as {
				id: string;
			}[];
			const runs = [firstRun.id, secondRun.id] as string[];
			const recorded = await record(server, [
				...commonPaths(root),
				"/api/github/repos",
				...["md", "html", "csv", "json"].map((format) => `/api/cloudflare/export?format=${format}`),
				...["md", "csv", "json"].map((format) => `/api/github/audit/export?format=${format}`),
				...runs.flatMap((id) => [
					`/api/investigate/run?id=${id}`,
					...["md", "json"].map((format) => `/api/investigate/export?id=${id}&format=${format}`),
				]),
				...discussions.flatMap(({ id }) => [
					`/api/discussions/one?id=${id}`,
					...["md", "txt"].map((format) => `/api/discussions/export?id=${id}&format=${format}`),
				]),
			]);
			recorded["report"] = { status: 200, type: "application/json", body: JSON.stringify(report) };
			recorded["projects"] = {
				status: 200,
				type: "application/json",
				body: JSON.stringify(folders),
			};
			return scrubbed(
				recorded,
				[
					[root, DEMO_ROOT],
					[state, DEMO_STATE],
					[computer, ""],
					[home, "/home/demo"],
					[sampleWork, "/home/demo"],
				],
				[world.cloudflareToken, world.githubToken, STAND_IN_TOKEN],
			);
		},
	);

	await save("recorded.json", empty);
	await save("recorded-sample.json", sample);
} finally {
	await rm(work, { recursive: true, force: true });
}
