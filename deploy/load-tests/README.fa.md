# آزمون بار هم‌زمان با k6

این سناریو برای **محیط staging ایزوله** طراحی شده است. هر کاربر مجازی با یک دانش‌آموز مستقل کار می‌کند و یک جریان کامل را اجرا می‌کند: شروع آزمون، دریافت سؤال‌ها، ذخیره پاسخ و ارسال نهایی.

## پیش‌نیاز داده

پیش از اجرا، در staging این موارد را آماده کنید:

- یک آزمون منتشرشده با حداقل یک سؤال که زمان شروع آن رسیده باشد.
- به تعداد VUها حساب دانش‌آموز مستقل؛ همه باید مجاز به شرکت در همان آزمون باشند.
- access token معتبر و جداگانه برای هر دانش‌آموز. ترتیب tokenها در فایل با شماره VU متناظر است.
- یک آزمون تازه یا یک مجموعه دانش‌آموز تازه برای هر اجرای جدید. هر دانش‌آموز فقط یک بار می‌تواند در یک آزمون attempt بسازد؛ tokenها/دانش‌آموزان را برای اجرای بعدی دوباره استفاده نکنید.

نمونه فایل محلی `deploy/load-tests/student-tokens.local.json`:

```json
[
  "ACCESS_TOKEN_FOR_STUDENT_1",
  "ACCESS_TOKEN_FOR_STUDENT_2"
]
```

این فایل در `.gitignore` قرار دارد. فقط tokenهای تست بسازید؛ آن‌ها را در مخزن، issue، لاگ یا خروجی ترمینال قرار ندهید.

## اجرا

k6 را طبق راهنمای رسمی روی سیستم اجراکننده نصب کنید و از ریشه مخزن فرمان زیر را اجرا کنید:

```bash
k6 run \
  --env API_BASE_URL=https://staging.example.com/api \
  --env EXAM_ID=YOUR_FRESH_EXAM_ID \
  --env VUS=50 \
  --env STUDENT_TOKENS_FILE=./student-tokens.local.json \
  deploy/load-tests/exam-concurrency.js
```

مسیر token نسبت به فایل سناریو در پوشه `deploy/load-tests` تفسیر می‌شود؛ نام پیش‌فرض فایل `./student-tokens.local.json` است.

تعداد tokenها باید حداقل برابر `VUS` باشد. مقدار پیش‌فرض ۵۰ است. پیشنهاد می‌شود ظرفیت را مرحله‌ای بالا ببرید: ۵۰، ۱۰۰، ۲۵۰، ۵۰۰ و سپس ۱۰۰۰ کاربر؛ فقط وقتی مرحله قبلی پایدار بود به مرحله بعد بروید.

## آزمون ماندگاری نشست

سناریوی `exam-sustained.js` علاوه بر شروع آزمون، یک نشست پیوسته را شبیه‌سازی می‌کند: بازیابی access token با refresh cookie، خواندن دوره‌ای snapshot سؤال‌ها، autosave با revision افزایشی و ثبت نهایی. این سناریو برای آزمون عمر نشست و بار مداوم است؛ جایگزین تست مرورگر یا بار Socket.IO نیست.

برای این سناریو، فایل جداگانه `deploy/load-tests/student-session-tokens.local.json` بسازید. هر ردیف باید متعلق به یک دانش‌آموز تست مستقل باشد و هر دو token را داشته باشد:

```json
[
  {
    "accessToken": "ACCESS_TOKEN_FOR_STUDENT_1",
    "refreshToken": "REFRESH_TOKEN_FOR_STUDENT_1"
  },
  {
    "accessToken": "ACCESS_TOKEN_FOR_STUDENT_2",
    "refreshToken": "REFRESH_TOKEN_FOR_STUDENT_2"
  }
]
```

این فایل نیز در `.gitignore` قرار دارد. دسترسی فایل را محدود کنید و tokenها را در لاگ یا issue قرار ندهید. هر VU cookie jar جداگانه دارد و cookie چرخانده‌شدهٔ refresh برای درخواست‌های بعدی نگهداری می‌شود.

