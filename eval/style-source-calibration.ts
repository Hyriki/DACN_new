import { KNOWLEDGE_DIR, loadKnowledge } from '../src/steps/12-style/knowledge.js';
import { evaluate, loadObserved, withoutOwnCases } from './combo-validation.js';

// Retrospective L1 sensitivity. All folds exclude practice cases about any survey system.
const dir = process.argv[2] ?? KNOWLEDGE_DIR;
const systems = loadObserved(dir);
if (systems.length < 2) throw new Error('At least two labelled systems are required');
const base = withoutOwnCases(loadKnowledge(dir), systems);
interface SettingResult { mBook: number; scale: number; hits: number[]; count: number }
const grid: SettingResult[] = [];
// Default first resolves training ties without using the held-out system.
for (const mBook of [base.params.mBook, 0.5, 1, 4, 8]) {
  for (const scale of [1, 0, 2]) {
    const k = {
      ...base,
      params: { ...base.params, mBook, mCaseMax: base.params.mCaseMax * scale, mGuideline: base.params.mGuideline * scale },
      staticItems: base.staticItems.map((item) => ({ ...item, m: item.source === 'book' ? mBook : item.m * scale })),
    };
    const hits = evaluate(k, systems).map((row) => Number(row.rank !== null && row.rank <= 3));
    const count = hits.reduce((sum, hit) => sum + hit, 0);
    grid.push({ mBook, scale, hits, count });
    console.log(`book=${mBook} nonbook=${scale} L1 exact@3=${count}/${systems.length}`);
  }
}
let heldHits = 0;
for (const [i, system] of systems.entries()) {
  const training = (setting: SettingResult) => setting.count - setting.hits[i]!;
  const best = grid.reduce((a, b) => training(b) > training(a) ? b : a);
  heldHits += best.hits[i]!;
  console.log(`${system.system}: train=${training(best)}/${systems.length - 1} book=${best.mBook} nonbook=${best.scale} heldHit=${best.hits[i]}`);
}
console.log(`Held-out L1 exact@3=${heldHits}/${systems.length}; fixed default=${grid[0]!.count}/${systems.length}; retained practice cases=${base.cases.length}`);
