# DACN

Từ structured BA requirements (JSON) đến initial component diagram (SVG).
Quy tắc làm việc nằm trong `CLAUDE.md`. File này là bản đồ: code nằm đâu, lỗi thì sửa ở đâu.

## Bản đồ thư mục

```text
src/
  contracts/            Kiểu dữ liệu dùng chung (Zod): input, operation, component,
                        relationship, mapping, finding, patch. Không có logic.
  core/                 Code thuần, không gọi LLM: cấp ID, kiểm reference, áp patch,
                        gom finding, revision, đọc/ghi thư mục run.
  llm/                  Mọi thứ chạm tới provider: client, structured call
                        (gọi → normalize → validate → repair), log, cache.
  steps/                Mỗi bước một thư mục, cùng một bộ file (xem bên dưới).
    0-input/            Validate input bằng code (report 4.2, programmatic checks)
    1-clarify/          Tìm ambiguity, phân loại, câu hỏi cho BA (report 4.2)
    2-workflows/        Actors, actions, workflows, operation–data–rules
    3-components/       Initial components
    4-mapping/          Requirement / acceptance criterion → component
    5-interactions/     Responsibilities, dependencies, scenario walkthrough
    6-characteristics/  Architectural characteristics ở mức action
    7-restructure/      Patch operations lên component model
    8-render/           Model → PlantUML → SVG (không LLM)
    9-review/           Accept / reject theo revision
  pipeline/             Nơi duy nhất biết thứ tự các bước. CLI (run-case, render-case) và
                        review-run.ts (bước 9 trên thư mục run)
  server/               API Hono mỏng cho UI: đọc artefact của run, ghi answers.json, chạy
                        run-case trong child process (jobs.ts, một job một lúc). Chỉ import pipeline/
web/                    UI React (Vite + Tailwind v4), một trang cho mỗi run: sơ đồ đường ray theo dõi
                        tiến độ ở trên cùng, rồi mỗi bước một section với output thật (src/sections/);
                        chạy run, trả lời câu hỏi bước 1, accept/reject. Chỉ gọi API (artefact qua
                        /api/.../files/<bước>/output.json), không đọc file
cases/<case>/           input.json, answers.json, gold/<bước>.json (viết tay),
                        source.json (nguồn gốc và quy tắc chuyển đổi, nếu case lấy từ ngoài)
  answers.json          Các câu BA đã trả lời (contracts/clarification.ts, AnsweredClarification):
                        { note, answers: [{ question, requirementIds, answer }] }. Input thêm của 1-clarify
  gold/1-clarify.json   Kỳ vọng của 1-clarify, không phải output mẫu từng chữ: mustRaise (issue phải có),
                        alreadyInInput (hỏi thừa), thresholds. Cách khớp ghi trong field note của file;
                        chỉ step.live.test.ts của bước dùng để chấm
  gold/1-clarify.labels.json  Bộ nhãn gán tay cho pattern G1 (câu hỏi về R2 trích từ các lần chạy thật)
  gold/2-workflows.json Output mong muốn viết tay của 2-workflows (contracts/workflows.ts): { note, analysis }.
                        Kỳ vọng của live test nằm cạnh nó, trong gold/2-workflows.expect.json
                        Riêng cases/mama-crm/gold/2-workflows.json là output thật của bước 2 đã ghi lại
                        (không phải gold viết tay), chỉ dùng làm input của 3-components
  gold/3-components.json  Output mong muốn viết tay của 3-components (contracts/components.ts): { note, output }.
                        Kỳ vọng của live test nằm cạnh nó, trong gold/3-components.expect.json
                        Riêng cases/mama-crm/gold/3-components.json là output thật của bước 3 đã ghi lại
                        (không phải gold viết tay), chỉ dùng làm input của 4-mapping
  gold/4-mapping.json   Output mong muốn viết tay của 4-mapping (contracts/mapping.ts): { note, output }.
                        Kỳ vọng của live test nằm cạnh nó, trong gold/4-mapping.expect.json
                        Riêng cases/mama-crm/gold/4-mapping.json là output thật của bước 4 đã ghi lại
                        (không phải gold viết tay), chỉ dùng làm input của 5-interactions
  gold/5-interactions.json  Output mong muốn viết tay của 5-interactions (contracts/interactions.ts):
                        { note, output }. Kỳ vọng của live test nằm cạnh nó, trong gold/5-interactions.expect.json
                        Riêng cases/mama-crm/gold/5-interactions.json là output thật của bước 5 đã ghi lại
                        (không phải gold viết tay), chỉ dùng làm input của 6-characteristics
  gold/6-characteristics.json  Output mong muốn viết tay của 6-characteristics (contracts/characteristics.ts):
                        { note, output }. Kỳ vọng của live test nằm cạnh nó, trong gold/6-characteristics.expect.json
                        Riêng cases/mama-crm/gold/6-characteristics.json là output thật của bước 6 đã ghi lại
  gold/7-restructure.json  Output mong muốn của một lượt 7-restructure (contracts/restructure.ts): { note, output }.
                        Phán đoán viết tay nằm trong gold/7-restructure.answers.json (câu trả lời của call patch
                        và remap); phần suy ra (ID, change log, revision, coverage) do code tính từ đó
  gold/model.json       Component model viết tay (contracts/model.ts): output mong muốn
                        của bước 3–7 và input của 8-render
  reference/            Fixture chuyển từ nguồn ngoài (vd. reference architecture của KB),
                        cùng contract với gold. Chỉ để so sánh và test render, không phải đáp án
runs/<case>/<run>/      Kết quả mỗi lần chạy (không commit)
eval/                   Script đo
docs/report.pdf         Report của đồ án (thiết kế gốc: Chương 3, mục 4.2 và 4.3). Bảng trang nằm trong CLAUDE.md
docs/adr/               Quyết định kiến trúc, mỗi ADR tối đa một trang
tools/                  plantuml.jar (không commit)
```

