@echo off
setlocal EnableDelayedExpansion
title FarmEZ - Fix XAMPP MariaDB localhost access (Error 1130)

set XAMPP=C:\xampp
set MYSQL_INI=%XAMPP%\mysql\bin\my.ini
set MYSQL_BIN=%XAMPP%\mysql\bin\mysql.exe

echo ============================================================
echo  FarmEZ - Repair MariaDB root@localhost / root@127.0.0.1
echo  Fixes: ERROR 1130 Host 'localhost' is not allowed to connect
echo ============================================================
echo.

if not exist "%MYSQL_BIN%" (
    echo ERROR: MySQL not found at %MYSQL_BIN%
    echo Edit this script if XAMPP is installed elsewhere.
    pause
    exit /b 1
)

echo [1/6] Stop MySQL from XAMPP if it is running...
taskkill /F /IM mysqld.exe 2>nul
timeout /t 2 /nobreak >nul

echo [2/6] Backup my.ini...
if exist "%MYSQL_INI%" (
    copy /Y "%MYSQL_INI%" "%MYSQL_INI%.farmez.bak" >nul
) else (
    echo ERROR: my.ini not found at %MYSQL_INI%
    pause
    exit /b 1
)

echo [3/6] Enable skip-grant-tables under [mysqld]...
findstr /C:"skip-grant-tables" "%MYSQL_INI%" >nul
if errorlevel 1 (
    powershell -NoProfile -Command "$c = Get-Content '%MYSQL_INI%'; $out = @(); $done = $false; foreach ($line in $c) { if (-not $done -and $line -match '^\[mysqld\]') { $out += $line; $out += 'skip-grant-tables'; $done = $true; continue }; if ($line -notmatch 'skip-grant-tables') { $out += $line } }; Set-Content '%MYSQL_INI%' $out"
)

echo [4/6] Start MySQL...
start "" "%XAMPP%\mysql_start.bat"
timeout /t 5 /nobreak >nul

echo [5/6] Repair root privileges...
(
echo FLUSH PRIVILEGES;
echo CREATE USER IF NOT EXISTS 'root'@'localhost' IDENTIFIED BY '';
echo GRANT ALL PRIVILEGES ON *.* TO 'root'@'localhost' WITH GRANT OPTION;
echo CREATE USER IF NOT EXISTS 'root'@'127.0.0.1' IDENTIFIED BY '';
echo GRANT ALL PRIVILEGES ON *.* TO 'root'@'127.0.0.1' WITH GRANT OPTION;
echo FLUSH PRIVILEGES;
) > "%TEMP%\farmez_fix_grants.sql"

"%MYSQL_BIN%" -u root < "%TEMP%\farmez_fix_grants.sql"
if errorlevel 1 (
    echo.
    echo Grant repair failed. Try manual steps in DATABASE_SETUP.md
    pause
    exit /b 1
)

echo [6/6] Remove skip-grant-tables and restart MySQL...
taskkill /F /IM mysqld.exe 2>nul
timeout /t 2 /nobreak >nul

powershell -NoProfile -Command "(Get-Content '%MYSQL_INI%') | Where-Object { $_ -notmatch 'skip-grant-tables' } | Set-Content '%MYSQL_INI%'"

start "" "%XAMPP%\mysql_start.bat"
timeout /t 4 /nobreak >nul

echo.
echo Done. Test with:
echo   http://localhost/farmez-main/farmez/db_check.php
echo.
echo Import schema if needed:
echo   mysql -u root ^< c:\xampp\htdocs\farmez-main\farmez\init.sql
echo.
pause
