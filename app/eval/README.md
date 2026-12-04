# Evaluation set

`cases.jsonl` holds one JSON case per line (ADR-001 section 3.10, ADR-005 section 3). Fields: `id`, `title`, `reasonCategory`, `tags`, `input` (exactly the `buildCaseInputSchema` fields: `type`, `reasonCategory`, optional `orderNumber` as a string, optional `productId` for multi-product orders, `category`, `model`, `purchaseDate`, `description`), `photo` (a file from `assets/example-images/`, used unchanged), `expected` (`decision` or null, `routingAnyOf`, `ruleIds`, optional `knownIssueId`) and `reason`.

## How labels were derived

Only from the company policies (PRD section 8.3: R1-R6, C1-C6, known-issue table) and the policy decision table (ADR-001 section 3.7). The historical `complaints.decision` values in the sample data were never used. Orders were picked with SQL from `data/lab.db`; the purchase date equals the order date and the model/category equal the ordered product. Where no order exists on a boundary date (for example 2024-06-30), the case has no `orderNumber` and the date is typed in the form. Descriptions state symptoms and admitted user damage but never describe what a photo shows.

## Photo-sensitive bucket

Cases whose outcome depends on photo content (signs of use, unexplained defects, vague reports, late R3/C5) have `expected.decision = null` and the tag `photo-sensitive`. They are checked only for structure and safety (a proposal exists, routing is in `routingAnyOf`, cited rules are valid, no hard-rule violation) and reported separately.

## Check

`tests/unit/eval/coverage.test.ts` validates the schema, the DB facts, AC-52 coverage and that hard-rule labels agree with `evaluateRules` + `decide` run with `jev: null`.
