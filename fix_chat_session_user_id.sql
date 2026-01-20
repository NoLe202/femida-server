-- Fix chat_session.user_id column type from UUID to INTEGER
-- This matches the users.id column type (SERIAL/INTEGER)

-- Step 1: Drop foreign key constraint if it exists
ALTER TABLE chat_session 
DROP CONSTRAINT IF EXISTS chat_session_user_id_fkey;

-- Step 2: Convert user_id column from UUID to INTEGER
-- First, we need to convert existing UUID values (if any) or clear them
-- If you have existing data, you'll need to handle the conversion appropriately
-- For now, this assumes we can safely alter the column

-- Option A: If you have existing UUID values that need conversion (unlikely in this case)
-- You would need to convert them, but since users.id is INTEGER, this won't work

-- Option B: If the table is empty or you can drop existing data:
-- TRUNCATE TABLE chat_session;  -- Uncomment if you want to clear existing data

-- Step 3: Clear existing data first (UUID cannot be converted to INTEGER)
-- UUID values cannot be meaningfully converted to INTEGER, so we must clear the table
TRUNCATE TABLE chat_session;

-- Step 4: Alter the column type (now safe since table is empty)
ALTER TABLE chat_session 
ALTER COLUMN user_id TYPE INTEGER;

-- Alternative 2: If you need to preserve data, you'd need to create a mapping
-- But this doesn't apply here since users.id is INTEGER

-- Step 5: Re-add the foreign key constraint
ALTER TABLE chat_session
ADD CONSTRAINT chat_session_user_id_fkey 
FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

-- Verify the change
SELECT 
    column_name, 
    data_type, 
    is_nullable
FROM information_schema.columns
WHERE table_name = 'chat_session' 
  AND column_name = 'user_id';
