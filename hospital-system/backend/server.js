require('dotenv').config();

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
    console.error('[FATAL] JWT_SECRET must be set in production');
    process.exit(1);
}

const fs = require('fs');
const path = require('path');
const https = require('https');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./database');
const redis = require('./redis');
const sms = require('./sms');
const reports = require('./reportGenerator');
const encryption = require('./encryption');

// Initialize services (skip Redis TCP in tests — use in-memory cache + OTP store only)
if (process.env.NODE_ENV !== 'test') {
    redis.connectRedis().catch(() => {});
}
sms.initTwilio();

const dbGet = (sql, params = []) =>
    new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
    });

const dbAll = (sql, params = []) =>
    new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });

// Task Queue Dispatcher (Background Workers)
const taskQueue = {
    async enqueue(taskName, payload) {
        console.log(`[Task Queue] Enqueued: ${taskName}`, payload);
        
        if (taskName === 'SMS_ALERT') {
            // Get on-call staff phone numbers for the department
            db.all("SELECT phone FROM users WHERE department = ? AND role = 'Staff'", [payload.dept], async (err, staff) => {
                if (err || !staff.length) {
                    console.log(`[SMS] No staff found for department ${payload.dept}`);
                    return;
                }
                const phones = staff.filter(s => s.phone).map(s => s.phone);
                const result = await sms.sendUrgentShiftAlert(phones, {
                    dept: payload.dept,
                    shiftId: payload.shiftId,
                    date: payload.date || 'TBD',
                    time: payload.time || 'TBD'
                });
                console.log('[SMS] Alert sent:', result);
            });
        }

        if (taskName === 'GENERATE_REPORT') {
            try {
                const [
                    totalShiftsRow,
                    publishedRow,
                    urgentRow,
                    invCountRow,
                    shifts,
                    inventory,
                    leaves,
                    swaps
                ] = await Promise.all([
                    dbGet('SELECT COUNT(*) as count FROM shifts'),
                    dbGet("SELECT COUNT(*) as count FROM shifts WHERE status = 'Published'"),
                    dbGet('SELECT COUNT(*) as count FROM shifts WHERE is_urgent = 1'),
                    dbGet('SELECT COUNT(*) as count FROM inventory'),
                    dbAll('SELECT * FROM shifts LIMIT 100'),
                    dbAll('SELECT * FROM inventory LIMIT 100'),
                    dbAll('SELECT * FROM leaves LIMIT 100'),
                    dbAll('SELECT * FROM swap_requests LIMIT 100')
                ]);

                const reportData = {
                    summary: {
                        'Total Shifts': totalShiftsRow?.count ?? 0,
                        'Published Shifts': publishedRow?.count ?? 0,
                        'Urgent Shifts': urgentRow?.count ?? 0,
                        'Total Inventory Items': invCountRow?.count ?? 0
                    },
                    shifts,
                    inventory,
                    leaves,
                    swaps
                };

                const format = payload.format || 'pdf';
                const result = await reports.generateReport(reportData, format, {
                    title: 'Hospital Resource Utilization Report',
                    author: payload.user
                });
                
                console.log(`[Report] Generated: ${result.filename}`);
                
                // Audit log
                db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                    ['report', 0, 'GENERATE', payload.user, JSON.stringify({ format, filename: result.filename })]);
            } catch (error) {
                console.error('[Report] Generation failed:', error);
            }
        }

        if (taskName === 'SEND_OTP') {
            const result = await sms.sendOTP(payload.phone, payload.otp);
            console.log('[OTP] Sent:', result);
        }
    }
};

const app = express();
app.use(cors());
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || 'hospital-system-dev-secret-key-2024';

