import React, { useState, useEffect } from 'react';

export default function UserManagement({ token, userRole }) {
  const [users, setUsers] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [newUser, setNewUser] = useState({
    emp_id: '', password: '', role: 'Staff', name: '', phone: '', department: 'ER'
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (userRole === 'Admin' || userRole === 'HR') {
      fetchUsers();
    }
  }, [userRole]);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/users', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setUsers(await res.json());
      }
    } catch (error) {
      console.error('Failed to fetch users:', error);
    }
    setLoading(false);
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(newUser)
      });

      if (res.ok) {
        alert('User created successfully');
        setNewUser({ emp_id: '', password: '', role: 'Staff', name: '', phone: '', department: 'ER' });
        setShowForm(false);
        fetchUsers();
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to create user');
      }
    } catch (error) {
      alert('Network error');
    }
  };

  if (userRole !== 'Admin' && userRole !== 'HR') {
    return (
      <div className="access-denied">
        <h2>Access denied</h2>
        <p className="text-muted">Only administrators and HR can manage users.</p>
      </div>
    );
  }

  const getRoleBadgeColor = (role) => {
    switch (role) {
      case 'Admin': return '#EF4444';
      case 'Department Head': return '#F59E0B';
      case 'HR': return '#8B5CF6';
      case 'Staff': return '#10B981';
      default: return '#94A3B8';
    }
  };

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Users</h2>
        {userRole === 'Admin' && (
          <button
            type="button"
            className="btn-primary btn-fat"
            onClick={() => setShowForm(!showForm)}
          >
            {showForm ? 'Cancel' : 'Add user'}
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleCreateUser} className="card card-pad-lg" style={{ marginBottom: '1.5rem' }}>
          <h3 className="section-heading">New employee</h3>
          <div className="form-grid-2" style={{ marginTop: '0.75rem' }}>
            <input
              className="input-fat"
              type="text"
              placeholder="Employee ID"
              value={newUser.emp_id}
              onChange={(e) => setNewUser({ ...newUser, emp_id: e.target.value })}
              required
            />
            <input
              className="input-fat"
              type="password"
              placeholder="Password"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              required
            />
            <input
              className="input-fat"
              type="text"
              placeholder="Full Name"
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              required
            />
            <input
              className="input-fat"
              type="tel"
              placeholder="Phone (+15555550000)"
              value={newUser.phone}
              onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
            />
            <select
              className="input-fat"
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
            >
              <option value="Staff">Staff</option>
              <option value="Department Head">Department Head</option>
              <option value="HR">HR</option>
              <option value="Admin">Admin</option>
            </select>
            <select
              className="input-fat"
              value={newUser.department}
              onChange={(e) => setNewUser({ ...newUser, department: e.target.value })}
            >
              <option value="ER">ER (Emergency Room)</option>
              <option value="ICU">ICU (Intensive Care Unit)</option>
              <option value="OPD">OPD (Outpatient)</option>
              <option value="Surgery">Surgery</option>
              <option value="Radiology">Radiology</option>
              <option value="Pharmacy">Pharmacy</option>
              <option value="Administration">Administration</option>
            </select>
          </div>
          <button type="submit" className="btn-primary btn-fat" style={{ marginTop: '1rem', width: '100%' }}>
            Create account
          </button>
        </form>
      )}

      {loading ? (
        <p className="empty-state text-muted">Loading users...</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Emp ID</th>
                <th>Name</th>
                <th>Role</th>
                <th>Department</th>
                <th>Phone</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td style={{ fontWeight: 600 }}>{u.emp_id}</td>
                  <td>{u.name}</td>
                  <td>
                    <span style={{
                      background: `${getRoleBadgeColor(u.role)}22`,
                      color: getRoleBadgeColor(u.role),
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: '0.8rem',
                      fontWeight: 600
                    }}>
                      {u.role}
                    </span>
                  </td>
                  <td>{u.department || '—'}</td>
                  <td style={{ color: '#94A3B8' }}>{u.phone || '—'}</td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: '#64748B' }}>
                    No users found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <p className="page-footnote">
        Phone numbers may be masked for users without admin or HR access.
      </p>
    </div>
  );
}
