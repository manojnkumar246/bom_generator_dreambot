CREATE TABLE IF NOT EXISTS vendors (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  contact_name VARCHAR(160) NULL,
  email VARCHAR(190) NULL,
  phone VARCHAR(50) NULL,
  whatsapp_number VARCHAR(50) NULL,
  category VARCHAR(120) NULL,
  notes TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_vendors_name (name),
  INDEX idx_vendors_active (is_active)
);

CREATE TABLE IF NOT EXISTS machine_designs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  version VARCHAR(80) NOT NULL DEFAULT 'v1',
  description TEXT NULL,
  original_filename VARCHAR(255) NULL,
  stored_filename VARCHAR(255) NULL,
  file_path VARCHAR(500) NULL,
  file_status VARCHAR(40) NOT NULL DEFAULT 'not_uploaded',
  analysis_status VARCHAR(40) NOT NULL DEFAULT 'pending',
  analysis_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_design_name_version (name, version)
);

CREATE TABLE IF NOT EXISTS bom_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  design_id BIGINT UNSIGNED NOT NULL,
  parent_id BIGINT UNSIGNED NULL,
  part_number VARCHAR(120) NULL,
  name VARCHAR(180) NOT NULL,
  item_type ENUM('assembly','part','unknown') NOT NULL DEFAULT 'unknown',
  quantity DECIMAL(12,3) NOT NULL DEFAULT 1,
  length_mm DECIMAL(14,3) NULL,
  width_mm DECIMAL(14,3) NULL,
  height_mm DECIMAL(14,3) NULL,
  volume_mm3 DECIMAL(20,3) NULL,
  material VARCHAR(120) NULL,
  source_label VARCHAR(255) NULL,
  selected_vendor_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bom_design FOREIGN KEY (design_id) REFERENCES machine_designs(id) ON DELETE CASCADE,
  CONSTRAINT fk_bom_parent FOREIGN KEY (parent_id) REFERENCES bom_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_bom_selected_vendor FOREIGN KEY (selected_vendor_id) REFERENCES vendors(id) ON DELETE SET NULL,
  INDEX idx_bom_design (design_id),
  INDEX idx_bom_parent (parent_id),
  INDEX idx_bom_part_number (part_number)
);

-- Vendor price list: which vendor supplies which part number, at what price.
CREATE TABLE IF NOT EXISTS vendor_parts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  vendor_id BIGINT UNSIGNED NOT NULL,
  part_number VARCHAR(120) NOT NULL,
  unit_price DECIMAL(14,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  lead_time_days INT NULL,
  moq INT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_vendor_part (vendor_id, part_number),
  INDEX idx_vendor_parts_pn (part_number),
  CONSTRAINT fk_vp_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bom_vendors (
  bom_item_id BIGINT UNSIGNED NOT NULL,
  vendor_id BIGINT UNSIGNED NOT NULL,
  target_price DECIMAL(14,2) NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  PRIMARY KEY (bom_item_id, vendor_id),
  CONSTRAINT fk_bv_item FOREIGN KEY (bom_item_id) REFERENCES bom_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_bv_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE CASCADE
);
