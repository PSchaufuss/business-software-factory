# BSF client portal

This Laravel 13 application is the product case for the Business Software Factory exam. Its inquiry flow has three pages: fixed choices, up to five rule-selected clarification questions, and contact details with an answer review. The owner-only view shows the original answers. The questions are not AI-generated yet; estimates, offers, and actual hosting/payment services are also not implemented.

From the repository root, follow `docs/setup/local-setup.md` to start the local PostgreSQL and PHP containers, run migrations, and test the app. The root `AGENTS.md` and `docs/architecture/factory.md` define project boundaries.

After starting the containers, run `docker compose run --rm app php artisan migrate --force`. Create the first local owner account with `docker compose run --rm app php artisan bsf:create-owner`; the command prompts for name, email, and a password without putting the password in shell history. The customer form is at `http://127.0.0.1:8000/`. The private review area is at `http://127.0.0.1:8000/owner/login`.

Use only fictional businesses and synthetic submissions in this local prototype. The owner can delete each saved inquiry from its detail page; remove demonstration records after testing. No automatic retention period is configured. Define a privacy notice, access rules, and a retention period before accepting real customer information. The confirmation text simulates a five-business-day response; no message or offer is sent automatically.

## Inspect the local database

PostgreSQL runs in the BSF Docker Compose project, and records are stored in its `bsf_bsf_postgres_data` volume, not in the Laravel source directory. From the repository root:

```powershell
docker compose exec -T postgres psql -U bsf -d bsf -c "SELECT id, business_name, created_at FROM inquiries ORDER BY id DESC LIMIT 10;"
```

For a graphical database client, use host `127.0.0.1`, port `55440`, database `bsf`, user `bsf`, and the local `BSF_DB_PASSWORD` from the root `.env` file. Do not copy that password into the repository, screenshots, or issue comments. The owner review page is the intended product view; SQL access is useful for demonstrating where the data is stored.

Laravel tests use an in-memory SQLite database even when Docker supplies PostgreSQL environment variables. Keep the isolation assertion in the test suite. Do not run older commits' tests against the local PostgreSQL database.
