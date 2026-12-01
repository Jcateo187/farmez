-- FarmEZ labor marketplace tables (run after init.sql)
USE farmez_db;

ALTER TABLE agencies ENGINE=InnoDB;
ALTER TABLE clients ENGINE=InnoDB;

-- Fix existing tables if created with signed INT columns
ALTER TABLE labor_requests
    MODIFY id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    MODIFY client_id INT UNSIGNED NOT NULL,
    MODIFY selected_agency_id INT UNSIGNED NULL;

CREATE TABLE IF NOT EXISTS labor_requests (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS job_matches (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    labor_request_id INT UNSIGNED NOT NULL,
    agency_id INT UNSIGNED NOT NULL,
    compatibility_score DECIMAL(5,2) NOT NULL DEFAULT 0,
    match_rank TINYINT NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_request_agency (labor_request_id, agency_id),
    INDEX idx_jm_request (labor_request_id),
    INDEX idx_jm_agency (agency_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS agency_listings (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE labor_requests ADD CONSTRAINT fk_lr_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE;
ALTER TABLE labor_requests ADD CONSTRAINT fk_lr_agency FOREIGN KEY (selected_agency_id) REFERENCES agencies(id) ON DELETE SET NULL;
ALTER TABLE job_matches ADD CONSTRAINT fk_jm_request FOREIGN KEY (labor_request_id) REFERENCES labor_requests(id) ON DELETE CASCADE;
ALTER TABLE job_matches ADD CONSTRAINT fk_jm_agency FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE;
ALTER TABLE agency_listings ADD CONSTRAINT fk_al_agency FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE;
