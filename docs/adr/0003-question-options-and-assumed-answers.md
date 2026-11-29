# ADR 0003: Câu hỏi cho BA có 3 option; câu BA bỏ qua đi tiếp bằng option recommended, ghi là giả định

Ngày: 29/11/2026. Trạng thái: chấp nhận.

## Bối cảnh

Bước 1 (`1-clarify`) hỏi BA bằng câu hỏi mở. Run clinic có 8 câu, mama-crm 12 câu; BA phải tự gõ từng câu, và câu nào bỏ trống thì pipeline đi tiếp mà không có thông tin đó. Người làm đồ án muốn mỗi câu hỏi kèm sẵn câu trả lời để chọn, và run không bị thiếu thông tin khi BA bỏ qua.

Report 4.2.2 ghi: "The platform must not infer these answers from general design knowledge. [...] A timeout or retry limit does not count as an answer or approval", và 4.2.4: "blocked responsibilities are not treated as confirmed".

## Quyết định

1. **Mỗi câu hỏi của bước 1 mang đúng 3 option** do LLM đề xuất và chỉ ra một option **recommended**. BA chọn một option hoặc chọn "Khác" để tự trả lời. Câu trả lời của BA luôn là text (text của option, hoặc lời của BA), nên `answers.json` không đổi dạng.
2. **BA bỏ qua thì pipeline đi tiếp bằng option recommended**, đưa cho bước 2–7 như một câu trả lời được giả định, tách khỏi câu trả lời của BA (`pipeline/answers.ts`).
3. **Option được tự chọn là giả định, không phải câu trả lời của BA.** Câu hỏi đó vẫn nằm trong `openQuestions` của `model.json`, kèm `assumedAnswer`; diagram và màn hình review vẫn đánh dấu các component nó chạm tới. Đây là cách giữ đúng report: kết quả dựa trên giả định không được coi là đã xác nhận.
4. **Không giả định khi không chắc.** Không có recommended hợp lệ thì câu hỏi vẫn mở như trước. Nếu BA đã có câu trả lời diễn đạt khác về cùng requirement (file `cases/<case>/answers.json`), pipeline không giả định thêm cho các câu hỏi về requirement đó, vì không biết câu trả lời kia có trả lời câu này không.
5. **Chỉ áp dụng cho bước 1.** Câu hỏi bước 7 nêu ra vẫn là câu hỏi mở liệt kê cuối run.

Contract thêm hai field ở mức thấp nhất có thể: `options` (mảng string) và `recommended` (LLM trả `"1"`, `"2"`, `"3"` hoặc `"none"`; code đổi thành index). Ba rule mới, không rule nào chặn: `STEP1-OPTIONS` (không đủ 3 option), `STEP1-NO-RECOMMENDATION`, `STEP1-OPTIONS-WITHOUT-QUESTION`.

## Lệch so với report

Report không nói câu hỏi có option, và không cho platform tự suy ra câu trả lời. Bản cài đặt lệch ở điểm 2: pipeline có đi tiếp với một câu trả lời do LLM đề xuất. Lý do chấp nhận: giả định được ghi rõ nguồn, không bao giờ được ghi thành câu trả lời của BA, và câu hỏi không đóng lại cho tới khi BA trả lời. Chương 4 của report cần thêm một đoạn mô tả cơ chế này như "provisional result dựa trên giả định có gắn cờ".

## Hệ quả

- Bước 2–7 nhận câu trả lời của BA và giả định ở hai mục riêng: "Questions already answered by the BA" và "Assumed answers (not confirmed by the BA)" (`pipeline/answers.ts`). Prompt các bước dặn: record chỉ có, hoặc chỉ mang một chi tiết, nhờ giả định thì `basis` là `unknown`, không bao giờ `explicit`. Lý do: khi hai loại chung một mục, giả định "nhân viên tạo slot" sinh một component mới với trách nhiệm `explicit`, và option recommended đổi giữa các lần chạy bước 1 nên kết quả dao động theo.
- Câu hỏi `neededBy: later` vẫn được giả định và hiện `assumedAnswer` trong `openQuestions`, nhưng không đưa vào bước 2–7: câu trả lời đó là một fact bịa ra (ví dụ tải đỉnh) và không dùng cho component modelling.
- Số câu hỏi mở trên diagram không giảm khi dùng giả định; chỉ giảm khi BA trả lời.
- Run cũ không có `options`: UI hiện ô trả lời tự do như trước, pipeline không giả định gì.
