<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/admin_db_helpers.php';

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        throw new Exception('Invalid request method');
    }

    $data = json_decode(file_get_contents('php://input'), true) ?: [];
    $email = trim($data['email'] ?? $_POST['email'] ?? '');
    $password = $data['password'] ?? $_POST['password'] ?? '';
    $expectedRole = trim($data['role'] ?? $_POST['role'] ?? '');

    if ($email === '' || $password === '') {
        throw new Exception('Email and password are required');
    }

    if (!in_array($expectedRole, ['admin', 'super_admin'], true)) {
        throw new Exception('Invalid portal role selected');
    }

    adminEnsureAdminsTable($pdo);
    $admin = adminFindByLogin($pdo, $email);

    if (!$admin || !(int) $admin['is_active']) {
        throw new Exception('Invalid credentials');
    }

    $accountRole = adminNormalizeRole($admin['role'] ?? 'admin');
    if ($accountRole !== adminNormalizeRole($expectedRole)) {
        throw new Exception('This account is not registered for the selected portal');
    }

    if (!password_verify($password, $admin['password'])) {
        throw new Exception('Invalid credentials');
    }

    echo json_encode([
        'status' => 'success',
        'message' => 'Login successful',
        'user' => [
            'id' => (int) $admin['id'],
            'name' => $admin['full_name'],
            'email' => $admin['email'],
            'role' => $accountRole,
        ],
    ]);
} catch (Exception $e) {
    http_response_code(401);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage(),
    ]);
}
