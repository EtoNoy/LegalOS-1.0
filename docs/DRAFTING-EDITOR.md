# Drafting editor decision · 26 December 2026

Keep [TipTap](https://tiptap.dev/docs/editor/getting-started/overview) for the current release. Its structured documents and selection model already support private revisions, autosave and manual approval of AI changes. The expanded schema accepts existing paragraphs and headings as well as supported font marks, alignment and lists. Word export uses the docx library on demand in the browser. No document content needs a third-party conversion service.

| Option | Fit | Remaining decision |
| --- | --- | --- |
| TipTap | Direct control of the editor, evidence panel and proposal workflow | Complex pagination, import and revisions require additional work |
| [ONLYOFFICE Docs Developer](https://www.onlyoffice.com/developer-edition.aspx) | Candidate for embedded office editing | Evaluate document-server deployment, access tokens, storage callbacks, costs and licence |
| [Syncfusion React DOCX Editor](https://help.syncfusion.com/document-processing/word/word-processor/react/getting-started) | Candidate for Word-style page layout | Evaluate conversion services, residency, licence eligibility and AI selection integration |

This was a documentation and integration review. Only TipTap was built and tested. Before changing engines, compare representative synthetic affidavits, letters and submissions in Microsoft Word. Check headers, footnotes, numbered paragraphs, tables, tracked changes, page breaks, edits and reopening. Include failed saves and access revocation. Treat loss of legal content or reviewer history as a blocker.

## Release scope

The editor shows a continuous sheet with A4 proportions, responsive margins and zoom. Print uses browser pagination with A4 styling. Select Save as PDF in the print dialog where supported. Word export captures the current editor content, including unsaved edits, without the source panel. Native lists export as Word numbering or bullets. Exact fonts and pagination depend on the viewing environment. Imported HTML styling is stripped on paste. DOCX import, continuous synchronisation with Word, tracked revisions and filing as evidence are outstanding.

Starters are editable outlines with placeholders. They are not approved firm precedents or prescribed court forms. Sources shows current indexed claims and review labels subject to existing access controls. A solicitor must review all factual statements and decide what to include in the document.
