<?php
/**
 * Fix and create posting marketplace tables.
 * Open in browser: http://localhost/farmez-main/farmez/migrate_posting.php
 */
include __DIR__ . '/db.php';
require_once __DIR__ . '/api/posting_db_helpers.php';

header('Content-Type: text/plain; charset=utf-8');

try {
    echo "FarmEZ posting migration\n";
    echo "========================\n\n";

    foreach (['agencies', 'clients'] as $table) {
        if (postingTableExists($pdo, $table)) {
            $pdo->exec("ALTER TABLE `{$table}` ENGINE=InnoDB");
            echo "OK: {$table} set to InnoDB\n";
        } else {
            echo "WARN: {$table} table not found — run init.sql first\n";
        }
    }

    // Drop broken partial table from failed FK create (no data loss if empty/new)
    if (postingTableExists($pdo, 'labor_requests')) {
        $fkCount = $pdo->query(
            "SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
             WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'labor_requests' AND CONSTRAINT_TYPE = 'FOREIGN KEY'"
        )->fetchColumn();
        if ((int) $fkCount === 0) {
            echo "INFO: labor_requests exists without FKs — recreating...\n";
            $pdo->exec('DROP TABLE IF EXISTS job_matches');
            $pdo->exec('DROP TABLE IF EXISTS labor_requests');
        }
    }

    postingEnsureTables($pdo);

    echo "\nDone. Tables ready:\n";
    echo "  - labor_requests\n";
    echo "  - job_matches\n";
    echo "  - agency_listings\n";
} catch (Exception $e) {
    http_response_code(500);
    echo 'Migration failed: ' . $e->getMessage() . "\n";
}
