const express = require("express")
const cors = require("cors")
const bcrypt = require("bcrypt")
const crypto = require("crypto")
const jwt = require("jsonwebtoken")
const pool = require("./database")

// JWT configuration
const JWT_SECRET = process.env.JWT_SECRET || "femida-ai-secret-key-change-in-production"
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d" // Token expires in 7 days

const app = express()

app.use(express.json())
app.use(cors())

// Request logging middleware
app.use((req, res, next) => {
    const timestamp = new Date().toISOString()
    console.log(`\n[${timestamp}] ${req.method} ${req.path}`)
    if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
        const bodyCopy = { ...req.body }
        // Don't log passwords in full
        if (bodyCopy.password) {
            bodyCopy.password = `[HIDDEN - ${bodyCopy.password.length} chars]`
        }
        console.log(`   Body:`, bodyCopy)
    }
    next()
})

// Health check endpoint
app.get("/health", async (req, res) => {
    console.log(`[${new Date().toISOString()}] Health check requested`)
    try {
        await pool.query('SELECT 1')
        console.log("✓ Database connection: OK")
        res.json({ status: "ok", database: "connected" })
    } catch (error) {
        console.error("✗ Database connection: FAILED")
        console.error(`   Error: ${error.message}`)
        res.status(500).json({ status: "error", message: error.message })
    }
})

// Database diagnostic endpoint - check if users table exists
app.get("/db-check", async (req, res) => {
    console.log("\n========== DATABASE CHECK REQUESTED ==========")
    try {
        // Check if users table exists
        const tableCheck = await pool.query(`
            SELECT EXISTS (
                SELECT FROM information_schema.tables 
                WHERE table_schema = 'public' 
                AND table_name = 'users'
            );
        `)
        
        const tableExists = tableCheck.rows[0].exists
        
        if (!tableExists) {
            console.log("❌ Table 'users' does NOT exist in database!")
            console.log("   Please run the SQL from tables.txt to create the table")
            return res.status(404).json({ 
                error: "Table 'users' does not exist",
                suggestion: "Run the SQL from tables.txt to create the users table"
            })
        }
        
        console.log("✓ Table 'users' exists")
        
        // Get table structure
        const columns = await pool.query(`
            SELECT column_name, data_type, is_nullable, column_default
            FROM information_schema.columns
            WHERE table_schema = 'public' 
            AND table_name = 'users'
            ORDER BY ordinal_position;
        `)
        
        console.log("   Table structure:")
        columns.rows.forEach(col => {
            console.log(`   ├─ ${col.column_name} (${col.data_type}) ${col.is_nullable === 'NO' ? 'NOT NULL' : 'NULL'}`)
        })
        
        // Check if required columns exist
        const requiredColumns = ['id', 'name', 'email', 'password_hash']
        const existingColumns = columns.rows.map(col => col.column_name)
        const missingColumns = requiredColumns.filter(col => !existingColumns.includes(col))
        
        if (missingColumns.length > 0) {
            console.log(`❌ Missing required columns: ${missingColumns.join(', ')}`)
            return res.status(400).json({
                error: "Table structure is incomplete",
                missingColumns,
                suggestion: "Update the table structure to match tables.txt"
            })
        }
        
        console.log("✓ All required columns exist")
        console.log("==========================================\n")
        
        res.json({
            status: "ok",
            tableExists: true,
            columns: columns.rows,
            message: "Users table exists and has correct structure"
        })
    } catch (error) {
        console.error("❌ ERROR CHECKING DATABASE:")
        console.error(`   Message: ${error.message}`)
        console.error(`   Code: ${error.code}`)
        console.error(`   Detail: ${error.detail || 'N/A'}`)
        console.log("==========================================\n")
        
        res.status(500).json({ 
            error: "Database check failed",
            details: error.message 
        })
    }
})