Số bước 1–9 khớp với Figure 4.3 trong report. Bước 0 là phần validate input của 4.2.

## Một bước gồm những file nào

| File | Trách nhiệm duy nhất |
|---|---|
| `contract.ts` | Schema LLM phải trả (nhỏ, phẳng) và schema output sau khi code thêm ID |
| `prompt.ts` | Dựng message từ input. Chỉ có chữ, không có logic kiểm tra |
| `normalize.ts` | Sửa khoan dung trước khi validate: hoa/thường, khoảng trắng, default |
| `rules.ts` | Kiểm tra tham chiếu và ngữ nghĩa, sinh finding. Mỗi rule có ID `STEP<n>-...` |
| `step.ts` | Hàm thuần `(input) → { output, findings }`, nối các file trên |
| `step.test.ts` | Test không gọi LLM, chạy trên `cases/*/gold` |
| `step.live.test.ts` | Gọi LLM thật cho riêng bước này, input lấy từ gold của bước trước |

Bước không dùng LLM (0, 8, 9) không có `prompt.ts` và `normalize.ts`.

Bước `8-render` không có `contract.ts` (dùng `contracts/model.ts`) và có thêm hai file:

| File | Trách nhiệm duy nhất |
|---|---|
| `generate.ts` | Hàm thuần: model → PlantUML source + danh sách id thực sự được vẽ (`displayed`). Layout `dot` (có Graphviz), hoặc `smetana` khi quá 8 dependency, cho diagram dạng gọn: liên kết mang số, capability nằm trong bảng dưới diagram, mũi tên vào component bị ≥ 2/3 component khác phụ thuộc được gộp vào nhãn «used by N» (`foldedRelationshipIds`) |
| `render.ts` | File duy nhất gọi ra ngoài: puml → svg qua `tools/plantuml.jar` |

Model đúng mà diagram sai: xem `diagram.puml`. Puml sai thì sửa `generate.ts`; puml đúng mà SVG sai thì sửa `render.ts`.

## Một lần chạy để lại gì

