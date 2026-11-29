# Deploying CPU Thermal Lab on Render (free)

This project is a Flask app, so it needs a Python host. Render's free web
service plan provides a stable public URL and deploys directly from GitHub.

Everything that can be prepared without your account is already in this folder:

| File | Purpose |
| --- | --- |
| `requirements.txt` | Flask 3.1.3 + Gunicorn 23.0.0 (production server) |
| `render.yaml` | Render Blueprint: free Python web service, build/start commands, health check |
| `Procfile` | Fallback start command for Render or another host |
| `.python-version` | Pins Render to Python 3.12 |
| `.gitignore` | Keeps `.venv`, `.run`, caches and the local tunnel out of Git |

The start command is:

```bash
gunicorn app:app --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 60
```

Render supplies `$PORT` automatically; the app must not hard-code it.

---

## 1. Create a GitHub repository

1. Sign up or log in at <https://github.com>.
2. Click **New repository**.
3. Name it `cpu-thermal-lab` (or any name you like).
4. Choose **Private** or **Public** — either works with Render.
5. Do **not** add a README, .gitignore or licence (this folder already has
   files).
6. Click **Create repository**.

## 2. Push this folder to GitHub

A local Git repository has already been initialised and committed for you.
GitHub will show you a repository URL like:

```
https://github.com/YOUR_USERNAME/cpu-thermal-lab.git
```

In this project folder, run:

```bash
git remote add origin https://github.com/YOUR_USERNAME/cpu-thermal-lab.git
git push -u origin main
```

When Git asks for a password, GitHub requires a **personal access token**, not
your account password:

1. GitHub → your avatar → **Settings** → **Developer settings** →
   **Personal access tokens** → **Tokens (classic)** → **Generate new token
   (classic)**.
2. Give it a name, choose an expiry, and tick the **repo** scope.
3. Copy the token and paste it at Git's password prompt.

Keep that token private. Do not paste it into this chat or commit it to the
repository. If you prefer not to use the command line, install **GitHub
Desktop**, choose **Add local repository**, select this folder, and click
**Publish repository** instead.

## 3. Create the Render service

1. Go to <https://render.com> and click **Get Started**.
2. Sign up with **GitHub** (or sign up with email and then connect GitHub when
   prompted).
3. Authorise Render to access your GitHub account. Grant access to the
   `cpu-thermal-lab` repository (private repos must be granted explicitly).
4. In the Render dashboard, click **New +** → **Blueprint**.
5. Select the repository you just pushed. Render detects `render.yaml`.
6. Click **Apply** / **Create resources**. Accept the free plan if asked.

There are **no API keys or secrets to paste** for this app. Render reads the
blueprint and gets repository access through the GitHub authorisation you just
approved. The app has no database, login or environment variables.

## 4. Get the URL

Render builds the service (usually 1–3 minutes) and shows a URL of the form:

```
https://cpu-thermal-lab.onrender.com
```

If that name is already taken, Render will show the actual URL in the service
dashboard. Check it at:

```
https://YOUR-SERVICE.onrender.com/api/health
```

Expected response:

```json
{"status": "ok"}
```

Open the root URL to use the site. Send the tutor that URL.

## Free-plan behaviour

- The service **sleeps after 15 minutes with no visitors**.
- The next visit wakes it in about **one minute**; Render shows a loading page
  while it starts.
- Open the link once a few minutes before your tutor meeting so it is awake.
- The URL does not change when it sleeps or redeploys.
- Free plan: 750 instance hours per month, 512 MB RAM, 0.1 CPU. This app is
  small and fits comfortably.

## Updating the site later

After changing files:

```bash
git add .
git commit -m "Describe the change"
git push
```

Render redeploys automatically because `autoDeploy: true` is set in
`render.yaml`.

## If the deploy fails

- Open the service in Render and read the **Logs** / **Events** tab.
- Build failure: confirm `requirements.txt` is at the repository root.
- Start failure: confirm the start command is
  `gunicorn app:app --bind 0.0.0.0:$PORT`.
- `Application failed to respond`: the app must bind to `0.0.0.0` and `$PORT`;
  the provided command does this.
- Wrong Python version: `.python-version` contains `3.12`.

## Optional: custom domain

Render's free plan supports custom domains and managed TLS. In the service
settings, choose **Custom Domains** and follow the DNS instructions. This is
not required for the tutor link.
