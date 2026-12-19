# Thiết kế chi tiết tính năng Học nhóm cho Chinish — bản phút học

Nguồn tham chiếu: màn `Học nhóm` trong ảnh người dùng gửi — hero mô tả học cùng bạn, form tạo nhóm, form nhập mã mời 6 ký tự, sảnh nhóm 3 cột với trạng thái thành viên/mục tiêu tuần/đang học. Bản này thay thế phương án XP tuần trước đó vì người dùng chọn **đúng kiểu phút học như ảnh mẫu**.

## 1. Kết quả kiểm tra repo ảnh hưởng thiết kế

| Khu vực | Hiện trạng | Quyết định |
|---|---|---|
| Auth | Auth.js credentials + JWT; page dùng `requireUserPage()`, API/action dùng `requireUser()` | Học nhóm bắt buộc đăng nhập |
| DB | PostgreSQL + Prisma; production migration chạy qua `prisma migrate deploy` trong Vercel build | Thêm migration mới, không sửa dữ liệu hiện có |
| Thời gian học | Chưa có time-tracking; lesson/review/exam chỉ lưu mốc bắt đầu/kết thúc | Thêm heartbeat time-tracking riêng, không suy ra từ timestamp bài học |
| Tiến độ hiện có | XP/streak theo UTC trong `user_progress`; lesson XP trong `lesson_attempt` | Phút nhóm là metric riêng, không ảnh hưởng XP/streak hiện có |
| Privacy | Leaderboard che email bằng `displayLeaderboardName()` | Reuse/tách helper hiển thị tên an toàn |
| UI | Tailwind tokens `card/input/btn`, `next-intl` vi/en/zh | Không hardcode text/màu |
| Navigation | Header đã có nhiều item, mobile chật | Thêm icon Học nhóm và phải regression test mobile |
| Android | Capacitor offline, không có backend social | MVP web responsive; offline Android không đồng bộ phút nhóm |

## 2. Mục tiêu sản phẩm

Học nhóm giúp người học tiếng Trung có trách nhiệm nhóm nhẹ nhàng:

1. Tạo nhóm nhỏ tối đa 8 người.
2. Đặt mục tiêu **phút học của cả nhóm theo tuần**.
3. Mời bạn bằng mã 6 ký tự.
4. Nhìn thấy tiến độ nhóm, đóng góp từng thành viên và ai đang học.
5. Chỉ tính thời gian đang làm bài/học thật, không tính treo tab.

## 3. Phạm vi MVP

### Có trong MVP

- `/groups` theo tinh thần ảnh tham chiếu:
  - Hero “Học nhóm”.
  - Card “Tạo nhóm học”.
  - Card “Có mã mời?”.
  - “Sảnh nhóm” gồm nhóm public và nhóm của tôi.
- `/groups/[groupId]`:
  - Progress phút tuần của nhóm.
  - Danh sách thành viên, phút đóng góp, số phiên/đang học.
  - Mã mời, copy mã, rời nhóm, xóa nhóm/chuyển owner.
- Nhóm public hiện trong sảnh; private chỉ vào bằng mã.
- Tracking phút học ở các surface làm bài:
  - `/learn/lesson/[lessonId]`
  - `/review`
  - `/exam/[attemptId]`

### Không làm trong MVP

- Chat nhóm, feed, comment, upload avatar.
- WebSocket/presence realtime chính xác.
- Đồng bộ offline Android.
- Moderation/report tên nhóm.
- Reward/league/season.

## 4. Cách đo phút học đáng tin

### 4.1 Heartbeat client

Một component client `StudyTimeTracker` được mount trong root layout nhưng chỉ hoạt động khi pathname thuộc surface làm bài.

- Mỗi lần vào surface tạo `clientSessionId` random (uuid/crypto random).
- Mỗi 30 giây gửi heartbeat `{ clientId, seq, surface }`.
- Chỉ gửi khi:
  - `document.visibilityState === "visible"`;
  - có tương tác gần nhất (`pointerdown`, `keydown`, `scroll`, `focus`) trong 120 giây;
  - trình duyệt online.
- Không gửi khi tab ẩn/khóa máy/không tương tác.
- `seq` tăng dần từ 1. Replay cùng `clientId+seq` không cộng thêm.

### 4.2 Server ghi segment cố định

