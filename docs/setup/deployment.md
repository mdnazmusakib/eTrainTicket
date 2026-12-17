# How to put the website online, click by click

Date: 2026-12-17. Requirements: R28.6, R29.2, R15.2, R10.1, R10.4.

```text
visitor ──> Vercel (pages) ──/api + secret──> Render (our server, Singapore) ──> Supabase, Upstash
   └──────────── live seat colours ─────────────┘
```

## Before you start

**How to read this guide.** Every step has four parts: **Open** (the page), **Do** (the clicks), **You must see**, and **If not**. Words in **bold** are buttons and menus. Do the steps in this order, because most steps need something from the step before. You can stop after any step and go on another day.

**Do I have to merge into `main` now?** No. You can wait as long as you want, and nothing goes online until then. But Render (step 4) and Vercel (step 5) build the website from the branch `main`, and today `main` has only very old code. So the merge must be done **before step 4**. Steps 1 and 3 work without it.

**Three rules**

- **No bank card.** Everything here is free. If a page asks for a card, stop and tell me.
- **Type every secret yourself**, only into the page that needs it. Never into a chat, a screenshot or a file for GitHub.
- I wrote the names of the buttons from the official help pages. I cannot see the pages behind your login, and these companies move their menus sometimes. If a button is missing, send me the step number and a picture **without** secret values.

**Keep a note** (for example in your password manager). You fill it on the way:

| What | From | Secret? |
|---|---|---|
| `JWT_SECRET` for the website | step 3 | yes |
| `ORIGIN_SECRET` | step 3 | yes |
| Address of the server (Render) | step 4 | no |
| Address of the website (Vercel) | step 5 | no |
| Deploy hook of Render | step 6 | yes |
| Deploy hook of Vercel | step 6 | yes |

---

## Step 1: Two-factor authentication on GitHub (5 minutes)

**Why:** GitHub will know the password of our online database. With two-factor authentication (2FA), a thief needs your password **and** your phone.

**Open:** <https://github.com/settings/security>

By hand: your picture at the top right, **Settings**, then **Password and authentication** on the left.

**Do:**

1. On your phone, install an authenticator app, for example Google Authenticator or Microsoft Authenticator.
2. On the GitHub page, find **Two-factor authentication** and click **Enable two-factor authentication**.
3. Open the app on your phone, add an account, and scan the QR code on the screen.
4. The app shows 6 digits. Type them on GitHub under "Verify the code from the app".
5. Click **Download** to save the recovery codes. Keep this file in a safe place, **not** in the project folder.
6. Click **I have saved my recovery codes**.

**You must see:** the page says that two-factor authentication is enabled.

**If not:**

- There is no "Enable" button, and 2FA is already on: good, go to step 2.
- The code is refused: wait for the next 6 digits. If it still fails, switch on the automatic time of your phone.

---

## Step 2: Bring the new code to `main` (15 minutes, mostly waiting)

**Why:** Render and Vercel read `main`.

### 2a. Commit and push

**Open:** PowerShell.

**Do:** run these commands, one after the other:

```powershell
cd E:\eTrainTicket\eTrainTicket
```

```powershell
git add .github backend docs frontend
```

