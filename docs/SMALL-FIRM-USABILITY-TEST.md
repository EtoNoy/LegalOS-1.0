# Small-firm LegalOS usability test

**Audience:** Australian law firms with 1–3 practising lawyers  
**Initial validation environment:** Frontline Lawyers  
**Status:** Test script prepared; no lawyer sessions have been conducted yet.

## Purpose

Find out whether a lawyer can understand LegalOS and complete everyday practice work without coaching. This is a usability test, not a feature demonstration. The moderator should observe where the user hesitates, misunderstands a label, repeats information, loses context or cannot recover from an error.

Do not claim the product is easy to use until representative users have completed these tasks.

## Safety and test setup

- Use a separate test/staging environment and synthetic records only. Never enter real client names, contact details, allegations, evidence, privileged communications or financial data into an unapproved environment.
- Use an Australian small-firm scenario with one owner/solicitor and, if available, a second lawyer or staff member.
- Prepare synthetic clients, enquiries, matters, documents, tasks, dates and invoices. Include at least one existing contact that can trigger an email/phone duplicate hint.
- Use test documents that contain no real personal or confidential information.
- Do not send real emails, notifications, invoices or payment requests. Draft-only financial actions are sufficient.
- Confirm the test environment's region and permissions before entering any data, even synthetic data.

## Moderator instructions

1. Explain that the software is being tested, not the user's ability.
2. Ask the participant to think aloud: say what they expect, what they are looking for and what they find confusing.
3. Give the task only. Do not tell them which menu, button or page to use.
4. Do not rescue them immediately. If they become stuck, record the point and allow a reasonable attempt before offering a neutral prompt.
5. Record completion, time, assistance, wrong turns, duplicate entry, errors and confidence.
6. Ask the participant to explain what they think a status or number means; do not assume a click means they understood it.

## Test tasks

### A. Start the day

**Prompt:** “You have just opened LegalOS. Work out what needs your attention today.”

Observe whether the participant can identify:
- Urgent enquiries and what action is expected.
- Past scheduled dates without an outcome.
- Overdue tasks and upcoming dates.
- Matters that have no next task or future date.
- Outstanding and overdue invoice balances, including their currencies.

Ask: “Which three things would you deal with first, and why?”

### B. Capture a new enquiry

**Prompt:** “A person has just phoned the firm about a criminal matter. Record the enquiry so the firm can follow it up.”

Observe whether the participant can:
- Find the correct action without searching through unrelated screens.
- Record the person's name, contact details, source, priority and a short note.
- Understand the duplicate hint when a synthetic email or phone number matches an existing record.
- Understand that this creates an enquiry, not a client or matter.
- Understand that the conflict check remains **Not started** and must be completed separately.

Do not treat the duplicate hint as a conflict check.

### C. Review and progress an enquiry

**Prompt:** “Find the enquiry you just recorded. Work out what must happen before it can become a client and progress it as far as the test workflow permits.”

Observe whether the participant understands:
- Enquiry status and assignment.
- Where to review contact history and notes.
- Where the conflict-check status is recorded.
- What information is carried forward when an enquiry is converted.
- Whether the system clearly distinguishes a person, client and matter.

Do not bypass the firm's conflict-check procedure. Use only the approved synthetic test process.

### D. Create and understand a matter

**Prompt:** “Create a matter for the test client and make sure you can tell which client it belongs to.”

Observe whether the participant can:
- Create the matter from the right context.
- Recognise the client and matter relationship.
- Identify the matter's status, reference and next action.
- Understand which information is shared and which is matter-specific.

### E. File and retrieve a document

**Prompt:** “Add the supplied synthetic document to the correct matter. Then find it again.”

Observe whether the participant can:
- Identify the correct matter and folder.
- Understand whether the document is still uploading or available.
- Find the document using search or the matter workspace.
- Understand its version and access context.
- Recover from an ordinary validation or upload error without losing their work.

Do not use real evidence or privileged documents.

### F. Add a date or deadline

**Prompt:** “Record the next synthetic court date or filing deadline.”

Observe whether the participant can:
- Distinguish a court event from a filing/disclosure deadline.
- Select the right event type.
- Enter the date, time and relevant location or court.
- Understand the timezone displayed.
- Find the date again from the matter and calendar.

### G. Create and assign a task

**Prompt:** “Create a task for the matter, give it a due date and assign it to the appropriate team member.”

Observe whether the participant can:
- Create the task in the correct matter context.
- Identify the assignee and due date.
- Understand whether it is open, overdue or complete.
- Find it later from the matter and task workspace.

### H. Record time and prepare a draft invoice

**Prompt:** “Record a short synthetic time entry against the matter, then prepare a draft invoice.”

Observe whether the participant can:
- Record time without entering the matter details twice.
- Find the time entry in the matter and billing workflow.
- Create a draft invoice for the correct client/matter.
- Understand the invoice currency and amounts.
- Recognise that a draft has not been issued or sent.

Do not issue or send invoices or record real payments during this test.

### I. Find the matter again

**Prompt:** “Return to this matter as if you had not worked on it for several days. Explain its current position and what should happen next.”

Observe whether the participant can find:
- Client and matter identity.
- Current status and next action.
- Upcoming dates and open tasks.
- Key documents and recent activity.
- Time and draft billing information.

## Observation record

Complete one row per task. Do not infer success from a completed click; confirm the participant understood the result.

| Task | Completed without help? | Time | Hesitation / wrong turns | Duplicate entry or errors | Confidence (1–5) |
|---|---|---|---|---|---|
| Start the day | | | | | |
| Capture enquiry | | | | | |
| Progress enquiry | | | | | |
| Create matter | | | | | |
| File and retrieve document | | | | | |
| Add date or deadline | | | | | |
| Create and assign task | | | | | |
| Record time and draft invoice | | | | | |
| Find matter again | | | | | |

## Questions after the tasks

- Which part felt most obvious?
- Which part was hardest to understand?
- Where did you expect something to be but could not find it?
- Did any label or status mean something different from what you expected?
- Where did you have to enter the same information more than once?
- Did you ever feel unsure which client, matter or firm you were working in?
- Which screen would you change first?
- What would stop you using LegalOS every day?

## How to prioritise findings

For each issue, record:
- **Impact:** Does it block work, create a risk, cause rework or merely feel untidy?
- **Frequency:** Did it happen once or repeatedly?
- **Consequence:** Could it cause a missed deadline, wrong-client action, duplicate record, billing error or privacy breach?
- **Evidence:** What did the participant actually do or say?

Fix security, privacy, wrong-record and misleading-financial-information risks before cosmetic friction. For ordinary usability issues, prioritise problems that block a common task or repeatedly confuse the participant.

Run the same tasks again after changes. Compare the observations rather than relying on general impressions.

## Completion rule

A session is evidence, not a product-wide verdict. Repeat with representative users and roles. Keep the route-by-route authenticated browser review and real-user testing open until the core tasks have been observed end to end.