Mỗi heartbeat hợp lệ tạo một segment **30 giây do server cố định**, client không gửi số giây.

```ts
seconds = 30
```

Server kiểm tra thêm:

- `clientId` hợp lệ, `seq` integer dương.
- Composite key `(userId, clientId, seq)` chống duplicate/retry.
- Nếu heartbeat trước của cùng `clientId` mới hơn 20 giây → từ chối spam nhưng không lỗi UI.
- Không backfill khoảng offline/treo tab; mất heartbeat là mất thời gian đó.

Đây là đo xấp xỉ theo block 30 giây, đủ đúng cho mục tiêu nhóm và không thể bị client khai một lần nhiều giờ.

## 5. Data model Prisma

```prisma
enum StudyGroupRole {
  OWNER
  MEMBER

  @@map("study_group_role")
}

enum StudySurface {
  LESSON
  REVIEW
  EXAM

  @@map("study_surface")
}

model StudyGroup {
  id                 String   @id @default(cuid())
  name               String
  inviteCode         String   @unique @map("invite_code")
  weeklyGoalMinutes  Int      @map("weekly_goal_minutes")
  isPublic           Boolean  @default(true) @map("is_public")
  createdAt          DateTime @default(now()) @map("created_at")
  updatedAt          DateTime @updatedAt @map("updated_at")
  members            StudyGroupMember[]

  @@index([isPublic, createdAt], map: "study_group_public_created_idx")
  @@map("study_group")
}

model StudyGroupMember {
  groupId  String         @map("group_id")
  group    StudyGroup     @relation(fields: [groupId], references: [id], onDelete: Cascade)
  userId   String         @map("user_id")
  user     User           @relation(fields: [userId], references: [id], onDelete: Cascade)
  role     StudyGroupRole @default(MEMBER)
  joinedAt DateTime       @default(now()) @map("joined_at")

  @@id([groupId, userId])
  @@index([userId, joinedAt], map: "study_group_member_user_idx")
  @@index([groupId, role], map: "study_group_member_group_role_idx")
  @@map("study_group_member")
}

model StudyTimeSegment {
  userId    String       @map("user_id")
  user      User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  clientId  String       @map("client_id")
  seq       Int
  surface   StudySurface
  seconds   Int          @default(30)
  occurredAt DateTime    @default(now()) @map("occurred_at")

  @@id([userId, clientId, seq])
  @@index([userId, occurredAt], map: "study_time_segment_user_occurred_idx")
  @@index([occurredAt], map: "study_time_segment_occurred_idx")
  @@map("study_time_segment")
}
```

Quan hệ thêm vào `User`:

```prisma
studyGroupMemberships StudyGroupMember[]
studyTimeSegments      StudyTimeSegment[]
```

Ràng buộc app-level:

- Tối đa 8 members/group.
- Mỗi user tối đa 3 nhóm đang tham gia.
- Tạo tối đa 5 nhóm/ngày/user.
- Group name trim/collapse whitespace, 3–60 chars.
- Weekly goal minutes mặc định 600, min 60, max 10.000.
- Invite code regex `^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$` — bỏ ký tự dễ nhầm.

Không cần bảng session riêng trong MVP: heartbeat segment đã là ledger nhỏ nhất, idempotent và dễ aggregate.

## 6. Cách tính tuần và phút nhóm

- Tuần bắt đầu **Monday 00:00 UTC**, kết thúc trước Monday kế tiếp, đồng nhất với streak UTC hiện có.
- Segment chỉ tính nếu:
  - `occurredAt` trong tuần hiện tại;
  - `occurredAt >= member.joinedAt`.
- Phút user = `floor(sum(seconds)/60)`.
- Phút nhóm = tổng phút members hiện tại.
- Progress bar cap 100%, số hiển thị vẫn giữ giá trị thật nếu vượt mục tiêu.

Query detail tránh N+1:

```sql
SELECT
  m.user_id,
  COALESCE(SUM(s.seconds), 0)::integer AS weekly_seconds,
  COUNT(DISTINCT s.client_id)::integer AS sessions
FROM study_group_member m
LEFT JOIN study_time_segment s
  ON s.user_id = m.user_id
 AND s.occurred_at >= m.joined_at
 AND s.occurred_at >= $weekStart
 AND s.occurred_at < $weekEnd
WHERE m.group_id = $groupId
GROUP BY m.user_id
```

