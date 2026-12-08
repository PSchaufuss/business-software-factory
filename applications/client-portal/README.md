# BSF client portal

This Laravel 13 application is the product case for the Business Software Factory exam. It includes a first, fixed inquiry form and an owner-only review view. AI-generated follow-up questions, estimates, offers, and actual hosting/payment services are not implemented yet.

From the repository root, follow `docs/setup/local-setup.md` to start the local PostgreSQL and PHP containers, run migrations, and test the app. The root `AGENTS.md` and `docs/architecture/factory.md` define project boundaries.

After starting the containers, run `docker compose run --rm app php artisan migrate --force`. Create the first local owner account with `docker compose run --rm app php artisan bsf:create-owner`; the command prompts for name, email, and a password without putting the password in shell history. The customer form is at `http://127.0.0.1:8000/`. The private review area is at `http://127.0.0.1:8000/owner/login`.

Use only fictional businesses and synthetic submissions in this local prototype. The owner can delete each saved inquiry from its detail page; remove demonstration records after testing. No automatic retention period is configured. Define a privacy notice, access rules, and a retention period before accepting real customer information. The submission page makes no live promise to send an offer or message.
