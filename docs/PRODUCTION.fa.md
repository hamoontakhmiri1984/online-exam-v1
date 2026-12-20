# استقرار تولیدی و بازیابی

این راهنما برای یک میزبان Linux با Docker Compose v2 و systemd است؛ چندمیزبانه/HA نیست. فایل `docker-compose.yml` ریشه همچنان مخصوص توسعه است. فایل تولیدی مستقل `deploy/compose.production.yml` است: فقط Nginx پورت ۸۰/۴۴۳ منتشر می‌کند؛ API، PostgreSQL و Redis پورت عمومی ندارند. MinIO در این پشته وجود ندارد؛ آپلودها به S3 مدیریت‌شده متصل می‌شوند.

## پیش‌نیازهای واقعی

- دامنه و DNS، گواهی معتبر TLS و تمدید خودکار آن در میزبان، فایروال، Docker، Python 3، age و AWS CLI v2 به‌روز.
- bucket اصلی در سرویس S3 با دسترسی محدود، bucket جداگانهٔ بک‌آپ، SMTP/Resend و پیامک واقعی، مرچنت پرداخت و گیرندهٔ HTTPS هشدار.
- محل ثابت کد `/opt/online-exam` و تنظیمات خصوصی `/etc/online-exam`؛ پوشهٔ تنظیمات root-owned باشد. کلید خصوصی TLS باید فقط برای root و گروه کاربر nginx داخل تصویر (GID 101) خواندنی باشد؛ سایر envها حالت `0600` داشته باشند. کل زنجیرهٔ مسیر TLS باید برای این گروه قابل پیمایش باشد.
- برای ظرفیت شروع: حداقل ۴ GiB حافظه، فضای کافی PostgreSQL و Docker؛ محدودیت‌های Compose و tmpfs ویدیو بر مبنای بار واقعی تنظیم شوند. tmpfs برنامه ۱ GiB است، پس بارگذاری هم‌زمان ویدیوهای بزرگ نیازمند اندازه‌گیری است.

## تنظیم و انتشار

1. فقط commit دارای CI موفق را انتخاب کنید. تصاویر API و وب را با **همان SHA** بسازید و در رجیستری خصوصی منتشر کنید؛ `latest` استفاده نکنید. برای ثبت غیرقابل‌تغییر واقعی می‌توان digest تصویر را در env گذاشت:

   ```bash
   docker build -t ghcr.io/OWNER/online-exam-api:SHA .
   docker build -f deploy/Web.Dockerfile -t ghcr.io/OWNER/online-exam-web:SHA .
   ```

   در صورت فعال‌سازی Google، هنگام ساخت وب `--build-arg VITE_GOOGLE_CLIENT_ID=...` بدهید؛ این شناسه عمومی است. هیچ secret دیگری وارد build args نشود. API وب روی `/api` و Socket.IO روی همان origin است.

2. از `deploy/production.env.example` و `deploy/server.production.env.example` به‌ترتیب `/etc/online-exam/compose.env` و `server.env` بسازید. برای هر رمز و کلید امضای JWT مستقل `openssl rand -hex 32` اجرا کنید؛ کلیدهای `JWT_ACCESS_SECRET`، `JWT_REFRESH_SECRET` و `JWT_RESET_SECRET` باید سه مقدار جدا باشند. رمز PostgreSQL/Redis در دو فایل باید یکی باشد. این کار رمز volumeهای موجود را عوض نمی‌کند؛ برای مهاجرت دیتابیس موجود، rotation و انتقال داده جداگانه لازم است. `CLIENT_URL` فقط origin و `SERVER_URL` همان origin به‌همراه `/api` است. Nginx مسیر کوکی `/auth` را به `/api/auth` بازنویسی می‌کند.

3. `fullchain.pem` و `privkey.pem` در `TLS_DIR` قرار بگیرند. مسیر bind mount باید پوشه باشد تا تعویض فایل گواهی دیده شود؛ پس از هر تمدید `docker compose ... exec web nginx -s reload` اجرا و HTTPS کنترل شود. تمدید گواهی در این مخزن فعال نشده است. با افزودن CDN/پروکسی دیگر، trust و IP واقعی باید دوباره بررسی شود؛ تنظیم پیش‌فرض برای یک Nginx مستقیم است.

