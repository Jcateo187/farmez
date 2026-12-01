<?php

define('FARMEZ_MAX_DECLINE_ATTEMPTS', 2);

function adminNormalizeUploadPath(?string $path): ?string
{
    $path = trim((string) $path);
    if ($path === '') {
        return null;
    }
    $path = str_replace('\\', '/', $path);
    if (preg_match('#^https?://#i', $path)) {
        return $path;
    }
    if (strpos($path, 'uploads/') === 0) {
        return $path;
    }
    return 'uploads/' . ltrim($path, '/');
}

function adminEnsureUserColumns(PDO $pdo): void
{
    foreach (['agencies', 'clients'] as $table) {
        $hasVerified = $pdo->query("SHOW COLUMNS FROM {$table} LIKE 'is_verified'")->fetch();
        if (!$hasVerified) {
            $pdo->exec("ALTER TABLE {$table} ADD is_verified TINYINT(1) NOT NULL DEFAULT 0");
        }
        $hasStatus = $pdo->query("SHOW COLUMNS FROM {$table} LIKE 'status'")->fetch(PDO::FETCH_ASSOC);
        if (!$hasStatus) {
            $pdo->exec("ALTER TABLE {$table} ADD status VARCHAR(30) NOT NULL DEFAULT 'pending'");
        } else {
            if (isset($hasStatus['Type']) && stripos($hasStatus['Type'], 'enum') !== false) {
                $pdo->exec("ALTER TABLE {$table} MODIFY status VARCHAR(30) NOT NULL DEFAULT 'pending'");
            } elseif (isset($hasStatus['Type']) && preg_match('/varchar\((\d+)\)/i', $hasStatus['Type'], $m) && (int) $m[1] < 30) {
                $pdo->exec("ALTER TABLE {$table} MODIFY status VARCHAR(30) NOT NULL DEFAULT 'pending'");
            }
        }
        $hasReason = $pdo->query("SHOW COLUMNS FROM {$table} LIKE 'rejection_reason'")->fetch();
        if (!$hasReason) {
            $pdo->exec("ALTER TABLE {$table} ADD rejection_reason VARCHAR(255) NULL DEFAULT NULL");
        }
        $hasDeclineCount = $pdo->query("SHOW COLUMNS FROM {$table} LIKE 'decline_count'")->fetch();
        if (!$hasDeclineCount) {
            $pdo->exec("ALTER TABLE {$table} ADD decline_count INT NOT NULL DEFAULT 0");
        }
        $hasNotes = $pdo->query("SHOW COLUMNS FROM {$table} LIKE 'rejection_notes'")->fetch();
        if (!$hasNotes) {
            $pdo->exec("ALTER TABLE {$table} ADD rejection_notes TEXT NULL DEFAULT NULL");
        }
        $pdo->exec("UPDATE {$table} SET is_verified = 0 WHERE is_verified IS NULL");
        $pdo->exec("UPDATE {$table} SET status = 'pending' WHERE status IS NULL OR status = ''");
        $pdo->exec("UPDATE {$table} SET decline_count = 0 WHERE decline_count IS NULL");
        // Migrate legacy rejected status to needs_resubmission
        $pdo->exec("UPDATE {$table} SET status = 'needs_resubmission' WHERE status = 'rejected'");
    }

    // Client-only signup fields: residential address + land/title document
    $hasResidential = $pdo->query("SHOW COLUMNS FROM clients LIKE 'residential_address'")->fetch();
    if (!$hasResidential) {
        $pdo->exec("ALTER TABLE clients ADD residential_address VARCHAR(255) NULL DEFAULT NULL AFTER farm_location");
    }
    $hasTitleDoc = $pdo->query("SHOW COLUMNS FROM clients LIKE 'title_document'")->fetch();
    if (!$hasTitleDoc) {
        $pdo->exec("ALTER TABLE clients ADD title_document VARCHAR(255) NULL DEFAULT NULL AFTER id_document");
    }
    $hasSelfie = $pdo->query("SHOW COLUMNS FROM clients LIKE 'selfie_document'")->fetch();
    if (!$hasSelfie) {
        $pdo->exec("ALTER TABLE clients ADD selfie_document VARCHAR(255) NULL DEFAULT NULL AFTER id_document");
    }
}

function adminEnsureMessagesTable(PDO $pdo): void
{
    $pdo->exec("CREATE TABLE IF NOT EXISTS application_messages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_type ENUM('agency', 'client') NOT NULL,
        user_id INT NOT NULL,
        sender_role ENUM('admin', 'agency', 'client') NOT NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user (user_type, user_id)
    )");
}

