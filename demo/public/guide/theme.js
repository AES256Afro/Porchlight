// Loaded in <head> without defer, so the choice is applied before the page draws. The guide
// starts in light whatever the system setting (the owner's call for getnerp demos); the toggle
// switches to dark and the choice is kept for every page on this address.
{
	const root = document.documentElement;
	const KEY = "theme";
	root.dataset.theme = "light";
	try {
		const saved = localStorage.getItem(KEY);
		if (saved === "light" || saved === "dark") root.dataset.theme = saved;
	} catch {}

	const current = () => root.dataset.theme;

	const sync = () => {
		const button = document.getElementById("theme-toggle");
		if (!button) return;
		const mode = current();
		const label = mode === "dark" ? "Switch to light mode" : "Switch to dark mode";
		button.dataset.mode = mode;
		button.setAttribute("aria-label", label);
		button.title = label;
	};

	document.addEventListener("DOMContentLoaded", () => {
		const button = document.getElementById("theme-toggle");
		if (!button) return;
		button.hidden = false;
		button.addEventListener("click", () => {
			const next = current() === "dark" ? "light" : "dark";
			root.dataset.theme = next;
			try {
				localStorage.setItem(KEY, next);
			} catch {}
			sync();
		});
		sync();
	});
}
