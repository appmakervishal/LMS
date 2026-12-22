# School LMS - Setup Guide

A complete learning management system for your secondary classes.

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

There are no groups or labels for students anywhere: every lesson, quiz and result is plain and the same for everyone in the class.

---

## Step 1 - Backend (Google Apps Script) - about 10 minutes

1. Open <https://script.google.com> while signed in to the Google account that should **own** the school data, and click **New project**. Name it `School LMS`.
2. Delete the sample code. Open `1-backend/Code.gs` from this package, copy everything, and paste it into the editor. Save.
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

**Updating the backend later:** paste the new code, then **Deploy -> Manage deployments -> pencil icon -> Version: New version -> Deploy**. The URL stays the same. Run `setup` again after an update (it is safe to repeat).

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
| Student forgot password | **People -> tap student -> Reset password** |

## Who can do what

| | Student | Teacher | Admin |
|---|---|---|---|
| See own class lessons, homework, quizzes, results | Yes | - | - |
| Submit homework, take quizzes | Yes | - | - |
| Create lessons, homework, quizzes, notices | - | Yes | Yes |
| Grade, mark attendance, enter marks | - | Yes | Yes |
| View students list and profiles | - | Yes | Yes |
| Create/disable/delete users, reset passwords | - | - | Yes |
| Subjects, school settings, activity log | - | - | Yes |

---

## Good to know (limits and honest notes)

- **Speed:** Google Apps Script takes about 1-3 seconds per request. The student site keeps your last loaded pages on the phone so they appear instantly and refresh behind the scenes.
- **Many students at once:** logins are never blocked. Saving actions (homework submit, quiz start/finish) are processed one at a time by Google; if an entire class of 40 finishes a quiz in the same second, the last student may wait up to a minute. The site retries automatically. For big simultaneous tests, ask students to start a few minutes apart or use a longer opening window.
- **Google limits:** a free Google account allows roughly 20,000 script runs a day, ample for a few hundred students. A Google Workspace (school) account has higher limits.
- **Uploads:** student photos are shrunk on the phone; files up to 8 MB. Teacher uploads up to 12 MB. Files are saved in a Drive folder `VVM LMS Uploads` in your account and shared as **"anyone with the link can view"** - nobody can guess the link, but anyone *given* the link can open it.
- **Wrong passwords:** after 6 wrong attempts the username is locked for 10 minutes. Resetting the password clears the lock.
- **Quiz timer:** it runs from the moment the quiz is started (checked by the server, so closing and reopening the page does not reset it). Answers are marked on the server, never on the phone.
- **Security level:** suitable for classroom practice and homework. It is not designed as a locked-down exam system (students could still look things up on another device).
- **Backups:** the Google Sheet holds everything. Use *File -> Make a copy* now and then (for example at the end of each term).
- **Keep safe:** `admin-app/signing/` (created by build.sh, never committed) holds the key that signs the APK. Keep it private. If you ever lose it, you can still build a new APK, but phones would need the old app uninstalled first.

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

All three parts were tested before delivery:

- **Backend:** 69 automated checks run against the real script code with a stand-in for Google Sheets/Drive - logins, locking, roles, grading, quiz marking, attendance, marks, uploads, password rules.
- **Student website and admin interface:** about 60 checks in a real browser at phone size, including a simulated Android bridge.
- **APK:** builds, is signed (v3), declares Android 10+ (`minSdk 29`).

**Not yet done:** I could not run the APK on a real phone or the script on real Google servers from here. Please do a 10-minute trial first: set up, create 2 test students, make one homework and one quiz, and try them from a phone before announcing it to the class.
