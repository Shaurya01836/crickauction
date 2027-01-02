-- Restores the composite index already declared in cloudflare/schema.sql so the
-- daily Auction Stats cron scans only the rolling 7-day completed window without
-- a temp B-tree sort across all historical completed auctions.
CREATE INDEX IF NOT EXISTS idx_auctions_status_created
ON auctions (status, created_at);

