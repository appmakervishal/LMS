# School LMS

Learning management system for a school's secondary classes.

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
