# Drafting capability register

January 2027 · Word specification sections 1–23. Line ranges refer to the supplied source. Each row covers the features in that range. Treat every requirement beyond the recorded subset as open. “Open” includes unverified capabilities. This is a planning register, not a certification of parity.

| Specification | Source lines | Implemented subset and constraints |
|---|---|---|
| 1.1 Creating documents | 23–38 | Blank, searchable outlines, named copies, DOCX and TXT. PDF conversion and custom firm templates remain open. |
| 1.2 Document formats | 40–57 | DOCX subset, UTF-8 TXT and browser PDF output. Macro-enabled and legacy Office formats remain outside the parser. |
| 1.3 Saving and document management | 59–91 | Matter saves, autosave, conflicts, manual copies, version restore and downloads. No offline recovery guarantee. |
| 1.4 Document navigation and organisation | 93–122 | Matter library, heading search, filtered outline, reference index and jump to page. |
| 2.1 Font families and typefaces | 124–165 | Allowlisted typefaces. Client font availability affects rendering. No font embedding. |
| 2.2 Font size | 167–205 | Presets, grow and shrink, direct numeric entry from 6 to 144 pt in half-point steps. |
| 2.3 Basic font styling | 207–232 | Bold, italic, underline, strike, scripts, five case transformations and clear formatting. Small caps remain open. |
| 2.4 Font colour | 234–267 | Colour picker and DOCX RGB. Theme and recent palettes remain open. |
| 2.5 Text highlighting | 269–285 | Yellow highlight only. |
| 2.6 Advanced character spacing | 287–339 | Tracking in twentieths of a point with presets. No scale or kerning controls. |
| 2.7 Text effects and typography | 341–358 | Open |
| 2.8 Text selection and formatting behaviour | 360–376 | Character format painter, selections across marks and clear formatting. Rich HTML paste is deliberately restricted. |
| 2.9 Word spacing | 378–406 | Open |
| 3.1 Text alignment | 408–416 | Left, centre, right and justified. |
| 3.2 Line spacing | 418–441 | Four relative line heights. Exact point heights remain open. |
| 3.3 Paragraph spacing | 443–464 | Before and after in points. |
| 3.4 Indentation | 466–487 | Left, right, first-line and hanging indents. No draggable handles. |
| 3.5 Tabs and tab stops | 489–504 | Open |
| 3.6 Pagination and paragraph flow | 506–521 | Keep with next, keep lines together and page breaks. Browser pagination can differ from Word. |
| 3.7 Paragraph borders | 523–541 | Open |
| 3.8 Paragraph shading | 543–551 | Open |
| 3.9 Formatting marks | 553–579 | Open |
| 4.1 Bulleted lists | 581–598 | Basic bullet lists, indentation and nested item controls. |
| 4.2 Numbered lists | 600–614 | Editable start numbers, letters, decimal and Roman styles. |
| 4.3 Multilevel numbering | 616–652 | Promote and demote, nested DOCX levels. Check interrupted lists and overrides. |
| 4.4 Legal-document numbering | 654–683 | Nested paragraph numbering. Compound labels and automatic legal cross-references remain open. |
| 5.1 Paper sizes | 685–719 | A4, A3, US Letter, Legal and custom dimensions of 180–500 mm per side. |
| 5.2 Page orientation | 721–727 | Portrait or landscape for the whole document. |
| 5.3 Page margins | 729–743 | Three symmetric presets. |
| 5.4 Gutter and binding | 745–751 | Open |
| 5.5 Columns | 753–768 | Open |
| 5.6 Page breaks | 770–778 | Manual and automatic breaks. Check imported inline breaks. |
| 5.7 Section breaks | 780–801 | Open |
| 5.8 Page backgrounds | 803–820 | Open |
| 5.9 Page layout measurements | 822–842 | Metric paper dimensions, centimetre ruler and point spacing. |
| 6.1 Headers | 844–863 | Single text header, 60 characters. |
| 6.2 Footers | 865–876 | Single text footer, 60 characters. |
| 6.3 Page numbering | 878–913 | Current and total pages. Section resets remain open. |
| 6.4 Automatic document information | 915–940 | Page fields only. Other document fields need a typed model. |
| 7.1 Built-in styles | 942–971 | Normal and heading levels 1–6. |
| 7.2 Custom styles | 973–991 | Open |
| 7.3 Style configuration | 993–1017 | Open |
| 7.4 Themes | 1019–1036 | Open |
| 7.5 Global formatting | 1038–1054 | Open |
| 8.1 Table creation | 1056–1066 | Configurable rectangular grid with optional heading row. |
| 8.2 Row and column management | 1068–1089 | Insert before and after, delete, toggle header. Stored maximum 32 columns. |
| 8.3 Cell management | 1091–1106 | Text and alignment in rectangular cells. Merges and splits remain open. |
| 8.4 Table formatting | 1108–1126 | Header shading and basic borders. |
| 8.5 Table pagination | 1128–1136 | DOCX repeat header and row keep settings. Check tables taller than a page. |
| 8.6 Table content | 1138–1148 | Text, lists and paragraph formatting. Nested content fidelity needs testing. |
| 8.7 Table sorting and calculations | 1150–1175 | Open |
| 9.1 Image insertion | 1177–1197 | Local PNG and JPEG converted to JPEG. Limited DOCX picture import. |
| 9.2 Image positioning | 1199–1214 | Block pictures only. |
| 9.3 Image editing | 1216–1239 | Proportional resizing and descriptions. No crop or rotation. |
| 9.4 Image layout | 1241–1255 | Open |
| 9.5 Shapes | 1257–1286 | Open |
| 9.6 Other graphics | 1288–1312 | Open |
| 10.1 Table of contents | 1314–1330 | Live heading hierarchy to a selected depth, clickable entries, remove and refresh. Screen page numbers use the vertical preview. Word receives linked entries rather than an automatic Word field. |
| 10.2 Footnotes | 1332–1343 | Insert, edit, navigate, delete, number and convert. DOCX native notes. Browser output collects them at the end. |
| 10.3 Endnotes | 1345–1353 | Independent numbering, navigation, editing and bidirectional note conversion with native DOCX export. |
| 10.4 Citations and bibliographies | 1355–1372 | Case and legislation insertion prompts and navigation. No bibliography engine. |
| 10.5 Cross-references | 1374–1389 | Dynamic heading and paragraph bookmark targets, Ctrl or Command click, broken-link warnings and linked Word export. Imported bookmark labels use paragraph text. |
| 10.6 Captions | 1391–1402 | Open |
| 10.7 Indexing | 1404–1413 | Live reference navigation, no generated back-of-book index. |
| 10.8 Legal references | 1415–1430 | Possible Australian citations, pinpoints and exhibits. No authority validation. |
| 11.1 Find | 1434–1450 | Literal phrase search across marks, match case, Unicode whole words, selection scope and navigation. First 2,000 highlighted. |
| 11.2 Replace | 1452–1464 | Individual replacement and confirmed batch up to 2,000 matches with undo. Replacements use first character formatting. |
| 11.3 Clipboard | 1466–1479 | Browser clipboard and restricted rich paste. |
| 11.4 Undo and redo | 1481–1490 | ProseMirror undo and redo plus server revision history. |
| 11.5 Word count and statistics | 1492–1501 | Document and selection statistics. Words use whitespace boundaries. |
| 11.6 Editing assistance | 1503–1529 | Browser spellcheck, repeated words and placeholder checks. |
| 12.1 Track Changes | 1531–1552 | Draft-level tracking. Adjacent body blocks grouped with a last-editor label, time, visual markers, text comparisons, hide markup, filters and order controls. No native Word revision exchange. |
| 12.2 Accept and reject changes | 1554–1565 | Accept or reject a group or all, confirm bulk actions and undo. No independent word-level decisions within one edited block. |
| 12.3 Comments | 1567–1585 | Searchable threads on selections and documents, replies, resolve, reopen, delete and mapped anchors. Reviewer display labels are client metadata. No comments in external exports; in-app output actions require acknowledgement when review metadata exists. |
| 12.4 Document comparison | 1587–1598 | AI text comparison and saved versions. No general DOCX redline. |
| 12.5 Document collaboration | 1600–1615 | Matter sharing and revision conflicts. No simultaneous coauthoring. |
| 13.1 Access protection | 1619–1630 | Authenticated matter access. Downloaded files have no added protection. |
| 13.2 Information protection | 1632–1645 | Inspect document before sharing and optionally omit internal review data when copying. Word, plain text, app print and clean copies require acknowledgement when tracked changes or comment threads exist. Browser-native printing bypasses the app confirmation. No automated redaction. |
| 13.3 Document integrity | 1647–1660 | Revision history. No digital signatures. |
| 14.1 Form controls | 1662–1673 | Open |
| 14.2 Form functionality | 1675–1685 | Open |
| 14.3 LegalOS applications | 1687–1704 | Legal outlines with text placeholders only. |
| 15.1 Mail merge | 1706–1715 | Open |
| 15.2 Recipient management | 1717–1727 | Open |
| 15.3 Merge fields | 1729–1742 | Open |
| 15.4 Merge operations | 1744–1754 | Open |
| 16.1 Document themes | 1758–1768 | Open |
| 16.2 Cover pages | 1770–1782 | Open |
| 16.3 Watermarks | 1784–1799 | Open |
| 16.4 Page borders | 1801–1813 | Open |
| 16.5 Text boxes | 1815–1828 | Open |
| 16.6 Document branding | 1830–1853 | Open |
| 17.1 Document views | 1855–1863 | Continuous, paged and focus modes. |
| 17.2 Zoom | 1865–1879 | Fit width, fit page and 70–150 percent manual zoom. |
| 17.3 Page display | 1881–1892 | Stacked pages with vertical navigation in browsers supporting wrapped CSS columns. Others use continuous vertical editing and print preview. |
| 17.4 Navigation | 1894–1904 | Heading filters, bookmarks, note navigation, clickable contents, find, reference index and jump to page. |
| 17.5 Workspace controls | 1906–1919 | Collapsible ribbon, scrolling, side pane, focus and ruler. |
| 17.6 Window management | 1921–1935 | Open |
| 18.1 Print preview | 1937–1949 | Paper preview and browser print dialog. |
| 18.2 Printing options | 1951–1973 | Destination, scale and page ranges depend on browser. |
| 18.3 PDF export | 1975–1990 | Chromium print to PDF. No tagged PDF or archival compliance guarantee. |
| 18.4 Other export options | 1992–2002 | DOCX and plain text download. |
| 18.5 Importing documents | 2004–2018 | DOCX subset and UTF-8 TXT. Import a working copy and retain originals. |
| 19.1 Accessibility | 2022–2034 | Skipped and empty headings, missing header row and basic image description checks. |
| 19.2 Reading assistance | 2036–2047 | Focus mode and zoom. No read aloud. |
| 19.3 Language support | 2049–2060 | Australian English browser spelling. |
| 19.4 Input assistance | 2062–2073 | Keyboard and standard OS input. No application dictation. |
| 20.1 Automatic formatting | 2075–2086 | StarterKit input rules. |
| 20.2 Fields | 2088–2112 | Contents, notes, page numbering and anchored cross-references. Inserted dates remain static. |
| 20.3 Macros and automation | 2114–2128 | Open |
| 20.4 Developer features | 2130–2143 | Open |
| 20.5 Microsoft Copilot and AI | 2145–2165 | Existing matter assistant and selected evidence. Provider work paused. |
| 21 Shortcuts and efficiency | 2167–2229 | Editor shortcuts for save, find, replace, formatting, page break, history, tracking, comments and notes. Browser shortcuts may take precedence. |
| 22.1 Document structure | 2231–2258 | Schema-validated drafts with nested lists and rectangular tables. No sections or floating objects. |
| 22.2 Pagination engine | 2260–2284 | CSS columns and paged media. A 900-paragraph trial covers ordered text, not general print equivalence. |
| 22.3 Editing engine | 2286–2301 | Tiptap selections, transactions, marks, history and guarded saves. |
| 22.4 Document compatibility | 2303–2324 | DOCX XML subset. Tracked changes and unsupported fields require resolution before import. |
| 22.5 Formatting inheritance | 2326–2340 | Direct formatting and basic heading defaults. No custom inheritance tree. |
| 22.6 Precision and measurement | 2342–2352 | Twips for paper, points for typography and CSS pixels for the canvas. |
| 22.7 Document fidelity | 2354–2384 | Check Word and PDF output against originals, especially fonts, tables, section boundaries and numbering. |
| 23.1 Legal document formatting | 2386–2404 | Nineteen legal outlines. Confirm court forms and filing rules separately. |
| 23.2 Legal numbering | 2406–2415 | Alphabetic, Roman and decimal numbering, nesting and restarts. No section-aware renumbering. |
| 23.3 Legal citations | 2417–2428 | Case and statute prompts, exhibit labels, possible citation recognition. No external legal research. |
| 23.4 Legal document navigation | 2430–2440 | Navigable heading and reference panes, automatic contents in the editor, bookmarks and links. No live exported Word field. |
| 23.5 Legal-specific document intelligence | 2442–2462 | Existing evidence picker, linked sources, draft checks and assistant. No automatic validation of legal conclusions. |

