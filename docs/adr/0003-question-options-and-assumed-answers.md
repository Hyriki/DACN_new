# ADR 0003: Câu hỏi cho BA có 3 option; câu BA bỏ qua đi tiếp bằng option recommended, ghi là giả định

Ngày: 29/11/2026. Trạng thái: chấp nhận.

## Bối cảnh

Bước 1 (`1-clarify`) hỏi BA bằng câu hỏi mở. Run clinic có 8 câu, mama-crm 12 câu; BA phải tự gõ từng câu, và câu nào bỏ trống thì pipeline đi tiếp mà không có thông tin đó. Người làm đồ án muốn mỗi câu hỏi kèm sẵn câu trả lời để chọn, và run không bị thiếu thông tin khi BA bỏ qua.

Report 4.2.2 ghi: "The platform must not infer these answers from general design knowledge. [...] A timeout or retry limit does not count as an answer or approval", và 4.2.4: "blocked responsibilities are not treated as confirmed".

## Quyết định

1. **Mỗi câu hỏi của bước 1 mang đúng 3 option** do LLM đề xuất và chỉ ra một option **recommended**. BA chọn một option hoặc chọn "Khác" để tự trả lời. Câu trả lời của BA luôn là text (text của option, hoặc lời của BA), nên `answers.json` không đổi dạng.
2. **BA bỏ qua thì pipeline đi tiếp bằng option recommended**, đưa cho bước 2–7 như một câu trả lời (`pipeline/answers.ts`).
3. **Option được tự chọn là giả định, không phải câu trả lời của BA.** Câu hỏi đó vẫn nằm trong `openQuestions` của `model.json`, kèm `assumedAnswer`; diagram và màn hình review vẫn đánh dấu các component nó chạm tới. Đây là cách giữ đúng report: kết quả dựa trên giả định không được coi là đã xác nhận.
4. **Không giả định khi không chắc.** Không có recommended hợp lệ thì câu hỏi vẫn mở như trước. Nếu BA đã có câu trả lời diễn đạt khác về cùng requirement (file `cases/<case>/answers.json`), pipeline không giả định thêm cho các câu hỏi về requirement đó, vì không biết câu trả lời kia có trả lời câu này không.
5. **Chỉ áp dụng cho bước 1.** Câu hỏi bước 7 nêu ra vẫn là câu hỏi mở liệt kê cuối run.

Contract thêm hai field ở mức thấp nhất có thể: `options` (mảng string) và `recommended` (LLM trả `"1"`, `"2"`, `"3"` hoặc `"none"`; code đổi thành index). Ba rule mới, không rule nào chặn: `STEP1-OPTIONS` (không đủ 3 option), `STEP1-NO-RECOMMENDATION`, `STEP1-OPTIONS-WITHOUT-QUESTION`.

## Lệch so với report

Report không nói câu hỏi có option, và không cho platform tự suy ra câu trả lời. Bản cài đặt lệch ở điểm 2: pipeline có đi tiếp với một câu trả lời do LLM đề xuất. Lý do chấp nhận: giả định được ghi rõ nguồn, không bao giờ được ghi thành câu trả lời của BA, và câu hỏi không đóng lại cho tới khi BA trả lời. Chương 4 của report cần thêm một đoạn mô tả cơ chế này như "provisional result dựa trên giả định có gắn cờ".

## Hệ quả

- Prompt của bước 2–7 nhận nhiều câu trả lời hơn trước (cả BA lẫn giả định) dưới cùng một mục "Questions already answered by the BA". Các bước đó không phân biệt hai loại; việc gắn cờ do code làm ở `openQuestions`. Nếu cần record dựa trên giả định mang `basis` khác đi thì phải sửa prompt của các bước đó và chạy lại live.
- Số câu hỏi mở trên diagram không giảm khi dùng giả định; chỉ giảm khi BA trả lời.
- Run cũ không có `options`: UI hiện ô trả lời tự do như trước, pipeline không giả định gì.