// Seed Admin and sample data
const seedDatabase = () => {
    db.get("SELECT * FROM users WHERE emp_id = 'admin'", (err, row) => {
        if (!row) {
            const hash = bcrypt.hashSync('admin123', 10);
            db.run("INSERT INTO users (emp_id, password, role, name, phone, department) VALUES (?, ?, ?, ?, ?, ?)", 
                ['admin', hash, 'Admin', 'System Admin', '+15555550000', 'Administration']);
            db.run("INSERT INTO users (emp_id, password, role, name, phone, department) VALUES (?, ?, ?, ?, ?, ?)", 
                ['dept001', bcrypt.hashSync('dept123', 10), 'Department Head', 'Dr. Smith', '+15555550001', 'ER']);
            db.run("INSERT INTO users (emp_id, password, role, name, phone, department) VALUES (?, ?, ?, ?, ?, ?)", 
                ['staff001', bcrypt.hashSync('staff123', 10), 'Staff', 'Nurse Johnson', '+15555550002', 'ER']);
            db.run("INSERT INTO users (emp_id, password, role, name, phone, department) VALUES (?, ?, ?, ?, ?, ?)", 
                ['staff002', bcrypt.hashSync('staff123', 10), 'Staff', 'Nurse Williams', '+15555550003', 'ICU']);
            console.log('[DB] Seeded default users');
        }
    });

    // Seed inventory
    db.get("SELECT * FROM inventory LIMIT 1", (err, row) => {
        if (!row) {
            const items = [
                ['DEF-001', 'Defibrillator', 'Emergency', 'Available', 'ER Room 1'],
                ['MON-001', 'Patient Monitor', 'Diagnostic', 'In Use', 'ICU Bed 3'],
                ['VEN-001', 'Ventilator', 'Life Support', 'Available', 'ICU Storage'],
                ['INF-001', 'IV Infusion Pump', 'Treatment', 'Maintenance', 'BioMed'],
                ['STR-001', 'Stretcher', 'Transport', 'Available', 'ER Hallway']
            ];
            items.forEach(item => {
                db.run("INSERT INTO inventory (item_code, name, category, status, location) VALUES (?, ?, ?, ?, ?)", item);
            });
            console.log('[DB] Seeded inventory items');
        }
    });
};

seedDatabase();

// Middleware
const authMiddleware = (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Unauthorized - No token provided' });
    jwt.verify(token, JWT_SECRET, (err, decoded) => {
        if (err) return res.status(401).json({ error: 'Invalid or expired token' });
        req.user = decoded;
        next();
    });
};

const roleMiddleware = (allowedRoles) => (req, res, next) => {
    if (!allowedRoles.includes(req.user.role)) {
        return res.status(403).json({ error: 'Forbidden - Insufficient permissions' });
    }
    next();
};

// ==================== AUTH ROUTES ====================

// Login Route (Step 1 - Validates credentials, sends OTP)
app.post('/api/auth/login', (req, res) => {
    const { emp_id, password } = req.body;
    
    if (!emp_id || !password) {
        return res.status(400).json({ error: 'Employee ID and password are required' });
    }

    db.get("SELECT * FROM users WHERE emp_id = ?", [emp_id], async (err, user) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        if (!user) return res.status(401).json({ error: 'Invalid credentials' });
        if (!bcrypt.compareSync(password, user.password)) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        // Generate short-lived token for 2FA
        const tempToken = jwt.sign({ id: user.id, emp_id: user.emp_id, pending2FA: true }, JWT_SECRET, { expiresIn: '5m' });
        
        // Generate OTP
        const otp = encryption.generateOTP(6);
        try {
            await redis.setOtp(emp_id, otp, 300);
        } catch (e) {
            console.error('[OTP] Store failed:', e.message);
            return res.status(500).json({ error: 'Could not start two-factor verification' });
        }

        // Send OTP via SMS if phone available
        if (user.phone) {
            taskQueue.enqueue('SEND_OTP', { phone: user.phone, otp });
        }

        // In dev mode, return OTP for testing
        const mockOTP =
            process.env.NODE_ENV === 'production' ? undefined : otp;

        res.json({ 
            requires2FA: true, 
            tempToken, 
            mockOTP,
            message: 'OTP sent to your registered phone number'
        });
    });
});

