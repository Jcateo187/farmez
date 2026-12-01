<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);

// #region agent log
$__debugLog = dirname(__DIR__) . '/debug-172745.log';
$__agentLog = function ($location, $message, $data, $hypothesisId) use ($__debugLog) {
    file_put_contents($__debugLog, json_encode(['sessionId' => '172745', 'location' => $location, 'message' => $message, 'data' => $data, 'timestamp' => round(microtime(true) * 1000), 'hypothesisId' => $hypothesisId, 'runId' => 'post-fix']) . "\n", FILE_APPEND);
};
// #endregion

include '../db.php';

function ensureAgencyLocationColumns(PDO $pdo): void
{
    $hasLatitude = $pdo->query("SHOW COLUMNS FROM agencies LIKE 'latitude'")->fetch();
    if (!$hasLatitude) {
        $pdo->exec('ALTER TABLE agencies ADD latitude DECIMAL(10,8) NULL, ADD longitude DECIMAL(11,8) NULL');
    }
    $hasVerified = $pdo->query("SHOW COLUMNS FROM agencies LIKE 'is_verified'")->fetch();
    if (!$hasVerified) {
        $pdo->exec("ALTER TABLE agencies ADD is_verified TINYINT(1) NOT NULL DEFAULT 0, ADD status VARCHAR(20) NOT NULL DEFAULT 'pending'");
    }
}

try {
    // #region agent log
    $__agentLog('register_agency.php:entry', 'POST received', ['method' => $_SERVER['REQUEST_METHOD'], 'hasIdUpload' => isset($_FILES['idUpload']), 'hasClearance' => isset($_FILES['clearanceUpload']), 'emailLen' => strlen($_POST['email'] ?? '')], 'H3');
    // #endregion
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        throw new Exception('Invalid request method');
    }

    $agencyName = $_POST['agencyName'] ?? '';
    $contactNumber = $_POST['contactNumber'] ?? '';
    $email = $_POST['email'] ?? '';
    $password = $_POST['password'] ?? '';
    $serviceAreas = $_POST['serviceAreas'] ?? '[]';
    $jobTypes = $_POST['jobTypes'] ?? '[]';
    $latitude = $_POST['latitude'] ?? null;
    $longitude = $_POST['longitude'] ?? null;

    if (empty($agencyName) || empty($contactNumber) || empty($email) || empty($password)) {
        throw new Exception('Missing required fields');
    }

    if (!isset($_FILES['idUpload']) || $_FILES['idUpload']['error'] !== UPLOAD_ERR_OK) {
        throw new Exception('Agency ID document is required');
    }
    if (!isset($_FILES['clearanceUpload']) || $_FILES['clearanceUpload']['error'] !== UPLOAD_ERR_OK) {
        throw new Exception('Barangay Clearance document is required');
    }

    $uploadDir = '../uploads/';
    if (!is_dir($uploadDir)) {
        mkdir($uploadDir, 0755, true);
    }

    $idFile = $_FILES['idUpload'];
    $idExt = pathinfo($idFile['name'], PATHINFO_EXTENSION);
    $idFileName = 'agency_id_' . time() . '_' . uniqid() . '.' . $idExt;
    $idTargetPath = $uploadDir . $idFileName;

    if (!move_uploaded_file($idFile['tmp_name'], $idTargetPath)) {
        throw new Exception('Failed to save Agency ID document');
    }

    $clearanceFile = $_FILES['clearanceUpload'];
    $clearanceExt = pathinfo($clearanceFile['name'], PATHINFO_EXTENSION);
    $clearanceFileName = 'agency_clearance_' . time() . '_' . uniqid() . '.' . $clearanceExt;
    $clearanceTargetPath = $uploadDir . $clearanceFileName;

    if (!move_uploaded_file($clearanceFile['tmp_name'], $clearanceTargetPath)) {
        throw new Exception('Failed to save Barangay Clearance document');
    }

    ensureAgencyLocationColumns($pdo);

    $hashed_password = password_hash($password, PASSWORD_DEFAULT);

    $sql = "INSERT INTO agencies (agency_name, contact_number, email, password, service_areas, job_types, id_document, clearance_document, latitude, longitude, is_verified, status) 
            VALUES (:agency_name, :contact_number, :email, :password, :service_areas, :job_types, :id_document, :clearance_document, :latitude, :longitude, 0, 'pending')";

    $stmt = $pdo->prepare($sql);
    $result = $stmt->execute([
        ':agency_name' => trim($agencyName),
        ':contact_number' => trim($contactNumber),
        ':email' => trim($email),
        ':password' => $hashed_password,
        ':service_areas' => $serviceAreas,
        ':job_types' => $jobTypes,
        ':id_document' => 'uploads/' . $idFileName,
        ':clearance_document' => 'uploads/' . $clearanceFileName,
        ':latitude' => $latitude,
        ':longitude' => $longitude
    ]);

    if (!$result) {
        throw new Exception('Database insert failed');
    }

    // #region agent log
    $__agentLog('register_agency.php:success', 'Insert succeeded', ['agencyName' => trim($agencyName)], 'H3');
    // #endregion

    echo json_encode([
        'status' => 'success',
        'message' => 'Agency registration successful!'
    ]);
} catch (PDOException $e) {
    // #region agent log
    $__agentLog('register_agency.php:pdo', 'PDOException', ['code' => $e->getCode(), 'message' => $e->getMessage()], 'H3');
    // #endregion
    error_log('PDO Error: ' . $e->getMessage());
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => 'Database error: ' . $e->getMessage()
    ]);
} catch (Exception $e) {
    // #region agent log
    $__agentLog('register_agency.php:exception', 'Exception', ['message' => $e->getMessage()], 'H3');
    // #endregion
    error_log('Exception: ' . $e->getMessage());
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage()
    ]);
}
