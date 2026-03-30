const request = require('supertest');
const { app } = require('../server');
const db = require('../database');

// Test configuration
const TEST_PORT = 3002;
let server;

describe('Hospital Management System API', () => {
    
    beforeAll((done) => {
        server = app.listen(TEST_PORT, () => {
            console.log(`Test server running on port ${TEST_PORT}`);
            done();
        });
    });

    afterAll((done) => {
        server.close(() => {
            db.close();
            done();
        });
    });

    // ==================== HEALTH CHECK ====================
    describe('GET /api/health', () => {
        it('should return health status', async () => {
            const res = await request(server).get('/api/health');
            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('status', 'ok');
            expect(res.body).toHaveProperty('timestamp');
        });
    });

    // ==================== AUTHENTICATION ====================
    describe('Authentication', () => {
        describe('POST /api/auth/login', () => {
            it('should require employee ID and password', async () => {
                const res = await request(server)
                    .post('/api/auth/login')
                    .send({});
                expect(res.status).toBe(400);
                expect(res.body).toHaveProperty('error');
            });

            it('should reject invalid credentials', async () => {
                const res = await request(server)
                    .post('/api/auth/login')
                    .send({ emp_id: 'nonexistent', password: 'wrong' });
                expect(res.status).toBe(401);
            });

            it('should login admin and return 2FA requirement', async () => {
                const res = await request(server)
                    .post('/api/auth/login')
                    .send({ emp_id: 'admin', password: 'admin123' });
                expect(res.status).toBe(200);
                expect(res.body).toHaveProperty('requires2FA', true);
                expect(res.body).toHaveProperty('tempToken');
            });
        });

        describe('POST /api/auth/verify-2fa', () => {
            let tempToken;

            beforeEach(async () => {
                const res = await request(server)
                    .post('/api/auth/login')
                    .send({ emp_id: 'admin', password: 'admin123' });
                tempToken = res.body.tempToken;
            });

            it('should require OTP', async () => {
                const res = await request(server)
                    .post('/api/auth/verify-2fa')
                    .set('Authorization', `Bearer ${tempToken}`)
                    .send({});
                expect(res.status).toBe(400);
            });

            it('should reject invalid OTP', async () => {
                const res = await request(server)
                    .post('/api/auth/verify-2fa')
                    .set('Authorization', `Bearer ${tempToken}`)
                    .send({ otp: '000000' });
                expect(res.status).toBe(401);
            });
        });
    });

    // ==================== INVENTORY ====================
    describe('Inventory Management', () => {
        let authToken;

        beforeEach(async () => {
            // Login and get token
            const loginRes = await request(server)
                .post('/api/auth/login')
                .send({ emp_id: 'admin', password: 'admin123' });
            
            const tempToken = loginRes.body.tempToken;
            const otp = loginRes.body.mockOTP;

            const verifyRes = await request(server)
                .post('/api/auth/verify-2fa')
                .set('Authorization', `Bearer ${tempToken}`)
                .send({ otp });
            
            authToken = verifyRes.body.token;
        });

        describe('GET /api/inventory', () => {
            it('should require authentication', async () => {
                const res = await request(server).get('/api/inventory');
                expect(res.status).toBe(401);
            });

            it('should return inventory list', async () => {
                const res = await request(server)
                    .get('/api/inventory')
                    .set('Authorization', `Bearer ${authToken}`);
                expect(res.status).toBe(200);
                expect(res.body).toHaveProperty('data');
                expect(Array.isArray(res.body.data)).toBe(true);
            });
        });

        describe('POST /api/inventory', () => {
            it('should create new inventory item', async () => {
                const res = await request(server)
                    .post('/api/inventory')
                    .set('Authorization', `Bearer ${authToken}`)
                    .send({
                        item_code: 'TEST-001',
                        name: 'Test Equipment',
                        category: 'Test',
                        status: 'Available',
                        location: 'Test Lab'
                    });
                expect(res.status).toBe(200);
                expect(res.body).toHaveProperty('id');
            });
        });
    });

    // ==================== SHIFTS ====================
    describe('Shift Management', () => {
        let authToken;

        beforeEach(async () => {
            const loginRes = await request(server)
                .post('/api/auth/login')
                .send({ emp_id: 'admin', password: 'admin123' });
            
            const verifyRes = await request(server)
                .post('/api/auth/verify-2fa')
                .set('Authorization', `Bearer ${loginRes.body.tempToken}`)
                .send({ otp: loginRes.body.mockOTP });
            
            authToken = verifyRes.body.token;
        });

        describe('GET /api/shifts', () => {
            it('should return shifts list', async () => {
                const res = await request(server)
                    .get('/api/shifts')
                    .set('Authorization', `Bearer ${authToken}`);
                expect(res.status).toBe(200);
                expect(Array.isArray(res.body)).toBe(true);
            });
        });

        describe('POST /api/shifts', () => {
            it('should create new shift', async () => {
                const res = await request(server)
                    .post('/api/shifts')
                    .set('Authorization', `Bearer ${authToken}`)
                    .send({
                        dept: 'ER',
                        date: '2024-12-25',
                        shift_time: '06:00-14:00',
                        emp_id: 'staff001',
                        status: 'Draft',
                        is_urgent: false
                    });
                expect(res.status).toBe(200);
                expect(res.body).toHaveProperty('id');
            });

            it('should reject duplicate shifts for same employee', async () => {
                // Create first shift
                await request(server)
                    .post('/api/shifts')
                    .set('Authorization', `Bearer ${authToken}`)
                    .send({
                        dept: 'ER',
                        date: '2024-12-26',
                        shift_time: '06:00-14:00',
                        emp_id: 'staff001',
                        status: 'Draft'
                    });

                // Try duplicate
                const res = await request(server)
                    .post('/api/shifts')
                    .set('Authorization', `Bearer ${authToken}`)
                    .send({
                        dept: 'ICU',
                        date: '2024-12-26',
                        shift_time: '06:00-14:00',
                        emp_id: 'staff001',
                        status: 'Draft'
                    });
                expect(res.status).toBe(409);
            });
        });

        describe('POST /api/shifts/publish', () => {
            it('should publish draft shifts', async () => {
                const res = await request(server)
                    .post('/api/shifts/publish')
                    .set('Authorization', `Bearer ${authToken}`);
                expect(res.status).toBe(200);
                expect(res.body).toHaveProperty('message');
            });
        });
    });

    // ==================== LEAVES ====================
    describe('Leave Management', () => {
        let authToken;

        beforeEach(async () => {
            const loginRes = await request(server)
                .post('/api/auth/login')
                .send({ emp_id: 'admin', password: 'admin123' });
            
            const verifyRes = await request(server)
                .post('/api/auth/verify-2fa')
                .set('Authorization', `Bearer ${loginRes.body.tempToken}`)
                .send({ otp: loginRes.body.mockOTP });
            
            authToken = verifyRes.body.token;
        });

        describe('POST /api/leaves', () => {
            it('should create leave request', async () => {
                const res = await request(server)
                    .post('/api/leaves')
                    .set('Authorization', `Bearer ${authToken}`)
                    .send({
                        start_date: '2024-12-25',
                        end_date: '2024-12-26',
                        reason: 'Holiday'
                    });
                expect(res.status).toBe(200);
                expect(res.body).toHaveProperty('status', 'Pending');
            });
        });

        describe('GET /api/leaves', () => {
            it('should return leave requests', async () => {
                const res = await request(server)
                    .get('/api/leaves')
                    .set('Authorization', `Bearer ${authToken}`);
                expect(res.status).toBe(200);
                expect(Array.isArray(res.body)).toBe(true);
            });
        });
    });

    // ==================== SWAPS ====================
    describe('Swap Management', () => {
        let authToken;

        beforeEach(async () => {
            const loginRes = await request(server)
                .post('/api/auth/login')
                .send({ emp_id: 'admin', password: 'admin123' });
            
            const verifyRes = await request(server)
                .post('/api/auth/verify-2fa')
                .set('Authorization', `Bearer ${loginRes.body.tempToken}`)
                .send({ otp: loginRes.body.mockOTP });
            
            authToken = verifyRes.body.token;
        });

        describe('GET /api/swaps', () => {
            it('should return swap requests', async () => {
                const res = await request(server)
                    .get('/api/swaps')
                    .set('Authorization', `Bearer ${authToken}`);
                expect(res.status).toBe(200);
                expect(Array.isArray(res.body)).toBe(true);
            });
        });
    });

    // ==================== REPORTS ====================
    describe('Report Generation', () => {
        let authToken;

        beforeEach(async () => {
            const loginRes = await request(server)
                .post('/api/auth/login')
                .send({ emp_id: 'admin', password: 'admin123' });
            
            const verifyRes = await request(server)
                .post('/api/auth/verify-2fa')
                .set('Authorization', `Bearer ${loginRes.body.tempToken}`)
                .send({ otp: loginRes.body.mockOTP });
            
            authToken = verifyRes.body.token;
        });

        describe('GET /api/reports/utilization', () => {
            it('should queue report generation', async () => {
                const res = await request(server)
                    .get('/api/reports/utilization?format=pdf')
                    .set('Authorization', `Bearer ${authToken}`);
                expect(res.status).toBe(200);
                expect(res.body).toHaveProperty('message');
            });
        });

        describe('GET /api/reports', () => {
            it('should list reports', async () => {
                const res = await request(server)
                    .get('/api/reports')
                    .set('Authorization', `Bearer ${authToken}`);
                expect(res.status).toBe(200);
                expect(Array.isArray(res.body)).toBe(true);
            });
        });
    });

    // ==================== AUDIT LOGS ====================
    describe('Audit Logs', () => {
        let authToken;

        beforeEach(async () => {
            const loginRes = await request(server)
                .post('/api/auth/login')
                .send({ emp_id: 'admin', password: 'admin123' });
            
            const verifyRes = await request(server)
                .post('/api/auth/verify-2fa')
                .set('Authorization', `Bearer ${loginRes.body.tempToken}`)
                .send({ otp: loginRes.body.mockOTP });
            
            authToken = verifyRes.body.token;
        });

        describe('GET /api/audit', () => {
            it('should return audit logs for admin', async () => {
                const res = await request(server)
                    .get('/api/audit')
                    .set('Authorization', `Bearer ${authToken}`);
                expect(res.status).toBe(200);
                expect(Array.isArray(res.body)).toBe(true);
            });
        });
    });
});