// 2FA Verification Route (Step 2 - Validates OTP, issues final token)
app.post('/api/auth/verify-2fa', (req, res) => {
    const { otp } = req.body;
    const token = req.headers.authorization?.split(' ')[1];
    
    if (!token) return res.status(401).json({ error: 'Missing temp token' });
    if (!otp) return res.status(400).json({ error: 'OTP is required' });

    jwt.verify(token, JWT_SECRET, (err, decoded) => {
        if (err) return res.status(401).json({ error: 'Invalid or expired login session' });
        if (!decoded.pending2FA) return res.status(400).json({ error: 'Invalid token state' });

        redis.getOtp(decoded.emp_id).then((storedOTP) => {
            if (!storedOTP || storedOTP.otp !== otp || Date.now() > storedOTP.expires) {
                return res.status(401).json({ error: 'Invalid or expired OTP' });
            }

            redis.deleteOtp(decoded.emp_id).catch(() => {});

            db.get("SELECT * FROM users WHERE emp_id = ?", [decoded.emp_id], (err, user) => {
                if (err || !user) return res.status(500).json({ error: 'User not found' });

                const finalToken = jwt.sign(
                    { id: user.id, emp_id: user.emp_id, role: user.role, department: user.department },
                    JWT_SECRET,
                    { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
                );

                // Mask PII
                const userResp = { ...user };
                if (user.role !== 'Admin' && user.role !== 'HR') {
                    userResp.phone = '***-***-****';
                }
                delete userResp.password;

                // Audit login
                db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                    ['user', user.id, 'LOGIN', user.emp_id, JSON.stringify({ timestamp: new Date() })]);

                res.json({ token: finalToken, user: userResp });
            });
        }).catch(() => res.status(500).json({ error: 'OTP verification failed' }));
    });
});

// Get current user
app.get('/api/auth/me', authMiddleware, (req, res) => {
    db.get("SELECT id, emp_id, role, name, phone, department FROM users WHERE emp_id = ?", [req.user.emp_id], (err, user) => {
        if (err || !user) return res.status(404).json({ error: 'User not found' });
        
        const userResp = { ...user };
        if (user.role !== 'Admin' && user.role !== 'HR') {
            userResp.phone = '***-***-****';
        }
        res.json(userResp);
    });
});

// ==================== INVENTORY ROUTES ====================

app.get('/api/inventory', authMiddleware, async (req, res) => {
    const cacheKey = 'all_inventory';
    
    // Try cache first
    const cached = await redis.getCache(cacheKey);
    if (cached) {
        return res.json({ source: 'cache', data: cached });
    }

    db.all("SELECT * FROM inventory ORDER BY last_updated DESC", async (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        
        // Cache for 5 minutes
        await redis.setCache(cacheKey, rows, 300);
        res.json({ source: 'database', data: rows });
    });
});

app.get('/api/inventory/:id', authMiddleware, async (req, res) => {
    const { id } = req.params;
    const cacheKey = `inventory_${id}`;
    
    const cached = await redis.getCache(cacheKey);
    if (cached) {
        return res.json({ source: 'cache', data: cached });
    }

    db.get("SELECT * FROM inventory WHERE id = ? OR item_code = ?", [id, id], async (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!row) return res.status(404).json({ error: 'Item not found' });
        
        await redis.setCache(cacheKey, row, 300);
        res.json({ source: 'database', data: row });
    });
});

app.post('/api/inventory', authMiddleware, roleMiddleware(['Admin', 'Department Head']), async (req, res) => {
    const { item_code, name, category, status, location } = req.body;
    
    if (!item_code || !name) {
        return res.status(400).json({ error: 'Item code and name are required' });
    }

    db.run(
        "INSERT INTO inventory (item_code, name, category, status, location) VALUES (?, ?, ?, ?, ?)",
        [item_code, name, category || 'General', status || 'Available', location || 'Unknown'],
        async function (err) {
            if (err) return res.status(500).json({ error: err.message });
            
            // Invalidate cache
            await redis.deleteCache('all_inventory');
            
            // Audit log
            db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                ['inventory', this.lastID, 'CREATE', req.user.emp_id, JSON.stringify(req.body)]);

            res.json({ id: this.lastID, item_code, name, category, status, location });
        }
    );
});

app.put('/api/inventory/:id', authMiddleware, roleMiddleware(['Admin', 'Department Head']), async (req, res) => {
    const { id } = req.params;
    const { name, category, status, location } = req.body;

    db.run(
        "UPDATE inventory SET name = COALESCE(?, name), category = COALESCE(?, category), status = COALESCE(?, status), location = COALESCE(?, location), last_updated = CURRENT_TIMESTAMP WHERE id = ?",
        [name, category, status, location, id],
        async function (err) {
            if (err) return res.status(500).json({ error: err.message });
            if (this.changes === 0) return res.status(404).json({ error: 'Item not found' });
            
            await redis.deleteCache('all_inventory');
            await redis.deleteCache(`inventory_${id}`);
            
            db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                ['inventory', id, 'UPDATE', req.user.emp_id, JSON.stringify(req.body)]);

            res.json({ message: 'Inventory item updated', changes: this.changes });
        }
    );
});