```powershell
git commit -m "feat: deploy the website automatically after green tests (R28.6, R29.2, R15.2)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

```powershell
git push -u origin feature/deployment
```

**You must see:** the last lines name `feature/deployment -> feature/deployment`.

**If not:** "nothing to commit" means that you did it already. Run only the push.

### 2b. First pull request: into `dev`

**Open:** <https://github.com/mdnazmusakib/eTrainTicket/compare/dev...feature/deployment>

**Do:**

1. At the top, look at the two boxes. They must say **base: dev** and **compare: feature/deployment**.
2. Click **Create pull request**, and on the next page **Create pull request** again.
3. Wait some minutes until all three checks are green: **Backend**, **Frontend**, **Website and API together**.
4. Click **Merge pull request**, then **Confirm merge**.

**You must see:** a purple sign "Merged".

**If not:** a red check: do not merge. Click on the name of the check, and send me the last lines.

### 2c. Second pull request: from `dev` into `main`

**Open:** <https://github.com/mdnazmusakib/eTrainTicket/compare/main...dev>

**Do:**

1. The boxes must say **base: main** and **compare: dev**.
2. Click **Create pull request**. Title: `Release: first live version`. Click **Create pull request** again.
3. It shows very many changes. That is correct: `main` is far behind. Wait for the three green checks.
4. Click **Merge pull request**, then **Confirm merge**. If GitHub then offers **Delete branch**, do **not** click it: we still need `dev`.

**You must see:** "Merged". Then open <https://github.com/mdnazmusakib/eTrainTicket/actions>. After some minutes, **CI** is green for `main`, and **Deploy** is grey ("skipped"). Skipped is correct: the website does not exist yet.

### 2d. Update your PC

```powershell
git switch dev; git pull
```

**You must see:** "Fast-forward" and a list of files.

---

## Step 3: Make two new secrets (2 minutes)

**Why:** the server signs the logins with the first one (`JWT_SECRET`). With the second one (`ORIGIN_SECRET`), the server knows that a request really comes from our website.

**Open:** PowerShell.

**Do:**

1. Run this command:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

2. Copy the long text into your note as `JWT_SECRET for the website`.
3. Run the **same** command again. Copy the new text into your note as `ORIGIN_SECRET`.

**You must see:** each time one line with 64 letters and digits, and the two lines are different.

**If not:** "node is not recognized": close PowerShell and open it again.

**Good to know:** do not write them into `backend/.env`. Your PC keeps its own `JWT_SECRET`.

---

## Step 4: The server on Render (20 minutes)

**Before:** step 2c must be done.

### 4a. Make the account

**Open:** <https://dashboard.render.com/register>

**Do:** choose **GitHub**, and then **Authorize Render** on the page of GitHub. If Render asks for a name or a reason, choose something simple like "personal project".

**You must see:** the dashboard of Render, with **+ New** at the top right.

### 4b. Give Render only this one repo

**Open:** <https://dashboard.render.com>

**Do:**

1. Click **+ New**, then **Web Service**.
2. Render wants to see your repos. Click the **GitHub** button (or "Connect GitHub"). A page of GitHub opens: **Install Render**.
3. Choose your account `mdnazmusakib`, if GitHub asks.
4. **This is the important place:** under the repositories, the point is often on **All repositories**. Click **Only select repositories**.
5. Click **Select repositories**, type `eTrainTicket`, and click on it.
6. Click **Install**. GitHub may ask for your 6 digits.

**You must see:** Render shows a list with only `eTrainTicket`.

**If not, or if you want to change it later:**

1. Open <https://github.com/settings/installations>. (By hand: your picture, **Settings**, **Applications**, tab **Installed GitHub Apps**.)
2. Next to **Render**, click **Configure**.
3. Under **Repository access**, choose **Only select repositories**, then **Select repositories**, `eTrainTicket`, and **Save**.
4. Go back to Render and load the page again.

If Render is not in this list, it is not installed yet. Do 4b again.

### 4c. Fill in the form

**Do:** click on `eTrainTicket`, then **Connect**. Fill in:

| Field | Type or choose |
|---|---|
| Name | `etrain-demo` |
| Language | **Node** |
| Branch | `main` |
| Region | **Singapore (Southeast Asia)**. You cannot change it later |
| Root Directory | `backend` |
| Build Command | `npm ci --include=dev && npm run db:generate` |
| Start Command | `npm start` |
| Instance type / Compute plan | **Free** |

If a command has already a text in it, delete that text first. You do not choose a Node version: Render reads version 26 from our code.

**Do not click "Deploy web service" yet.**

### 4d. The settings (environment variables)

**Open on your PC:** `backend/.env` and `backend/.env.online`, in your editor. You copy values from there. **Never** send me these files.

**Do:** on the same form, find **Environment Variables**. Add these, one line each, name on the left and value on the right. Write the values **without** quotes and without spaces:

| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | the address of the **app user**, see below |
| `REDIS_URL` | the same as in `backend/.env`. It starts with `rediss://` |
| `JWT_SECRET` | from your note (step 3) |
| `ORIGIN_SECRET` | from your note (step 3) |
| `WEBSITE_URL` | `https://etrain-demo.vercel.app` |
| `SHURJOPAY_USERNAME` | the same as in `backend/.env` |
| `SHURJOPAY_PASSWORD` | the same as in `backend/.env` |
| `SHURJOPAY_PREFIX` | the same as in `backend/.env` |
| `SSLCOMMERZ_STORE_ID` | the same as in `backend/.env`. Leave this line out if you have none |
| `SSLCOMMERZ_STORE_PASSWORD` | the same as in `backend/.env`. Leave this line out if you have none |