// Login endpoint - authenticates user and returns user data
app.post("/login", async (req, res) => {
    console.log("\n========== LOGIN REQUEST RECEIVED ==========")
    console.log(`Timestamp: ${new Date().toISOString()}`)
    console.log(`Request Body:`, { 
        email: req.body.email, 
        passwordLength: req.body.password ? req.body.password.length : 0
    })
    
    try {
        const { email, password } = req.body

        // Validate input
        if (!email || !password) {
            console.log("❌ VALIDATION FAILED: Email and password are required")
            return res.status(400).json({ error: "Email and password are required" })
        }

        console.log("✓ Input validation passed")
        console.log(`📧 Email: ${email}`)

        // Find user by email
        console.log("🔍 Looking up user in database...")
        const userResult = await pool.query(
            'SELECT id, name, email, password_hash FROM users WHERE email = $1',
            [email]
        )

        if (userResult.rows.length === 0) {
            console.log("❌ LOGIN FAILED: User not found")
            console.log(`   Email: ${email}`)
            console.log("==========================================\n")
            return res.status(401).json({ error: "Invalid email or password" })
        }

        const user = userResult.rows[0]
        console.log(`✓ User found: ID ${user.id}, Name: ${user.name}`)

        // Verify password
        console.log("🔐 Verifying password...")
        const passwordMatch = await bcrypt.compare(password, user.password_hash)
        
        if (!passwordMatch) {
            console.log("❌ LOGIN FAILED: Invalid password")
            console.log(`   Email: ${email}`)
            console.log("==========================================\n")
            return res.status(401).json({ error: "Invalid email or password" })
        }

        console.log("✓ Password verified successfully")
        
        // Generate JWT token
        console.log("🔐 Generating JWT token...")
        const tokenPayload = {
            id: user.id,
            email: user.email,
            fullName: user.name
        }
        const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN })
        console.log("✓ JWT token generated successfully")
        
        console.log("✅ LOGIN SUCCESSFUL!")
        console.log("   User Details:")
        console.log(`   ├─ ID: ${user.id}`)
        console.log(`   ├─ Name: ${user.name}`)
        console.log(`   ├─ Email: ${user.email}`)
        console.log(`   └─ Token: [JWT token generated]`)
        console.log("==========================================\n")

        res.json({ 
            success: true, 
            message: "Login successful",
            token: token,
            user: {
                id: user.id,
                email: user.email,
                fullName: user.name
            }
        })
    } catch (error) {
        console.error("❌ ERROR LOGGING IN:")
        console.error(`   Message: ${error.message}`)
        console.error(`   Code: ${error.code || 'N/A'}`)
        console.error("   Full Stack:", error.stack)
        console.log("==========================================\n")
        
        res.status(500).json({ 
            error: "Internal server error",
            details: error.message 
        })
    }
})