// ==================== SCHEDULING ROUTES ====================

app.get('/api/shifts', authMiddleware, (req, res) => {
    const { dept, status, date_from, date_to } = req.query;
    let query = "SELECT s.*, u.name as emp_name FROM shifts s LEFT JOIN users u ON s.emp_id = u.emp_id WHERE 1=1";
    const params = [];

    if (dept) {
        query += " AND s.dept = ?";
        params.push(dept);
    }
    if (status) {
        query += " AND s.status = ?";
        params.push(status);
    }
    if (date_from) {
        query += " AND s.date >= ?";
        params.push(date_from);
    }
    if (date_to) {
        query += " AND s.date <= ?";
        params.push(date_to);
    }

    query += " ORDER BY s.date DESC, s.shift_time";

    db.all(query, params, (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/shifts', authMiddleware, roleMiddleware(['Department Head', 'Admin']), (req, res) => {
    const { dept, date, shift_time, emp_id, status, is_urgent } = req.body;
    
    if (!dept || !date || !shift_time) {
        return res.status(400).json({ error: 'Department, date, and shift time are required' });
    }

    // CONFLICT CHECK (Regulatory Compliance - max hours, double booking)
    db.get("SELECT * FROM shifts WHERE emp_id = ? AND date = ? AND shift_time = ?", [emp_id, date, shift_time], (err, row) => {
        if (err) return res.status(500).json({ error: 'Database check failed' });
        if (row) {
            return res.status(409).json({ error: `Conflict: Employee ${emp_id} already has a shift on ${date} at ${shift_time}` });
        }

        // Check if employee already has 2 shifts that day (labor law compliance)
        db.get("SELECT COUNT(*) as count FROM shifts WHERE emp_id = ? AND date = ?", [emp_id, date], (err, result) => {
            if (result?.count >= 2) {
                return res.status(409).json({ error: `Labor law violation: Employee ${emp_id} already has maximum shifts for ${date}` });
            }

            db.run(
                "INSERT INTO shifts (dept, date, shift_time, emp_id, status, is_urgent) VALUES (?, ?, ?, ?, ?, ?)",
                [dept, date, shift_time, emp_id || null, status || 'Draft', is_urgent ? 1 : 0],
                function (err) {
                    if (err) return res.status(500).json({ error: err.message });
                    const shiftId = this.lastID;

                    // Audit log
                    db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                        ['shift', shiftId, 'CREATE', req.user.emp_id, JSON.stringify(req.body)]);

                    // SMS Alert for Urgent shifts
                    if (is_urgent) {
                        taskQueue.enqueue('SMS_ALERT', { shiftId, dept, date, time: shift_time });
                    }

                    res.json({ id: shiftId, message: 'Shift created successfully' });
                }
            );
        });
    });
});

app.put('/api/shifts/:id', authMiddleware, roleMiddleware(['Department Head', 'Admin']), (req, res) => {
    const { id } = req.params;
    const { dept, date, shift_time, emp_id, status, is_urgent } = req.body;

    db.run(
        "UPDATE shifts SET dept = COALESCE(?, dept), date = COALESCE(?, date), shift_time = COALESCE(?, shift_time), emp_id = COALESCE(?, emp_id), status = COALESCE(?, status), is_urgent = COALESCE(?, is_urgent) WHERE id = ?",
        [dept, date, shift_time, emp_id, status, is_urgent ? 1 : 0, id],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });
            if (this.changes === 0) return res.status(404).json({ error: 'Shift not found' });

            db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                ['shift', id, 'UPDATE', req.user.emp_id, JSON.stringify(req.body)]);

            res.json({ message: 'Shift updated', changes: this.changes });
        }
    );
});

app.delete('/api/shifts/:id', authMiddleware, roleMiddleware(['Admin']), (req, res) => {
    const { id } = req.params;

    db.run("DELETE FROM shifts WHERE id = ?", [id], function (err) {
        if (err) return res.status(500).json({ error: err.message });
        if (this.changes === 0) return res.status(404).json({ error: 'Shift not found' });

        db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
            ['shift', id, 'DELETE', req.user.emp_id, JSON.stringify({ deleted: true })]);

        res.json({ message: 'Shift deleted' });
    });
});

