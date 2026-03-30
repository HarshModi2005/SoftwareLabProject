const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath =
    process.env.NODE_ENV === 'test'
        ? ':memory:'
        : path.resolve(__dirname, 'hospital.db');

const db = new sqlite3.Database(dbPath);

db.serialize(() => {
    // Users table
    db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    emp_id TEXT UNIQUE,
    password TEXT,
    role TEXT,
    name TEXT,
    phone TEXT,
    department TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

    // Inventory table
    db.run(`CREATE TABLE IF NOT EXISTS inventory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_code TEXT UNIQUE,
    name TEXT,
    category TEXT,
    status TEXT,
    location TEXT,
    last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

    // Shifts table
    db.run(`CREATE TABLE IF NOT EXISTS shifts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dept TEXT,
    date TEXT,
    shift_time TEXT,
    emp_id TEXT,
    status TEXT,
    is_urgent BOOLEAN DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  
    // Leaves table
    db.run(`CREATE TABLE IF NOT EXISTS leaves (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    emp_id TEXT,
    start_date TEXT,
    end_date TEXT,
    reason TEXT,
    status TEXT DEFAULT 'Pending',
    rejection_reason TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  
    // Swap Requests table
    db.run(`CREATE TABLE IF NOT EXISTS swap_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shift_id INTEGER,
    original_emp_id TEXT,
    target_emp_id TEXT,
    status TEXT DEFAULT 'Pending',
    rejection_reason TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (shift_id) REFERENCES shifts(id)
  )`);

    // Audit logs for all changes (immutable)
    db.run(`CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity TEXT,
    entity_id INTEGER,
    action TEXT,
    user_id TEXT,
    changes TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

    // Add missing columns if they don't exist (for existing databases)
    db.run(`ALTER TABLE leaves ADD COLUMN rejection_reason TEXT`, (err) => {
        if (err && !err.message.includes('duplicate column')) {
            console.log('[DB] Could not add rejection_reason to leaves:', err.message);
        }
    });
    
    db.run(`ALTER TABLE swap_requests ADD COLUMN rejection_reason TEXT`, (err) => {
        if (err && !err.message.includes('duplicate column')) {
            console.log('[DB] Could not add rejection_reason to swap_requests:', err.message);
        }
    });
});

module.exports = db;
