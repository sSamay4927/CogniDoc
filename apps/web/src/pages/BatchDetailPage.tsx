import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../services/api.js';

/**
 * Batch Detail Page: Real-time telemetry for background jobs.
 * 
 * When a user uploads 100 PDFs, BullMQ processes them concurrently. This page 
 * provides a live view of that progress. It uses short-polling (3s intervals) 
 * to fetch the latest state of all documents in the batch until the batch 
 * reaches a terminal state (COMPLETED or FAILED).
 */
export const BatchDetailPage: React.FC = () => {
  const { id } = useParams();
  const [batch, setBatch] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Fetches the parent batch and eagerly loads all child documents
  const fetchBatch = async () => {
    try {
      const res = await api.get(`/batches/${id}`);
      setBatch(res.data.batch);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBatch();
    // Dynamic Polling: We only hammer the API with requests if the batch is 
    // actively being processed. Once it finishes, the interval stops.
    const interval = setInterval(() => {
      if (batch?.status !== 'COMPLETED' && batch?.status !== 'FAILED') {
        fetchBatch();
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [id, batch?.status]);

  if (loading && !batch) {
    return <div style={{ padding: 'var(--space-8)' }} className="text-mono">LOADING_SYSTEM_DATA...</div>;
  }

  if (!batch) {
    return <div style={{ padding: 'var(--space-8)' }} className="text-mono text-error">ERR: BATCH_NOT_FOUND</div>;
  }

  // Calculate percentage for the hard-edged technical progress bar
  const progress = batch.totalDocuments > 0 
    ? Math.floor((batch.completedDocuments / batch.totalDocuments) * 100) 
    : 0;

  return (
    <div style={{ padding: 'var(--space-8)', maxWidth: '1200px', margin: '0 auto' }}>
      
      {/* ── Header ── */}
      <div style={{ marginBottom: 'var(--space-8)' }}>
        <h1 className="text-display" style={{ fontSize: '2rem' }}>BATCH_{batch.id.split('-')[0]}</h1>
        <div className="text-mono text-secondary" style={{ fontSize: '0.875rem' }}>
          ID: {batch.id}<br/>
          CREATED: {new Date(batch.createdAt).toLocaleString()}
        </div>
      </div>

      {/* ── Progress Panel ── */}
      <div className="panel" style={{ marginBottom: 'var(--space-8)' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 'var(--space-4)' }}>
          <span className="text-mono">SYSTEM_PROGRESS</span>
          <span className="text-mono text-accent">{progress}%</span>
        </div>
        
        {/* Technical Progress Bar (Sharp blocks, no rounding) */}
        <div style={{ width: '100%', height: '24px', backgroundColor: 'var(--bg-base)', border: '1px solid var(--border-color)', display: 'flex' }}>
          <div 
            style={{ 
              width: `${progress}%`, 
              backgroundColor: progress === 100 ? 'var(--status-success)' : 'var(--accent-primary)',
              transition: 'width 0.5s ease-in-out'
            }} 
          />
        </div>

        <div className="flex gap-8" style={{ marginTop: 'var(--space-4)' }}>
          <div className="text-mono text-sm">
            <span className="text-muted">TOTAL:</span> {batch.totalDocuments}
          </div>
          <div className="text-mono text-sm">
            <span className="text-muted">COMPLETED:</span> <span style={{ color: 'var(--status-success)' }}>{batch.completedDocuments}</span>
          </div>
          <div className="text-mono text-sm">
            <span className="text-muted">FAILED:</span> <span style={{ color: 'var(--status-error)' }}>{batch.failedDocuments}</span>
          </div>
          <div className="text-mono text-sm">
            <span className="text-muted">STATUS:</span> {batch.status}
          </div>
        </div>
      </div>

      {/* ── Documents Table ── */}
      {/* Lists every file uploaded in this specific batch and its individual extraction status */}
      <div className="panel" style={{ padding: 0 }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>DOC_ID</th>
              <th>FILENAME</th>
              <th>TYPE</th>
              <th>STATUS</th>
              <th>ACTION</th>
            </tr>
          </thead>
          <tbody>
            {batch.documents?.map((doc: any) => (
              <tr key={doc.id}>
                <td>{doc.id.split('-')[0]}</td>
                <td>{doc.fileName}</td>
                <td>{doc.documentType}</td>
                <td>
                  <span className={`badge badge-${doc.status.toLowerCase()}`}>
                    {doc.status}
                  </span>
                </td>
                <td>
                  {/* Prevent users from trying to view extraction data before the LLM finishes */}
                  {doc.status === 'COMPLETED' ? (
                    <Link 
                      to={`/document/${doc.id}`} 
                      className="text-mono text-accent" 
                      style={{ fontSize: '0.75rem', border: '1px solid var(--accent-primary)', padding: '2px 8px' }}
                    >
                      VIEW_DATA
                    </Link>
                  ) : (
                    <span className="text-mono text-muted" style={{ fontSize: '0.75rem' }}>WAIT</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