app.post('/api/shifts/publish', authMiddleware, roleMiddleware(['Department Head', 'Admin']), (req, res) => {
    const { shift_ids } = req.body || {};

    if (shift_ids && Array.isArray(shift_ids)) {
        // Publish specific shifts
        const placeholders = shift_ids.map(() => '?').join(',');
        db.run(`UPDATE shifts SET status = 'Published' WHERE id IN (${placeholders}) AND status = 'Draft'`, shift_ids, function(err) {
            if (err) return res.status(500).json({ error: err.message });

            db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                ['roster', 0, 'PUBLISH_SELECTED', req.user.emp_id, JSON.stringify({ count: this.changes, ids: shift_ids })]);

            res.json({ message: `Successfully published ${this.changes} shifts.` });
        });
    } else {
        // Publish all drafts
        db.run("UPDATE shifts SET status = 'Published' WHERE status = 'Draft'", function(err) {
            if (err) return res.status(500).json({ error: err.message });

            db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                ['roster', 0, 'PUBLISH_ALL', req.user.emp_id, `Published ${this.changes} shifts`]);

            res.json({ message: `Successfully published ${this.changes} drafts.` });
        });
    }
});

// ==================== LEAVE REQUEST ROUTES ====================

app.get('/api/leaves', authMiddleware, (req, res) => {
    const { status } = req.query;
    
    // Staff see their own, managers see all for their department
    if (req.user.role === 'Admin' || req.user.role === 'Department Head') {
        let query = "SELECT l.*, u.name as emp_name, u.department FROM leaves l LEFT JOIN users u ON l.emp_id = u.emp_id WHERE 1=1";
        const params = [];
        
        if (req.user.role === 'Department Head') {
            query += " AND u.department = ?";
            params.push(req.user.department);
        }
        if (status) {
            query += " AND l.status = ?";
            params.push(status);
        }
        query += " ORDER BY l.start_date DESC";
        
        db.all(query, params, (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows || []);
        });
    } else {
        let query = "SELECT * FROM leaves WHERE emp_id = ?";
        const params = [req.user.emp_id];
        
        if (status) {
            query += " AND status = ?";
            params.push(status);
        }
        query += " ORDER BY start_date DESC";
        
        db.all(query, params, (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows || []);
        });
    }
});

app.post('/api/leaves', authMiddleware, (req, res) => {
    const { start_date, end_date, reason } = req.body;
    
    if (!start_date || !end_date || !reason) {
        return res.status(400).json({ error: 'Start date, end date, and reason are required' });
    }

    db.run("INSERT INTO leaves (emp_id, start_date, end_date, reason, status) VALUES (?, ?, ?, ?, 'Pending')",
        [req.user.emp_id, start_date, end_date, reason],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });

            db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                ['leave', this.lastID, 'CREATE', req.user.emp_id, JSON.stringify(req.body)]);

            res.json({ id: this.lastID, status: 'Pending', message: 'Leave request submitted' });
        }
    );
});

// Manager: Approve/Reject Leave
app.put('/api/leaves/:id/status', authMiddleware, roleMiddleware(['Department Head', 'Admin']), async (req, res) => {
    const { id } = req.params;
    const { status, rejection_reason } = req.body;

    if (!['Approved', 'Rejected'].includes(status)) {
        return res.status(400).json({ error: 'Status must be Approved or Rejected' });
    }

    // Get leave request details
    db.get("SELECT l.*, u.phone FROM leaves l JOIN users u ON l.emp_id = u.emp_id WHERE l.id = ?", [id], (err, leave) => {
        if (err || !leave) return res.status(404).json({ error: 'Leave request not found' });

        // Check if manager has authority (same department or admin)
        if (req.user.role === 'Department Head') {
            db.get("SELECT department FROM users WHERE emp_id = ?", [leave.emp_id], (err, user) => {
                if (user?.department !== req.user.department) {
                    return res.status(403).json({ error: 'Not authorized for this employee' });
                }
                updateLeaveStatus();
            });
        } else {
            updateLeaveStatus();
        }

        function updateLeaveStatus() {
            db.run("UPDATE leaves SET status = ?, rejection_reason = ? WHERE id = ?",
                [status, rejection_reason || null, id],
                function(err) {
                    if (err) return res.status(500).json({ error: err.message });
                    if (this.changes === 0) return res.status(404).json({ error: 'Leave request not found' });

                    db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                        ['leave', id, status.toUpperCase(), req.user.emp_id, JSON.stringify({ status, rejection_reason })]);

                    // Send SMS notification
                    if (leave.phone) {
                        sms.sendLeaveStatusNotification(leave.phone, status.toLowerCase(), `${leave.start_date} to ${leave.end_date}`);
                    }

                    res.json({ message: `Leave request ${status.toLowerCase()}`, id, status });
                }
            );
        }
    });
});

