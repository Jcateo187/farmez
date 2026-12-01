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
    adminEnsureUserColumns($pdo);
    adminEnsureAdminsTable($pdo);

    $users = [];

    $stmt = $pdo->query(
        "SELECT id, full_name AS name, email, contact AS phone, status, created_at, 'client' AS type
         FROM clients ORDER BY created_at DESC"
    );
    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $users[] = $row;
    }

    $stmt = $pdo->query(
        "SELECT id, agency_name AS name, email, contact_number AS phone, status, created_at, 'agency' AS type
         FROM agencies ORDER BY created_at DESC"
    );
    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $users[] = $row;
    }

    $stmt = $pdo->query(
        "SELECT id, full_name AS name, email, '' AS phone, role AS status, created_at, 'admin' AS type
         FROM admins ORDER BY created_at DESC"
    );
    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $users[] = $row;
    }

    usort($users, function ($a, $b) {
        return strtotime($b['created_at']) - strtotime($a['created_at']);
    });

    echo json_encode([
        'status' => 'success',
        'data' => $users,
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage(),
    ]);
}
