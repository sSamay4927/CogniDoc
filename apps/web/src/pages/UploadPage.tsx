import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api.js';
import { UploadCloud, FileText, X } from 'lucide-react';

/**
 * Upload Page: The ingestion gateway.
 * 
 * Allows users to select multiple PDF files, assign a target schema (e.g. INVOICE), 
 * and upload them as a single "Batch" for processing by the background workers.
 * 
 * It uses `multipart/form-data` to handle raw binary file streams rather than 
 * base64 encoding them (which would bloat the payload size).
 */
export const UploadPage: React.FC = () => {
  const [files, setFiles] = useState<File[]>([]);
  // Default to INVOICE, this dictates which Zod schema the LLM uses for extraction
  const [docType, setDocType] = useState('INVOICE');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  // Accumulate files (allows the user to click the upload box multiple times)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setFiles(prev => [...prev, ...Array.from(e.target.files!)]);
    }
  };

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  };

  // Submit the manifest to the Express API
  const handleUpload = async () => {
    if (files.length === 0) return;
    setUploading(true);

    try {
      // Must use FormData to handle actual File objects in browser JS
      const formData = new FormData();
      files.forEach(f => formData.append('documents', f));
      formData.append('documentType', docType);

      await api.post('/batches', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      
      // On success, redirect to the Dashboard to watch the polling happen
      navigate('/');
    } catch (err) {
      console.error(err);
      alert('Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div style={{ padding: 'var(--space-8)', maxWidth: '1200px', margin: '0 auto' }}>
      
      {/* ── Header ── */}
      <div style={{ marginBottom: 'var(--space-8)' }}>
        <h1 className="text-display" style={{ fontSize: '2rem' }}>INGESTION_MODULE</h1>
        <p className="text-mono text-muted" style={{ fontSize: '0.875rem' }}>
          Initialize new extraction batch. Supported formats: PDF.
        </p>
      </div>

      <div style={{ display: 'flex', gap: 'var(--space-8)', alignItems: 'flex-start' }}>
        
        {/* ── Left Pane: Config & Actions ── */}
        <div className="panel flex-col gap-6" style={{ flex: 1, position: 'sticky', top: 'var(--space-8)' }}>
          <div className="flex-col gap-2">
            <label className="text-mono text-muted text-sm">TARGET_SCHEMA [DOC_TYPE]</label>
            <select 
              className="input" 
              value={docType} 
              onChange={(e) => setDocType(e.target.value)}
            >
              <option value="INVOICE">INVOICE</option>
              <option value="CONTRACT">CONTRACT</option>
              <option value="RECEIPT">RECEIPT</option>
              <option value="OTHER">OTHER (AUTO-DETECT)</option>
            </select>
          </div>

          {/* Hidden File Input mapped to a visually styled drag-and-drop zone */}
          <div 
            onClick={() => fileInputRef.current?.click()}
            style={{ 
              border: '1px dashed var(--border-focus)', 
              padding: 'var(--space-8)',
              textAlign: 'center',
              cursor: 'pointer',
              backgroundColor: 'var(--bg-base)'
            }}
          >
            <UploadCloud size={32} className="text-muted" style={{ margin: '0 auto var(--space-4)' }} />
            <div className="text-mono">SELECT_FILES</div>
            <div className="text-mono text-muted text-sm">or drag and drop here</div>
            <input 
              type="file" 
              multiple 
              accept=".pdf"
              ref={fileInputRef}
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
          </div>

          <button 
            className="btn btn-primary" 
            onClick={handleUpload}
            disabled={files.length === 0 || uploading}
            style={{ width: '100%', padding: 'var(--space-4)' }}
          >
            {uploading ? 'TRANSMITTING...' : `EXECUTE_BATCH [${files.length} FILES]`}
          </button>
        </div>

        {/* ── Right Pane: File Queue Manifest ── */}
        <div className="panel" style={{ flex: 2, minHeight: '400px' }}>
          <h2 className="text-mono text-secondary" style={{ fontSize: '0.875rem', marginBottom: 'var(--space-4)' }}>
            QUEUE_MANIFEST
          </h2>
          
          {files.length === 0 ? (
            <div className="text-mono text-muted">QUEUE_EMPTY</div>
          ) : (
            <div className="flex-col gap-2">
              {files.map((f, idx) => (
                <div 
                  key={idx} 
                  className="flex items-center justify-between"
                  style={{ 
                    border: '1px solid var(--border-color)', 
                    padding: 'var(--space-2) var(--space-4)',
                    backgroundColor: 'var(--bg-base)'
                  }}
                >
                  <div className="flex items-center gap-4">
                    <FileText size={16} className="text-muted" />
                    <span className="text-mono text-sm">{f.name}</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-mono text-muted" style={{ fontSize: '0.75rem' }}>
                      {(f.size / 1024).toFixed(1)} KB
                    </span>
                    <button onClick={() => removeFile(idx)} className="text-error" style={{ color: 'var(--status-error)' }}>
                      <X size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  );
};
