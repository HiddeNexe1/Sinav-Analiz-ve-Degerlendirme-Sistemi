import React, { useState } from 'react';
import { authFetch } from '../utils/authFetch';

interface ProfileSectionProps {
  user: {
    name?: string;
    title?: string;
    email?: string;
    department?: string;
    role?: string;
  } | null;
  onLogout?: () => void;
}

export const ProfileSection: React.FC<ProfileSectionProps> = ({ user, onLogout }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (newPassword.length < 6) {
      setFeedback({ type: 'error', text: 'Yeni şifre en az 6 karakter olmalıdır.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: 'Yeni şifreler birbiriyle uyuşmuyor.' });
      return;
    }

    setLoading(true);
    try {
      const res = await authFetch('/Auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setFeedback({ type: 'success', text: data.message || 'Şifreniz başarıyla güncellendi.' });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setFeedback({ type: 'error', text: data.message || 'Şifre güncellenemedi.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Sunucu ile bağlantı kurulamadı.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.stack}>
      <div style={styles.sectionCard}>
        <div style={styles.sectionHeader}>
          <h4 style={styles.cardTitle}>Kurumsal Kimlik Bilgileri</h4>
          <span style={styles.roleBadge}>{user?.role || 'Personel'}</span>
        </div>

        <div style={styles.infoList}>
          <div style={styles.infoRow}>
            <span style={styles.infoLabel}>Ad Soyad ve Unvan</span>
            <span style={styles.infoValue}>{`${user?.title || ''} ${user?.name || ''}`.trim() || '-'}</span>
          </div>
          <div style={styles.infoRow}>
            <span style={styles.infoLabel}>Kurumsal E-Posta</span>
            <span style={styles.infoValue}>{user?.email || '-'}</span>
          </div>
          <div style={{ ...styles.infoRow, borderBottom: 'none', paddingBottom: 0 }}>
            <span style={styles.infoLabel}>Bölüm / Birim</span>
            <span style={styles.infoValue}>{user?.department || 'Teknoloji Fakültesi Dekanlığı'}</span>
          </div>
        </div>
      </div>

      <div style={styles.sectionCard}>
        <h4 style={styles.cardTitle}>Şifre Değiştir</h4>
        <p style={styles.cardSubtitle}>Hesap güvenliğiniz için en az 6 karakterli güçlü bir şifre belirleyiniz.</p>

        {feedback && (
          <div style={feedback.type === 'success' ? styles.successBox : styles.errorBox}>
            {feedback.text}
          </div>
        )}

        <form onSubmit={handlePasswordChange} style={styles.form}>
          <div style={styles.field}>
            <label style={styles.label}>Mevcut Şifre</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="••••••••"
              style={styles.input}
            />
          </div>
          <div style={styles.field}>
            <label style={styles.label}>Yeni Şifre</label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="En az 6 karakter"
              style={styles.input}
            />
          </div>
          <div style={styles.field}>
            <label style={styles.label}>Yeni Şifre (Tekrar)</label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Yeni şifrenizi doğrulayın"
              style={styles.input}
            />
          </div>
          <button type="submit" disabled={loading} style={styles.submitBtn}>
            {loading ? 'Güncelleniyor...' : 'Şifreyi Güncelle'}
          </button>
        </form>
      </div>

      {onLogout && (
        <div style={styles.logoutCard}>
          <div>
            <h4 style={{ ...styles.cardTitle, color: '#991b1b' }}>Oturum İşlemleri</h4>
            <p style={{ ...styles.cardSubtitle, marginBottom: 0 }}>
              Sistemden güvenli bir şekilde çıkış yaparak giriş ekranına dönebilirsiniz.
            </p>
          </div>
          <button type="button" onClick={onLogout} style={styles.logoutBtn}>
            Oturumu Kapat
          </button>
        </div>
      )}
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  stack: { display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '680px' },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    border: '1px solid #E2E8F0',
    borderRadius: '8px',
    padding: '1.4rem',
  },
  sectionHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '1rem',
  },
  cardTitle: { margin: 0, fontSize: '0.96rem', fontWeight: 700, color: '#0A2342' },
  cardSubtitle: { margin: '0.35rem 0 1.1rem 0', fontSize: '0.82rem', color: '#64748B', lineHeight: 1.45 },
  infoList: { display: 'flex', flexDirection: 'column', gap: '0.75rem' },
  infoRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '12px',
    paddingBottom: '0.7rem',
    borderBottom: '1px solid #F1F5F9',
  },
  infoLabel: { fontSize: '0.82rem', color: '#64748B', fontWeight: 500 },
  infoValue: { fontSize: '0.85rem', color: '#0F172A', fontWeight: 600, textAlign: 'right' },
  roleBadge: {
    fontSize: '0.72rem',
    fontWeight: 700,
    color: '#0A2342',
    backgroundColor: '#FEF3C7',
    padding: '3px 10px',
    borderRadius: '4px',
    border: '1px solid #FDE68A',
  },
  form: { display: 'flex', flexDirection: 'column', gap: '0.9rem' },
  field: { display: 'flex', flexDirection: 'column', gap: '0.35rem' },
  label: { fontSize: '0.82rem', fontWeight: 600, color: '#334155' },
  input: {
    width: '100%',
    padding: '0.65rem 0.85rem',
    borderRadius: '5px',
    border: '1px solid #CBD5E1',
    backgroundColor: '#FFFFFF',
    fontSize: '0.86rem',
    color: '#0F172A',
    boxSizing: 'border-box',
  },
  submitBtn: {
    marginTop: '0.35rem',
    backgroundColor: '#0A2342',
    color: '#FFFFFF',
    border: 'none',
    padding: '0.7rem 1.25rem',
    borderRadius: '5px',
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: 'pointer',
    alignSelf: 'flex-start',
  },
  logoutCard: {
    backgroundColor: '#FEF2F2',
    border: '1px solid #FECACA',
    borderRadius: '8px',
    padding: '1.25rem 1.4rem',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '1rem',
  },
  logoutBtn: {
    backgroundColor: '#991B1B',
    color: '#FFFFFF',
    border: 'none',
    padding: '0.65rem 1.25rem',
    borderRadius: '5px',
    fontSize: '0.84rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  successBox: {
    padding: '0.75rem 0.9rem',
    backgroundColor: '#F0FDF4',
    border: '1px solid #BBF7D0',
    color: '#166534',
    borderRadius: '6px',
    fontSize: '0.82rem',
    fontWeight: 500,
    marginBottom: '0.9rem',
  },
  errorBox: {
    padding: '0.75rem 0.9rem',
    backgroundColor: '#FEF2F2',
    border: '1px solid #FECACA',
    color: '#991B1B',
    borderRadius: '6px',
    fontSize: '0.82rem',
    fontWeight: 500,
    marginBottom: '0.9rem',
  },
};