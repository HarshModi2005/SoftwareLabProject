# Hospital Management Scheduling & Inventory System

A Progressive Web App (PWA) for hospital staff scheduling, inventory management, and resource utilization reporting.

## Features

### Core Functionality
- **Authentication**: Employee ID + Password with 2FA (OTP via SMS)
- **Role-Based Access Control**: Admin, Department Head, Staff roles
- **Staff Roster Management**: Create, edit, publish shifts with conflict detection
- **Inventory Tracking**: Real-time lookup with Redis caching (<1.5s response)
- **Leave Management**: Request and approval workflow
- **Shift Swaps**: Request and approval workflow
- **Reporting**: PDF and XLSX resource utilization reports

### Technical Features
- **PWA with Offline-First**: Service Workers + IndexedDB sync queue
- **Real-time Caching**: Redis integration with fallback to in-memory
- **SMS Notifications**: Twilio integration for urgent shift alerts
- **Audit Logging**: Immutable audit trail for HIPAA compliance
- **TLS 1.3 Support**: HTTPS with modern cipher suites

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Frontend (React PWA)                      │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐        │
│  │Inventory│  │ Roster  │  │Self Svc │  │Approvals│        │
│  └────┬────┘  └────┬────┘  └────┬────┘  └────┬────┘        │
│       │            │            │            │               │
│  ┌────┴────────────┴────────────┴────────────┴────┐        │
│  │           Service Worker + IndexedDB            │        │
│  └─────────────────────────────────────────────────┘        │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Backend (Express.js)                      │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐        │
│  │   IAM   │  │Schedule │  │Inventory│  │ Reports │        │
│  └────┬────┘  └────┬────┘  └────┬────┘  └────┬────┘        │
│       │            │            │            │               │
│  ┌────┴────────────┴────────────┴────────────┴────┐        │
│  │              Background Task Queue               │        │
│  └─────────────────────────────────────────────────┘        │
└─────────────────────────────────────────────────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        ▼                     ▼                     ▼
   ┌─────────┐          ┌─────────┐          ┌─────────┐
   │ SQLite  │          │  Redis  │          │ Twilio  │
   │   DB    │          │  Cache  │          │   SMS   │
   └─────────┘          └─────────┘          └─────────┘
```

## Quick Start

### Prerequisites
- Node.js 18+
- Redis (optional, falls back to in-memory cache)
- Twilio account (optional, runs in mock mode)

### Installation

```bash
# Clone the repository
cd hospital-system

# Install backend dependencies
cd backend
npm install

# Install frontend dependencies
cd ../frontend
npm install

# Configure environment
cp ../backend/.env.example ../backend/.env
# Edit .env with your settings
```

### Running the Application

```bash
# Terminal 1: Start backend
cd backend
npm run dev

# Terminal 2: Start frontend
cd frontend
npm run dev
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:3001

### Default Credentials

| Role | Employee ID | Password |
|------|-------------|----------|
| Admin | admin | admin123 |
| Department Head | dept001 | dept123 |
| Staff | staff001 | staff123 |

## API Endpoints

### Authentication
- `POST /api/auth/login` - Login (returns 2FA requirement)
- `POST /api/auth/verify-2fa` - Verify OTP and get token
- `GET /api/auth/me` - Get current user

### Inventory
- `GET /api/inventory` - List all inventory (cached)
- `GET /api/inventory/:id` - Get single item
- `POST /api/inventory` - Create item (Admin/Dept Head)
- `PUT /api/inventory/:id` - Update item

### Shifts
- `GET /api/shifts` - List shifts (filterable)
- `POST /api/shifts` - Create shift (Dept Head/Admin)
- `PUT /api/shifts/:id` - Update shift
- `DELETE /api/shifts/:id` - Delete shift (Admin)
- `POST /api/shifts/publish` - Publish draft shifts

### Leave Requests
- `GET /api/leaves` - List leave requests
- `POST /api/leaves` - Submit leave request
- `PUT /api/leaves/:id/status` - Approve/Reject (Manager)

### Shift Swaps
- `GET /api/swaps` - List swap requests
- `POST /api/swaps` - Submit swap request
- `PUT /api/swaps/:id/status` - Approve/Reject (Manager)

### Reports
- `GET /api/reports/utilization` - Generate report (PDF/XLSX)
- `GET /api/reports` - List generated reports
- `GET /api/reports/download/:filename` - Download report

### Audit Logs
- `GET /api/audit` - View audit logs (Admin)

## Testing

```bash
cd backend
npm test
```

## Docker Deployment

```bash
# Build and run with Docker Compose
docker-compose up -d

# Or build manually
docker build -t hospital-system .
docker run -p 3001:3001 hospital-system
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| PORT | Server port | 3001 |
| NODE_ENV | Environment | development |
| JWT_SECRET | JWT signing key | (required) |
| JWT_EXPIRES_IN | Token expiry | 8h |
| REDIS_HOST | Redis hostname | localhost |
| REDIS_PORT | Redis port | 6379 |
| TWILIO_ACCOUNT_SID | Twilio SID | (mock mode) |
| TWILIO_AUTH_TOKEN | Twilio token | (mock mode) |
| TWILIO_PHONE_NUMBER | SMS sender | (mock mode) |
| HTTPS_ENABLED | Enable TLS | false |
| SSL_KEY_PATH | SSL key path | ./ssl/key.pem |
| SSL_CERT_PATH | SSL cert path | ./ssl/cert.pem |

## Project Structure

```
hospital-system/
├── backend/
│   ├── server.js          # Main Express server
│   ├── database.js        # SQLite schema
│   ├── redis.js           # Redis cache module
│   ├── sms.js             # Twilio SMS module
│   ├── encryption.js      # Crypto utilities
│   ├── reportGenerator.js # PDF/XLSX generator
│   ├── tests/             # Jest tests
│   └── reports/           # Generated reports
├── frontend/
│   ├── src/
│   │   ├── App.jsx        # Main React app
│   │   ├── offline.js     # Service Worker + IndexedDB
│   │   ├── pages/         # Page components
│   │   └── index.css      # Styles
│   └── public/
│       ├── sw.js          # Service Worker
│       └── manifest.json  # PWA manifest
├── .github/workflows/     # CI/CD pipeline
├── Dockerfile
├── docker-compose.yml
└── nginx.conf             # Production nginx config
```

## Compliance

- **HIPAA**: Immutable audit logging, PII masking
- **Labor Laws**: Shift conflict detection, max hours enforcement
- **Security**: AES-256 encryption, TLS 1.3, 2FA

## License

ISC