Do not add `PORT` or anything that starts with `SMTP_` or `ONLINE_`.

**How to make `DATABASE_URL`:** open an empty Notepad window (do not save it).

1. Copy `ONLINE_DATABASE_URL` from `backend/.env.online` into it. It looks like this:

   ```text
   postgresql://postgres.abcd:OWNER-PASSWORD@aws-....pooler.supabase.com:5432/postgres
   ```

2. Change the **first** `postgres.` (after the `//`) to `etrain_app.`. The letters after the dot stay.
3. Change the password, between the `:` and the `@`, to the value of `ONLINE_APP_PASSWORD`. The result:

   ```text
   postgresql://etrain_app.abcd:APP-PASSWORD@aws-....pooler.supabase.com:5432/postgres
   ```

4. Copy this into Render, and close Notepad without saving.

**Never put the address of the owner (`postgres.`) here.** Then the protection of part 3 would be gone.

### 4e. The last two fields, and start

**Do:**

1. Open **Advanced** at the bottom of the form.
2. **Health Check Path:** `/api/health`
3. **Auto-Deploy:** **Off**. (Not there? Do it after the start: **Settings** of the service, **Auto-Deploy**, **Off**.) Why: only GitHub may start an update, after green tests.
4. Click **Deploy web service** and wait. The first time can take 5 to 10 minutes.

**You must see:** the log ends with `Server is running on port 10000` (or another number) and `Redis is connected.`, and the sign at the top says **Live**.

### 4f. Test the server

**Do:** at the top of the page is the address, for example `https://etrain-demo.onrender.com`. Copy it into your note. Open it in a new tab, with `/api/health/ready` at the end.

**You must see:** `{"status":"ready"}`

**If not:**

| You see | Do this |
|---|---|
| In the log: a name like `WEBSITE_URL` and "missing or not correct" | **Environment** on the left, correct this value, **Save and deploy** |
| `{"status":"not ready"}` | `DATABASE_URL` is wrong. Make it again (4d) |
| The log says `Missing script` or cannot find `package.json` | **Settings**: Root Directory must be `backend`, Branch must be `main`. Is step 2c done? |
| Only "Not Found" without `/api/...` at the end | That is correct: the server has no pages |
| It loads for about a minute | A free server sleeps. Wait |

---

## Step 5: The website on Vercel (10 minutes)

### 5a. Make the account

**Open:** <https://vercel.com/signup>

**Do:** choose the **Hobby** plan (personal, free), type your name, and click **Continue with GitHub**. Then **Authorize Vercel**.

### 5b. Give Vercel only this one repo

**Open:** <https://vercel.com/new>

By hand: **Add New...** at the top right, then **Project**.

**Do:**

1. Under **Import Git Repository**, click **Install** (or "Add GitHub Account"). A page of GitHub opens.
2. Click **Only select repositories**, then **Select repositories**, and choose `eTrainTicket`.
3. Click **Install**.

