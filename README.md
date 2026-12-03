<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/e51d160e-229e-4d0f-8f07-e8187fbcd6a1

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Cơ sở dữ liệu tập trung (Supabase) – đồng bộ máy tính ↔ điện thoại

Ứng dụng lưu tài khoản (học sinh / phụ huynh / giáo viên), hồ sơ 5 chặng,
lịch sử trò chuyện AI và ghi chú của giáo viên trong Supabase. Nếu chưa cấu
hình Supabase, máy chủ tự lưu vào tệp JSON trong `.data/` (chỉ phù hợp để thử
trên máy; Render sẽ xoá thư mục này mỗi lần deploy).

### 1. Tạo project Supabase miễn phí
1. Vào https://supabase.com → đăng nhập → **New project**.
2. Đặt tên, chọn mật khẩu database, chờ project khởi tạo xong.

### 2. Tạo bảng dữ liệu
1. Mở **SQL Editor** của project.
2. Copy toàn bộ nội dung file `supabase/schema.sql` trong repo, dán vào và bấm **Run**.

### 3. Lấy khóa kết nối
1. Vào **Project Settings → API**.
2. Ghi lại **Project URL** (dạng `https://xxxx.supabase.co`).
3. Ghi lại **Secret key** (mới) hoặc **service_role** key (cũ) ở mục *Project API keys*.
   Đây là khóa bí mật, chỉ dùng ở máy chủ – không dán vào mã giao diện.
4. **Publishable key** (`sb_publishable_...`) không bắt buộc với máy chủ hiện tại.

### 4. Dán khóa vào `.env` khi chạy trên máy
Tạo file `.env` ở thư mục gốc (đã có trong `.gitignore`, không commit):

```
SUPABASE_URL="https://xxxx.supabase.co"
SUPABASE_SERVICE_ROLE_KEY="dán-service-role-key"
GEMINI_API_KEY="khóa-gemini"
```

### 5. Khai báo trên Render
1. Vào Render → chọn service của ứng dụng → tab **Environment**.
2. Thêm hai biến `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` (cùng
   `GEMINI_API_KEY` nếu chưa có), bấm **Save Changes**.
3. Render tự redeploy. Khi khởi động, log máy chủ sẽ ghi
   `... Supabase ...` nếu kết nối đám mây đã bật.

Sau khi cấu hình, đăng nhập trên máy tính rồi mở điện thoại bằng cùng tài
khoản: dữ liệu 5 chặng, nhật ký và lịch sử AI được tải từ cơ sở dữ liệu chung;
mọi thay đổi mới được lưu lại và đồng bộ cho phụ huynh đã liên kết PIN cùng
giáo viên chủ nhiệm `CoThuy912`.

## Thông báo điện thoại (Web Push)

Thông báo trong ứng dụng được lưu cùng lịch sử đã đọc trên máy chủ. Web Push
cần HTTPS, Supabase schema có hai bảng `notification_subscriptions` và
`notifications` (chạy lại `supabase/schema.sql` an toàn vì các lệnh dùng
`if not exists`), cùng một cặp khóa VAPID:

1. Tạo khóa bằng `npx web-push generate-vapid-keys`.
2. Cấu hình `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` và `VAPID_SUBJECT` trong
   biến môi trường máy chủ. Không đưa khóa riêng vào frontend hoặc GitHub.
3. Triển khai lại máy chủ; người dùng đăng nhập, mở Trung tâm thông báo và
   bấm **Bật thông báo trên thiết bị này**. Quyền được hỏi theo từng thiết bị.
4. Android/Chrome: cài PWA hoặc cho phép thông báo trong trình duyệt. iPhone/iPad:
   dùng Safari, chọn **Chia sẻ → Thêm vào Màn hình chính**, mở ứng dụng vừa cài,
   rồi bật thông báo trong ứng dụng (iOS/iPadOS 16.4 trở lên).

Job kiểm tra lịch chạy mỗi 5 phút khi tiến trình máy chủ hoạt động và chạy lại
khi máy chủ khởi động. Để không phụ thuộc việc dịch vụ bị tạm dừng, có thể gọi
`POST /api/notifications/run` từ cron bên ngoài mỗi 5 phút với
`Authorization: Bearer $NOTIFICATION_CRON_SECRET`; endpoint cũng cho phép giáo
viên đăng nhập chạy kiểm tra thủ công. Dedupe theo ngày giờ Việt Nam, loại sự
kiện và ID bản ghi giúp lần chạy lặp không tạo thông báo trùng.

### Kiểm thử nhanh

- Dùng **Gửi thông báo thử** trong Trung tâm thông báo để kiểm tra quyền, push
  và mở lại ứng dụng.
- Giáo viên: để một phản hồi AI ở hàng chờ hoặc tạo lịch họp cho hôm nay; bật
  thông báo rồi chọn **Kiểm tra thông báo hôm nay** (hoặc gọi endpoint cron).
- Phụ huynh: tạo lịch họp cho ngày mai với tùy chọn mời phụ huynh; hoàn tất
  lộ trình của học sinh để kiểm tra thông báo sự kiện hoàn thành.
- Học sinh: đặt một việc kế hoạch ngắn hạn hoặc hạn CHỐT vào hôm nay; giáo viên
  chỉnh sửa phản hồi AI để kiểm tra thông báo tức thời.
- Mỗi thông báo có thể mở lại ở chuông trong ứng dụng; chọn một dòng sẽ chuyển
  đến đúng hồ sơ/mục liên quan.
