<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/admin_db_helpers.php';

adminEnsureUserColumns($pdo);

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        throw new Exception('Invalid request method');
    }

    $id = $_POST['id'] ?? null;
    $role = $_POST['role'] ?? null;

    if (!$id || !$role) {
        throw new Exception('Missing account ID or role');
    }

    if ($role === 'agency') {
        $table = 'agencies';
        if (!isset($_FILES['idUpload']) || $_FILES['idUpload']['error'] !== UPLOAD_ERR_OK) {
            throw new Exception('Valid ID document is required');
        }
        if (!isset($_FILES['clearanceUpload']) || $_FILES['clearanceUpload']['error'] !== UPLOAD_ERR_OK) {
            throw new Exception('Barangay clearance document is required');
        }
    } elseif ($role === 'client') {
        $table = 'clients';
        if (!isset($_FILES['idUpload']) || $_FILES['idUpload']['error'] !== UPLOAD_ERR_OK) {
            throw new Exception('Valid ID document is required');
        }
    } else {
        throw new Exception('Invalid role');
    }

    $stmt = $pdo->prepare("SELECT id, status FROM {$table} WHERE id = :id");
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$row) {
        throw new Exception('Account not found');
    }

    $currentStatus = strtolower($row['status'] ?? 'pending');
    if ($currentStatus === 'rejected') {
        $currentStatus = 'needs_resubmission';
    }
    if ($currentStatus !== 'needs_resubmission') {
        throw new Exception('Only applications that need re-submission can re-submit documents');
    }

    $uploadDir = '../uploads/';
    if (!is_dir($uploadDir)) {
        mkdir($uploadDir, 0755, true);
    }

    if ($role === 'agency') {
        $idFile = $_FILES['idUpload'];
        $idExt = pathinfo($idFile['name'], PATHINFO_EXTENSION);
        $idFileName = 'agency_id_resubmit_' . time() . '_' . uniqid() . '.' . $idExt;
        if (!move_uploaded_file($idFile['tmp_name'], $uploadDir . $idFileName)) {
            throw new Exception('Failed to save ID document');
        }

        $clearanceFile = $_FILES['clearanceUpload'];
        $clearanceExt = pathinfo($clearanceFile['name'], PATHINFO_EXTENSION);
        $clearanceFileName = 'agency_clearance_resubmit_' . time() . '_' . uniqid() . '.' . $clearanceExt;
        if (!move_uploaded_file($clearanceFile['tmp_name'], $uploadDir . $clearanceFileName)) {
            throw new Exception('Failed to save clearance document');
        }

        $sql = "UPDATE agencies SET id_document = :id_document, clearance_document = :clearance_document,
                is_verified = 0, status = 'pending', rejection_reason = NULL WHERE id = :id";
        $stmt = $pdo->prepare($sql);
        $stmt->execute([
            ':id_document' => 'uploads/' . $idFileName,
            ':clearance_document' => 'uploads/' . $clearanceFileName,
            ':id' => $id
        ]);
    } else {
        $idFile = $_FILES['idUpload'];
        $idExt = pathinfo($idFile['name'], PATHINFO_EXTENSION);
        $idFileName = 'client_id_resubmit_' . time() . '_' . uniqid() . '.' . $idExt;
        if (!move_uploaded_file($idFile['tmp_name'], $uploadDir . $idFileName)) {
            throw new Exception('Failed to save ID document');
        }

        $sql = "UPDATE clients SET id_document = :id_document, is_verified = 0, status = 'pending', rejection_reason = NULL WHERE id = :id";
        $stmt = $pdo->prepare($sql);
        $stmt->execute([
            ':id_document' => 'uploads/' . $idFileName,
            ':id' => $id
        ]);
    }

    echo json_encode([
        'status' => 'success',
        'message' => 'Documents re-submitted. Your account is pending admin review again.'
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage()
    ]);
}
