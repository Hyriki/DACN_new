# DACN

Nền tảng sinh UML component diagram và deployment diagram từ structured BA requirements (đồ án chuyên ngành, HCMUT).
Bản hiện tại chạy được đoạn đầu của pipeline: từ requirements (JSON) tới **initial component diagram** đã qua review
(report 4.2 và 4.3). Các stage sau (4.4–4.8, tới deployment diagram) chưa release; UI đã dành sẵn chỗ cho chúng.

Quy tắc làm việc nằm trong `CLAUDE.md`. File này là bản đồ: code nằm đâu, lỗi thì sửa ở đâu.

## Chạy nhanh

```bash
pnpm install
cp .env.example .env      # điền LLM_BASE_URL, LLM_API_KEY, LLM_MODEL; DATABASE_URL nếu khác mặc định
pnpm db init              # tạo database và bảng (cần PostgreSQL đang chạy)
pnpm ui                   # build UI rồi mở http://127.0.0.1:8787
```

Cần thêm: Java và `tools/plantuml.jar` cho bước 8, Graphviz cho layout đẹp (xem "Cài đặt").

## Bản đồ repo

```text
src/          Pipeline và API (Node, TypeScript)
web/          UI (Vite + React + Tailwind v4)
cases/        Input và gold fixture của từng case
eval/         Script đo
docs/         report.pdf (thiết kế gốc) và adr/ (quyết định kiến trúc, mỗi ADR tối đa một trang)
tools/        plantuml.jar (không commit)
out/          Artefact của live test và script đo (không commit): live/, metrics/, eval/, smoke/
.cache/       Cache response của LLM và kết quả `pnpm render` (không commit)
```

### `src/`: pipeline và API

```text
src/
  contracts/        Kiểu dữ liệu dùng chung (Zod): input, operation, component, relationship,
                    mapping, finding, patch. Không có logic.
  core/             Code thuần, không gọi LLM, không chạm database: cấp ID, kiểm reference,
                    áp patch, phân tích đồ thị dependency, ghi artefact của bước ra thư mục.
  llm/              Mọi thứ chạm tới provider: client, structured call
                    (gọi → normalize → validate → repair), log, cache.
  steps/            Mỗi bước một thư mục, cùng một bộ file (xem "Một bước gồm những file nào").
    0-input/            Validate input bằng code
    1-clarify/          Tìm ambiguity, phân loại, câu hỏi cho BA kèm 3 option và một option recommended
    2-workflows/        Actors, actions, workflows, operation–data–rules
    3-components/       Initial components
    4-mapping/          Requirement / acceptance criterion → component
    5-interactions/     Responsibilities, dependencies, scenario walkthrough
    6-characteristics/  Architectural characteristics ở mức action
    7-restructure/      Patch operations lên component model
    8-render/           Model → PlantUML → SVG (không LLM)
    9-review/           Accept / reject theo revision
  pipeline/         Nơi duy nhất biết thứ tự các bước.
    run.ts              Một run của một case: bước 0–8 theo pha (all | clarify | build)
    refine.ts           Vòng lặp 7 → 5–6, tối đa 2 lượt restructure
    progress.ts         Dòng tiến độ của từng bước và summary của run
    review-run.ts       Bước 9 trên một run đã lưu
    answers.ts          Câu trả lời cho bước 2–7: của BA, và tách riêng, option recommended làm giả định cho câu BA bỏ qua (trừ câu `later`)
    open-questions.ts   Câu hỏi BA chưa trả lời đi kèm model (kể cả câu đang dùng giả định)
    to-model.ts         Kết quả vòng lặp → component model để vẽ
    add-case.ts         Input mới từ UI: bước 0 kiểm tra, rồi ghi cases/<tên>/input.json một lần
  store/            Nơi lưu run.
    run-store.ts        Interface RunStore và RunHandle của một run
    pg-run-store.ts     RunStore trên PostgreSQL (bảng runs, artefacts; schema tạo khi mở store)
    memory-run-store.ts RunStore trong bộ nhớ, cho test
    scratch.ts          Thư mục tạm của một run: bước ghi file vào đó, flush() lưu vào store rồi xoá
  server/           HTTP API của UI (Hono).
    app.ts              Các route và quyền của từng route
    run-view.ts         Một run đã lưu được hiển thị thế nào: state, dòng trong danh sách, chi tiết
    jobs.ts             Chạy run-case trong child process, một job một lúc; log vào store
    main.ts             Điểm vào của server
  cli/              Điểm vào của các lệnh.
    run-case.ts         pnpm run-case
    render.ts           pnpm render
    db.ts               pnpm db init
```