**You must see:** `eTrainTicket` in the list, with the button **Import**.

**If not, or to change it later:** <https://github.com/settings/installations>, next to **Vercel** click **Configure**, the same way as in 4b.

### 5c. Fill in the form

**Do:** click **Import**, and fill in:

| Field | Type or choose |
|---|---|
| Project Name | `etrain-demo` |
| Framework Preset (or Application Preset) | **Vite** |
| Root Directory | click **Edit**, choose the folder `frontend`, **Continue** |
| Build and Output Settings | change nothing |

Open **Environment Variables**, and add two:

| Name | Value |
|---|---|
| `SERVER_HOST` | your address from Render, **without** `https://` and without `/` at the end. Example: `etrain-demo.onrender.com` |
| `ORIGIN_SECRET` | from your note, exactly the same as on Render |

Click **Deploy**.

**You must see:** after 1 or 2 minutes "Congratulations!" with a picture of the website. Click **Continue to Dashboard**.

**If not:** if no deployment starts, or the page says that the deployments of this branch are switched off, that is our setting in `vercel.json`. Go on with 5d. The first version then comes in step 9.

### 5d. Check four things

Open your project on <https://vercel.com/dashboard>.

1. **The address.** On the first page, look at **Domains**. Copy the address into your note.
   - It is `etrain-demo.vercel.app`: good.
   - It is another one (the name was taken): open Render, your service, **Environment**, **Edit**, change `WEBSITE_URL` to this address with `https://` in front, and choose **Save and deploy**. Otherwise the live seats and the payment do not work.
2. **The version.** Click **Environment Variables** on the left. Switch on **Enable access to System Environment Variables**, and save. Without it, GitHub cannot see which version is online.
3. **The branch.** **Settings**, **Environments**, click **Production**, and look at **Branch Tracking**: it must be `main`.
4. **The website.** Open your address. The start page must come. Open **Train information**: you must see trains. If the page opens but has no trains, `SERVER_HOST` is wrong. Correct it in **Environment Variables**. It counts from the next deployment (step 9).

---

## Step 6: The two deploy hooks (3 minutes)

**Why:** a deploy hook is a secret address. Who opens it starts an update. GitHub will use them.

**Do:**

1. **Render:** <https://dashboard.render.com>, click on `etrain-demo`, **Settings** on the left, go down to **Deploy**, **Deploy Hook**. Copy the address into your note.
2. **Vercel:** your project, **Settings**, **Git**, go down to **Deploy Hooks**. Name: `github`. Branch: `main`. Click **Create Hook**, and copy the address into your note.

**You must see:** the first one starts with `https://api.render.com/deploy/`, the second one with `https://api.vercel.com/v1/integrations/deploy/`.

**Do not open them in the browser.** If somebody else saw one: Render has the button **Regenerate hook**. In Vercel, delete the hook and make a new one.

---

## Step 7: The secrets on GitHub (10 minutes)

### 7a. Make the environment

**Open:** <https://github.com/mdnazmusakib/eTrainTicket/settings/environments>

By hand: the repo, **Settings** (of the repo, not of your account), **Environments** on the left.

**Do:**

1. Click **New environment**.
2. Name: `production`. Click **Configure environment**.

### 7b. Only `main` may use it

**This is the most important click of the whole guide.**

**Do:**

1. On the same page, find **Deployment branches and tags**. The box says **No restriction**. Change it to **Selected branches and tags**.
2. Click **Add deployment branch or tag rule**.
3. Ref type: **Branch**. Name pattern: `main`. Click **Add rule**.

**You must see:** one rule with the name `main`.

### 7c. Three secrets

**Do:** on the same page, under **Environment secrets**, click **Add environment secret**. Type the name and the value, and click **Add secret**. Three times:

| Name | Value |
|---|---|
| `ONLINE_DATABASE_URL` | the address of the **owner**: copy it from `backend/.env.online`, without the quotes. This time it is the one with `postgres.` |
| `RENDER_DEPLOY_HOOK` | from your note |
| `VERCEL_DEPLOY_HOOK` | from your note |

