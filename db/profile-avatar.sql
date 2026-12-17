-- Add optional customer profile photo storage for the preview portal.
-- Photos are resized in-browser and capped at 220 KB before being stored.
ALTER TABLE customers ADD COLUMN avatar_data_url TEXT;
