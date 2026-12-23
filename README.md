# Distance

Ứng dụng Next.js một màn hình để đo khoảng cách đường chim bay. Chọn hai địa danh, nhập tọa độ dạng `10.77255, 106.69806` hoặc nhấn trên bản đồ. Nút Chia sẻ sao chép liên kết chứa tên và tọa độ hai điểm vào clipboard.

## Chạy cục bộ

Dùng Node.js 22 LTS và npm. Dự án cũng đã được kiểm tra trên Node.js 20.10.

```sh
npm ci
npm run dev
```

Mở [localhost:3000](http://localhost:3000). Để dùng cổng khác, chạy `npm run dev -- --port 3080`.

## Bản đồ

Ứng dụng dùng Leaflet để hiển thị [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/) và tìm địa điểm qua Photon. Cấu hình mặc định không cần API key, tài khoản thanh toán hay tệp `.env.local`. Cần kết nối Internet để tải bản đồ và tìm địa điểm ngoài danh sách có sẵn.

Nếu dùng máy chủ riêng, sao chép `.env.example` thành `.env.local`, điền URL tương ứng rồi khởi động lại máy chủ dev hoặc build lại.

## Dữ liệu và giới hạn

- Gợi ý, tọa độ nhập tay, điểm chọn trên bản đồ và liên kết chia sẻ đều được kiểm tra theo địa giới TP.HCM sau sáp nhập năm 2025, gồm cả Bình Dương, Bà Rịa – Vũng Tàu cũ và Côn Đảo. Bản đồ làm mờ vùng bên ngoài. Đường nối và góc C chỉ minh họa hình học nên có thể đi qua vùng ngoài thành phố.
- `lib/hcmc.json` chứa ranh giới [OpenStreetMap, quan hệ 1973756](https://www.openstreetmap.org/relation/1973756) lấy từ Nominatim với `polygon_threshold=0.0001`, © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Đây là dữ liệu tham khảo có cả phần biển, được lưu cục bộ và có thể sai lệch sát ranh giới. Khi cập nhật, kiểm tra cấu trúc Polygon một vòng khép kín và chạy lại các bài kiểm thử.
- Khoảng cách ước tính theo công thức Haversine, bán kính Trái Đất trung bình 6.371.008,8 m. Phép tính chạy trong trình duyệt và bỏ qua độ cao.
- Gợi ý dùng danh sách địa danh mẫu và [Photon](https://github.com/komoot/photon) với dữ liệu OpenStreetMap. Khi nhập ít nhất ba ký tự và dừng 450 ms, trình duyệt gửi từ khóa đến Photon. Tọa độ hợp lệ được xử lý tại chỗ.
- Máy chủ Photon công cộng chỉ dành cho tìm kiếm thưa. Dịch vụ bản đồ công cộng không có cam kết về độ sẵn sàng. Nếu triển khai cho nhiều người dùng, hãy dùng máy chủ phù hợp với lưu lượng và giấy phép, cấu hình qua `NEXT_PUBLIC_PHOTON_URL` (đường dẫn kết thúc bằng `/api/`) và `NEXT_PUBLIC_OSM_TILE_URL` (mẫu có `{z}/{x}/{y}`). Giữ thông tin ghi công dữ liệu tương ứng.

## Kiểm tra

```sh
npm test
npm run lint
npm run build
npm start
```
