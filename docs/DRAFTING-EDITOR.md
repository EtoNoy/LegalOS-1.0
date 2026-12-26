# Drafting editor decision · 26 December 2026

Keep [TipTap](https://tiptap.dev/docs/editor/getting-started/overview) for the current release. Its structured documents and selection model already support private revisions, autosave and manual approval of AI changes. The expanded schema accepts existing paragraphs and headings as well as supported font marks, alignment and lists. Word export uses the docx library on demand in the browser. No document content needs a third-party conversion service.

| Option | Fit | Remaining decision |
| --- | --- | --- |
| TipTap | Direct control of the editor, evidence panel and proposal workflow | Complex pagination, import and revisions require additional work |
| [ONLYOFFICE Docs Developer](https://www.onlyoffice.com/developer-edition.aspx) | Candidate for embedded office editing | Evaluate document-server deployment, access tokens, storage callbacks, costs and licence |
| [Syncfusion React DOCX Editor](https://help.syncfusion.com/document-processing/word/word-processor/react/getting-started) | Candidate for Word-style page layout | Evaluate conversion services, residency, licence eligibility and AI selection integration |

This was a documentation and integration review. Only TipTap was built and tested. Before changing engines, compare representative synthetic affidavits, letters and submissions in Microsoft Word. Check headers, footnotes, numbered paragraphs, tables, tracked changes, page breaks, edits and reopening. Include failed saves and access revocation. Treat loss of legal content or reviewer history as a blocker.

## Release scope

The editor flows one editable document across horizontal A4 pages. Scroll sideways or use Previous page and Next page. Zoom changes the display scale. Layout offers three margin presets, a 60-character header and footer and optional current and total page numbers. Insert a manual break outside lists and tables with Ctrl/Cmd+Enter. Browser columns determine line breaks using installed fonts. Check print preview in Chromium with browser headers disabled, A4 paper and default scaling. Other browsers may lack margin boxes. Word and printer drivers can reflow text.

Insert a 3 × 3 table and use Insert inside it to add or delete rows or columns. Tables are rectangular with up to 32 columns. Picture accepts local JPEG or PNG up to 8 MiB and flattens transparency onto white. It stores a scaled JPEG in the revision. The 240,000-byte draft limit includes pictures. Use small illustrations. Keep originals in Documents.

Starters are editable outlines with placeholders. They are not approved firm precedents or prescribed court forms. Sources shows current indexed claims and review labels subject to existing access controls. A solicitor must review all factual statements and decide what to include in the document.

## Word integration and capability review — 26 December 2026

The following updates supersede the import and formatting limits above. The native editor is TipTap. LegalOS is not running Microsoft Word. The Word for the web service description and desktop application descriptions are the basis for the feature groups below. Features vary by Word edition and licence.

### Integration choices

1. [Word add-in](https://learn.microsoft.com/en-us/office/dev/add-ins/word/word-add-ins-programming-overview). Recommended next integration prototype for lawyers who need exact Word behaviour. Word hosts a LegalOS task pane. Use Office.js to request only the selected text with explicit consent, authenticate the user to LegalOS, choose an authorised matter, review sources and propose an edit. Recheck both access and the selection before inserting. Test in Word for Windows, macOS and web with a development tenant. No add-in is installed.
2. [Microsoft 365 for the web](https://learn.microsoft.com/en-us/microsoft-365/cloud-storage-partner-program/online/overview). Embedding Word requires Cloud Storage Partner Program eligibility, individual Microsoft review, WOPI implementation, domain control and eligible licences for editing. Microsoft describes a cloud storage business serving multiple external customers. Eligibility of LegalOS is unconfirmed. Check this before committing to WOPI work. Review data processing, residency, file tokens, proof keys, locks, version conflict handling and revocation before any pilot. A consumer account or an API key does not grant this integration.

### Feature coverage

| Area | LegalOS today | Further Word capabilities to evaluate |
| --- | --- | --- |
| Files | New drafts, DOCX body import, DOCX export, browser print/PDF, autosave and history | Full-fidelity reopen, document recovery, legacy formats, document comparison |
| Home | Fonts, sizes, colour, yellow highlight, bold, italic, underline, strike, scripts, headings, clear formatting, undo/redo | Format painter, style gallery, clipboard options, case conversion |
| Paragraphs | Alignment, spacing, left indent, lists | Tab stops, hanging indents, numbering rules, widow and orphan control |
| Insert | Dates, symbols, signature lines, editable tables, pictures, manual page breaks | Merged cells, floating pictures, shapes, links, charts, equations, content controls |
| Design and layout | Live A4 pages, margin presets, ruler, repeating header and footer, page numbers, print | Draggable rulers, sections, orientation, themes, different first page |
| References | Heading navigation and indexed evidence | Footnotes, endnotes, captions, cross-references, authorities, citations and contents tables |
| Review | Exact case-sensitive find and single replacement inside a text run, AI suggestions, manual acceptance, version restore | Comments, tasks, tracked changes, accept/reject by author, compare, translation, accessibility and editorial checks |
| View | Zoom, panel toggle, reading focus, live word count | Side-by-side pages, split view, immersive reader, formatting marks |
| Automation | Legal starters and contextual assistant | Firm precedents, mail merge, reusable fields, dictation, transcription and automation APIs |
| Collaboration and security | Matter access, shared drafts and conflict detection | Real-time co-authoring, sensitivity labels, restricted editing, document inspection and signing |

Sources include [Word for the web](https://learn.microsoft.com/en-us/office365/servicedescriptions/office-online-service-description/word-online) and [Office applications](https://learn.microsoft.com/en-us/office365/servicedescriptions/office-applications-service-description/office-applications). This is a capability comparison, not an exhaustive implementation of desktop Word.

### Import and evidence

From Drafting choose a matter, then **Import Word**. Review the warning and open a new working copy. Only the converted draft goes through the existing save flow. Import reads local .docx files up to 12 MiB and limits expanded selected XML and JPEG data to 4 MB. Direct text formatting and common headings are supported. Check numbering, custom styles, simple tables and unsupported formatting against the original. Simple rectangular tables, standalone page breaks, small standalone embedded JPEGs and basic single-section running text can survive conversion. Complex tables can flatten. Comments, notes, floating or inline media and additional sections may be lost. Resolve tracked changes and convert fields to text in a copy first. Never overwrite the original on the strength of a conversion.

Choose **Sources → Load sources**. Select up to five live approved or corrected facts and review their values in **Assistant**. Selections stay active for subsequent requests until cleared or the editor closes. Only selected fact strings are added to the existing provider payload. Source filenames, versions, reviewer identifiers and uncorrected values are excluded from this additional context. Reload after changes. A review or page change can invalidate a selection. The server checks the graph before and after generation and records the relevant document versions. The editor rechecks before applying. These checks do not validate the resulting legal analysis. Provenance is displayed during review, not embedded in exported Word files.
