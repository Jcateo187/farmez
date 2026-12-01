<?php

/**
 * FarmEZ labor marketplace tables — labor requests (client job posts) & agency listings (worker/service posts)
 */
function postingTableExists(PDO $pdo, string $table): bool
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?'
    );
    $stmt->execute([$table]);
    return (int) $stmt->fetchColumn() > 0;
}

function postingEnsureWorkerColumns(PDO $pdo): void
{
    if (!postingTableExists($pdo, 'workers')) {
        return;
    }
    $cols = $pdo->query('SHOW COLUMNS FROM workers')->fetchAll(PDO::FETCH_COLUMN);
    if (!in_array('is_available', $cols, true)) {
        $pdo->exec('ALTER TABLE workers ADD is_available TINYINT(1) NOT NULL DEFAULT 1');
    }
    if (!in_array('status', $cols, true)) {
        $pdo->exec("ALTER TABLE workers ADD status VARCHAR(30) NOT NULL DEFAULT 'active'");
    }
}

function postingParentTableReady(PDO $pdo, string $table): bool
{
    if (!postingTableExists($pdo, $table)) {
        return false;
    }
    $pdo->exec("ALTER TABLE `{$table}` ENGINE=InnoDB");
    return true;
}

function postingForeignKeyExists(PDO $pdo, string $table, string $constraint): bool
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
         WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? AND CONSTRAINT_TYPE = \'FOREIGN KEY\''
    );
    $stmt->execute([$table, $constraint]);
    return (int) $stmt->fetchColumn() > 0;
}

function postingAddForeignKey(PDO $pdo, string $sql, string $table, string $constraint): void
{
    if (postingForeignKeyExists($pdo, $table, $constraint)) {
        return;
    }
    try {
        $pdo->exec($sql);
    } catch (PDOException $e) {
        error_log("FK skip {$constraint}: " . $e->getMessage());
    }
}

