# Paste this into the "Weekday morning brief" conversation

Please update this scheduled task's instructions and turn it back on. Keep everything as it is, and add the CRM like this:

**New step after "Gather": CRM.** My CRM is the Audion CRM artifact https://claude.ai/artifact/Cp2N7gyrF2tmCpXp2yUbQC (slug 5fa552b5-6186-4d1a-841e-1c92cb313d21). Read its database with the artifacts db tools: collections `contacts`, `prospects`, `deals`, and the doc `meta/settings`.
- A contact has first, lastName, email, company, type (Client/Prospect/Lead/Crew/Talent/Other), last (YYYY-MM-DD of last contact), lastBy ("me" or "them"), next (follow-up date), nextNote, cadence (days; defaults Client 60, Prospect 21, Lead 7, others none) and log.
- A prospect has company, why, stage (To contact/Reached out/Talking/Proposal/Won/Not now), nextAction, nextDate, and people (name, role, link, email, status todo/sent/replied/meeting/nofit, note, sentAt).

a) **Update last contact from the mail you scanned.** For each CRM contact in a thread since the last brief, if that message is newer than their `last`, merge `{last, lastBy}` into the contact. lastBy is "me" when the sender is @audionllc.com or trae@traeaustinstanley.com, otherwise "them". Use db_write merge with the document's ifVersion, one call at a time, and change nothing else.

b) **Work out today's CRM list:**
- contacts whose `next` is today or earlier
- "they wrote last": contacts with lastBy "them" in the last 45 days and no `next`
- "going cold": contacts past their cadence with no `next` (clients first, at most 5)
- prospects not Won/Not now whose nextDate is today or earlier
- the weekly outreach count: people with `sentAt` in the last 7 days, against `meta/settings.weekly`

c) **Prospect replies:** if a prospect's person replied by email, say so in the brief, but don't change their status; I do that in the CRM.

**Drafts:** also draft a short friendly check-in, as a new Gmail draft, for at most 2 going-cold clients. Never draft for prospects, and never send.

**To-do list:** replace the old "Cold outreach" section with a short "Clients & prospects" section. It should list today's CRM items (at most 8, most urgent first), each linking to https://claude.ai/artifact/Cp2N7gyrF2tmCpXp2yUbQC#today, plus the weekly count ("3 of 10 new people reached this week"). Stop linking the old Audion Pipeline page, because the CRM replaced it.

**Brief and thread message:** add a "Clients & prospects" part with those counts and the CRM link, and include how many CRM follow-ups are due in the short thread message.
