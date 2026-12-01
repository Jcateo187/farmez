<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/admin_db_helpers.php';

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
        throw new Exception('Invalid request method');
    }

    $superAdminId = (int) ($_GET['super_admin_id'] ?? 0);
    adminRequireRole($pdo, $superAdminId, ['super_admin']);
    adminEnsureAdminsTable($pdo);

    $stmt = $pdo->query(
        "SELECT id, full_name, email, role, is_active, created_at
         FROM admins ORDER BY created_at DESC"
    );
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as &$row) {
        $row['id'] = (int) $row['id'];
        $row['is_active'] = (int) $row['is_active'];
    }
    unset($row);

    echo json_encode([
        'status' => 'success',
        'data' => $rows,
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage(),
    ]);
}
