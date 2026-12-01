<?php
include __DIR__ . '/db.php';
header('Content-Type: text/plain');

foreach (['agencies', 'clients', 'labor_requests'] as $t) {
    echo "=== {$t} ===\n";
    try {
        $r = $pdo->query("SHOW CREATE TABLE `{$t}`")->fetch(PDO::FETCH_NUM);
        echo ($r[1] ?? 'not found') . "\n\n";
    } catch (Exception $e) {
        echo 'MISSING: ' . $e->getMessage() . "\n\n";
    }
}

echo "=== clients.id column ===\n";
print_r($pdo->query("SHOW COLUMNS FROM clients LIKE 'id'")->fetch(PDO::FETCH_ASSOC));
echo "\n=== labor_requests.client_id column ===\n";
print_r($pdo->query("SHOW COLUMNS FROM labor_requests LIKE 'client_id'")->fetch(PDO::FETCH_ASSOC));