// ==================== SHIFT SWAP ROUTES ====================

app.get('/api/swaps', authMiddleware, (req, res) => {
    const { status } = req.query;
    
    // Staff see their own, managers see all for their department
    if (req.user.role === 'Admin' || req.user.role === 'Department Head') {
        let query = `SELECT sr.*, s.dept, s.date, s.shift_time, 
                     u1.name as original_emp_name, u2.name as target_emp_name
                     FROM swap_requests sr 
                     JOIN shifts s ON sr.shift_id = s.id 
                     LEFT JOIN users u1 ON sr.original_emp_id = u1.emp_id
                     LEFT JOIN users u2 ON sr.target_emp_id = u2.emp_id
                     WHERE 1=1`;
        const params = [];
        
        if (req.user.role === 'Department Head') {
            query += " AND s.dept = ?";
            params.push(req.user.department);
        }
        if (status) {
            query += " AND sr.status = ?";
            params.push(status);
        }
        query += " ORDER BY sr.id DESC";
        
        db.all(query, params, (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows || []);
        });
    } else {
        let query = `SELECT sr.*, s.dept, s.date, s.shift_time,
                     u2.name as target_emp_name
                     FROM swap_requests sr 
                     JOIN shifts s ON sr.shift_id = s.id 
                     LEFT JOIN users u2 ON sr.target_emp_id = u2.emp_id
                     WHERE sr.original_emp_id = ? OR sr.target_emp_id = ?`;
        const params = [req.user.emp_id, req.user.emp_id];
        
        if (status) {
            query += " AND sr.status = ?";
            params.push(status);
        }
        query += " ORDER BY sr.id DESC";
        
        db.all(query, params, (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows || []);
        });
    }
});

app.post('/api/swaps', authMiddleware, (req, res) => {
    const { shift_id, target_emp_id } = req.body;
    
    if (!shift_id || !target_emp_id) {
        return res.status(400).json({ error: 'Shift ID and target employee ID are required' });
    }

    // Verify shift exists and belongs to requester
    db.get("SELECT * FROM shifts WHERE id = ?", [shift_id], (err, shift) => {
        if (err || !shift) return res.status(404).json({ error: 'Shift not found' });
        if (shift.emp_id !== req.user.emp_id) {
            return res.status(403).json({ error: 'You can only request swaps for your own shifts' });
        }

        // Verify target employee exists
        db.get("SELECT * FROM users WHERE emp_id = ?", [target_emp_id], (err, target) => {
            if (err || !target) return res.status(404).json({ error: 'Target employee not found' });

            db.run("INSERT INTO swap_requests (shift_id, original_emp_id, target_emp_id, status) VALUES (?, ?, ?, 'Pending')",
                [shift_id, req.user.emp_id, target_emp_id],
                function(err) {
                    if (err) return res.status(500).json({ error: err.message });

                    db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                        ['swap_request', this.lastID, 'CREATE', req.user.emp_id, JSON.stringify(req.body)]);

                    res.json({ id: this.lastID, status: 'Pending', message: 'Swap request submitted' });
                }
            );
        });
    });
});

