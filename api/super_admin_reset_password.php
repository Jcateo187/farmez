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

    $userType = trim($_POST['user_type'] ?? '');
    $userId = (int) ($_POST['user_id'] ?? 0);
    $newPassword = $_POST['new_password'] ?? '';

    if (!in_array($userType, ['client', 'agency', 'admin'], true)) {
        throw new Exception('Invalid user type');
    }

    if ($userId <= 0) {
        throw new Exception('Invalid user ID');
    }

    if (strlen($newPassword) < 6) {
        throw new Exception('Password must be at least 6 characters');
    }

    $hash = password_hash($newPassword, PASSWORD_DEFAULT);

    if ($userType === 'client') {
        adminEnsureUserColumns($pdo);
        $stmt = $pdo->prepare('UPDATE clients SET password = :password WHERE id = :id');
    } elseif ($userType === 'agency') {
        adminEnsureUserColumns($pdo);
        $stmt = $pdo->prepare('UPDATE agencies SET password = :password WHERE id = :id');
    } else {
        adminEnsureAdminsTable($pdo);
        if ($userId === $superAdminId) {
            throw new Exception('Use your profile settings to change your own super admin password');
        }
        $check = $pdo->prepare('SELECT role FROM admins WHERE id = :id LIMIT 1');
        $check->execute([':id' => $userId]);
        $target = $check->fetch(PDO::FETCH_ASSOC);
        if (!$target) {
            throw new Exception('Admin account not found');
        }
        if ($target['role'] === 'super_admin') {
            throw new Exception('Cannot reset another super admin password from this panel');
        }
        $stmt = $pdo->prepare('UPDATE admins SET password = :password WHERE id = :id');
    }

    $stmt->execute([':password' => $hash, ':id' => $userId]);
    if ($stmt->rowCount() === 0) {
        throw new Exception('User not found');
    }

    echo json_encode([
        'status' => 'success',
        'message' => 'Password updated successfully',
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage(),
    ]);
}
