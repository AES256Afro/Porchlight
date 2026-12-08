// The demo's own script, served beside the page's files and never part of Porchlight itself. It adds
// the switch between the demo's two recordings (Porchlight before anything is set up, and Porchlight
// with sample results from a made-up account, computer and model): in the note on every page, and in
// a strip below the pages that are empty until something is set up. In the sample recording it also
// shows, under Settings, what the project in use has in its folder.
//
// The choice is a session cookie this script sets and the Worker reads; nothing is kept on the
// server. Every element is built with DOM calls and textContent, never from a string of markup.
//
// Not type-checked with the Worker: this folder's types are a Worker's, which has no document.

const WORLD_COOKIE = "porchlight_demo_world";
const PROJECT_COOKIE = "porchlight_demo_project";

/** The pages that show little or nothing until a token, a model or a check is there. */
const EMPTY_PAGES = new Set([
	"cloudflare",
	"investigate",
	"host",
	"discussions",
	"activity",
	"settings",
]);

/** @param {string} name @returns {string | null} */
function cookie(name) {
	for (const part of document.cookie.split(";")) {
		const at = part.indexOf("=");
		if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
	}
	return null;
}

const sample = cookie(WORLD_COOKIE) === "sample";

/**
 * @param {string} tag
 * @param {Record<string, string>} attributes
 * @param {(Node | string)[]} children
 */
function el(tag, attributes, ...children) {
	const node = document.createElement(tag);
	for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
	for (const child of children)
		node.append(typeof child === "string" ? document.createTextNode(child) : child);
	return node;
}

/** The section of the page the address names, as app.js reads it. */
function section() {
	return /^#\/([a-z-]+)/.exec(location.hash)?.[1] ?? "overview";
}

/** Changes the recording and loads the same section again from it. */
function switchWorld() {
	// A session cookie: the demo opens on the empty pages again in a new browser session.
	document.cookie = sample
		? `${WORLD_COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax`
		: `${WORLD_COOKIE}=sample; Path=/; Secure; SameSite=Lax`;
	// The projects belong to one recording, so the choice of one does not carry over.
	document.cookie = `${PROJECT_COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax`;
	// One investigation or one discussion exists in one recording only: go to the section's own page.
	location.hash = `#/${section()}`;
	location.reload();
}

/** @param {string} className */
function switchButton(className) {
	const button = el(
		"button",
		{ type: "button", class: className },
		sample ? "Back to the empty pages" : "Show sample results",
	);
	button.addEventListener("click", switchWorld);
	return button;
}

// The note, on every page: which recording this is, and the switch.
const note = document.getElementById("demo-note");
if (note) {
	note.append(
		el(
			"p",
			{ class: "demo-world" },
			sample
				? "Showing sample results from a made-up account, computer and model."
				: "Showing Porchlight before anything is set up.",
		),
		switchButton("button demo-switch"),
	);
}

/** @typedef {{ name: string, parts: { part: string, files: string[] }[], log: string }} ProjectFolder */

/** What each sample project's folder holds, by project id. Asked for once, in the sample recording only. */
let folders = /** @type {Record<string, ProjectFolder> | null} */ (null);
if (sample) {
	void fetch("/demo-projects.json")
		.then((response) => response.json())
		.then((data) => {
			folders = data;
			place();
		})
		.catch(() => {});
}

/** The project in use: the one chosen here, else the one the page's own selector shows. */
function projectInUse() {
	const chosen = cookie(PROJECT_COOKIE);
	if (chosen) return chosen;
	const select = /** @type {HTMLSelectElement | null} */ (
		document.getElementById("project-select")
	);
	return select?.value ?? "";
}

/**
 * Demo only: the files Porchlight wrote in the project's folder while the recording was made. The
 * product shows a project's folder in Finder; a visitor has no folder to open.
 *
 * @param {string} id
 */
function projectPanel(id) {
	const folder = folders?.[id];
	if (!folder) return null;
	const list = el("ul", { class: "demo-files" });
	for (const { part, files } of folder.parts) {
		for (const file of files)
			list.append(el("li", {}, el("code", {}, `Porchlight/${part}/${file}`)));
	}
	return el(
		"div",
		{ class: "demo-project" },
		el("h3", {}, `What the project ${folder.name} holds`),
		el(
			"p",
			{},
			"Choosing a project decides where Porchlight saves exports, discussion transcripts and its log. It does not change which scan or audit the pages show. These are the files it wrote in this project's folder while the sample results were made. Choose another project at the top of the sidebar to see its folder.",
		),
		list,
		el("h3", {}, "Its log"),
		el("pre", { class: "demo-log", tabindex: "0" }, folder.log.trimEnd()),
	);
}

const view = document.getElementById("view");
/** The strip on the page now, and what it was made for, so it is made again only when that changes. */
let strip = /** @type {HTMLElement | null} */ (null);
let stripFor = "";

/** Puts the strip below the page's own content, where the page is one that is empty until set up. */
function place() {
	if (!view) return;
	const page = section();
	// Not while the first page is loading, and not on the page that asks for a key.
	const wanted = EMPTY_PAGES.has(page) && view.querySelector(":scope > .view-slot") !== null;
	const project = sample && page === "settings" ? projectInUse() : "";
	const key = wanted ? `${page} ${project} ${folders ? 1 : 0}` : "";
	if (key !== stripFor) {
		strip?.remove();
		strip = null;
		stripFor = key;
		if (wanted) {
			const panel = project ? projectPanel(project) : null;
			strip = el(
				"aside",
				{ class: "demo-strip", "aria-label": "About this demo page" },
				el(
					"div",
					{ class: "demo-strip-box" },
					el(
						"p",
						{},
						el("strong", {}, "Demo. "),
						sample
							? "These are sample results from a made-up account, computer and model. Nothing here was read from a real system, and the model's answers were written for the demo."
							: "This is the page before anything is set up. The demo also has sample results, from a made-up account, computer and model.",
					),
					switchButton("button"),
					...(panel ? [panel] : []),
				),
			);
		}
	}
	// The page replaces its content on every navigation, which takes the strip out with it.
	if (strip && view.lastElementChild !== strip) view.append(strip);
}

if (view) {
	new MutationObserver(place).observe(view, { childList: true });
	// The project in use changes without the page being drawn again.
	document.addEventListener("change", () => setTimeout(place, 400));
	document.addEventListener("click", () => setTimeout(place, 400));
	place();
}
