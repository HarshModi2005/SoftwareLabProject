import React, { useState, useEffect } from 'react';
import './index.css';

// Page imports
import Inventory from './pages/Inventory';
import Roster from './pages/Roster';
import SelfService from './pages/SelfService';
import Approvals from './pages/Approvals';
import Reports from './pages/Reports';
import UserManagement from './pages/UserManagement';
import AuditLogs from './pages/AuditLogs';

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || null);
  const [user, setUser] = useState(null);
  const [view, setView] = useState('inventory');
  const [loginStep, setLoginStep] = useState('credentials'); // 'credentials' or '2fa'
  const [tempToken, setTempToken] = useState(null);
  const [mockOTP, setMockOTP] = useState(null);
  const [empId, setEmpId] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');

  useEffect(() => {
    if (token) {
      const decoded = jwtDecode(token);
      setUser(decoded);
    }
  }, [token]);

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emp_id: empId, password })
      });
      const data = await res.json();
      
      if (res.ok && data.requires2FA) {
        setTempToken(data.tempToken);
        setMockOTP(data.mockOTP);
        setLoginStep('2fa');
      } else {
        alert(data.error || 'Login failed');
      }
    } catch (error) {
      alert('Network error');
    }
  };

  const handleVerify2FA = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/auth/verify-2fa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${tempToken}`
        },
        body: JSON.stringify({ otp })
      });
      const data = await res.json();
      
      if (res.ok) {
        localStorage.setItem('token', data.token);
        setToken(data.token);
        setUser(data.user);
        setLoginStep('credentials');
        setEmpId('');
        setPassword('');
        setOtp('');
      } else {
        alert(data.error || 'Verification failed');
      }
    } catch (error) {
      alert('Network error');
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
    setView('inventory');
  };

  // Login Screen
  if (!token) {
    return (
      <div className="login-container">
        <div className="login-box">
          <div className="login-header">
            <div className="login-mark" aria-hidden="true">HMS</div>
            <h1>Hospital Management System</h1>
            <p>Secure access</p>
          </div>

          {loginStep === 'credentials' ? (
            <form onSubmit={handleLogin} className="login-form">
              <div className="form-group">
                <label>Employee ID</label>
                <input
                  type="text"
                  className="input-fat"
                  placeholder="Enter your Employee ID"
                  value={empId}
                  onChange={(e) => setEmpId(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label>Password</label>
                <input
                  type="password"
                  className="input-fat"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn-primary btn-fat btn-full">
                Sign In
              </button>
              <p className="login-hint">
                Demo sign-in: admin / admin123
              </p>
            </form>
          ) : (
            <form onSubmit={handleVerify2FA} className="login-form">
              <div className="form-group">
                <label>Two-Factor Authentication</label>
                <p className="otp-message">Enter the 6-digit code sent to your phone</p>
                <input
                  type="text"
                  className="input-fat input-otp"
                  placeholder="000000"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  maxLength={6}
                  required
                  autoFocus
                />
                {mockOTP && (
                  <p className="otp-hint">Demo OTP: <strong>{mockOTP}</strong></p>
                )}
              </div>
              <button type="submit" className="btn-primary btn-fat btn-full">
                Verify
              </button>
              <button 
                type="button" 
                className="btn-secondary btn-fat btn-full"
                onClick={() => setLoginStep('credentials')}
              >
                Back
              </button>
            </form>
          )}
        </div>
        <OfflineBanner />
      </div>
    );
  }

  // Route to the correct page component
  const renderPage = () => {
    switch (view) {
      case 'inventory':
        return <Inventory token={token} userRole={user?.role} />;
      case 'roster':
        return <Roster token={token} userRole={user?.role} />;
      case 'selfservice':
        return <SelfService token={token} userRole={user?.role} />;
      case 'approvals':
        return <Approvals token={token} userRole={user?.role} />;
      case 'reports':
        return <Reports token={token} userRole={user?.role} />;
      case 'users':
        return <UserManagement token={token} userRole={user?.role} />;
      case 'audit':
        return <AuditLogs token={token} userRole={user?.role} />;
      default:
        return <Inventory token={token} userRole={user?.role} />;
    }
  };

  const isManager = user?.role === 'Admin' || user?.role === 'Department Head';
  const isAdmin = user?.role === 'Admin';
  const isAdminOrHR = user?.role === 'Admin' || user?.role === 'HR';

  return (
    <div className="app-container">
      <OfflineBanner />
      <nav className="nav">
        <h1 className="nav-title">HospitalSys</h1>
        <div className="nav-links">
          <button 
            className={`nav-link ${view === 'inventory' ? 'active' : ''}`} 
            onClick={() => setView('inventory')}
          >
            Inventory
          </button>
          <button 
            className={`nav-link ${view === 'roster' ? 'active' : ''}`} 
            onClick={() => setView('roster')}
          >
            Roster
          </button>
          <button 
            className={`nav-link ${view === 'selfservice' ? 'active' : ''}`} 
            onClick={() => setView('selfservice')}
          >
            Self Service
          </button>
          {isManager && (
            <button 
              className={`nav-link ${view === 'approvals' ? 'active' : ''}`} 
              onClick={() => setView('approvals')}
            >
              Approvals
            </button>
          )}
          {isManager && (
            <button 
              className={`nav-link ${view === 'reports' ? 'active' : ''}`} 
              onClick={() => setView('reports')}
            >
              Reports
            </button>
          )}
          {isAdminOrHR && (
            <button 
              className={`nav-link ${view === 'users' ? 'active' : ''}`} 
              onClick={() => setView('users')}
            >
              Users
            </button>
          )}
          {isAdmin && (
            <button 
              className={`nav-link ${view === 'audit' ? 'active' : ''}`} 
              onClick={() => setView('audit')}
            >
              Audit
            </button>
          )}
        </div>
        <div className="nav-user">
          <span className="user-badge">{user?.role}</span>
          <span className="nav-emp-id">{user?.emp_id}</span>
          <button className="btn-secondary btn-fat" onClick={logout}>
            Logout
          </button>
        </div>
      </nav>

      <main className="main-content panel">
        {renderPage()}
      </main>
    </div>
  );
}

function OfflineBanner() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      import('./offline').then(mod => mod.syncOfflineData());
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="offline-banner" role="status">
      You are offline. Pending actions will sync when the connection is restored.
    </div>
  );
}

function jwtDecode(token) {
  if (!token) return {};
  try {
    return JSON.parse(atob(token.split('.')[1]));
  } catch (e) {
    return {};
  }
}