نمونهٔ اجرای نشست ۳۰ دقیقه‌ای با ۵۰ دانش‌آموز:

```bash
k6 run   --env API_BASE_URL=https://staging.example.com/api   --env CLIENT_ORIGIN=https://staging.example.com   --env EXAM_ID=YOUR_FRESH_EXAM_ID   --env VUS=50   --env SESSION_DURATION_SECONDS=1800   --env AUTOSAVE_INTERVAL_SECONDS=30   --env QUESTION_REFRESH_INTERVAL_SECONDS=120   --env TOKEN_REFRESH_INTERVAL_SECONDS=600   --env STUDENT_TOKENS_FILE=./student-session-tokens.local.json   deploy/load-tests/exam-sustained.js
```

مدت نشست باید از مدت باقی‌ماندهٔ attempt کمتر باشد؛ سناریو این شرط را با `expiresAt` و `serverNow` پاسخ شروع کنترل می‌کند و ۶۰ ثانیه حاشیهٔ امن می‌خواهد. مقدار پیش‌فرض access token در سرور ۱۵ دقیقه است؛ refresh interval پیش‌فرض ۶۰۰ ثانیه است و باید از عمر access token کوتاه‌تر بماند. اگر `JWT_ACCESS_EXPIRES_IN` را تغییر داده‌اید، `TOKEN_REFRESH_INTERVAL_SECONDS` را متناسب تنظیم کنید. هر اجرا attempt مصرف می‌کند؛ برای اجرای مجدد از آزمون تازه یا دانش‌آموزان تازه استفاده کنید.

## معیارها

سناریو به‌صورت پیش‌فرض این آستانه‌های اولیه را بررسی می‌کند:

- نرخ درخواست ناموفق و نرخ شکست جریان کمتر از ۱٪.
- صدک ۹۵ شروع آزمون، دریافت سؤال و autosave کمتر از ۲۵۰۰ میلی‌ثانیه.
- صدک ۹۵ ارسال نهایی کمتر از ۳۰۰۰ میلی‌ثانیه.

این اعداد هدف اولیه‌اند، نه تضمین ظرفیت. با توجه به SLA، سخت‌افزار، فاصله شبکه و خط مبنای staging می‌توانید آن‌ها را تنظیم کنید:

- `START_P95_MS`
- `QUESTION_P95_MS`
- `AUTOSAVE_P95_MS`
- `FINISH_P95_MS`
- `THINK_TIME_SECONDS` (پیش‌فرض ۰٫۲ ثانیه، حداکثر ۱۰)
- `REQUEST_TIMEOUT` (پیش‌فرض ۳۰ ثانیه)
- `MAX_DURATION` (پیش‌فرض ۱۰ دقیقه)

## محدودیت و ایمنی

- این تست را روی production یا سامانه‌ای که مجوز آزمون بار آن را ندارید اجرا نکنید.
- از اطلاعات شخصی/حساب واقعی استفاده نکنید؛ محیط و داده‌ها باید مخصوص تست باشند.
- هر VU فقط یک iteration دارد و از token جدا استفاده می‌کند تا قید یکتای (examId, studentId) باعث تداخل نشود.
- سناریو بار شروع هم‌زمان را می‌سنجد و رفتار کامل چندساعته کاربران یا بار چندمستاجری را شبیه‌سازی نمی‌کند.
- هنگام اجرا CPU/RAM میزبان، تعداد اتصال و waitهای PostgreSQL، latency/eviction در Redis، نرخ 5xx و 429، زمان پاسخ Nginx و قطع Socket.IO را هم از داشبورد پایش کنید.
- نتیجه هر مرحله را همراه با commit برنامه، مشخصات staging، تعداد VU و خروجی خلاصه k6 ثبت کنید. اگر نرخ خطا یا tail latency افزایش شدید داشت، بار را متوقف کنید و قبل از افزایش VUها گلوگاه را پیدا کنید.
