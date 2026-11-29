// The ten released steps (report Figure 4.3; step 0 is the input check of 4.2). The numbers and
// names match src/steps/<n>-<name>/ and the screens under screens/<n>-<name>/.

export type StepKey = '0-input' | '1-clarify' | '2-workflows' | '3-components' | '4-mapping' | '5-interactions' | '6-characteristics' | '7-restructure' | '8-render' | '9-review';

export interface StepMeta {
  key: StepKey;
  n: number;
  title: string;
  short: string;
  report: string;
  llm: boolean;
  loop: boolean;
  what: string;
}

export const STEPS: StepMeta[] = [
  { key: '0-input', n: 0, title: 'Input', short: 'Input', report: '3.2', llm: false, loop: false, what: 'Kiểm tra structured BA requirements bằng code: schema, ID trùng, metric priorities. Chỉ bước này được chặn pipeline.' },
  { key: '1-clarify', n: 1, title: 'Clarify', short: 'Clarify', report: '4.2', llm: true, loop: false, what: 'LLM tìm chỗ mơ hồ, mâu thuẫn hoặc thiếu business fact, rồi đặt câu hỏi cho BA. Design alternative chỉ được ghi nhận, không hỏi.' },
  { key: '2-workflows', n: 2, title: 'Workflows & operations', short: 'Workflows', report: '4.3.1', llm: true, loop: false, what: 'Actors, operations, data và business rules, rồi gom thành workflow có bước, điều kiện và ngoại lệ. Mỗi record đều có source requirement.' },
  { key: '3-components', n: 3, title: 'Initial components', short: 'Components', report: '4.3.2', llm: true, loop: false, what: 'Gom operation và responsibility thành candidate component, kèm lý do đặt ranh giới.' },
  { key: '4-mapping', n: 4, title: 'Requirement mapping', short: 'Mapping', report: '4.3.3', llm: true, loop: false, what: 'Map từng requirement / acceptance criterion vào responsibility; code tính coverage và danh sách unmapped.' },
  { key: '5-interactions', n: 5, title: 'Interactions & scenarios', short: 'Interactions', report: '4.3.4', llm: true, loop: true, what: 'Dependency giữa các component (capability, rationale, source), walkthrough scenario bình thường và ngoại lệ, và các concern về responsibility.' },
  { key: '6-characteristics', n: 6, title: 'Architectural characteristics', short: 'Characteristics', report: '4.3.5', llm: true, loop: true, what: 'Quality need ở mức action: NFR nào thật sự ảnh hưởng ranh giới component; đề xuất split chỉ khi có source.' },
  { key: '7-restructure', n: 7, title: 'Restructure', short: 'Restructure', report: '4.3.5', llm: true, loop: true, what: 'LLM đề xuất patch operation cho từng issue; code áp patch, cấp ID, ghi change log và tạo revision mới. Sau đó quay lại bước 5–6.' },
  { key: '8-render', n: 8, title: 'Initial component diagram', short: 'Diagram', report: '4.3.6', llm: false, loop: false, what: 'Validate model, chuyển sang PlantUML và render SVG bằng code cố định, không dùng LLM.' },
  { key: '9-review', n: 9, title: 'Review', short: 'Review', report: '4.3.6', llm: false, loop: false, what: 'Người dùng accept hoặc reject đúng revision đang vẽ. Record chỉ được thêm, không bị ghi đè.' },
];

export const stepMeta = (key: string) => STEPS.find((s) => s.key === key);
