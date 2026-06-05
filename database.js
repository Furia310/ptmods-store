const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcrypt');

const dbPath = path.resolve(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error connecting to SQLite database:', err.message);
    } else {
        console.log('Connected to the SQLite database.');
        initializeDatabase();
    }
});

function initializeDatabase() {
    db.serialize(() => {
        // Models table
        db.run(`CREATE TABLE IF NOT EXISTS models (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            description TEXT,
            price_robux INTEGER NOT NULL,
            image_url TEXT,
            roblox_link TEXT,
            gamepass_id TEXT,
            rbxm_file_url TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Add columns if they don't exist (migrations)
        db.run("ALTER TABLE models ADD COLUMN gamepass_id TEXT", (err) => {});
        db.run("ALTER TABLE models ADD COLUMN rbxm_file_url TEXT", (err) => {});
        db.run("ALTER TABLE purchases ADD COLUMN roblox_user_id TEXT", (err) => {});
        db.run("ALTER TABLE purchases ADD COLUMN customer_email TEXT", (err) => {});

        // Model Images table for multiple images
        db.run(`CREATE TABLE IF NOT EXISTS model_images (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            model_id INTEGER NOT NULL,
            image_url TEXT NOT NULL,
            is_cover BOOLEAN DEFAULT 0,
            FOREIGN KEY (model_id) REFERENCES models (id) ON DELETE CASCADE
        )`);

        // Users table for Admin and Sellers
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT DEFAULT 'seller'
        )`);

        // Migration for users table
        db.run("ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'seller'", (err) => {});

        // Roblox Profiles table for Email and Discord linking
        db.run(`CREATE TABLE IF NOT EXISTS roblox_profiles (
            roblox_id TEXT PRIMARY KEY,
            email TEXT,
            discord_username TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Purchases table to track who bought what
        db.run(`CREATE TABLE IF NOT EXISTS purchases (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            discord_user_id TEXT NOT NULL,
            model_id INTEGER NOT NULL,
            purchase_date DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (model_id) REFERENCES models (id)
        )`);

        db.get("SELECT id FROM users WHERE username = 'admin'", async (err, row) => {
            if (!row) {
                const salt = await bcrypt.genSalt(10);
                // Default password is 'admin123'
                const hashedPassword = await bcrypt.hash('admin123', salt);
                db.run("INSERT INTO users (username, password, role) VALUES (?, ?, ?)", ['admin', hashedPassword, 'founder']);
                console.log('Default founder user created. Username: admin, Password: admin123');
            } else {
                // Ensure default admin is always a founder
                db.run("UPDATE users SET role = 'founder' WHERE username = 'admin'");
            }
        });
    });
}

module.exports = db;
