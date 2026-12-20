# Hệ thống thiết kế Chinish

Xem các thành phần tại **`/design-system`** khi chạy `pnpm dev`. Trang trả về 404 trong bản production. Thành phần công khai nằm trong `src/components/ui/`; bộ shadcn của trang quản trị vẫn nằm riêng trong `src/components/admin/ui/`.

## Token

Khai báo bằng Tailwind 4 `@theme` trong `src/app/globals.css`. Các token cũ và lớp CSS cũ vẫn hoạt động; dùng các token mới dưới đây cho giao diện công khai mới.

| Nhóm | Token | Dùng khi |
| --- | --- | --- |
| Thương hiệu | `brand`, `brand-dark`, `brand-soft`, `ds-on-brand` | Nét đỏ nhận diện, nút chính có chữ sáng dễ đọc, nền nhãn thương hiệu |
| Nền và chữ | `ds-surface`, `ds-paper`, `ink`, `ds-muted` | Mặt thẻ/ô nhập, tầng giấy ấm, chữ chính và chữ phụ |
| Đường viền | `ds-line`, `ds-control` | Phân cách nhẹ và viền điều khiển rõ hơn |
| Phản hồi | `ds-success`, `ds-warning`, `ds-destructive`, `ds-info` và các biến thể `-soft` | Chữ/biểu tượng trên nền nhạt tương ứng; luôn kèm chữ hoặc biểu tượng có nghĩa |
| Lớp phủ | `ds-scrim` | Làm tối nền phía sau hộp thoại |
| Khoảng cách | `gap-1/2/3/4/5/6/8` = 4/8/12/16/20/24/32 px; `ds-target` = 44 px | Nhãn–ô nhập: 4 px; nhóm điều khiển: 8–16 px; thẻ và phần nội dung: 20–32 px |
| Bo góc | `rounded-ds-control` (12 px), `rounded-ds-panel` (18 px), `rounded-full` | Điều khiển, vùng nội dung và nhãn/ảnh đại diện |
| Độ nổi | `shadow-ds-panel`, `shadow-ds-float` | Thẻ và lớp nổi |
| Kiểu chữ | `text-ds-caption` (12/18), `text-sm` (14/20), `text-ds-body` (16/24), `text-ds-title` (20/28), `text-ds-display` (32/40) | Chú thích, điều khiển, nội dung/ô nhập, tiêu đề thẻ và tiêu đề trang. Dùng `font-hanzi` cho chữ Hán cần font chuyên biệt. |

## Thành phần

Ví dụ dưới đây giả định `t` đến từ `useTranslations` hoặc `getTranslations`. Import từ `@/components/ui/<module>`.

