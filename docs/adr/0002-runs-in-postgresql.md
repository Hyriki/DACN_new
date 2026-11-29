# ADR 0002: Lưu run trong PostgreSQL thay cho thư mục `runs/`

Ngày: 29/11/2026. Trạng thái: chấp nhận.

## Bối cảnh

Từ 11/11/2026 mỗi run là một thư mục `runs/<case>/<run>/` gồm các file JSON, theo quy tắc "end-to-end trước, hạ tầng sau". Điều kiện của quy tắc đó đã đạt: `clinic` và `mama-crm` chạy end-to-end ra SVG, bước 0–9 và UI đã có. Mục "Chưa chốt" của `CLAUDE.md` để ngỏ việc lưu revision bằng file hay database. Ngày 29/11/2026 người làm đồ án chọn PostgreSQL và chọn để database thay hẳn file cho run, không giữ song song.

## Quyết định

1. **Hai bảng, không ORM, không công cụ migration.** `runs` (case, run id, status, phase, pid, thời điểm, `summary`) và `artefacts` (case, run id, `path`, `json` hoặc `text`). Schema được tạo bằng `create table if not exists` mỗi khi mở store; chỉ thêm, không sửa cột cũ.
2. **`path` của artefact giữ nguyên đường dẫn file cũ** (`5-interactions/rev-1/output.json`, `model.json`, `diagram.svg`, `console.log`). Bảng "lỗi ở đâu, sửa ở đó" của README và quy tắc "artefact đầu tiên sai chỉ ra chỗ sửa" không đổi.
3. **Kiểu `json`, không `jsonb`.** `json` giữ nguyên văn bản đã ghi, nên raw response của LLM và thứ tự key của model đọc ra đúng như lúc ghi. Chưa có truy vấn nào cần index của `jsonb`.
4. **Bước không biết database.** Bước vẫn ghi vào `artefactDir`. Với một run, đó là thư mục tạm của hệ điều hành (`src/store/scratch.ts`); pipeline đọc lại và lưu vào `artefacts` sau mỗi bước (kể cả khi bước ném lỗi hoặc bị dừng bằng SIGTERM), rồi xoá. Nhờ vậy `src/llm/` và `src/steps/` cùng toàn bộ test của chúng không đổi.
5. **Một interface `RunStore`** (`src/store/run-store.ts`) với hai bản: PostgreSQL cho pipeline và server, bản trong bộ nhớ cho test. `pnpm test` không cần database.
6. **Vẫn là file:** `cases/` (input, gold), `.cache/` (cache LLM, kết quả `pnpm render`), và `out/` (artefact của live test từng bước và script đo). Chúng không phải run của một case.

## Hệ quả

- Cần một PostgreSQL đang chạy để dùng `run-case` và UI; `DATABASE_URL` nằm trong `.env`, `pnpm db init` tạo database.
- 36 run cũ dạng file (29 clinic, 7 mama-crm) đã được chép vào database ngày 29/11/2026 và đối chiếu từng file với bản trong database (3.128 file, không lệch); sau đó thư mục `runs/` và lệnh chép đã được xoá.
- Nếu process `run-case` bị kill cứng (SIGKILL, mất điện) giữa một bước, artefact của riêng bước đang chạy nằm lại trong thư mục tạm và không vào database. Các bước đã xong thì đã được lưu.
- Danh sách run trên UI đọc `summary`, `model.json` và review của từng run bằng truy vấn riêng. Đủ nhanh với vài chục run trên máy local; khi chậm thì thêm cột vào `runs`, không đổi cấu trúc.

## Lệch so với lựa chọn khác

Ghi thẳng từ `callStructured` và từng bước vào database (không qua thư mục tạm) sẽ đóng được khe hở ở hệ quả thứ ba, nhưng phải đổi chữ ký của mọi bước và viết lại test của `src/llm/` và 7 bước LLM. Chưa làm vì lợi ích nhỏ so với rủi ro làm hỏng các bước đã chạy live.
