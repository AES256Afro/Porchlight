// The owner's status and note for a monitored domain's findings (invariant 17): kept beside the
// monitor's report, never in it, by the domain and the finding's ID, so they carry over to later scans.
// They never change a finding, its severity, a count, an alert or an export. Only "open" and "accepted"
// are offered: the monitor sees a repair for itself on the next scan.
import { asciiDomain } from "../../investigate/scope.ts";
import type { MonitorReport } from "../../roadmap/domains.ts";
import { notesForPage, setNotes } from "../../repos/history.ts";
import type { FindingNote } from "../../../ui/tracking.js";
import type { ServerContext } from "../context.ts";
import type { Call } from "../gate.ts";
import { bodyObject, DOMAIN_PATTERN, HttpError, sendJson } from "../http.ts";
import { otherMethods, type Route } from "../router.ts";
import { noteSource, noteText, untilField } from "./notes.ts";

/** The most findings of one domain set at once: a grouped row of missing headers is several. */
const MAX_DOMAIN_NOTES = 100;

/** A domain finding's key in the notes file. The monitor's IDs already name the host; the domain keeps two domains' IDs apart. */
export function domainNoteKey(domain: string, id: string): string {
	return `${domain}\n${id}`;
}

/**
 * The owner's notes on the findings of one domain's report, by finding ID. A notes file that cannot be
 * read gives none and says why, so the report is still shown.
 */
export async function domainNotesFor(path: string, domain: string, report: Pick<MonitorReport, "findings">): Promise<{ notes: Record<string, FindingNote>; problem?: string }> {
	const { notes: all, problem } = await notesForPage(path);
	const notes: Record<string, FindingNote> = {};
	for (const finding of report.findings) {
		const note = all[domainNoteKey(domain, finding.id)];
		if (note) notes[finding.id] = note;
	}
	return { notes, ...(problem ? { problem } : {}) };
}

export function domainNoteRoutes(ctx: ServerContext, latestDomainReport: (domain: string) => Promise<MonitorReport>): Route[] {
	const { domainNotesPath, log } = ctx;

	async function setDomainNotes({ res, body, gate }: Call): Promise<void> {
		const fields = bodyObject(body);
		const domain = typeof fields.domain === "string" ? asciiDomain(fields.domain.trim().toLowerCase()) : "";
		if (!DOMAIN_PATTERN.test(domain)) throw new HttpError(400, "Invalid domain name");
		const status = fields.status;
		if (status !== "open" && status !== "accepted") throw new HttpError(400, "Choose accepted or open");
		const note = noteText(fields);
		const until = untilField(fields);
		const ids = fields.findings;
		if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_DOMAIN_NOTES || !ids.every((id) => typeof id === "string" && id.length > 0 && id.length <= 1000)) {
			throw new HttpError(400, `Choose from 1 to ${MAX_DOMAIN_NOTES} findings`);
		}
		// Only a finding the latest scan holds: a note is never kept for something the page did not show.
		const report = await latestDomainReport(domain);
		const known = new Set(report.findings.map((finding) => finding.id));
		if (!ids.every((id) => known.has(id))) throw new HttpError(404, "That finding is not in the domain's latest scan. Reload the page to see the current one.");
		const saved = await setNotes(
			domainNotesPath,
			ids.map((id) => domainNoteKey(domain, id)),
			status,
			note,
			new Date(),
			until,
			noteSource(gate),
		);
		const count = ids.length === 1 ? "1 finding" : `${ids.length} findings`;
		log(status === "accepted" ? `Accepted the risk of ${count} on ${domain}${until ? ` until ${until}` : ""}` : `Reopened ${count} on ${domain}`);
		return sendJson(res, 200, { notes: Object.fromEntries(ids.map((id, index) => [id, saved[index] ?? null])) });
	}

	return [["POST /api/domain-notes", setDomainNotes], otherMethods(["/api/domain-notes"])];
}
