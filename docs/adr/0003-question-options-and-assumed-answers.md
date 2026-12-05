# ADR 0003: Questions to the Solution Architect have 3 options; a skipped question proceeds with the recommended option, recorded as an assumption

Status: Accepted · Date: 2026-11-29

## Context

Step 1 (`1-clarify`) asked the Solution Architect open-ended questions. The clinic run had 8 questions and mama-crm 12; the Solution Architect had to type every answer, and for any question left blank the pipeline continued without that information. The project author wanted each question to come with ready-made answers to choose from, and wanted runs not to lack information when the Solution Architect skips a question.

Report 4.2.2 states: "The platform must not infer these answers from general design knowledge. [...] A timeout or retry limit does not count as an answer or approval", and 4.2.4: "blocked responsibilities are not treated as confirmed".

## Decision

1. **Each step 1 question carries exactly 3 options** proposed by the LLM, which marks one option as **recommended**. The Solution Architect picks an option or picks "Other" to write their own answer. The Solution Architect's answer is always text (the option's text, or the Solution Architect's own words), so the shape of `answers.json` does not change.
2. **When the Solution Architect skips a question, the pipeline proceeds with the recommended option**, passing it to steps 2–7 as an assumed answer, kept apart from the Solution Architect's answers (`pipeline/answers.ts`).
3. **An automatically chosen option is an assumption, not the Solution Architect's answer.** The question stays in `openQuestions` of `model.json`, with an `assumedAnswer`; the diagram and the review screen still flag the components it touches. This is how the implementation stays true to the report: results based on an assumption are not treated as confirmed.
4. **No assumption when uncertain.** If there is no valid recommended option, the question stays open as before. If the Solution Architect already has a differently worded answer about the same requirement (file `cases/<case>/answers.json` written against an earlier step 1), no question is closed on it: each open question sharing a requirement with it lists it under `possiblyAnswered`. The assumption is withheld only for a question whose requirements all lie within that answer's and that is the only open question on them; otherwise it is still assumed, since which question the answer settles is unclear (changed 2026-12-05: withholding every assumption on the requirement left unrelated questions, e.g. slot scope on R1+R2, with nothing).
5. **Applies to step 1 only.** Questions raised by step 7 remain open questions listed at the end of the run.

The contract adds two fields, kept as minimal as possible: `options` (array of strings) and `recommended` (the LLM returns `"1"`, `"2"`, `"3"` or `"none"`; code converts it to an index). Three new rules, none of them blocking: `STEP1-OPTIONS` (fewer than 3 options), `STEP1-NO-RECOMMENDATION`, `STEP1-OPTIONS-WITHOUT-QUESTION`.

## Deviation from the report

The report does not say that questions have options, and does not let the platform infer answers on its own. The implementation deviates at point 2: the pipeline does proceed with an answer proposed by the LLM. Reasons for accepting this: the assumption's source is recorded explicitly, it is never recorded as the Solution Architect's answer, and the question is not closed until the Solution Architect answers. Chapter 4 of the report needs an added paragraph describing this mechanism as a "provisional result based on flagged assumptions".

## Consequences

- Steps 2–7 receive the Solution Architect's answers and the assumptions in two separate sections: "Questions already answered by the Solution Architect" and "Assumed answers (not confirmed by the Solution Architect)" (`pipeline/answers.ts`). The step prompts instruct: a record that exists only because of an assumption, or that carries a detail only because of one, has `basis` `unknown`, never `explicit`. Reason: when both kinds shared one section, the assumption "nhân viên tạo slot" (staff create the slots) produced a new component with an `explicit` responsibility, and since the recommended option changes between step 1 runs, the results fluctuated with it.
- Questions with `neededBy: later` are still assumed and show `assumedAnswer` in `openQuestions`, but are not passed to steps 2–7: such an answer is a fabricated fact (for example, peak load) and is not used for component modelling.
- The number of open questions on the diagram does not drop when assumptions are used; it drops only when the Solution Architect answers.
- Old runs without `options`: the UI shows a free-text answer box as before, and the pipeline assumes nothing.
