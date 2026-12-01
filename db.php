<?php
/**
 * FarmEZ Database Connection (PDO)
 * Path: farmez-main/farmez/db.php
 * API scripts include: ../db.php
 */

// Optional local overrides (copy db.local.php.example → db.local.php)
if (file_exists(__DIR__ . '/db.local.php')) {
    require __DIR__ . '/db.local.php';
}

if (!defined('DB_HOST')) {
    define('DB_HOST', '127.0.0.1'); // Prefer 127.0.0.1 over localhost on XAMPP/MariaDB
}
if (!defined('DB_PORT')) {
    define('DB_PORT', '3306');
}
if (!defined('DB_NAME')) {
    define('DB_NAME', 'farmez_db');
}
if (!defined('DB_USER')) {
    define('DB_USER', 'root');
}
if (!defined('DB_PASS')) {
    define('DB_PASS', '');
}
if (!defined('DB_CHARSET')) {
    define('DB_CHARSET', 'utf8mb4');
}
if (!defined('FARMEZ_DB_DEV')) {
    define('FARMEZ_DB_DEV', false);
}

$options = [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES   => false,
    PDO::ATTR_PERSISTENT         => false,
];

/**
 * Build host list: try configured host, then fallbacks for XAMPP.
 */
function farmez_db_hosts(): array
{
    // Use 127.0.0.1 only — localhost often triggers MariaDB 1130 on XAMPP
    $host = DB_HOST === 'localhost' ? '127.0.0.1' : DB_HOST;
    return [$host];
}

function farmez_pdo_connect(): PDO
{
    global $options;
    $lastError = null;
    foreach (farmez_db_hosts() as $host) {
        $dsn = sprintf(
            'mysql:host=%s;port=%s;dbname=%s;charset=%s',
            $host,
            DB_PORT,
            DB_NAME,
            DB_CHARSET
        );
        try {
            return new PDO($dsn, DB_USER, DB_PASS, $options);
        } catch (PDOException $e) {
            $lastError = $e;
            // If database missing, try server without dbname then create
            if ((int) $e->getCode() === 1049 || str_contains($e->getMessage(), 'Unknown database')) {
                try {
                    $dsnServer = sprintf('mysql:host=%s;port=%s;charset=%s', $host, DB_PORT, DB_CHARSET);
                    $pdoServer = new PDO($dsnServer, DB_USER, DB_PASS, $options);
                    $pdoServer->exec('CREATE DATABASE IF NOT EXISTS `' . str_replace('`', '``', DB_NAME) . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
                    return new PDO($dsn, DB_USER, DB_PASS, $options);
                } catch (PDOException $e2) {
                    $lastError = $e2;
                }
            }
        }
    }
    throw $lastError ?: new PDOException('Could not connect to MySQL/MariaDB');
}

try {
    $pdo = farmez_pdo_connect();
} catch (PDOException $e) {
    error_log('DB Connection failed: ' . $e->getMessage());

    if (defined('FARMEZ_DB_DIAGNOSTIC') && FARMEZ_DB_DIAGNOSTIC) {
        throw $e;
    }

    http_response_code(500);
    header('Content-Type: application/json');
    $message = 'Database connection failed. Please try again later.';
    if (FARMEZ_DB_DEV) {
        $message = 'Database connection failed: ' . $e->getMessage();
    }
    echo json_encode([
        'status'  => 'error',
        'message' => $message,
        'hint'    => FARMEZ_DB_DEV ? 'Open db_check.php in the browser for setup steps.' : null,
    ]);
    exit;
}