// Signup endpoint - creates new user in users table
app.post("/signup", async (req, res) => {
    console.log("\n========== SIGNUP REQUEST RECEIVED ==========")
    console.log(`Timestamp: ${new Date().toISOString()}`)
    console.log(`Request Body:`, { 
        email: req.body.email, 
        fullName: req.body.fullName,
        passwordLength: req.body.password ? req.body.password.length : 0
    })
    
    try {
        const { email, password, fullName } = req.body

        // Validate input
        if (!email || !password || !fullName) {
            console.log("❌ VALIDATION FAILED: Missing required fields")
            console.log(`   Email: ${email ? '✓' : '✗'}, Password: ${password ? '✓' : '✗'}, FullName: ${fullName ? '✓' : '✗'}`)
            return res.status(400).json({ error: "Email, password, and fullName are required" })
        }

        console.log("✓ Input validation passed")
        console.log(`📧 Email: ${email}`)
        console.log(`👤 Full Name: ${fullName}`)
        console.log(`🔐 Password length: ${password.length} characters`)

        // Hash password
        console.log("🔄 Hashing password...")
        const saltRounds = 10
        const password_hash = await bcrypt.hash(password, saltRounds)
        console.log("✓ Password hashed successfully")
        console.log(`   Hash length: ${password_hash.length} characters`)

        // Insert user into database (users table as per tables.txt)
        console.log("💾 Inserting user into database...")
        const result = await pool.query(
            'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email, created_at',
            [fullName, email, password_hash]
        )

        const userData = result.rows[0]
        console.log("✅ USER CREATED SUCCESSFULLY!")
        console.log("   User Details:")
        console.log(`   ├─ ID: ${userData.id}`)
        console.log(`   ├─ Name: ${userData.name}`)
        console.log(`   ├─ Email: ${userData.email}`)
        console.log(`   └─ Created At: ${userData.created_at}`)

        // Create chat_session entry for the new user
        try {
            // Generate a unique session ID (UUID format for better compatibility)
            // Use crypto.randomUUID if available (Node.js 14.17.0+), otherwise generate UUID-like string
            let sessionId
            if (crypto.randomUUID) {
                sessionId = crypto.randomUUID()
            } else {
                // Fallback: generate a UUID v4-like string
                sessionId = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
                    const r = Math.random() * 16 | 0
                    const v = c === 'x' ? r : (r & 0x3 | 0x8)
                    return v.toString(16)
                })
            }
            
            console.log("💾 Creating chat_session entry...")
            console.log(`   Session ID: ${sessionId}`)
            console.log(`   User ID: ${userData.id}`)
            
            // Insert into chat_session table with user_id
            // If the session already exists, update the user_id
            await pool.query(
                `INSERT INTO chat_session (id, user_id)
                 VALUES ($1, $2)
                 ON CONFLICT (id) DO UPDATE
                 SET user_id = EXCLUDED.user_id`,
                [sessionId, userData.id]
            )
            
            console.log("✅ CHAT_SESSION CREATED SUCCESSFULLY!")
            console.log(`   Session ID: ${sessionId}`)
            console.log(`   User ID: ${userData.id}`)
            console.log("==========================================\n")
        } catch (sessionError) {
            // Log the error but don't fail the signup if chat_session creation fails
            // This allows users to sign up even if chat_session table doesn't exist yet
            console.error("⚠️  WARNING: Failed to create chat_session entry:")
            console.error(`   Message: ${sessionError.message}`)
            console.error(`   Code: ${sessionError.code || 'N/A'}`)
            console.error(`   Detail: ${sessionError.detail || 'N/A'}`)
            
            if (sessionError.code === '42P01') {
                console.error("   ⚠️  chat_session TABLE DOES NOT EXIST!")
                console.error("   Signup will continue, but chat_session was not created.")
                console.error("   Please create the chat_session table with id and user_id columns.")
            } else if (sessionError.code === '42703') {
                console.error("   ⚠️  COLUMN DOES NOT EXIST in chat_session table!")
                console.error("   Please ensure chat_session table has both 'id' and 'user_id' columns.")
            } else if (sessionError.code === '23503') {
                console.error("   ⚠️  FOREIGN KEY CONSTRAINT VIOLATION!")
                console.error("   The user_id might not exist in the users table.")
            }
            
            console.error("   Full Stack:", sessionError.stack)
            console.log("==========================================\n")
        }

        // Generate JWT token for new user
        console.log("🔐 Generating JWT token...")
        const tokenPayload = {
            id: userData.id,
            email: userData.email,
            fullName: userData.name
        }
        const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN })
        console.log("✓ JWT token generated successfully")
        console.log(`   Token: [JWT token generated]`)
        console.log("==========================================\n")

        res.status(201).json({ 
            success: true, 
            message: "User created successfully",
            token: token,
            user: {
                id: userData.id,
                email: userData.email,
                fullName: userData.name
            }
        })
    } catch (error) {
        // Handle unique constraint violation (duplicate email)
        if (error.code === '23505') {
            console.log("❌ SIGNUP FAILED: Email already exists")
            console.log(`   Email: ${req.body.email}`)
            console.log("==========================================\n")
            return res.status(409).json({ error: "Email already exists" })
        }
        
        console.error("❌ ERROR SIGNING UP USER:")
        console.error(`   Message: ${error.message}`)
        console.error(`   Code: ${error.code || 'N/A'}`)
        console.error(`   Detail: ${error.detail || 'N/A'}`)
        console.error(`   Table: ${error.table || 'N/A'}`)
        console.error(`   Column: ${error.column || 'N/A'}`)
        
        // Check for common database errors
        if (error.code === '42P01') {
            console.error("   ⚠️  TABLE DOES NOT EXIST!")
            console.error("   Please run the SQL from tables.txt to create the 'users' table")
        } else if (error.code === '42703') {
            console.error("   ⚠️  COLUMN DOES NOT EXIST!")
            console.error("   The table structure doesn't match tables.txt")
            console.error("   Make sure the 'users' table has: id, name, email, password_hash columns")
        } else if (error.message && error.message.includes('column') && error.message.includes('does not exist')) {
            console.error("   ⚠️  DATABASE SCHEMA MISMATCH!")
            console.error("   Check that the 'users' table has all required columns")
        }
        
        console.error("   Full Stack:", error.stack)
        console.log("==========================================\n")
        
        res.status(500).json({ 
            error: "Internal server error",
            details: error.message 
        })
    }
})

