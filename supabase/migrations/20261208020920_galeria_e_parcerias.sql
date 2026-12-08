CREATE TABLE norden.product_partners (
  product_id TEXT PRIMARY KEY REFERENCES norden.products(id) ON DELETE CASCADE,
  affiliate_url TEXT NOT NULL
);
ALTER TABLE norden.product_partners ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON norden.product_partners FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON norden.product_partners TO norden_app;
CREATE POLICY app_access ON norden.product_partners TO norden_app USING (true) WITH CHECK (true);

CREATE TABLE norden.gallery_uploads (
  id TEXT PRIMARY KEY,
  owner TEXT REFERENCES norden.accounts(id) ON DELETE SET NULL,
  mime TEXT NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  byte_count BIGINT NOT NULL CHECK (byte_count BETWEEN 16 AND 50000000),
  created BIGINT NOT NULL,
  received BIGINT NOT NULL DEFAULT 0 CHECK (received BETWEEN 0 AND byte_count),
  next_part BIGINT NOT NULL DEFAULT 0 CHECK (next_part BETWEEN 0 AND 25),
  gallery_id TEXT UNIQUE REFERENCES norden.gallery(id) ON DELETE CASCADE
);

CREATE TABLE norden.gallery_upload_parts (
  upload_id TEXT NOT NULL REFERENCES norden.gallery_uploads(id) ON DELETE CASCADE,
  part_no BIGINT NOT NULL CHECK (part_no BETWEEN 0 AND 24),
  content BYTEA NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 2000000),
  PRIMARY KEY (upload_id, part_no)
);

CREATE INDEX norden_gallery_uploads_owner ON norden.gallery_uploads(owner);
CREATE INDEX norden_gallery_uploads_pending ON norden.gallery_uploads(created) WHERE gallery_id IS NULL;
ALTER TABLE norden.gallery_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE norden.gallery_upload_parts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON norden.gallery_uploads, norden.gallery_upload_parts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON norden.gallery_uploads, norden.gallery_upload_parts TO norden_app;
CREATE POLICY app_access ON norden.gallery_uploads TO norden_app USING (true) WITH CHECK (true);
CREATE POLICY app_access ON norden.gallery_upload_parts TO norden_app USING (true) WITH CHECK (true);
