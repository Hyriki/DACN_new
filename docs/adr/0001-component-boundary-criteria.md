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

Bổ sung 19/11/2026, sau run mama-crm `2026-11-19T03-26-25-319Z` (14 → 10 component nhưng vẫn 30 dependency; cạnh "phải tuân luật phân quyền" từ mọi component cấu hình, và component xoá dữ liệu là hub với 4 cạnh mới):

- T2 thu hẹp: rule dùng chung chỉ thành component riêng khi có logic hoặc dữ liệu riêng (ví dụ dữ liệu nào thuộc chủ sở hữu / tổ chức nào). Clinic giữ nguyên component kiểm soát truy cập.
- T2a: điều kiện chỉ giới hạn ai được bắt đầu thao tác ("chỉ admin được cấu hình") đi theo các operation đó, không thành component, không tạo dependency.
- D1: nghĩa vụ áp lên dữ liệu của mọi component (xoá, lưu giữ theo thời hạn) là responsibility của từng chủ sở hữu dữ liệu; một component có thể giữ chính sách chung (khi nào, cái gì) và các chủ sở hữu phụ thuộc vào nó, thay vì một component với tay vào mọi component khác.

## Hệ quả

- Prompt dài thêm. Mỗi định nghĩa phải ngắn; chỉ định nghĩa khái niệm, không thêm luật cho từng domain, không thêm business fact.
- Tiêu chí giúp quyết định nhất quán hơn nhưng không ép một đáp án: ví dụ tách "xem hồ sơ bệnh nhân" khỏi "xem dữ liệu phòng khám" đúng theo T1, gộp như gold cũng bảo vệ được.
- Hiệu quả phải đo: 3 run Claude trước và 3 run sau, bằng cùng một script đánh giá. Nếu số đo không tốt hơn thì gỡ bỏ phần không giúp.
- G2, M1, M2, B1 là phần cài đặt bổ sung so với report; ghi vào Chương 5 như một quyết định thiết kế của bản cài đặt.
