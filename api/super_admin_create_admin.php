<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/admin_db_helpers.php';

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        throw new Exception('Invalid request method');
    }

    $superAdminId = (int) ($_POST['super_admin_id'] ?? 0);
    adminRequireRole($pdo, $superAdminId, ['super_admin']);
    adminEnsureAdminsTable($pdo);

    $fullName = trim($_POST['full_name'] ?? '');
    $email = trim($_POST['email'] ?? '');
    $password = $_POST['password'] ?? '';

    if ($fullName === '' || $email === '' || $password === '') {
        throw new Exception('Full name, email, and password are required');
    }

    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new Exception('Invalid email address');
    }

    if (strlen($password) < 6) {
        throw new Exception('Password must be at least 6 characters');
    }

    $exists = $pdo->prepare('SELECT id FROM admins WHERE email = :email LIMIT 1');
    $exists->execute([':email' => $email]);
    if ($exists->fetch()) {
        throw new Exception('An admin account with this email already exists');
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    $newId = adminInsertAdminRecord($pdo, $fullName, $email, $hash, 'admin', $superAdminId);
    adminVerifyAdminLogin($pdo, $email, $password, 'admin');

    echo json_encode([
        'status' => 'success',
        'message' => 'Admin account created and verified. Log out, then sign in with Admin portal selected.',
        'data' => [
            'id' => $newId,
            'full_name' => $fullName,
            'email' => $email,
            'role' => 'admin',
            'login_role' => 'admin',
        ],
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage(),
    ]);
}