## 7. Trạng thái “đang học”

Vì heartbeat có `surface` và `occurredAt`, presence MVP không cần WebSocket:

- “Đang học” nếu có heartbeat trong 90 giây gần nhất.
- “Hoạt động gần đây” nếu có heartbeat trong 15 phút gần nhất nhưng không còn trong 90 giây.
- Không hiển thị nếu cũ hơn.

Đây vẫn là xấp xỉ hợp lý vì heartbeat chỉ phát khi user đang tương tác trong màn học.

## 8. User flow

### Tạo nhóm

1. User vào `/groups`.
2. Nhập tên nhóm 3–60 ký tự.
3. Nhập mục tiêu phút tuần, mặc định 600.
4. Chọn public/private.
5. Server tạo group + owner membership trong transaction.
6. Redirect `/groups/[groupId]?created=1`.

### Tham gia bằng mã

1. User nhập mã 6 ký tự.
2. Normalize uppercase, bỏ whitespace/gạch.
3. Nếu đúng và còn chỗ: tạo membership, redirect detail.
4. Nếu đã là member: redirect detail, không lỗi.
5. Nếu sai: lỗi chung “Mã mời không hợp lệ”.

### Sảnh nhóm

- Nhóm của tôi luôn hiện trước.
- Public groups của người khác hiện sau, mới nhất trước.
- Card hiển thị:
  - avatar deterministic từ group id/name;
  - tên nhóm;
  - `x/8 người`;
  - mục tiêu phút/tuần;
  - số người đang học;
  - nút “Tham gia” hoặc “Xem”.

### Rời/xóa/chuyển owner

- Member thường được rời.
- Owner chỉ rời khi là người cuối cùng; nếu còn member phải chuyển owner.
- Owner có thể xóa nhóm; memberships cascade.
- Transfer owner trong cùng transaction.

## 9. Wireframe

### `/groups` desktop

```text
┌────────────────────────────────────────────────────────────┐
│ Học nhóm                                                   │
│ Học cùng vài người bạn: chung mục tiêu tuần, nhắc nhau học │
├───────────────────────────────┬────────────────────────────┤
│ Tạo nhóm học                  │ Có mã mời?                 │
│ Tên nhóm                      │ [MÃ 6 KÝ TỰ]              │
│ Mục tiêu phút của cả nhóm     │ [Tham gia]                │
│ [600]  Public/Private         │                            │
│ [Tạo nhóm]                    │                            │
├────────────────────────────────────────────────────────────┤
│ Sảnh nhóm        N nhóm đang học · M người đang học         │
│ ┌──────────┐ ┌──────────┐ ┌──────────┐                     │
│ │ avatar   │ │ avatar   │ │ avatar   │                     │
│ │ tên nhóm │ │ tên nhóm │ │ tên nhóm │                     │
│ │ 5/8 · 🔥 │ │ 8/8 · 🔥 │ │ 3/8 · 🔥 │ [Tham gia]          │
│ │ 2 đang học · 350/600 phút                              │
│ └──────────┘ └──────────┘ └──────────┘                     │
└────────────────────────────────────────────────────────────┘
```

Responsive: desktop 3 cột, tablet 2 cột, mobile 1 cột. Form xếp dọc trên mobile.

### `/groups/[groupId]`

```text
┌────────────────────────────────────────────┐
│ Tên nhóm            [Mã: ABC234] [Copy]    │
│ 5/8 thành viên · Public · Mục tiêu 600 phút│
│ ████████░░░░░░ 420/600 phút tuần này        │
├────────────────────────────────────────────┤
│ Thành viên                                  │
│ 1. A***  180 phút · đang học                │
│ 2. B     120 phút · hoạt động gần đây       │
├────────────────────────────────────────────┤
│ [Học tiếp] [Ôn tập] [Thi thử] [Rời nhóm]    │
└────────────────────────────────────────────┘
```

## 10. Server functions/actions

### Files

