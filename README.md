# Reyhm Quotation (Android web app)

Fill in a form, preview, choose whether to add the manager's signature, and get a one-page A4 PDF.

## Stack
Plain HTML/CSS/JavaScript, installed to the home screen (PWA). No packages and no build step.
Shared records: one Supabase (PostgreSQL) function. Fonts: TeX Gyre Adventor, converted and renamed
(see `app/fonts/LICENSE-fonts.txt`).

## Folders
    app/        the website to upload (only this folder)
      js/       model (totals, checks), layout (page design), pdf, render, store, sync, crypto, screens
    supabase/   setup.sql, run once
    tests/      automated tests (Linux)
    tools/      rebuilds fonts and images

## 1. Put the app online
1. Open https://app.netlify.com/drop and sign in (free account).
2. Unzip this package and drag the **app** folder onto the page.
3. Open the `netlify.app` address on a phone. If it asks visitors to log in, make the site public in Netlify.

Do this BEFORE adding data on phones, and keep the same address: data is stored per address.

## 2. Install on each Android phone
Open the address in Chrome → menu (⋮) → **Add to Home screen** / **Install app**.

## 3. Share quotations between phones
1. Create a free project at https://supabase.com (Singapore region is closest).
2. SQL Editor → paste all of `supabase/setup.sql` → Run.
3. In a new query, run this with your own long phrase (12+ characters):

       insert into public.app_secret values (1, extensions.crypt('YOUR-LONG-TEAM-CODE', extensions.gen_salt('bf', 10)))
         on conflict (id) do update set code_hash = excluded.code_hash;

4. Copy the Project URL and the **anon / publishable** key (never the secret or service_role key).
5. On each phone: Settings → Team sharing → enter URL, key and team code → Save and sync now.

Optional: put the URL and key in `app/config.js` before uploading, so phones only need the code.
If someone leaves the team, run step 3 again with a new code and enter it on the other phones.

## 4. First-time settings
- Settings → Signature: pick the JPG/PNG and set a PIN. Only on phones allowed to sign.
- Settings → Company: warranty, contacts, logo, colors, VAT rate, quotation numbers (off by default).
- Settings → Templates: review Cleaning and Repair; their wording is a starting draft.

## How it behaves
- Works offline after the first visit; syncs when the app is opened with internet or after saving.
- Saving an opened quotation updates it. Use **Duplicate** for a new one (today's date, latest wording).
- A saved quotation keeps the template and warranty wording it was made with.
- If two phones edit the same quotation, both versions are kept ("(my copy)").
- If two phones edit the same settings or template, the first one to sync wins.
- Always one page: long content is shrunk. About 20 one-line items stay at 86% size or more.

## Updating the app
Edit files, change `VERSION` in `app/sw.js` (v1 → v2), upload the `app` folder again, then close and
reopen the app twice on each phone.

## Security and limits
- The signature stays on the phone, encrypted with the PIN. A short PIN will not stop someone who
  copies the phone's data. Lock the phones.
- No user logins: anyone with the team code can read, change and delete all shared records, and
  there is no record of who did it.
- The website is public but contains only the app, logo and company details. No client data, no signature.
- Free Supabase projects are paused after 7 days of low activity (resume in the dashboard).
  https://supabase.com/docs/guides/platform/free-project-pausing
- There is no backup/export in the app. Keep copies of sent PDFs.

## Troubleshooting
- "Wrong team code": re-enter it; check step 3 was run.
- "Not synced": check internet, URL, key, and whether the Supabase project is paused.
- Forgot PIN: Settings → Signature → Remove, then add again.
- No Share button: use Download, then share from the Files app.

## Tests
`bash tests/run.sh SIGNATURE_IMAGE OUTPUT_FOLDER` (Linux, PostgreSQL 16, Node, Python Playwright).
