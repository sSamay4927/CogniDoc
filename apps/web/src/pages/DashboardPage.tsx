import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api.js';
import { RefreshCw, PlusSquare } from 'lucide-react';

/**
 * Dashboard Page: The operational nerve center.
 * 
 * This page lists all `DocumentBatches` historically uploaded by the user.
 * Because the backend extraction pipeline runs asynchronously via BullMQ workers,
 * a batch might be in a 'PROCESSING' state for several minutes.
 * 
 * To provide a "live" feel without the complexity of WebSockets, this component 
 * implements simple HTTP short-polling.
 */
export const DashboardPage: React.FC = () => {
  const [batches, setBatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Fetches the latest batch metadata for the authenticated user
  const fetchBatches = async () => {
    try {
      const res = await api.get('/batches');
      setBatches(res.data.batches);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBatches();
    // Short-polling mechanism: Re-fetch every 5 seconds.
    // In a massive scale app we'd use Server-Sent Events (SSE) or WebSockets, 
    // but for an internal tool, a 5s poll is perfectly acceptable and vastly simpler.
    const interval = setInterval(fetchBatches, 5000);
    return () => clearInterval(interval);
  }, []);

  // Maps backend enum states to visually distinct CSS badges
  const getStatusBadge = (status: string) => {
    const s = status.toLowerCase();
    if (s === 'completed') return <span className="badge badge-success">COMPLETED</span>;
    if (s === 'failed') return <span className="badge badge-error">FAILED</span>;
    if (s === 'processing') return <span className="badge badge-processing">PROCESSING</span>;
    return <span className="badge badge-queued">{status.toUpperCase()}</span>;
  };

  return (
    <div style={{ padding: 'var(--space-8)', maxWidth: '1200px', margin: '0 auto' }}>
      
      {/* ── Page Header & Actions ── */}
      <div className="flex items-center justify-between" style={{ marginBottom: 'var(--space-8)' }}>
        <div>
          <h1 className="text-display" style={{ fontSize: '2rem' }}>BATCH_REGISTRY</h1>
          <p className="text-mono text-muted" style={{ fontSize: '0.875rem' }}>
            Historical record of document processing jobs.
          </p>
        </div>
        
        <div className="flex gap-4">
          <button onClick={fetchBatches} className="btn" title="Refresh">
            <RefreshCw size={16} />
          </button>
          <Link to="/upload" className="btn btn-primary">
            <PlusSquare size={16} />
            NEW_BATCH
          </Link>
        </div>
      </div>

      {/* ── Data Grid ── */}
      <div className="panel" style={{ padding: 0 }}>
        {loading && batches.length === 0 ? (
          <div style={{ padding: 'var(--space-6)' }} className="text-mono text-muted">LOADING_DATA...</div>
        ) : batches.length === 0 ? (
          <div style={{ padding: 'var(--space-6)' }} className="text-mono text-muted">NO_BATCHES_FOUND.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>BATCH_ID</th>
                <th>TIMESTAMP</th>
                <th>DOCS</th>
                <th>STATUS</th>
                <th>ACTION</th>
              </tr>
            </thead>
            <tbody>
              {batches.map(b => (
                <tr key={b.id}>
                  <td>
                    <Link to={`/batch/${b.id}`} className="text-accent" style={{ textDecoration: 'underline' }}>
                      {/* Truncate UUIDs for cleaner display */}
                      {b.id.split('-')[0]}...
                    </Link>
                  </td>
                  <td>{new Date(b.createdAt).toLocaleString()}</td>
                  {/* Shows progress, e.g., 2 / 5 documents processed */}
                  <td>{b.completedDocuments} / {b.totalDocuments}</td>
                  <td>{getStatusBadge(b.status)}</td>
                  <td>
                    <Link to={`/batch/${b.id}`} className="text-mono text-secondary" style={{ fontSize: '0.75rem', border: '1px solid var(--border-color)', padding: '2px 8px' }}>
                      INSPECT
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
