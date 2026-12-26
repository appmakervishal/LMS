# School LMS

Learning management system for a school's Primary (1-5) and Secondary (6-10) classes - version 4.0 - six staff roles (Super Admin, HM / AHM, Teacher Grade 1, Teacher Grade 2, Developer, Tester) with class/subject-level privileges, and an examination platform.

Version 4 adds Examination / Practice / Competition quizzes (nine question types, server-timed exams, autosave and recovery, live monitoring with honest security records, results analytics), an AI Question Generator that works by copy and paste with any chat AI (strict JSON, validation, repair prompt, teacher approval, nothing auto-published), a question bank with versions, and English/Tamil student screens.

Highlights: Junior look for Primary, question bank, shuffled quizzes, rubric grading, Ask a teacher, printable progress reports, insights + CSV exports, laptop layout, server-side caching for 100-500 students.

| Folder | What | Where it runs |
|---|---|---|
| `backend/` | Google Apps Script API + Google Sheet database (paste all four `.gs` files: `Code`, `Qengine`, `Exam`, `Exam2`) | Your Google account |
| `student-site/` | Student website (installable web app) | GitHub Pages (`gh-pages` branch) |
| `admin-app/` | Android admin/teacher app (Android 10+) | `admin-app/LMS-Admin.apk` |
| `shared/` | `core.js` + `base.css` copied into both front ends | - |
| `tools/` | Local test mock of Google services + automated tests | dev only |

Start with **[docs/SETUP-GUIDE.md](docs/SETUP-GUIDE.md)**.

The `gh-pages` branch contains only the contents of `student-site/` (set your Web App URL in `js/config.js`).
The APK signing key is deliberately **not** in this repository.

Tests: `node tools/test-engine.js`, `test-backend.js`, `test-v2.js`, `test-roles.js`, `test-exam.js`, `test-exam2.js`; browser tests are the `tools/test_*.py` files (Playwright, run against `tools/dev-server.js`). `shared/qengine.js`, `qparse.js` and `qprompt.js` are the question engine; `tools/build-shared.sh` regenerates `backend/Qengine.gs` and the copies used by the apps.