4. با shell خصوصی روی میزبان و بدون چاپ envها:

   ```bash
   cd /opt/online-exam
   dc() { docker compose --env-file /etc/online-exam/compose.env -f deploy/compose.production.yml "$@"; }
   dc config --quiet
   dc pull
   dc up -d --wait postgres redis
   dc run --rm migrate
   dc up -d --force-recreate --wait --wait-timeout 180 api web
   curl --fail https://YOUR-DOMAIN/api/health
   ```

   migration پیش از جایگزینی برنامه اجرا می‌شود؛ شکست آن باید انتشار را متوقف کند. روی دیتابیس موجود اول بک‌آپ قابل‌بازیابی بگیرید. برای rollback برنامه، هر دو image را به SHA قبلی برگردانید و `api web` را مجدد بسازید؛ بازسازی وب لازم است تا آدرس جدید API resolve شود. migration خودکار برعکس نمی‌شود؛ فقط migration سازگار با نسخهٔ قبلی مجاز است. این پشته جایگزین `deploy/staging.sh` نیست؛ staging قبلی network host و env دیگری دارد.

## سیاست امنیت محتوای مرورگر (CSP)

Nginx در حال حاضر هدر `Content-Security-Policy-Report-Only` را ارسال می‌کند. این حالت منابع ناسازگار را در Console مرورگر گزارش می‌کند، اما آن‌ها را مسدود نمی‌کند. تا پایان بررسی واقعی مرورگر، نام هدر را به حالت enforce تغییر ندهید.

### تنظیم مبدأهای ذخیره‌سازی

در فایل `deploy/nginx.production.conf`، مقدار `$csp_s3_origins` عمداً خالی است تا CSP به‌صورت پیش‌فرض به هیچ میزبان خارجی S3 اعتماد نکند. آن را تا زمان استخراج و تأیید origin واقعی خالی نگه دارید. فقط پیش از تغییر Report-Only به Enforce، originهای دقیق مرورگر را به مقدار `default` اضافه کنید:

- origin دقیق URL امضاشدهٔ S3 برای ویدئوها/فایل‌های خصوصی؛ این origin فقط در `media-src` مجاز است. آن را از URL واقعی بردارید و صرفاً از روی `S3_ENDPOINT` حدس نزنید، چون در حالت virtual-host ممکن است hostname شامل نام bucket هم باشد.
- origin مقدار `S3_PUBLIC_BASE_URL` برای تصاویر عمومی CMS و آواتارها؛ این origin فقط در `img-src` مجاز است.
- originهای S3 در `frame-src` مجاز نیستند؛ iframe فقط برای Google Sign-In، YouTube و Aparat باز است.

نمونهٔ صرفاً نمایشی؛ دامنه‌های واقعی سرویس خود را قرار دهید:

```nginx
map $host $csp_s3_origins {
    default "https://storage.example.ir https://cdn.example.ir";
}
```

فقط `scheme + host + optional port` را وارد کنید؛ مسیر bucket/object، query string و امضای URL نباید در این مقدار باشد. اگر هر دو آدرس یک origin دارند، آن را فقط یک بار بنویسید. اگر محتوای عمومی S3 ندارید، origin دوم را حذف کنید. آدرس private باید از مرورگر کاربر قابل‌دسترسی باشد؛ یک آدرس داخلی شبکه یا `localhost` مناسب production نیست.

پس از تغییر Nginx، image وب را دوباره بسازید و طبق روال انتشار همین راهنما deploy کنید؛ فایل Nginx داخل image قرار دارد و تغییر فایل روی میزبان به‌تنهایی image در حال اجرا را عوض نمی‌کند. قبل از انتشار، `nginx -t` و smoke test تولیدی باید موفق باشند.

### بازبینی Report-Only در مرورگر

1. نسخهٔ Report-Only را روی دامنهٔ واقعی deploy کنید. در Chrome/Edge، DevTools را باز کنید، در تب Console عبارت `CSP` را فیلتر کنید و گزینهٔ Preserve log را فعال کنید.
2. مسیرهای واقعی را اجرا کنید: ورود معمولی و Google Sign-In، بارگذاری آواتار/تصویر، صفحات CMS، پخش ویدئوی S3، ویدئوی YouTube/Aparat، دانلود PDF/پیوست، و اتصال زندهٔ Socket.IO؛ با نقش‌های مدیر، مدرس و دانش‌آموز.
3. هر پیام violation را با directive و origin مسدودشده ثبت کنید. فقط origin موردنیاز و تأییدشده را به همان directive اضافه کنید. پیام‌های مربوط به افزونه‌های مرورگر یا ابزارهای توسعه را به policy سایت اضافه نکنید.
4. پس از رفع violationهای واقعی و اجرای دوبارهٔ سناریوها، در همان directive سرور TLS فقط نام هدر را از `Content-Security-Policy-Report-Only` به `Content-Security-Policy` تغییر دهید. سپس image وب را دوباره بسازید/deploy کنید و smoke test و سناریوهای مرورگر را تکرار کنید.

