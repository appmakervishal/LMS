# School LMS - Setup Guide

A complete learning management system for your **Primary (classes 1-5)** and **Secondary (classes 6-10)** compartments. This is **version 3.0** - six staff roles (Super Admin, HM / AHM, Teacher Grade 1, Teacher Grade 2, Developer, Tester) with strict privileges.

| Part | What it is | Who uses it | Where it lives |
|---|---|---|---|
| **Backend** | Google Apps Script + a Google Sheet (your database) | (invisible) | Your Google account |
| **Student website** | Installable web app (works offline for saved pages) | Students | GitHub Pages (a branch of your repo) |
| **Admin app** | Android app, Android 10 or newer | Admins and teachers | Installed from `LMS-Admin.apk` |

Students and staff sign in with a **username + password**. Students never see anyone else's data and never see quiz answers before submitting.

**What it does**

- **Students:** lessons (notes, PDFs, videos, links), homework with photo/PDF upload, timed quizzes with instant score and answer review, notice board, attendance %, exam results, timetable.
- **Teachers:** add lessons, set homework and grade it with feedback, build quizzes (or paste them from your `questions.txt` / `answers.txt`), post notices, mark attendance, enter marks, see reports.
- **Admin (extra):** create and manage students and staff (bulk paste from Excel), reset passwords, subjects, timetable, school settings, activity log.

**New in version 2**

- **Primary and Secondary compartments.** Classes 1-5 get a friendly *Junior* look on the student website (bigger buttons, colourful subject icons, "Hello, Meena!", stars after a quiz, a **Read aloud** button on quiz questions, picture questions). Classes 6-10 keep the standard look. Which classes count as Primary is a setting (**More -> School settings**). Staff can filter every screen by *All / Primary / Secondary*.
- **Question bank:** save questions once (by class, subject, chapter, difficulty), then build a quiz by ticking questions or adding "10 random from Chapter 3". Quizzes can now shuffle the **answer options** as well as the question order, and questions can carry a picture.
- **Marking scheme (rubric):** give homework parts such as *Content 5, Grammar 3, Neatness 2*. Students see how they will be marked and their marks by part.
- **Ask a teacher:** students post a question; you reply in **More -> Student questions**. Private to the student.
- **Progress reports:** one tap on any student (**People -> student -> Progress report**) gives a printable report (attendance, exam results, homework, quizzes). Students can print their own from **My report**. There are no ranks and no labels.
- **Insights and downloads** (**More -> Insights and exports**): attendance trend, subject averages, homework and quiz completion, students needing attention (attendance under 75%, marks under 40%, or 3+ tasks missed), who has never signed in, and CSV downloads for Excel / Google Sheets.
- **Laptop layout** for the student website, plus faster loading (data is cached on the server) for 100-500 students.

There are no groups or labels for students anywhere: every lesson, quiz and result is plain and the same for everyone in the class.

---

## Step 1 - Backend (Google Apps Script) - about 10 minutes

