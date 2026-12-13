import React, { useState } from 'react';
import { authFetch } from '../utils/authFetch'; // Kendi authFetch yolunla eşleştir

interface ForcePasswordChangeModalProps {
  userName?: string;
  onSuccess: () => void;
  onCancel: () => void;
}

const ForcePasswordChangeModal: React.FC<ForcePasswordChangeModalProps> = ({
  userName,
  onSuccess,
  onCancel
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('Lütfen tüm alanları doldurunuz.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Yeni şifreniz en az 6 karakter olmalıdır.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('Yeni şifreniz geçici şifreniz ile aynı olamaz.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Yeni şifre ve tekrar alanı eşleşmiyor.');
      return;
    }

    setLoading(true);
    try {
      const res = await authFetch('/Auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Şifre güncellenemedi.');
        return;
      }

      onSuccess();
    } catch {
      setError('Sunucuya bağlanılamadı. Lütfen tekrar deneyiniz.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.overlay}>
      <div style={styles.card}>
        <div style={styles.badge}>GÜVENLİK ZORUNLULUĞU</div>
        <h2 style={styles.title}>İlk Giriş Şifre Değişikliği</h2>
        <p style={styles.desc}>
          {userName ? `Sayın ${userName}, ` : ''}hesabınıza geçici şifre ile giriş yaptınız.
          Sistemi kullanmaya başlamadan önce yeni bir şifre belirlemeniz gerekmektedir.
        </p>

        {error && <div style={styles.errorBox}>{error}</div>}

        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.field}>
            <label style={styles.label}>Mevcut (Geçici) Şifre</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Size verilen geçici şifre"
              style={styles.input}
              autoFocus
            />
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Yeni Şifre</label>
            <input
              type="password"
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
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Yeni şifrenizi tekrar giriniz"
              style={styles.input}
            />
          </div>

          <div style={styles.actions}>
            <button type="button" onClick={onCancel} style={styles.cancelBtn} disabled={loading}>
              Çıkış Yap
            </button>
            <button type="submit" style={styles.submitBtn} disabled={loading}>
              {loading ? 'Güncelleniyor...' : 'Şifreyi Güncelle ve Devam Et'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    backdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
    padding: '1rem'
  },
  card: {
    width: '100%',
    maxWidth: '440px',
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    padding: '2rem',
    boxShadow: '0 20px 45px rgba(15, 23, 42, 0.25)',
    borderTop: '4px solid #0b2545'
  },
  badge: {
    display: 'inline-block',
    fontSize: '0.72rem',
    fontWeight: 700,
    letterSpacing: '0.06em',
    color: '#92400e',
    backgroundColor: '#fef3c7',
    padding: '4px 10px',
    borderRadius: '6px',
    marginBottom: '0.75rem'
  },
  title: {
    margin: '0 0 0.5rem 0',
    fontSize: '1.3rem',
    color: '#0f172a',
    fontWeight: 700
  },
  desc: {
    margin: '0 0 1.25rem 0',
    fontSize: '0.9rem',
    lineHeight: 1.5,
    color: '#475569'
  },
  errorBox: {
    backgroundColor: '#fef2f2',
    border: '1px solid #fecaca',
    color: '#b91c1c',
    padding: '0.75rem',
    borderRadius: '8px',
    fontSize: '0.85rem',
    marginBottom: '1rem'
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem'
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem'
  },
  label: {
    fontSize: '0.85rem',
    fontWeight: 600,
    color: '#1e293b'
  },
  input: {
    padding: '0.7rem 0.85rem',
    borderRadius: '8px',
    border: '1px solid #cbd5e1',
    fontSize: '0.95rem',
    outline: 'none'
  },
  actions: {
    display: 'flex',
    gap: '0.75rem',
    marginTop: '0.5rem'
  },
  cancelBtn: {
    padding: '0.75rem 1rem',
    borderRadius: '8px',
    border: '1px solid #cbd5e1',
    backgroundColor: '#ffffff',
    color: '#334155',
    fontWeight: 600,
    cursor: 'pointer'
  },
  submitBtn: {
    flex: 1,
    padding: '0.75rem 1rem',
    borderRadius: '8px',
    border: 'none',
    backgroundColor: '#0b2545',
    color: '#ffffff',
    fontWeight: 600,
    cursor: 'pointer'
  }
};

export default ForcePasswordChangeModal;