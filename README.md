# Distance

Ứng dụng Next.js một màn hình để so sánh khoảng cách đường chim bay với quãng đường ô tô. Chọn hai địa danh, nhập tọa độ dạng `10.77255, 106.69806` hoặc nhấn trên bản đồ. Nút Chia sẻ sao chép liên kết chứa tên và tọa độ hai điểm vào clipboard.

## Chạy cục bộ

Dùng Node.js 22 LTS và npm. Dự án cũng đã được kiểm tra trên Node.js 20.10.

```sh
npm ci
npm run dev
```

Mở [localhost:3000](http://localhost:3000). Để dùng cổng khác, chạy `npm run dev -- --port 3080`.

## Bản đồ

Ứng dụng dùng Leaflet để hiển thị [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/), tìm địa điểm qua Photon và tìm đường ô tô qua [OSRM](https://routing.openstreetmap.de/about.html). Cấu hình mặc định không cần API key, tài khoản thanh toán hay tệp `.env.local`. Cần kết nối Internet để tải bản đồ, tính tuyến ô tô và tìm địa điểm ngoài danh sách có sẵn.

Nếu dùng máy chủ riêng, sao chép `.env.example` thành `.env.local`, điền URL tương ứng rồi khởi động lại máy chủ dev hoặc build lại.

## Dữ liệu và giới hạn

- Gợi ý, tọa độ nhập tay, điểm chọn trên bản đồ và liên kết chia sẻ đều được kiểm tra theo địa giới TP.HCM sau sáp nhập năm 2025, gồm cả Bình Dương, Bà Rịa – Vũng Tàu cũ và Côn Đảo. Bản đồ làm mờ vùng bên ngoài. Tuyến nối giữa các điểm có thể đi qua tỉnh khác.
- Nét đứt xanh dương biểu diễn đường chim bay. Đường xanh ngọc bám theo hình tuyến ô tô mà OSRM trả về. Trình duyệt gửi tọa độ A, B và điểm trung gian C (nếu có) đến máy chủ tìm đường. Máy chủ công cộng ghi nhật ký yêu cầu và giới hạn một yêu cầu mỗi giây. Mỗi thẻ trình duyệt tự giãn cách yêu cầu và lưu tạm tối đa 16 tuyến. Với nhiều người dùng, đặt `NEXT_PUBLIC_OSRM_URL` thành URL dịch vụ riêng kết thúc bằng `/route/v1/driving`.
- Khi mở trang không có liên kết chia sẻ, ứng dụng chọn Bệnh viện Nhi đồng 2 (Hai Bà Trưng) và Dinh Độc Lập (Lê Duẩn). Với AB dưới 1 km, ứng dụng ưu tiên tìm khúc rẽ gần vuông góc có sẵn trên tuyến ô tô và cộng chiều dài từng đoạn đường do OSRM trả về để chia hai chặng.
- Với AB từ 100 m, ứng dụng có thể thử thêm hai góc C gần đường trong TP.HCM. Mục tiêu là góc ACB gần 90° khi nối các điểm trên đường bằng đoạn thẳng. Lộ trình có thể có nhiều chỗ rẽ và dài hơn tuyến nhanh nhất. OSRM chọn vị trí trên đường trong vòng 300 m quanh A và B. Độ dài các chặng tính từ những vị trí này và làm tròn độc lập với tổng.
- Nếu không có C phù hợp hoặc AB dưới 100 m, ứng dụng tìm tuyến ô tô A → B. Khi không có tuyến hoặc mất kết nối, chỉ hiển thị đường chim bay.
- `lib/hcmc.json` chứa ranh giới [OpenStreetMap, quan hệ 1973756](https://www.openstreetmap.org/relation/1973756) lấy từ Nominatim với `polygon_threshold=0.0001`, © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Đây là dữ liệu tham khảo có cả phần biển, được lưu cục bộ và có thể sai lệch sát ranh giới. Khi cập nhật, kiểm tra cấu trúc Polygon một vòng khép kín và chạy lại các bài kiểm thử.
- Khoảng cách ước tính theo công thức Haversine, bán kính Trái Đất trung bình 6.371.008,8 m. Phép tính chạy trong trình duyệt và bỏ qua độ cao.
- Gợi ý dùng danh sách địa danh mẫu và [Photon](https://github.com/komoot/photon) với dữ liệu OpenStreetMap. Khi nhập ít nhất ba ký tự và dừng 450 ms, trình duyệt gửi từ khóa đến Photon. Tọa độ hợp lệ không được gửi tới Photon.
- Máy chủ Photon công cộng chỉ dành cho tìm kiếm thưa. Dịch vụ bản đồ công cộng không có cam kết về độ sẵn sàng. Nếu triển khai cho nhiều người dùng, hãy dùng máy chủ phù hợp với lưu lượng và giấy phép, cấu hình qua `NEXT_PUBLIC_PHOTON_URL` (đường dẫn kết thúc bằng `/api/`) và `NEXT_PUBLIC_OSM_TILE_URL` (mẫu có `{z}/{x}/{y}`). Giữ thông tin ghi công dữ liệu tương ứng.

## Kiểm tra

```sh
npm test
npm run lint
npm run build
npm start
```
