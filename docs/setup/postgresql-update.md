# How to update PostgreSQL 16.3 to 16.16 on Windows

Date: 2026-12-17. Requirement: DB7.

This is a **small** update: the first number (16) stays the same. The installer changes only the program. Your data stays where it is. It takes about 20 minutes, and most of it is the download.

| On this PC | Value |
|---|---|
| Program folder | `D:\postgresql` |
| Data folder | `D:\postgresql\data` |
| Windows service | `postgresql-x64-16` |
| Port | 5432 |
| Newest version 16 | 16.16 (2026-11-12) |

Use this guide only for 16.3 to 16.16, **never for version 17 or 18**. These cannot read the data of version 16.

## Step 1: Look at the version

Open PowerShell and run:

```powershell
& "D:\postgresql\bin\psql.exe" --version
```

You see `psql (PostgreSQL) 16.3`.

## Step 2: Save the database of this project

```powershell
& "D:\postgresql\bin\pg_dump.exe" -h localhost -U etrain_app -d etrain_dev -Fc -f "E:\eTrainTicket\before-update.dump"
```

It asks for a password. Type the password of `etrain_app` (it is in `backend/.env`). You see nothing while you type. That is normal.

Check that the file is there. It must be about 300 KB, not 0:

```powershell
Get-Item "E:\eTrainTicket\before-update.dump"
```

This file has emails and password hashes. Never put it on GitHub, and never send it to anybody.

## Step 3: Download the new version

1. Open <https://www.enterprisedb.com/downloads/postgres-postgresql-downloads>. This is the official page: postgresql.org sends you there.
2. Find the line **16.16**. In the column **Windows x86-64**, click the download button.
3. The file is `postgresql-16.16-4-windows-x64.exe`, about 390 MB. Save it in `D:\tools`.
4. Check that the file is complete and real. This must answer `True`:

```powershell
(Get-FileHash "D:\tools\postgresql-16.16-4-windows-x64.exe").Hash -eq ((Invoke-RestMethod "https://get.enterprisedb.com/postgresql/postgresql-16.16-4-windows-x64.exe.sha256") -split " ")[0]
```

If it answers `False`, delete the file and download it again. Do not open it.

## Step 4: Stop everything that uses the database

1. In the terminals of the backend and of the frontend, press **Ctrl + C**.
2. Close pgAdmin, if it is open.

## Step 5: Copy the whole data folder

Why a second backup? This PC also has databases of other projects, for example `stratotask`. This copy has all of them. It needs about 175 MB on D.

1. Click the Windows button, type `PowerShell`, **right-click** "Windows PowerShell", and choose **"Run as administrator"**. Click **Yes**.
2. Stop PostgreSQL:

```powershell
Stop-Service postgresql-x64-16
```

3. Copy the folder:

```powershell
robocopy "D:\postgresql\data" "D:\postgresql-data-backup" /E /COPY:DATS
```

At the end there is a table. In the column **FAILED**, all numbers must be 0.

4. Start PostgreSQL again, because the installer looks for it:

```powershell
Start-Service postgresql-x64-16
```

Leave this window open.

## Step 6: Run the installer

1. In `D:\tools`, double-click `postgresql-16.16-4-windows-x64.exe`. Click **Yes**.
2. Click **Next**. The installer should find your old version by itself, and say that it will upgrade the installation in `D:\postgresql`.
3. Normally it asks no more questions. If it does ask, use exactly these values:

| Question | Answer |
|---|---|
| Installation Directory | `D:\postgresql` |
| Select Components | leave as it is |
| Data Directory | `D:\postgresql\data` |
| Password | the password of the user `postgres` that you chose in the first installation |
| Port | `5432` |
| Locale | leave as it is |

**Stop and click Cancel if** it shows another folder that you cannot change, or another port such as 5433. Then it does not update, but makes a second PostgreSQL. Tell me what you see.

4. Click **Next** until it installs. The installer stops and starts PostgreSQL by itself.
5. At the end, **remove the tick** at "Launch Stack Builder", and click **Finish**.

## Step 7: Check that it worked

1. The program is new. You must see `16.16`:

```powershell
& "D:\postgresql\bin\psql.exe" --version
```

2. The service runs, and still uses the same data folder. You must see `Running`, and `D:\postgresql\data` in the path:

```powershell
Get-CimInstance Win32_Service -Filter "Name='postgresql-x64-16'" | Format-List State, PathName
```

3. The server itself is new, and your data is there. It asks for the password of `etrain_app`. You must see `16.16` and the number of your trains (123 on 2026-12-17: 122 normal trains and one that was added):

```powershell
& "D:\postgresql\bin\psql.exe" -h localhost -U etrain_app -d etrain_dev -c "SHOW server_version" -c 'SELECT count(*) AS trains FROM \"Train\"'
```

4. In the folder `backend`, this must say "Database schema is up to date!":

```powershell
npx prisma migrate status
```

5. Start the backend and the frontend. Log in and search for a train.

## Do I need to build the indexes again (REINDEX)?

**No.** I read the notes of all versions from 16.4 to 16.16. They ask for it only for some special kinds: BRIN, GIN and GiST indexes, and indexes on `bpchar` columns. I looked into `etrain_dev`: it has 77 indexes, and all are the normal kind (B-tree), without `bpchar`.

I looked only at this project, not at your other databases.

## If something goes wrong

**The service does not start.** Look at the newest file in `D:\postgresql\data\log`. The last lines say why. Send me these lines, but first look that no password is inside.

**`Cannot find any service with service name 'postgresql-x64-16'`.** This happened on 2026-12-17: the installer crashed after it had copied the new programs, but before it made the Windows service again. The data was not touched. If step 7.1 shows `16.16`, only the service is missing. Make it again in the PowerShell for administrators:

```powershell
& "D:\postgresql\bin\pg_ctl.exe" register -N "postgresql-x64-16" -U "NT AUTHORITY\NetworkService" -D "D:\postgresql\data" -S auto -w
```

```powershell
Start-Service postgresql-x64-16
```

**The installer stopped in the middle, and step 7.1 does not show `16.16`.** Restart the PC and run the same installer again.

**The data is broken or missing.** In the PowerShell for administrators, put the copy back. Run these three, one after the other:

```powershell
Stop-Service postgresql-x64-16
```

```powershell
robocopy "D:\postgresql-data-backup" "D:\postgresql\data" /MIR /COPY:DATS
```

```powershell
Start-Service postgresql-x64-16
```

**Only `etrain_dev` is broken.** This puts back the file of step 2. It first deletes what is in `etrain_dev` now:

```powershell
& "D:\postgresql\bin\pg_restore.exe" -h localhost -U etrain_app -d etrain_dev --clean --if-exists --no-owner "E:\eTrainTicket\before-update.dump"
```

## Result on 2026-12-17

The update worked: PostgreSQL 16.16 runs, with all databases, 123 trains and the 77 indexes. The installer crashed near the end and did not make the service again. `pg_ctl register` repaired it. Windows may still show "16.3" in its list of programs. This is only an old label, and nothing uses it.

## Clean up after one week

When everything works, you can delete `D:\postgresql-data-backup`, the installer in `D:\tools`, and `before-update.dump`.
