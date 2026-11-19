import type { Row, RunDetail } from './api';

// The ten steps of report Figure 4.3 (step 0 is the input check of 4.2), grouped the way the
// figure groups them. Steps 5-7 run once per revision in the 7 -> 5-6 loop.

export type Phase = 'analysis' | 'modelling' | 'refine' | 'output';
export type StepKey = '0-input' | '1-clarify' | '2-workflows' | '3-components' | '4-mapping' | '5-interactions' | '6-characteristics' | '7-restructure' | '8-render' | '9-review';

export interface StepMeta {
  key: StepKey;
  n: number;
  title: string;
  short: string;
  phase: Phase;
  report: string;
  llm: boolean;
  loop: boolean;
  what: string;
}

export const STEPS: StepMeta[] = [
  { key: '0-input', n: 0, title: 'Kiểm tra input', short: 'Input', phase: 'analysis', report: '3.2 · 4.2', llm: false, loop: false, what: 'Kiểm tra structured BA requirements bằng code: schema, ID trùng, metric priorities. Chỉ bước này được chặn pipeline.' },
  { key: '1-clarify', n: 1, title: 'Phân tích & clarification', short: 'Clarify', phase: 'analysis', report: '4.2', llm: true, loop: false, what: 'LLM tìm chỗ mơ hồ, mâu thuẫn hoặc thiếu business fact, rồi đặt câu hỏi cho BA. Design alternative chỉ được ghi nhận, không hỏi.' },
  { key: '2-workflows', n: 2, title: 'Workflows & operations', short: 'Workflows', phase: 'analysis', report: '4.3.1', llm: true, loop: false, what: 'Actors, operations, data và business rules, rồi gom thành workflow có bước, điều kiện và ngoại lệ. Mỗi record đều có source requirement.' },
  { key: '3-components', n: 3, title: 'Initial components', short: 'Components', phase: 'modelling', report: '4.3.2', llm: true, loop: false, what: 'Gom operation và responsibility thành candidate component, kèm lý do đặt ranh giới.' },
  { key: '4-mapping', n: 4, title: 'Requirement mapping', short: 'Mapping', phase: 'modelling', report: '4.3.3', llm: true, loop: false, what: 'Map từng requirement / acceptance criterion vào primary và supporting responsibility; code tính coverage và danh sách unmapped.' },
  { key: '5-interactions', n: 5, title: 'Interactions & scenarios', short: 'Interactions', phase: 'refine', report: '4.3.4', llm: true, loop: true, what: 'Dependency giữa các component (capability, rationale, source), walkthrough scenario bình thường và ngoại lệ, và các concern về responsibility.' },
  { key: '6-characteristics', n: 6, title: 'Architectural characteristics', short: 'Characteristics', phase: 'refine', report: '4.3.5', llm: true, loop: true, what: 'Quality need ở mức action: NFR nào thật sự ảnh hưởng ranh giới component; đề xuất split chỉ khi có source.' },
  { key: '7-restructure', n: 7, title: 'Restructure', short: 'Restructure', phase: 'refine', report: '4.3.5', llm: true, loop: true, what: 'LLM đề xuất patch operation cho từng issue; code áp patch, cấp ID, ghi change log và tạo revision mới. Sau đó quay lại bước 5–6.' },
  { key: '8-render', n: 8, title: 'Component diagram', short: 'Diagram', phase: 'output', report: '4.3.6', llm: false, loop: false, what: 'Validate model, chuyển sang PlantUML và render SVG bằng code cố định, không dùng LLM.' },
  { key: '9-review', n: 9, title: 'User review', short: 'Review', phase: 'output', report: '4.3.6', llm: false, loop: false, what: 'Người dùng accept hoặc reject đúng revision đang vẽ. Record chỉ được thêm, không bị ghi đè.' },
];

export const PHASES: Record<Phase, { label: string }> = {
  analysis: { label: 'Phân tích yêu cầu' },
  modelling: { label: 'Dựng component model' },
  refine: { label: 'Vòng lặp 7 → 5–6' },
  output: { label: 'Diagram & review' },
};

export const stepMeta = (key: string) => STEPS.find((s) => s.key === key);

/** The summary row of a step: `5-interactions@rev1` for loop steps. */
export const rowOf = (detail: RunDetail, key: StepKey, rev?: number): Row | undefined =>
  detail.summary?.rows.find((r) => r.step === (rev === undefined ? key : `${key}@rev${rev}`));

/** Revisions a loop step ran on, from the summary rows (`5-interactions@rev0`, ...). */
export const revisionsOf = (detail: RunDetail, key: StepKey): number[] =>
  (detail.summary?.rows ?? [])
    .map((r) => new RegExp(`^${key}@rev(\\d+)$`).exec(r.step))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(m[1]));

export type StepStatus = 'done' | 'failed' | 'running' | 'waiting' | 'idle';

export function statusOf(detail: RunDetail, key: StepKey): StepStatus {
  const meta = stepMeta(key)!;
  if (key === '9-review') {
    if (detail.reviews.some((r) => r.revision === detail.package?.revision)) return 'done';
    return detail.package?.rendered ? 'waiting' : 'idle';
  }
  const rows = meta.loop ? revisionsOf(detail, key).map((rev) => rowOf(detail, key, rev)!) : [rowOf(detail, key)].filter((r): r is Row => r !== undefined);
  if (rows.some((r) => !r.ok)) return 'failed';
  if (rows.length > 0) {
    if (key === '1-clarify' && detail.state === 'awaiting_answers') return 'waiting';
    return 'done';
  }
  if (detail.state === 'running' && nextStep(detail) === key) return 'running';
  return 'idle';
}

/** The step the running job is on: the first step after the last summary row. */
function nextStep(detail: RunDetail): StepKey | null {
  const rows = detail.summary?.rows ?? [];
  const last = rows.at(-1)?.step.split('@')[0];
  if (!last) return '0-input';
  if (last === '5-interactions') return '6-characteristics';
  if (last === '6-characteristics') return '7-restructure';
  if (last === '7-restructure') return '5-interactions';
  const i = STEPS.findIndex((s) => s.key === last);
  // After step 0 the clarify phase runs step 1; the build phase reuses it and goes to step 2.
  if (last === '0-input' && rows.some((r) => r.step === '1-clarify')) return '2-workflows';
  return STEPS[i + 1]?.key ?? null;
}

export const STOP_LABEL: Record<string, string> = {
  no_issues: 'không còn issue',
  no_progress: 'bước 7 không đổi thêm',
  limit: 'hết 2 lượt restructure',
  blocked: 'có finding blocking',
};

export const fmtMs = (ms: number) => (ms >= 60_000 ? `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s` : ms ? `${(ms / 1000).toFixed(1)}s` : '–');
export const fmtNum = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : n.toLocaleString('en-US'));
export const label = (s: string) => s.replace(/_/g, ' ');

/** Splits a summary.json line into figures, e.g. '23 ops, 6 wf' -> [{n:'23',l:'ops'},{n:'6',l:'wf'}].
 *  'AC 0/0 covered' -> {n:'0/0', l:'AC covered'}; a part with no figure ('-> rev 1') keeps its text. */
export function summaryParts(summary: string): { n: string | null; l: string }[] {
  return summary.split(/,\s*/).filter(Boolean).map((part) => {
    const m = /^(.*?)\s*(\d+(?:\/\d+)?)\s+(.+)$/.exec(part.trim());
    if (!m || m[1]!.includes('->')) return { n: null, l: part.trim().replace(/^->\s*/, '→ ') };
    return { n: m[2]!, l: [m[1], m[3]].filter(Boolean).join(' ') };
  });
}
