# Pushing this module to the team's GitHub repository

Use a **branch + pull request** so your teammates' work on `main` is never overwritten.

```bash
# 1. Get the team repo (skip if you already cloned it)
git clone https://github.com/<team-org>/Cloud-Based-Disaster-Recovery-System.git
cd Cloud-Based-Disaster-Recovery-System

# 2. Make sure you have the latest work of your teammates
git checkout main
git pull origin main

# 3. Create your own branch
git checkout -b feature/file-upload-cloud-storage

# 4. Copy the module files into the repo folder (see the list in docs/FILE_MODULE.md section 3):
#    new:     backend/  tests/  docs/  files.html files.js files.css files-utils.js files-widget.js
#             package.json package-lock.json .env.example .gitignore
#    changed: dashboard.html  -> only ADD the two <script> lines before </body>
#    README.md: append the short "File Upload & Cloud Storage" section (see README_ADDITION.md)
#    If main already has a package.json / .gitignore / dashboard.html, MERGE by hand - do not overwrite.

# 5. Install and test BEFORE committing
npm install
npm test

# 6. Check what you are about to commit (.env must NOT appear!)
git status
git diff dashboard.html          # should show only the 2 added lines

# 7. Commit and push
git add backend tests docs files.html files.js files.css files-utils.js files-widget.js package.json package-lock.json .env.example .gitignore dashboard.html README.md
git commit -m "Add File Upload & Cloud Storage module (Google Drive), tests and documentation"
git push -u origin feature/file-upload-cloud-storage

# 8. On GitHub: "Compare & pull request" -> ask a teammate to review -> Merge.
```

### If `git pull` / merge shows conflicts
Most likely in `dashboard.html`, `package.json` or `README.md`. Open the file, keep **both** sides (your teammate's lines and your added lines), remove the `<<<<<<<`, `=======`, `>>>>>>>` markers, then `git add <file>` and `git commit`.
If a teammate also made a `package.json`: merge the `dependencies` and `scripts` blocks; the module needs `express`, `multer`, `googleapis`, `dotenv` (and `jest`, `supertest` for tests).

### Secrets
Never commit `.env`. Check with `git status` that it is not listed. If you ever pushed a secret by mistake, remove the app at https://myaccount.google.com/permissions and create a new client secret - deleting the commit is not enough.

### Authors / branches tips
* Small, frequent commits are easier to review than one huge one.
* After the PR is merged: `git checkout main && git pull`.
