# استقرار محیط Staging

این گردش‌کار دو تصویر مستقل API و Web را از یک commit می‌سازد و فقط در صورت موفقیت CI همان SHA اجازهٔ استقرار می‌دهد. برای ردیابی build، هر تصویر با tag کامل commit push می‌شود؛ اما میزبان tag را دوباره resolve نمی‌کند. runner پس از push، digest واقعی هر دو تصویر را از metadata داکر می‌خواند و همان referenceهای `@sha256` را به میزبان می‌فرستد.

## تنظیم GitHub

در GitHub، Environment با نام `staging` باید این موارد را داشته باشد:

**Variables**
- `STAGING_HOST`: نام DNS میزبان staging، بدون scheme یا مسیر.
- `STAGING_USER`: کاربر SSH میزبان.
- `STAGING_GOOGLE_CLIENT_ID` (اختیاری): شناسهٔ عمومی OAuth برای build فرانت‌اند.

**Secrets**
- `STAGING_SSH_KEY`: کلید خصوصی SSH.
- `STAGING_KNOWN_HOSTS`: محتوای pin‌شدهٔ known_hosts برای میزبان.

Workflow از مسیر Actions → Deploy staging و روی شاخهٔ `main` به‌صورت دستی اجرا می‌شود. قبل از build، وجود CI موفق برای دقیقاً همان `GITHUB_SHA` را بررسی می‌کند.

## حالت اجرایی امن و پرداخت آزمایشی

اسکریپت deploy برای تمام فرمان‌های اجرای API (آماده‌سازی index، migration و کانتینر اصلی) این دو متغیر را صریحاً تنظیم می‌کند:

- `NODE_ENV=production`: کوکی refresh دارای Secure است، استثناهای CORS و Origin مربوط به توسعه فعال نیستند و اعتبارسنجی‌های production اجرا می‌شوند.
- `DEPLOYMENT_ENV=staging`: فقط این هویت صریح اجازه می‌دهد `ZARINPAL_SANDBOX=true` باشد. مقدار `NODE_ENV` در فایل `server.env` نمی‌تواند حالت امن را به development برگرداند.

بنابراین فایل `/opt/online-exam/server.env` باید از اعتبارنامه‌ها و زیرساخت جداگانهٔ staging استفاده کند، اما همچنان الزامات امنیتی production را رعایت کند:

- سه کلید مستقل و تصادفی حداقل ۳۲ کاراکتری برای `JWT_ACCESS_SECRET`، `JWT_REFRESH_SECRET` و `JWT_RESET_SECRET`.
- `CLIENT_URL` با origin عمومی HTTPS و `SERVER_URL` با آدرس عمومی callback.
- اسکریپت deploy مقدار `TRUST_PROXY=1` را صریحاً اعمال می‌کند؛ در توپولوژی فعلی فقط یک Nginx مورداعتماد جلوی API است و Nginx هدرهای `X-Forwarded-For` و `X-Real-IP` ورودی را با IP اتصال بازنویسی می‌کند. افزودن proxy/CDN دیگر نیازمند بازبینی تعداد proxyهای مورداعتماد است.
- کلیدهای غیرپیش‌فرض S3 متعلق به bucket مخصوص staging؛ استفاده از `minioadmin` مجاز نیست.
- `OTP_EMAIL_FROM` روی دامنهٔ تأییدشده و کلیدهای واقعی ارائه‌دهندگان SMS/Email محیط staging.
- `ZARINPAL_SANDBOX=true` و شناسهٔ پذیرندهٔ sandbox معتبر و غیرپیش‌فرض.

در production واقعی، `DEPLOYMENT_ENV` را روی `staging` قرار ندهید؛ Compose تولیدی آن را صریحاً روی `production` تنظیم می‌کند تا مقدار فایل env نتواند این هویت را تغییر دهد. در نتیجه sandbox در production واقعی رد می‌شود. استقرار staging نباید از دیتابیس، Redis، bucket، کلیدهای امضا یا حساب‌های مشتری production استفاده کند.

## آماده‌سازی میزبان

پیش‌نیازها:
- Linux با Docker Engine نسخهٔ 20.10 یا جدیدتر، Bash و `flock`.
- فایل محیط API در `/opt/online-exam/server.env` با تنظیمات معتبر دیتابیس، Redis، S3 و سرویس‌های موردنیاز.
- فایل‌های TLS در `/opt/online-exam/tls/fullchain.pem` و `/opt/online-exam/tls/privkey.pem`.
- پورت‌های عمومی 80 و 443 برای کانتینر Web آزاد باشند.
- میزبان باید برای pull تصویرهای خصوصی GHCR دسترسی `read:packages` داشته باشد؛ ورود رجیستری را روی خود میزبان با credential محدود و روش امن Docker تنظیم کنید. توکن رجیستری را داخل مخزن یا workflow قرار ندهید.