1. Open <https://script.google.com> while signed in to the Google account that should **own** the school data, and click **New project**. Name it `School LMS`.
2. Delete the sample code. The backend is now **four files**. Paste `Code.gs` (from `backend/` in this package) into the editor and Save. Then click the **+** next to *Files* -> **Script**, name it `Qengine` and paste `Qengine.gs`; do the same for `Exam` (`Exam.gs`) and `Exam2` (`Exam2.gs`). All four must be present, or the exam features will not work.
3. Click the gear icon (**Project Settings**) and tick **Show "appsscript.json" manifest file in editor**. Go back to the editor, open `appsscript.json`, replace its content with the file from this package, and save. (This sets the India time zone and the permissions needed.)
4. In the function drop-down at the top choose **`setup`** and click **Run**. Google asks you to authorize: *Review permissions -> choose your account -> Advanced -> Go to School LMS (unsafe) -> Allow*. (It says "unsafe" only because you wrote the script yourself and it has not been through Google's review.)
5. Open **Execution log** (bottom of the editor). It prints a Google Sheet link and:

   ```
   ADMIN LOGIN -> username: admin   password: xxxxxxxxxxxx
   ```

   **Write the password down.** You will be asked to change it at first login. Forgot it? Select `resetAdminPassword` and Run.
6. Click **Deploy -> New deployment -> (gear) Web app**.
   - *Execute as:* **Me**
   - *Who has access:* **Anyone**
   - Click **Deploy** and copy the **Web app URL** (it ends with `/exec`). You need it in Steps 2 and 3.

> **Never share the Google Sheet "VVM LMS Data" with students or other teachers.** It contains the user list. All access should go through the app and website.

**Updating the backend later:** paste the new code into all four files, then **Deploy -> Manage deployments -> pencil icon -> Version: New version -> Deploy**. The URL stays the same. Run `setup` again after an update (it is safe to repeat).

---

## Step 2 - Student website on GitHub Pages - about 10 minutes

1. On GitHub create a repository, for example `school-portal` (public is fine - the site contains no secrets; the Web App URL is not secret).
2. Upload **the contents** of `2-student-website/` (not the folder itself) to the repository so that `index.html` is at the top level. Using the GitHub web page: **Add file -> Upload files**, drag the files and folders (`index.html`, `css`, `js`, `icons`, `sw.js`, `manifest.webmanifest`), and commit.
3. Open `js/config.js` in GitHub (pencil icon) and paste your Web App URL:

   ```js
   API_URL: 'https://script.google.com/macros/s/AKfy.../exec',
   ```
4. **Branch for Pages:** use the branch drop-down -> type `gh-pages` -> *Create branch*. (You can also use `main`.)
5. **Settings -> Pages -> Build and deployment -> Source: Deploy from a branch -> Branch: `gh-pages`, folder `/ (root)` -> Save.**
6. After a minute your site is live at `https://YOUR-USERNAME.github.io/school-portal/`. Open it on a phone, sign in with a test student, and in Chrome choose **Add to Home screen** to install it like an app.

**Updating the website later:** upload the changed files. If you change `js` or `css` files, also change the number in `?v=1` inside `index.html` and the `VERSION` line in `sw.js` (e.g. `v2`) so phones fetch the new files.

---

## Step 3 - Admin app (Android 10 or newer) - about 5 minutes

1. Send `LMS-Admin.apk` to the phone (WhatsApp to yourself, Drive, USB).
2. Tap it. If Android says *"For your security, your phone is not allowed to install unknown apps from this source"*, tap **Settings** and allow it for the app you opened the file from. If Play Protect warns about an unrecognised developer, choose **Install anyway** (the app is signed by you, not published on Play Store).
3. Open **LMS Admin**, paste the **Web App URL**, tap **Test and save**, then sign in as `admin` with the password from Step 1. Choose a new password (8+ characters).

You can install the same APK on every teacher's phone. Teachers sign in with their own account (admin creates it under **People -> Add -> teacher**) and get a smaller set of options.

---

## First-day checklist (in the admin app)

1. **More -> School settings:** check school name, the **classes** (e.g. `9,10`) and **sections** (e.g. `A,B,C`). Only classes listed here appear in the menus.
2. **More -> Subjects:** add subjects for each class (`Maths, Science, English` ...). They become suggestions when you add content.
3. **People -> Add -> Add many students:** paste rows copied from Excel/Sheets in the order *Name, Class, Section, Roll*. The app creates a username (class + section + roll, e.g. `10a05`) and a random first password for each, then shows a list you can **Copy / Save CSV / Share**. **The passwords are shown only once.** Students are forced to choose their own password at first login.
4. **People -> Add -> teacher / admin** for your colleagues.
5. **More -> Timetable** (optional) so students see today's periods on their home page.
6. Give students the website link and their username and password.

## Upgrading from version 1 (existing data is kept)

1. Open your Apps Script project, replace the whole of `Code.gs` with the new `backend/Code.gs`, and **Save**.
2. Select the function **`setup`** and press **Run** once. It adds the new sheets and columns (`QBank`, `Doubts`, guardian, marking scheme) and changes the class list from 6-10 to 1-10. It never deletes anything and prints the admin login only if the admin account does not exist yet.
3. **Deploy -> Manage deployments -> pencil icon -> Version: New version -> Deploy.** The Web App address stays the same.
4. Replace the student website files in your `gh-pages` branch with the new ones (or just push this repository's `gh-pages` branch). Students may need to close and reopen the site once.
5. Install the new `LMS-Admin.apk` over the old one (same signing key, so your data and sign-in stay).

## Primary compartment - what to know

- Add Primary students the same way as others (**People -> Add**): class `1` to `5`. There is an optional **Parent / guardian** name and parent phone, useful for the progress report and for the *Needs attention* list (which has a Call button).
- Young children can use the same username + password. Print or share the login list the app shows after creating students, and tell parents to help the first time. Passwords must be at least 6 characters.
- For Primary lessons use **picture links** in quizzes (any `https://` image), **videos** and short notes; subject names like *Maths, English, EVS, Art, Music* get matching icons automatically.
- To change which classes are Primary: **More -> School settings -> Primary compartment classes**.

## Everyday use

| Task | Where |
|---|---|
| Add a lesson, PDF, video link | **Content -> Lessons -> Add lesson** (upload a file or paste a YouTube/Drive link) |
| Set homework | **Content -> Homework -> New homework** (deadline + max marks) |
| Grade homework | Tap the homework -> **View submissions and grade**; students who have not submitted are listed under *Missing* |
| Make a quiz | **Content -> Quizzes -> New quiz**. Set time limit, attempts, open/close time, shuffle, answer review. Tap **Publish** when ready |
| Paste a quiz from text | In the quiz editor tap **Import from text**. Questions as `Q1. ...` with `a) b) c) d)`; answers as `1 => c` |
| See quiz results | Tap the quiz -> **View results** (export CSV available) |
| Post a notice | **Content -> Notices** (pin important ones; send to one class or all) |
| Mark attendance | **Records -> Attendance**: choose class/date, tap P / A / L, **Save** |
| Enter marks | **Records -> Marks**: exam name, subject, maximum, then marks per student |
| Attendance report | **Records -> Report** (flags students below 75%) |
| Build a quiz from the bank | **Content -> Quizzes -> New quiz -> Add from question bank** (tick questions, or *Add random*) |
| Fill the bank | **More -> Question bank -> Add / Import** (paste lines: `Question \| A \| B \| C \| D \| correct letter \| explanation`) |
| Homework with parts | In the homework editor fill *Marking scheme* (`Content, 5` per line); grading then shows one box per part |
| Reply to a student's question | **More -> Student questions** |
| See who needs help | **More -> Insights and exports -> Needs attention** (tap a name for the full report) |
| Download for Excel | **More -> Insights and exports -> Download** (student list, class report, marks, attendance) |
| Student forgot password | **People -> tap student -> Reset password** |

## Roles - who can do what (version 3)

Every staff account has exactly one of six roles. A role decides which screens appear and what can be changed. Teachers can work **only with the classes and subjects given to them**; HM / AHM only with their own compartment. The server checks this on every request, so a hidden button is never the only protection. The same table is inside the app under **More -> Roles and privileges**.

| | Super Admin | HM / AHM | Teacher Grade 1 | Teacher Grade 2 | Developer | Tester |
|---|---|---|---|---|---|---|
| **Scope** | everything | own compartment (Primary, Secondary or both) | own subjects + class-teacher class | own subjects + class-teacher class | read everything | read everything |
| Create / edit / disable / delete students | Yes | own compartment | - | - | - | - |
| Create teachers, set their grade, classes and subjects | Yes | own compartment | - | - | - | - |
| Create HM, Super Admin, Developer, Tester | Yes | - | - | - | - | - |
| Reset passwords | anyone | students + teachers of own compartment | own class students | - | - | - |
| Lessons, homework, quizzes, question bank | all | own compartment | own subjects | view only | view only | view only |
| Notices | school-wide | own compartment (school-wide if both) | own classes | - | - | - |
| Timetable and subjects | Yes | own compartment | view | view | view | view |
| Grade homework, enter marks, reply to student questions | all | own compartment | own subjects | own subjects | - | - |
| Attendance | all | own compartment | class teacher | class teacher | view | view |
| Progress reports | all | own compartment | own class | own class | view | view (no phone numbers) |
| Insights | all | own compartment | own class | - | view | view |
| CSV downloads | all | own compartment | own class | - | - | - |
| School settings, activity log | Yes | - | - | - | Yes | - |
| Raw data tools, system health, clear cache | Yes | - | - | - | Yes | - |
| Bug reports | manage | report | report | report | manage | report + follow |

**Grade 1 or Grade 2?** Give **Grade 1** to teachers who are comfortable with the system: they manage their own lessons, homework and quizzes. Give **Grade 2** to teachers who are new or unsure: they can only take attendance, enter marks, grade and reply to students, so they cannot delete or change lessons by mistake. The HM or Super Admin can switch a teacher between the grades at any time (People -> the teacher -> Change role / grade); it takes effect on their next tap.

**Class teacher and subjects.** Each teacher has two lists, set in People -> teacher -> Edit:
- *Class teacher of* - e.g. `10-A, 9`. Attendance, progress reports, student passwords and Insights for those students.
- *Subjects taught* - one per line, e.g. `10 Maths` and `9 Maths`. Lessons, homework, quizzes, marks and student questions for exactly those class + subject pairs.

A teacher with nothing assigned sees an empty app and a message asking them to contact the HM. That is deliberate: nothing is open by default.

**Developer.** Raw data (More -> Raw data) lets the developer view and correct any sheet row. Every change is written to the activity log with the old values. Passwords, usernames and roles are protected, and Super Admin / Developer rows cannot be edited there.

**Tester.** Can open every screen but cannot change anything, and student phone numbers and guardian names are hidden. Reports problems from More -> Report a problem; the developer sees them under More -> Bug reports.

---

## Upgrading from version 2 to version 3 (existing data is kept)

1. Replace `Code.gs` in Apps Script with the new one, **Save**, run **`setup`** once, then **Deploy -> Manage deployments -> pencil -> New version -> Deploy**.
2. Setup upgrades every old *Teacher* account to **Teacher (Grade 1) with access to all classes and subjects**, so nothing stops working on the first day. **Then narrow them**: People -> Staff -> each teacher -> Edit, and fill *Class teacher of* and *Subjects taught* (the HM can do this for their compartment). The old *Admin* account stays Super Admin.
3. Create the other roles from People -> Add: HM / AHM (choose the compartment), Developer, Tester.
4. Publish the new student website (`gh-pages` branch) and install the new `LMS-Admin.apk` over the old one.

## Upgrading from version 3 to version 4 - exams, AI questions, monitoring (existing data is kept)

1. In Apps Script replace `Code.gs`, and add the three new script files `Qengine`, `Exam`, `Exam2` (see Step 1). **Save**, run **`setup`** once, then **Deploy -> Manage deployments -> pencil -> New version -> Deploy**. Old quizzes keep working: they appear as normal exams. Old question-bank entries become approved bank questions.
2. Publish the new student website (`gh-pages` branch) and install the new `LMS-Admin.apk` over the old one. Students may need to refresh once (the site updates itself).
3. Nothing else changes: logins, classes, roles and marks stay as they were. Teachers get a new **monitor** permission automatically with their role (see *Roles*).

### What is new in version 4

- **Three kinds of quiz** (Content -> Quizzes): *Examination* (timed by the server, sections, question palette, mark for review, negative and part marking, shuffling, auto-save and recovery, result and answer release controls, security monitoring), *Practice* (unlimited tries, instant feedback, hints, retry wrong answers, bookmarks, progress) and *Competition* (live, you run it question by question from the **Competition console**, speed points, leaderboard and printable results).
- **Nine question types:** multiple choice, multiple answer, true/false, short answer, fill in the blanks, matching, ordering, assertion-reason, numerical. Passages / case studies and pictures attach to any question.
- **AI Question Generator** (More -> *AI question generator*, or Content -> Quizzes). A guided wizard builds a ready-to-use **prompt** from your class, chapter, source material, question counts, difficulty, marks and thinking levels. You copy it into **any** chat AI (ChatGPT, Gemini, Claude...), copy the reply, and press **Paste AI response**. The app reads JSON, JSON inside a code block, plain numbered text or CSV, then **checks every question**, shows a preview, lets you edit, reorder, reject, or mark "Teacher checked", and offers a **repair message** to send back if the AI got the format wrong. Nothing is saved until you approve it, nothing is published automatically, and questions that are not valid can never be imported by accident. AI questions are saved as **drafts**; you approve them in the *Question bank* before students can practise them. This works with no API key and no extra cost.
- **Verification labels** on every question: *Not checked*, *Teacher checked*, *Official source checked*. The app never writes "verified" by itself; the label records what **you** did.
- **Question bank:** filter by class, subject, chapter, topic, type, difficulty, status and tag; preview as a student; edit; duplicate; bulk import/export; usage history; earlier versions you can restore; a warning when a question is almost the same as an existing one. Quizzes keep their own copy of each question, so editing the bank never changes a quiz that students have already taken.
- **Monitoring (teachers/HM):** *Live monitor* (who is writing, time left, answers saved, warnings, connection), event history per student, **Security report** (CSV and a printable summary), **Mark written answers**, **Results and analysis** (averages, spread, hardest questions, question-by-question, who did not attempt), results CSV, printable reports with the school name and logo, and **Exam history** (an audit trail of who changed or published what).
- **Student site:** Exams / Practice / My progress tabs, an instructions screen, a question palette, English and Tamil interface (Tamil text was translated by the assistant: please have a Tamil teacher read it), resume after a refresh or phone call, and a certificate for competition winners.

### Optional: let the app ask an AI for you (not needed)

Copy-and-paste always works. If you also want a button that calls an AI directly, open Apps Script -> Project Settings -> **Script properties** and add, for example, `AI_OPENAI_KEY` (and optionally `AI_OPENAI_MODEL`), or `AI_GEMINI_KEY`, `AI_ANTHROPIC_KEY`, or `AI_CUSTOM_URL` + `AI_CUSTOM_KEY` for any compatible service. The key stays inside Google's server and is never sent to the phone or the website. The app limits each teacher to 12 AI requests an hour. *This direct link was tested only against a simulated AI, not a live service, so try one request yourself before relying on it.*

## Adding the school logo

Send your logo as a PNG (a transparent background is best). Put it in `tools/` and run `python3 tools/set-logo.py school-logo.png`. It creates `img/logo.png` for the website and the app (shown on the sign-in pages and the student menu), the home-screen icons and the Android launcher icons. Then rebuild the APK and publish the website. Until a logo is added, a plain book icon is shown. (This package contains no school logo file. The apps try `img/logo.png` first and then, as a convenience, a logo address found on the school's partner website. That address was **not verified**, so if the wrong image or no image appears, send the original PNG and use the command above.)

---

## Good to know (limits and honest notes)

- **Speed:** Google Apps Script takes about 1-3 seconds per request. The student site keeps your last loaded pages on the phone so they appear instantly and refresh behind the scenes.
- **Many students at once:** logins and reading pages are fast and do not queue (the server keeps a cache, so a typical page needs no spreadsheet read at all). Saving actions (homework submit, quiz start/finish) are still processed one at a time by Google; if a whole class of 40-60 finishes a quiz in the same second, the last student may wait about 20-30 seconds and the site retries automatically. For a whole-school test, stagger classes by a few minutes.
- **Size:** designed for about 100-500 students. Attendance is the biggest table (students x school days); after a few years you can make a copy of the Sheet for the new year and clear the *Attendance* sheet rows.
- **Last login time** shown to staff is exact for staff screens; it is not recorded if the server is very busy at that second (cosmetic only).
- **Google limits:** a free Google account allows roughly 20,000 script runs a day, ample for a few hundred students. A Google Workspace (school) account has higher limits.
- **Uploads:** student photos are shrunk on the phone; files up to 8 MB. Teacher uploads up to 12 MB. Files are saved in a Drive folder `VVM LMS Uploads` in your account and shared as **"anyone with the link can view"** - nobody can guess the link, but anyone *given* the link can open it.
- **Wrong passwords:** after 6 wrong attempts the username is locked for 10 minutes. Resetting the password clears the lock.
- **Exam timer:** the server decides the finish time, so closing and reopening the page does not give extra time. A submission that arrives within 3 minutes after the end (for example after a weak network) is accepted and marked "late" for you to see. Marks are always calculated on the server, never on the phone, and answers are never sent to a student's phone before you release them.
- **Exam size:** each "start exam" is processed one at a time by Google. About **40-150 students starting the same exam at the same moment** works, but the last ones may wait several seconds. For bigger groups, stagger classes by a few minutes. Auto-saving while writing is light and does not queue. Live competitions are comfortable up to roughly **60 players**.
- **What exam monitoring can and cannot do:** a website cannot see other apps, other devices, a second phone, or a person sitting next to the student. The app records things a browser *can* know (leaving the tab, leaving full screen, going offline, opening the exam on a second device, reloading) and shows them as **events, not proof**. They never change marks and never accuse anyone; the student is told clearly beforehand what is recorded. Use them to start a conversation, and combine them with seating and invigilation for important exams. Practice mode is not monitored at all.
- **Backups:** the Google Sheet holds everything. Use *File -> Make a copy* now and then (for example at the end of each term).
- **Keep safe:** `3-admin-app/source/signing/` holds the key that signs the APK. Keep it private. If you ever lose it, you can still build a new APK, but phones would need the old app uninstalled first.

## Troubleshooting

| Problem | Fix |
|---|---|
| App says *Could not connect* | The URL must be the Web App URL ending in `/exec`, and the deployment access must be **Anyone**. |
| *Backend is not set up* | Run `setup` once in the Apps Script editor. |
| Changes to the script do not show | Deploy a **New version** (Step 1, "Updating the backend"). |
| Website shows *Almost ready* | `API_URL` in `js/config.js` is empty. |
| Website shows old content after an update | Change `?v=` numbers and the `VERSION` in `sw.js`, or clear site data in Chrome. |
| Student cannot sign in | Check the username (all small letters, e.g. `10a05`); reset the password from the admin app. |
| "Server is busy" | Many people saving at once; wait a few seconds and retry. |
| Forgot admin password | In Apps Script, Run `resetAdminPassword` and read the log. |

## Rebuilding the APK (optional)

On a Linux computer: `sudo apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 default-jdk`, then in `3-admin-app/source/` run `./build.sh`. The APK is written to `dist/`. To bake your Web App URL into the app, put it in `assets/www/js/config.js` (`API_URL`) before building; then teachers do not need to paste it.

## What was tested

- **Exam engine and backend:** 91 checks of the question engine (all nine types, parsing, validation, prompt builder, AI-reply importer), 47 + 42 checks of the exam backend (server timer, shuffling, autosave, late submission, idempotent submit, sessions, security events, result release, practice, bookmarks, competition, bank, analytics, CSV, audit, AI templates, a mocked AI per provider with rate limit, and a 150-student load run), and 69 + 26 + 43 older backend and role checks.
- **Browser tests (real Chromium at phone and laptop sizes):** 30 checks of the student exam experience (all nine types, palette, result, review, reload recovery, offline, Tamil, attempt limit, practice, live competition), 49 checks of the new admin screens (AI wizard, importing a broken and then a good AI reply, repair message, question bank, live monitor, results, security report, marking, competition console, history), plus the older admin, student, role, responsive and bulk-import suites (all passing).
- **APK:** builds, is signed (v3), declares Android 10+ (`minSdk 29`).

**Not done (please be aware):** I could not run the APK on a real phone or the script on real Google servers from here, and the optional direct-AI button was tested only with a simulated AI. The school logo address is unverified (see *Adding the school logo*). The Tamil interface text needs a teacher's review. Please do a 15-minute trial first: set up, create 2 test students, make a short exam with the AI generator, take it from a phone, and look at the live monitor and results, before announcing it to the class.
