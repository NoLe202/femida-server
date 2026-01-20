-- Add name column to users table if it doesn't exist
-- Run this in your PostgreSQL database (psql or pgAdmin)

-- First check if column exists (optional - just for info)
SELECT column_name 
FROM information_schema.columns 
WHERE table_name = 'users' AND column_name = 'name';

-- Add the name column
ALTER TABLE users ADD COLUMN IF NOT EXISTS name VARCHAR(255);

-- If you have existing rows without names, set a default value first
-- Then remove the default after updating existing data
-- UPDATE users SET name = 'User ' || id WHERE name IS NULL OR name = '';

-- After updating, if you want to make it NOT NULL:
-- ALTER TABLE users ALTER COLUMN name SET NOT NULL;

-- Verify the column was added
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'users'
ORDER BY ordinal_position;