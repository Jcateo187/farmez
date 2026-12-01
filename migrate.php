<?php
include 'db.php';
try {
    $pdo->exec("ALTER TABLE agencies ADD latitude DECIMAL(10,8) NULL, ADD longitude DECIMAL(11,8) NULL");
    echo "Added lat/lng to agencies.\n";
} catch (Exception $e) {
    echo "Agencies: " . $e->getMessage() . "\n";
}

try {
    $pdo->exec("ALTER TABLE clients ADD agency_id INT NULL, ADD latitude DECIMAL(10,8) NULL, ADD longitude DECIMAL(11,8) NULL");
    echo "Added agency_id, lat, lng to clients.\n";
} catch (Exception $e) {
    echo "Clients: " . $e->getMessage() . "\n";
}

try {
    $pdo->exec("ALTER TABLE clients ADD FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE SET NULL");
    echo "Added foreign key to clients.\n";
} catch (Exception $e) {
    echo "FK: " . $e->getMessage() . "\n";
}

foreach (['agencies', 'clients'] as $table) {
    try {
        $hasVerified = $pdo->query("SHOW COLUMNS FROM {$table} LIKE 'is_verified'")->fetch();
        if (!$hasVerified) {
            $pdo->exec("ALTER TABLE {$table} ADD is_verified TINYINT(1) NOT NULL DEFAULT 0");
            echo "Added is_verified to {$table}.\n";
        }
        $hasStatus = $pdo->query("SHOW COLUMNS FROM {$table} LIKE 'status'")->fetch();
        if (!$hasStatus) {
            $pdo->exec("ALTER TABLE {$table} ADD status VARCHAR(20) NOT NULL DEFAULT 'pending'");
            echo "Added status to {$table}.\n";
        }
        $pdo->exec("UPDATE {$table} SET is_verified = 0 WHERE is_verified IS NULL");
        $pdo->exec("UPDATE {$table} SET status = 'pending' WHERE status IS NULL OR status = ''");
        echo "Backfilled pending status on {$table}.\n";
    } catch (Exception $e) {
        echo "{$table} verification cols: " . $e->getMessage() . "\n";
    }
}
?>
