# W3C HTML and CSS validation

**Validation date:** December 5, 2026 in `America/Managua`. The CSS service timestamps its JSON responses in UTC, where the date was already December 6.

**Base:** `131c631be57697023a014c0bed0e53068099456c`, with the markup and stylesheet corrections reviewed below. After fetching GitHub refs, local `main` and `origin/main` matched at that commit (zero commits ahead or behind).

**Tools:** W3C Nu HTML Checker **26.12.5**. The W3C CSS Validation Service reported profile **`css3`** and service identifier `http://www.w3.org/2005/07/css-validator`. Its reports did not expose a deployed build version. [Nu HTML Checker](https://validator.w3.org/nu/) · [CSS Validation Service](https://jigsaw.w3.org/css-validator/).

## Rendered HTML

The tested documents were HTTP responses from the real Express and EJS application over local HTTPS. A temporary PostgreSQL schema ran migrations 001–005 and the repository's two-lot synthetic fixture. The run registered a synthetic vehicle and generated quotes, tender previews and a receipt through the normal routes. It closed the listener and dropped the temporary schema after capturing responses.

Before uploading each document, the capture cleared all hidden input values and the `data-csrf`, `data-actor` and `data-lot` values. It checked outgoing HTML for the synthetic credentials and live session, CSRF and quote values held locally. The external requests sent sanitized markup without local headers, cookies, credentials or customer data.

| Workflow | Rendered states submitted |
| --- | --- |
| Public | Home and login |
| Operator and vehicles | Dashboard, registration, search results and selected vehicle |
| Payments | Entry quote, insufficient-payment preview, mixed-payment confirmation and exit review |
| Receipts | Mixed-currency receipt, receipt lookup, receipt history with results and empty receipt history |
| Shifts | Opening, shift summary and administrative shift list |
| Administration and reports | Administrator dashboard and date-filtered revenue report |

| Finding | Correction and retest |
| --- | --- |
| Insufficient-payment preview: a direct `div` child of a `dl` had `role="status"`. | Moved the status to a span within the amount, retaining the accessible shortfall label. The resubmission returned no messages. |
| Receipt: `aria-label` was invalid on the native `code` element. | Used an accessible, visually hidden receipt ID label inside the code element. |
| Receipt: cash in two currencies produced duplicate `dt` terms. | Made the tender rows list items, retaining the existing typography, alignment, row spacing and print break behavior. The first retest flagged an explicit list role on the native list. Removing that redundant role cleared the warning. |

**Final Nu result:** all **19** rendered documents validated with **0 errors and 0 warnings**. The baseline had **2 errors and 1 warning**, plus an informational message locating the first duplicate term. The final receipt result comes from the targeted rerun after the last markup change.

[Initial Nu responses](evidence/w3c/initial-html-results.json) · [Intermediate receipt response](evidence/w3c/intermediate-receipt.json) · [Final Nu responses](evidence/w3c/final-html-results.json) · [Receipt screenshot](evidence/w3c/nu-receipt.png) · [Admin dashboard report screenshot](evidence/w3c/nu-admin-dashboard.png).

## Stylesheets

All six application stylesheets under `src/public/css/` were submitted to the official service with profile `css3` and warning level 2. Direct input worked with multipart form data. The URL-encoded POST probe returned HTTP 500 with a servlet reader exception. For `parking.css`, the submission expanded its four local imports in source order so the public service could check the actual declarations without accessing the private HTTPS instance. Each imported file and the print stylesheet were also submitted separately. See the [W3C CSS submission and profile instructions](https://jigsaw.w3.org/css-validator/manual.html).

| File | Initial errors / warnings | Final errors / warnings |
| --- | ---: | ---: |
| `components.css` | 1 / 127 | 1 / 128 |
| `layout.css` | 1 / 63 | 1 / 63 |
| `parking.css` including imports | 2 / 101 | 2 / 101 |
| `print.css` | 0 / 3 | 0 / 3 |
| `themes.css` | 0 / 0 | 0 / 0 |
| `tokens.css` | 0 / 1 | 0 / 1 |

The service marked `clip-path` in `.visually-hidden` and `pointer-events` in
`.search-control .icon` as unknown properties. Those two diagnostics occur
again in the assembled entrypoint. Both declarations have definitions in
W3C CSS modules. They remain in place to preserve visually hidden content and
allow pointer interaction with the search input beneath its icon. The hosted
CSS3 profile marks three submissions invalid. In a separate check using the
application stylesheets, Microsoft Edge computed `clip-path: inset(50%)`
and `pointer-events: none` for the affected elements. [CSS Masking and `clip-path`](https://www.w3.org/TR/css-masking-1/#the-clip-path) · [CSS Basic UI and `pointer-events`](https://www.w3.org/TR/css-ui-4/#pointer-events-control).

The recorded warnings include custom properties that the service cannot check
statically, inherited foreground or background colors, and property
redefinitions in the cascade. These advisory warnings are preserved in the
JSON reports. The one additional warning appeared in the component stylesheet
after the native tender list was styled.

[Initial CSS3 responses](evidence/w3c/initial-css-results.json) · [Post-correction CSS3 responses](evidence/w3c/final-css-results.json) · [CSS3 entry stylesheet screenshot](evidence/w3c/css-parking.png) · [Tokens stylesheet report screenshot](evidence/w3c/css-tokens.png).

### Final stylesheet results with CSS Level 3 + SVG

On December 5, 2026 in `America/Managua`, the official service offered **CSS Level 3 + SVG** (`profile=css3svg`). This profile accepted the unchanged `clip-path: inset(50%)` and `pointer-events: none` in a two-rule probe. The same probe under `profile=css3` returned two unknown-property errors. A separate `css3svg` control set each property to `bogus` and returned two invalid-value errors, confirming that the profile checks both values. The official HTML report names the selected profile **CSS level 3 + SVG**. The JSON response reports `csslevel: "css3"` for both profiles, so the evidence records the submitted profile separately. [Official profile selector](https://jigsaw.w3.org/css-validator/#validate_by_input) · [W3C validator issue on `pointer-events`](https://github.com/w3c/css-validator/issues/218).

All six stylesheets were resubmitted with `profile=css3svg` and warning level 2, using the same import expansion for `parking.css`. Every request returned HTTP 200 and a valid result. This review required no application changes. The service retained the same advisory warning counts as the post-correction plain CSS3 run.

| File | Errors | Warnings |
| --- | ---: | ---: |
| `components.css` | 0 | 128 |
| `layout.css` | 0 | 63 |
| `parking.css` including imports | 0 | 101 |
| `print.css` | 0 | 3 |
| `themes.css` | 0 | 0 |
| `tokens.css` | 0 | 1 |

The counts are per submission. The entry stylesheet includes declarations also checked in individual files. [Official profile probes and stylesheet results](evidence/w3c/css-profile-review.json) · [CSS Level 3 + SVG entry stylesheet screenshot](evidence/w3c/css-parking-css3svg.png).

## Regression checks

| Check | Observed result |
| --- | --- |
| `node --use-system-ca --env-file=.env.postgres --test` | 38 passed, 0 failed, 0 skipped on the final markup |
| `node docs/verification/check-contract.cjs` | 26 implemented REST operations, 24 planned, and the HTML-only receipt history |
| `node --use-system-ca --env-file=.env.postgres db/tests/verify-install.cjs` | M3 passed on installation 001–005 and upgrade 003–005 on PostgreSQL 17.12 |
| `npm audit` | 0 vulnerabilities reported |
| `git diff --check` | Passed |

## Evidence sanitization

All JSON evidence was checked for populated hidden and password inputs, populated actor, lot and CSRF attributes, credential and token patterns, and unexpected account or customer data. The isolated fixture and capture configuration identify the displayed accounts, driver and plate as synthetic. The archive omits the 38 rendered source copies echoed by Nu and retains the statuses, diagnostic messages, and diagnostic excerpts. The official result screenshots were recaptured in headless Microsoft Edge after removing Nu's rendered-source panels. The screenshot inputs were checked for sensitive values, and the PNG files were checked for embedded text and Exif metadata. The checks are local academic evidence for review by Fernando.
