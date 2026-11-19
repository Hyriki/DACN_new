# Taste and direction

<!-- ui-refine-loop's neutral default. The grill (references/grill.md) copies this to the
project's taste file (`taste_file` in the config, default docs/design/taste.md) and fills in Direction.
Checkers and fixers read it before any playbook and cite rules by id (T3, S5). Replace or extend
the rules with the project's own; the best evidence for a rule is a UI commit the owner kept. -->

## Direction

One block per target, written by the grill. Until a block exists, the direction is "same look, just cleaner", and the open-ended rules at the end decide.

### web/ — pipeline explorer, demo of mama-crm

- **Goal:** In a live demo, a lecturer follows the output of every pipeline step (0–9) for case mama-crm, run 2026-11-18T18-19-57-953Z: what each step produced (records, sources, findings), how the 7 → 5–6 loop changed the model per revision, and the final diagram. Text must be readable on a projector from the back of a room.
- **Direction:** bolder. More striking for a presentation, in the signal-box style of the user's reference (https://factory-signal-box.vercel.app): sage tile grid, enamel plates, near-black ink, dark relay panels, signal lamps (white / yellow / green / red), condensed uppercase display type (Barlow Condensed), Atkinson Hyperlegible body, JetBrains Mono code. Push that vibe further, not away from it.
- **Keep:** the 10-step structure and the pipeline rail grouped like report Figure 4.3 (with the 7 → 5–6 passing loop and per-revision switching); one page per step with the Trực quan / JSON toggle; every number and output field shown today (source requirements, basis labels, findings, tokens, timings, coverage, change log). Styling stays Tailwind v4 utilities with the tokens in web/src/styles.css (no new hand-written CSS rules beyond tokens/utilities there). Vietnamese UI labels with English technical terms.
- **Avoid:** removing or hiding data; inventing data or numbers; adding new dependencies; changing src/server, src/pipeline or src/steps (only web/ is in scope); breaking the light theme (it is the demo default) or the dark theme.
- **Users:** the student presenting and a lecturer watching, once, on a projector at 1440 wide; the 390 view must not break but is not the priority. (picked)
- **Reference:** https://factory-signal-box.vercel.app — palette #C5CDBF tile, #EEF1EA plate, #16201A ink, #1F2924 relay, lamps #D23A2E / #E5A31B / #1F9A55 / #FFF8E4.


## Taste rules

| id | Rule |
|---|---|
| T1 | **Stay in the visual world.** Tokens, fonts, radii and shared components stay unless Direction names them. Refinement, not redesign. |
| T2 | **The primary task leads.** The first thing the eye lands on is what the visitor came for: the key figure, the main action, the content. |
| T3 | **One color per meaning, from tokens.** Two shades for one meaning is a bug, and so is a raw value next to a token. Color marks meaning, not decoration. |
| T4 | **One spacing scale, one type scale.** Every gap and size comes from the repo's scale. Related things sit closer than unrelated things. |
| T5 | **Aligned edges.** Content reads along a left edge. Labels, figures and actions line up across rows and sections. |
| T6 | **Both themes are real.** Dark mode gets the same hierarchy and contrast as light. Nothing disappears, glows or turns muddy. |
| T7 | **Both widths are real.** At 390 nothing clips, scrolls sideways or shrinks below a 24px tap target. Tables scroll or collapse inside themselves. |
| T8 | **Cut before you add.** Remove duplicate actions, redundant copy and decorative chrome before adding a section, a color or an animation. |
| T9 | **Honest copy.** Labels say what things do. Errors say what failed and how to fix it. Claims match the product. |
| T10 | **Reuse, then extend.** Use the repo's shared components and extend them by prop. A one-off copy is a problem even when it looks good. |

## Slop tells

Check every screenshot for these. Each hit is a problem citing the tell and the rule it breaks.

- **S1** A grid of equal tiles, each with an icon on top, a bold title and two lines of filler. (T2, T8)
- **S2** Gradient text, glow, shimmer or pulse rings used as decoration. (T3)
- **S3** Icon-in-a-tile section headers, or emoji as icons. (T8)
- **S4** Pastel washes, tinted banners and badges on everything. (T3, T8)
- **S5** Everything centered, with no edge to read along. (T5)
- **S6** Decorative backgrounds (blobs, mesh gradients) competing with the task. (T2)
- **S7** Fake-precise stats or unverifiable claims. (T9)
- **S8** Oversized padding and type on a working app page. (T4)
- **S9** Repeated chrome: two headers, a card inside a card, two CTAs saying the same thing. (T8)
- **S10** Dark mode as inverted light mode: pure-black surfaces, unreadable gray text, colors that lose meaning. (T6)

## When the brief is open-ended

For "make it better", "less AI slop" or "cleaner":

1. **Name the page type** (marketing, app or dashboard, settings, content) and write the visitor's job in one sentence.
2. **Check the slop tells** against every shot, in both themes and at both widths.
3. **Rank by what blocks the job.** Anything that pushes the task below the fold, or breaks a theme or a width, is P1. Off-taste chrome is P2. Polish is P3.
4. **Prefer cutting over adding** (T8). A problem that adds something must say which job it serves.