// Legacy endpoint - keeping for backward compatibility if needed
app.post("/adduser", async (req, res) => {
    try {
        const { name, email, password, company_id } = req.body

        // Validate input
        if (!name || !email || !password) {
            return res.status(400).json({ error: "Name, email, and password are required" })
        }

        // Insert user into database (using gmail column name as per table structure)
        const result = await pool.query(
            'INSERT INTO "user" (name, gmail, password, company_id) VALUES ($1, $2, $3, $4) RETURNING id, name, gmail, company_id',
            [name, email, password, company_id || null]
        )

        res.status(201).json({ 
            success: true, 
            message: "User created successfully",
            user: result.rows[0]
        })
    } catch (error) {
        // Handle unique constraint violation (duplicate gmail)
        if (error.code === '23505') {
            return res.status(409).json({ error: "Email already exists" })
        }
        
        // Handle foreign key constraint violation (invalid company_id)
        if (error.code === '23503') {
            return res.status(400).json({ error: "Invalid company_id" })
        }
        
        console.error("Error adding user:", error)
        console.error("Error details:", {
            message: error.message,
            code: error.code,
            detail: error.detail,
            stack: error.stack
        })
        res.status(500).json({ 
            error: "Internal server error",
            details: error.message 
        })
    }
})

// Get chats endpoint - fetches all chats for a user
app.get("/chats/:user_id", async (req, res) => {
    console.log("\n========== GET CHATS REQUEST RECEIVED ==========")
    console.log(`Timestamp: ${new Date().toISOString()}`)
    console.log(`User ID: ${req.params.user_id}`)
    
    try {
        const user_id = parseInt(req.params.user_id)

        if (!user_id || isNaN(user_id)) {
            console.log("❌ VALIDATION FAILED: Invalid user_id")
            return res.status(400).json({ error: "Invalid user_id" })
        }

        console.log("✓ Input validation passed")
        console.log(`👤 User ID: ${user_id}`)

        // Fetch chat sessions from database ordered by id DESC (most recent first)
        console.log("🔍 Fetching chat sessions from database...")
        const result = await pool.query(
            'SELECT id, user_id FROM chat_session WHERE user_id = $1 ORDER BY id DESC',
            [user_id]
        )

        // Map chat_session to chats format for compatibility with frontend
        const chats = result.rows.map(session => ({
            id: session.id,
            user_id: session.user_id,
            session_id: session.id,
            chat_summary: 'Новое дело', // Default summary since chat_session doesn't store it
            created_at: null, // chat_session may not have created_at
            updated_at: null
        }))
        
        console.log(`✅ FOUND ${chats.length} CHAT SESSION(S)!`)
        chats.forEach((chat, index) => {
            console.log(`   ${index + 1}. Session ID: ${chat.id}, User ID: ${chat.user_id}`)
        })
        console.log("==========================================\n")

        res.json({ 
            success: true, 
            chats: chats
        })
    } catch (error) {
        console.error("❌ ERROR FETCHING CHATS:")
        console.error(`   Message: ${error.message}`)
        console.error(`   Code: ${error.code || 'N/A'}`)
        console.error("   Full Stack:", error.stack)
        console.log("==========================================\n")
        
        res.status(500).json({ 
            error: "Internal server error",
            details: error.message 
        })
    }
})

// Update chat_session endpoint - ensures chat_session has user_id set
app.post("/chat-session/update", async (req, res) => {
    console.log("\n========== UPDATE CHAT_SESSION REQUEST RECEIVED ==========")
    console.log(`Timestamp: ${new Date().toISOString()}`)
    console.log(`Request Body:`, req.body)
    
    try {
        const { conversation_id, user_id } = req.body

        // Validate input
        if (!conversation_id || !user_id) {
            console.log("❌ VALIDATION FAILED: conversation_id and user_id are required")
            return res.status(400).json({ error: "conversation_id and user_id are required" })
        }

        console.log("✓ Input validation passed")
        console.log(`🆔 Conversation ID: ${conversation_id}`)
        console.log(`👤 User ID: ${user_id}`)

        // Update or insert chat_session with user_id
        console.log("💾 Updating chat_session table...")
        const result = await pool.query(
            `INSERT INTO chat_session (id, user_id)
             VALUES ($1, $2)
             ON CONFLICT (id) DO UPDATE
             SET user_id = EXCLUDED.user_id`,
            [conversation_id, user_id]
        )

        console.log("✅ CHAT_SESSION UPDATED SUCCESSFULLY!")
        console.log(`   Conversation ID: ${conversation_id}`)
        console.log(`   User ID: ${user_id}`)
        console.log("==========================================\n")

        res.json({ 
            success: true, 
            message: "Chat session updated successfully",
            conversation_id: conversation_id,
            user_id: user_id
        })
    } catch (error) {
        // Handle foreign key constraint violation (invalid user_id)
        if (error.code === '23503') {
            console.log("❌ UPDATE CHAT_SESSION FAILED: Invalid user_id")
            console.log(`   User ID: ${req.body.user_id}`)
            console.log("   The user_id does not exist in the users table")
            console.log("==========================================\n")
            return res.status(400).json({ error: "Invalid user_id" })
        }
        
        // Handle case where chat_session table doesn't exist
        if (error.code === '42P01') {
            console.log("⚠️  WARNING: chat_session table does not exist")
            console.log("   The request will be ignored, but chat may still work")
            console.log("==========================================\n")
            // Return success anyway - don't block chat functionality
            return res.json({ 
                success: true, 
                message: "Chat session table does not exist, but continuing",
                warning: "chat_session table not found"
            })
        }
        
        console.error("❌ ERROR UPDATING CHAT_SESSION:")
        console.error(`   Message: ${error.message}`)
        console.error(`   Code: ${error.code || 'N/A'}`)
        console.error(`   Detail: ${error.detail || 'N/A'}`)
        console.error("   Full Stack:", error.stack)
        console.log("==========================================\n")
        
        res.status(500).json({ 
            error: "Internal server error",
            details: error.message 
        })
    }
})