**You must see:** three names. GitHub never shows the values again. That is correct.

### 7d. Two public settings

**Open:** <https://github.com/mdnazmusakib/eTrainTicket/settings/variables/actions>

By hand: **Settings** of the repo, **Secrets and variables**, **Actions**, tab **Variables**.

**Do:** click **New repository variable**, type the name and the value, **Add variable**. Two times:

| Name | Value |
|---|---|
| `LIVE_SERVER_URL` | the address from Render, **with** `https://` |
| `LIVE_WEBSITE_URL` | the address from Vercel, **with** `https://` |

**You must see:** both names under **Repository variables** (not under "Environment variables"). From now on, the automatic deployment is switched on.

### Is it safe to give GitHub the address of the owner?

| What could happen | What protects us |
|---|---|
| Somebody reads the secret on the website of GitHub | Nobody can read it again, not even you. You can only write a new one |
| A stranger opens a pull request with bad code | The workflow never runs for a pull request, and only `main` gets the secrets (7b) |
| The secret is in the public log | GitHub writes `***` in its place, and our command never prints it |
| An action of somebody else becomes bad | We use only two actions, both from GitHub, and each with the number of one exact version |
| Somebody takes over your GitHub account | Two-factor authentication (step 1) |

What stays: who controls your GitHub account controls the database. It has only invented data, and a backup every day. If you think that somebody knows the password, change it in Supabase, and then in GitHub and in `.env.online`.

---

## Step 8: Protect `main` and `dev` (5 minutes)

**Why:** then GitHub itself refuses a direct push and a merge with a red test.

**Open:** <https://github.com/mdnazmusakib/eTrainTicket/settings/rules>

By hand: **Settings** of the repo, **Rules**, **Rulesets**.

**Do:**

1. Click **New ruleset**, then **New branch ruleset**.
2. **Ruleset Name:** `main and dev`
3. **Enforcement status:** change **Disabled** to **Active**.
4. **Bypass list:** leave it empty.
5. **Target branches:** click **Add target**, **Include by pattern**, type `main`, and add it. Do the same again with `dev`.
6. Under the rules, switch on:
   - **Restrict deletions**
   - **Require a pull request before merging**. Below it, **Required approvals** must be **0**: you work alone, and nobody can approve their own pull request.
   - **Require status checks to pass**. Click **Add checks**, and add these three, one after the other: `Backend`, `Frontend`, `Website and API together`. Leave "Require branches to be up to date before merging" **off**.
   - **Block force pushes**
7. Click **Create** at the bottom.

**You must see:** the ruleset `main and dev` with the sign **Active**, and "2 branches".

**If not:** the search does not find a check: write its name exactly like above, with the same capital letters. It must have run in the last days, so step 2 must be done.

---

## Step 9: The first automatic deployment (15 minutes, mostly waiting)

**Open:** <https://github.com/mdnazmusakib/eTrainTicket/actions/workflows/ci.yml>

**Do:**

1. Click on the newest run with the branch `main`.
2. At the top right, click **Re-run all jobs**, then **Re-run jobs**.
3. Wait until it is green.
4. Click **Actions**, then **Deploy** on the left. A new run has started alone. Click on it, then on **Put it online**, and watch the steps.

**You must see:** all steps green. The last one, **Check the live website**, shows 13 lines with `OK`.

**If not:** it stops at the first red step:

| Red step | Do this |
|---|---|
| The whole run is grey ("skipped") | `LIVE_WEBSITE_URL` is missing or at the wrong place (7d) |
| Update the online tables | `ONLINE_DATABASE_URL` is wrong (7c) |
| Start the new server | `RENDER_DEPLOY_HOOK` is wrong (7c) |
| Wait for the new server | Render, **Events** or **Logs**: send me the last lines |
| Build the new website | `VERCEL_DEPLOY_HOOK` is wrong (7c) |
| Wait for the new website | Vercel, **Deployments**: is there a new one? **No:** tell me, I must change one line in `vercel.json`. **Yes, and it is ready:** the switch in 5d, number 2, is off |
| Check the live website | Send me the lines with `WRONG` |

