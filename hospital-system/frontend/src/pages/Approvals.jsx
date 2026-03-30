import React, { useState, useEffect } from 'react';

export default function Approvals({ token, userRole }) {
  const [leaves, setLeaves] = useState([]);
  const [swaps, setSwaps] = useState([]);
  const [activeTab, setActiveTab] = useState('leaves');

  useEffect(() => {
    if (userRole === 'Admin' || userRole === 'Department Head') {
      fetchPendingRequests();
    }
  }, [userRole]);

  const fetchPendingRequests = async () => {
    try {
      const [leavesRes, swapsRes] = await Promise.all([
        fetch('/api/leaves?status=Pending', {
          headers: { 'Authorization': `Bearer ${token}` }
        }),
        fetch('/api/swaps?status=Pending', {
          headers: { 'Authorization': `Bearer ${token}` }
        })
      ]);

      if (leavesRes.ok) {
        setLeaves(await leavesRes.json());
      }
      if (swapsRes.ok) {
        setSwaps(await swapsRes.json());
      }
    } catch (error) {
      console.error('Failed to fetch requests:', error);
    }
  };

  const handleLeaveAction = async (id, status) => {
    try {
      const res = await fetch(`/api/leaves/${id}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ status })
      });

      if (res.ok) {
        alert(`Leave ${status.toLowerCase()}.`);
        fetchPendingRequests();
      } else {
        const err = await res.json();
        alert(err.error || 'Action failed.');
      }
    } catch (error) {
      alert('Network error.');
    }
  };

  const handleSwapAction = async (id, status) => {
    try {
      const res = await fetch(`/api/swaps/${id}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ status })
      });

      if (res.ok) {
        alert(`Swap ${status.toLowerCase()}.`);
        fetchPendingRequests();
      } else {
        const err = await res.json();
        alert(err.error || 'Action failed.');
      }
    } catch (error) {
      alert('Network error.');
    }
  };

  if (userRole !== 'Admin' && userRole !== 'Department Head') {
    return (
      <div className="access-denied">
        <h2>Access denied</h2>
        <p className="text-muted">Managers can review approvals here.</p>
      </div>
    );
  }

  return (
    <div>
      <h2 className="page-title" style={{ marginBottom: '1rem' }}>Approvals</h2>

      <div className="tabs-equal">
        <button
          type="button"
          className={`btn-fat tab-btn ${activeTab === 'leaves' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('leaves')}
        >
          Leave ({leaves.length})
        </button>
        <button
          type="button"
          className={`btn-fat tab-btn ${activeTab === 'swaps' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('swaps')}
        >
          Swaps ({swaps.length})
        </button>
      </div>

      {activeTab === 'leaves' && (
        <div className="stack-gap">
          {leaves.length === 0 ? (
            <div className="empty-state text-muted">No pending leave requests.</div>
          ) : (
            leaves.map((leave) => (
              <div key={leave.id} className="request-card request-card-leave">
                <div className="request-card-head">
                  <div>
                    <h4 className="shift-card-title" style={{ color: 'var(--text-main)' }}>
                      {leave.emp_name || leave.emp_id}
                    </h4>
                    <p className="text-sm" style={{ margin: '0.4rem 0' }}>
                      <strong>{leave.start_date}</strong>
                      {' – '}
                      <strong>{leave.end_date}</strong>
                    </p>
                    <p className="text-muted text-sm" style={{ margin: 0 }}>{leave.reason}</p>
                    {leave.department && (
                      <span className="badge pending" style={{ marginTop: '0.5rem', display: 'inline-block' }}>
                        {leave.department}
                      </span>
                    )}
                  </div>
                  <div className="request-actions">
                    <button type="button" className="btn-fat btn-approve" onClick={() => handleLeaveAction(leave.id, 'Approved')}>
                      Approve
                    </button>
                    <button type="button" className="btn-fat btn-reject" onClick={() => handleLeaveAction(leave.id, 'Rejected')}>
                      Reject
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'swaps' && (
        <div className="stack-gap">
          {swaps.length === 0 ? (
            <div className="empty-state text-muted">No pending swap requests.</div>
          ) : (
            swaps.map((swap) => (
              <div key={swap.id} className="request-card request-card-swap">
                <div className="request-card-head">
                  <div>
                    <h4 className="shift-card-title">
                      Shift #{swap.shift_id}
                      <span className="text-muted" style={{ fontWeight: 500 }}> · {swap.dept}</span>
                    </h4>
                    <p className="text-sm" style={{ margin: '0.4rem 0' }}>
                      {swap.date} · {swap.shift_time}
                    </p>
                    <p className="text-sm text-muted" style={{ margin: 0 }}>
                      <strong className="text-main">{swap.original_emp_name || swap.original_emp_id}</strong>
                      {' to '}
                      <strong className="text-main">{swap.target_emp_name || swap.target_emp_id}</strong>
                    </p>
                  </div>
                  <div className="request-actions">
                    <button type="button" className="btn-fat btn-approve" onClick={() => handleSwapAction(swap.id, 'Approved')}>
                      Approve
                    </button>
                    <button type="button" className="btn-fat btn-reject" onClick={() => handleSwapAction(swap.id, 'Rejected')}>
                      Reject
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