```text
runs/clinic/<run>/
  run.json                 model, hash của prompt, thời gian, token
  2-workflows/
    input.json             bước này nhận gì
    request.json           prompt và schema đã gửi
    raw.json               LLM trả gì, nguyên văn (status, body, thời gian). Lần thử trước
                           được giữ lại thành raw.attempt-<n>.json
    attempts.jsonl         mỗi lần gọi HTTP một dòng: status, ms, token, lỗi (rule ID LLM-...)
    normalized.json        sau normalize
    output.json            record đã có ID
    findings.json          vi phạm theo rule ID
  model.json               component model hiện tại
  diagram.puml
  diagram.svg
  summary.json             các dòng của bảng tiến độ; ghi lại sau mỗi bước, kèm phase, status
                           (running / done / failed) và pid của process run-case
  answers.json             câu trả lời BA nhập trên UI (cùng dạng cases/<case>/answers.json)
  console.log              stdout/stderr của run-case khi chạy từ UI
  9-review/reviews.json    các quyết định accept/reject, chỉ thêm, không sửa (V1, V2, ...)
  9-review/<thời điểm>/    input.json, output.json, findings.json của từng lần gửi review
```

Chạy từ UI, một run có hai pha cùng thư mục: `--phase clarify` (bước 0–1, rồi chờ câu trả lời) và
`--phase build --answers <run>/answers.json` (bước 0, 2–8). Chạy CLI không có `--phase` thì như cũ: 0–8 liền.

Đọc các file của một bước theo đúng thứ tự trên. **File đầu tiên sai chỉ ra chỗ sửa.**

Bước 5–7 chạy trong vòng lặp 7 → 5–6 (`pipeline/refine.ts`, tối đa 2 lượt restructure), nên mỗi lần chạy nằm ở
`<bước>/rev-<n>/`, với n là revision của model mà bước đó nhìn vào: `5-interactions/rev-0/`, `7-restructure/rev-0/`
(ra revision 1), `5-interactions/rev-1/`, ... Revision cũ không bị ghi đè. Lý do vòng lặp dừng (`no_issues`,
`no_progress`, `limit`, `blocked`) và các issue còn mở nằm trong `model.json` và `summary.json`.

Bước gọi LLM nhiều lần (như `2-workflows`) cho mỗi call một thư mục con mang tên call đó: `2-workflows/operations-1/`, `operations-2/`, ... rồi `2-workflows/workflows/`. `request.json`, `raw.json` và `attempts.jsonl` của từng call nằm trong thư mục con của nó, nên call sau không ghi đè call trước. `input.json`, `normalized.json`, `output.json` và `findings.json` vẫn nằm ở thư mục của bước và gộp mọi call theo thứ tự.

## Lỗi ở đâu, sửa ở đó

| Bạn thấy | File sai đầu tiên | Sửa ở |
|---|---|---|
| Input hợp lệ bị từ chối, hoặc ngược lại | (chưa có run) | `steps/0-input/rules.ts` |
| LLM trả thiếu hoặc sai nội dung | `raw.json` | `steps/<n>/prompt.ts`. Lặp lại nhiều lần thì bớt field trong `contract.ts` |
| LLM trả đúng ý nhưng record bị loại | `normalized.json` | `steps/<n>/normalize.ts` |
| Finding sai hoặc thiếu | `findings.json` | `steps/<n>/rules.ts`, tìm theo rule ID |
| ID trùng, reference trỏ sai | `output.json` | `core/` |
| Patch áp sai lên model | `model.json` | `core/` |
| Model đúng, diagram sai | `diagram.puml` | `steps/8-render/` |
| Sai thứ tự bước, chạy lại sai phần | `run.json` | `pipeline/` |
| Timeout, retry, lỗi provider | `request.json` | `llm/` |
| Accept/reject bị chặn hoặc ghi sai | `9-review/<thời điểm>/findings.json` | `steps/9-review/rules.ts` |
| UI hiện sai mà artefact đúng | response của `/api/...` | đúng response: `web/src/`; sai response: `server/app.ts` |
| UI kẹt "đang chạy", run không tiến | `console.log` của run | `server/jobs.ts` (spawn), rồi `pipeline/run-case.ts` |

