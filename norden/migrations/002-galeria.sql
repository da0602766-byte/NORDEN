CREATE TABLE product_partners (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  affiliate_url TEXT NOT NULL
);

CREATE TABLE gallery_uploads (
  id TEXT PRIMARY KEY,
  owner TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  mime TEXT NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  byte_count INTEGER NOT NULL CHECK (byte_count BETWEEN 16 AND 50000000),
  created INTEGER NOT NULL,
  received INTEGER NOT NULL DEFAULT 0 CHECK (received BETWEEN 0 AND byte_count),
  next_part INTEGER NOT NULL DEFAULT 0 CHECK (next_part BETWEEN 0 AND 25),
  gallery_id TEXT UNIQUE REFERENCES gallery(id) ON DELETE CASCADE
);

CREATE TABLE gallery_upload_parts (
  upload_id TEXT NOT NULL REFERENCES gallery_uploads(id) ON DELETE CASCADE,
  part_no INTEGER NOT NULL CHECK (part_no BETWEEN 0 AND 24),
  content BLOB NOT NULL CHECK (length(content) BETWEEN 1 AND 2000000),
  PRIMARY KEY (upload_id, part_no)
);

CREATE INDEX gallery_uploads_owner ON gallery_uploads(owner);
CREATE INDEX gallery_uploads_pending ON gallery_uploads(created) WHERE gallery_id IS NULL;
