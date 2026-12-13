import React, { useEffect, useState } from 'react';
import { authFetch } from '../utils/authFetch'; 

interface LogItem {
  id: number | string;
  userEmail?: string;
  user?: string;
  userName?: string;
  action: string;
  details: string;
  timestamp: string;
}

const AuditLogPanel: React.FC<{ title?: string }> = ({ title = 'İşlem Kayıtları (Log)' }) => {
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/Admin/logs');
      if (res.ok) setLogs(await res.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const getUserLabel = (l: LogItem) => l.userEmail || l.user || l.userName || '-';

  const uniqueActions = Array.from(new Set(logs.map(l => l.action).filter(Boolean)));

  const filtered = logs.filter(l => {
    const matchAction = actionFilter === 'ALL' || l.action === actionFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      getUserLabel(l).toLowerCase().includes(q) ||
      (l.action || '').toLowerCase().includes(q) ||
      (l.details || '').toLowerCase().includes(q);
    return matchAction && matchSearch;
  });

  const handleExportCsv = () => {
    const header = ['Tarih', 'Kullanıcı', 'İşlem', 'Detay'];
    const rows = filtered.map(l => [
      new Date(l.timestamp).toLocaleString('tr-TR'),
      getUserLabel(l),
      l.action || '',
      (l.details || '').replace(/"/g, '""')
    ]);
    const csv = '\uFEFF' + [header, ...rows].map(r => r.map(v => `"${v}"`).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `islem_kayitlari_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ background: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#0f172a' }}>{title} ({filtered.length})</h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="Kullanıcı, işlem veya detay ara..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ padding: '0.5rem 0.75rem', borderRadius: 8, border: '1px solid #cbd5e1', minWidth: 220 }}
          />
          <select
            value={actionFilter}
            onChange={e => setActionFilter(e.target.value)}
            style={{ padding: '0.5rem 0.75rem', borderRadius: 8, border: '1px solid #cbd5e1' }}
          >
            <option value="ALL">Tüm İşlemler</option>
            {uniqueActions.map(a => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <button
            onClick={handleExportCsv}
            style={{ padding: '0.5rem 0.9rem', borderRadius: 8, border: 'none', background: '#0b2545', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
          >
            CSV İndir
          </button>
        </div>
      </div>

      {loading ? (
        <p style={{ color: '#64748b' }}>Kayıtlar yükleniyor...</p>
      ) : filtered.length === 0 ? (
        <p style={{ color: '#64748b' }}>Görüntülenecek işlem kaydı bulunamadı.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: '0.65rem' }}>Tarih</th>
                <th style={{ padding: '0.65rem' }}>Kullanıcı</th>
                <th style={{ padding: '0.65rem' }}>İşlem</th>
                <th style={{ padding: '0.65rem' }}>Detay</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(l => (
                <tr key={l.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '0.65rem', whiteSpace: 'nowrap', color: '#475569' }}>
                    {new Date(l.timestamp).toLocaleString('tr-TR')}
                  </td>
                  <td style={{ padding: '0.65rem', fontWeight: 600, color: '#0f172a' }}>{getUserLabel(l)}</td>
                  <td style={{ padding: '0.65rem' }}>
                    <span style={{ background: '#eff6ff', color: '#1d4ed8', padding: '2px 8px', borderRadius: 6, fontSize: '0.8rem', fontWeight: 600 }}>
                      {l.action}
                    </span>
                  </td>
                  <td style={{ padding: '0.65rem', color: '#334155' }}>{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default AuditLogPanel;