Rule ID bắt đầu bằng `STEP<n>-`, nên một finding luôn dẫn về đúng một file `rules.ts`.
Rule ID bắt đầu bằng `LLM-` đến từ wrapper, định nghĩa trong `src/llm/rules.ts`.
Wrapper không kiểm nội dung theo contract của bước.

| Rule ID | Khi nào |
|---|---|
| `LLM-BUDGET` | Vượt `LLM_MAX_CALLS` HTTP call trong một process |
| `LLM-HTTP-ERROR` | Provider trả status 4xx/5xx (429 và 5xx được retry trước; riêng 429 chờ 20 giây rồi 40 giây vì tài khoản bị giới hạn theo phút) |
| `LLM-NETWORK-ERROR` | Không nhận được response nào (DNS, kết nối), sau khi hết retry |
| `LLM-BAD-RESPONSE` | HTTP 200 nhưng body không phải chat completion, sau khi hết retry |
| `LLM-TIMEOUT` | Quá `LLM_TIMEOUT_MS`, sau khi hết retry |
| `LLM-NOT-JSON`, `LLM-NOT-OBJECT` | Content không parse được, hoặc root không phải object |
| `LLM-TRUNCATED` | Output bị cắt ở `LLM_MAX_OUTPUT_TOKENS` (`finish_reason: length`), không retry |
| `LLM-DUPLICATE-KEY`, `LLM-FENCED-JSON` | Key lặp trong một object; content bọc trong ``` (không chặn) |

`request.json`, `raw.json`, `attempts.jsonl` do `llm/` ghi; các bước chỉ gọi `callStructured`
trong `src/llm/structured.ts`. Response thành công được cache ở `.cache/llm/` (không commit)
theo hash của model, messages, schema, tham số và `sample`.

## Quy tắc import

- `contracts/` chỉ import `zod`.
- `core/` chỉ import `contracts/`.
- `llm/` chỉ import `contracts/` và `core/`.
- `steps/<n>/` import `contracts/`, `core/`, `llm/`. **Các bước không import lẫn nhau.**
- Chỉ `pipeline/` import `steps/`.
- `server/` chỉ import `pipeline/` (và `contracts/`). `web/` chỉ nói chuyện với `server/` qua HTTP.

Hai bước chỉ nói chuyện với nhau qua file JSON, nên thay một bước không làm hỏng bước khác.

## Lệnh

```bash
pnpm add zod
pnpm add -D typescript tsx vitest @types/node

pnpm test         # test code, không gọi LLM
pnpm test:live    # chỉ chạy *.live.test.ts, gọi LLM thật (cần .env)
pnpm typecheck
pnpm ui           # build web/ rồi mở UI + API tại http://127.0.0.1:8787
pnpm server       # chỉ API (dev: chạy thêm `pnpm web`, Vite ở :5173 proxy /api sang :8787)
pnpm run-case <case> [--cache] [--phase all|clarify|build] [--run <id>] [--answers <file>]
pnpm render <case> [gold|reference]   # chỉ chạy 8-render trên cases/<case>/<gold|reference>/model.json,
                                      # ghi runs/<case>/render-only/diagram.puml, diagram.svg, findings.json
```

Copy `.env.example` thành `.env` và điền endpoint, key, model.
PlantUML: cần có Java. Tải bản 1.2026.10 vào `tools/plantuml.jar`:

```bash
curl -fsSL -o tools/plantuml.jar https://repo1.maven.org/maven2/net/sourceforge/plantuml/plantuml/1.2026.10/plantuml-1.2026.10.jar
```

Kiểm tra `STEP8-RENDER-MISMATCH` đếm phần tử trong SVG theo cấu trúc của đúng bản này.

Graphviz (`brew install graphviz`, kiểm tra bằng `dot -V`): bước 8 dùng layout `dot` để vẽ kiểu UML 2, gồm đường vuông góc,
ball-and-socket giữa hai component nội bộ và mũi tên nét đứt tới external system. Không có Graphviz thì bước 8 tự lùi về
`smetana` (đường cong, không có ball-and-socket) và ghi finding `STEP8-LAYOUT-FALLBACK`.