- `src/server/groups.ts` — create/join/leave/delete/transfer/list/detail.
- `src/server/group-progress.ts` — week helpers, aggregate minutes, presence.
- `src/server/study-time.ts` — heartbeat validation/create segment.
- `src/app/api/study-time/heartbeat/route.ts` — POST heartbeat.
- `src/app/groups/page.tsx`.
- `src/app/groups/actions.ts`.
- `src/app/groups/[groupId]/page.tsx`.
- `src/components/group-forms.tsx`, `group-cards.tsx`, `study-time-tracker.tsx`.

### Functions

```ts
createStudyGroup(userId, input)
joinStudyGroupByCode(userId, rawCode)
joinPublicStudyGroup(userId, groupId)
leaveStudyGroup(userId, groupId)
deleteStudyGroup(userId, groupId)
transferStudyGroupOwnership(userId, groupId, newOwnerUserId)
listStudyGroups(userId)
getStudyGroupDetail(userId, groupId)
recordStudyHeartbeat(userId, input, now)
```

Authorization:

- Mọi mutation cần login.
- Detail private chỉ member xem.
- Delete/transfer chỉ owner.
- Không trả email/raw user id ra UI.

## 11. Validation, privacy, anti-abuse

- Zod validate mọi input.
- Invite code random crypto.
- Join code error dùng chung, không tiết lộ group tồn tại.
- Không expose email; fallback masked local part như leaderboard.
- Server cố định 30s/segment; client không gửi duration.
- Composite key chống duplicate.
- Tối thiểu 20s giữa hai heartbeat cùng client session.
- Cap số group/members để tránh spam.
- Group name render bằng React text, không HTML.

## 12. Localization keys chính

Namespace `groups` trong `messages/vi/en/zh.json` gồm:

`title`, `description`, `createTitle`, `joinTitle`, `groupName`, `weeklyGoalMinutes`, `visibility`, `public`, `private`, `create`, `join`, `hall`, `activeGroups`, `activeLearners`, `membersCount`, `weeklyMinutes`, `studyingNow`, `recentlyActive`, `myGroups`, `inviteCode`, `copyCode`, `copied`, `leave`, `delete`, `transferOwner`, `invalidCode`, `groupFull`, `groupLimit`, `notFound`, `goalHint`, `learnNow`, `reviewNow`, `examNow`.

Việc cần bám copy ảnh:

- “Học cùng vài người bạn: chung mục tiêu tuần, nhắc nhau học, cùng tiến bộ.”
- “Mục tiêu tuần tính bằng phút học của cả nhóm.”
- “Chỉ tính phút đang làm bài thật.”

## 13. Accessibility/mobile/performance

- Label thật cho input, error `role="alert"`.
- Progress bar đầy đủ aria attributes.
- Touch target ≥44px.
- Mobile 1 cột, không table ngang.
- Hall phân trang/tối đa 24 nhóm mới nhất.
- Aggregate query group by thay vì N+1.
- Heartbeat payload nhỏ, 30s/lần, không render lại trang.
- Tôn trọng reduced motion; không cần animation nặng.

## 14. Test plan

### Unit tests

- Invite code alphabet/length.
- Create group tạo owner membership atomic.
- Join code normalize/idempotent.
- Full group/3-group limit bị chặn.
- Heartbeat duplicate `(userId, clientId, seq)` không cộng lặp.
- Heartbeat spam dưới 20s bị bỏ.
- Weekly minutes chỉ tính sau `joinedAt` và trong week range.
- Owner leave/transfer rules.

### E2E Playwright

1. User A tạo nhóm public, thấy mã và goal 600 phút.
2. User B join bằng mã, members 2/8.
3. Mở lesson/review/exam và mock heartbeat/time thấy phút nhóm tăng.
4. Private group không xuất hiện trong sảnh.
5. Mobile 390px không tràn ngang, controls ≥44px.
6. vi/en/zh không thiếu key.

## 15. Kế hoạch implement

Có thể làm trong một PR nếu diff còn gọn:

1. Migration + Prisma models.
2. Server domain logic + heartbeat API.
3. StudyTimeTracker mount cho lesson/review/exam.
4. UI `/groups` + detail + localization + nav.
5. Unit/e2e tests.

Acceptance criteria:

- `pnpm typecheck`, `pnpm test`, production build pass.
- E2E chính pass.
- Tạo/join/group detail hoạt động bằng dữ liệu thật.
- Phút nhóm tăng chỉ khi heartbeat hợp lệ trong màn học.
- Không thay đổi XP/streak/lesson hiện có.
