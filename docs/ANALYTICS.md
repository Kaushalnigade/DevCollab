# Analytics metrics

Analytics applies the selected project and team scope before reading review events or AI history. Reviews from a team outside the viewer's current membership are excluded even when the viewer belongs to another team on the same project. Teamless reviews use the project's primary team. Project and team totals reflect current access. Other metrics use the selected inclusive UTC dates. The default range is the last four weeks, including today.

## Review outcomes

A review contributes at most one completion. Analytics finds its latest recorded status transition before the end of the selected period, excluding updates that kept the same status. The transition counts only if it occurred during the selected period and the resulting status was Approved or Changes Requested. A review reopened by the end of the period is excluded from completions. Older reviews with a terminal status but no dated transition are excluded because their completion date is unknown.

The approval rate is approved reviews divided by all counted completions. The weekly chart groups outcomes into UTC weeks starting Monday and clips the first and last weeks to the selected dates. The open count includes reviews created or reopened during the period that were open at its end, based on the recorded status or the stored Open state when no earlier transition was found. It is not the outstanding backlog across all dates. Contributor activity counts recorded review events in the date range.

## AI findings and repeated analyses

The source of the findings is saved Gemini review history. Within each project and attributed team, use the latest run per uploaded file in the selected period, then the latest run for identical source content with the same original filename when version metadata is available. Historical runs without version metadata can deduplicate only by upload ID. A new filename or a changed file version can count separately. Duplicate entries in the selected run are grouped by normalized issue title, reported line, category and severity.

The total and breakdowns use those selected runs across the entire period. The trend repeats that selection independently for each day on ranges up to four weeks, or for each UTC week on longer ranges. A repeated scan can appear in several chart intervals while contributing once to the full-period total. A gap means no recorded analysis in that interval. Informational and unclassified findings remain separate when present. The category breakdown preserves Bug findings as Bugs and displays the stored Best Practice category as Best Practices.

## Code quality score

The score is a heuristic for the measured runs in the selected scope. The severity weights are 12 for Critical, 7 for High, 3 for Medium and 1 for Low. Informational and unclassified findings contribute zero weight. Divide the sum of weights for measured runs by the greater of 100 or their total recorded source lines. Multiply by 100, subtract from 100, clamp the result to 0–100 and round to one decimal.

New analyses capture the line count and a content fingerprint from the exact source submitted to Gemini. Older records remain unchanged. Their findings can contribute to counts, but runs without a positive recorded line count do not affect the score. When no code was measured the score is unavailable. A score of 100 means measured runs had no weighted findings. It does not guarantee that the source is defect-free or secure.