Số bước 1–9 khớp với Figure 4.3 trong report. Bước 0 là phần validate input của 4.2.

### `web/src/`: UI

Mỗi màn hình một thư mục, đặt tên theo bước như `src/steps/`. Trên cùng mọi màn hình là tuyến hành trình từ input
tới deployment diagram (report Figure 4.1): stage đang làm mở ra thành các bước, stage chưa release có khoá.

```text
web/src/
  main.tsx          Điểm vào
  styles.css        Token màu và chữ của giao diện Blueprint; component chỉ dùng utility class
  app/              Khung của ứng dụng.
    App.tsx             Header + tuyến + một màn hình
    routes.ts           Địa chỉ #/<case>/<run>/<view>/<rev-n> ↔ Route
    useAppData.ts       Tải case, run, job từ server; poll khi có thứ đang chạy
    Header.tsx          Thanh trên cùng: chọn case, chọn run, run mới
    RunScreen.tsx       Bảng view → màn hình (mục lục của screens/)
  api/              Mọi thứ đi qua HTTP.
    client.ts           Các lời gọi tới server
    types.ts            Kiểu của case, run, summary, review
    records.ts          Kiểu của record các bước (input, issue, workflow, component, mapping, ...)
  pipeline/         Hiểu biết về hình dạng pipeline, không có React.
    steps.ts            10 bước đã release
    stages.ts           7 stage của report Figure 4.1; release một stage: đổi `released`, thêm `steps`
    status.ts           Trạng thái từng bước suy ra từ summary của run
    views.ts            Các màn hình và địa chỉ nào ra màn hình nào
    track.ts            Các ga trên tuyến cho một màn hình
    format.ts           Cách viết số, thời gian, run id
  run/              Run đang xem.
    context.tsx         RunProvider, useRun: detail, requirement, nháp chưa gửi
    files.ts            useFile, useComponentsAt: tải artefact của run
  layout/           Khung của một màn hình.
    Track.tsx           Tuyến hành trình
    Page.tsx            Vùng cuộn và thanh ghim dưới đáy
    StepPage.tsx        Đầu trang chung của một bước: tag, tiêu đề, chi phí, nút JSON, finding
    RunBanner.tsx       Băng "đang chạy" hoặc "vì sao run dừng" (failure.ts)
  records/          Bảng bản ghi dùng chung giữa các màn hình.
                    InputPreview, ComponentsBrowser, DependencyTable, MappingTable, ScenarioTable
  ui/               Thành phần giao diện không biết gì về run: Button, Sheet, Tabs, Req, ...
  screens/          Mỗi màn hình một thư mục.
    new-run/            Nhận input mới và bắt đầu run (#/<case>/new)
    0-input/            Input mà run đã nhận
    1-clarify/          Câu hỏi cho BA và câu trả lời
    2-workflows/  3-components/  4-mapping/
    5-interactions/  6-characteristics/  7-restructure/    (loop-revision.tsx: chọn revision)
    8-9-result/         Diagram, câu hỏi mở ghim trên component, review, bảng bản ghi
    stage/              Stage chưa release (4.4–4.8)
```

### `cases/<case>/`

| File | Là gì |
|---|---|
| `input.json` | Structured BA requirements. Không sửa tay sau khi đã có |
| `answers.json` | Câu BA đã trả lời: `{ note, answers: [{ question, requirementIds, answer }] }` |
| `source.json` | Nguồn gốc và quy tắc chuyển đổi, nếu case lấy từ ngoài |
| `gold/<bước>.json` | Output mong muốn viết tay của bước đó (`{ note, output }`); là input cho test của bước sau |
| `gold/<bước>.expect.json` | Kỳ vọng mà live test của bước đó chấm theo |
| `gold/1-clarify.json` | Kỳ vọng của bước 1, không phải output mẫu: `mustRaise`, `alreadyInInput`, `thresholds` |
| `gold/1-clarify.labels.json` | Bộ nhãn gán tay cho câu hỏi trích từ các lần chạy thật |
| `gold/7-restructure.answers.json` | Phán đoán viết tay của bước 7; ID, change log, revision do code tính từ đó |
| `gold/model.json` | Component model viết tay: output mong muốn của bước 3–7, input của bước 8 |
| `reference/` | Fixture chuyển từ nguồn ngoài, cùng contract với gold. Để so sánh, không phải đáp án |