**محدودیت مبدأ ویدئوی iframe:** اعتبارسنجی کلاینت و سرور فقط لینک‌های HTTPS با host دقیق YouTube/Aparat را می‌پذیرد؛ hostهای مشابه، provider ناشناخته و HTTP رد می‌شوند. در CSP نیز مسیر iframe به `/gsi/` گوگل، `/embed/` یوتیوب و `/video/embed/` آپارات محدود است؛ مبدأ S3 و مسیرهای دیگر این دامنه‌ها در `frame-src` مجاز نیستند. پس از انتشار این تغییر، لینک‌های قدیمیِ سایر providerها نیز در رابط کاربری پخش نخواهند شد. پیش از Enforce، URLهای ذخیره‌شدهٔ جلسه‌ها را در دیتابیس production به‌صورت فقط‌خواندنی inventory کنید؛ این مخزن به دیتابیس production وصل نیست و نمی‌تواند hostهای واقعی رکوردهای موجود را تأیید کند. provider جدید فقط پس از بررسی جداگانه و افزودن host دقیق به اعتبارسنجی کلاینت/سرور و CSP مجاز شود؛ wildcard مثل `https:` اضافه نکنید.

گزارش‌ها در پیکربندی فعلی به endpoint مرکزی ارسال نمی‌شوند؛ آن‌ها را از Console مرورگر جمع‌آوری کنید. برای جمع‌آوری مرکزی، باید endpoint گزارش‌دهی و دستورهای `report-to`/`report-uri` جداگانه طراحی و امن شوند. `unsafe-eval` یا `unsafe-inline` را برای اسکریپت‌ها یا styleها اضافه نکنید. `style-src-attr 'none'`، style attributeهای inline را مسدود می‌کند؛ React و Framer Motion در این برنامه style propertyها را با DOM API تنظیم می‌کنند و این تغییرات propertyمحور طبق CSP به مجوز inline-style نیاز ندارند. stylesheetهای برنامه و Google در `style-src` مجاز شده‌اند. `blob:` نیز صرفاً برای دانلودهای Blob لازم نیست و تا زمانی که violation واقعی دیگری ثابت نشده، اضافه نشود.


## محدودسازی نرخ درخواست‌های API

برای API یک limiter توزیع‌شده با Redis فعال است. پنجرهٔ پیش‌فرض ۶۰ ثانیه است:

- درخواست دارای Bearer معتبر از نظر امضا و انقضا، با `userId` محدود می‌شود: ۶۰۰ درخواست در دقیقه. این بررسی فقط برای انتخاب کلید است؛ احراز هویت، اعتبار نشست و لغو دسترسی همچنان با `requireAuth` انجام می‌شود.
- درخواست بدون Bearer معتبر با IP محدود می‌شود: ۶۰۰ درخواست در دقیقه. بنابراین ترافیک ناشناس پشت NAT هنوز یک سهمیهٔ مشترک دارد.
- خواندن عمومی `GET /blog`، `GET /blog/:slug` و `GET /cms` سهمیهٔ مستقل و سخت‌گیرانه‌تر ۱۲۰ درخواست در دقیقه به‌ازای IP دارد. مسیرهای `/admin` شامل این سهمیه نیستند.
- مسیرهای `/exams/:examId/attempts/*` در limiter عمومی سقف ۳۶۰۰ درخواست در دقیقه به‌ازای کاربر دارند. علاوه بر آن، `POST /events` سقف ۳۰ در دقیقه، `POST /start` سقف ۵ در ۱۰ دقیقه، `PATCH /answers` (autosave) سقف ۱۲۰ در دقیقه و `POST /finish` سقف ۱۰ در ۵ دقیقه دارند؛ این limiterهای مسیرمحور بر همان شناسهٔ کاربر/آزمون عمل می‌کنند. خواندن‌های `GET /`، `GET /me` و `GET /audit` از سقف عمومی بالاتر استفاده می‌کنند. همهٔ این مسیرها از limiter مشترک-IP در Nginx مستثنا هستند تا ترافیک یک کلاس آزمون را مسدود نکند.
- `/health` و `/metrics` از limiter عمومی Express مستثنا هستند. در صورت قطع یا خطای Redis، limiter با fail-closed پاسخ ۵۰۳ می‌دهد.

