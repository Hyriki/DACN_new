# ADR 0001: Định nghĩa dùng chung và tiêu chí ranh giới component trong prompt

Ngày: 19/11/2026. Trạng thái: chấp nhận.

## Bối cảnh

Đánh giá 7 run clinic ngày 18–19/11/2026 (Kimi K3 và Claude Opus 5.5) cho thấy phần lớn lỗi chính xác đến từ khái niệm chưa được định nghĩa thống nhất giữa các bước:

- Dependency bị gán `explicit` ở 3/4 run trọn vẹn; gold không có dependency `explicit` nào.
- NFR R3 (p95 ≤ 2 giây) thành responsibility của từng component ở 3/4 run Claude.
- Responsibility trùng nghĩa vụ; một câu hỏi cho BA gộp 3–4 câu con.
- "Responsibility" chỉ được định nghĩa ở bước 3, trong khi bước 4, 5, 7 cũng dùng hoặc tạo responsibility. `too_broad` / `too_narrow` ở bước 5 không có định nghĩa.

Report 4.3 có tiêu chí gom và tách (4.3.2, 4.3.5), nói bước 5 kiểm "overly broad or narrow boundaries" và bước 7 làm split / merge, nhưng không có tiêu chí gộp hay định nghĩa quá rộng / quá hẹp.

## Quyết định

Một file `src/contracts/glossary.ts`, chỉ có text, gồm: một đoạn ngữ cảnh pipeline, định nghĩa các khái niệm, và tiêu chí ranh giới component. Mỗi bước chèn đúng các mục nó dùng vào system prompt và bỏ các câu cũ nói lại cùng ý.

Tiêu chí lấy từ report:

- G1 (4.3.2): gom operation cùng business capability, cùng dữ liệu chính, cùng business rule.
- G3 (4.3.2): dùng chung dữ liệu không đủ để gộp.
- T1 (4.3.2): tách khi khác capability, hoặc khác actor kèm khác dữ liệu và không chung rule.
- T2 (4.3.2, prompt bước 3 sẵn có): rule dùng chung cho nhiều nhóm thành một component riêng.
- T3 (4.3.5): nhu cầu chất lượng khác nhau có source thì cân nhắc tách, ở bước 6, không bắt buộc.
- T4 (4.3.5): không tách vì danh sách dài hay sở thích.

Tiêu chí bổ sung, ngoài report, theo nguyên tắc cohesion / coupling:

- G2: rule đòi các operation nhất quán ngay với nhau thì giữ chung.
- M1 (quá hẹp): một responsibility, phục vụ đúng một component khác, không phải rule dùng chung → gộp vào component đó.
- M2 (quá hẹp): hai component luôn đi cùng nhau, operation nào của bên này cũng cần bên kia, cùng giữ một rule → gộp.
- B1 (quá rộng): phục vụ nhiều actor với capability không liên quan, không chung dữ liệu hay rule → tách.

## Hệ quả

- Prompt dài thêm. Mỗi định nghĩa phải ngắn; chỉ định nghĩa khái niệm, không thêm luật cho từng domain, không thêm business fact.
- Tiêu chí giúp quyết định nhất quán hơn nhưng không ép một đáp án: ví dụ tách "xem hồ sơ bệnh nhân" khỏi "xem dữ liệu phòng khám" đúng theo T1, gộp như gold cũng bảo vệ được.
- Hiệu quả phải đo: 3 run Claude trước và 3 run sau, bằng cùng một script đánh giá. Nếu số đo không tốt hơn thì gỡ bỏ phần không giúp.
- G2, M1, M2, B1 là phần cài đặt bổ sung so với report; ghi vào Chương 5 như một quyết định thiết kế của bản cài đặt.
