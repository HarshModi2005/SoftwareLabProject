import React, { useState, useEffect } from 'react';

export default function Roster({ token, userRole }) {
  const [shifts, setShifts] = useState([]);
  const [newShift, setNewShift] = useState({ dept: 'ER', date: '', shift_time: '06:00-14:00', emp_id: '', is_urgent: false });

  useEffect(() => {
    fetchShifts();
  }, []);

  const fetchShifts = async () => {
    const res = await fetch('/api/shifts', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) {
      const data = await res.json();
      setShifts(data);
    }
  };

  const handleCreateShift = async (e) => {
    e.preventDefault();

    const payload = { ...newShift, status: 'Draft' };

    if (!navigator.onLine) {
      const { enqueueOfflineAction } = await import('../offline');
      await enqueueOfflineAction('CREATE_SHIFT', payload);
      alert('You are offline. This shift will sync when you are back online.');
      setNewShift({ ...newShift, date: '', emp_id: '', is_urgent: false });
      return;
    }

    try {
      const res = await fetch('/api/shifts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        fetchShifts();
        setNewShift({ ...newShift, date: '', emp_id: '', is_urgent: false });
      } else {
        const err = await res.json();
        alert(err.error || 'Could not create shift.');
      }
    } catch (error) {
      console.error(error);
      alert('Network error.');
    }
  };

  const handlePublish = async () => {
    const res = await fetch('/api/shifts/publish', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    alert(data.message || data.error);
    fetchShifts();
  };

  const isManager = userRole === 'Admin' || userRole === 'Department Head';

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Shift roster</h2>
        {isManager && (
          <button type="button" onClick={handlePublish} className="btn-primary btn-fat btn-publish">
            Publish drafts
          </button>
        )}
      </div>

      {isManager && (
        <form onSubmit={handleCreateShift} className="roster-form">
          <h3 className="section-heading">New shift</h3>
          <div className="roster-form-fields">
            <input className="input-fat" type="date" value={newShift.date} onChange={(e) => setNewShift({ ...newShift, date: e.target.value })} required />
            <input className="input-fat" type="text" placeholder="Employee ID" value={newShift.emp_id} onChange={(e) => setNewShift({ ...newShift, emp_id: e.target.value })} required />
            <select className="input-fat" value={newShift.shift_time} onChange={(e) => setNewShift({ ...newShift, shift_time: e.target.value })}>
              <option value="06:00-14:00">06:00 – 14:00</option>
              <option value="14:00-22:00">14:00 – 22:00</option>
              <option value="22:00-06:00">22:00 – 06:00 (night)</option>
            </select>
            <label className="text-muted checkbox-row">
              <input type="checkbox" checked={newShift.is_urgent} onChange={(e) => setNewShift({ ...newShift, is_urgent: e.target.checked })} />
              Urgent coverage
            </label>
            <button className="btn-primary btn-fat" type="submit">Create shift</button>
          </div>
        </form>
      )}

      <div className="stack-gap">
        {shifts.map((shift) => (
          <div
            key={shift.id}
            className={`shift-card ${shift.is_urgent ? 'shift-card-urgent' : ''}`}
          >
            <h4 className="shift-card-title">
              {shift.date} · {shift.shift_time} · {shift.dept}
            </h4>
            <p className="text-muted text-sm" style={{ margin: '0.35rem 0 0' }}>
              Assigned: <strong className="text-main">{shift.emp_id}</strong>
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.65rem', flexWrap: 'wrap' }}>
              {shift.is_urgent && <span className="badge urgent">Urgent</span>}
              <span className={`badge ${shift.status === 'Published' ? 'active' : 'pending'}`}>{shift.status}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
