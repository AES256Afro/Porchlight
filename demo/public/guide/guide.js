// The interactive demo's two parts: the route ("How it works") that walks Porchlight's real pages
// with numbered parts, and the tasks that drive a working copy of the page. Every number shown is the
// demo's own for its sample results (Porchlight 0.12.0). The pictures come from demo/shoot-guide.mjs,
// which also measures where each part sits: the pins below are placed from those measurements.
{
	const $ = (id) => document.getElementById(id);
	const el = (tag, attrs = {}, ...kids) => {
		const e = document.createElement(tag);
		for (const [k, v] of Object.entries(attrs)) {
			if (v == null || v === false) continue;
			if (k === "class") e.className = v;
			else if (k === "css") e.style.cssText = v;
			else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
			else e.setAttribute(k, v === true ? "" : v);
		}
		for (const c of kids.flat())
			if (c != null && c !== false)
				e.append(c instanceof Node ? c : document.createTextNode(String(c)));
		return e;
	};

	// The demo shows the sample results only once a visitor has chosen them; a link from here chooses them
	// first, so the page it opens is the one in the picture. A session cookie, as demo.js sets it.
	const toSample = () => {
		document.cookie = "porchlight_demo_world=sample; Path=/; Secure; SameSite=Lax";
	};

	// ---- How it works ----
	const S = (name, img, hash, alt, pins) => ({
		name,
		img: "/guide/shots/" + img + ".jpg",
		hash,
		alt,
		pins,
	});
	const STOPS = [
		{
			title: "Scan",
			sub: "your repositories",
			text: "Point Porchlight at the folder that holds your projects. It finds every git repository in it, runs gitleaks over the whole history and osv-scanner over the lockfiles, and ranks what they find. Overview sets the result beside your domains, your Cloudflare account and this computer.",
			cmd: "porchlight ui --root ~/Projects   # the page at http://127.0.0.1:4747\nporchlight repos scan ~/Projects   # or scan from the command line",
			screens: [
				S(
					"Overview",
					"overview",
					"#/overview",
					"Overview: 11 credentials that look live, then At a glance with Check everything and a card each for your code, your domains, Cloudflare and this Mac.",
					[
						[
							14,
							22,
							"The ten pages, grouped by what each checks: your code, your domains, your computer.",
						],
						[
							17.9,
							12.1,
							"Credentials that look live come first. Each is in git history, so deleting the line does not make it safe.",
						],
						[
							17.9,
							50.5,
							"Check everything runs the scan, the Cloudflare audit and the computer check together.",
						],
						[
							18.7,
							60.8,
							"One card for each thing it checks: 154 findings in your code, 7 domains, 34 Cloudflare findings, 23 on this Mac.",
						],
						[18.7, 85.9, "An incomplete scan says so, and lists what it left out."],
					],
				),
				S(
					"Since the last scan",
					"overview-2",
					"#/overview",
					"Overview, further down: 154 findings in 7 of 8 repositories, What to repair first in four phases, the most affected repositories, and what changed since the last scan.",
					[
						[17.9, 10, "154 findings in 7 of the 8 repositories, with the severity bar."],
						[17.9, 26.4, "What to repair first: 106 actions in four phases, from the Roadmap."],
						[59.2, 26.4, "The repositories with the most findings, worst first."],
						[
							17.9,
							63.1,
							"Since the last scan: 2 new, 1 fixed. A finding the new scan could not look at again is not counted as fixed.",
						],
						[17.9, 78, "Findings in each kept scan, by severity."],
					],
				),
				S(
					"Scan options",
					"scan",
					"#/overview",
					"Scan again: the folder that holds the projects, the 8 repositories found there, the presets Quick, Standard and Deep, and the checks for secrets, dependencies and private data.",
					[
						[17.9, 4.8, "The folder that holds your projects."],
						[18.7, 13.1, "The repositories found there, one inside another included."],
						[
							17.9,
							25,
							"How deep to look: Quick (no history), Standard (every commit on every branch) or Deep.",
						],
						[
							19.6,
							44.6,
							"Deep adds private data: contact details, ID and account numbers, data dumps. Each is counted per file, and no value is kept or shown.",
						],
						[
							19.6,
							58.4,
							"Secrets with gitleaks, always with --redact: a report never carries a secret's value.",
						],
						[
							19.6,
							64.9,
							"Dependencies with osv-scanner. It sends each package's name and version to OSV.dev, and the page says so.",
						],
						[
							19.6,
							92.7,
							"Files git does not track, such as .env. What is found there is marked as on this computer only and ranked one step lower.",
						],
					],
				),
			],
		},
		{
			title: "Findings",
			sub: "ranked, with the fix",
			text: "Each finding has a severity, its repository and file, and the repair that clears it. Filters, order and page number stay in the address. A finding opens to its rule, how overdue it is and the repair step by step, and you can set its status and a note.",
			cmd: "porchlight repos scan ~/Projects --fail-on high   # exits 2 on a high or critical finding",
			screens: [
				S(
					"The list",
					"findings",
					"#/findings",
					"Findings: search and filters, 154 findings in 7 of 8 repositories, and the list, each row with its severity, the fix and the model's verdict.",
					[
						[16.6, 4.1, "Search, and filter by severity, type and repository."],
						[83.2, 4.1, "Only what is new since the last scan."],
						[17.9, 14.6, "The totals and the severity bar follow the filters."],
						[16.6, 33.6, "A finding: here, an advisory against pillow in api."],
						[52, 36.3, "The repair that clears it: the version to upgrade to."],
						[
							36.8,
							38.7,
							"A model's verdict, when the deeper analysis ran. It sorts the list; it never changes a severity.",
						],
						[97, 33.6, "When: the roadmap phase it belongs to."],
					],
				),
				S(
					"One finding",
					"finding",
					"#/findings",
					"A finding opened: a pull_request_target workflow in infra, with its rule, the due date, the repair in five steps, the model's verdict and Your status and note.",
					[
						[
							27.4,
							7.2,
							"A workflow that runs pull requests' code with the repository's secrets in reach.",
						],
						[
							20.3,
							19.1,
							"The rule, where it was found, when it was first seen, and how overdue it is.",
						],
						[52.8, 19.2, "The repair, step by step, each setting ready to copy."],
						[
							52.6,
							55.2,
							"The same repair on the Roadmap, and Check it now to scan this repository again.",
						],
						[
							20.7,
							60.4,
							"A model's verdict and repair steps, labeled as generated. They never change the finding.",
						],
						[19.7, 82.2, "Explain asks the model in use about this finding."],
						[
							19.7,
							94.5,
							"Your status and note: Open, In progress, Fixed, Accepted risk or False positive. It stays with the finding in later scans.",
						],
					],
				),
				S(
					"By repository",
					"by-repo",
					"#/findings/by-repo",
					"Findings by repository: what the scan did not cover, ignore files the repositories carry, and a table of each repository's counts by severity and type.",
					[
						[79.6, 4.4, "Send the findings or the roadmap to a model you set up."],
						[
							87.8,
							11,
							"A software bill of materials (CycloneDX) for every package the repositories use.",
						],
						[
							18.7,
							13.4,
							"What the scan did not cover: a repository skipped, a shallow clone, files too large to read.",
						],
						[18.7, 36.5, "Ignore files a repository carries are honored, and named here."],
						[17.4, 67.7, "Each repository's worst severity and its counts by severity and type."],
					],
				),
			],
		},
		{
			title: "Plan",
			sub: "what to repair, in order",
			text: "The Roadmap groups findings into actions: one per package to upgrade, credential to rotate or workflow to fix. Four phases say what to do first. Export writes it as a checklist for an issue, a printable page, a spreadsheet or JSON.",
			cmd: "porchlight repos export --content roadmap --format html --out roadmap.html",
			screens: [
				S(
					"Roadmap",
					"roadmap",
					"#/roadmap",
					"Roadmap: the findings each phase clears, four phase cards (Fix now: 39 actions clear 61 findings), and the first actions for billing.",
					[
						[17.4, 8.4, "Findings each phase clears, of 154."],
						[17.2, 21, "Four phases. Fix now: 39 actions clear 61 findings."],
						[17.4, 34.9, "Actions grouped by repository: billing has 7 in this phase."],
						[48.2, 39.7, "One action: rotate a credential."],
						[
							17.9,
							48,
							"Where it is, what it clears and how. A credential in git history has to be rotated.",
						],
						[17.9, 55.8, "See the finding, or scan the repository again to check the repair."],
						[54, 63.3, "When no fixed release is published, it says so, and what to do instead."],
					],
				),
				S(
					"Export",
					"export",
					"#/roadmap",
					"The Export dialog: the repair roadmap or the findings, as Markdown, a printable page, CSV or JSON, an optional mural, and where to save it.",
					[
						[31.6, 8.5, "Export the roadmap, or every finding with its fix."],
						[
							31.6,
							30,
							"Markdown, a printable page, CSV or JSON. Every value is escaped for its format.",
						],
						[
							31.6,
							59,
							"An optional mural: a one-page board a model writes, beside figures Porchlight counts itself.",
						],
						[31.6, 84.6, "Save it in the project's folder, or download it."],
					],
				),
			],
		},
		{
			title: "Websites",
			sub: "domains you own",
			text: "A monitor you deploy to your own Cloudflare account scans each domain every day, once a DNS record proves you own it: new hostnames from certificate logs, DNS changes, certificates near expiry, missing security headers. It sends one GET / per host. The Cloudflare page audits every zone's settings, members and API tokens.",
			cmd: "cd monitor && npx cf deploy   # the monitor, in your own Cloudflare account\nporchlight cloudflare audit --fail-on high",
			screens: [
				S(
					"Domains",
					"domains",
					"#/domains",
					"Domains: seven domains with their state, and example.test opened: 18 hosts, 9 open findings, the changes since the previous scan and the open findings.",
					[
						[
							88.6,
							4.1,
							"Add a domain. It is scanned only after its ownership record is found in DNS.",
						],
						[17.4, 20.5, "Your domains: verified, waiting for the record, or failing."],
						[
							17.9,
							47.4,
							"Awaiting verification: no request is made about it until the record is there.",
						],
						[72.1, 19.7, "Scan now, have a model explain the changes, export, or remove."],
						[42.2, 30.2, "Each scan checks 12 hosts; the rest take turns, and the page says so."],
						[
							39,
							54.8,
							"Changes since the previous scan: a new host, a changed TXT record, a host gone unreachable.",
						],
						[
							59.6,
							84.6,
							"A CNAME to a bucket that no longer exists: someone else could take over that subdomain.",
						],
					],
				),
				S(
					"Cloudflare",
					"cloudflare",
					"#/cloudflare",
					"Cloudflare: Audit again, 37 findings, 11 checks that could not be made, 55 passed, Fix what Porchlight can, and the findings grouped by fix.",
					[
						[
							17.9,
							22.9,
							"Audit reads zones, settings, DNS records, members and API tokens. It changes nothing.",
						],
						[
							38.4,
							34.9,
							"37 findings, 55 passed, and 11 checks that could not be made: the page says which permission to add.",
						],
						[
							17.9,
							51.3,
							"Fix these: 12 findings have a change Porchlight can make. You see every request first and approve them once.",
						],
						[17.9, 67.6, "What is left, grouped by fix."],
						[
							17.9,
							76,
							"Copy all as a brief for a model: each problem and its fix, with no token, member or record value.",
						],
						[42, 79.9, "Each problem: why it matters, and the steps in Cloudflare's dashboard."],
					],
				),
			],
		},
		{
			title: "Computer",
			sub: "a read-only check",
			text: "Checks the computer Porchlight runs on with the system's own tools: pending updates, the firewall and other protection, programs that accept network connections, credentials kept in plain files, and installed packages with advisories. It changes nothing and asks for no password.",
			cmd: "porchlight host check   # --offline skips Apple's update servers and OSV.dev",
			screens: [
				S(
					"This Mac",
					"host",
					"#/host",
					"This Mac: Check again, 23 findings, 1 check that could not run, 5 passed, Commands to fix these in one block, and the Updates checks.",
					[
						[
							17.9,
							15.2,
							"It only reads: no setting changed, no password asked, no other computer looked at.",
						],
						[
							45.2,
							33,
							"23 findings, 5 passed, and 1 check that could not run. That one is never shown as passed.",
						],
						[
							17.9,
							44.6,
							"Commands to fix these: only the repairs that need no decision, to paste into Terminal.",
						],
						[88.2, 44.9, "Copy them all."],
						[
							33.4,
							82.4,
							"Each check: what was found and how to fix it, in System Settings or in Terminal.",
						],
					],
				),
			],
		},
		{
			title: "A model",
			sub: "optional, advice only",
			text: "A model can explain a finding, summarize the roadmap, answer questions about a scan, analyze findings against your code, and plan an investigation of a domain you own. It sees only what the page shows, never a secret's value. Its words are labeled as generated and never change a finding, a count or the plan.",
			cmd: null,
			screens: [
				S(
					"Choose a model",
					"settings-model",
					"#/settings/model",
					"Settings, Model: the model in use, and the choices on this computer, on another computer, through an API, or none.",
					[
						[17.9, 13.6, "The model in use."],
						[17.9, 19, "On this computer: Ollama, Unsloth Studio or LM Studio."],
						[17.9, 29.1, "On another computer of yours."],
						[
							17.9,
							39.1,
							"Through an API: Claude, ChatGPT, Gemini or DeepSeek. The page says before anything leaves your machines.",
						],
						[41.4, 72.7, "Send a test message before you save."],
						[
							17.9,
							82.9,
							"A different model for each task: deeper analysis, murals, investigations.",
						],
					],
				),
				S(
					"Investigation",
					"investigation",
					"#/investigate",
					"An investigation of example.test that finished: its goal, the turns, three findings with Accept and Dismiss, and the model's summary.",
					[
						[
							17.9,
							15,
							"A goal for a domain you own. Each turn the model proposes one step from three tools: a DNS lookup, one HTTP request, one TCP connect.",
						],
						[
							17.9,
							26.7,
							"HTTP requests and connections wait for your approval, one at a time or once for the run.",
						],
						[18.5, 36.9, "Each finding cites evidence captured in the same run."],
						[32.8, 44.9, "Accept or dismiss each one. Nothing changes until you act."],
						[18.7, 78, "The model's summary, labeled as generated."],
					],
				),
				S(
					"Discussions",
					"discussions",
					"#/discussions",
					"Discussions: five answers a model gave, with search and filters by kind and project.",
					[
						[17.4, 12.9, "Search every answer a model gave, by kind and by project."],
						[46, 18.4, "Kept on this computer, so you can read it again and ask a follow-up."],
						[
							73.2,
							12.9,
							"Filter by kind: Explain, What to fix first, Ask, Sent to a model, Cloudflare analysis.",
						],
					],
				),
			],
		},
	];
	const XY = [
		[7.5, 150],
		[25, 140],
		[41.67, 150],
		[57.5, 130],
		[75, 150],
		[92.5, 130],
	];
	const FLAT = [];
	STOPS.forEach((s, i) => s.screens.forEach((_, k) => FLAT.push([i, k])));
	let pos = 0,
		pin = -1,
		showCmd = false;

	STOPS.forEach((s, i) => {
		const go1 = () => go(FLAT.findIndex((f) => f[0] === i));
		$("stops").append(
			el(
				"button",
				{
					type: "button",
					class: "stop",
					css: `left:${XY[i][0]}%;top:${(XY[i][1] / 3.3).toFixed(1)}%`,
					"aria-pressed": "false",
					onclick: go1,
				},
				el("span", { class: "ring" }, i + 1),
				el("b", {}, s.title),
				el("small", {}, s.sub),
			),
		);
		$("chips").append(
			el(
				"button",
				{ type: "button", class: "chip", "aria-pressed": "false", onclick: go1 },
				`${i + 1}. ${s.title}`,
			),
		);
	});
	$("openlink").addEventListener("click", toSample);

	function renderRoute() {
		const [si, ki] = FLAT[pos],
			stop = STOPS[si],
			scr = stop.screens[ki];
		[...$("stops").children].forEach((b, i) => {
			b.setAttribute("aria-pressed", String(i === si));
			b.classList.toggle("done", i < si);
		});
		[...$("chips").children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === si)));
		$("subtabs").replaceChildren(
			...stop.screens.map((s, k) =>
				el(
					"button",
					{
						type: "button",
						class: "tab",
						role: "tab",
						"aria-selected": String(k === ki),
						onclick: () => go(FLAT.findIndex((f) => f[0] === si && f[1] === k)),
					},
					s.name,
				),
			),
		);
		const list = $("parts");
		list.replaceChildren();
		const toggle = (n) => () => {
			pin = n === pin ? -1 : n;
			renderRoute();
		};
		const frame = el(
			"div",
			{ class: "frame" },
			el("img", { class: "shot", src: scr.img, width: "1600", height: "1111", alt: scr.alt }),
		);
		scr.pins.forEach((p, n) => {
			frame.append(
				el(
					"button",
					{
						type: "button",
						class: "pin",
						css: `left:${p[0]}%;top:${p[1]}%`,
						"aria-pressed": String(n === pin),
						"aria-label": `${n + 1}: ${p[2]}`,
						onclick: toggle(n),
					},
					n + 1,
				),
			);
			list.append(
				el(
					"li",
					{},
					el(
						"button",
						{ type: "button", "aria-pressed": String(n === pin), onclick: toggle(n) },
						el("span", { class: "n" }, n + 1),
						el("span", {}, p[2]),
					),
				),
			);
		});
		$("screen").replaceChildren(frame);
		$("screencap").textContent =
			"Porchlight 0.12.0 on the demo's sample results. Repositories, domains and numbers are made up.";
		$("steplabel").textContent =
			`Step ${si + 1} of ${STOPS.length} · page ${ki + 1} of ${stop.screens.length}`;
		$("steptitle").textContent = stop.title + (stop.screens.length > 1 ? ": " + scr.name : "");
		$("steptext").textContent = stop.text;
		$("openlink").href = "/" + scr.hash;
		$("cmd").textContent = stop.cmd || "";
		$("cmd").hidden = !showCmd || !stop.cmd;
		$("cmdtoggle").hidden = !stop.cmd;
		$("cmdtoggle").setAttribute("aria-pressed", String(showCmd));
		$("cmdtoggle").textContent = showCmd ? "Hide the command line" : "Show the command line";
		$("prev").disabled = pos === 0;
		$("next").disabled = pos === FLAT.length - 1;
		const nx = FLAT[pos + 1];
		$("next").textContent = nx
			? "Next: " + (nx[0] === si ? STOPS[si].screens[nx[1]].name : STOPS[nx[0]].title)
			: "Next";
	}
	function go(p) {
		pos = Math.max(0, Math.min(FLAT.length - 1, p));
		pin = -1;
		renderRoute();
	}
	$("prev").addEventListener("click", () => go(pos - 1));
	$("next").addEventListener("click", () => go(pos + 1));
	$("cmdtoggle").addEventListener("click", () => {
		showCmd = !showCmd;
		renderRoute();
	});
	renderRoute();

	// ---- What do you want to do: a working copy of the page ----
	// [severity, title, fix, verdict, repository, where, kind]
	const FINDINGS = [
		[
			"critical",
			"Demo advisory 3 in pillow",
			"Upgrade pillow from 12.3.0 to 12.4.1 or later",
			"likely real",
			"api",
			"api/requirements.txt",
			"vuln",
		],
		[
			"critical",
			"Demo advisory 7 in demo-parser",
			"Upgrade demo-parser from 0.9.3 to 0.10.1 or later",
			"likely real",
			"api",
			"tools/importer/Cargo.lock",
			"vuln",
		],
		[
			"critical",
			"Demo advisory 14 in demo-rack-helper",
			"Upgrade demo-rack-helper from 2.1.0 to 2.1.5 or later",
			"likely real",
			"billing",
			"Gemfile.lock",
			"vuln",
		],
		[
			"critical",
			"Demo advisory 10 in express",
			"Upgrade express from 4.18.2 to 4.21.2 or later",
			"likely real",
			"billing",
			"package-lock.json",
			"vuln",
		],
		[
			"critical",
			"Demo advisory 22 in leftpad",
			"Replace or mitigate leftpad 1.0.0: no fixed release is published",
			"likely real",
			"billing",
			"package-lock.json",
			"vuln",
		],
		[
			"critical",
			"A pull_request_target workflow checks out the pull request's code, so anyone's pull request runs with this repository's secrets",
			"Fix the workflow .github/workflows/preview.yml",
			"confirmed",
			"infra",
			".github/workflows/preview.yml:10",
			"workflow",
		],
		[
			"high",
			"aws-access-token",
			"Rotate the credential in src/config/settings-6.ts:10",
			null,
			"billing",
			"src/config/settings-6.ts:10",
			"secret",
		],
		[
			"high",
			"Demo advisory 18 in axios",
			"Upgrade axios from 1.6.0 to 1.8.2 or later",
			"likely real",
			"billing",
			"package-lock.json",
			"vuln",
		],
	];
	const WORKFLOW = 5;
	const EXPLAIN = [
		"What it is: a GitHub Actions workflow in infra, .github/workflows/preview.yml, starts on pull_request_target and then checks out the code of the pull request itself. That event runs with the repository's secrets and a token that can write.",
		"How it could be abused: anyone who can open a pull request, from a fork included, can change a build script or a package script in their branch. The workflow then runs that code with the secrets in reach, so it can read them or push to the repository.",
		"How to fix it: replace permissions: write-all with only what the jobs need, and do not check out the pull request's code in a pull_request_target workflow. Use pull_request for anything that builds or tests it.",
	];
	const ACTIONS = [
		[
			"high",
			"Rotate the credential in src/config/settings-6.ts:10",
			"src/config/settings-6.ts:10",
			"1 finding (1 high): aws-access-token (commit abcdef3c on 2026-11-10)",
			[
				"Revoke or rotate it with the service that issued it. It is in git history, so deleting the line does not make it safe.",
				"Load the new value from the environment or a secret store, not from a committed file.",
				"If the value turns out to be public by design, record it in .gitleaksignore so it stops being reported.",
			],
		],
		[
			"critical",
			"Replace or mitigate leftpad 1.0.0: no fixed release is published",
			"package-lock.json",
			"3 findings (1 critical, 1 high, 1 medium): GHSA-bi60-demo, GHSA-bi611-demo, GHSA-bi622-demo",
			[
				"Check the advisories for a workaround, or for a maintained package to move to.",
				"If neither exists, record why the risk is accepted, and look again when the advisories change.",
			],
		],
		[
			"critical",
			"Upgrade axios from 1.6.0 to 1.8.2 or later",
			"package-lock.json",
			"2 findings (1 critical, 1 high): GHSA-bi67-demo, GHSA-bi618-demo",
			[
				"Run npm update axios. If it stays below 1.8.2, it is pulled in by another package: npm ls axios shows which one to upgrade.",
			],
		],
		[
			"critical",
			"Upgrade demo-rack-helper from 2.1.0 to 2.1.5 or later",
			"Gemfile.lock",
			"2 findings (1 critical, 1 high): GHSA-bi63-demo, GHSA-bi614-demo",
			["Run bundle update demo-rack-helper."],
		],
	];
	const PHASES = [
		["1. Fix now", 39, 61, "Credentials that look live, and critical vulnerabilities."],
		["2. Fix next", 24, 35, "High findings."],
		["3. Schedule", 20, 26, "Medium findings."],
		["4. When convenient", 23, 32, "Low findings."],
	];
	const ROADMAP_MD = `# Repair roadmap

Source: \`projects\`, scanned 2026-11-20.

106 actions clear 154 findings across 7 repositories. Work down the
list: each phase is more pressing than the one after it.

**The scan was incomplete, so this roadmap is too.** Not covered:
- Not scanned, as chosen: archive-2019.
- 2 tracked files in infra were not read: larger than 50 MB.

| Phase              | Actions | Findings cleared |
| ------------------ | ------: | ---------------: |
| 1. Fix now         |      39 |               61 |
| 2. Fix next        |      24 |               35 |
| 3. Schedule        |      20 |               26 |
| 4. When convenient |      23 |               32 |

## 1. Fix now

### billing

- [ ] **1.1 Rotate the credential in src/config/settings-6.ts:10**
  - Where: \`src/config/settings-6.ts:10\`
  - Clears 1 finding (1 high): aws-access-token
- [ ] **1.2 Replace or mitigate leftpad 1.0.0: no fixed release is published**
  - Where: \`package-lock.json\`
  - Clears 3 findings (1 critical, 1 high, 1 medium)
- [ ] **1.3 Upgrade axios from 1.6.0 to 1.8.2 or later**
  - Run \`npm update axios\`.`;
	const DOMAINS = [
		["example.test", "Verified", "high", "1 of 9 open findings", "Scanned 20 Nov 2026, 03:00"],
		[
			"shop-with-a-rather-long-name.example",
			"3 scans failed in a row",
			"medium",
			"1 of 2 open findings",
			"Scanned 20 Nov 2026, 02:00",
		],
		["new.example", "Awaiting verification", null, "", "Never scanned"],
		["clean.example", "Verified", null, "No open findings", "Scanned 20 Nov 2026, 01:00"],
		["certs.example.com", "Verified", "high", "1 of 5 open findings", "Scanned 20 Nov 2026, 01:30"],
		[
			"campaign.example.net",
			"Verified",
			"high",
			"2 of 5 open findings",
			"Scanned 20 Nov 2026, 00:30",
		],
		["staging.example.org", "Awaiting verification", null, "", "Never scanned"],
	];
	const DOMAIN_FINDINGS = [
		[
			"high",
			"service-3.internal-cluster-name.example.test",
			"CNAME target abandoned-bucket-name-that-is-long.s3-website.example does not resolve; check for subdomain takeover",
			"Remove or repoint the DNS record",
		],
		[
			"medium",
			"example.test",
			"Latest certificate in CT logs expires 2026-11-30; no renewal logged yet",
			"Renew the certificate before it expires",
		],
		[
			"medium",
			"example.test",
			"The SPF record ends in +all, which lets any server send mail as this domain",
			"Tighten the SPF record",
		],
		[
			"medium",
			"service-4.internal-cluster-name.example.test",
			"Missing strict-transport-security header",
			"Add 1 security header",
		],
	];
	const CF = [
		[
			"high",
			"SSL/TLS encryption mode",
			"2 domains",
			"Anything below Full (strict) lets someone on the path between Cloudflare and your server read or change traffic.",
			"Install a certificate on your server, then set the mode to Full (strict) in SSL/TLS, Overview.",
		],
		[
			"high",
			"Edge certificates",
			"1 domain",
			"An expired certificate makes browsers refuse the site. One that gets close to expiry has failed to renew.",
			"Open SSL/TLS, Edge Certificates and read each certificate's status.",
		],
		[
			"high",
			"Origin addresses behind proxied hosts",
			"1 domain",
			"Cloudflare hides the address of a proxied host. A DNS-only record with the same address publishes it anyway.",
			"Proxy these records too in DNS, Records, or move the service to another address.",
		],
		[
			"high",
			"Records pointing at services that may be gone",
			"1 domain",
			"A CNAME left pointing at a hosting service after the site there was deleted can be claimed by anyone who creates a site with that name.",
			"Delete these records in DNS, Records now, before someone claims the name they point at.",
		],
	];
	const HOST = [
		[
			"Updates",
			"high",
			"Software updates",
			"2 updates are waiting to be installed. Apple was asked just now.",
		],
		[
			"Updates",
			"medium",
			"Security fixes install by themselves",
			"Turned off: security fixes wait until someone installs them by hand.",
		],
		[
			"Built-in protection",
			"medium",
			"Firewall",
			"Off: any app can accept connections from every network this Mac joins.",
		],
		[
			"Built-in protection",
			"low",
			"Firewall stealth mode",
			"Off: this Mac answers pings and probes.",
		],
		[
			"Built-in protection",
			"low",
			"Guest account",
			"On: anyone can log in as a guest without a password.",
		],
		[
			"Built-in protection",
			"low",
			"Password after sleep or screen saver",
			"Asked 60 minutes after the screen saver starts.",
		],
	];
	const HOST_CMDS =
		"softwareupdate --install --all\nsudo /usr/libexec/ApplicationFirewall/socketfilterfw --setglobalstate on\nsudo /usr/libexec/ApplicationFirewall/socketfilterfw --setstealthmode on\nsudo defaults write /Library/Preferences/com.apple.loginwindow GuestEnabled -bool false\nchmod 600 ~/.ssh/id_old_rsa\nchmod 600 ~/.aws/credentials\nnpm install -g lodash@4.17.21";
	const DISCUSSIONS = [
		[
			"Cloudflare: analysis of the audit of 2026-12-19, 4 zones",
			"Cloudflare analysis · 1 answer",
			null,
			[
				"The audit read 4 zones. I was given 1 zone, the one with the most problems: example.test, on the Free Website plan, with 17 problems.",
				"Fix first, all high: the SSL/TLS encryption mode (Flexible), edge certificates, origin addresses behind proxied hosts, and records pointing at services that may be gone.",
				"Put a valid certificate on the origin server before setting Full (strict), or the site stops loading.",
			],
		],
		[
			"Repair plan of the findings (critical severity only)",
			"Sent to a model · 1 answer",
			null,
			[
				"This plan covers only part of the scan: critical severity only. I was given 27 of those 28 findings, in 7 repositories.",
				"api: upgrade pillow from 12.3.0 to 12.4.1 or later (api/requirements.txt): change the pin to pillow>=12.4.1 and reinstall.",
			],
		],
		[
			"Ask: Which repository should I look at first, and why?",
			"Question about a scan · 2 answers",
			"Which repository should I look at first, and why?",
			[
				"Start with billing. It has the most critical findings in this scan: 6 critical and 9 high, out of 30.",
				"docs comes next, with 5 critical and 7 high.",
				"The scan was incomplete, so a low count is a count of what was read. The Not covered list on the page says what was left out.",
			],
		],
		[
			"What to fix first, and why",
			"What to fix first · 1 answer",
			null,
			[
				"The roadmap has 106 actions for 154 findings. I was given the 21 most pressing.",
				"Fix these first: in billing, replace or mitigate leftpad 1.0.0 (3 findings, the worst critical), then upgrade axios to 1.8.2 or later (2 findings).",
			],
		],
		[
			"Explain: A pull_request_target workflow checks out the pull request's code…",
			"Explain a finding · 1 answer",
			null,
			EXPLAIN,
		],
	];
	const PAGES = [
		["overview", "Overview", null],
		["findings", "Findings", "Your code"],
		["roadmap", "Roadmap", null],
		["domains", "Domains", "Your domains"],
		["cloudflare", "Cloudflare", null],
		["investigate", "Investigate", null],
		["host", "This Mac", "Your computer"],
		["discussions", "Discussions", "Porchlight"],
		["activity", "Activity", null],
		["settings", "Settings", null],
	];

	const V = (page, o) =>
		Object.assign(
			{
				page,
				sev: "",
				open: -1,
				explained: false,
				status: "Open",
				action: -1,
				phase: 0,
				domain: 0,
				disc: -1,
				sheet: null,
				model: 0,
				hl: "",
			},
			o,
		);
	const TASKS = [
		{
			name: "Find what to fix first",
			sub: "for whoever owns the code",
			steps: [
				[
					"Start at Overview",
					"11 credentials look live. Each one is in git history, so it has to be rotated, not only deleted.",
					"porchlight ui --root ~/Projects",
					V("overview", { hl: "live" }),
				],
				[
					"Open the roadmap",
					"106 actions clear the 154 findings. Fix now: 39 actions clear 61 findings.",
					null,
					V("roadmap", { hl: "phases" }),
				],
				[
					"Read the first action",
					"Rotate the credential in billing's src/config/settings-6.ts:10, then load the new value from the environment.",
					null,
					V("roadmap", { action: 0, hl: "action" }),
				],
				[
					"Hand it on",
					"Export writes the roadmap as a checklist to paste into an issue, or as a printable page.",
					"porchlight repos export --content roadmap --format md --out roadmap.md",
					V("roadmap", { sheet: "export" }),
				],
			],
		},
		{
			name: "Look into one finding",
			sub: "what it is and how to fix it",
			steps: [
				[
					"Filter the list",
					"Critical only: 28 of the 154 findings.",
					null,
					V("findings", { sev: "critical", hl: "chips" }),
				],
				[
					"Open the finding",
					"A pull_request_target workflow in infra runs pull requests' code with the repository's secrets in reach.",
					null,
					V("findings", { sev: "critical", open: WORKFLOW, hl: "detail" }),
				],
				[
					"Ask the model",
					"Explain sends what the page shows, never a secret, and labels the answer as generated.",
					null,
					V("findings", { sev: "critical", open: WORKFLOW, explained: true, hl: "answer" }),
				],
				[
					"Record what you decided",
					"Your status and note stay with the finding in later scans. They never change its severity.",
					null,
					V("findings", {
						sev: "critical",
						open: WORKFLOW,
						explained: true,
						status: "In progress",
						hl: "status",
					}),
				],
			],
		},
		{
			name: "Check a domain you own",
			sub: "the monitor and the Cloudflare audit",
			steps: [
				[
					"See your domains",
					"7 domains: 2 still wait for their ownership record, and one has failed its last 3 scans.",
					null,
					V("domains", { hl: "dlist" }),
				],
				[
					"What changed",
					"example.test: a new host, a changed TXT record, and a host gone unreachable since the previous scan.",
					null,
					V("domains", { hl: "changes" }),
				],
				[
					"The worst finding",
					"A CNAME points at a storage bucket that no longer exists: someone else could take over that subdomain.",
					null,
					V("domains", { hl: "dfindings" }),
				],
				[
					"Fix what Porchlight can",
					"12 Cloudflare findings have a change Porchlight can make. You see every request before anything is sent.",
					"porchlight cloudflare audit",
					V("cloudflare", { sheet: "fix" }),
				],
			],
		},
		{
			name: "Check this computer",
			sub: "updates, firewall, credentials in files",
			steps: [
				[
					"Run the check",
					"It only reads, and asks for no password: 23 findings, 5 passed, 1 that could not run.",
					"porchlight host check",
					V("host", { hl: "hcounts" }),
				],
				[
					"Paste the safe fixes",
					"The repairs that need no decision, in one block for Terminal. Read each line first: lines with sudo ask for your password.",
					null,
					V("host", { hl: "commands" }),
				],
				[
					"Decide the rest",
					"Steps that need a decision, such as turning off a Sharing service, stay with their checks.",
					null,
					V("host", { hl: "checks" }),
				],
			],
		},
		{
			name: "Ask a model about a scan",
			sub: "optional; it changes nothing",
			steps: [
				[
					"Choose a model",
					"On this computer, on a server of yours, or through an API. The page says what leaves your machines before it is sent.",
					null,
					V("settings", { hl: "providers" }),
				],
				[
					"Ask a question",
					"Which repository should I look at first, and why? The answer is built from the counts the page shows.",
					null,
					V("discussions", { disc: 2, hl: "answer" }),
				],
				[
					"Read it again later",
					"Every answer is kept on this computer as a discussion, by kind and by project.",
					null,
					V("discussions", { hl: "dlist" }),
				],
			],
		},
	];
	let task = 0,
		step = 0,
		ov = null,
		taskCmd = false;

	TASKS.forEach((t, i) =>
		$("taskbar").append(
			el(
				"button",
				{
					type: "button",
					class: "task",
					"aria-pressed": "false",
					onclick: () => {
						task = i;
						step = 0;
						ov = null;
						renderTasks();
					},
				},
				el("b", {}, t.name),
				el("span", {}, t.sub),
			),
		),
	);

	const view = () => ov || TASKS[task].steps[step][3];
	const setView = (o) => {
		ov = Object.assign({}, view(), { sheet: null, hl: "" }, o);
		renderWindow();
	};
	const hlOf = () => view().hl;
	const mark = (key, node) => {
		if (key && hlOf() === key) node.classList.add("ring");
		return node;
	};
	const sev = (s, word) =>
		el("span", { class: "sev " + s }, word ?? s[0].toUpperCase() + s.slice(1));
	const metric = (label, value) =>
		el("div", { class: "metric" }, el("span", {}, label), el("b", {}, value));
	const sevbar = (c, h, m, l) => {
		const t = c + h + m + l;
		return el(
			"div",
			{ class: "sevbar", "aria-hidden": "true" },
			[
				[c, "#d03b3b"],
				[h, "#ec835a"],
				[m, "#c99014"],
				[l, "#7c7b75"],
			].map(([n, col]) =>
				el("i", { css: `width:${((n / t) * 100).toFixed(1)}%;background:${col}` }),
			),
		);
	};
	const pickRow = (selected, onPick, cells) =>
		el(
			"tr",
			{
				class: "pick",
				"aria-selected": String(selected),
				tabindex: "0",
				onclick: onPick,
				onkeydown: (e) => {
					if (e.key === "Enter") onPick();
				},
			},
			cells,
		);

	const PAGE = {
		overview() {
			return [
				el("h5", {}, "Overview"),
				el(
					"p",
					{ class: "small" },
					"Where your code and your domains stand, and what to do first.",
				),
				mark(
					"live",
					el(
						"div",
						{ class: "crit" },
						el("h6", { css: "margin-top:0" }, "▲ 11 credentials look live"),
						el(
							"p",
							{},
							"Rotate these first. Each one is in git history, so deleting the line does not make it safe.",
						),
						el(
							"ul",
							{ class: "list" },
							[
								["billing", "src/config/settings-6.ts:10"],
								["docs", "src/config/settings-5.ts:10"],
								["infra", "src/config/settings-3.ts:10"],
								["marketing-site", "netlify/functions/notify.js:8"],
							].map(([r, f]) => el("li", {}, r + ": ", el("code", {}, f))),
						),
						el(
							"button",
							{ type: "button", class: "wbtn", onclick: () => setView({ page: "roadmap" }) },
							"See all 11 on the Roadmap",
						),
					),
				),
				el(
					"div",
					{ class: "box" },
					el("h6", {}, "At a glance"),
					el(
						"button",
						{
							type: "button",
							class: "wbtn primary",
							disabled: true,
							title: "This copy scans nothing",
						},
						"Check everything",
					),
					el(
						"div",
						{ class: "cards" },
						el(
							"div",
							{},
							el("b", {}, "Your code"),
							"154 findings, the worst critical. 2 new, 1 fixed since the scan before.",
						),
						el(
							"div",
							{},
							el("b", {}, "Your domains"),
							"7 domains, 21 open findings. 5 are overdue.",
						),
						el("div", {}, el("b", {}, "Cloudflare"), "34 findings across 4 domains."),
						el("div", {}, el("b", {}, "This Mac"), "23 findings."),
					),
				),
				el(
					"div",
					{ class: "warn" },
					el(
						"b",
						{},
						"This scan is incomplete, so a clean result here is not a clean bill of health. ",
					),
					"Not scanned, as chosen: archive-2019; 2 files in infra too large to read; mobile-app is a shallow clone.",
				),
			];
		},
		findings(v) {
			const rows = FINDINGS.map((f, i) => [f, i]).filter(([f]) => !v.sev || f[0] === v.sev);
			const out = [
				el("h5", {}, "Findings"),
				el(
					"p",
					{ class: "small" },
					"8 repositories under /home/demo/projects · scanned 20 Nov 2026, 09:00 · gitleaks 8.30.1, osv-scanner 2.7.1",
				),
				mark(
					"chips",
					el(
						"div",
						{ class: "chipset" },
						el("input", {
							type: "search",
							"aria-label": "Search findings",
							placeholder: "Search findings",
							css: "flex:1 1 160px",
						}),
						["critical", "high", "medium", "low"].map((s) =>
							el(
								"button",
								{
									type: "button",
									"aria-pressed": String(v.sev === s),
									onclick: () => setView({ sev: v.sev === s ? "" : s, open: -1 }),
								},
								sev(s),
							),
						),
					),
				),
				el(
					"div",
					{ class: "metrics" },
					metric(
						"Total findings",
						v.sev === "critical"
							? "28"
							: v.sev === "high"
								? "45"
								: v.sev === "medium"
									? "34"
									: v.sev === "low"
										? "47"
										: "154",
					),
					metric("Repositories affected", "7 of 8"),
				),
				sevbar(28, 45, 34, 47),
			];
			const table = el(
				"table",
				{},
				el(
					"tr",
					{},
					el("th", {}, "Severity"),
					el("th", {}, "Finding"),
					el("th", { class: "hide-sm" }, "Repository"),
					el("th", { class: "hide-sm" }, "Where"),
				),
			);
			for (const [f, i] of rows) {
				table.append(
					pickRow(i === v.open, () => setView({ open: i === v.open ? -1 : i, explained: false }), [
						el("td", {}, sev(f[0])),
						el(
							"td",
							{},
							el("b", {}, f[1]),
							el("span", { class: "fixline" }, el("em", {}, "Fix"), f[2]),
							f[3] ? el("span", { class: "verdict" }, "▲ Model: " + f[3]) : null,
						),
						el("td", { class: "hide-sm" }, f[4]),
						el("td", { class: "hide-sm" }, el("code", {}, f[5])),
					]),
				);
				if (i === v.open) table.append(el("tr", {}, el("td", { colspan: "4" }, detail(v, f))));
			}
			out.push(
				table,
				el(
					"p",
					{ class: "small" },
					rows.length
						? `The first ${rows.length} rows of this copy; the page lists them all, ${v.sev ? "with this filter" : "154 in all"}.`
						: "None of this copy's rows match; the page lists every finding.",
				),
			);
			return out;
		},
		roadmap(v) {
			const out = [
				el("h5", {}, "Roadmap"),
				el(
					"p",
					{ class: "small" },
					"What to repair, in order. One action, such as upgrading a package, can clear many findings.",
				),
				el(
					"div",
					{},
					el("button", { type: "button", class: "wbtn", disabled: true }, "Summarize"),
					el("button", { type: "button", class: "wbtn", disabled: true }, "Send to model"),
					mark(
						"export",
						el(
							"button",
							{ type: "button", class: "wbtn", onclick: () => setView({ sheet: "export" }) },
							"Export",
						),
					),
				),
				mark(
					"phases",
					el(
						"div",
						{ class: "phases" },
						PHASES.map(([t, a, f], i) =>
							el(
								"button",
								{
									type: "button",
									class: "phase",
									"aria-pressed": String(i === v.phase),
									onclick: () => setView({ phase: i, action: -1 }),
								},
								t,
								el("b", {}, a),
								`actions clear ${f} findings`,
							),
						),
					),
				),
				el("p", { class: "small" }, PHASES[v.phase][3]),
			];
			if (v.phase !== 0) {
				out.push(
					el(
						"p",
						{},
						"This copy holds the first actions of Fix now only; the page lists every phase.",
					),
				);
				return out;
			}
			out.push(el("h6", {}, "billing ", el("span", { class: "small" }, "7 actions")));
			ACTIONS.forEach(([s, title, where, clears, how], i) => {
				const open = i === v.action;
				out.push(
					mark(
						open ? "action" : "",
						el(
							"div",
							{ class: "act" },
							el(
								"h6",
								{},
								sev(s),
								el(
									"button",
									{
										type: "button",
										class: "link",
										"aria-expanded": String(open),
										onclick: () => setView({ action: open ? -1 : i }),
									},
									title,
								),
							),
							open
								? el(
										"dl",
										{},
										el("dt", {}, "Where"),
										el("dd", {}, el("code", {}, where)),
										el("dt", {}, "Clears"),
										el("dd", {}, clears),
										el("dt", {}, "How"),
										el(
											"dd",
											{},
											el(
												"ol",
												{ class: "list", css: "margin:0" },
												how.map((t) => el("li", {}, t)),
											),
										),
									)
								: null,
							open && i === 0
								? el(
										"button",
										{
											type: "button",
											class: "link",
											onclick: () => setView({ page: "findings", sev: "high", open: 6 }),
										},
										"See this finding",
									)
								: null,
						),
					),
				);
			});
			return out;
		},
		domains(v) {
			const d = DOMAINS[v.domain];
			const out = [
				el("h5", {}, "Domains"),
				el(
					"p",
					{ class: "small" },
					"The domains you own, scanned by your monitor at monitor.demo.invalid.",
				),
			];
			const list = mark(
				"dlist",
				el(
					"div",
					{ class: "dlist" },
					DOMAINS.map((x, i) =>
						el(
							"button",
							{
								type: "button",
								"aria-pressed": String(i === v.domain),
								onclick: () => setView({ domain: i }),
							},
							el("b", {}, x[0]),
							el("small", {}, x[1]),
							x[2] ? el("small", {}, sev(x[2], x[3])) : el("small", {}, x[3]),
							el("small", {}, x[4]),
						),
					),
				),
			);
			const side = [el("h6", { css: "margin-top:0" }, d[0]), el("p", { class: "small" }, d[1])];
			if (v.domain === 0) {
				side.push(
					el(
						"div",
						{},
						el("button", { type: "button", class: "wbtn primary", disabled: true }, "Scan now"),
						el("button", { type: "button", class: "wbtn", disabled: true }, "Explain changes"),
					),
					el(
						"div",
						{ class: "warn" },
						"This scan could not see everything: 6 of 18 known hosts were not checked this time. Each scan checks 12, and the rest take turns.",
					),
					el("div", { class: "metrics" }, metric("Hosts", "18"), metric("Open findings", "9")),
					mark(
						"changes",
						el(
							"div",
							{},
							el("h6", {}, "Changes since the previous scan"),
							el(
								"ul",
								{ class: "list" },
								el(
									"li",
									{},
									"New host ",
									el("code", {}, "service-1.internal-cluster-name.example.test"),
								),
								el(
									"li",
									{},
									"TXT record for example.test changed: the SPF record now ends in -all",
								),
								el(
									"li",
									{},
									"HTTPS on ",
									el("code", {}, "service-2.internal-cluster-name.example.test"),
									" went from HTTP 200 to unreachable",
								),
							),
						),
					),
					mark(
						"dfindings",
						el(
							"div",
							{},
							el("h6", {}, "Open findings (9, 2 new)"),
							el(
								"table",
								{},
								el(
									"tr",
									{},
									["Severity", "Host", "Finding", "Suggested fix"].map((h) => el("th", {}, h)),
								),
								DOMAIN_FINDINGS.map((f) =>
									el(
										"tr",
										{},
										el("td", {}, sev(f[0])),
										el("td", {}, el("code", {}, f[1])),
										el("td", {}, f[2]),
										el("td", {}, f[3]),
									),
								),
							),
						),
					),
				);
			} else if (d[1] === "Awaiting verification") {
				side.push(
					el(
						"p",
						{},
						"Publish this TXT record, then press Check. Until it is found, no request is made about the domain.",
					),
					el("pre", { class: "cmds" }, `_porchlight-challenge.${d[0]}  TXT  "porchlight-verify=…"`),
				);
			} else
				side.push(
					el("p", {}, d[3] + ". " + d[4] + "."),
					el("p", { class: "small" }, "This copy has the full scan for example.test only."),
				);
			out.push(el("div", { class: "split" }, list, el("div", {}, side)));
			return out;
		},
		cloudflare() {
			return [
				el("h5", {}, "Cloudflare"),
				el(
					"p",
					{ class: "small" },
					"Checks every domain in your Cloudflare account against built-in rules: SSL/TLS, DNS and email records, the firewall, and who can change the account. It only reads.",
				),
				el(
					"p",
					{ class: "small" },
					"Last audited 18 Dec 2026, 18:28 · 4 domains · user token, expiring 27 May 2027.",
				),
				el(
					"div",
					{ class: "metrics" },
					metric("Findings", "37"),
					metric("Could not check", "11"),
					metric("Passed", "55"),
					metric("Domains", "4"),
				),
				sevbar(0, 6, 13, 18),
				el(
					"div",
					{ class: "box" },
					el("h6", {}, "Fix what Porchlight can"),
					el(
						"p",
						{},
						"12 findings have a change Porchlight can make for you, across 4 domains. You see every request first and approve them once.",
					),
					el(
						"button",
						{ type: "button", class: "wbtn primary", onclick: () => setView({ sheet: "fix" }) },
						"Fix these…",
					),
				),
				el("h6", {}, "What is left, by fix"),
				CF.map(([s, t, n, why, how]) =>
					el(
						"div",
						{ class: "act" },
						el("h6", {}, sev(s), t, el("span", { class: "small" }, n)),
						el("p", {}, why),
						el("p", { class: "small" }, how),
					),
				),
			];
		},
		investigate() {
			return [
				el("h5", {}, "Investigate with a model"),
				el(
					"p",
					{ class: "small" },
					"A model plans an investigation of a domain you have proven you own, one step at a time, with three fixed tools: a DNS lookup, one HTTP request, one TCP connect. Requests wait for your approval.",
				),
				el(
					"div",
					{ class: "box" },
					el("h6", {}, "example.test: Finished"),
					el("p", {}, "Check how this domain's mail is protected against spoofing."),
					el("p", { class: "small" }, "Turn 5 of 10 · 4 actions run · sample-model"),
					el(
						"table",
						{},
						[
							["medium", "DMARC only reports: spoofed mail is still delivered"],
							["low", "SPF ends in ~all"],
							["info", "No security.txt"],
						].map(([s, t]) =>
							el(
								"tr",
								{},
								el("td", {}, s === "info" ? el("span", { class: "small" }, "Info") : sev(s)),
								el("td", {}, t),
								el(
									"td",
									{},
									el("button", { type: "button", class: "wbtn", disabled: true }, "Accept"),
								),
							),
						),
					),
					el(
						"div",
						{ class: "gen" },
						el("p", {}, "✦ Written by sample-model. Check it against the evidence."),
						el(
							"p",
							{},
							"Mail for example.test goes to one server. SPF soft-fails and DMARC only reports, so mail that pretends to come from the domain is still delivered.",
						),
					),
				),
			];
		},
		host() {
			return [
				el("h5", {}, "This Mac"),
				el(
					"p",
					{ class: "small" },
					"It only reads. It never changes a setting, asks for no password, and looks at no other computer.",
				),
				el("p", { class: "small" }, "Last checked 18 Dec 2026, 18:28 · macOS 27.1."),
				mark(
					"hcounts",
					el(
						"div",
						{ class: "metrics" },
						metric("Findings", "23"),
						metric("Could not check", "1"),
						metric("Passed", "5"),
					),
				),
				mark(
					"commands",
					el(
						"div",
						{ class: "box" },
						el("h6", {}, "Commands to fix these"),
						el(
							"p",
							{ class: "small" },
							"The repairs below that need no decision first, to paste into Terminal. Read each line before you run it: lines with sudo ask for your password.",
						),
						el("pre", { class: "cmds" }, HOST_CMDS),
						el(
							"button",
							{
								type: "button",
								class: "wbtn",
								onclick: (e) => {
									e.target.textContent = "Copied (in this copy, nothing is copied)";
								},
							},
							"Copy all",
						),
					),
				),
				mark(
					"checks",
					el(
						"div",
						{},
						["Updates", "Built-in protection"].map((g) =>
							el(
								"div",
								{},
								el("h6", {}, g),
								HOST.filter((x) => x[0] === g).map(([, s, t, d]) =>
									el(
										"div",
										{ class: "act" },
										el("h6", {}, sev(s), t),
										el("p", { class: "small" }, d),
									),
								),
							),
						),
					),
				),
			];
		},
		discussions(v) {
			const out = [
				el("h5", {}, "Discussions"),
				el(
					"p",
					{ class: "small" },
					"Every answer a model gave on these pages, kept on this computer so you can read it again and ask follow-up questions. A discussion never changes a finding.",
				),
			];
			const list = mark(
				"dlist",
				el(
					"div",
					{ class: "dlist" },
					DISCUSSIONS.map((d, i) =>
						el(
							"button",
							{
								type: "button",
								"aria-pressed": String(i === v.disc),
								onclick: () => setView({ disc: i === v.disc ? -1 : i }),
							},
							el("b", {}, d[0]),
							el("small", {}, d[1] + " · sample-model"),
						),
					),
				),
			);
			out.push(list);
			if (v.disc >= 0) {
				const d = DISCUSSIONS[v.disc];
				out.push(
					mark(
						"answer",
						el(
							"div",
							{ class: "box" },
							el("h6", {}, d[0]),
							d[2] ? el("p", {}, el("b", {}, "You: "), d[2]) : null,
							el(
								"div",
								{ class: "gen" },
								el("p", {}, "✦ Generated by sample-model. Check it against the findings."),
								d[3].map((t) => el("p", {}, t)),
							),
						),
					),
				);
			}
			return out;
		},
		activity() {
			return [
				el("h5", {}, "Activity"),
				el(
					"p",
					{ class: "small" },
					"What Porchlight is doing, as it happens: scans, audits and each change sent, an investigation step by step, models asked.",
				),
				el(
					"table",
					{},
					[
						["18:28:06", "Project started: acme-audit"],
						[
							"18:28:06",
							"Investigation of example.test started: sample-model, at most 12 turns, each request waits for your approval",
						],
						[
							"18:28:06",
							"Investigation of example.test, turn 1: dns_lookup AAAA example.test: ran",
						],
						["18:28:07", "Investigation of example.test, turn 2: dns_lookup CAA example.test: ran"],
					].map(([t, x]) => el("tr", {}, el("td", {}, el("code", {}, t)), el("td", {}, x))),
				),
			];
		},
		settings(v) {
			const choice = (label, i) => el("span", { class: i === v.model ? "on" : "" }, label);
			return [
				el("h5", {}, "Settings"),
				el("h6", {}, "Model"),
				el("p", { class: "small" }, "In use: sample-model at localhost:11434."),
				mark(
					"providers",
					el(
						"div",
						{},
						el("p", { class: "small" }, "On this computer"),
						el(
							"div",
							{ class: "radio" },
							choice("Ollama", 0),
							choice("Unsloth Studio", 1),
							choice("LM Studio", 2),
						),
						el("p", { class: "small" }, "On another computer"),
						el(
							"div",
							{ class: "radio" },
							choice("Ollama on another computer", 3),
							choice("Other model server", 4),
						),
						el(
							"p",
							{ class: "small" },
							"Through an API · sends data outside your machines when you ask",
						),
						el(
							"div",
							{ class: "radio" },
							choice("Claude", 5),
							choice("ChatGPT", 6),
							choice("Gemini", 7),
							choice("DeepSeek", 8),
						),
						el(
							"p",
							{ class: "small" },
							"It only ever sees what these pages show: never secret values, authors or emails.",
						),
					),
				),
				el("button", { type: "button", class: "wbtn", disabled: true }, "Send a test message"),
			];
		},
	};

	function detail(v, f) {
		if (f[6] !== "workflow")
			return el(
				"p",
				{ class: "small" },
				"In the page, every finding opens to its rule, dates, the repair step by step and your status and note; this copy has the workflow finding in full.",
			);
		const wrap = mark(
			"detail",
			el(
				"div",
				{},
				el(
					"dl",
					{},
					el("dt", {}, "Rule"),
					el("dd", {}, el("code", {}, "workflow-pr-target-checkout")),
					el("dt", {}, "First seen"),
					el("dd", {}, "On or before 2026-11-19"),
					el("dt", {}, "Due"),
					el("dd", {}, "Overdue by 23 days (due 2026-11-26)"),
				),
				el("b", {}, f[2]),
				el(
					"ol",
					{ class: "list" },
					el(
						"li",
						{},
						"Replace ",
						el("code", {}, "permissions: write-all"),
						" with only what the jobs need.",
					),
					el(
						"li",
						{},
						"Do not check out the pull request's code in a ",
						el("code", {}, "pull_request_target"),
						" workflow; use ",
						el("code", {}, "pull_request"),
						" to build or test it.",
					),
					el("li", {}, "Name each action by its full commit id."),
				),
			),
		);
		const out = [wrap];
		if (v.explained)
			out.push(
				mark(
					"answer",
					el(
						"div",
						{ class: "gen" },
						el("p", {}, "✦ Generated by sample-model. Check it against the findings."),
						EXPLAIN.map((t) => el("p", {}, t)),
					),
				),
			);
		else
			out.push(
				el(
					"button",
					{ type: "button", class: "wbtn", onclick: () => setView({ explained: true }) },
					"✦ Explain",
				),
			);
		out.push(
			mark(
				"status",
				el(
					"div",
					{ class: "box" },
					el("h6", {}, "Your status and note"),
					el(
						"select",
						{ "aria-label": "Status", onchange: (e) => setView({ status: e.target.value }) },
						["Open", "In progress", "Fixed", "Accepted risk", "False positive"].map((s) =>
							el("option", { selected: s === v.status }, s),
						),
					),
					el(
						"p",
						{ class: "small" },
						"Kept for this finding in later scans too. It never changes the finding's severity or the counts.",
					),
				),
			),
		);
		return el("div", {}, out);
	}

	function renderWindow() {
		const v = view(),
			win = $("win");
		const sb = el(
			"nav",
			{ class: "sb", "aria-label": "Porchlight pages" },
			el("div", { class: "mark" }, "PORCH", el("span", {}, "LIGHT")),
			el("div", { class: "proj" }, "Project", el("div", {}, "acme-audit")),
			PAGES.flatMap(([id, label, grp]) => [
				grp ? el("div", { class: "grp" }, grp) : null,
				el(
					"button",
					{
						type: "button",
						class: "nav",
						"aria-current": id === v.page ? "page" : null,
						onclick: () => setView({ page: id }),
					},
					label,
					id === "findings" ? el("i", {}, "154") : null,
				),
			]),
		);
		const main = el("div", { class: "main" }, PAGE[v.page](v));
		win.replaceChildren(
			el(
				"div",
				{ class: "chrome" },
				el("span", { class: "lights", "aria-hidden": "true" }, el("i"), el("i"), el("i")),
				el("span", { class: "addr" }, "127.0.0.1:4747/#/" + v.page),
			),
			el("div", { class: "app" }, sb, main),
		);
		if (v.sheet === "export") {
			win.append(
				el(
					"div",
					{ class: "overlay" },
					el(
						"div",
						{ class: "sheet", role: "dialog", "aria-label": "Repair roadmap export" },
						el(
							"header",
							{},
							el("b", {}, "porchlight-roadmap.md"),
							el(
								"p",
								{ class: "small" },
								"Export → Repair roadmap → Markdown: a checklist to paste into an issue (the start of it).",
							),
						),
						el("pre", {}, ROADMAP_MD),
						el(
							"footer",
							{},
							el("span", {}, "File paths and package names; never a secret's value."),
							el(
								"button",
								{ type: "button", class: "wbtn primary", onclick: () => setView({}) },
								"Close",
							),
						),
					),
				),
			);
		}
		if (v.sheet === "fix") {
			win.append(
				el(
					"div",
					{ class: "overlay" },
					el(
						"div",
						{ class: "sheet", role: "dialog", "aria-label": "Fix these" },
						el(
							"header",
							{},
							el("b", {}, "Fix these: 12 changes across 4 domains"),
							el(
								"p",
								{ class: "small" },
								"The page lists each change with its domain and the exact request. Nothing is sent until you approve.",
							),
						),
						el(
							"div",
							{ class: "body" },
							el("p", {}, "The 11 kinds of change Porchlight can make:"),
							el("h6", {}, "Settings that cannot break a site"),
							el(
								"ul",
								{ class: "list" },
								[
									"Turn on Always Use HTTPS",
									"Set the minimum TLS version to 1.2",
									"Turn on TLS 1.3",
									"Turn on Automatic HTTPS Rewrites",
									"Turn on Browser Integrity Check",
								].map((t) => el("li", {}, t)),
							),
							el("h6", {}, "With a warning, never ticked for you"),
							el(
								"ul",
								{ class: "list" },
								[
									"Set the encryption mode to Full (strict)",
									"Turn on HSTS for 6 months",
									"Turn on DNSSEC",
									"Turn on Bot Fight Mode",
									"Add a DMARC record that only reports",
								].map((t) => el("li", {}, t)),
							),
							el("h6", {}, "Records"),
							el("ul", { class: "list" }, el("li", {}, "Add Porchlight's ownership record")),
						),
						el(
							"footer",
							{},
							el("span", {}, "In this copy, nothing is sent."),
							el(
								"span",
								{},
								el(
									"button",
									{ type: "button", class: "wbtn", onclick: () => setView({}) },
									"Cancel",
								),
								el(
									"button",
									{ type: "button", class: "wbtn primary", disabled: true },
									"Approve and send",
								),
							),
						),
					),
				),
			);
		}
		const ring = main.querySelector(".ring");
		// Measured from the pane, not offsetTop: a ring inside a table counts from the table.
		if (ring)
			main.scrollTop = Math.max(
				0,
				main.scrollTop + ring.getBoundingClientRect().top - main.getBoundingClientRect().top - 12,
			);
	}

	function renderTasks() {
		[...$("taskbar").children].forEach((b, i) =>
			b.setAttribute("aria-pressed", String(i === task)),
		);
		const T = TASKS[task];
		$("steps").replaceChildren(
			...T.steps.map((s, k) => {
				const li = el(
					"li",
					{ class: k === step ? "on" : k < step ? "done" : "" },
					el(
						"button",
						{
							type: "button",
							class: "head",
							"aria-current": k === step ? "step" : null,
							onclick: () => {
								step = k;
								ov = null;
								renderTasks();
							},
						},
						el("span", { class: "n" }, k + 1),
						el("b", {}, s[0]),
					),
				);
				if (k === step) {
					li.append(el("p", {}, s[1]));
					if (taskCmd && s[2]) li.append(el("pre", { class: "term" }, s[2]));
				}
				return li;
			}),
		);
		$("tprev").disabled = step === 0;
		$("tnext").disabled = step === T.steps.length - 1;
		$("tcmd").setAttribute("aria-pressed", String(taskCmd));
		renderWindow();
	}
	function stepTask(d) {
		const n = TASKS[task].steps.length;
		step = Math.max(0, Math.min(n - 1, step + d));
		ov = null;
		renderTasks();
	}
	$("tprev").addEventListener("click", () => stepTask(-1));
	$("tnext").addEventListener("click", () => stepTask(1));
	$("tcmd").addEventListener("click", () => {
		taskCmd = !taskCmd;
		renderTasks();
	});
	renderTasks();

	// Arrow keys (and a clicker's Page Up and Page Down) step whichever part is on screen.
	document.addEventListener("keydown", (e) => {
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		const d = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key];
		if (!d) return;
		const t = e.target;
		if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
		const inView = (n) => {
			const r = n.getBoundingClientRect();
			return r.bottom > 80 && r.top < innerHeight - 80;
		};
		if (inView($("how")) || inView($("screen"))) {
			e.preventDefault();
			go(pos + d);
		} else if (inView($("win"))) {
			e.preventDefault();
			stepTask(d);
		}
	});

	// Narrow screens: label each table cell with its column for the stacked layout.
	for (const c of document.querySelectorAll(".stack td:not([data-l])")) {
		let i = 0,
			p = c;
		while ((p = p.previousElementSibling)) i += p.colSpan;
		c.dataset.l = c.closest("table").rows[0].cells[i]?.textContent || "";
	}
}
