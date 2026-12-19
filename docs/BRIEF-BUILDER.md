# Prepare a brief to counsel

Open a single matter as an owner or solicitor and choose **Brief builder**. The draft clears when you leave the tab. Use **Save plan** before navigating away.

1. Review the originals for relevance, privilege and required redactions. Use approved, flattened PDFs. Record or upload the final versions against this client and matter in the existing document library.
2. Choose **Add** beside each document. The list pages through 50 PDF records at a time. Archived files, records without an available current PDF and files missing a size or fingerprint are excluded. Some pages may therefore show fewer choices. A document can appear once.
3. Use **Up** and **Down** to set the reading order. Edit the index title without renaming the source. Leave the page field empty for the whole file or enter a sequence such as `1, 3-5, 9`. Count from the first PDF page, even if the document has different printed numbers.
4. Enter instructions that fit on the cover. Use short titles and standard Western European characters. The builder accepts up to 20 PDFs totalling 32 MiB before extraction, with up to 250 source pages across the selection.
5. Choose **Download indexed PDF**. Check the matter and instructions on page 1, then follow the links on page 2 to verify each exhibit. Compare page boundaries, orientation, signatures and content against the originals. The footer gives the source page and the overall page number.
6. Keep the unencrypted download in approved confidential storage. LegalOS does not deliver it to counsel. Follow your firm's review and delivery procedure.

## Resume a draft

**Save plan** downloads a confidential JSON file with instructions, titles, selections and version details. It contains no original PDFs. Open the same matter, choose **Open plan** and select the file. Use only trusted plans. If a version changed, review the changes before replacing the draft. Check every page range again because insertions can shift the intended selection. If access or a source is missing the existing draft stays in place.

## If assembly stops

- Refresh sources after a version change. Remove the outdated entry and add the reviewed current version.
- For a PDF with annotations, fields or encryption, obtain a reviewed flattened copy through your firm's approved process. Preserve the original.
- If verification fails repeatedly, ask the firm administrator to check the stored version and permissions.
- Never rely on page selection or cropping to remove confidential material. Embedded resources may retain hidden information. This working copy does not establish the validity of a signature or compliance with filing rules.

## Cancelling slow assembly

PDF processing runs in a dedicated browser worker. **Cancel** terminates the worker and aborts any pending download. A worker that takes over 60 seconds to start or process a stage is stopped. Network time is separate. If this happens, review the file, reduce the selected pages or split the brief. The browser must allow module workers. Continue to use vetted PDFs because a worker does not sanitise the input or limit decoded memory.
