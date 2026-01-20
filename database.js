const { Pool } = require("pg")

const pool = new Pool({
    user: "postgres",
    host: "localhost",
    password: "1234",
    database: "femida",
    port: 5432,
})

// Test database connection
pool.query('SELECT 1')
    .then(() => {
        console.log("Database connection successful")
    })
    .catch((err) => {
        console.error("Database connection error:", err)
    })
   
module.exports = pool