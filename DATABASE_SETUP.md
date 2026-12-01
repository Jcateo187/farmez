# FarmEZ Database Setup (XAMPP)

Project path: `c:\xampp\htdocs\farmez-main\farmez`

## Quick test

1. Start **Apache** and **MySQL** in XAMPP Control Panel.
2. Open: [http://localhost/farmez-main/farmez/db_check.php](http://localhost/farmez-main/farmez/db_check.php)
3. All checks should show **PASS**.

## Configuration

| Setting | Default | File |
|---------|---------|------|
| Host | `127.0.0.1` | `db.php` or `db.local.php` |
| Port | `3306` | |
| Database | `farmez_db` | |
| User | `root` | |
| Password | *(empty)* | |

Copy `db.local.php.example` to `db.local.php` if your MySQL root password is not empty.

## Create database and tables

**Option A — phpMyAdmin**

1. Open [http://localhost/phpmyadmin](http://localhost/phpmyadmin)
2. Import `init.sql` from this folder

**Option B — command line** (after MySQL accepts connections)

```bat
cd c:\xampp\htdocs\farmez-main\farmez
C:\xampp\mysql\bin\mysql.exe -u root < init.sql
```

## One-click fix (Error 1130 — corrupted mysql privileges)

If admin shows *Could not load users: Database connection failed … 1130*:

1. Stop MySQL in XAMPP.
2. Right-click **PowerShell (Admin)** → run:
   ```powershell
   powershell -ExecutionPolicy Bypass -File "c:\xampp\htdocs\farmez-main\farmez\database\restore_mysql_privileges.ps1"
   ```
3. Refresh `admin.html` — users should load.

This restores the `mysql` system database from `C:\xampp\mysql\backup\mysql` (your `farmez_db` data is kept).

## Fix: `Host 'localhost' is not allowed to connect` (Error 1130)

This is a **MariaDB privilege** issue on your XAMPP install, not incorrect credentials in `db.php`.

**Detected on this machine:** MySQL rejects all `root` connections with error 1130. The privilege tables may also need repair (see Aria error below).

### Automated fix (recommended)

1. Stop MySQL in XAMPP.
2. Right-click `database\fix_xampp_mysql.bat` → **Run as administrator**.
3. Follow the prompts (it uses `skip-grant-tables` once, repairs `root` grants, restarts MySQL).
4. Re-open `db_check.php`.

### Manual fix

1. Stop MySQL in XAMPP Control Panel.
2. Edit `C:\xampp\mysql\bin\my.ini` — under `[mysqld]` add:
   ```
   skip-grant-tables
   ```
3. Start MySQL.
4. Open Command Prompt:
   ```bat
   C:\xampp\mysql\bin\mysql.exe -u root
   ```
5. Run:
   ```sql
   FLUSH PRIVILEGES;
   CREATE USER IF NOT EXISTS 'root'@'localhost' IDENTIFIED BY '';
   GRANT ALL PRIVILEGES ON *.* TO 'root'@'localhost' WITH GRANT OPTION;
   CREATE USER IF NOT EXISTS 'root'@'127.0.0.1' IDENTIFIED BY '';
   GRANT ALL PRIVILEGES ON *.* TO 'root'@'127.0.0.1' WITH GRANT OPTION;
   FLUSH PRIVILEGES;
   EXIT;
   ```
6. Remove `skip-grant-tables` from `my.ini`.
7. Restart MySQL in XAMPP.

**Important:** `skip-grant-tables` must be under the `[mysqld]` section in `C:\xampp\mysql\bin\my.ini`, not at the end of the file.

## Fix: Aria storage error (Error 1030 / wrong checksum)

If you see `Got error 176 "Read page with wrong checksum" from storage engine Aria` when running `FLUSH PRIVILEGES`:

1. Stop MySQL in XAMPP.
2. Open Command Prompt as Administrator:
   ```bat
   cd C:\xampp\mysql\bin
   aria_chk -r C:\xampp\mysql\data\mysql\*.MAI
   ```
3. Start MySQL again and retry the grant fix above.

If problems persist, in XAMPP Control Panel use **MySQL → Config → my.ini**, confirm `skip-grant-tables` is directly under `[mysqld]`, restart MySQL, then run the SQL grants from the manual fix section.

## API connection path

All API files use:

```php
include '../db.php';  // from farmez/api/*.php
```

`db.php` lives next to `api/` in `farmez-main/farmez/` — this path is correct for your folder layout.

## After setup

Run migrations (optional, adds extra columns):

```bat
C:\xampp\php\php.exe migrate.php
```

Or open `migrate.php` in the browser once MySQL works.
