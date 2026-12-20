# Data model (PostgreSQL on Neon, Prisma)

Extensions: `pg_trgm`, `unaccent`. All ids are `cuid` strings unless noted. Timestamps are `timestamptz` (UTC).

## Dictionary

### `word` — one dictionary entry
| Field | Type | Notes |
|---|---|---|
| id | text PK | |
| simplified | text | |
| traditional | text | |
| pinyin_numbered | text | `ni3 hao3` (CC-CEDICT form) |
| pinyin_marks | text | `nǐ hǎo` (derived from numbered) |
| pinyin_plain | text | `nihao`, lowercase, no tones/spaces, `ü` → `v` |
| pos | text[] | from HSK `POS`; empty for non-HSK entries |
| meaning_en | text[] | CC-CEDICT glosses |
| meaning_vi | text[] | empty unless B2 is approved |
| hsk_level | smallint null | lowest level of linked HSK terms; 7 = band 7–9; null = not HSK |
| source | text | `cedict`, `hsk` (HSK term without CEDICT key) |
| search_en | tsvector | generated from `meaning_en` |

Unique: (`simplified`, `traditional`, `pinyin_numbered`).
Indexes: btree `simplified`, `traditional`, `pinyin_plain` (`text_pattern_ops`), `hsk_level`;
GIN `search_en`; GIN trigram on `simplified`, `immutable_unaccent(array_to_string(meaning_vi))`, `array_to_string(meaning_en)`.

### `hsk_term` — one row per `hsk30.csv` row (11,092)
| Field | Type | Notes |
|---|---|---|
| id | text PK | source `ID`, e.g. `L1-0001` |
| word_id | text FK → word | main entry |
| level | smallint | 1–6, 7 = band 7–9 |
| level_label | text | `1`…`6`, `7-9` |
| simplified_raw, traditional_raw, pinyin_raw | text | exactly as in the source |
| pos | text | source `POS` |
| web_no | int null | |
| variants | jsonb null | source `Variants` |
| cedict_keys | text[] | source `CEDICT` split on `/` |
| is_affix_example | bool | |

Index: (`level`, `id`), `word_id`. Row counts per `level_label` are the import check.

### `example` — example sentence
| Field | Type |
|---|---|
| id | text PK |
| word_id | text FK → word |
| text_zh, pinyin, translation_en, translation_vi | text (translations nullable) |
| source, source_ref | text |

Index: `word_id`. Empty in the MVP unless B3 is approved; no sentence is ever generated.

### `import_run`
`id, started_at, finished_at, hsk_commit, cedict_date, counts jsonb, discrepancies jsonb`.

## Auth (Auth.js Prisma adapter)

`user` (id, email unique, email_verified, name, image, locale `zh|vi|en`, password_hash null, created_at),
`account`, `session`, `verification_token` — standard adapter shape.

## Learning path

### `unit`
`id, level smallint, index int, title_key text`. Unique (`level`, `index`).

### `lesson`
`id, unit_id FK, index int, path_order int unique`. Unique (`unit_id`, `index`).

### `lesson_word`
`lesson_id FK, hsk_term_id FK, position int`. PK (`lesson_id`, `hsk_term_id`).

### `lesson_attempt`
| Field | Type | Notes |
|---|---|---|
| id | text PK | |
| user_id, lesson_id | FK | |
| exercises | jsonb | generated exercises with answer key (server only) |
| answers | jsonb | per-exercise answer + correctness |
| total, correct | int | |
| score | numeric(4,3) | |
| passed | bool | score ≥ 0.80 |
| xp_earned | int | 10 × correct |
| started_at, completed_at | timestamptz | completed_at null while in progress |

Index: (`user_id`, `lesson_id`, `completed_at`).

### `lesson_progress`
`user_id FK, lesson_id FK, status (unlocked|completed), best_score, attempts, completed_at`. PK (`user_id`, `lesson_id`).
"Locked" = no row. Updated in the same transaction as attempt submit.

