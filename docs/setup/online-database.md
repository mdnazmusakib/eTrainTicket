# How to set up the online database and the backups

Date: 2026-12-17. Requirements: DB2, DB3, DB4, DB6.

The website will use two free services:

- **Supabase**: a PostgreSQL database on the internet. Free: 500 MB, and the project sleeps after about 7 days without visitors.
- **Upstash**: the Redis that you have already. The PC and the website share it, and each has its own names in it.

No service needs a bank card. If one asks for a card, stop and tell me.

**Never write a password into a chat, a screenshot or a file that goes to GitHub.** The only file for these passwords is `backend/.env.online`. Git ignores it, and I (Claude) never open it.

## Step 1: Make the Supabase project

1. Open <https://supabase.com/dashboard> and sign up.
2. Click **New project**.
3. Name: `etrain`.
4. **Database Password**: click **Generate a password**, and save it in a safe place. You need it in step 4. If it has signs like `@`, `#`, `/` or `%`, generate another one, or use 24 or more letters and digits: these signs have a special meaning in an address.
5. **Region**: Southeast Asia (**Singapore**). Nothing can change it later.
6. If the page shows a switch for the **Data API**, switch it off.
7. Click **Create new project**, and wait about 2 minutes.

## Step 2: Close the open doors

1. **Data API off.** In the project, open **Integrations**, then **Data API**. Switch **Enable Data API** off. (Supabase moves its menus sometimes. If you do not find it, type "Data API" into the search at the top.)

   Why: this is a second door to the tables, with a public key. Our website never uses it.

2. **Only encrypted connections.** Open **Database**, then **Settings**, then **SSL Configuration**. Switch **Enforce SSL on incoming connections** on. The database restarts for a moment.

3. **The certificate.** At the same place, click **Download certificate**. Move the file into the project, with exactly this name:

   `backend/prisma/online/supabase-ca.crt`

   This file is public, no secret. It proves that we talk to the real Supabase. It belongs on GitHub, because the online server needs it too.

## Step 3: Get the programs for the backup

The backup program must not be older than the database. Supabase has PostgreSQL 17, and your PC has 16. So you need the programs of 17, but only as files. **You do not install anything**, and your PostgreSQL 16 stays as it is.

1. Download this zip from the makers of the Windows installer (about 370 MB) into `D:\tools`:
   <https://get.enterprisedb.com/postgresql/postgresql-17.12-4-windows-x64-binaries.zip>
2. Unpack it, and delete the zip:

   ```powershell
   Expand-Archive "D:\tools\postgresql-17.12-4-windows-x64-binaries.zip" -DestinationPath "D:\tools"
   ```

   ```powershell
   Remove-Item "D:\tools\postgresql-17.12-4-windows-x64-binaries.zip"
   ```

3. This must show `17.12`:

   ```powershell
   & "D:\tools\pgsql\bin\pg_dump.exe" --version
   ```

## Step 4: Write the settings

1. In the folder `backend`, make a new file with the name `.env.online`.
2. Copy these lines into it, and fill them in:

   ```
   ONLINE_DATABASE_URL=''
   ONLINE_APP_PASSWORD=''
   ONLINE_API_URL=''
   ONLINE_PUBLIC_KEY=''
   ONLINE_PG_TOOLS='D:\tools\pgsql\bin'
   ONLINE_BACKUP_FOLDER='E:\eTrainTicket\backups'
   ADMIN_NAME=''
   ADMIN_EMAIL=''
   ADMIN_PHONE=''
   ADMIN_NID=''
   ADMIN_PASSWORD=''
   ```

| Line | Where it comes from |
|---|---|
| `ONLINE_DATABASE_URL` | **From Supabase.** Click **Connect** at the top of the project, and choose **Session pooler**. Copy the whole address. Put the database password of step 1 in the place of `[YOUR-PASSWORD]` (or `[YOUR-DATABASE-PASSWORD]`), and delete the brackets too. Check: it starts with `postgresql://postgres.`, has `pooler.supabase.com`, and the port is **5432**, not 6543 |
| `ONLINE_APP_PASSWORD` | **You make it yourself.** It is not in Supabase. It becomes the password of the second database user. 20 or more letters and digits, no other signs. The command below makes one. Not the same as the database password |
| `ONLINE_API_URL` | **From Supabase.** The same **Connect** window shows the project URL. It looks like `https://abcdefgh.supabase.co`, with nothing after `.co`. The part `abcdefgh` is your project ID. It is also in the address of the dashboard, after `/project/` |
| `ONLINE_PUBLIC_KEY` | **From Supabase.** **Settings**, then **API Keys**: copy the **publishable** key. It starts with `sb_publishable_`. If there is none, create one there. Never use a key that starts with `sb_secret_` |
| `ADMIN_...` | The admin of the online website, with invented data. Choose a **new, strong password**: everybody on the internet can see the login page |

