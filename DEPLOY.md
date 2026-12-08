# Deploying Trevea to https://threvea.com

Release bundles in `release/` are local build outputs and are intentionally not committed: a server bundle can contain production environment values. Build a fresh bundle locally with `npm run build:release` when needed.

The source repository is suitable for GitHub-based deployments and rebuilding on your host.

> Trevea is a full Node.js app (login, database, APIs, background 3D worker).
> It **cannot** run on plain "static HTML" shared hosting. You need Node.js **20.9 or newer**.

---

## Step 0: Do these first, whatever host you choose

### a) Supabase: allow your new domain
Supabase Dashboard → **Authentication → URL Configuration**
- **Site URL:** `https://threvea.com`
- **Redirect URLs:** add `https://threvea.com/**` and `https://www.threvea.com/**`

### b) DNS for threvea.com (at your domain registrar)
| Host | Type | Value |
|---|---|---|
| `@` | A | your server IP *(Vercel: `76.76.21.21`)* |
| `www` | CNAME | `threvea.com` *(Vercel: `cname.vercel-dns.com`)* |

DNS changes can take anywhere from a few minutes to a few hours.

---

## Option A: Hostinger from an uploaded ZIP

1. Upload and extract `trevea-hostinger-source.zip` into a Hostinger Node.js application root.
2. Select Node.js 20.9 or newer. Install with `npm ci`, build with `npm run build:release`, and start with `npm run start:prod` (or set the startup file to `.next/standalone/server.js`).
3. This app has server-rendered pages and API routes. Do **not** deploy it in static/publish mode with output directory `.next`; Hostinger must run the Node.js server.
4. Add the environment variables below in Hostinger before the first build. Use your actual values; do not put real `.env` files in the source ZIP.
5. After the app is live, set `APP_URL` and `NEXT_PUBLIC_APP_URL` to `https://threvea.com`, then rebuild/redeploy so generated storefront snippets use the correct URL.
6. Add a Hostinger cron job to call `https://threvea.com/api/worker?secret=YOUR_WORKER_SECRET` once per minute. Keep the secret private.

Required environment variables:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role secret; never expose it publicly |
| `TRIPO_API_KEY` | Tripo API key |
| `APP_URL` | Public HTTPS URL of this app |
| `NEXT_PUBLIC_APP_URL` | Same public HTTPS URL; available to browser/build output |
| `WORKER_SECRET` | A long, random secret used by the worker cron URL |

`CRON_SECRET` is optional and is only needed if the host sends the worker secret as a bearer token. Do not set `NODE_ENV`, `PORT`, or `HOSTNAME` unless Hostinger requires them; the platform normally manages these.

> The Supabase `NEXT_PUBLIC_*` values are intentionally public, but the service-role key, Tripo key, and worker secret must remain server-side. Never commit real `.env*` files or generated release bundles.

## Option B: VPS (Ubuntu), most control

```bash
# 1. Install Node 20 + PM2 + Nginx (once)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs nginx unzip
sudo npm i -g pm2

# 2. Run `npm ci && npm run build:release` in a clone, then upload the
#    contents of .next/standalone to /var/www/trevea (e.g. with scp or SFTP).
sudo mkdir -p /var/www/trevea && cd /var/www/trevea
# Add your production environment variables here or in the process manager.

# 3. Start the website + background worker, and keep them running after reboots
pm2 start ecosystem.config.cjs
pm2 save && pm2 startup     # run the command it prints
```

**Nginx** (`/etc/nginx/sites-available/trevea`):
```nginx
server {
  listen 80;
  server_name threvea.com www.threvea.com;
  client_max_body_size 50m;          # product photo uploads

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 120s;
  }
}
```
```bash
sudo ln -s /etc/nginx/sites-available/trevea /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
# Free HTTPS certificate (auto-renews)
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d threvea.com -d www.threvea.com --redirect
```
Done: open https://threvea.com.
Useful commands: `pm2 logs`, `pm2 restart all`, `pm2 status`.

---

## Option C: cPanel / Namecheap ("Setup Node.js App")

1. Run `npm ci && npm run build:release` in a clone, then upload the contents of `.next/standalone` to e.g. `~/trevea` with **File Manager**.
2. **Setup Node.js App → Create Application**
   - Node.js version: **20.9+**
   - Application mode: **Production**
   - Application root: `trevea`
   - Application URL: `threvea.com`
   - Application startup file: `server.js`
3. Click **Create**, then **Start/Restart**. Do **not** click "Run NPM Install": everything is already bundled.
4. Add the required environment variables from Option A in the hosting panel. The standalone folder does not include your private environment files.
5. **Background worker** (moves 3D jobs through the queue). Go to **Cron Jobs** and add one that runs **every minute**:
   ```
   curl -s "https://threvea.com/api/worker?secret=YOUR_WORKER_SECRET" > /dev/null
   ```
   `YOUR_WORKER_SECRET` is the `WORKER_SECRET` line inside `.env.production`.
6. Turn on **SSL** for threvea.com in cPanel (AutoSSL / Let's Encrypt).

> If your host shows an "Environment variables" screen, you can paste the values from
> `.env.production` there instead of keeping the file.

---

## Option D: Vercel (easiest, free tier available)

1. On vercel.com, click **Add New → Project → Import** the GitHub repository. Vercel detects Next.js automatically.
2. **Settings → Environment Variables**: add the variables listed in Option A using your production values.
3. **Deploy**, then **Settings → Domains → add `threvea.com`** and follow the DNS instructions shown.
4. **Background worker:** Vercel can't keep a process running. Create a free job at
   [cron-job.org](https://cron-job.org) that calls this URL every minute:
   `https://threvea.com/api/worker?secret=YOUR_WORKER_SECRET`
   *(On Vercel Pro you can use Vercel Cron instead: set `CRON_SECRET` and point a cron at `/api/worker`.)*

---

## After going live: checklist

- [ ] https://threvea.com loads and shows **Trevea**
- [ ] Sign up / log in works (if not, re-check Step 0a)
- [ ] Add your store, then generate a 3D model. It should move from *Queued* to *Processing* to *Ready*
- [ ] **1-Click Deploy** shows the tag `https://threvea.com/sdk/trevea.js?store=…`
- [ ] Paste that tag into your store (for your React store: `index.html`, before `</body>`), redeploy it, then click **Verify Live**
- [ ] https://threvea.com/robots.txt and https://threvea.com/sitemap.xml respond

## Rebuilding after code changes
```bash
npm ci
npm run build:release     # builds .next/standalone + worker.js, ready to zip
```
Then upload the new `.next/standalone` contents. Keep production environment values in your host's environment-variable settings or private server-side `.env.production` file.
