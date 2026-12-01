<?php
/**
 * FarmEZ database connection diagnostic (development)
 * Open: http://localhost/farmez-main/farmez/db_check.php
 */
define('FARMEZ_DB_DIAGNOSTIC', true);
define('FARMEZ_DB_DEV', true);

header('Content-Type: text/html; charset=utf-8');

$checks = [];
$ok = true;

function add_check(array &$checks, bool &$ok, string $name, bool $pass, string $detail, string $fix = ''): void
{
    $checks[] = ['name' => $name, 'pass' => $pass, 'detail' => $detail, 'fix' => $fix];
    if (!$pass) {
        $ok = false;
    }
}

// 1. PHP PDO MySQL
$hasPdo = extension_loaded('pdo') && extension_loaded('pdo_mysql');
add_check(
    $checks,
    $ok,
    'PHP PDO MySQL extension',
    $hasPdo,
    $hasPdo ? 'pdo_mysql loaded' : 'pdo_mysql missing — enable in php.ini',
    'In C:\\xampp\\php\\php.ini uncomment: extension=pdo_mysql'
);

// 2. Config
if (file_exists(__DIR__ . '/db.local.php')) {
    require __DIR__ . '/db.local.php';
}
$host = defined('DB_HOST') ? DB_HOST : '127.0.0.1';
$port = defined('DB_PORT') ? DB_PORT : '3306';
$dbName = defined('DB_NAME') ? DB_NAME : 'farmez_db';
$user = defined('DB_USER') ? DB_USER : 'root';
$pass = defined('DB_PASS') ? DB_PASS : '';

add_check(
    $checks,
    $ok,
    'Configuration',
    true,
    sprintf('host=%s port=%s db=%s user=%s (db.local.php %s)', $host, $port, $dbName, $user, file_exists(__DIR__ . '/db.local.php') ? 'loaded' : 'not used — using defaults'),
    'Copy db.local.php.example to db.local.php if you need custom credentials'
);

// 3. Connection attempts
$pdo = null;
$connectDetail = '';
$connectFix = '';

