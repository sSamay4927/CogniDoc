import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../services/api.js';
import { FileText, Clock, Hash, CheckSquare } from 'lucide-react';

/**
 * Document Detail Page: The lowest level of inspection.
 * 
 * This component provides a developer-centric view of a single processed document.
 * Instead of trying to render a pretty PDF viewer or a simulated invoice layout,
 * it leans into the "Technical Industrial" aesthetic by displaying the raw 
 * JSON extraction payload exactly as it was returned by the LLM.
 * 
 * This is crucial for debugging LLM accuracy and schema adherence.
 */
export const DocumentDetailPage: React.FC = () => {
  const { id } = useParams();
  const [doc, setDoc] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Fetch the specific document and its associated extraction payload
  useEffect(() => {
    const fetchDoc = async () => {
      try {
        const res = await api.get(`/batches/doc/${id}`);
        setDoc(res.data.document);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchDoc();
  }, [id]);

  if (loading) return <div style={{ padding: 'var(--space-8)' }} className="text-mono">LOADING_DOCUMENT_DATA...</div>;
  if (!doc) return <div style={{ padding: 'var(--space-8)' }} className="text-mono text-error">ERR: DOCUMENT_NOT_FOUND</div>;

  // We assume a 1:1 relationship between document and extraction for now
  const extraction = doc.extractions?.[0];

  return (
    <div style={{ display: 'flex', height: '100%', width: '100%' }}>
      
      {/* ── Left Pane: System Metadata ── */}
      {/* Displays operational data like Token Usage (critical for cost tracking) and Timestamps */}
      <div style={{ flex: 1, padding: 'var(--space-8)', borderRight: '1px solid var(--border-color)', overflowY: 'auto' }}>
        <Link to={`/batch/${doc.batchId}`} className="text-mono text-muted hover-accent" style={{ fontSize: '0.75rem', marginBottom: 'var(--space-8)', display: 'block' }}>
          &lt;&lt; RETURN_TO_BATCH
        </Link>

        <h1 className="text-display" style={{ fontSize: '2rem', marginBottom: 'var(--space-2)' }}>
          {doc.fileName}
        </h1>
        
        <div className="flex gap-2" style={{ marginBottom: 'var(--space-8)' }}>
          <span className="badge badge-success">{doc.status}</span>
          <span className="badge">{doc.documentType}</span>
        </div>

        <div className="panel flex-col gap-4">
          <h2 className="text-mono text-secondary" style={{ fontSize: '0.875rem' }}>SYSTEM_METADATA</h2>
          
          <div className="flex items-center gap-4">
            <Hash size={16} className="text-muted" />
            <div className="flex-col">
              <span className="text-mono text-muted" style={{ fontSize: '0.75rem' }}>DOC_ID</span>
              <span className="text-mono text-sm">{doc.id}</span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <Clock size={16} className="text-muted" />
            <div className="flex-col">
              <span className="text-mono text-muted" style={{ fontSize: '0.75rem' }}>PROCESSED_AT</span>
              <span className="text-mono text-sm">{new Date(doc.updatedAt).toLocaleString()}</span>
            </div>
          </div>

          {extraction && (
            <>
              {/* Telemetry data captured during the 'full-context' or 'retrieval-assisted' extraction */}
              <div className="flex items-center gap-4">
                <FileText size={16} className="text-muted" />
                <div className="flex-col">
                  <span className="text-mono text-muted" style={{ fontSize: '0.75rem' }}>MODEL</span>
                  <span className="text-mono text-sm">{extraction.modelName}</span>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <CheckSquare size={16} className="text-muted" />
                <div className="flex-col">
                  <span className="text-mono text-muted" style={{ fontSize: '0.75rem' }}>TOKENS (IN/OUT)</span>
                  <span className="text-mono text-sm">{extraction.inputTokens} / {extraction.outputTokens}</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ── Right Pane: Raw JSON Payload ── */}
      {/* Placed on a darker background to mimic a terminal or code editor */}
      <div style={{ flex: 1.5, backgroundColor: 'var(--bg-base)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: 'var(--space-4)', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between' }}>
          <span className="text-mono text-secondary text-sm">RAW_EXTRACTION.JSON</span>
        </div>
        
        <div style={{ padding: 'var(--space-8)', overflowY: 'auto', flex: 1 }}>
          {extraction ? (
            <pre className="text-mono" style={{ color: 'var(--text-primary)', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
              {JSON.stringify(extraction.dataJson, null, 2)}
            </pre>
          ) : (
            <div className="text-mono text-muted">NO_EXTRACTION_DATA_AVAILABLE</div>
          )}
        </div>
      </div>

    </div>
  );
};
