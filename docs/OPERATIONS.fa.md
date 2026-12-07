# ایمیل، پایش و استقرار

## ایمیل OTP
`OTP_EMAIL_FROM` یک آدرس ایمیل ساده روی دامنهٔ تأییدشدهٔ Resend است. در production یا با تنظیم `RESEND_API_KEY`، مقدار خالی، نامعتبر یا دامنهٔ نمونه مانع راه‌اندازی می‌شود. تأیید دامنه در Resend همچنان لازم است. خطای سرویس ارسال به فراخواننده برمی‌گردد؛ متن خام پاسخ سرویس در لاگ قرار نمی‌گیرد.

## نشست و Origin
درخواست POST به `/auth/refresh` و `/auth/logout` باید هدر `Origin` برابر مبدأ `CLIENT_URL` داشته باشد. مقدار غایب، `null` یا زیردامنهٔ دیگر رد می‌شود و کوکی/نشست تغییر نمی‌کند. مرورگر این هدر را می‌فرستد؛ کلاینت‌های خط فرمان نیز باید آن را صریح تنظیم کنند. CORS و SameSite همچنان فعال‌اند.

## پایش
- `SENTRY_DSN` اختیاری است. بدون آن هیچ رویدادی به Sentry ارسال نمی‌شود. با آن خطاهای ثبت‌شده در logger گزارش می‌شوند؛ متن خطا، اطلاعات درخواست، کاربر، breadcrumbs و دادهٔ اضافی حذف می‌شوند و محل stack برای عیب‌یابی باقی می‌ماند. این اتصال tracing یا session replay ندارد.
- با `METRICS_TOKEN` تصادفی حداقل ۳۲ کاراکتری، `/metrics` برای Prometheus فعال می‌شود. scraper باید `Authorization: Bearer ...` بفرستد. بدون تنظیم توکن پاسخ 404 است؛ توکن نادرست 403 می‌گیرد.
- متریک‌ها تعداد/مدت درخواست و وضعیت process را دارند؛ مسیرهای حاوی شناسه، ایمیل و IP برچسب متریک نیستند. هشدار نرخ 5xx و شکست health را در سرویس پایش خود تعریف کنید.

## ظرفیت اتصال PostgreSQL و Node
- برای یک کانتینر API، نمونهٔ production با `connection_limit=20` و `pool_timeout=10` تنظیم شده است. این سقف برای هر process است؛ اگر تعداد replicaهای API را افزایش دادید، تعداد اتصال بالقوه برابر مجموع سقف همهٔ replicaها می‌شود.
- ظرفیت PostgreSQL را قبل از استقرار روی همان سرور واقعی بررسی کنید:
  ```bash
  dc() { docker compose --env-file /etc/online-exam/compose.env -f deploy/compose.production.yml "$@"; }
  dc exec -T postgres psql -U examuser -d examdb -c 'SHOW max_connections;'
  dc exec -T postgres psql -U examuser -d examdb -c 'SELECT count(*) FROM pg_stat_activity;'
  ```
  برای migration، پایش، دسترسی مدیریتی و برنامه‌های دیگر ظرفیت رزرو کنید؛ مجموع poolها را برابر کل `max_connections` نگذارید.
- اجرای `node scripts/setup-local.cjs`، پارامترهای محلی را در صورت نبود مقدار صریح به `connection_limit=10` و `pool_timeout=10` تنظیم می‌کند. اگر این پارامترها از قبل در URL وجود داشته باشند، مقدار سفارشی حفظ می‌شود. دیتابیس آزمون جداگانه با سقف ۵ اتصال ساخته می‌شود.
- `UV_THREADPOOL_SIZE=8` پیش از شروع Node تنظیم می‌شود؛ مقدار فایل `server.env` از طریق `env_file` به کانتینر Compose می‌رسد و در Dockerfile نیز مقدار پیش‌فرض ۸ تعریف شده است. این pool روی کارهای ناهمگام مبتنی بر libuv مانند bcrypt اثر دارد، اما اجرای هم‌زمان کدهای synchronous مانند خواندن XLSX را غیرمسدود نمی‌کند. مقدار بالاتر را فقط با اندازه‌گیری CPU و حافظه در تست بار تغییر دهید.

## Staging
Workflow «Deploy staging» دستی و فقط روی main اجرا می‌شود. CI همان commit باید موفق باشد. تصویر با SHA کامل منتشر می‌شود؛ سپس migration و راه‌اندازی روی میزبان Linux اجرا می‌شوند. در شکست health، کانتینر قبلی برمی‌گردد؛ migration معکوس نمی‌شود، بنابراین تغییر schema باید با نسخهٔ قبلی سازگار باشد.

پیش‌نیازهای محیط GitHub با نام `staging`:

- Variables: `STAGING_HOST` و `STAGING_USER`.
- Secrets: `STAGING_SSH_KEY` و `STAGING_KNOWN_HOSTS` با کلید میزبانِ از قبل تأییدشده.
- روی میزبان: Docker، Bash و flock؛ دسترسی خواندن تصویر GHCR برای کاربر deploy؛ فایل `/opt/online-exam/server.env` با دسترسی محدود و تنظیمات واقعی، و PostgreSQL/Redis/MinIO آماده.
- شبکهٔ host مخصوص Linux است؛ پورت برنامه باید پشت reverse proxy با TLS و firewall باشد. محیط staging از دیتابیس و کلیدهای production جدا باشد. از دیتابیس پیش از migration پشتیبان بگیرید.

این workflow بدون تنظیم مقصد و secrets اجرا نمی‌شود. Codespace مقصد دائمی staging نیست. فعال‌سازی Sentry و اجرای واقعی deploy به تنظیمات حساب شما نیاز دارد؛ هیچ مقصد یا کلید فرضی در مخزن قرار نگرفته است.

## Migration و تست
تاریخچهٔ اجراشده تغییر نمی‌کند. CI نصب تازه و تطابق مدل را بررسی می‌کند. baseline تنها در یک برنامهٔ جداگانه با نسخه‌بندی و تطبیق دیتابیس‌های موجود انجام می‌شود؛ حذف پوشهٔ recovery یا تغییر نام migrationهای اجراشده راه‌حل نیست.

`npm test -w server` همهٔ فایل‌های `*.test.ts/cjs/mjs/js` زیر tests را خودکار پیدا می‌کند؛ helperها اجرا نمی‌شوند. تست‌های قدیمی CJS برای حفظ mockها باقی مانده‌اند و تست‌های جدید می‌توانند TS باشند. lint و format:check در CI اجباری‌اند. برای قالب‌بندی سرور: `npm run format -w server`.

تست‌های مرورگر پرداخت از درگاه شبیه‌سازی‌شده استفاده می‌کنند؛ تراکنش واقعی sandbox نیازمند تنظیمات درگاه و بررسی جداگانه است. تست‌های یکپارچهٔ پرداخت سرور، تغییر وضعیت و جلوگیری از تسویهٔ تکراری را پوشش می‌دهند.

## ایندکس‌های بار هم‌زمان

- برای sweeper تلاش‌های منقضی‌شده، migration یک ایندکس جزئی روی `exam_attempts(expiresAt)` فقط برای ردیف‌های `finishedAt IS NULL` می‌سازد. چون Prisma 5.22 ایندکس جزئی را در `schema.prisma` مدل نمی‌کند، تعریف آن در SQL migration نگهداری و با تست PostgreSQL بررسی می‌شود.
- ایندکس `notifications(userId, createdAt)` خواندن اعلان‌های شخصی را با مرتب‌سازی جدیدترین‌ها پوشش می‌دهد.
- ایندکس مستقل `exam_attempts(examId)` حذف شده است؛ ایندکس یکتای `(examId, studentId)` همان پیشوند را پوشش می‌دهد. ایندکس `studentId` حفظ شده است.
- Prisma مهاجرت‌ها را داخل تراکنش اجرا می‌کند و PostgreSQL اجازهٔ `CONCURRENTLY` در تراکنش نمی‌دهد. به همین دلیل، هم `deploy/staging.sh` و هم سرویس `migrate` در `deploy/compose.production.yml` اسکریپت `server/scripts/prepare-concurrency-indexes.cjs` را پیش از `prisma migrate deploy` اجرا می‌کنند؛ این اسکریپت با Prisma Client و بیرون از تراکنش، ایندکس‌ها را به‌شکل concurrent می‌سازد و پس از معتبرشدن جایگزین‌ها، ایندکس‌های قدیمی را حذف می‌کند. migration دارای `IF NOT EXISTS` است تا برای دیتابیس تازه یا اجرای مستقیم نیز کار کند؛ در این مسیر جایگزین، ساخت ایندکس معمولی ممکن است نوشتن جدول را تا پایان ساخت متوقف کند.
- برای ارزیابی مصرف واقعی ایندکس‌ها از `pg_stat_user_indexes` استفاده کنید؛ `idx_scan=0` به‌تنهایی دلیل حذف نیست، چون آمار ممکن است reset شده باشد یا workload نماینده نباشد.

## استقرار تولیدی

برای Compose و Nginx تولیدی، S3 مدیریت‌شده، بک‌آپ رمزگذاری‌شده و timerهای هشدار، [راهنمای تولید](PRODUCTION.fa.md) را ببینید. این تنظیمات بدون اجرای مراحل میزبان فعال نمی‌شوند.