if ($hasPdo) {
    $hosts = [$host];
    if ($host === 'localhost') {
        $hosts[] = '127.0.0.1';
    } elseif ($host === '127.0.0.1') {
        $hosts[] = 'localhost';
    }
    $hosts = array_unique($hosts);

    $lastErr = null;
    foreach ($hosts as $tryHost) {
        try {
            $dsn = "mysql:host={$tryHost};port={$port};charset=utf8mb4";
            $pdo = new PDO($dsn, $user, $pass, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
            $connectDetail = "Connected to server via host <strong>{$tryHost}</strong>";
            break;
        } catch (PDOException $e) {
            $lastErr = $e;
            $connectDetail = "Host <strong>{$tryHost}</strong>: " . htmlspecialchars($e->getMessage());
        }
    }

    if (!$pdo && $lastErr) {
        $msg = $lastErr->getMessage();
        if (str_contains($msg, '1130') || str_contains($msg, 'not allowed to connect')) {
            $connectFix = 'MariaDB rejected localhost — run database/fix_xampp_mysql.bat as Administrator, or follow DATABASE_SETUP.md (skip-grant-tables + FLUSH PRIVILEGES).';
        } elseif (str_contains($msg, '2002') || str_contains($msg, 'refused')) {
            $connectFix = 'Start MySQL in XAMPP Control Panel (Apache + MySQL must be running).';
        } elseif (str_contains($msg, '1045')) {
            $connectFix = 'Wrong password — set DB_PASS in db.local.php to match your MySQL root password.';
        }
    }
}

add_check($checks, $ok, 'MySQL/MariaDB server connection', $pdo !== null, $connectDetail ?: 'No attempt', $connectFix);

// 4. Database exists
if ($pdo) {
    try {
        $stmt = $pdo->query("SHOW DATABASES LIKE " . $pdo->quote($dbName));
        $exists = (bool) $stmt->fetch();
        add_check(
            $checks,
            $ok,
            "Database `{$dbName}`",
            $exists,
            $exists ? 'Database found' : 'Database missing',
            $exists ? '' : 'Import init.sql in phpMyAdmin or run: mysql -u root < init.sql'
        );

        if (!$exists) {
            try {
                $pdo->exec("CREATE DATABASE IF NOT EXISTS `{$dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
                add_check($checks, $ok, 'Auto-create database', true, "Created `{$dbName}`", '');
                $exists = true;
            } catch (PDOException $e) {
                add_check($checks, $ok, 'Auto-create database', false, $e->getMessage(), 'Create database manually in phpMyAdmin');
            }
        }

        if ($exists) {
            $pdo->exec("USE `{$dbName}`");
            $tables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
            $required = ['agencies', 'clients', 'workers'];
            $missing = array_diff($required, $tables);
            add_check(
                $checks,
                $ok,
                'Required tables',
                count($missing) === 0,
                count($missing) === 0
                    ? 'agencies, clients, workers present'
                    : 'Missing: ' . implode(', ', $missing),
                count($missing) ? 'Import c:\\xampp\\htdocs\\farmez-main\\farmez\\init.sql via phpMyAdmin' : ''
            );

            if (count($tables) > 0) {
                add_check($checks, $ok, 'Table row counts', true, implode(' | ', array_map(function ($t) use ($pdo) {
                    $c = $pdo->query("SELECT COUNT(*) FROM `{$t}`")->fetchColumn();
                    return "{$t}: {$c}";
                }, $tables)), '');
            }
        }
    } catch (PDOException $e) {
        add_check($checks, $ok, 'Database operations', false, htmlspecialchars($e->getMessage()), '');
    }

    // 5. Test via db.php
    try {
        require __DIR__ . '/db.php';
        $one = $pdo->query('SELECT 1 AS ok')->fetch();
        add_check($checks, $ok, 'db.php include', isset($one['ok']), 'farmez db.php loads and queries successfully', '');
    } catch (Throwable $e) {
        add_check($checks, $ok, 'db.php include', false, htmlspecialchars($e->getMessage()), '');
    }
}

$projectPath = str_replace('\\', '/', __DIR__);
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>FarmEZ — Database Check</title>
    <style>
        body { font-family: Inter, system-ui, sans-serif; background: #f5f7fb; margin: 0; padding: 32px; color: #1a3a2a; }
        .wrap { max-width: 720px; margin: 0 auto; }
        h1 { font-size: 1.5rem; margin-bottom: 8px; }
        .summary { padding: 16px 20px; border-radius: 12px; margin-bottom: 24px; font-weight: 600; }
        .summary.ok { background: #e1f7e8; color: #1c6e3b; border: 1px solid #a8e6bc; }
        .summary.fail { background: #fdecea; color: #c0392b; border: 1px solid #f5c6c6; }
        .check { background: white; border: 1px solid #e8f0e4; border-radius: 12px; padding: 16px 20px; margin-bottom: 12px; }
        .check h3 { margin: 0 0 6px; font-size: 15px; display: flex; align-items: center; gap: 8px; }
        .badge { font-size: 11px; padding: 3px 8px; border-radius: 20px; font-weight: 700; }
        .badge.pass { background: #e1f7e8; color: #1c6e3b; }
        .badge.fail { background: #fdecea; color: #c0392b; }
        .detail { font-size: 13px; color: #5a7f6a; margin: 0; }
        .fix { font-size: 12px; color: #c97e2a; margin: 8px 0 0; padding: 10px; background: #fff8e6; border-radius: 8px; }
        code { background: #eef2ef; padding: 2px 6px; border-radius: 4px; font-size: 12px; }
        .links { margin-top: 24px; font-size: 13px; }
        .links a { color: #1f7b3e; }
    </style>
</head>
<body>
<div class="wrap">
    <h1>FarmEZ Database Connection Check</h1>
    <p style="color:#6f9a7c;font-size:14px;margin-bottom:20px;">Project folder: <code><?= htmlspecialchars($projectPath) ?></code></p>

    <div class="summary <?= $ok ? 'ok' : 'fail' ?>">
        <?= $ok ? 'All checks passed — database is ready for FarmEZ APIs.' : 'One or more checks failed — fix the items below.' ?>
    </div>

    <?php foreach ($checks as $c): ?>
    <div class="check">
        <h3>
            <span class="badge <?= $c['pass'] ? 'pass' : 'fail' ?>"><?= $c['pass'] ? 'PASS' : 'FAIL' ?></span>
            <?= htmlspecialchars($c['name']) ?>
        </h3>
        <p class="detail"><?= $c['detail'] ?></p>
        <?php if (!$c['pass'] && $c['fix']): ?>
        <p class="fix"><strong>Fix:</strong> <?= htmlspecialchars($c['fix']) ?></p>
        <?php endif; ?>
    </div>
    <?php endforeach; ?>

    <div class="links">
        <p><a href="DATABASE_SETUP.md">DATABASE_SETUP.md</a> — full XAMPP setup guide</p>
        <p><a href="index.html">Back to FarmEZ home</a></p>
    </div>
</div>
</body>
</html>
