# Local setup

## Observed environment (4 December 2026)

- Windows repository root: `C:\Dev\AI\business-software-factory`.
- Herd files, including PHP 8.5 and Composer, exist under `C:\Users\schau\.config\herd\bin`, but PHP execution did not complete in the Codex shell; `fileinfo` was blocked by application control. Runtime compatibility remains unverified.
- The shell's `python` and `python3` are non-working WindowsApps aliases. `uv` is installed.
- Docker Desktop has an existing `n8n` container (version 2.36.8) using volume `n8n_data` at container path `/home/node/.n8n`, with host port 5678. It was started and `http://localhost:5678/healthz` returned HTTP 200, then stopped again because of the port-binding concern below. Preserve the container and volume. Do not recreate it from a new Compose project without a backup and migration plan. This container is not managed by the BSF Compose file.
- The existing n8n port binding currently uses Docker's empty host IP (all host interfaces). Whether this instance is dedicated to BSF and whether its exposure should be narrowed need owner confirmation before recreating it.
- The BSF Compose project runs PostgreSQL 18.6 and a PHP 8.5 development container with `pdo_pgsql`, both bound to `127.0.0.1`. Laravel 13.45, Livewire 4, Tailwind 4, and PHPUnit are installed in the case application. Standard migrations were run on the BSF PostgreSQL database.
- Codex CLI reports ChatGPT login. This does not establish that headless container execution works.

## Local commands

1. Copy the root `.env.example` to `.env` and set a random local `BSF_DB_PASSWORD` if the ignored `.env` is absent.
2. Copy `applications/client-portal/.env.example` to `.env` in that directory, set the same password, and run `php artisan key:generate` if the ignored app `.env` is absent.
3. Run `docker compose up -d --build postgres app` from the repository root. The app is at `http://127.0.0.1:8000`; PostgreSQL is at `127.0.0.1:55440`.
4. Run `docker compose run --rm app php artisan migrate --force` and `docker compose run --rm app php artisan test --compact`.
5. In `applications/client-portal`, run `npm ci` and `npm run build` for frontend assets.
6. Run `docker compose stop` to stop only the BSF app and database. The separate n8n container is not affected.

## Remaining checks

1. Run Herd PHP and Composer in a normal user terminal; verify `fileinfo`, `pdo_pgsql`, `mbstring`, `openssl`, and `zip`.
2. Verify n8n login in the local browser. Back up `n8n_data` before any image upgrade or database migration.
3. Install or select a working Python runtime for the later runner. Pin the version when it is implemented.
4. Verify Herd PHP and serve the app with Herd if that workflow is desired. The Docker app is functional independently of Herd.

Do not create a second n8n instance or expose port 5678 to the internet. Existing n8n workflow credentials and data are outside Git; exported JSON is the version-controlled review artifact.