API عمداً با `--network host` اجرا می‌شود تا تنظیمات فعلی `server.env` که ممکن است به PostgreSQL/Redis روی localhost اشاره کنند، تغییر نکند. Web در شبکهٔ bridge اجرا می‌شود و نام میزبان `api` از طریق `host-gateway` به API روی میزبان می‌رسد. بنابراین:
- API باید روی پورت 4000 میزبان listen کند.
- فایروال میزبان باید دسترسی عمومی مستقیم به TCP/4000 را مسدود کند و فقط ترافیک لازم از Docker bridge را مجاز بداند.
- فقط Web روی پورت‌های 80 و 443 منتشر می‌شود.
- گواهی TLS باید برای کاربر nginx داخل تصویر خواندنی باشد؛ مسیر و زنجیرهٔ پوشه‌ها را مطابق مجوزهای امن میزبان تنظیم کنید.

## رفتار استقرار و rollback

1. workflow هر دو تصویر API و Web را با tag کامل SHA کامیت build و push می‌کند.
2. runner digestهای ثبت‌شده در `RepoDigests` را می‌خواند، قالب و repository هر دو را بررسی می‌کند و همراه SHA کامیت به میزبان می‌فرستد.
3. میزبان فقط referenceهای `repository@sha256:digest` را pull می‌کند و بررسی می‌کند digest محلی دقیقاً با digest دریافتی برابر باشد؛ هیچ tagای روی میزبان دوباره resolve نمی‌شود.
4. سپس آماده‌سازی index و `prisma migrate deploy` پیش از جایگزینی برنامه اجرا می‌شود.
5. کانتینر API بالا می‌آید و باید health check داخلی Docker را پاس کند.
6. کانتینر Web بالا می‌آید و health check آن از مسیر HTTPS داخلی Nginx، سلامت API پشت reverse proxy را نیز بررسی می‌کند.
7. runner پس از SSH، `https://STAGING_HOST/api/health` را از بیرون بررسی می‌کند. شکست هر مرحله باعث fail شدن workflow می‌شود.

اگر deploy در مرحلهٔ جایگزینی شکست بخورد، اسکریپت کانتینرهای جدید را حذف و کانتینرهای قبلی را با نام اصلی start می‌کند. migration دیتابیس عمداً reverse نمی‌شود؛ migrationها باید برای rollout و rollback برنامه backward-compatible باشند.

پس از deploy موفق، کانتینرهای قبلی با نام‌هایی مانند `online-exam-staging-api-rollback-<suffix>` و `online-exam-staging-web-rollback-<suffix>` نگهداری می‌شوند. suffix واقعی در خروجی SSH workflow چاپ می‌شود. برای rollback دستی یک جفت کامل، از همان suffix استفاده کنید:

```bash
docker stop --time 20 online-exam-staging-web online-exam-staging-api
docker rm online-exam-staging-web online-exam-staging-api
docker rename online-exam-staging-api-rollback-<suffix> online-exam-staging-api
docker rename online-exam-staging-web-rollback-<suffix> online-exam-staging-web
docker start online-exam-staging-api
# منتظر healthy شدن API بمانید:
docker inspect --format '{{.State.Health.Status}}' online-exam-staging-api
docker start online-exam-staging-web
docker inspect --format '{{.State.Health.Status}}' online-exam-staging-web
```

در نخستین rollout از اسکریپت قدیمی که فقط کانتینر `online-exam-staging` داشت، backup فقط API قبلی است و Web قبلی وجود ندارد. برای بازگشت به همان توپولوژی قدیمی، پس از انتخاب suffix چاپ‌شده در workflow اجرا کنید:

```bash
docker rm -f online-exam-staging-web online-exam-staging-api
docker rename online-exam-staging-api-rollback-<suffix> online-exam-staging
docker start online-exam-staging
```

در این حالت فرانت‌اند جداگانه‌ای rollback نمی‌شود. پس از اولین deploy موفق دو‌سرویسی، rollbackهای بعدی شامل هر دو کانتینر خواهند بود.

## آنچه این workflow اثبات نمی‌کند

سبز بودن workflow به‌تنهایی اثبات ظرفیت، دسترس‌پذیری بالا، صحت ارسال OTP، پرداخت واقعی، دسترسی S3، backup/restore یا مانیتورینگ خارجی نیست. اجرای واقعی staging به میزبان، DNS/TLS، SSH، تنظیمات Docker/GHCR و اعتبارنامه‌های provider نیاز دارد. Redis standalone فعلی نیز همچنان توپولوژی اولیه است؛ Redis Cluster در Issue #61 جداگانه پیگیری می‌شود.
