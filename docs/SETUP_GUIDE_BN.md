# Tazdeed — One-Click Supabase ও Google Apps Script সেটআপ গাইডলাইন (বাংলা)

**ডকুমেন্ট ভার্সন:** v1.4.0  
**Single Source of Truth:** এই গাইডলাইন, Supabase SQL স্কিমা (`/supabase/schema.sql`), এবং Google Apps Script (`/automation/tazdeed-apps-script.gs`) সবসময় এই রেপোর ভেতরে এক জায়গায় আপডেটেড থাকে—এবং Tazdeed Admin ড্যাশবোর্ডের **One-Click Setup & ব্র্যান্ড কিট** ট্যাব সরাসরি এই ফাইলগুলো থেকেই লোড হয়।

---

## ১. এক নজরে পুরো আর্কিটেকচার ও URL রাউটিং

- **Supabase (PostgreSQL):** Tazdeed ওয়েবসাইটের মূল লাইভ ডেটাবেজ (১৪টি খালি টেবিল, নিরাপদ RLS এবং অটোমেটিক `updated_at` ট্রিগার)।
- **Google Sheet + Apps Script:** অ্যাডমিনের দৈনন্দিন অপারেশনাল ড্যাশবোর্ড, `updated_at` ভিত্তিক টু-ওয়ে স্মার্ট সিংক, অটোমেটিক Google Drive JSON ব্যাকআপ এবং নতুন ট্রায়াল/ভর্তির ইমেইল অ্যালার্ট।
- **স্ট্যান্ডার্ড URL রাউটিং ও নিরাপত্তা:**
  - `/` — পাবলিক একাডেমি ওয়েবসাইট (এখানে Admin-এর কোনো লিংক বা বাটন থাকে না)
  - `/portal` (`/portal/student`, `/portal/guardian`, `/portal/teacher`) — ৩-রোল আসল ইমেইল ও পাসওয়ার্ড লগইন সিস্টেম
  - `/admin` — শুধুমাত্র অ্যাডমিনের জন্য আলাদা ডেডিকেটেড ইমেইল ও পাসওয়ার্ড লগইন পেজ (সম্পূর্ণভাবে Vercel Environment Variables `TAZDEED_ADMIN_EMAIL` ও `TAZDEED_ADMIN_PASSWORD` দ্বারা নিয়ন্ত্রিত; ৫ বার ভুল চেষ্টায় ১৫ মিনিটের অটো-লক)
- **নিরাপত্তা নীতি:** কোনো গোপন কী (`SUPABASE_SERVICE_ROLE_KEY`, `TAZDEED_ADMIN_EMAIL`, `TAZDEED_ADMIN_PASSWORD`, `SESSION_SECRET`) কখনোই কোডে বা গিটহাব রেপো-তে লেখা হয় না। সব ইউজার পাসওয়ার্ড সার্ভার-অনলি টেবিলে (`user_credentials`) সল্টেড `scrypt` হ্যাশ হিসেবে থাকে এবং কখনোই Google Sheet বা Drive ব্যাকআপে এক্সপোর্ট হয় না।

---

## ২. ধাপ ১ — Supabase One-Click ডেটাবেজ সেটআপ (২ মিনিট)

