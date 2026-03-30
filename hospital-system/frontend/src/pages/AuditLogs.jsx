import React, { useState, useEffect } from 'react';

export default function AuditLogs({ token, userRole }) {
  const [logs, setLogs] = useState([]);
  const [filters, setFilters] = useState({ entity: '', action: '', limit: 100 });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (userRole === 'Admin') {
      fetchLogs();
    }
  }, [userRole]);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.entity) params.set('entity', filters.entity);
      if (filters.action) params.set('action', filters.action);
      params.set('limit', filters.limit);

      const res = await fetch(`/api/audit?${params.toString()}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setLogs(await res.json());
      }
    } catch (error) {
      console.error('Failed to fetch audit logs:', error);
    }
    setLoading(false);
  };

  const handleFilter = (e) => {
    e.preventDefault();
    fetchLogs();
  };

  if (userRole !== 'Admin') {
    return (
      <div className="access-denied">
        <h2>Access denied</h2>
        <p className="text-muted">Only administrators can view the audit trail.</p>
      </div>
    );
  }

  const getActionColor = (action) => {
    switch (action) {
      case 'CREATE': return '#10B981';
      case 'UPDATE': return '#F59E0B';
      case 'DELETE': return '#EF4444';
      case 'LOGIN': return '#0EA5E9';
      case 'GENERATE': return '#8B5CF6';
      case 'APPROVED': return '#10B981';
      case 'REJECTED': return '#EF4444';
      case 'PUBLISH_ALL': case 'PUBLISH_SELECTED': return '#38BDF8';
      default: return '#94A3B8';
    }
  };

  const formatChanges = (changesStr) => {
    try {
      const obj = JSON.parse(changesStr);
      return Object.entries(obj).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ');
    } catch {
      return changesStr || '—';
    }
  };

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Audit trail</h2>
        <span className="text-muted text-sm">Append-only log</span>
      </div>

      <form onSubmit={handleFilter} className="search-row" style={{ marginBottom: '1.25rem' }}>
        <select
          className="input-fat"
          value={filters.entity}
          onChange={(e) => setFilters({ ...filters, entity: e.target.value })}
          style={{ flex: 1, minWidth: '150px' }}
        >
          <option value="">All Entities</option>
          <option value="user">Users</option>
          <option value="shift">Shifts</option>
          <option value="roster">Roster</option>
          <option value="inventory">Inventory</option>
          <option value="leave">Leaves</option>
          <option value="swap_request">Swap Requests</option>
          <option value="report">Reports</option>
        </select>
        <select
          className="input-fat"
          value={filters.action}
          onChange={(e) => setFilters({ ...filters, action: e.target.value })}
          style={{ flex: 1, minWidth: '150px' }}
        >
          <option value="">All Actions</option>
          <option value="CREATE">Create</option>
          <option value="UPDATE">Update</option>
          <option value="DELETE">Delete</option>
          <option value="LOGIN">Login</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="GENERATE">Generate</option>
        </select>
        <button type="submit" className="btn-primary btn-fat">Apply Filters</button>
      </form>

      {/* Log Entries */}
      {loading ? (
        <p className="empty-state text-muted">Loading...</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Entity</th>
                <th>ID</th>
                <th>Action</th>
                <th>User</th>
                <th>Changes</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td style={{ whiteSpace: 'nowrap', fontSize: '0.85rem' }}>
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td>
                    <span style={{
                      background: 'rgba(14,165,233,0.15)',
                      color: '#38BDF8',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      textTransform: 'uppercase'
                    }}>
                      {log.entity}
                    </span>
                  </td>
                  <td style={{ color: '#94A3B8' }}>#{log.entity_id}</td>
                  <td>
                    <span style={{
                      background: `${getActionColor(log.action)}22`,
                      color: getActionColor(log.action),
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: '0.8rem',
                      fontWeight: 600
                    }}>
                      {log.action}
                    </span>
                  </td>
                  <td style={{ fontWeight: 500 }}>{log.user_id}</td>
                  <td style={{ fontSize: '0.8rem', color: '#94A3B8', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {formatChanges(log.changes)}
                  </td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '2rem', color: '#64748B' }}>
                    No audit records found for the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <p className="page-footnote">
        Audit entries are append-only.
      </p>
    </div>
  );
}
