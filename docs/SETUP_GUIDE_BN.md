# Tazdeed — Google Sheet + Drive Main Backend ও Supabase Public Cache সেটআপ গাইডলাইন (বাংলা)

**ডকুমেন্ট ভার্সন:** v2.0.0  
**Single Source of Truth:** এই গাইডলাইন, Apps Script Main Backend (`/automation/tazdeed-apps-script.gs`), এবং Slim Supabase Public Cache SQL (`/supabase/schema.sql`) সবসময় এই রেপোর ভেতরে এক জায়গায় আপডেটেড থাকে—এবং Tazdeed Admin ড্যাশবোর্ডের **One-Click Setup & ব্র্যান্ড কিট** ট্যাব সরাসরি এই ফাইলগুলো থেকেই লোড হয়।

---

## ১. এক নজরে Dual-Tier আর্কিটেকচার (কেন এটি সেরা ও নিরাপদ)

- **Main Backend (১০০% মূল মালিকানা) = Google Sheet + Google Drive (Apps Script Web App):**
  - একাডেমির **সমস্ত ডেটা**—৪টি পাবলিক মাস্টার ট্যাব (`Courses`, `Packages`, `Teachers`, `Site_Settings`) এবং ১০টি প্রাইভেট অপারেশনাল ট্যাব (`Guardians`, `Students`, `Guardian_Links`, `Onboarding_Requests`, `Class_Sessions`, `Homework_Tasks`, `Progress_Reports`, `Payments`, `Sync_Logs`, এবং লুকানো `User_Credentials`)—সবকিছু আপনার নিজের Google Sheet-এ থাকে।
  - একাডেমির **সমস্ত ফাইল**—পাবলিক মিডিয়ার মাস্টার কপি (`Tazdeed Academy/Public_Media/{Courses,Teachers,Branding}`) এবং সব প্রাইভেট ফাইল (`Homework`, `Reports`, `Materials`, `Backups`)—আপনার নিজের Google Drive-এ সংরক্ষিত থাকে।
- **Fast Public Cache = Supabase (শুধুমাত্র পাবলিক ডেটা ও দ্রুত ছবি লোড):**
  - হোমপেজ মিলিসেকেন্ডে লোড হওয়ার জন্য Supabase-এ থাকে **মাত্র ৪টি পাবলিক টেবিল** (`courses`, `packages`, `teachers`, `public_site_settings`) এবং **১টি পাবলিক CDN বাকেট** (`tazdeed-media`)।
  - কোনো শিক্ষার্থী, অভিভাবক, পেমেন্ট, হোমওয়ার্ক, রিপোর্ট বা পাসওয়ার্ড কখনোই Supabase-এ পাঠানো হয় না।
- **ডাবল সিংক সুবিধা (Dual-Sync):**
  - `/admin` প্যানেল থেকে কোনো কোর্স, প্যাকেজ, শিক্ষক বা সাইট সেটিংস সেভ করলে প্রথমে Google Sheet-এ সেভ হয় এবং সাথে সাথেই Supabase Public Cache আপডেট হয়ে যায়।
  - সরাসরি Google Sheet-এ পাবলিক ট্যাব এডিট করলে Apps Script-এর `onEdit` অটো-ট্রিগার স্বয়ংক্রিয়ভাবে Supabase Public Cache আপডেট করে দেয়।
- **নিরাপদ রুট ও অ্যাক্সেস:**
  - `/` — পাবলিক একাডেমি ওয়েবসাইট (Supabase Fast Cache থেকে দ্রুত লোড হয়; এখানে Admin লিংক থাকে না)
  - `/portal` (`/portal/student`, `/portal/guardian`, `/portal/teacher`) — ইমেইল ও পাসওয়ার্ড লগইন (হ্যাশ করা পাসওয়ার্ড Google Sheet-এর লুকানো `User_Credentials` ট্যাবে থাকে)
  - `/admin` — ডেডিকেটেড অ্যাডমিন লগইন (সম্পূর্ণ Vercel Environment Variables `TAZDEED_ADMIN_EMAIL` ও `TAZDEED_ADMIN_PASSWORD` দ্বারা নিয়ন্ত্রিত; ৫ বার ভুল চেষ্টায় ১৫ মিনিটের অটো-লক)

---

## ২. ধাপ ১ — Supabase Slim Public Cache সেটআপ (২ মিনিট)