// Manager: Approve/Reject Swap
app.put('/api/swaps/:id/status', authMiddleware, roleMiddleware(['Department Head', 'Admin']), (req, res) => {
    const { id } = req.params;
    const { status, rejection_reason } = req.body;

    if (!['Approved', 'Rejected'].includes(status)) {
        return res.status(400).json({ error: 'Status must be Approved or Rejected' });
    }

    db.get(`SELECT sr.*, s.dept, s.date, s.shift_time, u1.phone as original_phone, u2.phone as target_phone
            FROM swap_requests sr 
            JOIN shifts s ON sr.shift_id = s.id 
            LEFT JOIN users u1 ON sr.original_emp_id = u1.emp_id
            LEFT JOIN users u2 ON sr.target_emp_id = u2.emp_id
            WHERE sr.id = ?`, [id], (err, swap) => {
        if (err || !swap) return res.status(404).json({ error: 'Swap request not found' });

        // Check department authority
        if (req.user.role === 'Department Head' && swap.dept !== req.user.department) {
            return res.status(403).json({ error: 'Not authorized for this department' });
        }

        const updateSwap = () => {
            db.run("UPDATE swap_requests SET status = ?, rejection_reason = ? WHERE id = ?",
                [status, rejection_reason || null, id],
                function(err) {
                    if (err) return res.status(500).json({ error: err.message });
                    if (this.changes === 0) return res.status(404).json({ error: 'Swap request not found' });

                    // If approved, update the shift assignment
                    if (status === 'Approved') {
                        db.run("UPDATE shifts SET emp_id = ? WHERE id = ?", [swap.target_emp_id, swap.shift_id]);
                    }

                    db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                        ['swap_request', id, status.toUpperCase(), req.user.emp_id, JSON.stringify({ status, rejection_reason })]);

                    // Send SMS notifications
                    if (swap.original_phone) {
                        sms.sendSwapStatusNotification(swap.original_phone, status.toLowerCase(), swap.shift_id);
                    }
                    if (swap.target_phone) {
                        sms.sendSwapStatusNotification(swap.target_phone, status.toLowerCase(), swap.shift_id);
                    }

                    res.json({ message: `Swap request ${status.toLowerCase()}`, id, status });
                }
            );
        };

        updateSwap();
    });
});

// ==================== REPORTING ROUTES ====================

app.get('/api/reports/utilization', authMiddleware, roleMiddleware(['Admin', 'Department Head']), async (req, res) => {
    const format = req.query.format || 'pdf';
    taskQueue.enqueue('GENERATE_REPORT', { format, user: req.user.emp_id, timestamp: new Date() });
    res.json({ message: `Resource utilization report generation queued (${format}). Check reports folder.` });
});

app.get('/api/reports', authMiddleware, roleMiddleware(['Admin', 'Department Head']), (req, res) => {
    const reportList = reports.listReports();
    res.json(reportList);
});

app.get('/api/reports/download/:filename', authMiddleware, roleMiddleware(['Admin', 'Department Head']), (req, res) => {
    const { filename } = req.params;
    const filepath = reports.getReportFilePath(filename);
    
    if (!fs.existsSync(filepath)) {
        return res.status(404).json({ error: 'Report not found' });
    }

    res.download(filepath);
});

// ==================== USER MANAGEMENT ROUTES ====================

app.get('/api/users', authMiddleware, roleMiddleware(['Admin', 'HR']), (req, res) => {
    db.all("SELECT id, emp_id, role, name, phone, department FROM users", (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/users', authMiddleware, roleMiddleware(['Admin']), (req, res) => {
    const { emp_id, password, role, name, phone, department } = req.body;
    
    if (!emp_id || !password || !role || !name) {
        return res.status(400).json({ error: 'Employee ID, password, role, and name are required' });
    }

    const hash = bcrypt.hashSync(password, 10);
    db.run("INSERT INTO users (emp_id, password, role, name, phone, department) VALUES (?, ?, ?, ?, ?, ?)",
        [emp_id, hash, role, name, phone, department],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: this.lastID, emp_id, role, name, phone, department });
        }
    );
});

// ==================== AUDIT LOG ROUTES ====================