function postingEnsureTables(PDO $pdo): void
{
    postingEnsureWorkerColumns($pdo);

    $clientsReady = postingParentTableReady($pdo, 'clients');
    $agenciesReady = postingParentTableReady($pdo, 'agencies');

    $pdo->exec("CREATE TABLE IF NOT EXISTS labor_requests (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        client_id INT UNSIGNED NOT NULL,
        title VARCHAR(200) NOT NULL,
        work_type VARCHAR(150) NULL,
        skills TEXT NULL,
        farm_category VARCHAR(80) NULL,
        workers_needed INT NOT NULL DEFAULT 1,
        workers_assigned INT NOT NULL DEFAULT 0,
        deployment_status VARCHAR(80) NOT NULL DEFAULT 'Not Yet Assigned',
        location VARCHAR(200) NULL,
        latitude DECIMAL(10,8) NULL,
        longitude DECIMAL(11,8) NULL,
        start_date DATE NULL,
        duration_weeks INT NULL,
        hourly_rate DECIMAL(8,2) NULL,
        notes TEXT NULL,
        status VARCHAR(40) NOT NULL DEFAULT 'Matching Agencies',
        selected_agency_id INT UNSIGNED NULL,
        date_posted DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_lr_client (client_id),
        INDEX idx_lr_status (status),
        INDEX idx_lr_agency (selected_agency_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    postingFixUnsignedFkColumns($pdo, 'labor_requests', [
        'id' => 'INT UNSIGNED NOT NULL AUTO_INCREMENT',
        'client_id' => 'INT UNSIGNED NOT NULL',
        'selected_agency_id' => 'INT UNSIGNED NULL',
    ]);

    if ($clientsReady) {
        postingAddForeignKey(
            $pdo,
            'ALTER TABLE labor_requests ADD CONSTRAINT fk_lr_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE',
            'labor_requests',
            'fk_lr_client'
        );
    }
    if ($agenciesReady) {
        postingAddForeignKey(
            $pdo,
            'ALTER TABLE labor_requests ADD CONSTRAINT fk_lr_agency FOREIGN KEY (selected_agency_id) REFERENCES agencies(id) ON DELETE SET NULL',
            'labor_requests',
            'fk_lr_agency'
        );
    }

    $pdo->exec("CREATE TABLE IF NOT EXISTS job_matches (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        labor_request_id INT UNSIGNED NOT NULL,
        agency_id INT UNSIGNED NOT NULL,
        compatibility_score DECIMAL(5,2) NOT NULL DEFAULT 0,
        match_rank TINYINT NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_request_agency (labor_request_id, agency_id),
        INDEX idx_jm_request (labor_request_id),
        INDEX idx_jm_agency (agency_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    postingFixUnsignedFkColumns($pdo, 'job_matches', [
        'id' => 'INT UNSIGNED NOT NULL AUTO_INCREMENT',
        'labor_request_id' => 'INT UNSIGNED NOT NULL',
        'agency_id' => 'INT UNSIGNED NOT NULL',
    ]);

    if (postingTableExists($pdo, 'labor_requests')) {
        postingAddForeignKey(
            $pdo,
            'ALTER TABLE job_matches ADD CONSTRAINT fk_jm_request FOREIGN KEY (labor_request_id) REFERENCES labor_requests(id) ON DELETE CASCADE',
            'job_matches',
            'fk_jm_request'
        );
    }
    if ($agenciesReady) {
        postingAddForeignKey(
            $pdo,
            'ALTER TABLE job_matches ADD CONSTRAINT fk_jm_agency FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE',
            'job_matches',
            'fk_jm_agency'
        );
    }

    $pdo->exec("CREATE TABLE IF NOT EXISTS agency_listings (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        agency_id INT UNSIGNED NOT NULL,
        title VARCHAR(200) NOT NULL,
        description TEXT NULL,
        service_types TEXT NULL,
        workers_available INT NOT NULL DEFAULT 0,
        hourly_rate_min DECIMAL(8,2) NULL,
        hourly_rate_max DECIMAL(8,2) NULL,
        service_area VARCHAR(200) NULL,
        latitude DECIMAL(10,8) NULL,
        longitude DECIMAL(11,8) NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'active',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_al_agency (agency_id),
        INDEX idx_al_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    postingFixUnsignedFkColumns($pdo, 'agency_listings', [
        'id' => 'INT UNSIGNED NOT NULL AUTO_INCREMENT',
        'agency_id' => 'INT UNSIGNED NOT NULL',
    ]);

    if ($agenciesReady) {
        postingAddForeignKey(
            $pdo,
            'ALTER TABLE agency_listings ADD CONSTRAINT fk_al_agency FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE',
            'agency_listings',
            'fk_al_agency'
        );
    }

    postingEnsureColumn($pdo, 'labor_requests', 'end_date', 'DATE NULL');
    postingEnsureColumn($pdo, 'labor_requests', 'start_time', 'TIME NULL');
    postingEnsureColumn($pdo, 'labor_requests', 'end_time', 'TIME NULL');
}

function postingEnsureColumn(PDO $pdo, string $table, string $column, string $definition): void
{
    if (!postingTableExists($pdo, $table)) {
        return;
    }
    try {
        $pdo->exec("ALTER TABLE `{$table}` ADD COLUMN `{$column}` {$definition}");
    } catch (PDOException $e) {
        // Column already exists on databases created before this field.
    }
}

function postingFixUnsignedFkColumns(PDO $pdo, string $table, array $columns): void
{
    if (!postingTableExists($pdo, $table)) {
        return;
    }
    foreach ($columns as $col => $definition) {
        try {
            $pdo->exec("ALTER TABLE `{$table}` MODIFY `{$col}` {$definition}");
        } catch (PDOException $e) {
            error_log("Column fix {$table}.{$col}: " . $e->getMessage());
        }
    }
}

function postingJsonArray(?string $raw): array
{
    if ($raw === null || $raw === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function postingAgencyToCard(array $row): array
{
    $areas = postingJsonArray($row['service_areas'] ?? '[]');
    $jobTypes = postingJsonArray($row['job_types'] ?? '[]');
    $serviceArea = count($areas) ? implode(', ', $areas) : 'Negros Occidental';
    $created = isset($row['created_at']) ? strtotime($row['created_at']) : time();
    $years = max(1, min(25, (int) floor((time() - $created) / (365.25 * 86400)) + 1));
    $name = $row['agency_name'] ?? 'Agency';
    $specialties = count($jobTypes) ? implode(', ', array_slice($jobTypes, 0, 4)) : 'general farm labor';

    $descriptions = [
        'AgriForce Staffing Co.' => 'Negros-based agency specializing in rice and corn planting teams with trained seasonal labor for grain farms across the province.',
        'GreenHarvest Labor Solutions' => 'Verified agricultural labor agency known for reliable sugarcane harvesting and seasonal farm workforce coordination.',
    ];
    $description = $descriptions[$name] ?? (
        'Verified labor agency serving ' . $serviceArea . '. Specializes in: ' . $specialties . '.'
    );

    return [
        'id' => (string) ($row['agency_id'] ?? $row['id'] ?? ''),
        'name' => $name,
        'description' => $description,
        'yearsInBusiness' => $years,
        'serviceArea' => $serviceArea,
        'jobTypes' => count($jobTypes) ? $jobTypes : ['General Farm Labor'],
        'hourlyRate' => isset($row['listing_rate']) ? (float) $row['listing_rate'] : 450.0,
        'rating' => 4.5,
        'feedback' => 'Registered FarmEZ agency partner.',
        'verified' => (int) ($row['is_verified'] ?? 0) === 1,
        'latitude' => $row['latitude'] ?? null,
        'longitude' => $row['longitude'] ?? null,
    ];
}

function postingComputeCompatibility(array $job, array $agency): float
{
    $jobSkills = $job['skills'] ?? [];
    if (!is_array($jobSkills)) {
        $jobSkills = postingJsonArray(is_string($jobSkills) ? $jobSkills : '[]');
    }
    $agencyTypes = $agency['jobTypes'] ?? [];
    $req = array_values(array_filter(array_map(static fn ($s) => strtolower(trim((string) $s)), $jobSkills)));
    $ag = array_values(array_filter(array_map(static fn ($s) => strtolower(trim((string) $s)), $agencyTypes)));
    $skill = 0.0;
    if ($req && $ag) {
        $intersection = count(array_intersect($req, $ag));
        $union = count(array_unique(array_merge($req, $ag)));
        $skill = $union ? $intersection / $union : 0.0;
    }

    $jobLoc = strtolower($job['location'] ?? '');
    $agencyArea = strtolower($agency['serviceArea'] ?? '');
    $location = 0.5;
    if ($jobLoc && $agencyArea) {
        $city = trim(explode(',', $jobLoc)[0]);
        if ($city && strpos($agencyArea, $city) !== false) {
            $location = 1.0;
        } elseif (strpos($jobLoc, 'negros') !== false && strpos($agencyArea, 'negros') !== false) {
            $location = 0.75;
        } else {
            $location = 0.2;
        }
    }

    $jr = (float) ($job['hourlyRate'] ?? 0);
    $ar = (float) ($agency['hourlyRate'] ?? 0);
    $rate = 0.5;
    if ($jr > 0 && $ar > 0) {
        $diff = abs($jr - $ar);
        $rate = max(0.0, 1.0 - ($diff / max($jr, 1)));
    }

    $stars = (float) ($agency['rating'] ?? 0);
    $rating = $stars > 0 ? min(1.0, max(0.0, $stars / 5)) : 0.5;
    $experience = min(1.0, ((float) ($agency['yearsInBusiness'] ?? 0)) / 10);
    $capacity = !empty($agency['verified']) ? 0.8 : 0.4;

    $total = (0.30 * $skill)
        + (0.20 * $location)
        + (0.15 * $capacity)
        + (0.10 * $rate)
        + (0.10 * $experience)
        + (0.15 * $rating);

    return round($total * 100, 2);
}

function postingFetchVerifiedAgencies(PDO $pdo): array
{
    $sql = "SELECT a.id, a.agency_name, a.service_areas, a.job_types, a.latitude, a.longitude,
                   a.is_verified, a.status, a.created_at,
                   (SELECT ROUND(AVG(COALESCE(al.hourly_rate_min, al.hourly_rate_max)), 2)
                    FROM agency_listings al
                    WHERE al.agency_id = a.id AND al.status = 'active'
                    LIMIT 1) AS listing_rate
            FROM agencies a
            WHERE a.is_verified = 1 AND LOWER(a.status) = 'approved'
            ORDER BY a.agency_name ASC";
    $rows = $pdo->query($sql)->fetchAll(PDO::FETCH_ASSOC);
    return array_map('postingAgencyToCard', $rows);
}

function postingSaveMatches(PDO $pdo, int $requestId, array $rankedAgencies): void
{
    $pdo->prepare('DELETE FROM job_matches WHERE labor_request_id = ?')->execute([$requestId]);
    $stmt = $pdo->prepare(
        'INSERT INTO job_matches (labor_request_id, agency_id, compatibility_score, match_rank)
         VALUES (:rid, :aid, :score, :rank)'
    );
    foreach ($rankedAgencies as $i => $agency) {
        $stmt->execute([
            ':rid' => $requestId,
            ':aid' => (int) $agency['id'],
            ':score' => (float) ($agency['compatibility'] ?? 0),
            ':rank' => $i + 1,
        ]);
    }
}

function postingLaborRequestRowToJob(array $row): array
{
    $skills = postingJsonArray($row['skills'] ?? '[]');
    return [
        'id' => 'lr_' . $row['id'],
        'dbId' => (int) $row['id'],
        'title' => $row['title'],
        'workType' => $row['work_type'] ?? '',
        'skills' => $skills,
        'farmCategory' => $row['farm_category'] ?? '',
        'workersNeeded' => (int) ($row['workers_needed'] ?? 1),
        'workersAssigned' => (int) ($row['workers_assigned'] ?? 0),
        'deploymentStatus' => $row['deployment_status'] ?? 'Not Yet Assigned',
        'location' => $row['location'] ?? '',
        'startDate' => $row['start_date'] ?? '',
        'endDate' => $row['end_date'] ?? '',
        'startTime' => $row['start_time'] ? substr((string) $row['start_time'], 0, 5) : '',
        'endTime' => $row['end_time'] ? substr((string) $row['end_time'], 0, 5) : '',
        'durationWeeks' => (int) ($row['duration_weeks'] ?? 0),
        'hourlyRate' => (float) ($row['hourly_rate'] ?? 0),
        'notes' => $row['notes'] ?? '',
        'status' => $row['status'] ?? 'Matching Agencies',
        'agencyId' => $row['selected_agency_id'] ? (string) $row['selected_agency_id'] : null,
        'agencyName' => $row['selected_agency_name'] ?? '—',
        'datePosted' => $row['date_posted'] ?? $row['created_at'] ?? date('c'),
        'lat' => $row['latitude'],
        'lng' => $row['longitude'],
    ];
}