function adminAllowedRejectReasons(): array
{
    return [
        'The photo is blurry',
        'The document is expired',
        'The document does not match the requirements',
    ];
}

function adminStatusAfterDecline(int $declineCount): string
{
    return $declineCount >= FARMEZ_MAX_DECLINE_ATTEMPTS ? 'application_failed' : 'needs_resubmission';
}

function adminCanResubmit(?string $status): bool
{
    $s = strtolower(trim((string) $status));
    return in_array($s, ['needs_resubmission', 'rejected'], true);
}

function adminCanChat(?string $status): bool
{
    return strtolower(trim((string) $status)) === 'application_failed';
}

function adminNormalizeRejectReason(?string $reason): string
{
    $reason = trim((string) $reason);
    if (!in_array($reason, adminAllowedRejectReasons(), true)) {
        throw new Exception('Invalid decline reason selected');
    }
    return $reason;
}

/**
 * Combine a predefined decline reason with optional free-text notes for storage/display.
 */
function adminFormatRejectReason(?string $reason, ?string $notes = null): string
{
    $normalized = adminNormalizeRejectReason($reason);
    $notes = trim((string) $notes);
    if ($notes === '') {
        return $normalized;
    }
    if (mb_strlen($notes) > 1000) {
        $notes = mb_substr($notes, 0, 1000);
    }
    return $normalized . ' — ' . $notes;
}

function adminTableExists(PDO $pdo, string $table): bool
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?'
    );
    $stmt->execute([$table]);
    return (int) $stmt->fetchColumn() > 0;
}

function adminEnsureAdminsTable(PDO $pdo): void
{
    $pdo->exec("CREATE TABLE IF NOT EXISTS admins (
        id INT AUTO_INCREMENT PRIMARY KEY,
        full_name VARCHAR(120) NOT NULL,
        email VARCHAR(120) NOT NULL UNIQUE,
        password VARCHAR(255) NOT NULL,
        role ENUM('admin', 'super_admin') NOT NULL DEFAULT 'admin',
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_by INT NULL,
        INDEX idx_role (role),
        INDEX idx_active (is_active)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    adminMigrateAdminsColumns($pdo);
    // Beta: do not create or reset admin@gmail.com / superadmin@gmail.com to 123456.
    // Staff accounts live in Firebase Auth. This MySQL table is unused by the live UI.
}

function adminAdminsHasColumn(PDO $pdo, string $column): bool
{
    if (!preg_match('/^[a-zA-Z0-9_]+$/', $column)) {
        return false;
    }

    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?'
    );
    $stmt->execute(['admins', $column]);
    return (int) $stmt->fetchColumn() > 0;
}

/** Add columns when admins table predates the super-admin schema. */
function adminMigrateAdminsColumns(PDO $pdo): void
{
    if (!adminTableExists($pdo, 'admins')) {
        return;
    }

    if (!adminAdminsHasColumn($pdo, 'full_name')) {
        if (adminAdminsHasColumn($pdo, 'name')) {
            $pdo->exec("ALTER TABLE admins ADD full_name VARCHAR(120) NOT NULL DEFAULT '' AFTER id");
            $pdo->exec('UPDATE admins SET full_name = name WHERE full_name = \'\' OR full_name IS NULL');
        } else {
            $pdo->exec("ALTER TABLE admins ADD full_name VARCHAR(120) NOT NULL DEFAULT '' AFTER id");
        }
    }

    if (!adminAdminsHasColumn($pdo, 'email')) {
        $pdo->exec("ALTER TABLE admins ADD email VARCHAR(120) NULL AFTER full_name");
    }

    if (!adminAdminsHasColumn($pdo, 'password')) {
        $pdo->exec("ALTER TABLE admins ADD password VARCHAR(255) NOT NULL DEFAULT '' AFTER email");
    }

    if (!adminAdminsHasColumn($pdo, 'role')) {
        $pdo->exec("ALTER TABLE admins ADD role ENUM('admin', 'super_admin') NOT NULL DEFAULT 'admin' AFTER password");
        $pdo->exec("UPDATE admins SET role = 'admin' WHERE role IS NULL OR role = ''");
    }

    if (!adminAdminsHasColumn($pdo, 'is_active')) {
        $pdo->exec('ALTER TABLE admins ADD is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER role');
    }

    if (!adminAdminsHasColumn($pdo, 'created_at')) {
        $pdo->exec('ALTER TABLE admins ADD created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP AFTER is_active');
    }

    if (!adminAdminsHasColumn($pdo, 'created_by')) {
        $pdo->exec('ALTER TABLE admins ADD created_by INT NULL AFTER created_at');
    }

    adminMigrateLegacyUsername($pdo);

    // Normalize email uniqueness when upgrading legacy tables
    if (adminAdminsHasColumn($pdo, 'email')) {
        $emailCol = $pdo->query("SHOW COLUMNS FROM admins LIKE 'email'")->fetch(PDO::FETCH_ASSOC);
        if ($emailCol && stripos($emailCol['Key'] ?? '', 'UNI') === false) {
            try {
                $pdo->exec('ALTER TABLE admins ADD UNIQUE INDEX uniq_admin_email (email)');
            } catch (PDOException $e) {
                // Ignore if duplicate emails exist; login still works by email lookup
            }
        }
    }
}