app.get('/api/audit', authMiddleware, roleMiddleware(['Admin']), (req, res) => {
    const { entity, action, limit = 100 } = req.query;
    let query = "SELECT * FROM audit_logs WHERE 1=1";
    const params = [];

    if (entity) {
        query += " AND entity = ?";
        params.push(entity);
    }
    if (action) {
        query += " AND action = ?";
        params.push(action);
    }
    query += " ORDER BY timestamp DESC LIMIT ?";
    params.push(parseInt(limit));

    db.all(query, params, (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// ==================== BARCODE / RFID SCAN ====================

app.post('/api/inventory/scan', authMiddleware, async (req, res) => {
    const { scan_code } = req.body;
    
    if (!scan_code) {
        return res.status(400).json({ error: 'scan_code is required' });
    }

    const cacheKey = `scan_${scan_code}`;
    const start = Date.now();

    // Try cache first for sub-1.5s response
    const cached = await redis.getCache(cacheKey);
    if (cached) {
        return res.json({
            source: 'cache',
            latency_ms: Date.now() - start,
            data: cached
        });
    }

    db.get("SELECT * FROM inventory WHERE item_code = ?", [scan_code], async (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!row) return res.status(404).json({ error: `Equipment not found for scan code: ${scan_code}` });

        // Cache the scan result for 5 minutes
        await redis.setCache(cacheKey, row, 300);

        // Audit log
        db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
            ['inventory', row.id, 'SCAN', req.user.emp_id, JSON.stringify({ scan_code })]);

        res.json({
            source: 'database',
            latency_ms: Date.now() - start,
            data: row
        });
    });
});

// ==================== LEGACY DATA IMPORT ====================

app.post('/api/admin/import-legacy', authMiddleware, roleMiddleware(['Admin']), (req, res) => {
    const { staff_records } = req.body;

    if (!staff_records || !Array.isArray(staff_records)) {
        return res.status(400).json({
            error: 'staff_records array is required. Format: [{ emp_id, name, phone, department, role }]'
        });
    }

    let importedCount = 0;
    let skippedCount = 0;
    const errors = [];

    const processRecord = (record, index) => {
        return new Promise((resolve) => {
            const { emp_id, name, phone, department, role } = record;

            if (!emp_id || !name) {
                errors.push({ index, emp_id, error: 'Missing emp_id or name' });
                skippedCount++;
                return resolve();
            }

            // Check if user already exists
            db.get("SELECT emp_id FROM users WHERE emp_id = ?", [emp_id], (err, existing) => {
                if (existing) {
                    skippedCount++;
                    return resolve();
                }

                // Import with a default password (must be changed on first login)
                const defaultPassword = bcrypt.hashSync('changeme123', 10);
                db.run(
                    "INSERT INTO users (emp_id, password, role, name, phone, department) VALUES (?, ?, ?, ?, ?, ?)",
                    [emp_id, defaultPassword, role || 'Staff', name, phone || null, department || null],
                    function(err) {
                        if (err) {
                            errors.push({ index, emp_id, error: err.message });
                            skippedCount++;
                        } else {
                            importedCount++;
                        }
                        resolve();
                    }
                );
            });
        });
    };

    Promise.all(staff_records.map((record, i) => processRecord(record, i)))
        .then(() => {
            // Audit log
            db.run("INSERT INTO audit_logs (entity, entity_id, action, user_id, changes) VALUES (?, ?, ?, ?, ?)",
                ['user', 0, 'LEGACY_IMPORT', req.user.emp_id,
                 JSON.stringify({ imported: importedCount, skipped: skippedCount, errors: errors.length })]);

            res.json({
                message: 'Legacy import complete',
                imported: importedCount,
                skipped: skippedCount,
                errors
            });
        });
});

// ==================== HEALTH CHECK ====================

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date(),
        redis: redis.isConnected() ? 'connected' : 'fallback',
        version: '1.0.0'
    });
});

// ==================== SERVER STARTUP ====================

const PORT = process.env.PORT || 3001;

const startServer = () => {
    if (process.env.HTTPS_ENABLED === 'true') {
        const sslKeyPath = process.env.SSL_KEY_PATH || './ssl/key.pem';
        const sslCertPath = process.env.SSL_CERT_PATH || './ssl/cert.pem';
        
        try {
            const key = fs.readFileSync(path.resolve(__dirname, sslKeyPath));
            const cert = fs.readFileSync(path.resolve(__dirname, sslCertPath));
            
            https.createServer({ key, cert }, app).listen(PORT, () => {
                console.log(`[HTTPS] Backend running securely on port ${PORT}`);
            });
        } catch (error) {
            console.log('[HTTPS] SSL certificates not found, falling back to HTTP');
            app.listen(PORT, () => {
                console.log(`[HTTP] Backend running on port ${PORT}`);
            });
        }
    } else {
        app.listen(PORT, () => {
            console.log(`[HTTP] Backend running on port ${PORT}`);
        });
    }
};

if (require.main === module) {
    startServer();
}

module.exports = { app, taskQueue };