Nginx یک لایهٔ محافظ ثانویه بر مبنای `$binary_remote_addr` دارد: نرخ ۳۰ درخواست در ثانیه با burst برابر ۱۰۰۰ و بدون تأخیر. این سهمیه همچنان بین کاربران پشت یک IP عمومی مشترک است؛ به همین دلیل burst بالا در نظر گرفته شده و مسیرهای تلاش آزمون از آن عبور نمی‌کنند. پاسخ ۴۲۹ در هر دو لایه با JSON استاندارد `TOO_MANY_REQUESTS` برمی‌گردد. اگر reverse proxy دیگری اضافه شد، تنظیم IP واقعی و `TRUST_PROXY` باید دوباره بازبینی شود.

فقط پاسخ‌های محتوای عمومی منتشرشدهٔ بلاگ و CMS با `Cache-Control: public, max-age=60, stale-while-revalidate=30` قابل cache هستند؛ endpointهای admin و سایر پاسخ‌های کاربرمحور این هدر را دریافت نمی‌کنند. این cache کوتاه ممکن است انتشار محتوا را حداکثر حدود یک دقیقه با تأخیر در مرورگر نشان دهد.

## S3 مدیریت‌شده

endpoint، region و path-style را از پنل ارائه‌دهنده بگیرید. برای داده‌های خصوصی bucket را public نکنید؛ برنامه لینک امضاشده می‌سازد. در صورت نیاز CMS، فقط prefix `public/` با policy محدود قابل‌خواندن عمومی باشد و `S3_PUBLIC_BASE_URL` به آدرس ریشهٔ همان bucket اشاره کند. CORS باید دامنهٔ واقعی وب و روش‌های لازم را پوشش دهد. اتصال آپلود/دانلود، expiry لینک خصوصی و رد درخواست بدون امضا را روی سرویس منتخب آزمایش کنید؛ سازگاری حساب واقعی آروان یا ارائه‌دهندهٔ دیگر در CI اثبات نمی‌شود.

## بک‌آپ خودکار و هشدار

`deploy/ops.py` خروجی `pg_dump` را مستقیم به age می‌دهد؛ dump خام روی دیسک نوشته نمی‌شود. فقط بعد از upload موفق به bucket جداگانه، زمان موفقیت ثبت می‌شود. فایل رمزگذاری‌شدهٔ موقت بعد از کار حذف می‌شود. وضعیت ارسال هشدار نیز با جایگزینی اتمیک ذخیره می‌شود؛ اگر فایل وضعیت خراب یا ناقص باشد، پایش آن را خالی فرض می‌کند و هشدار تازه را دوباره می‌فرستد. timestamp موفقیت بک‌آپ نیز بعد از upload، با فایل و دایرکتوری fsync‌شده و جایگزینی اتمیک ثبت می‌شود؛ مقدار غیرعددی یا غیرمتناهی (مثل `NaN`) معتبر نیست و هشدار کهنگی/نبود بک‌آپ را فعال می‌کند. کلید خصوصی age را **خارج از میزبان** نگه دارید؛ بدون آن بازیابی ممکن نیست. رمزگذاری جای کنترل دسترسی bucket را نمی‌گیرد.