Riêng `cases/mama-crm/gold/2…6-*.json` là output thật của các bước đã ghi lại, chỉ dùng làm input cho bước sau.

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
| `generate.ts` | Hàm thuần: model → PlantUML source + danh sách id thực sự được vẽ (`displayed`). Layout `dot` (có Graphviz), hoặc `smetana` khi quá 8 dependency. Mũi tên vào component bị ≥ 2/3 component khác phụ thuộc được gộp vào nhãn «used by N» |
| `render.ts` | File duy nhất gọi ra ngoài: puml → svg qua `tools/plantuml.jar` |

## Một lần chạy để lại gì

Run được lưu trong PostgreSQL (ADR 0002). Bảng `runs` giữ mỗi run một dòng: case, run id, status, phase, pid, thời
điểm và `summary`. Bảng `artefacts` giữ mỗi artefact một dòng, khoá là (case, run, `path`).

Bước không biết database: nó ghi file vào thư mục được giao. Với một run đó là thư mục tạm; `pipeline/progress.ts`
gọi `scratch.flush()` sau mỗi bước để lưu các file đó vào `artefacts` dưới cùng đường dẫn, rồi xoá thư mục tạm.

```text
<run> (các path trong bảng artefacts)
  2-workflows/
    input.json           bước này nhận gì
    request.json         prompt và schema đã gửi
    raw.json             LLM trả gì, nguyên văn. Lần thử trước được giữ thành raw.attempt-<n>.json
    attempts.jsonl       mỗi lần gọi HTTP một dòng: status, ms, token, lỗi (rule ID LLM-...)
    normalized.json      sau normalize
    output.json          record đã có ID
    findings.json        vi phạm theo rule ID
  model.json             component model cuối, kèm openQuestions: câu hỏi BA chưa trả lời, và
                         assumedAnswer nếu pipeline đã đi tiếp bằng option recommended (ADR 0003)
  diagram.puml
  diagram.svg
  answers.json           câu trả lời BA chọn hoặc tự gõ trên UI (luôn là text; câu bỏ qua không có ở đây)
  console.log            stdout/stderr của run-case khi chạy từ UI
  9-review/reviews.json  các quyết định accept/reject, chỉ thêm, không sửa
  9-review/<thời điểm>/  input.json, output.json, findings.json của từng lần gửi review
```

- **Đọc artefact của một bước theo thứ tự trên. Artefact đầu tiên sai chỉ ra chỗ sửa.**
- Xem một artefact: mở `/api/cases/<case>/runs/<run>/files/<path>`, hoặc
  `psql dacn -Atc "select json from artefacts where run_id='<run>' and path='2-workflows/output.json'"`.
- Bước 5–7 chạy trong vòng lặp, nên mỗi lần chạy nằm ở `<bước>/rev-<n>/`, n là revision mà bước đó nhìn vào.
  Revision cũ không bị ghi đè. Lý do vòng lặp dừng nằm trong `model.json` và `runs.summary`.
- Bước gọi LLM nhiều lần cho mỗi call một thư mục con (`2-workflows/operations-1/`, ...), nên call sau không ghi đè
  call trước.
- Chạy từ UI, một run có hai pha cùng run id: `clarify` (bước 0–1, rồi chờ câu trả lời) và `build` (bước 0, 2–8,
  đọc `answers.json` của chính run đó).

## Lỗi ở đâu, sửa ở đó

### Pipeline

