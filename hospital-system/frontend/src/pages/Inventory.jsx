import React, { useState, useEffect } from 'react';

export default function Inventory({ token, userRole }) {
  const [items, setItems] = useState([]);
  const [allItems, setAllItems] = useState([]);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [newItem, setNewItem] = useState({
    item_code: '', name: '', category: 'General', status: 'Available', location: ''
  });
  const [searchTime, setSearchTime] = useState(null);

  const isManager = userRole === 'Admin' || userRole === 'Department Head';

  useEffect(() => {
    fetchInventory();
  }, []);

  const fetchInventory = async () => {
    const start = performance.now();
    const res = await fetch('/api/inventory', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) {
      const result = await res.json();
      const data = result.data || [];
      setItems(data);
      setAllItems(data);
      setSearchTime(Math.round(performance.now() - start));
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    const start = performance.now();
    if (!search) {
      setItems(allItems);
    } else {
      setItems(allItems.filter(item =>
        item.item_code.toLowerCase().includes(search.toLowerCase()) ||
        item.name.toLowerCase().includes(search.toLowerCase()) ||
        item.category.toLowerCase().includes(search.toLowerCase()) ||
        item.location.toLowerCase().includes(search.toLowerCase())
      ));
    }
    setSearchTime(Math.round(performance.now() - start));
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/inventory', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(newItem)
      });

      if (res.ok) {
        alert('Equipment added successfully');
        setNewItem({ item_code: '', name: '', category: 'General', status: 'Available', location: '' });
        setShowForm(false);
        fetchInventory();
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to add equipment');
      }
    } catch (error) {
      alert('Network error');
    }
  };

  const handleUpdateItem = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`/api/inventory/${editingItem.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(editingItem)
      });

      if (res.ok) {
        alert('Equipment updated successfully');
        setEditingItem(null);
        fetchInventory();
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to update equipment');
      }
    } catch (error) {
      alert('Network error');
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'Available': return '#10B981';
      case 'In Use': return '#F59E0B';
      case 'Maintenance': return '#EF4444';
      default: return '#94A3B8';
    }
  };

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Equipment inventory</h2>
        {isManager && (
          <button
            type="button"
            className="btn-primary btn-fat"
            onClick={() => { setShowForm(!showForm); setEditingItem(null); }}
          >
            {showForm ? 'Cancel' : 'Add equipment'}
          </button>
        )}
      </div>

      <form onSubmit={handleSearch} className="search-row">
        <input
          type="text"
          className="input-fat"
          placeholder="Search or scan barcode / RFID"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          autoFocus
        />
        <button type="submit" className="btn-primary btn-fat">Search</button>
        {search && (
          <button
            type="button"
            className="btn-secondary btn-fat"
            onClick={() => { setSearch(''); setItems(allItems); }}
          >
            Clear
          </button>
        )}
      </form>

      {searchTime !== null && (
        <p className="text-sm text-muted" style={{ marginBottom: '1rem' }}>
          {items.length} result{items.length !== 1 ? 's' : ''} · {searchTime} ms
          {searchTime < 1500 && <span className="sla-ok"> · under 1.5 s target</span>}
        </p>
      )}

      {showForm && (
        <form onSubmit={handleAddItem} className="card card-pad-lg" style={{ marginBottom: '1.5rem' }}>
          <h3 className="section-heading">Register equipment</h3>
          <div className="form-grid-2" style={{ marginTop: '0.75rem' }}>
            <input
              className="input-fat"
              type="text"
              placeholder="Item Code (e.g., DEF-002)"
              value={newItem.item_code}
              onChange={(e) => setNewItem({ ...newItem, item_code: e.target.value })}
              required
            />
            <input
              className="input-fat"
              type="text"
              placeholder="Equipment Name"
              value={newItem.name}
              onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
              required
            />
            <select
              className="input-fat"
              value={newItem.category}
              onChange={(e) => setNewItem({ ...newItem, category: e.target.value })}
            >
              <option value="General">General</option>
              <option value="Emergency">Emergency</option>
              <option value="Diagnostic">Diagnostic</option>
              <option value="Life Support">Life Support</option>
              <option value="Treatment">Treatment</option>
              <option value="Transport">Transport</option>
              <option value="Surgical">Surgical</option>
            </select>
            <select
              className="input-fat"
              value={newItem.status}
              onChange={(e) => setNewItem({ ...newItem, status: e.target.value })}
            >
              <option value="Available">Available</option>
              <option value="In Use">In Use</option>
              <option value="Maintenance">Maintenance</option>
            </select>
            <input
              className="input-fat"
              type="text"
              placeholder="Location (e.g., ER Room 3)"
              value={newItem.location}
              onChange={(e) => setNewItem({ ...newItem, location: e.target.value })}
              style={{ gridColumn: '1 / -1' }}
            />
          </div>
          <button type="submit" className="btn-primary btn-fat" style={{ marginTop: '1rem', width: '100%' }}>
            Save
          </button>
        </form>
      )}

      {editingItem && (
        <form
          onSubmit={handleUpdateItem}
          className="card card-pad-lg"
          style={{ marginBottom: '1.5rem', borderColor: 'rgba(245, 158, 11, 0.25)' }}
        >
          <div className="page-header" style={{ marginBottom: '0.75rem' }}>
            <h3 className="section-heading" style={{ margin: 0 }}>Edit {editingItem.item_code}</h3>
            <button type="button" className="btn-secondary btn-fat" onClick={() => setEditingItem(null)}>
              Cancel
            </button>
          </div>
          <div className="form-grid-2">
            <input
              className="input-fat"
              type="text"
              placeholder="Equipment Name"
              value={editingItem.name}
              onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
            />
            <select
              className="input-fat"
              value={editingItem.category}
              onChange={(e) => setEditingItem({ ...editingItem, category: e.target.value })}
            >
              <option value="General">General</option>
              <option value="Emergency">Emergency</option>
              <option value="Diagnostic">Diagnostic</option>
              <option value="Life Support">Life Support</option>
              <option value="Treatment">Treatment</option>
              <option value="Transport">Transport</option>
              <option value="Surgical">Surgical</option>
            </select>
            <select
              className="input-fat"
              value={editingItem.status}
              onChange={(e) => setEditingItem({ ...editingItem, status: e.target.value })}
            >
              <option value="Available">Available</option>
              <option value="In Use">In Use</option>
              <option value="Maintenance">Maintenance</option>
            </select>
            <input
              className="input-fat"
              type="text"
              placeholder="Location"
              value={editingItem.location}
              onChange={(e) => setEditingItem({ ...editingItem, location: e.target.value })}
            />
          </div>
          <button type="submit" className="btn-primary btn-fat" style={{ marginTop: '1rem', width: '100%', background: 'var(--warning)', color: '#fff' }}>
            Update
          </button>
        </form>
      )}

      <div className="stack-gap">
        {items.map((item) => (
          <div
            key={item.id}
            className="inventory-item-card"
            style={{ borderLeftColor: getStatusColor(item.status) }}
          >
            <div>
              <h3 className="inventory-item-title">
                {item.name}
                <span className="inventory-item-code">{item.item_code}</span>
              </h3>
              <div className="detail-row text-sm">
                <span
                  className="status-pill"
                  style={{
                    background: `${getStatusColor(item.status)}20`,
                    color: getStatusColor(item.status)
                  }}
                >
                  {item.status}
                </span>
                <span className="text-muted">{item.category}</span>
                <span><span className="text-muted">Location</span> {item.location}</span>
              </div>
            </div>
            {isManager && (
              <button
                type="button"
                className="btn-secondary btn-fat"
                style={{ minWidth: '88px' }}
                onClick={() => { setEditingItem({ ...item }); setShowForm(false); }}
              >
                Edit
              </button>
            )}
          </div>
        ))}
        {items.length === 0 && (
          <p className="empty-state text-muted">
            {search ? 'No matches. Try another search.' : 'No equipment loaded.'}
          </p>
        )}
      </div>

      <p className="page-footnote">
        List responses may be cached. Use the search field for barcode or quick lookup.
      </p>
    </div>
  );
}
