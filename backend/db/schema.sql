CREATE TABLE IF NOT EXISTS machines (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  model VARCHAR(100) NULL,
  location VARCHAR(100) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS results (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  machine_id INT UNSIGNED NOT NULL,
  sample_id VARCHAR(50) NULL COMMENT 'PATIENT ID or sample ID entered on the machine',
  patient_id VARCHAR(50) NULL COMMENT 'Only from machines that send it as well as a sample ID',
  patient_name VARCHAR(100) NULL,
  patient_age VARCHAR(20) NULL,
  patient_gender VARCHAR(20) NULL,
  measured_at DATETIME NULL COMMENT 'Machine clock',
  received_at DATETIME NOT NULL COMMENT 'Computer clock',
  status ENUM('ok', 'review') NOT NULL,
  notes TEXT NULL,
  raw TEXT NOT NULL,
  content_hash CHAR(40) NULL,
  is_control TINYINT(1) NOT NULL DEFAULT 0,
  control_lot VARCHAR(50) NULL COMMENT 'Copied from controls when the control was run',
  control_ranges TEXT NULL COMMENT 'Copied from controls when the control was run',
  UNIQUE KEY content_hash (content_hash),
  KEY sample_id (sample_id),
  CONSTRAINT results_machine FOREIGN KEY (machine_id) REFERENCES machines (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS readings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  result_id INT UNSIGNED NOT NULL,
  param VARCHAR(20) NOT NULL,
  value VARCHAR(20) NOT NULL COMMENT 'Exactly as sent',
  unit VARCHAR(20) NOT NULL,
  flag VARCHAR(10) NULL,
  interpretation VARCHAR(20) NULL COMMENT 'For example Reactive',
  reference VARCHAR(40) NULL COMMENT 'Normal range sent by the machine',
  UNIQUE KEY result_param (result_id, param),
  CONSTRAINT readings_result FOREIGN KEY (result_id) REFERENCES results (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS controls (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  machine_id INT UNSIGNED NOT NULL,
  sample_id VARCHAR(50) NOT NULL COMMENT 'ID entered on the machine when running this control',
  name VARCHAR(100) NULL,
  lot VARCHAR(50) NULL,
  ranges TEXT NOT NULL COMMENT 'JSON, for example {"Na":["135","145"]}',
  UNIQUE KEY machine_sample (machine_id, sample_id),
  CONSTRAINT controls_machine FOREIGN KEY (machine_id) REFERENCES machines (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS calibrations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  machine_id INT UNSIGNED NOT NULL,
  measured_at DATETIME NULL COMMENT 'Machine clock',
  received_at DATETIME NOT NULL COMMENT 'Computer clock',
  status ENUM('ok', 'review') NOT NULL,
  notes TEXT NULL,
  slopes TEXT NOT NULL COMMENT 'JSON list of param, value and unit, exactly as sent',
  raw TEXT NOT NULL,
  content_hash CHAR(40) NULL UNIQUE,
  CONSTRAINT calibrations_machine FOREIGN KEY (machine_id) REFERENCES machines (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
