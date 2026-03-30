import React, { useState, useEffect } from 'react';

export default function SelfService({ token }) {
  const [leaves, setLeaves] = useState([]);
  const [leaveForm, setLeaveForm] = useState({ start_date: '', end_date: '', reason: '' });

  const [swapForm, setSwapForm] = useState({ shift_id: '', target_emp_id: '' });

  useEffect(() => {
    fetchLeaves();
  }, []);

  const fetchLeaves = async () => {
    const res = await fetch('/api/leaves', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) {
      setLeaves(await res.json());
    }
  };

  const handleLeaveSubmit = async (e) => {
    e.preventDefault();
    const payload = { ...leaveForm };

    if (!navigator.onLine) {
      const { enqueueOfflineAction } = await import('../offline');
      await enqueueOfflineAction('REQUEST_LEAVE', payload);
      alert('You are offline. Leave request queued for sync.');
      setLeaveForm({ start_date: '', end_date: '', reason: '' });
      return;
    }

    try {
      const res = await fetch('/api/leaves', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        fetchLeaves();
        setLeaveForm({ start_date: '', end_date: '', reason: '' });
      }
    } catch (e) {
      alert('Network error.');
    }
  };

  const handleSwapSubmit = async (e) => {
    e.preventDefault();
    const payload = { ...swapForm };

    if (!navigator.onLine) {
      const { enqueueOfflineAction } = await import('../offline');
      await enqueueOfflineAction('SWAP_SHIFT', payload);
      alert('You are offline. Swap request queued for sync.');
      setSwapForm({ shift_id: '', target_emp_id: '' });
      return;
    }

    try {
      const res = await fetch('/api/swaps', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        setSwapForm({ shift_id: '', target_emp_id: '' });
        alert('Swap request submitted for manager approval.');
      } else {
        alert('Could not submit swap request.');
      }
    } catch (e) {
      alert('Network error.');
    }
  };

  return (
    <div>
      <h2 className="page-title">Self service</h2>

      <div className="grid-2">
        <div className="card">
          <h3 className="section-heading">Leave request</h3>
          <form onSubmit={handleLeaveSubmit} className="form-stack" style={{ marginTop: '0.75rem' }}>
            <input className="input-fat" type="date" value={leaveForm.start_date} onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })} required />
            <input className="input-fat" type="date" value={leaveForm.end_date} onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })} required />
            <input className="input-fat" type="text" placeholder="Reason" value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} required />
            <button className="btn-primary btn-fat" type="submit">Submit leave</button>
          </form>

          <h4 className="section-heading" style={{ marginTop: '1.5rem' }}>Your requests</h4>
          <ul className="leave-list">
            {leaves.map((l) => (
              <li key={l.id}>{l.start_date} – {l.end_date} ({l.status})</li>
            ))}
            {leaves.length === 0 && <li className="text-muted">No leave history.</li>}
          </ul>
        </div>

        <div className="stack-gap">
          <div className="card">
            <h3 className="section-heading">Shift swap</h3>
            <form onSubmit={handleSwapSubmit} className="form-stack" style={{ marginTop: '0.75rem' }}>
              <input className="input-fat" type="number" placeholder="Shift ID" value={swapForm.shift_id} onChange={(e) => setSwapForm({ ...swapForm, shift_id: e.target.value })} required />
              <input className="input-fat" type="text" placeholder="Target employee ID" value={swapForm.target_emp_id} onChange={(e) => setSwapForm({ ...swapForm, target_emp_id: e.target.value })} required />
              <button className="btn-primary btn-fat" type="submit" style={{ background: 'var(--warning)', color: '#fff' }}>
                Submit swap request
              </button>
            </form>
          </div>

          <div className="help-panel">
            <h3 className="section-heading">Help</h3>
            <p className="text-muted text-sm" style={{ marginTop: '0.5rem' }}>
              Leave and swap requests go to your department head. You will get an SMS when there is a decision.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
