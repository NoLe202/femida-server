-- Simple fix: Change chat_session.user_id from UUID to INTEGER
-- This script clears existing data and changes the column type

-- Step 1: Drop foreign key constraint if it exists
ALTER TABLE chat_session 
DROP CONSTRAINT IF EXISTS chat_session_user_id_fkey;

-- Step 2: Clear existing data (UUID values cannot be converted to INTEGER)
-- This is necessary because UUID cannot be cast to INTEGER
TRUNCATE TABLE chat_session;

-- Step 3: Change column type from UUID to INTEGER
-- Since we cleared the table, we can change the type directly
ALTER TABLE chat_session 
ALTER COLUMN user_id TYPE INTEGER;

-- Step 4: Re-add foreign key constraint to users table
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
