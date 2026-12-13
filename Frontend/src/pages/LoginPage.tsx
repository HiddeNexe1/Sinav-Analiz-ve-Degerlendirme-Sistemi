import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import selcukLogo from '../assets/selcukLogo.png';
import { API_URL } from '../utils/authFetch';
import ForcePasswordChangeModal from '../components/ForcePasswordChangeModal';


export const LoginPage: React.FC = () => {
  
  const navigate = useNavigate();
  const [pendingUser, setPendingUser] = useState<any | null>(null);
  const redirectByRole = (role: string) => {
  if (role === 'Süper Admin') navigate('/admin');
  else if (role === 'Bölüm Başkanı') navigate('/department-head');
  else navigate('/dashboard');
};
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMessage, setForgotMessage] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);

  const [email, setEmail] = useState(() => localStorage.getItem('rememberedEmail') || '');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(() => Boolean(localStorage.getItem('rememberedEmail')));
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotLoading(true);
    setForgotMessage('');
    try {
      const res = await fetch(`${API_URL}/Auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail }),
      });
      const data = await res.json().catch(() => ({}));
      setForgotMessage(data.message || 'Talebiniz Bölüm Başkanlığınıza iletilmiştir.');
      if (res.ok) setForgotEmail('');
    } catch {
      setForgotMessage('Sunucuya ulaşılamadı. Lütfen daha sonra tekrar deneyiniz.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const res = await fetch(`${API_URL}/Auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.message || 'E-posta veya şifre hatalı.');
        return;
      }

      if (rememberMe) {
        localStorage.setItem('rememberedEmail', email.trim());
      } else {
        localStorage.removeItem('rememberedEmail');
      }

      const userObj = data.user || data;
      if (data.token) {
        localStorage.setItem('authToken', data.token);
      }
      localStorage.setItem('currentUser', JSON.stringify(userObj));
      if (userObj?.mustChangePassword) {
        setPendingUser(userObj);
        return;
      }
      redirectByRole(userObj.role);
    } catch (err) {
      console.error('Bağlantı hatası:', err);
      setError('Sunucu ile bağlantı kurulamadı. Lütfen sistem yöneticisine başvurunuz.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div style={{ ...styles.pageLayout, ...(isMobile ? styles.pageLayoutMobile : {}) }}>
      <div style={{ ...styles.leftPanel, ...(isMobile ? styles.leftPanelMobile : {}) }}>
        {!isMobile && <div style={styles.bgPattern}></div>}

        <div style={{ ...styles.brandingContainer, ...(isMobile ? styles.brandingContainerMobile : {}) }}>
          <img src={selcukLogo} alt="Selçuk Üniversitesi Logosu" style={{ ...styles.logo, ...(isMobile ? styles.logoMobile : {}) }} />

          <h1 style={{ ...styles.systemTitle, ...(isMobile ? styles.systemTitleMobile : {}) }}>
            Sınav Başarısı Analiz <br />ve Değerlendirme Sistemi
          </h1>
          <p style={{ ...styles.universityTitle, ...(isMobile ? styles.universityTitleMobile : {}) }}>
            T.C. Selçuk Üniversitesi • Teknoloji Fakültesi
          </p>

          <div style={{ ...styles.simpleFooterText, ...(isMobile ? styles.simpleFooterTextMobile : {}) }}>
            © 2026-2027 Selçuk Üniversitesi Bilgi İşlem
          </div>
        </div>
      </div>

      <div style={{ ...styles.rightPanel, ...(isMobile ? styles.rightPanelMobile : {}) }}>
        <div style={{ ...styles.loginCard, ...(isMobile ? styles.loginCardMobile : {}) }}>
          <h2 style={{ ...styles.loginHeader, ...(isMobile ? styles.loginHeaderMobile : {}) }}>Sisteme Giriş</h2>
          

          {error && (
            <div style={styles.errorBox}>
              <strong>Uyarı:</strong> {error}
            </div>
          )}

          <form onSubmit={handleLogin} style={styles.form}>
            <div style={styles.inputGroup}>
              <label style={styles.label}>Kurumsal E-Posta</label>
              <input
                type="email"
                placeholder="ornek@selcuk.edu.tr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={styles.input}
                required
              />
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>Parola</label>
              <input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={styles.input}
                required
              />
            </div>

            <div style={{ ...styles.optionsRow, ...(isMobile ? styles.optionsRowMobile : {}) }}>
              <label style={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  style={styles.checkbox}
                />
                Beni Hatırla
              </label>
              <button
                type="button"
                onClick={() => { setShowForgotModal(true); setForgotMessage(''); }}
                style={styles.forgotPasswordBtn}
              >
                Şifremi Unuttum
              </button>
            </div>

            <button type="submit" style={styles.loginButton} disabled={isLoading}>
              {isLoading ? 'Doğrulanıyor...' : 'Giriş Yap'}
            </button>
          </form>

          <div style={{ ...styles.supportInfo, ...(isMobile ? styles.supportInfoMobile : {}) }}>
            Sisteme erişimde sorun yaşıyorsanız lütfen <br />
            <strong>bilgiislem@selcuk.edu.tr</strong> ile iletişime geçiniz.
          </div>
          {pendingUser && (
  <ForcePasswordChangeModal
    userName={`${pendingUser.title || ''} ${pendingUser.name || ''}`.trim()}
    onSuccess={() => {
      const updatedUser = { ...pendingUser, mustChangePassword: false };
      localStorage.setItem('currentUser', JSON.stringify(updatedUser));
      setPendingUser(null);
      redirectByRole(updatedUser.role);
    }}
    onCancel={() => {
      localStorage.removeItem('authToken');
      localStorage.removeItem('currentUser');
      setPendingUser(null);
    }}
  />
)}
        </div>
      </div>

      {showForgotModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(10, 35, 66, 0.55)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
          <div style={{ backgroundColor: '#fff', width: '100%', maxWidth: '420px', borderRadius: '6px', padding: '1.75rem', border: '1px solid #e2e8f0' }}>
            <h3 style={{ margin: '0 0 0.4rem 0', color: '#0b1f3a', fontSize: '1.05rem' }}>Şifre Sıfırlama Talebi</h3>
            <p style={{ margin: '0 0 1.2rem 0', fontSize: '0.84rem', color: '#475569', lineHeight: 1.5 }}>
              Kurumsal e-posta adresinizi girdiğinizde talebiniz bağlı olduğunuz Bölüm Başkanlığına iletilir. Onaylandığında yeni şifreniz e-posta adresinize gönderilir.
            </p>
            {forgotMessage && (
              <div style={{ padding: '0.75rem', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '0.83rem', color: '#0f172a', marginBottom: '1rem' }}>
                {forgotMessage}
              </div>
            )}
            <form onSubmit={handleForgotSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <input
                type="email"
                required
                placeholder="ornek@selcuk.edu.tr"
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                style={{ width: '100%', padding: '0.65rem 0.8rem', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.88rem', boxSizing: 'border-box' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" onClick={() => setShowForgotModal(false)} style={{ backgroundColor: '#fff', color: '#475569', border: '1px solid #cbd5e1', padding: '0.6rem 1rem', borderRadius: '4px', fontWeight: 600, cursor: 'pointer' }}>
                  Kapat
                </button>
                <button type="submit" disabled={forgotLoading} style={{ backgroundColor: '#0b1f3a', color: '#fff', border: 'none', padding: '0.6rem 1.2rem', borderRadius: '4px', fontWeight: 600, cursor: 'pointer' }}>
                  {forgotLoading ? 'Gönderiliyor...' : 'Talep Gönder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const styles: { [key: string]: React.CSSProperties } = {
  pageLayout: { display: 'flex', minHeight: '100vh', backgroundColor: '#f3f5f8', fontFamily: '"Segoe UI", Arial, sans-serif', flexDirection: 'row' },
  pageLayoutMobile: { flexDirection: 'column' },
  leftPanel: {
    flex: 1.1, background: 'linear-gradient(145deg, #0b1f3a 0%, #04101e 100%)', color: '#ffffff',
    display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center',
    padding: '4rem 2rem', position: 'relative', overflow: 'hidden'
  },
  leftPanelMobile: { flex: 'none', padding: '2rem 1rem', background: '#0b1f3a' },
  bgGlow1: { position: 'absolute', top: '-15%', left: '-10%', width: '500px', height: '500px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(229,168,35,0.06) 0%, rgba(10,35,66,0) 70%)', zIndex: 1 },
  bgGlow2: { position: 'absolute', bottom: '-20%', right: '-10%', width: '600px', height: '600px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(255,255,255,0.03) 0%, rgba(10,35,66,0) 70%)', zIndex: 1 },
  bgPattern: { position: 'absolute', inset: 0, opacity: 0.08, backgroundImage: 'radial-gradient(#ffffff 1px, transparent 1px)', backgroundSize: '24px 24px', zIndex: 1 },
  brandingContainer: { position: 'relative', maxWidth: '580px', zIndex: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' },
  brandingContainerMobile: { maxWidth: '100%' },
  logo: { width: '110px', height: '110px', objectFit: 'contain', backgroundColor: '#ffffff', borderRadius: '50%', padding: '6px', marginBottom: '2.5rem', boxShadow: '0 8px 32px rgba(0,0,0,0.3)' },
  logoMobile: { width: '70px', height: '70px', marginBottom: '1rem' },
  systemTitle: { fontSize: '2.6rem', fontWeight: 800, margin: '0 0 0.8rem 0', lineHeight: 1.15, letterSpacing: '-0.5px', textShadow: '0 2px 4px rgba(0,0,0,0.3)' },
  systemTitleMobile: { fontSize: '1.4rem', margin: '0 0 0.5rem 0' },
  universityTitle: { fontSize: '1.25rem', color: '#c8962e', fontWeight: 600, margin: '0', letterSpacing: '1px' },
  universityTitleMobile: { fontSize: '0.9rem' },
  simpleFooterText: { marginTop: '3.5rem', fontSize: '0.85rem', color: '#cbd5e1', fontWeight: 500, letterSpacing: '0.5px' },
  simpleFooterTextMobile: { display: 'none' },
  rightPanel: { flex: 0.9, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem', backgroundColor: '#ffffff' },
  rightPanelMobile: { flex: 1, padding: '1rem', alignItems: 'flex-start' },
  loginCard: { width: '100%', maxWidth: '400px', padding: '2.25rem', backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #dbe2ea', boxShadow: '0 2px 8px rgba(11, 31, 58, 0.05)' },
  loginCardMobile: { padding: '1.5rem', boxShadow: 'none', border: 'none' },
  loginHeader: { fontSize: '1.75rem', fontWeight: 700, color: '#0b1f3a', margin: '0 0 0.5rem 0' },
  loginHeaderMobile: { fontSize: '1.4rem' },
  loginSubHeader: { fontSize: '0.9rem', color: '#64748b', margin: '0 0 2rem 0' },
  errorBox: { backgroundColor: '#fef2f2', border: '1px solid #fca5a5', color: '#991b1b', padding: '0.8rem 1rem', borderRadius: '6px', fontSize: '0.85rem', marginBottom: '1.5rem', lineHeight: 1.4 },
  form: { display: 'flex', flexDirection: 'column', gap: '1.2rem' },
  inputGroup: { display: 'flex', flexDirection: 'column', gap: '0.4rem' },
  label: { fontSize: '0.85rem', fontWeight: 600, color: '#334155' },
  input: { padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.95rem', color: '#0f172a', transition: 'all 0.2s', outline: 'none', backgroundColor: '#f8fafc' },
  optionsRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem' },
  optionsRowMobile: { flexDirection: 'column', alignItems: 'flex-start', gap: '1rem' },
  checkboxLabel: { display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: '#475569', cursor: 'pointer', fontWeight: 500 },
  checkbox: { accentColor: '#0b1f3a', width: '16px', height: '16px', cursor: 'pointer' },
  forgotPasswordBtn: { background: 'none', border: 'none', color: '#0b1f3a', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', padding: 0 },
  loginButton: { marginTop: '0.75rem', backgroundColor: '#0b1f3a', color: '#ffffff', border: 'none', padding: '0.85rem', borderRadius: '6px', fontSize: '0.95rem', fontWeight: 600, cursor: 'pointer' },
  supportInfo: { marginTop: '2.5rem', textAlign: 'center', fontSize: '0.8rem', color: '#94a3b8', lineHeight: 1.5 },
  supportInfoMobile: { marginTop: '1.5rem' },
  featurePill: { fontSize: '0.74rem', fontWeight: 600, color: '#e2e8f0', backgroundColor: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)', padding: '6px 12px', borderRadius: '999px' },
};