function adminDeriveUsername(string $email): string
{
    $email = trim(strtolower($email));
    $local = strstr($email, '@', true);
    if ($local === false || $local === '') {
        $local = 'admin';
    }
    $sanitized = preg_replace('/[^a-z0-9._-]/', '', $local);
    if ($sanitized === '') {
        $sanitized = 'admin';
    }
    return substr($sanitized, 0, 50);
}

function adminUniqueUsername(PDO $pdo, string $email, ?int $excludeId = null): string
{
    $base = adminDeriveUsername($email);
    $candidate = $base;
    $suffix = 1;

    while (true) {
        $sql = 'SELECT id FROM admins WHERE username = :username';
        $params = [':username' => $candidate];
        if ($excludeId !== null) {
            $sql .= ' AND id != :id';
            $params[':id'] = $excludeId;
        }
        $sql .= ' LIMIT 1';

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        if (!$stmt->fetch(PDO::FETCH_ASSOC)) {
            return $candidate;
        }

        $tail = '_' . $suffix;
        $candidate = substr($base, 0, max(1, 50 - strlen($tail))) . $tail;
        $suffix++;
    }
}

/** Backfill legacy username column so UNIQUE constraints are not violated by empty strings. */
function adminMigrateLegacyUsername(PDO $pdo): void
{
    if (!adminAdminsHasColumn($pdo, 'username')) {
        return;
    }

    $rows = $pdo->query('SELECT id, email, username FROM admins')->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as $row) {
        $username = trim((string) ($row['username'] ?? ''));
        if ($username !== '') {
            continue;
        }

        $email = trim((string) ($row['email'] ?? ''));
        $seed = $email !== '' ? $email : ('admin_' . (int) $row['id'] . '@farmez.local');
        $newUsername = adminUniqueUsername($pdo, $seed, (int) $row['id']);

        $upd = $pdo->prepare('UPDATE admins SET username = :username WHERE id = :id');
        $upd->execute([
            ':username' => $newUsername,
            ':id' => (int) $row['id'],
        ]);
    }
}

function adminAdminNameColumn(PDO $pdo): string
{
    if (adminAdminsHasColumn($pdo, 'full_name')) {
        return 'full_name';
    }
    if (adminAdminsHasColumn($pdo, 'name')) {
        return 'name';
    }
    return 'full_name';
}

function adminNormalizeRole(?string $role): string
{
    $role = strtolower(trim((string) $role));
    if ($role === 'super_admin' || $role === 'superadmin') {
        return 'super_admin';
    }
    return 'admin';
}

function adminFindByLogin(PDO $pdo, string $identifier): ?array
{
    adminEnsureAdminsTable($pdo);
    $identifier = trim($identifier);
    if ($identifier === '') {
        return null;
    }

    $nameCol = adminAdminNameColumn($pdo);
    $sql = "SELECT id, {$nameCol} AS full_name, email, password, role, is_active
            FROM admins WHERE email = :identifier";
    if (adminAdminsHasColumn($pdo, 'username')) {
        $sql .= ' OR username = :identifier2';
    }
    $sql .= ' LIMIT 1';

    $stmt = $pdo->prepare($sql);
    $params = [':identifier' => $identifier];
    if (adminAdminsHasColumn($pdo, 'username')) {
        $params[':identifier2'] = $identifier;
    }
    $stmt->execute($params);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    if ($row) {
        $row['role'] = adminNormalizeRole($row['role'] ?? 'admin');
        $row['is_active'] = (int) ($row['is_active'] ?? 1);
    }

    return $row ?: null;
}