// Create chat endpoint - creates new chat session in chat_session table
app.post("/chats", async (req, res) => {
    console.log("\n========== CREATE CHAT REQUEST RECEIVED ==========")
    console.log(`Timestamp: ${new Date().toISOString()}`)
    console.log(`Request Body:`, req.body)
    
    try {
        const { user_id, session_id, chat_summary } = req.body

        // Validate input
        if (!user_id) {
            console.log("❌ VALIDATION FAILED: user_id is required")
            return res.status(400).json({ error: "user_id is required" })
        }

        // Use provided session_id or generate a new UUID
        let finalSessionId = session_id
        if (!finalSessionId) {
            // Generate UUID using crypto.randomUUID (Node.js 14.17.0+)
            if (crypto.randomUUID) {
                finalSessionId = crypto.randomUUID()
            } else {
                // Fallback: generate a UUID v4-like string
                finalSessionId = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
                    const r = Math.random() * 16 | 0
                    const v = c === 'x' ? r : (r & 0x3 | 0x8)
                    return v.toString(16)
                })
            }
        }

        console.log("✓ Input validation passed")
        console.log(`👤 User ID: ${user_id}`)
        console.log(`🆔 Session ID: ${finalSessionId}`)

        // Insert into chat_session table (id = session_id, user_id = user_id)
        console.log("💾 Inserting chat session into database...")
        const result = await pool.query(
            `INSERT INTO chat_session (id, user_id)
             VALUES ($1, $2)
             ON CONFLICT (id) DO UPDATE
             SET user_id = EXCLUDED.user_id
             RETURNING id, user_id`,
            [finalSessionId, user_id]
        )

        const sessionData = result.rows[0]
        
        // Map chat_session to chat format for compatibility with frontend
        const chatData = {
            id: sessionData.id,
            user_id: sessionData.user_id,
            session_id: sessionData.id,
            chat_summary: chat_summary || 'Новое дело',
            created_at: null, // chat_session may not have created_at
            updated_at: null
        }
        
        console.log("✅ CHAT SESSION CREATED SUCCESSFULLY!")
        console.log("   Chat Details:")
        console.log(`   ├─ ID: ${chatData.id}`)
        console.log(`   ├─ User ID: ${chatData.user_id}`)
        console.log(`   └─ Session ID: ${chatData.session_id}`)
        console.log("==========================================\n")

        res.status(201).json({ 
            success: true, 
            message: "Chat created successfully",
            chat: chatData
        })
    } catch (error) {
        // Handle foreign key constraint violation (invalid user_id)
        if (error.code === '23503') {
            console.log("❌ CREATE CHAT FAILED: Invalid user_id")
            console.log(`   User ID: ${req.body.user_id}`)
            console.log("   The user_id does not exist in the users table")
            console.log("==========================================\n")
            return res.status(400).json({ error: "Invalid user_id" })
        }
        
        console.error("❌ ERROR CREATING CHAT:")
        console.error(`   Message: ${error.message}`)
        console.error(`   Code: ${error.code || 'N/A'}`)
        console.error(`   Detail: ${error.detail || 'N/A'}`)
        console.error("   Full Stack:", error.stack)
        console.log("==========================================\n")
        
        res.status(500).json({ 
            error: "Internal server error",
            details: error.message 
        })
    }
})

app.listen(4000, () => {
    console.log("\n🚀 ============================================")
    console.log("🚀   FEMIDA AI SERVER STARTED")
    console.log("🚀 ============================================")
    console.log(`📡 Server running on: http://localhost:4000`)
    console.log(`🕐 Started at: ${new Date().toLocaleString()}`)
    console.log(`💾 Database: PostgreSQL (femida)`)
    console.log("🚀 ============================================\n")
})