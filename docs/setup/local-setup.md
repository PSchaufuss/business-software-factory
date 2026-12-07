# Local setup

## Observed environment (4 December 2026)

- Windows repository root: `C:\Dev\AI\business-software-factory`.
- Herd files, including PHP 8.5 and Composer, exist under `C:\Users\schau\.config\herd\bin`, but PHP execution did not complete in the Codex shell; `fileinfo` was blocked by application control. Runtime compatibility remains unverified.
- The shell's `python` and `python3` are non-working WindowsApps aliases. `uv` is installed.
- Docker Desktop had an existing `n8n` container (version 2.36.8) using volume `n8n_data` at container path `/home/node/.n8n`, with host port 5678. Its port was bound to all host interfaces at that time. This container is not managed by the BSF Compose file.
- The BSF Compose project runs PostgreSQL 18.6 and a PHP 8.5 development container with `pdo_pgsql`, both bound to `127.0.0.1`. Laravel 13.45, Livewire 4, Tailwind 4, and PHPUnit are installed in the case application. Standard migrations were run on the BSF PostgreSQL database.
- Codex CLI reports ChatGPT login. This does not establish that headless container execution works.

## n8n status (7 December 2026)

- The running `n8n` container uses the same image ID and `n8n_data` volume as the original. It is attached to both original networks, `bridge` and `n8n-ai-net`.
- Port 5678 is bound to `127.0.0.1` only. Its restart policy is `unless-stopped`. Docker Desktop's **Start Docker Desktop when you sign in to your computer** setting is enabled. Thus n8n should start after Windows sign-in and Docker Desktop startup, unless the container was manually stopped. A reboot was not performed to test this.
- The stopped original container is retained as `n8n-pre-localhost-20261207` for rollback. Its old port mapping is not active while stopped. Do not start it alongside the replacement because both use port 5678 and the same data volume.
- A cold copy of the `n8n_data` volume is retained as `n8n_data_backup_20261207_bsf`; its SQLite database and config were compared with the stopped source. It contains n8n credentials and other private data, so keep it local and restrict access.
- `http://127.0.0.1:5678/healthz` and the n8n root page returned HTTP 200 after replacement. The owner should check login, existing workflows, and credentials in the UI before removing the rollback container or backup volume.

## Local commands

1. Copy the root `.env.example` to `.env` and set a random local `BSF_DB_PASSWORD` if the ignored `.env` is absent.
2. Copy `applications/client-portal/.env.example` to `.env` in that directory, set the same password, and run `php artisan key:generate` if the ignored app `.env` is absent.
3. Run `docker compose up -d --build postgres app` from the repository root. The app is at `http://127.0.0.1:8000`; PostgreSQL is at `127.0.0.1:55440`.
4. Run `docker compose run --rm app php artisan migrate --force` and `docker compose run --rm app php artisan test --compact`.
5. In `applications/client-portal`, run `npm ci` and `npm run build` for frontend assets.
6. Run `docker compose stop` to stop only the BSF app and database. The separate n8n container is not affected.

## Remaining checks

1. Run Herd PHP and Composer in a normal user terminal; verify `fileinfo`, `pdo_pgsql`, `mbstring`, `openssl`, and `zip`.
2. Verify n8n login, existing workflows, and credentials in the local browser after the container replacement. Back up `n8n_data` before any later image upgrade or database migration.
3. Install or select a working Python runtime for the later runner. Pin the version when it is implemented.
4. Verify Herd PHP and serve the app with Herd if that workflow is desired. The Docker app is functional independently of Herd.

Do not create a second n8n instance or expose port 5678 to the internet. Existing n8n workflow credentials and data are outside Git; exported JSON is the version-controlled review artifact.
