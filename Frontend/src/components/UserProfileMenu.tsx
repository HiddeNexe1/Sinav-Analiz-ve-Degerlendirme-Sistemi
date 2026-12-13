import React, { useState, useRef, useEffect } from 'react';
import { ProfileSection } from './ProfileSection';

interface UserInfo {
  name?: string;
  title?: string;
  email?: string;
  department?: string;
  role?: string;
}

interface UserProfileMenuProps {
  user: UserInfo | null;
  onLogout: () => void;
  isMobile?: boolean;
  fallbackName?: string;
}

export const UserProfileMenu: React.FC<UserProfileMenuProps> = ({
  user,
  onLogout,
  isMobile = false,
  fallbackName = 'Kullanıcı'
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const displayName = user ? `${user.title || ''} ${user.name || ''}`.trim() : fallbackName;
  const initials = (user?.name || fallbackName)
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part.charAt(0).toUpperCase())
    .join('');

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
        setDrawerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <>
      <div ref={menuRef} style={{ position: 'relative' }}>
        <button
          type="button"
          onClick={() => setDropdownOpen(prev => !prev)}
          className="selcuk-user-trigger"
          aria-expanded={dropdownOpen}
        >
          <div style={styles.avatar}>{initials || 'SU'}</div>
          {!isMobile && (
            <div style={styles.triggerText}>
              <span style={styles.triggerName}>{displayName}</span>
              <span style={styles.triggerRole}>{user?.role || 'Akademik Personel'}</span>
            </div>
          )}
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#CBD5E1"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              transition: 'transform 0.18s ease',
              transform: dropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              marginLeft: '2px'
            }}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {/* Açılır Menü */}
        {dropdownOpen && (
          <div className="selcuk-dropdown-in" style={styles.dropdown}>
            <div style={styles.dropdownHeader}>
              <div style={styles.dropdownAvatar}>{initials || 'SU'}</div>
              <div style={{ minWidth: 0 }}>
                <div style={styles.dropdownName}>{displayName}</div>
                <div style={styles.dropdownEmail}>{user?.email || '-'}</div>
                <span style={styles.dropdownBadge}>{user?.role || 'Personel'}</span>
              </div>
            </div>

            <div style={styles.dropdownDivider} />

            <div style={styles.dropdownBody}>
              <button
                type="button"
                className="selcuk-menu-item"
                onClick={() => {
                  setDropdownOpen(false);
                  setDrawerOpen(true);
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                Profil ve Şifre Ayarları
              </button>

              <button
                type="button"
                className="selcuk-menu-item selcuk-menu-item-danger"
                onClick={() => {
                  setDropdownOpen(false);
                  onLogout();
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                Oturumu Kapat
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sağdan Kayan Profil & Şifre Çekmecesi */}
      {drawerOpen && (
        <div
          className="selcuk-backdrop-in"
          style={styles.drawerBackdrop}
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="selcuk-drawer-in"
            style={styles.drawerPanel}
            onClick={e => e.stopPropagation()}
          >
            <div style={styles.drawerHeader}>
              <div>
                <h3 style={styles.drawerTitle}>Profil ve Hesap Yönetimi</h3>
                <p style={styles.drawerSubtitle}>Kurumsal hesap bilgileriniz ve şifre güvenliği</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                style={styles.closeBtn}
                aria-label="Kapat"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div style={styles.drawerContent}>
              <ProfileSection user={user} />
            </div>
          </div>
        </div>
      )}
    </>
  );
};

const styles: Record<string, React.CSSProperties> = {
  avatar: {
    width: '34px',
    height: '34px',
    borderRadius: '8px',
    background: 'linear-gradient(135deg, #E5A823 0%, #F4C553 100%)',
    color: '#0A2342',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 800,
    fontSize: '0.82rem',
    letterSpacing: '0.4px',
    flexShrink: 0,
  },
  triggerText: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    lineHeight: 1.2,
  },
  triggerName: {
    fontSize: '0.83rem',
    fontWeight: 600,
    color: '#FFFFFF',
    maxWidth: '185px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  triggerRole: {
    fontSize: '0.7rem',
    fontWeight: 500,
    color: '#E5A823',
  },
  dropdown: {
    position: 'absolute',
    top: 'calc(100% + 10px)',
    right: 0,
    width: '280px',
    backgroundColor: '#FFFFFF',
    borderRadius: '12px',
    border: '1px solid #E2E8F0',
    boxShadow: '0 20px 38px -10px rgba(10, 35, 66, 0.24)',
    zIndex: 1200,
    overflow: 'hidden',
  },
  dropdownHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '1rem',
    backgroundColor: '#F8FAFC',
  },
  dropdownAvatar: {
    width: '42px',
    height: '42px',
    borderRadius: '10px',
    backgroundColor: '#0A2342',
    color: '#E5A823',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 800,
    fontSize: '0.92rem',
    flexShrink: 0,
  },
  dropdownName: {
    fontSize: '0.88rem',
    fontWeight: 700,
    color: '#0A2342',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  dropdownEmail: {
    fontSize: '0.75rem',
    color: '#64748B',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    marginTop: '2px',
  },
  dropdownBadge: {
    display: 'inline-block',
    marginTop: '6px',
    fontSize: '0.68rem',
    fontWeight: 700,
    color: '#0A2342',
    backgroundColor: '#FEF3C7',
    border: '1px solid #FDE68A',
    padding: '2px 8px',
    borderRadius: '999px',
  },
  dropdownDivider: {
    height: '1px',
    backgroundColor: '#E2E8F0',
  },
  dropdownBody: {
    padding: '0.5rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  drawerBackdrop: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(6, 21, 41, 0.52)',
    backdropFilter: 'blur(2px)',
    zIndex: 1500,
    display: 'flex',
    justifyContent: 'flex-end',
  },
  drawerPanel: {
    width: '100%',
    maxWidth: '440px',
    height: '100vh',
    backgroundColor: '#FFFFFF',
    boxShadow: '-12px 0 36px rgba(10, 35, 66, 0.22)',
    display: 'flex',
    flexDirection: 'column',
  },
  drawerHeader: {
    padding: '1.35rem 1.5rem',
    background: 'linear-gradient(135deg, #0A2342 0%, #12335C 100%)',
    borderBottom: '3px solid #E5A823',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  drawerTitle: {
    margin: 0,
    fontSize: '1.05rem',
    fontWeight: 700,
    color: '#FFFFFF',
  },
  drawerSubtitle: {
    margin: '0.2rem 0 0 0',
    fontSize: '0.76rem',
    color: '#CBD5E1',
  },
  closeBtn: {
    width: '34px',
    height: '34px',
    borderRadius: '8px',
    border: '1px solid rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(255,255,255,0.08)',
    color: '#FFFFFF',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
  },
  drawerContent: {
    flex: 1,
    overflowY: 'auto',
    padding: '1.5rem',
  },
};