## Implementation choices and release checks

Retain Tiptap and ProseMirror for structured edits, undo and selection. Keep saved JSON, editor extensions and Word mappings in sync. Formatting controls live in draft-ribbon, draft-tools and draft-editing. Geometry flows through paper.ts, draft-pages, word-import and word-export. Add a round-trip test whenever an attribute crosses those boundaries. The draft schema still limits saved JSON to 240,000 bytes and 3,000 top-level blocks. Inline pictures consume that budget.

Run `bun run test` for unit and editor integrations. For the long-document check, install the locked dependencies under tests/browser, Chromium and Poppler tools. Run `CHROMIUM_PATH=/usr/bin/chromium node tests/browser/draft.mjs` from the repository root. The fixture uses WritingDesk with local stubs for authentication, routing and saves. It verifies search, layout, page jump, focus and statistics on three viewports plus Word download and PDF dimensions and paragraph order on desktop. It does not measure interactive editing latency, saved server revisions, DOCX rendering in Microsoft Word or visual page-for-page equality.

### Next acceptance gates

1. Compare preview, exported Word and printed PDF using the same typefaces and a mixed 50-page submission with tables, exhibits, page breaks and numbered clauses. Cover section-specific margins, running text, long rows and substituted fonts. CSS pagination and the browser print engine currently reflow independently.
2. Add section-specific layout and page-local note placement, then test dynamic Word field exchange in desktop Word. Continue checking unsupported content against real desktop Word files; explicit warnings now cover several additional lossy conversions.
3. Verify comment and revision round trips against signed-in hosted accounts. Add independently verified author identities before using review metadata as an audit record. Test role revocation, concurrent saves, stale clients and offline recovery.
4. Evaluate ONLYOFFICE Docs and Collabora using a synthetic corpus if fidelity requires a separate service. Compare exact DOCX preservation, integration and licensing costs, data location, isolation, callback security and accessibility before sending any matter data. No additional editor service was installed.