| Module | Thành phần / ví dụ |
| --- | --- |
| `button` | `<Button type="submit" loading={pending}>{t("save")}</Button>`. Variants: `primary`, `secondary`, `outline`, `ghost`, `destructive`, `link`; sizes: `sm`, `md`, `lg`, `icon`. Dùng `asChild` với `Link` và `aria-label` với nút chỉ có biểu tượng. |
| `card` | `<Card><CardHeader><CardTitle>{t("title")}</CardTitle><CardDescription>{t("intro")}</CardDescription></CardHeader><CardContent>{content}</CardContent><CardFooter>{actions}</CardFooter></Card>` |
| `input`, `textarea` | `<label>{t("email")}<Input type="email" name="email" required /></label>`; `<label>{t("notes")}<Textarea name="notes" /></label>`. Dùng `aria-invalid` và `aria-describedby` cho thông báo lỗi. |
| `select` | `<Select name="level"><SelectTrigger aria-label={t("level")}><SelectValue placeholder={t("choose")} /></SelectTrigger><SelectContent><SelectItem value="1">{t("beginner")}</SelectItem></SelectContent></Select>` |
| `native-select` | `<NativeSelect name="level" aria-label={t("level")}><option value="1">{t("beginner")}</option></NativeSelect>`. Dùng khi cần giữ hành vi chọn gốc của trình duyệt. |
| `dialog` | `<Dialog><DialogTrigger asChild><Button>{t("open")}</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>{t("title")}</DialogTitle><DialogDescription>{t("help")}</DialogDescription></DialogHeader></DialogContent></Dialog>`. Thêm `DialogFooter` và `DialogClose` cho thao tác đóng/xác nhận. |
| `sheet` | `<Sheet><SheetTrigger asChild><Button>{t("settings")}</Button></SheetTrigger><SheetContent side="bottom"><SheetHeader><SheetTitle>{t("settings")}</SheetTitle><SheetDescription>{t("help")}</SheetDescription></SheetHeader></SheetContent></Sheet>`. Hỗ trợ `right`, `left`, `bottom`, `top`. |
| `tabs` | `<Tabs defaultValue="all"><TabsList aria-label={t("views")}><TabsTrigger value="all">{t("all")}</TabsTrigger></TabsList><TabsContent value="all">{content}</TabsContent></Tabs>` |
| `badge` | `<Badge variant="success">{t("ready")}</Badge>`. Variants: `brand`, `muted`, `success`, `warning`, `destructive`, `outline`. |
| `progress`, `skeleton` | `<Progress value={completed} max={total} aria-label={t("progress")} />`; bỏ `value` khi chưa rõ tiến độ. `<Skeleton className="h-4 w-48" />`; đặt tên trạng thái tải trên vùng cha, không trên từng skeleton. |
| `kbd` | `<Kbd>{t("shortcut")}</Kbd>` hiển thị phím tắt; đặt `aria-keyshortcuts` trên điều khiển tương ứng. |
| `tooltip` | `<TooltipProvider><Tooltip><TooltipTrigger asChild><Button aria-label={t("help")} size="icon">{icon}</Button></TooltipTrigger><TooltipContent>{t("hint")}</TooltipContent></Tooltip></TooltipProvider>`. Không đặt thông tin bắt buộc chỉ trong tooltip. |
| `dropdown-menu` | `<DropdownMenu><DropdownMenuTrigger asChild><Button>{t("actions")}</Button></DropdownMenuTrigger><DropdownMenuContent><DropdownMenuItem onSelect={save}>{t("save")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>`. Có nhãn nhóm, phân cách, mục chọn và mục nguy hiểm. |
| `sonner` | Mount một `<Toaster />` cho vùng sử dụng, bên trong `NextIntlClientProvider`; gọi `toast.success(t("saved"))`, `toast.warning(t("warning"))` hoặc `toast.error(t("error"))`. Không thay lỗi của trường nhập bằng toast. |
| `empty-state` | `<EmptyState title={t("empty")} description={t("why")} icon={icon} action={<Button onClick={add}>{t("add")}</Button>} />` |
| `avatar` | `<Avatar><AvatarImage src={user.image} alt={t("avatar")} /><AvatarFallback role="img" aria-label={t("avatar")}>{initials}</AvatarFallback></Avatar>` |
| `separator`, `switch` | `<Separator />` (mặc định chỉ trang trí); `<label>{t("notifications")}<Switch checked={enabled} onCheckedChange={setEnabled} /></label>`. |
| `checkbox` | `<label><Checkbox checked={visible} onChange={onChange} />{t("showOnLeaderboard")}</label>`. |

## Quy tắc sử dụng

- **Nội dung:** Không viết trực tiếp chuỗi hiển thị, placeholder, tooltip, thông báo hoặc tên trợ năng trong JSX. Thêm cùng khóa vào cả `messages/vi.json`, `messages/en.json` và `messages/zh.json`.
- **Màu:** Không thêm mã màu vào thành phần. Dùng utility theo token (ví dụ `bg-ds-paper text-ink`). Chỉ thêm token nếu vai trò đó dùng lại được.
- **Bố cục:** Thiết kế từ màn hình nhỏ. Dùng `gap` cho nhóm, cùng nhịp khoảng cách và cỡ chữ trong một màn hình. Giữ vùng nhấn ít nhất 44×44 px; không giảm chiều cao để làm nút nhỏ. Trường nhập dùng cỡ chữ 16 px để tránh phóng to khi lấy nét trên iOS.
- **Trạng thái:** Giữ focus ring, nhãn và điều hướng bàn phím của Radix. Phân biệt đang xử lý và vô hiệu; dùng trạng thái trống để giải thích bước tiếp theo. Khi dùng Motion, đặt `reducedMotion="user"` trên `MotionConfig`; với CSS dùng `motion-safe:` cho chuyển động.
- **Mở rộng:** Kết hợp các primitive thay vì sao chép markup. Dùng `cn` tại `@/lib/cn` để gộp class, và CVA khi thêm biến thể có ý nghĩa. Không chỉnh đè CSS của workspace quản trị.
