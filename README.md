# School LMS

Learning management system for a school's Primary (1-5) and Secondary (6-10) classes - version 3.0 - six staff roles (Super Admin, HM / AHM, Teacher Grade 1, Teacher Grade 2, Developer, Tester) with class/subject-level privileges.

Highlights: Junior look for Primary, question bank, shuffled quizzes, rubric grading, Ask a teacher, printable progress reports, insights + CSV exports, laptop layout, server-side caching for 100-500 students.

| Folder | What | Where it runs |
|---|---|---|
| `backend/` | Google Apps Script API + Google Sheet database | Your Google account |
| `student-site/` | Student website (installable web app) | GitHub Pages (`gh-pages` branch) |
| `admin-app/` | Android admin/teacher app (Android 10+) | `admin-app/LMS-Admin.apk` |
| `shared/` | `core.js` + `base.css` copied into both front ends | - |
| `tools/` | Local test mock of Google services + automated tests | dev only |

Start with **[docs/SETUP-GUIDE.md](docs/SETUP-GUIDE.md)**.

The `gh-pages` branch contains only the contents of `student-site/` (set your Web App URL in `js/config.js`).
The APK signing key is deliberately **not** in this repository.