| Bạn thấy | Artefact sai đầu tiên | Sửa ở |
|---|---|---|
| Input hợp lệ bị từ chối, hoặc ngược lại | (chưa có run) | `steps/0-input/rules.ts` |
| LLM trả thiếu hoặc sai nội dung | `raw.json` | `steps/<n>/prompt.ts`. Lặp lại nhiều lần thì bớt field trong `contract.ts` |
| LLM trả đúng ý nhưng record bị loại | `normalized.json` | `steps/<n>/normalize.ts` |
| Finding sai hoặc thiếu | `findings.json` | `steps/<n>/rules.ts`, tìm theo rule ID |
| ID trùng, reference trỏ sai | `output.json` | `core/` |
| Patch áp sai lên model | `model.json` | `core/` |
| Model đúng, puml sai | `diagram.puml` | `steps/8-render/generate.ts` |
| Puml đúng, SVG sai | `diagram.svg` | `steps/8-render/render.ts` |
| Sai thứ tự bước, chạy sai pha | `runs.summary` (các dòng `rows`) | `pipeline/run.ts`; vòng lặp 5–7: `pipeline/refine.ts` |
| Timeout, retry, lỗi provider | `request.json`, `attempts.jsonl` | `llm/` |
| Câu hỏi thiếu option, hoặc giả định sai câu | `1-clarify/output.json` (`options`, `recommended`), rồi `model.json` (`openQuestions`) | `steps/1-clarify/` (prompt, `rules.ts`); chọn câu nào để giả định: `pipeline/answers.ts` |
| Accept/reject bị chặn hoặc ghi sai | `9-review/<thời điểm>/findings.json` | `steps/9-review/rules.ts` |
| Bước đã chạy mà artefact không có trong database | bảng `artefacts` của run | `store/scratch.ts`, rồi `store/pg-run-store.ts` |
| Lỗi PostgreSQL khi mở UI hay `run-case` | thông báo lúc khởi động | `DATABASE_URL` trong `.env`, `pnpm db init` |

### UI

Trước hết mở response của `/api/...` trong tab Network. Response sai: lỗi ở server. Response đúng: lỗi ở `web/src`.

| Bạn thấy | Sửa ở |
|---|---|
| Response của API sai hoặc thiếu field | `server/run-view.ts` (nội dung của run), `server/app.ts` (route, mã lỗi) |
| UI kẹt "đang chạy", run không tiến | `console.log` của run, rồi `server/jobs.ts` |
| Một màn hình hiện sai | `web/src/screens/<tên màn hình>/` (bảng `app/RunScreen.tsx` cho biết view nào ra màn hình nào) |
| Một bảng hiện sai ở nhiều màn hình | `web/src/records/` |
| Tuyến trên cùng sai trạng thái, sai ga | `web/src/pipeline/track.ts`, `status.ts` (có test); cách vẽ: `layout/Track.tsx` |
| Mở sai màn hình, link không giữ được chỗ | `web/src/app/routes.ts`, `pipeline/views.ts` (có test) |
| Dữ liệu không tự cập nhật khi run đang chạy | `web/src/app/useAppData.ts` |
| Băng "đang chạy" hoặc lý do run dừng sai | `web/src/layout/RunBanner.tsx`, `failure.ts` |
| Diagram lệch, chấm câu hỏi sai chỗ, zoom lỗi | `web/src/screens/8-9-result/diagram-svg.ts`, `Canvas.tsx`, `usePanZoom.ts` |
| Màu, cỡ chữ, khoảng cách chung | `web/src/styles.css`, `web/src/ui/` |

### Rule ID

Rule ID bắt đầu bằng `STEP<n>-` dẫn về đúng một file `steps/<n>-*/rules.ts`.
Rule ID bắt đầu bằng `LLM-` đến từ wrapper, định nghĩa trong `src/llm/rules.ts`:

| Rule ID | Khi nào |
|---|---|
| `LLM-BUDGET` | Vượt `LLM_MAX_CALLS` HTTP call trong một process |
| `LLM-HTTP-ERROR` | Provider trả 4xx/5xx (429 và 5xx được retry trước; 429 chờ 20 giây rồi 40 giây) |
| `LLM-NETWORK-ERROR` | Không nhận được response nào, sau khi hết retry |
| `LLM-BAD-RESPONSE` | HTTP 200 nhưng body không phải chat completion, sau khi hết retry |
| `LLM-TIMEOUT` | Quá `LLM_TIMEOUT_MS`, sau khi hết retry |
| `LLM-NOT-JSON`, `LLM-NOT-OBJECT` | Content không parse được, hoặc root không phải object |
| `LLM-TRUNCATED` | Output bị cắt ở `LLM_MAX_OUTPUT_TOKENS`, không retry |
| `LLM-DUPLICATE-KEY`, `LLM-FENCED-JSON` | Key lặp trong một object; content bọc trong ``` (không chặn) |

`request.json`, `raw.json`, `attempts.jsonl` do `llm/` ghi; các bước chỉ gọi `callStructured`.
Response thành công được cache ở `.cache/llm/` theo hash của model, messages, schema, tham số và `sample`.
`run-case` và run mở từ UI mặc định replay cache: cùng case, cùng câu trả lời thì ra cùng model; input hay
câu trả lời đổi thì key đổi, call đó gọi LLM thật. `--fresh` (UI: ô "Gọi LLM mới") bỏ qua cache cho mọi bước;
bước build theo lựa chọn của bước clarify, và `summary` của run ghi `useCache`. Request không gửi
`temperature`, `top_p`, `seed`: Claude qua endpoint OpenAI-compatible trả HTTP 400 cho hai cái đầu và bỏ qua
`seed` (đo 29/11/2026, ghi trong `src/llm/config.ts`).

## Quy tắc import

```text
contracts ← core ← llm ← steps ← pipeline ← server, cli
                              store ←──────┘
```

- `contracts/` chỉ import `zod`. `core/` chỉ import `contracts/`. `llm/` chỉ import `contracts/` và `core/`.
- `steps/<n>/` import `contracts/`, `core/`, `llm/`. **Các bước không import lẫn nhau** và không import `store/`.
- `store/` không import gì trong `src/` ngoài chính nó.
- Chỉ `pipeline/` import `steps/`. `server/` và `cli/` import `pipeline/` và `store/`.
- `web/` chỉ nói chuyện với `server/` qua HTTP. Trong `web/src`: `ui/` không import gì ngoài `api/types`;
  `pipeline/` không import React; `screens/` không import lẫn nhau (dùng chung thì đưa vào `records/` hoặc `layout/`).

## Lệnh

```bash
pnpm test         # test code, không gọi LLM, không cần database
pnpm test:live    # chỉ *.live.test.ts, gọi LLM thật (cần .env); artefact ra out/live/
pnpm typecheck
pnpm ui           # build web/ rồi mở UI + API tại http://127.0.0.1:8787
pnpm server       # chỉ API (dev: chạy thêm `pnpm web`, Vite ở :5173 proxy /api sang :8787)
pnpm db init      # tạo database của DATABASE_URL (mặc định postgres://localhost:5432/dacn) và hai bảng
pnpm run-case <case> [--fresh] [--phase all|clarify|build] [--run <id>] [--answers <file>]
pnpm render <case> [gold|reference]   # chỉ bước 8 trên cases/<case>/<gold|reference>/model.json,
                                      # ghi ra .cache/render/<case>/
```

## Cài đặt

- **Node và pnpm**: `pnpm install`.
- **`.env`**: copy từ `.env.example`, điền endpoint, key, model của LLM và `DATABASE_URL`.
- **PostgreSQL**: một server đang chạy (ví dụ `brew services start postgresql@16`), rồi `pnpm db init` một lần.
  `pnpm test` không cần database: test của server dùng store trong bộ nhớ, phần test PostgreSQL của
  `store/run-store.test.ts` tự bỏ qua khi không kết nối được.
- **PlantUML**: cần Java. Tải bản 1.2026.10 vào `tools/plantuml.jar`; kiểm tra `STEP8-RENDER-MISMATCH` đếm phần tử
  trong SVG theo cấu trúc của đúng bản này.

  ```bash
  curl -fsSL -o tools/plantuml.jar https://repo1.maven.org/maven2/net/sourceforge/plantuml/plantuml/1.2026.10/plantuml-1.2026.10.jar
  ```

- **Graphviz** (`brew install graphviz`, kiểm tra bằng `dot -V`): bước 8 dùng layout `dot` để vẽ kiểu UML 2. Không có
  thì bước 8 tự lùi về `smetana` và ghi finding `STEP8-LAYOUT-FALLBACK`.
