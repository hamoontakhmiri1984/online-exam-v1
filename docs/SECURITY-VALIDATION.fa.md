# امنیت و اعتبارسنجی

## نصب و Compose محلی
`node scripts/setup-local.cjs` بدون نیاز به npm، رمزهای تصادفی مستقل و فایل‌های محلی با مجوز 0600 می‌سازد. تنظیمات موجود PostgreSQL و MinIO حفظ می‌شود؛ Redis رمزدار می‌شود و URL سرور هماهنگ می‌گردد. پیش از تغییر فایل سرور، پشتیبان `.env.bak` ایجاد می‌شود. این اسکریپت برای production نیست.

رمزهای قدیمی volume با تغییر environment عوض نمی‌شوند. اگر قبلاً رمز نمونه استفاده شده، پس از پشتیبان‌گیری رمز PostgreSQL را با ALTER ROLE و رمز MinIO را از طریق مدیریت آن سرویس تغییر دهید؛ سپس تنظیمات را هماهنگ کنید. برای تغییر رمز volume را حذف نکنید.

پورت‌های PostgreSQL، Redis و MinIO تنها به 127.0.0.1 متصل‌اند. در Codespaces نیز این پورت‌ها باید Private بمانند. Compose برای توسعه است؛ production به TLS، firewall، مدیریت secrets، پشتیبان‌گیری و پایش جداگانه نیاز دارد.

تصویر نهایی Docker با کاربر غیر root و بدون source، tests و vendor اجرا می‌شود. CI نصب npm از checkout تازه، migration و schema، اجرای Compose با رمز تصادفی، رد Redis بدون رمز و ساخت bucket را بررسی می‌کند.

## آزمون، مجوز و حساب
تست API با احراز هویت و PostgreSQL/Redis واقعی نقش مهمان، دانشجوی غیرعضو، مدرس غیرمالک، مالک و مدیر را کنترل می‌کند. کلید پاسخ پیش از بسته‌شدن بازهٔ عمومی و زمان ارفاق، حتی پس از Submit زودهنگام، منتشر نمی‌شود؛ سپس نیز allowReview لازم است.

تست هم‌زمانی، Autosave/Submit، revision قدیمی، ذخیره پس از پایان و تکرار Submit را کنترل می‌کند. تست بازیابی رمز مصرف هم‌زمان ticket، رد استفادهٔ مجدد/توکن اشتباه و بی‌اعتبارشدن نشست قبلی را بررسی می‌کند. تست‌های موجود OTP و پرداخت نیز اجرا می‌شوند؛ درگاه پرداخت mock است.

## موبایل و عملکرد
سناریوی آزمون در عرض 390 پیکسل شامل reload، retry، axe و نبود اسکرول افقی است. ورود و میزکار مدیر نیز پوشش مرورگر دارند.

`node scripts/check-client-budget.cjs` پس از build سقف gzip فایل‌های JS اولیه را 200 KiB و CSS اولیه را 25 KiB نگه می‌دارد. این معیار حجم انتقال است و جای LCP/INP روی گوشی واقعی و شبکهٔ کند را نمی‌گیرد. تست بار، پرداخت واقعی و ممیزی تمام routeها هنوز نیازمند بررسی جداگانه‌اند.

## دریافت MinIO
ایمیج قبلی quay.io در تست نصب با خطای unauthorized مواجه شد. Compose اکنون MinIO و mc را از release ثابت مخازن رسمی می‌سازد؛ اولین نصب به دانلود Go modules و زمان build بیشتری نیاز دارد. مبنای سرور: RELEASE.2025-10-15T17-29-55Z و ابزار: RELEASE.2025-08-13T08-35-41Z. مجوز upstream از نوع AGPL-3.0 است؛ منابع https://github.com/minio/minio و https://github.com/minio/mc هستند. این سرویس محلی با حذف capabilityها و منع ارتقای دسترسی اجرا می‌شود؛ دادهٔ volume قبلی نگه داشته می‌شود.

## حداقل دسترسی GitHub Actions و محافظت main

- Workflow اصلی CI فقط به `contents: read` نیاز دارد؛ برای build و تست، توکن با مجوز نوشتن لازم نیست.
- Workflow استقرار staging فقط `contents: read`، `actions: read` و `packages: write` دارد؛ مجوز نوشتن package صرفاً برای انتشار image در GHCR است.
- پیش از استقرار، workflow باید آخرین اجرای `push` روی `main` را برای همان SHA پیدا کند و فقط در صورت اتمام موفق همان اجرا ادامه دهد. وجود یک اجرای موفق قدیمی‌تر کافی نیست؛ اجرای جدیدترِ درحال اجرا یا ناموفق باید انتشار را متوقف کند.
- در تنظیمات GitHub، برای شاخهٔ `main` یک Branch protection rule یا Ruleset فعال کنید: ادغام فقط از طریق Pull Request، الزام موفقیت checkهای `build-and-test`، `container-build`، `local-compose-smoke` و `production-compose-smoke`، ممنوعیت force-push و حذف شاخه. وضعیت این تنظیمات در رابط GitHub قابل مدیریت است و صرفاً با تغییر فایل workflow فعال نمی‌شود.

- اکشن‌های رسمی GitHub در workflowها با SHA کامل commit پین شده‌اند. Dependabot هر هفته GitHub Actions، ایمیج‌های Docker در Dockerfileها و imageهای فایل‌های Compose را بررسی می‌کند؛ ارتقاها از طریق Pull Request و CI انجام می‌شوند.
- در Dockerfileهای چندمرحله‌ای، Dependabot ممکن است فقط اولین `FROM` را به‌روزرسانی کند؛ در بازبینی هر PR باید همهٔ stageها و base imageهایشان بررسی شوند. [محدودیت رسمی Dependabot](https://docs.github.com/en/code-security/reference/supply-chain-security/supported-ecosystems-and-repositories).
- همهٔ checkoutها با `persist-credentials: false` اجرا می‌شوند تا توکن CI در `.git/config` ذخیره نشود.