1. [supabase.com](https://supabase.com)-এ লগ-ইন করে আপনার Tazdeed প্রোজেক্ট খুলুন।
2. বাম মেনু থেকে **SQL Editor → New query**-এ যান।
3. Admin ড্যাশবোর্ডের **Supabase SQL** ট্যাব থেকে **Copy Full SQL** চাপুন (অথবা রেপোর `/supabase/schema.sql` ফাইলটি কপি করুন) এবং **Run** করুন।
   - এতে মাত্র **৪টি পাবলিক টেবিল** (`courses`, `packages`, `teachers`, `public_site_settings`), রিড-অনলি RLS এবং **১টি পাবলিক মিডিয়া বাকেট** (`tazdeed-media`) অটো-তৈরি হবে।
4. **Project Settings → API** থেকে নিচের ২টি মান কপি করে রাখুন:
   - `SUPABASE_URL` (`https://xxxxxxxx.supabase.co`)
   - `SUPABASE_SECRET_KEY` (`sb_secret_...` বা `service_role` কী)

---

## ৩. ধাপ ২ — Google Sheet + Drive Main Backend (Apps Script Web App) সেটআপ (৩ মিনিট)

1. আপনার Google Drive-এ নতুন একটি Google Sheet তৈরি করুন (নাম: **`Tazdeed Master Database`**)।
2. ওপরের মেনু থেকে **Extensions → Apps Script**-এ ক্লিক করুন এবং আগের খালি ফাংশন মুছে ফেলুন।
3. Admin ড্যাশবোর্ডের **Apps Script** ট্যাব থেকে **Copy Full Apps Script** চাপুন (অথবা `/automation/tazdeed-apps-script.gs` কপি করুন), এডিটরে পেস্ট করে **Save (Ctrl+S)** করুন।
4. Google Sheet ট্যাবটি একবার **Reload (F5)** করুন। ২-৩ সেকেন্ড পর ওপরের মেনুতে **`Tazdeed Sync`** মেনু আসবে।
5. এবার **`Tazdeed Sync`** মেনু থেকে ক্রমানুসারে চালান:
   - **`1. Setup Backend Secret & Supabase Public Cache`** — প্রথম পপআপে আপনার জন্য একটি শক্তিশালী `APPS_SCRIPT_SECRET` সাজেস্ট করবে (এটি কপি করে রাখুন, Vercel-এ দিতে হবে)। এরপর `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, এবং `ALERT_EMAIL` দিয়ে সেভ করুন।
   - **`2. Setup All 14 Tabs & Drive Folders (One-Click)`** — এক ক্লিকেই ১৪টি Sheet ট্যাব (৪টি পাবলিক + ১০টি প্রাইভেট, যার মধ্যে `User_Credentials` স্বয়ংক্রিয়ভাবে লুকানো থাকবে) এবং Google Drive-এ `Tazdeed Academy` মূল ফোল্ডারসহ সব সাব-ফোল্ডার (`Public_Media/Courses`, `Public_Media/Teachers`, `Public_Media/Branding`, `Homework`, `Reports`, `Materials`, `Backups`) অটো-তৈরি হয়ে যাবে।
6. **সবচেয়ে গুরুত্বপূর্ণ ধাপ — Web App হিসেবে ডিপ্লয়:**
   - Apps Script এডিটরের ওপরে ডান কোনায় **Deploy → New deployment** ক্লিক করুন।
   - Select type গিয়ার আইকন → **Web app** বাছুন।
   - **Execute as:** `Me (আপনার ইমেইল)`
   - **Who has access:** `Anyone` (চিন্তা নেই—প্রতিটি রিকোয়েস্ট `APPS_SCRIPT_SECRET` ছাড়া ব্লক হয়ে যায়!)
   - **Deploy** চাপুন এবং তৈরি হওয়া **`https://script.google.com/macros/s/.../exec`** URL-টি কপি করে রাখুন। এটিই আপনার `APPS_SCRIPT_WEBAPP_URL`।

---

## ৪. ধাপ ৩ — Vercel Environment Variables সেটআপ (৭টি পরিচ্ছন্ন সার্ভার ভ্যারিয়েবল)

1. Vercel ড্যাশবোর্ডে আপনার Tazdeed প্রোজেক্টে যান → **Settings → Environment Variables**।
2. নিচের ৭টি ভ্যারিয়েবল যুক্ত করে **Save** করুন (কোনো Google Sheet ID, Drive Folder ID বা Cloud JSON ফাইল লাগবে না):
   - `APPS_SCRIPT_WEBAPP_URL` = ধাপ ২-এ ডিপ্লয় করা `https://script.google.com/macros/s/.../exec` URL
   - `APPS_SCRIPT_SECRET` = ধাপ ২-এ তৈরি করা শেয়ার্ড সিক্রেট
   - `SUPABASE_URL` = আপনার Supabase Project URL (`https://...supabase.co`)
   - `SUPABASE_SECRET_KEY` = আপনার Supabase Secret কী (`sb_secret_...` বা `service_role`)
   - `TAZDEED_ADMIN_EMAIL` = `/admin` লগইনের অ্যাডমিন ইমেইল
   - `TAZDEED_ADMIN_PASSWORD` = `/admin` লগইনের শক্তিশালী পাসওয়ার্ড
   - `STRIPE_SECRET_KEY` = আপনার Stripe পেমেন্ট সিক্রেট কী
3. **Settings → Build & Development Settings**-এ নিশ্চিত করুন **Framework Preset = `Vite`** সেট করা আছে।
4. **Deployments → Redeploy** করুন।

---

## ৫. ধাপ ৪ — অটো-সিংক ও ডেইলি ব্যাকআপ চালু করা (১ ক্লিক)

Google Sheet-এর **`Tazdeed Sync → Auto-Sync Triggers`** সাব-মেনু থেকে নিচের দুটি অপশন একবার চালু করে দিন:

1. **`Enable Auto-Publish on Public Sheet Edit`** — সরাসরি Google Sheet-এর `Courses`, `Packages`, `Teachers`, বা `Site_Settings` ট্যাবে কোনো কিছু বদলালেই স্বয়ংক্রিয়ভাবে Supabase Public Cache আপডেট হয়ে যাবে।
2. **`Enable Daily Drive Backup + Trial Alerts (2 AM)`** — প্রতিদিন রাত ২টায় পুরো একাডেমির ডেটা `Tazdeed Academy/Backups` ফোল্ডারে JSON ব্যাকআপ রাখবে (পাসওয়ার্ড ছাড়া) এবং নতুন ট্রায়াল রিকোয়েস্ট থাকলে ইমেইল অ্যালার্ট পাঠাবে।

> **ম্যানুয়াল পাবলিশ:** যেকোনো সময় Google Sheet-এর **`3. Publish Public Catalog to Supabase Now`** অথবা `/admin` প্যানেলের **Dual-DB Sync** ট্যাবের **Publish Public Cache → Supabase** বাটন দিয়ে এক ক্লিকে ক্যাশ রিফ্রেশ করতে পারবেন।

---

## ৬. সাধারণ সমস্যা ও দ্রুত সমাধান

- **সমস্যা: `Unauthorized backend request`** → Vercel-এর `APPS_SCRIPT_SECRET` এবং Apps Script Properties-এর `APPS_SCRIPT_SECRET` হুবহু এক কিনা যাচাই করুন।
- **সমস্যা: `did not return valid JSON`** → Apps Script **Deploy → Manage deployments**-এ নিশ্চিত করুন Web App অ্যাক্সেস `Anyone` দেওয়া আছে এবং নতুন কোড পেস্ট করলে **New version** দিয়ে রি-ডিপ্লয় করুন।
- **সমস্যা: ছবি দ্রুত লোড হচ্ছে না** → নিশ্চিত করুন `SUPABASE_URL` ও `SUPABASE_SECRET_KEY` Vercel-এ দেওয়া আছে এবং `/supabase/schema.sql` রান করে `tazdeed-media` বাকেট তৈরি করা হয়েছে।
- **সমস্যা: প্রথমবার হোমপেজ খালি দেখাচ্ছে** → Tazdeed-এ কোনো হার্ডকোডেড ডেমো ডেটা নেই। `/admin`-এ লগ-ইন করে আপনার আসল কোর্স, প্যাকেজ, শিক্ষক ও সাইট সেটিংস যোগ করুন—সাথে সাথেই Google Sheet ও Supabase Public Cache দুটিতেই সেভ হয়ে ওয়েবসাইটে লাইভ দেখাবে।
