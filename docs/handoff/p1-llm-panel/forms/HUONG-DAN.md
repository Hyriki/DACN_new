# Phiếu chấm độc lập · Stage 4.6

Mốc dữ liệu: 64e56c5a2c5df6aa232e77b8d64f9a7267d2e042. Mỗi người giữ bản riêng của hai CSV. Giữ nguyên các cột đến hết source_url. Điền label và evidence trước khi trao đổi với người còn lại. Lưu UTF-8 CSV. Ghi mã người chấm, ngày hoàn tất và vai trò trong tên file hoặc thư bàn giao.

## Bằng chứng trên mỗi dòng

Ghi URL đã đọc, phiên bản/ngày, mục hoặc dòng mã, ranh giới đang xét và một câu giải thích cách đi từ bằng chứng đến nhãn. Với nhãn nhiều thành viên, chỉ ra bằng chứng cho từng thành viên. Nếu nguồn không đủ, ghi rõ đã kiểm mục nào và phần còn thiếu. Mở từng URL trong ô có nhiều URL, ngăn cách bằng dấu chấm phẩy. Có thể bổ sung nguồn gốc trong evidence. Giữ lại cả cách diễn giải bất lợi cho lựa chọn. Tra nguồn sản phẩm/lý thuyết trực tiếp; tránh các trang của dự án chứa nhãn, điểm và kết quả.

## phieu-mu.csv · 196 mục

- level_1, level_2: tổ hợp style toàn hệ thống và ở cấp con được mô tả. drivers: các mục tiêu chất lượng cấp hệ thống. 
- parent: style của phần cha trực tiếp chứa đơn vị focus, có thể là tập con của kiến trúc toàn hệ thống. child_styles: tập style trong chính đơn vị đó. Với mỗi style, nêu cơ chế và thành phần sử dụng nó. Một chuỗi công việc cần chứng cứ về dữ liệu trung gian; một điểm mở rộng cần có host, hợp đồng và triển khai được gọi; một phân tầng cần có vai trò và chiều phụ thuộc.
- boundary: chọn same_unit khi các bước/cơ chế viện dẫn nằm trong cùng đơn vị thực thi; cross_unit khi bằng chứng đặt chúng ở các process/service khác nhau; unclear khi chưa xác định được. Ghi tên process, đường xử lý và ranh giới giao tiếp. child_drivers chỉ lấy thuộc tính chất lượng có bằng chứng áp dụng cho đơn vị focus. Ghi rõ nếu chỉ tìm được mục tiêu của toàn hệ thống.
- Dùng dấu + cho tập style và dấu ; cho tập driver. Dùng none khi không có bằng chứng đủ để gán nhãn. Không dùng none cùng nhãn khác. Driver viết snake_case; dùng cùng một từ cho cùng một khái niệm. Ví dụ performance, scalability, availability, fault_tolerance, maintainability, evolvability, flexibility, modularity, consistency, security. Nếu dùng từ khác hãy giải thích trong evidence. Giá trị ngoài bảng điểm vẫn là thông tin có thể mã hóa.
- C: thành viên bên phải nằm bên trong một đơn vị của thành viên bên trái. A: hai style cùng cấp trong cùng phạm vi. Các ô có source_url trống là câu hỏi lý thuyết; dùng nguồn bên dưới hoặc nguồn tự tìm và điền URL vào evidence. Nêu giả định về ranh giới triển khai, quyền điều khiển hoặc cách chia module; phân biệt ví dụ thực tế với phán quyết tổng quát.
- Các mức: fits_naturally nếu cơ chế và giả định tương thích trực tiếp; extra_effort nếu cần adapter hoặc công tích hợp xác định được; risky nếu còn xung đột đáng kể; should_not nếu giả định thiết yếu xung đột đến mức nên tránh cách ghép. Với C dùng n/a nếu quan hệ lồng không áp dụng. Trường hợp bất định về mức điểm, chọn mức có căn cứ tốt nhất và ghi giới hạn; nếu chưa thể chấm, để trống và báo điều phối viên.

| ID style | Dấu hiệu cần tìm |
| --- | --- |
| layered | Phân chia trách nhiệm theo tầng kỹ thuật và chiều phụ thuộc. |
| modular_monolith | Một đơn vị triển khai với ranh giới module chức năng. |
| pipeline | Nhiều bước chuyển đổi, đầu ra bước trước thành đầu vào bước sau. |
| microkernel | Lõi/host gọi phần mở rộng qua hợp đồng. |
| service_based | Hệ thống phân theo các service nghiệp vụ tương đối lớn. |
| event_driven | Các thành phần phát và tiêu thụ sự kiện. |
| space_based | Các processing unit phối hợp qua không gian dữ liệu dùng chung, thường trong bộ nhớ. |
| orchestration_soa | Thành phần điều phối trung tâm quản lý luồng tương tác service. |
| microservices | Các dịch vụ nhỏ với ranh giới sở hữu và triển khai độc lập. |

Đọc nền về quan hệ kiến trúc: A. Abd-Allah, *Composing Heterogeneous Software Architectures*, Tables 6, 8 (https://www.academia.edu/6568642/Composing_Heterogeneous_Software_Architectures); Garlan, Allen & Ockerbloom, *Architectural Mismatch* (https://kilthub.cmu.edu/articles/journal_contribution/Architectural_Mismatch_or_Why_it_s_hard_to_build_systems_out_of_existing_parts/6603626/1). Khi dùng ví dụ sản phẩm, ghi rõ phạm vi và thời điểm.

## d3-19-cases.csv · nguồn lịch sử

Có bốn phán quyết cho mỗi ID. Đọc nguồn cho đúng thời kỳ và đúng subsystem. Với style_from và style_to, nhập một ID style; dùng monolith_unspecified nếu chỉ biết đó là monolith, unspecified khi thiếu căn cứ nhận diện, n/a khi không có trạng thái tương ứng. label_confidence là độ tin cậy về nhãn style: high khi có mô tả trực tiếp nhất quán của đúng phạm vi, medium khi cần suy luận có căn cứ, low khi nguồn gián tiếp, mâu thuẫn hoặc quá thiếu. outcome nhận positive, negative, mixed, claimed (mục tiêu/tuyên bố chưa có kết quả) hoặc not_extracted (chưa trích được kết quả). Phân biệt kết quả đo, quan sát của tác giả và suy luận của người chấm. Ghi nguồn cho từng ô, kể cả khi thiếu bằng chứng. Bốn trường này kiểm nhãn chuyển đổi, độ tin cậy và outcome; nếu có số đo, ghi số, đơn vị và phạm vi trong evidence.

Điền cả 19 ID để có thể so tập lịch sử và trích đúng tập pilot khi danh mục gốc được xác nhận. Trả hai CSV trực tiếp cho điều phối viên, giữ riêng các phán quyết cho đến khi nộp xong.
