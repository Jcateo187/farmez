<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/posting_db_helpers.php';

try {
    postingEnsureTables($pdo);

    $agencies = postingFetchVerifiedAgencies($pdo);

    echo json_encode([
        'status' => 'success',
        'data' => $agencies,
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}
