import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext.js';
import api from '../services/api.js';
import { Navigate } from 'react-router-dom';
import { Terminal } from 'lucide-react';

/**
 * Authentication Page: JWT-based Login and Registration.
 * 
 * Heavily stylized to look like a terminal entry point. Handles the exchange of 
 * credentials for a JWT, which is then stored in the `AuthContext` and attached 
 * to all subsequent API requests.
 */
export const AuthPage: React.FC = () => {
  const { user, login } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Auto-redirect if the user is already authenticated
  if (user) {
    return <Navigate to="/" replace />;
  }

  // Handle both Login and Registration flows using the same form UI
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const endpoint = isLogin ? '/auth/login' : '/auth/register';
      const res = await api.post(endpoint, { email, password });
      // The API returns { token, user }. The `login` function saves the token 
      // to localStorage and updates the React context state.
      login(res.data.token, res.data.user);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', height: '100vh', width: '100vw' }}>
      {/* ── Left Pane: Technical Visual Branding ── */}
      {/* Uses ascii art and terminal styling to set the aesthetic tone immediately upon load */}
      <div style={{ 
        flex: 1, 
        backgroundColor: 'var(--bg-base)', 
        borderRight: '1px solid var(--border-color)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 'var(--space-8)'
      }}>
        <div>
          <h1 className="text-display" style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '2rem' }}>
            <Terminal size={32} className="text-accent" />
            DOC.INTEL
          </h1>
          <p className="text-mono text-muted" style={{ marginTop: '16px', maxWidth: '400px' }}>
            // Adaptive document intelligence system.
            <br/>// Neural extraction and vector semantic routing.
            <br/>// Authorized access only.
          </p>
        </div>
        
        <pre className="text-mono text-muted" style={{ fontSize: '10px', opacity: 0.5 }}>
{`
    ___  ____  ____    ____  _  _  ____  ____  __   
   / __)(_  _)(  _ \\  (  _ \\( \\/ )(  _ \\(  _ \\(  )  
   \\__ \\  )(   )   /   )___/ )  /  )___/ )___/ )(__ 
   (___/ (__) (_)\\_)  (__)  (__/  (__)  (__)  (____)
`}
        </pre>
      </div>

      {/* ── Right Pane: Form Interface ── */}
      <div style={{ 
        flex: 1, 
        backgroundColor: 'var(--bg-surface)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}>
        <div style={{ width: '100%', maxWidth: '380px' }} className="panel">
          <h2 className="text-display" style={{ marginBottom: 'var(--space-6)', fontSize: '1.5rem' }}>
            {isLogin ? 'AUTHENTICATE' : 'INITIALIZE_USER'}
          </h2>

          <form onSubmit={handleSubmit} className="flex-col gap-4">
            {error && (
              <div className="text-mono badge badge-error" style={{ padding: '8px', marginBottom: '8px' }}>
                ERR: {error}
              </div>
            )}
            
            <div className="flex-col gap-2">
              <label className="text-mono text-muted text-sm">USER_ID [EMAIL]</label>
              <input 
                type="email" 
                className="input" 
                value={email}
                onChange={e => setEmail(e.target.value)}
                required 
              />
            </div>

            <div className="flex-col gap-2">
              <label className="text-mono text-muted text-sm">ACCESS_KEY [PASSWORD]</label>
              <input 
                type="password" 
                className="input" 
                value={password}
                onChange={e => setPassword(e.target.value)}
                required 
              />
            </div>

            <button 
              type="submit" 
              className="btn btn-primary" 
              style={{ width: '100%', marginTop: '16px' }}
              disabled={loading}
            >
              {loading ? 'PROCESSING...' : (isLogin ? 'EXECUTE_LOGIN' : 'EXECUTE_REGISTER')}
            </button>
          </form>

          <div style={{ marginTop: 'var(--space-6)', textAlign: 'center' }}>
            <button 
              onClick={() => setIsLogin(!isLogin)}
              className="text-mono text-muted"
              style={{ fontSize: '0.75rem', textDecoration: 'underline' }}
            >
              {isLogin ? '>> REQUEST_NEW_ACCESS' : '>> RETURN_TO_LOGIN'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
