# Deploy: headset-inventory.pages.dev

Kailangan: Node.js at Cloudflare account na may access sa Pages project na `headset-inventory` at sa D1 database na `inventory`.
Account ID: d31071ff5b56f7d9a900d3b40547107a
D1 database ID: 99ffc45a-e238-4140-8ad0-3027a596e813 (nasa wrangler.jsonc na)

Patakbuhin sa loob ng folder na ito:

1. Mag-login sa Cloudflare
   npx wrangler@latest login

2. Backup muna ng lumang data
   npx wrangler@latest d1 execute inventory --remote --command "SELECT 1"
   npx wrangler@latest d1 export inventory --remote --output backup-before-upgrade.sql

3. I-apply ang bagong table (kinokopya nito ang lumang headset records, hindi binubura)
   Kung bago pa lang ang database, patakbuhin muna ang 0001 at 0002:
   npx wrangler@latest d1 execute inventory --remote --file=migrations/0001_create_headsets.sql
   npx wrangler@latest d1 execute inventory --remote --file=migrations/0002_create_viewer_users.sql
   Pagkatapos (para sa lahat):
   npx wrangler@latest d1 execute inventory --remote --file=migrations/0003_portal_upgrade.sql

4. Ilagay ang administrator password (kung wala pa). Ito ang password ng user na "administrator".
   npx wrangler@latest pages secret put ADMIN_PASSWORD --project-name headset-inventory

5. I-deploy
   npx wrangler@latest pages deploy public --project-name headset-inventory --branch main

Pagkatapos: buksan ang https://headset-inventory.pages.dev at mag-login bilang "administrator".

Mga tala
- Ang lumang Flutter app ay mapapalitan ng bagong portal. Ang lumang public API ay hindi na gagana, kailangan na ng login.
- Ang viewer accounts na nasa D1 na ay gagana pa rin ang password nila.
- Ang 0003 ay isang beses lang patakbuhin. Kung na-run na, huwag ulitin.
- Optional: maglagay ng SESSION_SECRET (random na mahabang text) bilang secret. Kung wala, ang ADMIN_PASSWORD ang ginagamit para pirmahan ang login session.
- Naka-logout ang lahat ng session pagkatapos ng 8 oras. Pagkatapos ng 10 maling login sa isang IP, 10 minutong pahinga.