## Progress

### `user_progress` (1:1 with user)
`user_id PK FK, xp int, streak_current int, streak_longest int, last_active_utc_date date`.

## Review (FSRS)

### `review_card`
| Field | Type |
|---|---|
| id | text PK |
| user_id, word_id | FK, unique together |
| due | timestamptz |
| stability, difficulty | double precision |
| elapsed_days, scheduled_days, reps, lapses | int |
| state | smallint (0 New, 1 Learning, 2 Review, 3 Relearning) |
| last_review | timestamptz null |
| origin | text (`saved`, `lesson_fail`) |

Index: (`user_id`, `due`).

### `review_log`
`id, card_id FK, user_id FK, rating smallint 1–4, state, due, stability, difficulty, elapsed_days, scheduled_days, reviewed_at`.
Index: (`user_id`, `reviewed_at`).

## Relations

`user` 1—1 `user_progress`; `user` 1—n `lesson_attempt`, `lesson_progress`, `review_card`, `review_log`;
`word` 1—n `hsk_term`, `example`, `review_card`; `unit` 1—n `lesson` 1—n `lesson_word` n—1 `hsk_term`.
User-owned rows cascade on user delete.

## Học nhóm (giai đoạn 2A)

`study_group` lưu phòng, chủ phòng, quyền riêng tư, sức chứa và trạng thái; nhóm tạo mới mặc định tối đa 8 người. `owner_id` là chuỗi không có FK để việc xóa tài khoản không xóa phòng. `group_member` lưu thành viên và lịch sử rời phòng; partial unique index `group_member_one_active_room` bảo đảm mỗi tài khoản chỉ ở một phòng hoạt động. `group_block`, `group_invite`, `group_goal`, `group_credit`, `group_event`, `group_connection` và `group_join_attempt` lưu chặn thành viên, mã mời dạng HMAC, mục tiêu theo tuần, điểm đóng góp theo tuần, sự kiện, kết nối và lượt thử mã.

Credit `MINUTES` chỉ được ghi từ heartbeat 30 giây trong lúc người học đang hiển thị tab và tương tác chủ động trên màn lesson/review/exam; `sourceKey` dạng `heartbeat:<clientId>:<seq>:<surface>` chống ghi trùng. Credit `LESSONS` và `WORDS` vẫn được ghi khi hoàn thành bài học hoặc ôn từ đúng. Xóa phòng sẽ xóa các hàng thuộc phòng theo cascade, không ảnh hưởng dữ liệu học tập cá nhân. Khi chủ phòng rời đi, quyền chủ phòng chuyển cho thành viên đang hoạt động và trực tuyến sớm nhất; nếu không có ai trực tuyến thì chọn thành viên tham gia sớm nhất, hoặc xóa phòng nếu không còn thành viên nào.

## Online và vòng đời phòng (2C)

`group_connection` lưu trạng thái hoạt động, thời điểm cập nhật và hạn kết nối; heartbeat gửi mỗi 3 phút, kết nối hết hạn sau 3 phút 30 giây. Khi không còn thành viên trực tuyến trong 5 phút, phòng bị xóa; kết nối lại trước hạn sẽ hủy việc xóa. Nếu chủ phòng ngoại tuyến liên tục 10 phút và có thành viên khác trực tuyến, quyền chủ phòng được chuyển cho người trực tuyến đủ điều kiện. Luồng yêu cầu kiểm tra vòng đời và cron hằng ngày (`CRON_SECRET`) xử lý các phòng đến hạn.

## Thư viện tài liệu cá nhân (3A)

`material` lưu metadata của PDF, mã băm nội dung và trang đọc gần nhất. Tệp PDF chỉ nằm trên thiết bị của người dùng; máy chủ không nhận hoặc lưu nội dung tệp.

`material_annotation` lưu các nét vẽ vector theo từng trang của tài liệu; hàng chú thích sẽ bị xóa cùng tài liệu khi tài liệu bị xóa.