```powershell
node -e "console.log(require('node:crypto').randomBytes(16).toString('hex'))"
```

Check that Git ignores the file. The answer must be `.env.online`:

```powershell
git check-ignore .env.online
```

## Step 5: Fill the database

Open PowerShell in the folder `backend`.

```powershell
npm run online:setup
```

It makes the second database user, all tables, stations, trains, the admin, and the trips. At the end you see `DONE`. You can run it again at any time: it only adds what is missing.

## Step 6: Attack it

```powershell
npm run online:check
```

It tries to delete tables, to connect without encryption, and to read data with the public key. Every line must start with `OK` or `LOOK`. One `WRONG` means that a door is open: send me this line.

A line with `LOOK` means: no data came out, but the command cannot prove that the Data API is switched off. Supabase gives the error `503 PGRST002` there, and this error can also come from a Data API that is on and has a problem. So look yourself: **Integrations**, **Data API**, **Overview**: "Enable Data API" must be off. Even if it is on, its users have no right to read our tables.

## Step 7: Make a backup, and try it

```powershell
npm run online:backup
```

```powershell
npm run online:restore-test
```

The first command saves the database into `E:\eTrainTicket\backups`. The second one puts this file into a new, empty PostgreSQL 17, counts the trains, trips and users, and deletes this test server again. It never touches your other databases.

## Step 8: A backup every day

Windows can do it alone, every day at 20:00. If the PC is off at 20:00, it runs when the PC is on again. Run this once, in the folder `backend`:

```powershell
Register-ScheduledTask -TaskName "eTrain backup" -Action (New-ScheduledTaskAction -Execute (Get-Command node).Source -Argument "prisma\online\backup.js" -WorkingDirectory (Get-Location).Path) -Trigger (New-ScheduledTaskTrigger -Daily -At "20:00") -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries)
```

Try it at once. A black window opens for some seconds:

```powershell
Start-ScheduledTask -TaskName "eTrain backup"
```

Look at the result. Each backup writes one line, `OK` or `FAILED`:

```powershell
Get-Content "E:\eTrainTicket\backups\backup.log" -Tail 5
```

The newest 14 backups stay, older ones are deleted. One backup has about 0.3 MB.

To stop the daily backup: `Unregister-ScheduledTask -TaskName "eTrain backup"`.

## Step 9: Try the website with the online database

```powershell
npm run online:start
```

This starts the backend on your PC, but with the online database. Stop your normal backend first. Search for a train, then press Ctrl + C.

It is slower than on your PC, because every question travels to Singapore and back.

## Step 10: Upstash in the same region

Redis should be in the same region as the server and the database: **Singapore**. On <https://console.upstash.com>, open your database and look at the **Region**. Nothing can change it later. In another region, make a new free database in Singapore, and put its address into `backend/.env` (`REDIS_URL`). Nothing important is lost: Redis only has things that the app can make again. Then run `npm run test:redis`.

Our database was in Mumbai first. Sakib moved it to Singapore on 2026-12-17.

## If something goes wrong

| Message | Reason |
|---|---|
| `These settings are missing or not correct` | The names are in the message. Look at step 4 |
| `The certificate of the online database is missing` | Step 2.3: the name or the folder of the file is different |
| `password authentication failed` | The password in `ONLINE_DATABASE_URL` is wrong. You can set a new one in Supabase: **Connect**, then **Reset database password** |
| `ENOTFOUND` or `tenant or user not found` | The address is not complete. Copy it again from **Connect**, **Session pooler** |
| `server version mismatch` | The backup program is too old. Step 3: look at `ONLINE_PG_TOOLS` |
| The project is "paused" | Nobody used it for about a week. Click **Restore project** in the dashboard |

**The real database is lost?** Keep the backup file, and tell me. Step 7 shows that the file can be restored into a normal PostgreSQL. Putting it back into Supabase needs some more steps, and we do them together.
