import React, { useState, useEffect } from 'react';

export default function Reports({ token, userRole }) {
  const [reports, setReports] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (userRole === 'Admin' || userRole === 'Department Head') {
      fetchReports();
    }
  }, [userRole]);

  const fetchReports = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/reports', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setReports(await res.json());
      }
    } catch (error) {
      console.error('Failed to fetch reports:', error);
    }
    setLoading(false);
  };

  const handleGenerate = async (format) => {
    setGenerating(true);
    try {
      const res = await fetch(`/api/reports/utilization?format=${format}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        alert(data.message);
        // Wait a moment for the report to generate, then refresh
        setTimeout(() => fetchReports(), 2000);
      } else {
        alert('Failed to generate report');
      }
    } catch (error) {
      alert('Network error');
    }
    setGenerating(false);
  };

  const handleDownload = (filename) => {
    const link = document.createElement('a');
    link.href = `/api/reports/download/${filename}`;
    link.setAttribute('download', filename);
    // Attach auth token via fetch and blob
    fetch(`/api/reports/download/${filename}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
    .then(res => res.blob())
    .then(blob => {
      const url = URL.createObjectURL(blob);
      link.href = url;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    })
    .catch(() => alert('Download failed'));
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  if (userRole !== 'Admin' && userRole !== 'Department Head') {
    return (
      <div className="access-denied">
        <h2>Access denied</h2>
        <p className="text-muted">Only administrators and department heads can open reports.</p>
      </div>
    );
  }

  const fileTypeLabel = (name) => (name.endsWith('.pdf') ? 'PDF' : 'XLSX');

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Resource utilization</h2>
      </div>

      <div className="card card-pad-lg stack-gap">
        <h3 className="section-heading">Generate report</h3>
        <p className="text-muted text-sm">
          Includes shifts, inventory, leave requests, and swap summaries. Generation runs in the background.
        </p>
        <div className="report-actions">
          <button
            type="button"
            className="btn-fat btn-report btn-report-pdf"
            onClick={() => handleGenerate('pdf')}
            disabled={generating}
          >
            {generating ? 'Generating...' : 'Generate PDF'}
          </button>
          <button
            type="button"
            className="btn-fat btn-report btn-report-xlsx"
            onClick={() => handleGenerate('xlsx')}
            disabled={generating}
          >
            {generating ? 'Generating...' : 'Generate spreadsheet'}
          </button>
        </div>
      </div>

      <h3 className="section-heading section-heading-spaced">Generated files</h3>
      {loading ? (
        <p className="empty-state text-muted">Loading...</p>
      ) : reports.length === 0 ? (
        <div className="empty-state text-muted">
          No reports yet. Generate one using the options above.
        </div>
      ) : (
        <div className="stack-gap">
          {reports.map((report, i) => (
            <div
              key={i}
              className={`report-row ${report.filename.endsWith('.pdf') ? 'report-row-pdf' : 'report-row-xlsx'}`}
            >
              <div>
                <h4 className="report-filename">
                  <span className={`file-type-badge ${report.filename.endsWith('.pdf') ? 'file-type-badge-pdf' : 'file-type-badge-xlsx'}`}>
                    {fileTypeLabel(report.filename)}
                  </span>
                  {report.filename}
                </h4>
                <p className="report-meta text-muted text-sm">
                  {formatFileSize(report.size)}
                  <span className="meta-sep"> · </span>
                  Created {new Date(report.created).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                className="btn-fat btn-primary-solid"
                onClick={() => handleDownload(report.filename)}
              >
                Download
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
