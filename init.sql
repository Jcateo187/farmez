CREATE DATABASE IF NOT EXISTS farmez_db;
USE farmez_db;

-- Agencies Table (must exist before clients/workers FKs)
CREATE TABLE IF NOT EXISTS agencies (
    id INT AUTO_INCREMENT PRIMARY KEY,
    agency_name VARCHAR(150) NOT NULL,
    contact_number VARCHAR(20) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    service_areas TEXT NOT NULL, -- Storing as JSON string
    job_types TEXT NOT NULL, -- Storing as JSON string
    id_document VARCHAR(255) NOT NULL,
    clearance_document VARCHAR(255) NOT NULL,
    latitude DECIMAL(10,8) NULL,
    longitude DECIMAL(11,8) NULL,
    is_verified TINYINT(1) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Clients Table
CREATE TABLE IF NOT EXISTS clients (
    id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    contact VARCHAR(20) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    farm_location VARCHAR(100) NOT NULL DEFAULT '',
    residential_address VARCHAR(255) NULL,
    id_document VARCHAR(255) NOT NULL,
    selfie_document VARCHAR(255) NULL,
    title_document VARCHAR(255) NULL,
    agency_id INT NULL,
    latitude DECIMAL(10,8) NULL,
    longitude DECIMAL(11,8) NULL,
    is_verified TINYINT(1) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    rejection_reason VARCHAR(255) NULL DEFAULT NULL,
    rejection_notes TEXT NULL DEFAULT NULL,
    decline_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_clients_agency (agency_id),
    CONSTRAINT fk_clients_agency FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Workers Table
CREATE TABLE IF NOT EXISTS workers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    agency_id INT NULL,
    first_name VARCHAR(50) NOT NULL,
    last_name VARCHAR(50) NOT NULL,
    middle_initial VARCHAR(5) NULL,
    username VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    phone VARCHAR(20) NOT NULL,
    age INT NULL,
    skills TEXT NULL, -- Storing as JSON string
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    is_available TINYINT(1) NOT NULL DEFAULT 1,
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    INDEX idx_workers_agency (agency_id),
    CONSTRAINT fk_workers_agency FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Client job postings (labor requests needing workers)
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

-- Agency worker/service listings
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
    INDEX idx_al_agency (agency_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Foreign keys (safe to run on fresh install)
ALTER TABLE labor_requests ADD CONSTRAINT fk_lr_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE;
ALTER TABLE labor_requests ADD CONSTRAINT fk_lr_agency FOREIGN KEY (selected_agency_id) REFERENCES agencies(id) ON DELETE SET NULL;
ALTER TABLE job_matches ADD CONSTRAINT fk_jm_request FOREIGN KEY (labor_request_id) REFERENCES labor_requests(id) ON DELETE CASCADE;
ALTER TABLE job_matches ADD CONSTRAINT fk_jm_agency FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE;
ALTER TABLE agency_listings ADD CONSTRAINT fk_al_agency FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE;
