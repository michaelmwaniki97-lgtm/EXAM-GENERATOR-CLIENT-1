# Client1 local scan OCR

## Implementation

The existing Scan-to-Exam page now offers **Extract Text** on each picture and **Extract Text from selected pages** for a sequential batch. It uses Tesseract.js 7 with an installed English language model on the application server. The worker and model are resolved from local `node_modules`; no OCR service, Anthropic call, browser CDN, or new scan storage is involved. The standalone build traces these packages explicitly.

Each successful result appears in that page's **existing Corrected transcription box** beneath its image controls. No second text editor was added. The teacher must inspect it against the private original image, correct it in the same box, click **Save correction**, then use **Approve this page text for exam evidence** and **Confirm evidence package**. OCR text remains `machine_extracted` and cannot be used for generation before these steps. An existing nonempty transcription triggers a browser confirmation, and the server requires an explicit replacement flag. The save is version checked; stale OCR cannot overwrite a newer page. Changing previously confirmed text creates a new page version and invalidates the collection's confirmation while retaining earlier evidence revisions.

OCR runs one page at a time per server process. The source image remains private and is checked against its stored MIME type, byte count, dimensions, and SHA-256 digest before processing. OCR renders a bounded copy at at most 2400 pixels on one side and 4 megapixels total, respects the saved rotation, and stops after 60 seconds. Uploaded images retain their existing 5 MiB, 24 megapixel and file type restrictions. Blank or unreadable output is rejected without changing the page, and the teacher can retry or transcribe manually. Batch progress and failure are shown per page; one failure does not discard successful pages. The existing source mode, grade/subject eligibility, question assignments, archive behavior and private page routes are unchanged.

Printed English is supported. Handwriting, automatic diagram detection and reliable mathematical notation recognition are outside the OCR engine's scope. The page warns teachers to check fractions, operators, exponents, symbols and tables. In the synthetic Grade 8 Mathematics acceptance image, Tesseract read the prose correctly but changed `÷` to `+` and `½ ×` to `2 x`; the teacher corrected these in the existing box before approval. Teachers should not approve unverified OCR, especially for mathematics.

## Deployment

Install dependencies with the committed lockfile (`npm ci`). The local English data package must remain in the standalone output along with `tesseract.js` and `tesseract.js-core`; `next.config.ts` includes them in file tracing. No native Tesseract executable, OCR credential or paid API setting is needed. OCR consumes server CPU and memory; capacity is limited to one worker per process and a 60-second page deadline. Multiple application processes can each run one worker. The source image never needs to be public. Existing private scan storage and PostgreSQL are still required.

## Verification on the disposable database

- Focused tests cover a real printed-text fixture, page association, partial failure/retry, integrity rejection, empty OCR, and unchanged approval boundaries.
- PostgreSQL integration covers owner isolation, unreviewed OCR, stale version rejection, reconfirmation invalidation and immutable earlier evidence revisions.
- Authenticated browser acceptance used two synthetic printed Grade 8 Mathematics pages, extracted both into their existing transcription boxes, corrected them, approved them, saved and reopened a plan with two pages assigned to Question 1, and generated a 20-mark five-question exam through the fail-closed mock provider. The exam and marking scheme reopened; a question edit persisted. A test-only `local_mock` entitlement in `exam_generator_test` enabled downloads of the candidate and marking PDFs without a payment request. The PDFs parsed as two and one pages respectively. A second disposable teacher received HTTP 404 for the first teacher's private source page and did not see the collection.
- Browser screenshot: `output/acceptance-ocr/reviewed-pages.png`. Downloaded fixture PDFs: `output/acceptance-ocr/candidate.pdf` and `output/acceptance-ocr/marking.pdf`.

The browser flow uses mocked exam generation; it does not establish live AI academic quality. It does establish that reviewed OCR text enters the existing scan-source selection and generation workflow.