1. [supabase.com](https://supabase.com)-এ লগ-ইন করে আপনার Tazdeed প্রোজেক্টটি খুলুন (নতুন হলে **New Project** তৈরি করুন)।
2. বাম মেনু থেকে **SQL Editor** → **New query**-এ ক্লিক করুন।
3. Admin ড্যাশবোর্ডের **Supabase SQL** ট্যাব থেকে **Copy SQL** বাটনে ক্লিক করুন (অথবা রেপোর `/supabase/schema.sql` ফাইলটি কপি করুন)।
4. SQL Editor-এ পুরো কোডটি পেস্ট করে **Run** চাপুন।
   - এতে ১৪টি খালি টেবিল (`courses`, `packages`, `teachers`, `students`, `guardians`, `guardian_student_links`, `onboarding_requests`, `class_sessions`, `homework_tasks`, `progress_reports`, `payments`, `sync_logs`, `app_settings`, `user_credentials`), ইনডেক্স, `updated_at` অটো-ট্রিগার এবং Row-Level Security (RLS) তৈরি হয়ে যাবে।
   - **বিশেষ সুবিধা:** এই SQL সম্পূর্ণ Idempotent—অর্থাৎ ভবিষ্যতে নতুন কলাম/টেবিল যোগ হলে একইভাবে আবার `Run` করলে আগের কোনো ডেটা মুছবে না।
5. এবার **Project Settings → API** থেকে নিচের ২টি মান কপি করে রাখুন:
   - **Project URL** (`https://xxxxxxxx.supabase.co`)
   - **`service_role` secret key** (সতর্কতা: এটি কখনোই পাবলিক বা ব্রাউজারে শেয়ার করবেন না)

---

## ৩. ধাপ ২ — Vercel Environment Variables সেটআপ (২ মিনিট)

1. Vercel ড্যাশবোর্ডে আপনার Tazdeed প্রোজেক্টে যান → **Settings → Environment Variables**।
2. নিচের ভ্যারিয়েবলগুলো যুক্ত করে **Save** করুন:
   - `SUPABASE_URL` = আপনার Supabase Project URL (`https://...supabase.co` ফরম্যাটে)
   - `SUPABASE_SERVICE_ROLE_KEY` = আপনার Supabase `service_role` কী
   - `TAZDEED_ADMIN_EMAIL` = `/admin` লগইনের জন্য আপনার অ্যাডমিন ইমেইল (যেমন: `admin@tazdeed.com`)
   - `TAZDEED_ADMIN_PASSWORD` = `/admin` লগইনের জন্য আপনার শক্তিশালী অ্যাডমিন পাসওয়ার্ড
   - `SESSION_SECRET` = যেকোনো দীর্ঘ র‍্যান্ডম টেক্সট (কমপক্ষে ৩২ অক্ষর)
   - *(ঐচ্ছিক)* `STRIPE_SECRET_KEY` = Stripe কী
3. **Settings → Build & Development Settings**-এ নিশ্চিত করুন **Framework Preset = `Vite`** সেট করা আছে।
4. **Deployments → Redeploy** করুন। ভবিষ্যতে যেকোনো সময় অ্যাডমিন ইমেইল বা পাসওয়ার্ড পরিবর্তন করতে চাইলে Vercel-এ এই দুটি ভ্যারিয়েবল আপডেট করে Redeploy করলেই হবে।

---

## ৪. ধাপ ৩ — Google Sheet ও Apps Script One-Click সেটআপ (৩ মিনিট)

1. আপনার Google Drive-এ নতুন একটি Google Sheet তৈরি করুন (নাম দিতে পারেন: **`Tazdeed Master Database`**)।
2. ওপরের মেনু থেকে **Extensions → Apps Script**-এ ক্লিক করুন।
3. এডিটরে আগে থেকে থাকা `myFunction()` কোডটি মুছে ফেলুন।
4. Admin ড্যাশবোর্ডের **Apps Script** ট্যাব থেকে **Copy Apps Script** বাটনে ক্লিক করুন (অথবা `/automation/tazdeed-apps-script.gs` কপি করুন) এবং Apps Script এডিটরে পেস্ট করে **Save (Ctrl+S)** করুন।
5. এবার আপনার Google Sheet ট্যাবটি একবার **Reload (F5)** করুন। ২-৩ সেকেন্ড পর ওপরের মেনু বারে **`Tazdeed Sync`** নামে নতুন কাস্টম মেনু দেখতে পাবেন।
6. প্রথমবার কোনো বাটনে ক্লিক করলে Google অনুমোদন (Authorization) চাইবে:
   - **Continue → আপনার Google অ্যাকাউন্ট সিলেক্ট করুন → Advanced → Go to Tazdeed (unsafe) → Allow** দিন (এটি আপনার নিজের প্রাইভেট স্ক্রিপ্ট, তাই Google স্ট্যান্ডার্ড সতর্কতা দেখায়)।

---

## ৫. ধাপ ৪ — OnClick মেনু ব্যবহারের নিয়ম

`Tazdeed Sync` মেনুতে নিচের ক্রমানুযায়ী কাজগুলো এক ক্লিকেই করতে পারবেন:

1. **`1. Setup Supabase Keys (Script Properties)`**
   - পপআপ ডায়ালগে পর্যায়ক্রমে `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, এবং অ্যালার্ট পাওয়ার জন্য আপনার ইমেইল (`ALERT_EMAIL`) দিন।
   - কোডে কোনো কী না রেখেই এগুলো নিরাপদে Script Properties-এ সেভ হবে এবং সাথে সাথে কানেকশন টেস্ট হয়ে যাবে।
2. **`2. Create / Update All 12 Tabs`**
   - এক ক্লিকেই সব ১২টি ট্যাব (`Courses`, `Packages`, `Teachers`, `Guardians`, `Students`, `Guardian_Links`, `Onboarding_Requests`, `Class_Sessions`, `Homework_Tasks`, `Progress_Reports`, `Payments`, `Sync_Logs`) তৈরি ও হেডার ফরম্যাট হয়ে যাবে।
   - **গোপনীয়তা:** `app_settings` এবং `user_credentials` টেবিল (যেখানে অ্যাডমিন পাসকোড ও ইউজার পাসওয়ার্ডের এনক্রিপ্টেড হ্যাশ থাকে) কখনোই Google Sheet বা Drive ব্যাকআপে আনা হয় না।
3. **`3. Smart Two-Way Sync (updated_at)`**
   - Supabase ও Google Sheet-এর প্রতিটি সারির `id` এবং `updated_at` সময় তুলনা করে।
   - যেদিকে শেষে এডিট হয়েছে, সেটিই জয়ী (Last-Write-Wins) হয়ে অন্য পাশে আপডেট হয়।
   - Google Sheet-এ কোনো সেল এডিট করলেই `onEdit` ফাংশন স্বয়ংক্রিয়ভাবে ওই সারির `updated_at` সময় আপডেট করে দেয়।
4. **`4. Force Pull` ও `5. Force Push`**
   - কখনো পুরো Sheet নতুন করে Supabase থেকে রিসেট করতে চাইলে **Force Pull**, অথবা Sheet-এর পুরো ডেটা Supabase-এ পাঠাতে চাইলে **Force Push** ব্যবহার করুন।
5. **`6. Backup Full DB to Google Drive (JSON)`**
   - Google Drive-এ **`Tazdeed Backups`** ফোল্ডার তৈরি করে তারিখ-সময়সহ পূর্ণ ডেটাবেজের `.json` ব্যাকআপ সেভ করে।
6. **`7. Check & Email New Trial Requests`**
   - নতুন কোনো শিক্ষার্থী ট্রায়াল বা ভর্তির ফর্ম পূরণ করলে আপনার `ALERT_EMAIL`-এ বিস্তারিত সামারি পাঠায়। একবার নোটিফাই করা রিকোয়েস্টের জন্য দ্বিতীয়বার ইমেইল যায় না।
7. **`Auto-Sync Triggers` সাব-মেনু**
   - **Enable Hourly Smart Sync + Alerts:** প্রতি ১ ঘণ্টা পরপর স্বয়ংক্রিয়ভাবে টু-ওয়ে সিংক ও নতুন রিকোয়েস্টের ইমেইল অ্যালার্ট চলবে।
   - **Enable Daily Smart Sync + Drive Backup (2 AM):** প্রতিদিন রাত ২টায় স্মার্ট সিংক + Google Drive-এ পূর্ণ JSON ব্যাকআপ নেবে।
   - **Remove All Auto Triggers:** যেকোনো সময় এক ক্লিকে সব অটো-ট্রিগার বন্ধ করতে পারবেন।

---

## ৬. ভবিষ্যতে স্কিমা বা ফিচার আপডেট করার নিয়ম (Zero-Friction Workflow)

ভবিষ্যতে Tazdeed-এ নতুন কোনো কলাম বা টেবিল যোগ করলে নিচের ৩টি ধাপেই সব আপডেট হয়ে যাবে:

1. **রেপো আপডেট:** `/supabase/schema.sql`-এ নতুন `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` বা `CREATE TABLE IF NOT EXISTS` যোগ করুন এবং `/automation/tazdeed-apps-script.gs`-এর `TABLE_SCHEMAS` লিস্টে কলামের নাম যোগ করুন।
2. **Supabase-এ রি-রান:** Admin ড্যাশবোর্ডের **One-Click Setup** ট্যাব থেকে আপডেটেড SQL কপি করে Supabase SQL Editor-এ আবার `Run` করুন (কোনো পুরনো ডেটা মুছবে না)।
3. **Apps Script-এ আপডেট:** আপডেটেড Apps Script কপি করে Google Apps Script এডিটরে পেস্ট-সেভ করে `Tazdeed Sync → 2. Create / Update All 12 Tabs` চাপুন—নতুন কলামগুলো আগের ডেটা না মুছেই স্বয়ংক্রিয়ভাবে যুক্ত হয়ে যাবে।

> **দ্রষ্টব্য:** Admin ড্যাশবোর্ডের **One-Click Setup & বাংলা গাইড** ট্যাব সরাসরি রেপোর এই তিনটি ফাইল থেকেই কনটেন্ট পড়ে—তাই রেপো আপডেট করলেই ড্যাশবোর্ডও সবসময় স্বয়ংক্রিয়ভাবে আপডেটেড থাকবে।

---

## ৭. সাধারণ সমস্যা ও দ্রুত সমাধান

- **সমস্যা: `Invalid SUPABASE_URL` দেখায়** → নিশ্চিত করুন URL-টি `https://` দিয়ে শুরু হয়েছে এবং `postgres://` কানেকশন স্ট্রিং নয়।
- **সমস্যা: Google Sheet-এ `Tazdeed Sync` মেনু আসছে না** → Apps Script সেভ (`Ctrl+S`) করে Google Sheet ব্রাউজার ট্যাবটি রিফ্রেশ করুন এবং ৫ সেকেন্ড অপেক্ষা করুন।
- **সমস্যা: `Supabase HTTP 404` বা `relation does not exist`** → আগে Supabase SQL Editor-এ `/supabase/schema.sql` সম্পূর্ণ রান করা হয়েছে কিনা যাচাই করুন।
- **সমস্যা: নতুন ডেটাবেজে ওয়েবসাইটে কোনো কোর্স বা প্যাকেজ দেখাচ্ছে না** → Tazdeed-এ কোনো হার্ডকোডেড ডেমো ডেটা রাখা হয়নি। Admin পোর্টালে লগ-ইন করে **Courses & Packages**, **Teachers**, এবং **Site Settings** ট্যাব থেকে আপনার আসল কোর্স, প্যাকেজ, শিক্ষক ও হোমপেজ টেক্সট যোগ করুন (অথবা Google Sheet-এ লিখে `Smart Sync` চালান)।
