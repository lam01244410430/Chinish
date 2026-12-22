# Thiết kế Học nhóm theo phút học

Nguồn tham chiếu là ảnh `Học nhóm` người dùng gửi: form tạo nhóm, form nhập mã mời 6 ký tự, sảnh nhóm với số thành viên, trạng thái đang học và tiến độ mục tiêu tuần. Yêu cầu then chốt là tiến độ phải theo **phút học thật**, không phải XP.

Tài liệu này mô tả thiết kế đang implement sau khi hợp nhất với nền Học nhóm đã có trên `main`.

## 1. Nguyên tắc sản phẩm

1. Nhóm nhỏ để học cùng nhau; nhóm tạo mới mặc định tối đa 8 người.
2. Mỗi người ở một nhóm hoạt động tại một thời điểm, tránh chia nhỏ tiến độ và làm luồng join/leave phức tạp.
3. Mục tiêu tuần mặc định là phút học; hệ thống vẫn hỗ trợ mục tiêu bài học/từ vì nền hiện tại đã có.
4. Phút học chỉ được ghi khi người học đang tương tác chủ động trong màn làm bài.
5. Treo tab, tab ẩn, offline hoặc chỉ mở trang không được tính.
6. Không làm chat/feed/reward trong MVP.

## 2. Kiến trúc hiện có được giữ lại

Nền trên `main` đã có các phần quan trọng và được giữ:

- `/groups`: lobby tạo phòng, nhập mã mời, danh sách phòng public có phân trang.
- `/groups/[id]`: phòng chi tiết, thành viên, quyền owner, mã mời xoay vòng.
- `group_invite` chỉ lưu HMAC digest của mã, không lưu mã plaintext sau phản hồi tạo mã.
- Mỗi user chỉ có một membership active nhờ partial unique index `group_member_one_active_room`.
- Presence/lifecycle bằng `group_connection`: biết ai đang online, tự chuyển owner khi owner offline quá lâu, xóa phòng trống đến hạn.
- Xác nhận rời phòng đọc lại số thành viên mới nhất và gửi `expectedMemberCount`; mutation kiểm tra số này trong transaction khóa phòng để cảnh báo chuyển owner/xoá phòng không dùng dữ liệu stale.
- `group_goal` hỗ trợ mục tiêu theo tuần và cho phép đổi mục tiêu từ tuần sau.
- `group_credit` là ledger chống trùng theo `(groupId, weekStart, userId, kind, sourceKey)`.

Quyết định tích hợp: không tạo thêm bảng `study_time_segment`. Heartbeat phút học được ghi trực tiếp vào `group_credit`, nhờ đó lobby/detail/leaderboard nhóm dùng cùng một nguồn tiến độ.

## 3. Cách đo phút học

### 3.1 Client

`StudyTimeTracker` được mount ở root layout cho user đã đăng nhập.

Surface được tính:

- `/learn/lesson/[lessonId]` → `lesson`
- `/review` → `review`
- `/exam/[attemptId]` → `exam`

Mỗi lần vào surface tạo `clientId` random. Mỗi 30 giây client gửi:

```json
{
  "clientId": "random-client-id",
  "seq": 1,
  "surface": "review"
}
```

Chỉ gửi khi tất cả đúng:

- `document.visibilityState === "visible"`;
- `navigator.onLine === true`;
- có tương tác chủ động trong tối đa 120 giây gần nhất.

Sự kiện được xem là tương tác chủ động:

- `pointerdown`
- `keydown`
- `wheel`

`focus` và `scroll` không được dùng vì browser có thể tự khôi phục focus/scroll khi điều hướng, làm trang vừa mở bị tính giờ sai.

### 3.2 Server

Endpoint: `POST /api/study-time/heartbeat`.

Server validate bằng `studyHeartbeatSchema`, kiểm tra origin mutation, xác thực user, rồi ghi trong transaction:

1. Lock row user để hai heartbeat đồng thời của cùng user không vượt qua kiểm tra cùng lúc.
2. Xác định nhóm active hiện tại qua `lockCreditGroup()`.
3. Không có nhóm active → `{ counted:false, reason:"no_group" }`.
4. Tìm heartbeat gần nhất cùng `clientId` trong tuần hiện tại.
5. `seq <= seq đã lưu` → duplicate.
6. heartbeat trước mới hơn 20 giây → `too_fast`.
7. Tạo credit cố định 30 giây:

```ts
{
  kind: "MINUTES",
  seconds: 30,
  sourceKey: `heartbeat:${clientId}:${seq}:${surface}`,
  weekStart: utcWeekStart(now),
}
```

`sourceKey` nằm trong unique constraint của `group_credit`, nên retry/replay không cộng thêm phút. Client không được gửi số giây, vì vậy không thể tự khai một phiên nhiều giờ.

## 4. Không cộng dồn thời gian hai lần

Trước khi tích hợp, lesson/review trên `main` tự cộng phút sau khi submit:

- lesson lấy `completedAt - startedAt`, clamp 30–900 giây;
- review ước lượng khoảng cách giữa hai lần rate, tối đa 60 giây.

Cách đó không khớp yêu cầu “phút đang học thật” và sẽ double-count nếu giữ cùng heartbeat. Vì vậy:

- lesson chỉ còn ghi credit `LESSONS` và `WORDS`;
- review chỉ còn ghi credit `WORDS`;
- mọi credit `MINUTES` mới chỉ đến từ heartbeat.

## 5. Hiển thị tiến độ

### Lobby

Mỗi card public có:

- tên nhóm;
- số thành viên/sức chứa;
- số người online;
- mục tiêu tuần;
- progress bar tuần hiện tại.

`listLobby()` aggregate `group_credit` một lần cho tất cả nhóm trong trang:

- `MINUTES`: cộng `seconds`, floor xuống phút;
- `LESSONS`/`WORDS`: đếm credit.

### Detail

`GroupRoom` tiếp tục dùng `getWeeklyProgress()`:

- progress tổng của nhóm;
- giá trị từng thành viên;
- rank cùng điểm;
- presence online từ `group_connection`;
- refresh server-rendered mỗi 30 giây khi tab phòng đang visible, để progress/presence cập nhật gần realtime mà không cần WebSocket.

## 6. Giới hạn và vòng đời

- Nhóm tạo mới mặc định capacity 8.
- API vẫn cho owner cấu hình capacity 2–100 để không phá vỡ các use case lớn đã có.
- Mỗi user một nhóm active.
- Owner có thể chuyển owner, remove member, lock/unlock, public/private, rotate/revoke invite, delete.
- Hệ thống lifecycle hiện có vẫn quyết định auto-transfer/delete; heartbeat phút học không can thiệp lifecycle.

## 7. Bảo mật và privacy

- Mã mời không plaintext trong DB.
- Không trả email thành viên; UI dùng name/alias/fallback.
- API mutation nhóm và heartbeat đều kiểm tra origin.
- Rate-limit join bằng mã đã có từ nền `main`.
- Mọi query danh sách public đều exclude private/expired group.

## 8. Kiểm thử bắt buộc

Unit:

- heartbeat không có nhóm → `no_group`;
- heartbeat đầu tiên tạo credit 30 giây đúng `weekStart/sourceKey`;
- duplicate cùng seq không tạo thêm;
- seq mới trong vòng 20 giây bị `too_fast`;
- hai credit 30 giây floor thành 1 phút trong weekly progress;
- lesson/review không còn tạo `MINUTES`;
- lobby aggregate progress đúng theo goal unit.

E2E browser:

- mở `/review` không tương tác → 0 credit;
- click/keyboard/wheel chủ động → heartbeat tạo credit 30 giây;
- create/public join/private invite/leave/delete/transfer vẫn hoạt động;
- mobile 390px không tràn ngang, target tối thiểu 44px.

## 9. Giới hạn còn lại

- Phút học là xấp xỉ block 30 giây, không phải đồng hồ chính xác tuyệt đối.
- Nếu mất mạng hoặc đóng tab giữa block, phần thời gian chưa heartbeat không được backfill.
- Android offline chưa đồng bộ phút nhóm.
- Không dùng WebSocket; presence vẫn là heartbeat/lifecycle hiện có.