function adminVerifyAdminLogin(PDO $pdo, string $identifier, string $plainPassword, string $expectedRole = 'admin'): array
{
    $admin = adminFindByLogin($pdo, $identifier);
    if (!$admin || !(int) $admin['is_active']) {
        throw new Exception('Created account could not be found for login');
    }
    if ($admin['role'] !== adminNormalizeRole($expectedRole)) {
        throw new Exception('Created account has the wrong role for admin login');
    }
    if (!password_verify($plainPassword, $admin['password'])) {
        throw new Exception('Created account password verification failed');
    }
    return $admin;
}

function adminInsertAdminRecord(PDO $pdo, string $fullName, string $email, string $passwordHash, string $role = 'admin', ?int $createdBy = null): int
{
    $nameCol = adminAdminNameColumn($pdo);
    $columns = [$nameCol, 'email', 'password', 'role', 'is_active'];
    $placeholders = [':admin_name', ':email', ':password', ':role', '1'];
    $params = [
        ':admin_name' => $fullName,
        ':email' => trim($email),
        ':password' => $passwordHash,
        ':role' => adminNormalizeRole($role),
    ];

    if ($nameCol === 'full_name' && adminAdminsHasColumn($pdo, 'name')) {
        $columns[] = 'name';
        $placeholders[] = ':legacy_name';
        $params[':legacy_name'] = $fullName;
    }

    if (adminAdminsHasColumn($pdo, 'username')) {
        $columns[] = 'username';
        $placeholders[] = ':username';
        $params[':username'] = adminUniqueUsername($pdo, $email);
    }

    if ($createdBy !== null && adminAdminsHasColumn($pdo, 'created_by')) {
        $columns[] = 'created_by';
        $placeholders[] = ':created_by';
        $params[':created_by'] = $createdBy;
    }

    $sql = sprintf(
        'INSERT INTO admins (%s) VALUES (%s)',
        implode(', ', $columns),
        implode(', ', $placeholders)
    );
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);

    return (int) $pdo->lastInsertId();
}

function adminUpdateAdminByEmail(PDO $pdo, string $email, string $fullName, string $passwordHash, string $role): void
{
    $nameCol = adminAdminNameColumn($pdo);
    $sets = [
        "{$nameCol} = :admin_name",
        'password = :password',
        'role = :role',
        'is_active = 1',
    ];
    $params = [
        ':admin_name' => $fullName,
        ':password' => $passwordHash,
        ':role' => adminNormalizeRole($role),
        ':email' => trim($email),
    ];

    if ($nameCol === 'full_name' && adminAdminsHasColumn($pdo, 'name')) {
        $sets[] = 'name = :legacy_name';
        $params[':legacy_name'] = $fullName;
    }

    if (adminAdminsHasColumn($pdo, 'username')) {
        $idStmt = $pdo->prepare('SELECT id FROM admins WHERE email = :email LIMIT 1');
        $idStmt->execute([':email' => trim($email)]);
        $row = $idStmt->fetch(PDO::FETCH_ASSOC);
        if ($row) {
            $sets[] = 'username = :username';
            $params[':username'] = adminUniqueUsername($pdo, $email, (int) $row['id']);
        }
    }

    $sql = 'UPDATE admins SET ' . implode(', ', $sets) . ' WHERE email = :email';
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
}

function adminEnsureDefaultAccount(PDO $pdo, string $name, string $email, string $plainPassword, string $role): void
{
    $hash = password_hash($plainPassword, PASSWORD_DEFAULT);
    $stmt = $pdo->prepare('SELECT id FROM admins WHERE email = :email LIMIT 1');
    $stmt->execute([':email' => $email]);
    $existing = $stmt->fetch(PDO::FETCH_ASSOC);

    if ($existing) {
        return;
    }

    adminInsertAdminRecord($pdo, $name, $email, $hash, $role);
}

function adminFindByEmail(PDO $pdo, string $email): ?array
{
    return adminFindByLogin($pdo, $email);
}

function adminRequireRole(PDO $pdo, int $adminId, array $allowedRoles): array
{
    adminEnsureAdminsTable($pdo);
    $stmt = $pdo->prepare(
        'SELECT id, full_name, email, role, is_active FROM admins WHERE id = :id LIMIT 1'
    );
    $stmt->execute([':id' => $adminId]);
    $admin = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$admin || !(int) $admin['is_active']) {
        throw new Exception('Unauthorized');
    }
    if (!in_array($admin['role'], $allowedRoles, true)) {
        throw new Exception('Insufficient permissions');
    }
    return $admin;
}