After a correction: open the red run, **Re-run jobs**, **Re-run all jobs**.

---

## Step 10: Keep the server awake (5 minutes)

**Why:** a free server on Render sleeps after 15 minutes without visitors, and then the first visitor waits about a minute. UptimeRobot asks every 5 minutes, and sends you an email when the website is down.

**Open:** <https://uptimerobot.com>

**Do:**

1. Make a free account, and confirm your email.
2. Click **+ New monitor** (or "Add New Monitor").
3. Type: **HTTP(S)**.
4. Address (URL): your address from **Render**, with `/api/health` at the end. Example: `https://etrain-demo.onrender.com/api/health`
5. Interval: **5 minutes**.
6. Click **Create monitor**.

**You must see:** after some minutes, the monitor is green, **Up**.

**Good to know:** one server that is always awake needs at most 744 hours a month, and Render gives 750. So make **no second free server** on Render.

---

## Step 11: Try the website (20 minutes)

### 11a. The automatic check

**Do:** in PowerShell, with **your** two addresses:

```powershell
cd E:\eTrainTicket\eTrainTicket\backend; npm run live:check -- https://etrain-demo.vercel.app https://etrain-demo.onrender.com --limits
```

**You must see:** 16 lines with `OK`, and "DONE". `--limits` tries to go around the login limit with invented addresses. After it, your PC cannot log in for one minute.

### 11b. By hand, with invented data

- [ ] Register (the code is on the page), log in, load the page again: you are still logged in.
- [ ] Search a train, and open the seat map in **two** windows. Hold a seat in one: the colour changes in the other without loading again.
- [ ] Pay with **shurjoPay** (test card: [payment-sandboxes.md](payment-sandboxes.md)). You come back, and the ticket is there.
- [ ] Cancel the ticket, and see the refund.
- [ ] Look at "Pay with": if **SSLCommerz** is there, hold another seat and pay with it too.
- [ ] Log in as admin, and see the list of users.

**Then send me:** the two public addresses, the output of 11a, and what did not work.

---

## Later: a new version

Merge `dev` into `main` by pull request. The rest is automatic.

- **A migration may only add.** While the new server starts, the old one still works with the same tables. To remove a column: first a version that does not use it any more, and then, in a later merge, the migration.
- **Something is wrong online?** Render: the service, **Deploys**, an older one, **Rollback**. Vercel: **Deployments**, an older one, **Instant Rollback**. The tables stay as they are. Then repair it in a new branch.
- **Do not merge two pull requests into `main` at the same time.** Vercel always builds the newest one, so the first deployment would wait for a version that never comes.

## Sources (read on 2026-12-17)

GitHub: [2FA](https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa/configuring-two-factor-authentication), [installed apps](https://docs.github.com/en/apps/using-github-apps/reviewing-and-modifying-installed-github-apps), [environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments), [rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository), [variables](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables). Render: [first deploy](https://render.com/docs/your-first-deploy), [web services](https://render.com/docs/web-services), [settings](https://render.com/docs/configure-environment-variables), [deploy hooks](https://render.com/docs/deploy-hooks), [free plan](https://render.com/docs/free). Vercel: [Git](https://vercel.com/docs/git), [GitHub app](https://vercel.com/docs/git/vercel-for-github), [settings](https://vercel.com/docs/environment-variables/managing-environment-variables), [deploy hooks](https://vercel.com/docs/deploy-hooks). UptimeRobot: [first monitor](https://help.uptimerobot.com/en/articles/11358364-how-to-create-your-first-monitor), [prices](https://uptimerobot.com/pricing/).