1. روی دستگاه امن `age-keygen` اجرا و private key را در محل امن با نسخهٔ پشتیبان نگه دارید. فقط recipient عمومی را به میزبان بدهید.
2. `deploy/ops.env.example` را به `/etc/online-exam/ops.env` با حالت `0600` کپی و تکمیل کنید. مجوز کلید backup فقط upload به prefix بک‌آپ باشد؛ کلید بازیابی جداگانه نگه دارید. برای `aws s3 cp` بزرگ، مجوز multipart لازم است. versioning، retention/lifecycle (مثلاً ۳۵ روز) و در صورت پشتیبانی object lock را در ارائه‌دهنده تنظیم کنید. اطلاعات AWS داخل env می‌آید؛ home کاربر سرویس عمداً مسدود است.
3. فایل‌های `deploy/systemd/` را در `/etc/systemd/system/` نصب کنید. ابتدا بک‌آپ را دستی با `systemctl start online-exam-backup.service` اجرا و شیء واقعی bucket را تأیید کنید، سپس:

   ```bash
   systemctl daemon-reload
   systemctl enable --now online-exam-backup.timer online-exam-monitor.timer
   systemctl list-timers 'online-exam-*'
   ```

   قبل از اجرای نخستین service نیز `daemon-reload` لازم است. برنامهٔ بک‌آپ روزانه ساعت 02:30 UTC با تأخیر تصادفی حداکثر ۱۰ دقیقه است. تست سلامت هر ۵ دقیقه انجام می‌شود. خرابی API/TLS، بک‌آپ قدیمی‌تر از ۳۰ ساعت، فضای کمتر از ۲ GiB روی فایل‌سیستم مسیر state یا Docker data root، یا نامشخص بودن مسیر data root هشدار می‌دهد؛ هشدار تکراری ساعتی و پیام بازیابی ارسال می‌شود. شکست ارسال هشدار موفق تلقی نمی‌شود. شکست backup نیز هشدار مستقل می‌دهد. گیرنده باید JSON با فیلد `text` بپذیرد.

4. یک monitor **خارج از همین سرور** برای HTTPS و heartbeat بک‌آپ/هشدار لازم است: خاموشی کامل میزبان یا قطع شبکه را timer همان میزبان نمی‌تواند گزارش کند. metrics از اینترنت توسط Nginx بسته است؛ Prometheus باید از شبکهٔ خصوصی با Bearer token scrape کند. Sentry فقط با DSN واقعی فعال می‌شود.

### تمرین بازیابی

بک‌آپ تا بازیابی آزمایشی معتبر نیست. روی محیط جداگانه و PostgreSQL 16، با کلید read-only بک‌آپ را دانلود کنید، دیتابیس **خالی و غیرتولیدی** بسازید و بدون ذخیرهٔ plaintext اجرا کنید:

```bash
age -d -i /secure/offline-identity backup.dump.age | pg_restore --exit-on-error --no-owner --no-acl --dbname="$RESTORE_DATABASE_URL"
```

schema و تعداد رکوردها، نمونهٔ آزمون/پرداخت و امکان ورود را بررسی کنید. CI همین مسیر dump/encrypt/decrypt/restore را با PostgreSQL واقعی تست می‌کند، ولی upload S3 در CI شبیه‌سازی است. بک‌آپ DB شامل فایل‌های S3 یا Redis نیست: برای فایل‌ها versioning/replication و تمرین بازیابی مستقل لازم است؛ از دست‌رفتن Redis می‌تواند نشست‌ها/OTPها را باطل کند. RPO این بک‌آپ حداکثر حدود ۲۴ ساعت و RTO وابسته به حجم و تمرین بازیابی است؛ برای نیاز سخت‌گیرانه‌تر PITR مدیریت‌شده لازم است.

## نسخهٔ Node.js

ایمیج API و مرحلهٔ build وب از Node.js 26 LTS استفاده می‌کنند؛ CI نیز build، تست‌های سرور/کلاینت و بررسی‌های مرورگر را روی همین major اجرا می‌کند. نسخهٔ 22 همچنان تا آوریل 2027 در Maintenance LTS است، اما مبنای فعلی runtime این محصول 26 است.

## دروازهٔ پرداخت واقعی

موفقیت mock اثبات تراکنش واقعی نیست. پس از تأیید مرچنت و دامنه، با حساب آزمایشی و مبلغ مجاز درگاه یک پرداخت واقعیِ مجاز انجام دهید و شناسه/مبلغ/اشتراک را با پنل درگاه تطبیق دهید؛ لغو، callback تکراری و پرداخت pending را نیز بررسی کنید. گزارش refund برنامه انتقال وجه انجام نمی‌دهد. تست واقعی، ارسال OTP واقعی، دریافت هشدار، تمدید TLS و اتصال S3 تا زمان تنظیم حساب‌ها و میزبان تأیید نشده‌اند.

## وابستگی‌ها

sharp به 0.35.5 و Sentry به 10.76.2 به‌روز شده‌اند. ابزار قدیمی ts-node-dev با watch داخلی Node و ts-node جایگزین شده؛ `npm run dev -w server` همچنان ورودی توسعه است. CI از نصب تازه، audit با حد moderate، build، تست‌ها و smoke پشتهٔ تولیدی محافظت می‌کند. پاک‌بودن audit تضمین نبود همهٔ آسیب‌پذیری‌ها نیست.
