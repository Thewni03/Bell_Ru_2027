# Bell-Ru 2027

## Deploy on Vercel (its free Hobby plan is for non-commercial use; a business needs Pro)
1. MongoDB Atlas (mongodb.com/atlas): create a free cluster and a database user. Under Network Access allow 0.0.0.0/0 (needed because Vercel/Netlify addresses change, so use a strong database password). Copy the connection string and add /bellru before the "?".
2. GitHub: create a PRIVATE repository, then upload the unzipped contents (package.json must be at the top level). Never upload a .env file.
3. vercel.com: sign in with GitHub, Add New > Project, Import the repository. Framework preset: Vite.
4. Add environment variables: MONGODB_URI, ADMIN_USER, ADMIN_PASS, STAFF_USER, STAFF_PASS, JWT_SECRET (see .env.example).
5. Deploy. Open the link on your phone, then use "Add to Home screen".

## Netlify (suggested for the guest house)
Add new site > Import an existing project > GitHub > choose the repository. netlify.toml sets the build. Add the same variables, then deploy.
(You connect the repository; pasting a link is not enough for a private one.)

## Run on your computer (Node 20+)
Copy .env.example to .env and fill it in. `npm install`, then `npm run server` and, in a second terminal, `npm run dev`.

## Notes
- Income counts on the day a booking is marked Paid. Laundry bills count as expenses on their bill date.
- Admin can change rooms. Staff can edit and delete other records.


GIT_AUTHOR_DATE="2026-11-07 10:00:00" GIT_COMMITTER_DATE="2026-11-07 11:00:00" git commit -m "add deployment guide"

git checkout feat/ui_Changes_finalTouch
git push origin -u feat/ui_Changes_finalTouch
git checkout main
git pull origin main
git merge feat/ui_Changes_finalTouch
git push origin main


developer

feat: add Bell-Ru 2027 management system
feat: add room cube selection with room count
feat: add laundry bills and expense tracking
feat: add PDF, Excel and Word report downloads
fix: enable automatic JSX runtime in Vite config
docs: add deployment guide