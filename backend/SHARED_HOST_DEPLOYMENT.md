# Shared Hosting Backend Deployment

## 1. Create the cPanel Node.js application

In cPanel **Setup Node.js App**:

- Application mode: `Production`
- Application root: use the value set in repository variable `BACKEND_APP_ROOT`
- Startup file: `app.js`
- Node.js version: `20` or later

The default application root is:

```text
/home/sagaramo/pos-backend-build
```

Create this app before the first GitHub deployment.

## 2. Configure the cPanel environment

Place the backend environment file at:

```text
<BACKEND_APP_ROOT>/.env
```

Required values:

```env
NODE_ENV=production
PORT=5000
DATABASE_URL=mysql://USER:PASSWORD@HOST:3306/DATABASE
JWT_SECRET=replace-with-long-random-secret
JWT_REFRESH_SECRET=replace-with-long-random-secret
JWT_EXPIRES_IN=7d
JWT_REFRESH_EXPIRES_IN=30d
CORS_ORIGIN=https://your-frontend-domain
CASH_DRAWER_PORT=
```

For Hostinger/cPanel MariaDB, use the exact database host, database name, and user shown in cPanel. The database host is commonly `localhost`.

Do not commit `.env`.

## 3. Configure GitHub repository secrets

Required secrets:

- `DEPLOY_SSH_PASSWORD`
- `DEPLOY_SSH_KNOWN_HOSTS`
- `PRODUCTION_DATABASE_URL` - production MariaDB URL used by GitHub Actions for `prisma migrate deploy`, for example `mysql://user:password@host:3306/database`

The SSH host currently used is:

```text
sg4.hglk.link:26742
```

Optional repository variable:

- `BACKEND_APP_ROOT=/home/sagaramo/pos-backend-build`

## 4. Deploy

Run **Build and deploy backend** from GitHub Actions.

The workflow:

1. Builds the TypeScript backend and generated Prisma client on GitHub Ubuntu runners.
2. Packages Prisma migrations and the compiled `dist` directory.
3. Preserves `<BACKEND_APP_ROOT>/.env`.
4. Bundles Ubuntu-built `node_modules` with the release; cPanel does not run `npm ci` or native builds.
5. Runs `npx prisma generate` in GitHub Actions.
6. Runs `npx prisma migrate deploy` in GitHub Actions using `PRODUCTION_DATABASE_URL`.
7. Activates `pos-backend-current` only after migration succeeds.
8. Updates `app.js` to start the active release.
9. Touches cPanel restart markers.

## 5. Manual migration commands

On local Windows:

```powershell
cd backend
.\deploy-migrate.ps1
```

Check migration status:

```powershell
cd backend
.\deploy-migrate.ps1 -StatusOnly
```

On shared hosting:

```sh
cd /home/sagaramo/pos-backend-current
npx prisma migrate status
npx prisma migrate deploy
npx prisma generate
```

Never run `prisma migrate dev` or `prisma migrate reset` on production.
