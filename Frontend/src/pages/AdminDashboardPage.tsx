import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import selcukLogo from '../assets/selcukLogo.png';
import { authFetch, BASE_URL } from '../utils/authFetch';
import { ProfileSection } from '../components/ProfileSection';
import { NumberInput } from '../components/NumberInput';
import {
  IconChart,
  IconTree,
  IconCalendar,
  IconMegaphone,
  IconShield,
  IconSettings
} from '../components/SidebarIcons';

type AdminTab = 'overview' | 'departments' | 'calendar' | 'announcements' | 'audit_logs' | 'settings' | 'profile';
type DeptDetailSubTab = 'staff' | 'reports';

interface User {
  id?: number | string;
  name: string;
  email: string;
  title: string;
  department: string;
  role: string;
  status: string;
  photoUrl?: string;
}
interface AuditLog {
  id?: number | string;
  timestamp: string;
  user: string;
  action: string;
  details: string;
  ip: string;
}
interface Course {
  id?: number | string;
  code: string;
  name: string;
  ects: number | string;
  instructor: string;
  department: string;
  status: string;
  section?: string;
  source?: string;
}
interface Term {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  gradeDeadline: string;
  isLocked: boolean;
}
interface Announcement {
  id: string;
  date: string;
  targetGroup: string;
  targetDepartment?: string;
  targetFaculty?: string;
  message: string;
  status: string;
  attachmentName?: string;
  attachmentUrl?: string;
}
interface FinalGrade {
  studentNo: string;
  name: string;
  rawScore: number;
  bonus: number;
  finalScore: number;
  carryOverBonus?: number;
  booklet: string;
  answers: string;
  overrideReason?: string;
}
interface LearningOutcome {
  id: string;
  text: string;
  questions: number[];
}
interface SavedExamData {
  examType: string;
  format: 'optic' | 'classical';
  grades: FinalGrade[];
  answerKeys: { A: string; B: string; C: string; D: string };
  classicalMaxPoints: number[];
  outcomes: LearningOutcome[];
}

const normalizeTr = (v?: string) => (v || '').trim().toLocaleLowerCase('tr-TR');


export const AdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [isMobile, setIsMobile] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  const [departments, setDepartments] = useState<string[]>([]);
  const [newDepartmentName, setNewDepartmentName] = useState('');
  const [isSyncingDepts, setIsSyncingDepts] = useState(false);

  const [selectedDept, setSelectedDept] = useState<string | null>(null);
  const [deptSubTab, setDeptSubTab] = useState<DeptDetailSubTab>('staff');
  const [staffSearch, setStaffSearch] = useState('');

  const [annDeptFilter, setAnnDeptFilter] = useState('Tüm Duyurular');
  const [logDeptFilter, setLogDeptFilter] = useState('Tüm Log Kayıtları');

  const [users, setUsers] = useState<User[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [examSessions, setExamSessions] = useState<Record<string, Record<string, SavedExamData>>>({});
  const [terms, setTerms] = useState<Term[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedReportCourse, setSelectedReportCourse] = useState<Course | null>(null);
  const [selectedExamType, setSelectedExamType] = useState<string>('');

  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<number | string | null>(null);
  const [newUserData, setNewUserData] = useState({
    name: '',
    title: 'Dr. Öğr. Üyesi',
    email: '',
    department: 'Bilgisayar Mühendisliği',
    role: 'Öğretim Üyesi'
  });

  const [isTermModalOpen, setIsTermModalOpen] = useState(false);
  const [newTermData, setNewTermData] = useState({ name: '', startDate: '', endDate: '', gradeDeadline: '' });

  const [isAnnouncementModalOpen, setIsAnnouncementModalOpen] = useState(false);
  const [newAnnouncementData, setNewAnnouncementData] = useState({
    targetDepartment: 'Tüm Bölümler',
    targetGroup: 'Tüm Akademisyenler',
    message: ''
  });
  const [announcementFile, setAnnouncementFile] = useState<File | null>(null);
  const [isUploadingAnn, setIsUploadingAnn] = useState(false);

  const [vizeWeight, setVizeWeight] = useState<number | string>(40);
  const [gradeMins, setGradeMins] = useState({ AA: 90, BA: 85, BB: 80, CB: 75, CC: 70, DC: 65, DD: 60, FD: 50 });
  const [opticConfig, setOpticConfig] = useState({
    noStart: 1,
    noEnd: 9,
    typeStart: 10,
    typeEnd: 10,
    nameStart: 11,
    nameEnd: 30,
    bookletStart: 31,
    bookletEnd: 31,
    answersStart: 32,
    answersEnd: 71
  });
  const [sampleOpticLine, setSampleOpticLine] = useState('203311026         1 ABAYRAM KART          BEABBCCDABAECAEECBEAABCEE                                                                            ');

  useEffect(() => {
    const storedUser = localStorage.getItem('currentUser');
    if (storedUser) {
      try {
        setCurrentUser(JSON.parse(storedUser));
      } catch {
        setCurrentUser(null);
      }
    }

    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    handleResize();
    window.addEventListener('resize', handleResize);
    fetchAdminData();
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const fetchAdminData = async () => {
    setIsLoading(true);
    try {
      const [deptRes, opticRes, gradeRes, termsRes, usersRes, coursesRes, sessionsRes, logsRes, annRes] = await Promise.all([
        authFetch('/Admin/departments'),
        authFetch('/Admin/optic-config'),
        authFetch('/Admin/grade-config'),
        authFetch('/Admin/terms'),
        authFetch('/Admin/users'),
        authFetch('/Admin/courses'),
        authFetch('/Grades/exam-sessions'),
        authFetch('/Admin/logs'),
        authFetch('/Admin/announcements')
      ]);

      if (deptRes.ok) setDepartments(await deptRes.json());
      if (opticRes.ok) setOpticConfig(await opticRes.json());
      if (gradeRes.ok) {
        const gc = await gradeRes.json();
        if (gc.vizeWeight !== undefined) setVizeWeight(gc.vizeWeight);
        if (gc.gradeMins) setGradeMins(gc.gradeMins);
      }
      if (termsRes.ok) setTerms(await termsRes.json());
      if (usersRes.ok) setUsers(await usersRes.json());
      if (coursesRes.ok) setCourses(await coursesRes.json());
      if (sessionsRes.ok) setExamSessions(await sessionsRes.json());
      if (logsRes.ok) setLogs(await logsRes.json());
      if (annRes.ok) setAnnouncements(await annRes.json());
    } catch (error) {
      console.error('Veritabanı bağlantı hatası:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSyncBolognaDepartments = async () => {
    setIsSyncingDepts(true);
    
    try {
      const res = await authFetch('/Admin/departments/sync-bologna', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        if (Array.isArray(data.departments)) setDepartments(data.departments);
        alert(data.message || 'Bölümler Bologna sisteminden çekildi.');
      } else {
        alert(data.message || 'Bologna bağlantısı başarısız oldu.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    } finally {
      setIsSyncingDepts(false);
    }
  };

  const handleAddDepartment = async () => {
    const trimmed = newDepartmentName.trim();
    if (!trimmed) return;
    if (departments.some(d => normalizeTr(d) === normalizeTr(trimmed))) {
      alert('Bu bölüm zaten kayıtlı.');
      return;
    }
    const updated = [...departments, trimmed];
    const res = await authFetch('/Admin/departments', {
      method: 'POST',
      body: JSON.stringify(updated)
    });
    if (res.ok) {
      setDepartments(updated);
      setNewDepartmentName('');
    }
  };

  const handleDeleteDepartment = async (e: React.MouseEvent, deptName: string) => {
    e.stopPropagation();
    if (!window.confirm(`"${deptName}" bölümünü listeden kaldırmak istediğinize emin misiniz?`)) return;
    const updated = departments.filter(d => d !== deptName);
    const res = await authFetch('/Admin/departments', {
      method: 'POST',
      body: JSON.stringify(updated)
    });
    if (res.ok) {
      setDepartments(updated);
      if (selectedDept === deptName) setSelectedDept(null);
    }
  };

  const openNewUserModal = (targetDept?: string) => {
    setEditingUserId(null);
    setNewUserData({
      name: '',
      title: 'Dr. Öğr. Üyesi',
      email: '',
      department: targetDept || selectedDept || departments[0] || 'Bilgisayar Mühendisliği',
      role: 'Öğretim Üyesi'
    });
    setIsUserModalOpen(true);
  };

  const openEditUserModal = (user: User) => {
    setEditingUserId(user.id!);
    setNewUserData({
      name: user.name,
      title: user.title,
      email: user.email,
      department: user.department || departments[0] || '',
      role: user.role
    });
    setIsUserModalOpen(true);
  };

  const handleSaveUser = async () => {
    if (!newUserData.name || !newUserData.email) return;
    const userPayload = {
      name: newUserData.name.trim(),
      title: newUserData.title,
      email: newUserData.email.trim(),
      department: newUserData.department,
      role: newUserData.role,
      status: 'Aktif'
    };

    try {
      const endpoint = editingUserId ? `/Admin/users/${editingUserId}` : '/Admin/users';
      const method = editingUserId ? 'PUT' : 'POST';

      const res = await authFetch(endpoint, { method, body: JSON.stringify(userPayload) });
      if (res.ok) {
        const created = await res.json().catch(() => ({}));
        if (created?.tempPassword) {
          alert(`${created.name} sisteme eklendi.\nGeçici Giriş Şifresi: ${created.tempPassword}\n(İlk girişte şifre değişikliği zorunludur.)`);
        }
        setIsUserModalOpen(false);
        fetchAdminData();
      }
    } catch (err) {
      console.error('Personel kaydedilirken hata:', err);
    }
  };

  const handleAssignDepartmentHead = async (targetUser: User) => {
    if (!selectedDept || !targetUser.id) return;
    if (!window.confirm(`${targetUser.title} ${targetUser.name}, "${selectedDept}" Bölüm Başkanı olarak atanacak. Onaylıyor musunuz?`)) return;

    try {
      const currentHeads = users.filter(
        u =>
          normalizeTr(u.department) === normalizeTr(selectedDept) &&
          normalizeTr(u.role) === 'bölüm başkanı' &&
          u.id !== targetUser.id
      );

      for (const prevHead of currentHeads) {
        if (!prevHead.id) continue;
        await authFetch(`/Admin/users/${prevHead.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: prevHead.name,
            title: prevHead.title,
            email: prevHead.email,
            department: prevHead.department,
            role: 'Öğretim Üyesi',
            status: prevHead.status || 'Aktif'
          })
        });
      }

      const res = await authFetch(`/Admin/users/${targetUser.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: targetUser.name,
          title: targetUser.title,
          email: targetUser.email,
          department: targetUser.department,
          role: 'Bölüm Başkanı',
          status: targetUser.status || 'Aktif'
        })
      });

      if (res.ok) {
        alert(`${targetUser.title} ${targetUser.name}, ${selectedDept} Bölüm Başkanı olarak atandı.`);
        fetchAdminData();
      } else {
        alert('Bölüm Başkanı ataması yapılamadı.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    }
  };

  const handleDeleteUser = async (id: number | string) => {
    if (!window.confirm('Bu personeli sistemden kalıcı olarak silmek istediğinize emin misiniz?')) return;
    try {
      const res = await authFetch(`/Admin/users/${id}`, { method: 'DELETE' });
      if (res.ok) fetchAdminData();
    } catch (err) {
      console.error('Silme hatası:', err);
    }
  };

  const handleResetUserPassword = async (user: User) => {
    if (!window.confirm(`${user.name} kullanıcısının şifresi sıfırlanacak. Onaylıyor musunuz?`)) return;
    try {
      const res = await authFetch(`/Auth/reset-password/${user.id}`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: '' })
      });
      const data = await res.json();
      if (res.ok) {
        alert(`${data.message}\nYeni Geçici Şifre: ${data.tempPassword}`);
      } else {
        alert(data.message || 'Şifre sıfırlanamadı.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    }
  };

  const openCourseReportDetail = (course: Course) => {
    setSelectedReportCourse(course);
    const exams = examSessions[course.code];
    const firstType = exams ? Object.keys(exams)[0] || '' : '';
    setSelectedExamType(firstType);
  };

  const handleExportCourseExamExcel = (course: Course, examType: string, data: SavedExamData) => {
    const wb = XLSX.utils.book_new();
    const scores = data.grades.map(g => g.finalScore).sort((a, b) => a - b);
    const count = scores.length;
    const avg = count > 0 ? Number((scores.reduce((a, b) => a + b, 0) / count).toFixed(1)) : 0;
    const passRate = count > 0 ? ((scores.filter(s => s >= 50).length / count) * 100).toFixed(1) : '0';

    const summaryAoA = [
      ['T.C. SELÇUK ÜNİVERSİTESİ — TEKNOLOJİ FAKÜLTESİ DEKANLIĞI'],
      ['BÖLÜM / DERS SINAV BAŞARI RAPORU'],
      [],
      ['Bölüm', course.department, 'Rapor Tarihi', new Date().toLocaleDateString('tr-TR')],
      ['Ders', `${course.code} - ${course.name}`, 'Sınav Türü', examType],
      ['Sorumlu', course.instructor || '-', 'Format', data.format === 'classical' ? 'Klasik' : 'Optik'],
      [],
      ['İSTATİSTİK', 'DEĞER'],
      ['Katılım', count],
      ['Ortalama', avg],
      ['Başarı Oranı (>=50)', `%${passRate}`],
      ['En Düşük / En Yüksek', count > 0 ? `${scores[0]} / ${scores[count - 1]}` : '-']
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoA);
    wsSummary['!cols'] = [{ wch: 22 }, { wch: 36 }, { wch: 16 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ozet_Rapor');

    const rows = data.grades.map((g, i) => ({
      'Sıra': i + 1,
      'Öğrenci No': g.studentNo,
      'Ad Soyad': g.name,
      'Kitapçık': g.booklet,
      'Ham Puan': g.rawScore,
      'Ek Puan': g.bonus,
      'Kesin Not': g.finalScore,
      'Durum': g.finalScore >= 50 ? 'Başarılı' : 'Başarısız',
      'Değişiklik Nedeni': g.overrideReason || '-'
    }));
    const wsGrades = XLSX.utils.json_to_sheet(rows);
    wsGrades['!cols'] = [
      { wch: 6 }, { wch: 14 }, { wch: 28 }, { wch: 10 },
      { wch: 10 }, { wch: 10 }, { wch: 11 }, { wch: 12 }, { wch: 28 }
    ];
    XLSX.utils.book_append_sheet(wb, wsGrades, `${examType}_Notlari`);
    XLSX.writeFile(wb, `${course.code}_${examType}_Dekanlik_Raporu.xlsx`);
  };

  const handleGradeMinChange = (grade: keyof typeof gradeMins, value: string) => {
    setGradeMins(prev => ({ ...prev, [grade]: isNaN(parseInt(value, 10)) ? 0 : parseInt(value, 10) }));
  };

  const handleVizeChange = (value: string) => {
    setVizeWeight(Number.isNaN(parseInt(value, 10)) ? '' : parseInt(value, 10));
  };

  const handleExportLogs = () => {
    const logContent = filteredLogs
      .map(l => `${new Date(l.timestamp).toLocaleString('tr-TR')} | ${l.ip} | ${l.user} | ${l.action} | ${l.details}`)
      .join('\n');
    const blob = new Blob([`T.C. SELCUK UNIVERSITESI TEKNOLOJI FAKULTESI DENETIM RAPORU (${logDeptFilter})\n\n${logContent}`], {
      type: 'text/plain;charset=utf-8'
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'Teknoloji_Fakultesi_Denetim_Raporu.txt';
    link.click();
  };

  const handleSendAnnouncement = async () => {
    if (!newAnnouncementData.message.trim()) return;
    setIsUploadingAnn(true);
    try {
      let attachmentName = '';
      let attachmentUrl = '';

      if (announcementFile) {
        const formData = new FormData();
        formData.append('file', announcementFile);
        const uploadRes = await authFetch('/Admin/announcements/upload', {
          method: 'POST',
          body: formData
        });
        if (!uploadRes.ok) {
          const err = await uploadRes.json();
          alert(err.message || 'Ek dosya yüklenemedi.');
          setIsUploadingAnn(false);
          return;
        }
        const uploadData = await uploadRes.json();
        attachmentName = uploadData.fileName;
        attachmentUrl = uploadData.fileUrl;
      }

      const newAnn: Announcement = {
        id: `A${Date.now()}`,
        date: new Date().toLocaleString('tr-TR', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        }),
        targetDepartment: newAnnouncementData.targetDepartment,
        targetFaculty: 'Teknoloji Fakültesi',
        targetGroup: newAnnouncementData.targetGroup,
        message: newAnnouncementData.message.trim(),
        status: 'Gönderildi',
        attachmentName: attachmentName || undefined,
        attachmentUrl: attachmentUrl || undefined
      };

      const updated = [newAnn, ...announcements];
      const res = await authFetch('/Admin/announcements', {
        method: 'POST',
        body: JSON.stringify(updated)
      });
      if (res.ok) {
        setAnnouncements(updated);
        setIsAnnouncementModalOpen(false);
        setNewAnnouncementData({ targetDepartment: 'Tüm Bölümler', targetGroup: 'Tüm Akademisyenler', message: '' });
        setAnnouncementFile(null);
      }
    } catch {
      alert('Duyuru gönderilirken bir hata oluştu.');
    } finally {
      setIsUploadingAnn(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    const updated = announcements.filter(a => a.id !== id);
    const res = await authFetch('/Admin/announcements', {
      method: 'POST',
      body: JSON.stringify(updated)
    });
    if (res.ok) setAnnouncements(updated);
  };

  const handleToggleTermLock = async (termId: string) => {
    const updated = terms.map(t => (t.id === termId ? { ...t, isLocked: !t.isLocked } : t));
    const res = await authFetch('/Admin/terms', {
      method: 'POST',
      body: JSON.stringify(updated)
    });
    if (res.ok) setTerms(updated);
  };

  const handleSaveNewTerm = async () => {
    if (!newTermData.name || !newTermData.startDate) return;
    const newTerm: Term = {
      id: `T${Date.now()}`,
      name: newTermData.name.trim(),
      startDate: newTermData.startDate,
      endDate: newTermData.endDate,
      gradeDeadline: newTermData.gradeDeadline,
      isLocked: false
    };
    const updated = [...terms, newTerm];
    const res = await authFetch('/Admin/terms', {
      method: 'POST',
      body: JSON.stringify(updated)
    });
    if (res.ok) {
      setTerms(updated);
      setNewTermData({ name: '', startDate: '', endDate: '', gradeDeadline: '' });
      setIsTermModalOpen(false);
    } else {
      alert('Dönem kaydedilirken bir hata oluştu.');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('authToken');
    localStorage.removeItem('currentUser');
    navigate('/login');
  };

  const filteredAnnouncements =
    annDeptFilter === 'Tüm Duyurular'
      ? announcements
      : announcements.filter(a => {
          const target = a.targetDepartment || 'Tüm Bölümler';
          return target === 'Tüm Bölümler' || normalizeTr(target) === normalizeTr(annDeptFilter);
        });

  const filteredLogs =
    logDeptFilter === 'Tüm Log Kayıtları'
      ? logs
      : logs.filter(log => {
          const text = `${log.user} ${log.action} ${log.details}`.toLowerCase();
          if (text.includes(logDeptFilter.toLowerCase())) return true;
          const deptUsers = users.filter(u => normalizeTr(u.department) === normalizeTr(logDeptFilter));
          if (deptUsers.some(u => text.includes(u.name.toLowerCase()))) return true;
          const deptCourses = courses.filter(c => normalizeTr(c.department) === normalizeTr(logDeptFilter));
          if (deptCourses.some(c => text.includes(c.code.toLowerCase()))) return true;
          return false;
        });

  const totalEvaluatedExams = Object.values(examSessions).reduce((acc, obj) => acc + Object.keys(obj || {}).length, 0);

  const departmentComparison = departments.map(dept => {
    const dCourses = courses.filter(c => normalizeTr(c.department) === normalizeTr(dept));
    const dUsers = users.filter(u => normalizeTr(u.department) === normalizeTr(dept));
    let examCount = 0;
    const allScores: number[] = [];

    dCourses.forEach(c => {
      const exObj = examSessions[c.code] || {};
      const entries = Object.values(exObj);
      examCount += entries.length;
      entries.forEach(ex => ex.grades.forEach(g => allScores.push(g.finalScore)));
    });

    const avg = allScores.length > 0 ? (allScores.reduce((a, b) => a + b, 0) / allScores.length).toFixed(1) : '-';
    const passRate = allScores.length > 0 ? ((allScores.filter(s => s >= 50).length / allScores.length) * 100).toFixed(1) : '-';

    return { dept, courseCount: dCourses.length, staffCount: dUsers.length, examCount, avg, passRate };
  });

  const getSub = (start: number, end: number) => {
    const s = Math.max(0, start - 1);
    const e = Math.max(0, end);
    return sampleOpticLine.substring(s, e).padEnd(Math.max(0, e - s), ' ');
  };
  const calculateLength = (start: number, end: number) => Math.max(0, end - start + 1);

  const renderDeptFilterBar = (selected: string, onSelect: (v: string) => void, allLabel: string) => (
    <div style={styles.filterBar}>
      <button onClick={() => onSelect(allLabel)} style={selected === allLabel ? styles.filterBtnActive : styles.filterBtn}>
        {allLabel}
      </button>
      {departments.map(dept => (
        <button key={dept} onClick={() => onSelect(dept)} style={selected === dept ? styles.filterBtnActive : styles.filterBtn}>
          {dept}
        </button>
      ))}
    </div>
  );

  const navItemStyle = (tab: AdminTab) =>
    activeTab === tab
      ? isMobile ? styles.sidebarBtnMobileActive : styles.sidebarBtnActive
      : isMobile ? styles.sidebarBtnMobile : styles.sidebarBtn;

  const activeDeptUsers = selectedDept
    ? users.filter(
        u =>
          normalizeTr(u.department) === normalizeTr(selectedDept) &&
          (u.name.toLowerCase().includes(staffSearch.toLowerCase()) ||
            u.email.toLowerCase().includes(staffSearch.toLowerCase()))
      )
    : [];

  const activeDeptCourses = selectedDept
    ? courses.filter(c => normalizeTr(c.department) === normalizeTr(selectedDept))
    : [];

  return (
    <>
      <style>{`
        @media print {
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          header, aside, .no-print { display: none !important; }
          .print-main { padding: 0 !important; width: 100% !important; }
        }
      `}</style>

      <div className={`su-shell ${isMobile ? 'su-shell-mobile' : ''}`}>
        {!isMobile ? (
          <aside className="su-sidebar no-print">
            <div className="su-sidebar-brand" onClick={() => { setActiveTab('overview'); setSelectedDept(null); setSelectedReportCourse(null); }}>
              <img src={selcukLogo} alt="Selçuk Üniversitesi" className="su-sidebar-logo" />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.94rem', fontWeight: 700, color: '#ffffff', lineHeight: 1.2 }}>Sınav Analiz Sistemi</div>
                <div style={{ fontSize: '0.7rem', color: '#d4a024', fontWeight: 600, marginTop: '2px' }}>Fakülte Dekanlığı</div>
              </div>
            </div>

            <nav className="su-sidebar-nav">
              <div className="su-sidebar-section">Teknoloji Fakültesi</div>
              <button onClick={() => { setActiveTab('overview'); setSelectedDept(null); setSelectedReportCourse(null); }} className={`su-nav-btn ${activeTab === 'overview' ? 'active' : ''}`}>
                <IconChart /><span>İstatistikler</span>
              </button>
              <button onClick={() => { setActiveTab('departments'); setSelectedDept(null); setSelectedReportCourse(null); }} className={`su-nav-btn ${activeTab === 'departments' ? 'active' : ''}`}>
                <IconTree /><span>Bölümler</span>
              </button>
              <button onClick={() => { setActiveTab('calendar'); setSelectedDept(null); setSelectedReportCourse(null); }} className={`su-nav-btn ${activeTab === 'calendar' ? 'active' : ''}`}>
                <IconCalendar /><span>Akademik Takvim</span>
              </button>
              <button onClick={() => { setActiveTab('announcements'); setSelectedDept(null); setSelectedReportCourse(null); }} className={`su-nav-btn ${activeTab === 'announcements' ? 'active' : ''}`}>
                <IconMegaphone /><span>Duyurular</span>
              </button>
              <button onClick={() => { setActiveTab('audit_logs'); setSelectedDept(null); setSelectedReportCourse(null); }} className={`su-nav-btn ${activeTab === 'audit_logs' ? 'active' : ''}`}>
                <IconShield /><span>Log Kayıtları</span>
              </button>
              <button onClick={() => { setActiveTab('settings'); setSelectedDept(null); setSelectedReportCourse(null); }} className={`su-nav-btn ${activeTab === 'settings' ? 'active' : ''}`}>
                <IconSettings /><span>Parametreler</span>
              </button>
            </nav>

            <div className="su-sidebar-footer">
              <button
                onClick={() => { setActiveTab('profile'); setSelectedDept(null); setSelectedReportCourse(null); }}
                className={`su-user-card ${activeTab === 'profile' ? 'active' : ''}`}
              >
                {currentUser?.photoUrl ? (
                  <img
                    src={currentUser.photoUrl}
                    alt={currentUser.name}
                    onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                    style={{ width: '32px', height: '32px', borderRadius: '6px', objectFit: 'cover', border: '1px solid rgba(255,255,255,0.2)', flexShrink: 0 }}
                  />
                ) : (
                  <div style={styles.avatarBadge}>{currentUser?.name ? currentUser.name.charAt(0).toUpperCase() : 'TF'}</div>
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {currentUser ? `${currentUser.title} ${currentUser.name}` : 'Dekanlık Yönetimi'}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Profil & Şifre</div>
                </div>
              </button>
              <button onClick={handleLogout} className="su-logout-btn">Oturumu Kapat</button>
            </div>
          </aside>
        ) : (
          <header style={{ ...styles.header, ...styles.headerMobile }} className="no-print">
            <div style={styles.headerLeft} onClick={() => { setActiveTab('overview'); setSelectedDept(null); setSelectedReportCourse(null); }}>
              <img src={selcukLogo} alt="Selçuk Üniversitesi" style={styles.headerLogo} />
              <div style={styles.headerTitleBox}>
                <h1 style={{ ...styles.headerSystemTitle, fontSize: '0.94rem' }}>Sınav Analiz Sistemi</h1>
                <span style={styles.headerUniversityTitle}>Teknoloji Fakültesi</span>
              </div>
            </div>
            <div style={styles.headerRight}>
              <button onClick={() => { setActiveTab('profile'); setSelectedDept(null); setSelectedReportCourse(null); }} style={styles.profileHeaderBtn}>
                <div style={styles.avatarBadge}>TF</div>
              </button>
              <button onClick={handleLogout} style={styles.backButton}>Çıkış</button>
            </div>
          </header>
        )}

        <div className="su-workspace">
          {isMobile && (
            <div style={styles.sidebarMobile} className="no-print">
              <button onClick={() => { setActiveTab('overview'); setSelectedDept(null); setSelectedReportCourse(null); }} style={navItemStyle('overview')}><IconChart /><span>Özet</span></button>
              <button onClick={() => { setActiveTab('departments'); setSelectedDept(null); setSelectedReportCourse(null); }} style={navItemStyle('departments')}><IconTree /><span>Bölümler</span></button>
              <button onClick={() => { setActiveTab('calendar'); setSelectedDept(null); setSelectedReportCourse(null); }} style={navItemStyle('calendar')}><IconCalendar /><span>Takvim</span></button>
              <button onClick={() => { setActiveTab('announcements'); setSelectedDept(null); setSelectedReportCourse(null); }} style={navItemStyle('announcements')}><IconMegaphone /><span>Duyuru</span></button>
              <button onClick={() => { setActiveTab('audit_logs'); setSelectedDept(null); setSelectedReportCourse(null); }} style={navItemStyle('audit_logs')}><IconShield /><span>Loglar</span></button>
              <button onClick={() => { setActiveTab('settings'); setSelectedDept(null); setSelectedReportCourse(null); }} style={navItemStyle('settings')}><IconSettings /><span>Ayarlar</span></button>
            </div>
          )}

          <div className={`su-topbar no-print ${isMobile ? 'su-topbar-mobile' : ''}`}>
            <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#0f172a' }}>
              T.C. Selçuk Üniversitesi <span style={{ color: '#94a3b8', margin: '0 6px' }}>•</span> <span style={{ color: '#526071', fontWeight: 500 }}>Teknoloji Fakültesi Dekanlığı</span>
            </div>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#0b1b32', background: 'rgba(212,160,36,0.16)', border: '1px solid rgba(212,160,36,0.35)', padding: '4px 10px', borderRadius: '999px' }}>
              Yönetim Paneli
            </span>
          </div>

          <main className={`su-main print-main ${isMobile ? 'su-main-mobile' : ''}`}>
            {isLoading ? (
              <div style={{ textAlign: 'center', padding: '4rem 0', color: '#64748B' }}>Veriler Yükleniyor...</div>
            ) : activeTab === 'overview' && (
              <div>
                <h2 style={styles.pageTitle}>Teknoloji Fakültesi — Genel İstatistikler</h2>
                
                <div style={{ ...styles.kpiGrid, ...(isMobile ? styles.kpiGridMobile : {}) }}>
                  <div style={styles.kpiCard}><span style={styles.kpiLabel}>BÖLÜM SAYISI</span><strong style={styles.kpiValue}>{departments.length}</strong></div>
                  <div style={styles.kpiCard}><span style={styles.kpiLabel}>AKTİF DERS SAYISI</span><strong style={styles.kpiValue}>{courses.length}</strong></div>
                  <div style={styles.kpiCard}><span style={styles.kpiLabel}>KAYITLI AKADEMİSYEN</span><strong style={styles.kpiValue}>{users.length}</strong></div>
                  <div style={styles.kpiCard}><span style={styles.kpiLabel}>DEĞERLENDİRİLEN SINAV</span><strong style={styles.kpiValue}>{totalEvaluatedExams}</strong></div>
                </div>

                <div style={styles.adminCard}>
                  <h3 style={styles.cardTitle}>Bölümlere Göre Sınav Başarı Karşılaştırması</h3>
                  <table style={styles.table}>
                    <thead>
                      <tr>
                        <th style={styles.th}>Bölüm Adı</th>
                        <th style={styles.th}>Akademisyen</th>
                        <th style={styles.th}>Ders Sayısı</th>
                        <th style={styles.th}>Girilen Sınav</th>
                        <th style={styles.th}>Not Ortalaması</th>
                        <th style={styles.th}>Başarı Oranı</th>
                      </tr>
                    </thead>
                    <tbody>
                      {departmentComparison.map(row => (
                        <tr
                          key={row.dept}
                          style={{ cursor: 'pointer' }}
                          onClick={() => {
                            setActiveTab('departments');
                            setSelectedDept(row.dept);
                            setDeptSubTab('reports');
                            setSelectedReportCourse(null);
                          }}
                        >
                          <td style={styles.td}><strong style={{ color: '#0b1f3a' }}>{row.dept}</strong></td>
                          <td style={styles.td}>{row.staffCount}</td>
                          <td style={styles.td}>{row.courseCount}</td>
                          <td style={styles.td}>{row.examCount}</td>
                          <td style={styles.td}><strong>{row.avg}</strong></td>
                          <td style={{ ...styles.td, fontWeight: 700, color: row.passRate === '-' ? '#64748b' : Number(row.passRate) >= 50 ? '#15803d' : '#991b1b' }}>
                            {row.passRate !== '-' ? `%${row.passRate}` : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {!isLoading && activeTab === 'departments' && (
              <div>
                {!selectedDept ? (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
                      <div>
                        <h2 style={styles.pageTitle}>Teknoloji Fakültesi — Bölümler</h2>

                      </div>
                      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        <button onClick={handleSyncBolognaDepartments} disabled={isSyncingDepts} style={styles.goldBtn}>
                          {isSyncingDepts ? 'Bologna Senkronize Ediliyor...' : "Bologna'dan Bölümleri Çek"}
                        </button>
                        
                      </div>
                    </div>

                    <div style={{ ...styles.adminCard, marginBottom: '1.5rem', padding: '1rem 1.25rem' }}>
                      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <input
                          type="text"
                          placeholder="Manuel bölüm adı ekle (Örn: Yazılım Mühendisliği)..."
                          value={newDepartmentName}
                          onChange={e => setNewDepartmentName(e.target.value)}
                          style={{ ...styles.searchInput, flex: 1 }}
                        />
                        <button onClick={handleAddDepartment} style={styles.secondaryBtn}>Bölüm Ekle</button>
                      </div>
                    </div>

                    {departments.length === 0 ? (
                      <div style={styles.adminCard}>
                        <p style={{ textAlign: 'center', color: '#64748b', margin: 0 }}>
                          Henüz bölüm bulunmuyor. Yukarıdan Bologna&apos;dan çekebilir veya manuel ekleyebilirsiniz.
                        </p>
                      </div>
                    ) : (
                      <div style={styles.deptGrid}>
                        {departments.map(dept => {
                          const dUsers = users.filter(u => normalizeTr(u.department) === normalizeTr(dept));
                          const dCourses = courses.filter(c => normalizeTr(c.department) === normalizeTr(dept));
                          const head = dUsers.find(u => normalizeTr(u.role) === 'bölüm başkanı');
                          const dExamCount = dCourses.reduce((acc, c) => acc + Object.keys(examSessions[c.code] || {}).length, 0);

                          return (
                            <div
                              key={dept}
                              className="su-card-hover"
                              style={styles.deptCard}
                              onClick={() => {
                                setSelectedDept(dept);
                                setDeptSubTab('staff');
                                setSelectedReportCourse(null);
                                setStaffSearch('');
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '0.75rem' }}>
                                <span style={styles.codeBadge}>BÖLÜM</span>
                                <button onClick={e => handleDeleteDepartment(e, dept)} style={styles.smallDangerBtn}>
                                  Kaldır
                                </button>
                              </div>

                              <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.05rem', color: '#0b1f3a', lineHeight: 1.35 }}>
                                {dept}
                              </h3>

                              <div style={{ fontSize: '0.78rem', color: '#475569', marginBottom: '1rem', minHeight: '20px' }}>
                                {head ? (
                                  <span>Başkan: <strong>{head.title} {head.name}</strong></span>
                                ) : (
                                  <span style={{ color: '#94a3b8' }}>Bölüm Başkanı atanmadı</span>
                                )}
                              </div>

                              <div style={styles.deptCardStats}>
                                <div style={styles.deptStatBox}>
                                  <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>PERSONEL</span>
                                  <strong style={{ fontSize: '1.05rem', color: '#0b1f3a' }}>{dUsers.length}</strong>
                                </div>
                                <div style={styles.deptStatBox}>
                                  <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>DERS</span>
                                  <strong style={{ fontSize: '1.05rem', color: '#0b1f3a' }}>{dCourses.length}</strong>
                                </div>
                                <div style={styles.deptStatBox}>
                                  <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>SINAV</span>
                                  <strong style={{ fontSize: '1.05rem', color: '#0b1f3a' }}>{dExamCount}</strong>
                                </div>
                              </div>

                              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.9rem', paddingTop: '0.75rem', borderTop: '1px solid #f1f5f9' }}>
                                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0b1f3a' }}>Bölümü Yönet ›</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <div>
                    
                    <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                      <button
                        onClick={() => {
                          if (selectedReportCourse) {
                            setSelectedReportCourse(null);
                          } else {
                            setSelectedDept(null);
                          }
                        }}
                        style={styles.backNavBtn}
                      >
                        ← {selectedReportCourse ? 'Ders Listesine Dön' : 'Bölümlere Dön'}
                      </button>

                      <div style={{ ...styles.breadcrumb, marginBottom: 0 }}>
                        <span style={styles.crumbLink} onClick={() => { setSelectedDept(null); setSelectedReportCourse(null); }}>Bölümler</span>
                        <span>›</span>
                        <span style={styles.crumbLink} onClick={() => setSelectedReportCourse(null)}>{selectedDept}</span>
                        {selectedReportCourse && <><span>›</span><strong>{selectedReportCourse.code} - {selectedReportCourse.name}</strong></>}
                      </div>
                    </div>

                    {!selectedReportCourse ? (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
                          <div>
                            <h2 style={styles.pageTitle}>{selectedDept}</h2>
                            
                          </div>
                        </div>

                        <div style={{ marginBottom: '1.25rem' }}>
                          <div className="su-tabs">
                            <button onClick={() => setDeptSubTab('staff')} className={`su-tab ${deptSubTab === 'staff' ? 'active' : ''}`}>
                              Bölüm Personeli ({activeDeptUsers.length})
                            </button>
                            <button onClick={() => setDeptSubTab('reports')} className={`su-tab ${deptSubTab === 'reports' ? 'active' : ''}`}>
                              Dersler ve Sınav Raporları ({activeDeptCourses.length})
                            </button>
                          </div>
                        </div>

                        {deptSubTab === 'staff' && (
                          <div>
                            <div style={styles.searchContainer}>
                              <input
                                type="text"
                                placeholder="Bölüm içinde isim veya e-posta ara..."
                                value={staffSearch}
                                onChange={e => setStaffSearch(e.target.value)}
                                style={styles.searchInput}
                              />
                            </div>
                            <div style={{ ...styles.adminCard, ...(isMobile ? styles.adminCardMobile : {}) }}>
                              <table style={styles.table}>
                                <thead>
                                  <tr>
                                    <th style={styles.th}>Akademisyen</th>
                                    <th style={styles.th}>E-Posta</th>
                                    <th style={styles.th}>Rol</th>
                                    <th style={styles.th}>Durum</th>
                                    <th style={{ ...styles.th, textAlign: 'right' }}>Bölüm Başkanlığı</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {activeDeptUsers.length === 0 ? (
                                    <tr><td colSpan={5} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>Bu bölümde kayıtlı personel bulunamadı.</td></tr>
                                  ) : activeDeptUsers.map(u => (
                                    <tr key={u.id}>
                                      <td style={styles.td}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                          {u.photoUrl ? (
                                            <img
                                              src={u.photoUrl}
                                              alt={u.name}
                                              onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                                              style={styles.avatarImg}
                                            />
                                          ) : (
                                            <div style={styles.avatarCircle}>
                                              {u.name ? u.name.charAt(0).toUpperCase() : '?'}
                                            </div>
                                          )}
                                          <div>
                                            <strong style={{ color: '#0b1f3a' }}>{u.title} {u.name}</strong>
                                          </div>
                                        </div>
                                      </td>
                                      <td style={styles.td}>{u.email}</td>
                                      <td style={styles.td}><span style={styles.codeBadge}>{u.role}</span></td>
                                      <td style={styles.td}>
                                        <span style={{ color: u.status === 'Pasif' ? '#991b1b' : '#15803d', fontWeight: 700 }}>
                                          {u.status || 'Aktif'}
                                        </span>
                                      </td>
                                      <td style={{ ...styles.td, textAlign: 'right' }}>
                                        {normalizeTr(u.role) === 'bölüm başkanı' ? (
                                          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#92400e', background: '#fef3c7', border: '1px solid #fde68a', padding: '3px 9px', borderRadius: '999px' }}>
                                            Mevcut Başkan
                                          </span>
                                        ) : normalizeTr(u.role) !== 'süper admin' ? (
                                          <button type="button" onClick={() => handleAssignDepartmentHead(u)} style={styles.smallOutlineBtn}>
                                            Bölüm Başkanı Ata
                                          </button>
                                        ) : (
                                          <span style={{ color: '#94a3b8', fontSize: '0.76rem' }}>-</span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {deptSubTab === 'reports' && (() => {
                          const getClassAndTerm = (c: Course) => {
                            const clean = (c.code || '').replace(/\s+/g, '');
                            if (/^\d{6,}$/.test(clean)) {
                              const semNum = parseInt(clean[4], 10);
                              if (semNum >= 1 && semNum <= 8) {
                                return {
                                  classGroup: `${Math.ceil(semNum / 2)}. SINIF`,
                                  term: semNum % 2 === 1 ? 'GÜZ DÖNEMİ' : 'BAHAR DÖNEMİ'
                                };
                              }
                            }
                            const m = clean.match(/(\d)/);
                            if (m && ['1', '2', '3', '4'].includes(m[1])) {
                              return { classGroup: `${m[1]}. SINIF`, term: 'GÜZ DÖNEMİ' };
                            }
                            return { classGroup: 'DİĞER / SEÇMELİ DERSLER', term: 'DİĞER' };
                          };

                          const classOrder = ['1. SINIF', '2. SINIF', '3. SINIF', '4. SINIF', 'DİĞER / SEÇMELİ DERSLER'];
                          const termOrder = ['GÜZ DÖNEMİ', 'BAHAR DÖNEMİ', 'DİĞER'];

                          const grouped = activeDeptCourses.reduce<Record<string, Record<string, Course[]>>>((acc, course) => {
                            const { classGroup, term } = getClassAndTerm(course);
                            if (!acc[classGroup]) acc[classGroup] = {};
                            if (!acc[classGroup][term]) acc[classGroup][term] = [];
                            acc[classGroup][term].push(course);
                            return acc;
                          }, {});

                          const sortedClasses = Object.keys(grouped).sort((a, b) => classOrder.indexOf(a) - classOrder.indexOf(b));

                          if (sortedClasses.length === 0) {
                            return <div style={styles.adminCard}>Bu bölüme ait kayıtlı ders bulunmamaktadır.</div>;
                          }

                          return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                              {sortedClasses.map(classKey => {
                                const termsObj = grouped[classKey];
                                const activeTerms = termOrder.filter(t => termsObj[t]?.length > 0);
                                const totalInClass = activeTerms.reduce((s, t) => s + termsObj[t].length, 0);

                                return (
                                  <div key={classKey} style={{ ...styles.adminCard, padding: 0, overflow: 'hidden' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.8rem 1.2rem', backgroundColor: '#0b1f3a', color: '#ffffff' }}>
                                      <strong style={{ fontSize: '0.9rem' }}>{classKey}</strong>
                                      <span style={{ fontSize: '0.78rem', color: '#cbd5e1' }}>{totalInClass} Ders</span>
                                    </div>
                                    {activeTerms.map(termKey => (
                                      <div key={termKey}>
                                        {termKey !== 'DİĞER' && (
                                          <div style={{ padding: '0.5rem 1.2rem', backgroundColor: '#f1f5f9', borderBottom: '1px solid #e2e8f0', fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>
                                            {termKey} ({termsObj[termKey].length} Ders)
                                          </div>
                                        )}
                                        <div style={{ overflowX: 'auto' }}>
                                          <table style={styles.table}>
                                            <thead>
                                              <tr>
                                                <th style={{ ...styles.th, width: '110px' }}>Kod</th>
                                                <th style={styles.th}>Ders Adı</th>
                                                <th style={styles.th}>Sorumlu</th>
                                                <th style={{ ...styles.th, width: '75px', textAlign: 'center' }}>AKTS</th>
                                                <th style={{ ...styles.th, width: '160px' }}>Sınav / Ort.</th>
                                                <th style={{ ...styles.th, width: '110px', textAlign: 'right' }}>Rapor</th>
                                              </tr>
                                            </thead>
                                            <tbody>
                                              {[...termsObj[termKey]].sort((a, b) => a.code.localeCompare(b.code)).map(course => {
                                                const exObj = examSessions[course.code] || {};
                                                const exCount = Object.keys(exObj).length;
                                                const scores = Object.values(exObj).flatMap(ex => ex.grades.map(g => g.finalScore));
                                                const avg = scores.length > 0 ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : null;
                                                return (
                                                  <tr key={course.id} onClick={() => openCourseReportDetail(course)} style={{ cursor: 'pointer' }}>
                                                    <td style={{ ...styles.td, fontWeight: 700 }}>{course.code}</td>
                                                    <td style={{ ...styles.td, fontWeight: 600, color: '#0b1f3a' }}>{course.name}</td>
                                                    <td style={styles.td}>{course.instructor || 'Atanmadı'}</td>
                                                    <td style={{ ...styles.td, textAlign: 'center', fontWeight: 700 }}>{course.ects}</td>
                                                    <td style={styles.td}>
                                                      {exCount > 0 ? <span style={{ color: '#15803d', fontWeight: 600 }}>{exCount} Sınav • Ort: {avg}</span> : <span style={{ color: '#94a3b8' }}>Sınav Yok</span>}
                                                    </td>
                                                    <td style={{ ...styles.td, textAlign: 'right' }}>
                                                      <button type="button" style={styles.smallOutlineBtn}>Raporu Gör</button>
                                                    </td>
                                                  </tr>
                                                );
                                              })}
                                            </tbody>
                                          </table>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </>
                    ) : (() => {
                      const courseExamsObj = examSessions[selectedReportCourse.code] || {};
                      const examTypes = Object.keys(courseExamsObj);
                      const activeData = selectedExamType ? courseExamsObj[selectedExamType] : undefined;

                      const scores = activeData ? activeData.grades.map(g => g.finalScore).sort((a, b) => a - b) : [];
                      const count = scores.length;
                      const avg = count > 0 ? (scores.reduce((a, b) => a + b, 0) / count).toFixed(1) : '0';
                      const passRate = count > 0 ? ((scores.filter(s => s >= 50).length / count) * 100).toFixed(1) : '0';
                      const min = count > 0 ? scores[0] : 0;
                      const max = count > 0 ? scores[count - 1] : 0;

                      return (
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.2rem' }}>
                            <div>
                              <h2 style={styles.pageTitle}>{selectedReportCourse.code} — {selectedReportCourse.name}</h2>
                              <p style={{ ...styles.pageSubTitle, marginBottom: 0 }}>
                                {selectedReportCourse.department} • Sorumlu: {selectedReportCourse.instructor}
                              </p>
                            </div>
                            {activeData && (
                              <div className="no-print" style={{ display: 'flex', gap: '10px' }}>
                                <button onClick={() => window.print()} style={styles.secondaryBtn}>Yazdır</button>
                                <button onClick={() => handleExportCourseExamExcel(selectedReportCourse, selectedExamType, activeData)} style={styles.goldBtn}>Excel (.xlsx) İndir</button>
                              </div>
                            )}
                          </div>

                          {examTypes.length === 0 ? (
                            <div style={styles.adminCard}>
                              <p style={{ textAlign: 'center', color: '#64748b', margin: 0 }}>Bu ders için henüz sisteme kaydedilmiş bir sınav bulunmamaktadır.</p>
                            </div>
                          ) : (
                            <>
                              <div className="no-print" style={{ display: 'flex', gap: '8px', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
                                {examTypes.map(t => (
                                  <button key={t} onClick={() => setSelectedExamType(t)} style={selectedExamType === t ? styles.primaryBtn : styles.secondaryBtn}>
                                    {t} Sınavı
                                  </button>
                                ))}
                              </div>

                              {activeData && (
                                <>
                                  <div style={{ ...styles.kpiGrid, ...(isMobile ? styles.kpiGridMobile : {}) }}>
                                    <div style={styles.kpiCard}><span style={styles.kpiLabel}>KATILIM</span><strong style={styles.kpiValue}>{count}</strong></div>
                                    <div style={styles.kpiCard}><span style={styles.kpiLabel}>ORTALAMA</span><strong style={styles.kpiValue}>{avg}</strong></div>
                                    <div style={styles.kpiCard}><span style={styles.kpiLabel}>BAŞARI ({">="}50)</span><strong style={{ ...styles.kpiValue, color: Number(passRate) >= 50 ? '#15803d' : '#991b1b' }}>%{passRate}</strong></div>
                                    <div style={styles.kpiCard}><span style={styles.kpiLabel}>MİN / MAKS</span><strong style={styles.kpiValue}>{min} / {max}</strong></div>
                                  </div>

                                  {activeData.outcomes && activeData.outcomes.length > 0 && (
                                    <div style={{ ...styles.adminCard, marginBottom: '1.5rem' }}>
                                      <h3 style={styles.cardTitle}>Tanımlı Öğrenme Çıktıları ({activeData.outcomes.length})</h3>
                                      <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.85rem', color: '#334155', lineHeight: 1.7 }}>
                                        {activeData.outcomes.map(o => (
                                          <li key={o.id}><strong>{o.text}</strong> (Sorular: {o.questions.join(', ') || '-'})</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                  <div style={styles.adminCard}>
                                    <h3 style={styles.cardTitle}>{selectedExamType} Öğrenci Not Listesi</h3>
                                    <table style={styles.table}>
                                      <thead>
                                        <tr>
                                          <th style={styles.th}>Öğrenci No</th>
                                          <th style={styles.th}>Ad Soyad</th>
                                          <th style={styles.th}>Ham Not</th>
                                          <th style={styles.th}>Ek Puan</th>
                                          <th style={styles.th}>Kesin Not</th>
                                          <th style={styles.th}>Değişiklik Nedeni</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {activeData.grades.map(g => (
                                          <tr key={g.studentNo}>
                                            <td style={styles.td}><code>{g.studentNo}</code></td>
                                            <td style={styles.td}>{g.name}</td>
                                            <td style={styles.td}>{g.rawScore}</td>
                                            <td style={styles.td}>{g.bonus !== 0 ? (g.bonus > 0 ? `+${g.bonus}` : g.bonus) : '-'}</td>
                                            <td style={{ ...styles.td, fontWeight: 700, color: g.finalScore >= 50 ? '#15803d' : '#991b1b' }}>{g.finalScore}</td>
                                            <td style={styles.td}>{g.overrideReason || '-'}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}

            {!isLoading && activeTab === 'calendar' && (
              <div>
                <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center', gap: isMobile ? '1rem' : '0', marginBottom: '1.5rem' }}>
                  <div><h2 style={styles.pageTitle}>Akademik Takvim</h2></div>
                  <button onClick={() => setIsTermModalOpen(true)} style={styles.primaryBtn}>Yeni Dönem Ekle</button>
                </div>
                <div style={{ ...styles.adminCard, ...(isMobile ? styles.adminCardMobile : {}) }}>
                  <table style={styles.table}>
                    <thead><tr><th style={styles.th}>Dönem</th><th style={styles.th}>Başlangıç</th><th style={styles.th}>Bitiş</th><th style={styles.th}>Durum</th><th style={styles.th}>Kilit</th></tr></thead>
                    <tbody>
                      {terms.length === 0 ? (
                        <tr>
                          <td colSpan={5} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                            Henüz akademik dönem tanımlanmadı. Yukarıdan yeni dönem ekleyebilirsiniz.
                          </td>
                        </tr>
                      ) : terms.map(term => (
                        <tr key={term.id}>
                          <td style={styles.td}><strong>{term.name}</strong></td>
                          <td style={styles.td}>{term.startDate}</td>
                          <td style={styles.td}>{term.endDate}</td>
                          <td style={styles.td}><span style={term.isLocked ? styles.statusDangerBadge : styles.statusSuccessBadge}>{term.isLocked ? 'Kilitli' : 'Aktif'}</span></td>
                          <td style={styles.td}><button onClick={() => handleToggleTermLock(term.id)} style={styles.smallOutlineBtn}>{term.isLocked ? 'Kilidi Aç' : 'Kilitle'}</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            

            {!isLoading && activeTab === 'announcements' && (
              <div>
                <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center', gap: isMobile ? '1rem' : '0', marginBottom: '1.5rem' }}>
                  <div><h2 style={styles.pageTitle}>Kurumsal Duyuru Merkezi</h2></div>
                  <button
                    onClick={() => {
                      const defaultDept = annDeptFilter !== 'Tüm Duyurular' ? annDeptFilter : 'Tüm Bölümler';
                      setNewAnnouncementData({ targetDepartment: defaultDept, targetGroup: 'Tüm Akademisyenler', message: '' });
                      setAnnouncementFile(null);
                      setIsAnnouncementModalOpen(true);
                    }}
                    style={styles.primaryBtn}
                  >
                    Yeni Duyuru Gönder
                  </button>
                </div>
                {renderDeptFilterBar(annDeptFilter, setAnnDeptFilter, 'Tüm Duyurular')}
                <div style={{ ...styles.adminCard, ...(isMobile ? styles.adminCardMobile : {}) }}>
                  <table style={styles.table}>
                    <thead><tr><th style={styles.th}>Tarih</th><th style={styles.th}>Hedef Bölüm</th><th style={styles.th}>Grup</th><th style={styles.th}>Mesaj ve Ek Belge</th><th style={styles.th}>İşlem</th></tr></thead>
                    <tbody>
                      {filteredAnnouncements.length === 0 ? (
                        <tr><td colSpan={5} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>Seçili filtreye uygun duyuru bulunmamaktadır.</td></tr>
                      ) : filteredAnnouncements.map(ann => (
                        <tr key={ann.id}>
                          <td style={styles.td}><span style={{ fontSize: '0.8rem', color: '#64748b' }}>{ann.date}</span></td>
                          <td style={styles.td}><strong>{ann.targetDepartment || 'Tüm Bölümler'}</strong></td>
                          <td style={styles.td}>{ann.targetGroup}</td>
                          <td style={styles.td}>
                            <div>{ann.message}</div>
                            {ann.attachmentUrl && (
                              <div style={{ marginTop: '0.6rem', paddingTop: '0.5rem', borderTop: '1px solid #e2e8f0' }}>
                                {/\.(png|jpe?g)$/i.test(ann.attachmentUrl) ? (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                    <img
                                      src={`${BASE_URL}${ann.attachmentUrl}`}
                                      alt={ann.attachmentName || 'Duyuru Görseli'}
                                      style={{ maxWidth: '220px', maxHeight: '140px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                                    />
                                    <a href={`${BASE_URL}${ann.attachmentUrl}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#0b1f3a', textDecoration: 'underline' }}>
                                      Görseli Aç ({ann.attachmentName})
                                    </a>
                                  </div>
                                ) : (
                                  <a
                                    href={`${BASE_URL}${ann.attachmentUrl}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ display: 'inline-block', fontSize: '0.78rem', fontWeight: 600, color: '#0b1f3a', backgroundColor: '#f1f5f9', border: '1px solid #cbd5e1', padding: '0.35rem 0.75rem', borderRadius: '4px', textDecoration: 'none' }}
                                  >
                                    Ek Belge: {ann.attachmentName}
                                  </a>
                                )}
                              </div>
                            )}
                          </td>
                          <td style={styles.td}><button onClick={() => handleDeleteAnnouncement(ann.id)} style={styles.smallDangerBtn}>Sil</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {!isLoading && activeTab === 'audit_logs' && (
              <div>
                <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center', gap: isMobile ? '1rem' : '0', marginBottom: '1.5rem' }}>
                  <div><h2 style={styles.pageTitle}>Denetim İzleri (Logs)</h2></div>
                  <button onClick={handleExportLogs} style={styles.secondaryBtn}>Dosyayı Dışa Aktar (.txt)</button>
                </div>
                {renderDeptFilterBar(logDeptFilter, setLogDeptFilter, 'Tüm Log Kayıtları')}
                <div style={{ ...styles.adminCard, ...(isMobile ? styles.adminCardMobile : {}) }}>
                  <table style={styles.table}>
                    <thead><tr><th style={styles.th}>Zaman</th><th style={styles.th}>IP</th><th style={styles.th}>Kullanıcı</th><th style={styles.th}>İşlem</th><th style={styles.th}>Detay</th></tr></thead>
                    <tbody>
                      {filteredLogs.length === 0 ? (
                        <tr><td colSpan={5} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>Seçili filtreye uygun kayıt bulunamadı.</td></tr>
                      ) : filteredLogs.map(log => (
                        <tr key={log.id}>
                          <td style={styles.td}><span style={{ color: '#64748b', fontSize: '0.8rem' }}>{new Date(log.timestamp).toLocaleString('tr-TR')}</span></td>
                          <td style={styles.td}><code>{log.ip}</code></td>
                          <td style={styles.td}><strong>{log.user}</strong></td>
                          <td style={styles.td}><span style={styles.roleBadge}>{log.action}</span></td>
                          <td style={styles.td}>{log.details}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {!isLoading && activeTab === 'settings' && (
              <div>
                <h2 style={styles.pageTitle}>Sistem Parametreleri ve Yönetmelik</h2>
                

                <div style={styles.adminCard}>
                  <h3 style={styles.cardTitle}>Sınav Başarı Etki Oranları</h3>
                  <div style={{ ...styles.twoColumnGrid, ...(isMobile ? styles.twoColumnGridMobile : {}) }}>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Vize Sınavı Etki Oranı (%)</label>
                      <input type="number" value={vizeWeight} onChange={e => handleVizeChange(e.target.value)} style={{ ...styles.inputNumber, width: isMobile ? '100%' : '120px' }} min="0" max="100" />
                    </div>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Final Sınavı Etki Oranı (%)</label>
                      <input type="number" value={vizeWeight === '' ? '' : 100 - Number(vizeWeight)} readOnly style={{ ...styles.inputNumber, backgroundColor: '#f1f5f9', width: isMobile ? '100%' : '120px' }} />
                    </div>
                  </div>
                </div>

                <div style={{ ...styles.adminCard, marginTop: '1.5rem' }}>
                  <h3 style={styles.cardTitle}>Optik Okuyucu Canlı Önizleme ve İndeks Ayarları</h3>
                  <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
                    <div style={styles.opticInputGroup}><label style={styles.smallLabel}>Öğrenci No</label><div style={styles.opticIndexRow}><span style={styles.indexText}>Baş:</span><NumberInput min={1} style={styles.smallInput} value={opticConfig.noStart} onChange={val => setOpticConfig({ ...opticConfig, noStart: val })} /><span style={styles.indexText}>Bit:</span><NumberInput min={1} style={styles.smallInput} value={opticConfig.noEnd} onChange={val => setOpticConfig({ ...opticConfig, noEnd: val })} /></div><span style={styles.lengthBadge}>({calculateLength(opticConfig.noStart, opticConfig.noEnd)} Hane)</span></div>
                    <div style={styles.opticInputGroup}><label style={styles.smallLabel}>Sınav Türü</label><div style={styles.opticIndexRow}><span style={styles.indexText}>Baş:</span><NumberInput min={1} style={styles.smallInput} value={opticConfig.typeStart} onChange={val => setOpticConfig({ ...opticConfig, typeStart: val })} /><span style={styles.indexText}>Bit:</span><NumberInput min={1} style={styles.smallInput} value={opticConfig.typeEnd} onChange={val => setOpticConfig({ ...opticConfig, typeEnd: val })} /></div><span style={styles.lengthBadge}>({calculateLength(opticConfig.typeStart, opticConfig.typeEnd)} Hane)</span></div>
                    <div style={styles.opticInputGroup}><label style={styles.smallLabel}>Ad Soyad</label><div style={styles.opticIndexRow}><span style={styles.indexText}>Baş:</span><NumberInput min={1} style={styles.smallInput} value={opticConfig.nameStart} onChange={val => setOpticConfig({ ...opticConfig, nameStart: val })} /><span style={styles.indexText}>Bit:</span><NumberInput min={1} style={styles.smallInput} value={opticConfig.nameEnd} onChange={val => setOpticConfig({ ...opticConfig, nameEnd: val })} /></div><span style={styles.lengthBadge}>({calculateLength(opticConfig.nameStart, opticConfig.nameEnd)} Hane)</span></div>
                    <div style={styles.opticInputGroup}><label style={styles.smallLabel}>Kitapçık</label><div style={styles.opticIndexRow}><span style={styles.indexText}>Baş:</span><NumberInput min={1} style={styles.smallInput} value={opticConfig.bookletStart} onChange={val => setOpticConfig({ ...opticConfig, bookletStart: val })} /><span style={styles.indexText}>Bit:</span><NumberInput min={1} style={styles.smallInput} value={opticConfig.bookletEnd} onChange={val => setOpticConfig({ ...opticConfig, bookletEnd: val })} /></div><span style={styles.lengthBadge}>({calculateLength(opticConfig.bookletStart, opticConfig.bookletEnd)} Hane)</span></div>
                    <div style={styles.opticInputGroup}><label style={styles.smallLabel}>Cevaplar</label><div style={styles.opticIndexRow}><span style={styles.indexText}>Baş:</span><NumberInput min={1} style={styles.smallInput} value={opticConfig.answersStart} onChange={val => setOpticConfig({ ...opticConfig, answersStart: val })} /><span style={styles.indexText}>Bit:</span><NumberInput min={1} style={styles.smallInput} value={opticConfig.answersEnd} onChange={val => setOpticConfig({ ...opticConfig, answersEnd: val })} /></div><span style={styles.lengthBadge}>({calculateLength(opticConfig.answersStart, opticConfig.answersEnd)} Hane)</span></div>
                  </div>

                  <div style={{ backgroundColor: '#f1f5f9', padding: '1.5rem', borderRadius: '8px', border: '1px solid #cbd5e1', overflowX: 'auto' }}>
                    <div style={{ display: 'flex', gap: '2px', border: '1px solid #94a3b8', borderRadius: '4px', overflow: 'hidden', backgroundColor: '#ffffff', padding: '2px' }}>
                      <div style={styles.previewBlock}><span style={{ backgroundColor: '#93c5fd', color: '#1e3a8a', ...styles.previewText }}>{getSub(opticConfig.noStart, opticConfig.noEnd)}</span><span style={styles.previewLabel}>Öğrenci No</span></div>
                      <div style={styles.previewBlock}><span style={{ backgroundColor: '#c084fc', color: '#4c1d95', ...styles.previewText }}>{getSub(opticConfig.typeStart, opticConfig.typeEnd)}</span><span style={styles.previewLabel}>Tür</span></div>
                      <div style={styles.previewBlock}><span style={{ backgroundColor: '#86efac', color: '#14532d', ...styles.previewText }}>{getSub(opticConfig.nameStart, opticConfig.nameEnd)}</span><span style={styles.previewLabel}>Ad Soyad</span></div>
                      <div style={styles.previewBlock}><span style={{ backgroundColor: '#fcd34d', color: '#78350f', ...styles.previewText }}>{getSub(opticConfig.bookletStart, opticConfig.bookletEnd)}</span><span style={styles.previewLabel}>Kitapçık</span></div>
                      <div style={styles.previewBlock}><span style={{ backgroundColor: '#fca5a5', color: '#7f1d1d', ...styles.previewText }}>{getSub(opticConfig.answersStart, opticConfig.answersEnd)}</span><span style={styles.previewLabel}>Cevaplar</span></div>
                    </div>

                    <div style={{ marginTop: '1.2rem' }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '4px' }}>Test İçin Optik Satırı:</label>
                      <input type="text" value={sampleOpticLine} onChange={e => setSampleOpticLine(e.target.value)} style={{ width: '100%', padding: '0.6rem', fontFamily: 'monospace', fontSize: '0.9rem', borderRadius: '4px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
                    </div>
                  </div>
                </div>

                <div style={{ ...styles.adminCard, marginTop: '1.5rem' }}>
                  <h3 style={styles.cardTitle}>Mutlak Değerlendirme Harf Notu Aralıkları</h3>
                  <div style={styles.gradeGrid}>
                    <div style={styles.gradeInputCard}><div style={styles.gradeBadge}>AA</div><div><span style={{ fontSize: '0.8rem', marginRight: '6px' }}>Min:</span><NumberInput min={0} max={100} value={gradeMins.AA} onChange={val => handleGradeMinChange('AA', String(val))} style={styles.gradeInput} /><span style={{ fontSize: '0.8rem', marginLeft: '6px' }}>Maks: 100</span></div></div>
                    <div style={styles.gradeInputCard}><div style={styles.gradeBadge}>BA</div><div><span style={{ fontSize: '0.8rem', marginRight: '6px' }}>Min:</span><NumberInput min={0} max={100} value={gradeMins.BA} onChange={val => handleGradeMinChange('BA', String(val))} style={styles.gradeInput} /><span style={{ fontSize: '0.8rem', marginLeft: '6px' }}>Maks: {gradeMins.AA - 1}</span></div></div>
                    <div style={styles.gradeInputCard}><div style={styles.gradeBadge}>BB</div><div><span style={{ fontSize: '0.8rem', marginRight: '6px' }}>Min:</span><NumberInput min={0} max={100} value={gradeMins.BB} onChange={val => handleGradeMinChange('BB', String(val))} style={styles.gradeInput} /><span style={{ fontSize: '0.8rem', marginLeft: '6px' }}>Maks: {gradeMins.BA - 1}</span></div></div>
                    <div style={styles.gradeInputCard}><div style={styles.gradeBadge}>CB</div><div><span style={{ fontSize: '0.8rem', marginRight: '6px' }}>Min:</span><NumberInput min={0} max={100} value={gradeMins.CB} onChange={val => handleGradeMinChange('CB', String(val))} style={styles.gradeInput} /><span style={{ fontSize: '0.8rem', marginLeft: '6px' }}>Maks: {gradeMins.BB - 1}</span></div></div>
                    <div style={styles.gradeInputCard}><div style={styles.gradeBadge}>CC</div><div><span style={{ fontSize: '0.8rem', marginRight: '6px' }}>Min:</span><NumberInput min={0} max={100} value={gradeMins.CC} onChange={val => handleGradeMinChange('CC', String(val))} style={styles.gradeInput} /><span style={{ fontSize: '0.8rem', marginLeft: '6px' }}>Maks: {gradeMins.CB - 1}</span></div></div>
                    <div style={styles.gradeInputCard}><div style={styles.gradeBadge}>DC</div><div><span style={{ fontSize: '0.8rem', marginRight: '6px' }}>Min:</span><NumberInput min={0} max={100} value={gradeMins.DC} onChange={val => handleGradeMinChange('DC', String(val))} style={styles.gradeInput} /><span style={{ fontSize: '0.8rem', marginLeft: '6px' }}>Maks: {gradeMins.CC - 1}</span></div></div>
                    <div style={styles.gradeInputCard}><div style={styles.gradeBadge}>DD</div><div><span style={{ fontSize: '0.8rem', marginRight: '6px' }}>Min:</span><NumberInput min={0} max={100} value={gradeMins.DD} onChange={val => handleGradeMinChange('DD', String(val))} style={styles.gradeInput} /><span style={{ fontSize: '0.8rem', marginLeft: '6px' }}>Maks: {gradeMins.DC - 1}</span></div></div>
                    <div style={styles.gradeInputCard}><div style={styles.gradeBadge}>FD</div><div><span style={{ fontSize: '0.8rem', marginRight: '6px' }}>Min:</span><NumberInput min={0} max={100} value={gradeMins.FD} onChange={val => handleGradeMinChange('FD', String(val))} style={styles.gradeInput} /><span style={{ fontSize: '0.8rem', marginLeft: '6px' }}>Maks: {gradeMins.DD - 1}</span></div></div>
                    <div style={{ ...styles.gradeInputCard, backgroundColor: '#fef2f2' }}><div style={{ ...styles.gradeBadge, backgroundColor: '#991b1b' }}>FF</div><div><span style={{ fontSize: '0.8rem', marginRight: '6px' }}>Min: 0</span><span style={{ fontSize: '0.8rem', marginLeft: '6px' }}>Maks: {gradeMins.FD - 1}</span></div></div>
                  </div>
                </div>

                <div style={{ marginTop: '1.5rem', textAlign: isMobile ? 'center' : 'right' }}>
                  <button
                    style={styles.primaryBtn}
                    onClick={async () => {
                      const [opticRes, gradeRes] = await Promise.all([
                        authFetch('/Admin/optic-config', {
                          method: 'POST',
                          body: JSON.stringify(opticConfig)
                        }),
                        authFetch('/Admin/grade-config', {
                          method: 'POST',
                          body: JSON.stringify({
                            vizeWeight: Number(vizeWeight) || 40,
                            gradeMins
                          })
                        })
                      ]);
                      if (opticRes.ok && gradeRes.ok) {
                        alert('Optik ve yönetmelik ayarları veritabanına kaydedildi.');
                      } else {
                        alert('Ayarlar kaydedilirken bir hata oluştu.');
                      }
                    }}
                  >
                    Değişiklikleri Kaydet
                  </button>
                </div>
              </div>
            )}

            {!isLoading && activeTab === 'profile' && (
              <div>
                <h2 style={styles.pageTitle}>Profil ve Hesap Bilgileri</h2>
                
                <ProfileSection user={currentUser} />
              </div>
            )}
          </main>
        </div>

        {isUserModalOpen && (
          <div style={styles.modalOverlay}>
            <div style={styles.modalContent}>
              <h3 style={styles.modalTitle}>{editingUserId ? 'Personel Bilgilerini Düzenle' : 'Yeni Personel Tanımla'}</h3>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div style={{ ...styles.formGroup, width: '130px' }}>
                  <label style={styles.label}>Unvan</label>
                  <select value={newUserData.title} onChange={e => setNewUserData({ ...newUserData, title: e.target.value })} style={styles.modalSelect}>
                    <option>Prof. Dr.</option><option>Doç. Dr.</option><option>Dr. Öğr. Üyesi</option><option>Öğr. Gör.</option><option>Yardımcı Öğretim Elemanı</option><option>Uzman</option>
                  </select>
                </div>
                <div style={{ ...styles.formGroup, flex: 1 }}>
                  <label style={styles.label}>Ad Soyad</label>
                  <input type="text" value={newUserData.name} onChange={e => setNewUserData({ ...newUserData, name: e.target.value })} style={styles.modalInput} placeholder="Örn: Ahmet Yılmaz" />
                </div>
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Kurumsal E-posta</label>
                <input type="email" value={newUserData.email} onChange={e => setNewUserData({ ...newUserData, email: e.target.value })} style={styles.modalInput} />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Bölüm</label>
                <select value={newUserData.department} onChange={e => setNewUserData({ ...newUserData, department: e.target.value })} style={styles.modalSelect}>
                  {departments.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Sistem Rolü</label>
                <select value={newUserData.role} onChange={e => setNewUserData({ ...newUserData, role: e.target.value })} style={styles.modalSelect}>
                  <option>Öğretim Üyesi</option><option>Yardımcı Öğretim Elemanı</option><option>Bölüm Başkanı</option><option>Süper Admin</option>
                </select>
              </div>
              <div style={styles.modalFooter}>
                <button onClick={() => setIsUserModalOpen(false)} style={styles.modalCancelBtn}>İptal</button>
                <button onClick={handleSaveUser} style={styles.primaryBtn}>{editingUserId ? 'Değişiklikleri Kaydet' : 'Personeli Kaydet'}</button>
              </div>
            </div>
          </div>
        )}

        {isTermModalOpen && (
          <div style={styles.modalOverlay}>
            <div style={styles.modalContent}>
              <h3 style={styles.modalTitle}>Yeni Akademik Dönem Ekle</h3>
              <div style={styles.formGroup}><label style={styles.label}>Dönem Adı</label><input type="text" value={newTermData.name} onChange={e => setNewTermData({ ...newTermData, name: e.target.value })} style={styles.modalInput} placeholder="Örn: 2026-2027 Bahar Yarıyılı" /></div>
              <div style={styles.formGroup}><label style={styles.label}>Başlangıç Tarihi</label><input type="date" value={newTermData.startDate} onChange={e => setNewTermData({ ...newTermData, startDate: e.target.value })} style={styles.modalInput} /></div>
              <div style={styles.formGroup}><label style={styles.label}>Bitiş Tarihi</label><input type="date" value={newTermData.endDate} onChange={e => setNewTermData({ ...newTermData, endDate: e.target.value })} style={styles.modalInput} /></div>
              <div style={styles.formGroup}><label style={styles.label}>Son Not Giriş Tarihi</label><input type="date" value={newTermData.gradeDeadline} onChange={e => setNewTermData({ ...newTermData, gradeDeadline: e.target.value })} style={styles.modalInput} /></div>
              <div style={styles.modalFooter}>
                <button onClick={() => setIsTermModalOpen(false)} style={styles.modalCancelBtn}>İptal</button>
                <button onClick={handleSaveNewTerm} style={styles.primaryBtn}>Dönemi Ekle</button>
              </div>
            </div>
          </div>
        )}

        {isAnnouncementModalOpen && (
          <div style={styles.modalOverlay}>
            <div style={styles.modalContent}>
              <h3 style={styles.modalTitle}>Kurumsal Duyuru Gönder</h3>
              <div style={styles.formGroup}>
                <label style={styles.label}>Hedef Bölüm</label>
                <select value={newAnnouncementData.targetDepartment} onChange={e => setNewAnnouncementData({ ...newAnnouncementData, targetDepartment: e.target.value })} style={styles.modalSelect}>
                  <option value="Tüm Bölümler">Tüm Bölümler</option>
                  {departments.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Hedef Grup</label>
                <select value={newAnnouncementData.targetGroup} onChange={e => setNewAnnouncementData({ ...newAnnouncementData, targetGroup: e.target.value })} style={styles.modalSelect}>
                  <option>Tüm Akademisyenler</option><option>Bölüm Başkanları</option><option>Yardımcı Öğretim Elemanları</option>
                </select>
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Mesaj</label>
                <textarea value={newAnnouncementData.message} onChange={e => setNewAnnouncementData({ ...newAnnouncementData, message: e.target.value })} style={{ ...styles.modalInput, height: '100px', resize: 'vertical' }} />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Ek Belge veya Görsel (İsteğe Bağlı)</label>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
                  onChange={e => setAnnouncementFile(e.target.files?.[0] || null)}
                  style={{ fontSize: '0.84rem', color: '#334155', padding: '0.45rem', border: '1px solid #cbd5e1', borderRadius: '4px', backgroundColor: '#f8fafc' }}
                />
              </div>
              <div style={styles.modalFooter}>
                <button onClick={() => setIsAnnouncementModalOpen(false)} style={styles.modalCancelBtn}>İptal</button>
                <button onClick={handleSendAnnouncement} disabled={isUploadingAnn} style={styles.primaryBtn}>
                  {isUploadingAnn ? 'Gönderiliyor...' : 'Gönder'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

const styles: { [key: string]: React.CSSProperties } = {
  pageLayout: { minHeight: '100vh', backgroundColor: '#f3f5f8', fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif', display: 'flex', flexDirection: 'column', color: '#0f172a' },
  header: { height: '58px', backgroundColor: '#0b1f3a', borderBottom: '2px solid #c8962e', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 1.75rem' },
  headerMobile: { padding: '0 1rem' },
  headerLeft: { display: 'flex', alignItems: 'center', gap: '14px', cursor: 'pointer' },
  headerLogo: { width: '38px', height: '38px', objectFit: 'contain', borderRadius: '50%', backgroundColor: '#ffffff', padding: '3px' },
  headerTitleBox: { display: 'flex', flexDirection: 'column' },
  headerSystemTitle: { fontSize: '1.05rem', fontWeight: 700, color: '#ffffff', margin: 0 },
  headerUniversityTitle: { fontSize: '0.74rem', color: '#c8962e', fontWeight: 600 },
  headerRight: { display: 'flex', alignItems: 'center', gap: '0.9rem' },
  profileHeaderBtn: { display: 'flex', alignItems: 'center', gap: '10px', backgroundColor: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)', borderRadius: '6px', padding: '0.35rem 0.75rem', cursor: 'pointer' },
  profileHeaderBtnActive: { display: 'flex', alignItems: 'center', gap: '10px', backgroundColor: 'rgba(229,168,35,0.2)', border: '1px solid #c8962e', borderRadius: '6px', padding: '0.35rem 0.75rem', cursor: 'pointer' },
  avatarBadge: { width: '30px', height: '30px', borderRadius: '4px', backgroundColor: '#c8962e', color: '#0b1f3a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.78rem' },
  backButton: { backgroundColor: 'transparent', color: '#ffffff', border: '1px solid rgba(255,255,255,0.35)', padding: '0.45rem 0.9rem', borderRadius: '4px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' },
  adminBody: { display: 'flex', flex: 1 },
  adminBodyMobile: { flexDirection: 'column' },
  sidebar: { width: '232px', backgroundColor: '#ffffff', borderRight: '1px solid #dbe2ea', padding: '1.25rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '3px' },
  sidebarMobile: { width: '100%', flexDirection: 'row', padding: '0.75rem', overflowX: 'auto', borderRight: 'none', borderBottom: '1px solid #dbe2ea', gap: '6px' },
  sidebarSectionTitle: { fontSize: '0.67rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.08em', marginBottom: '0.6rem', paddingLeft: '0.75rem' },
  sidebarBtn: { display: 'flex', alignItems: 'center', gap: '10px', textAlign: 'left', padding: '0.65rem 0.85rem', borderRadius: '6px', border: 'none', borderLeft: '3px solid transparent', backgroundColor: 'transparent', color: '#475569', fontSize: '0.84rem', fontWeight: 500, cursor: 'pointer' },
  sidebarBtnMobile: { display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap', padding: '0.5rem 0.85rem', borderRadius: '5px', border: 'none', backgroundColor: '#f1f5f9', color: '#334155', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' },
  sidebarBtnActive: { display: 'flex', alignItems: 'center', gap: '10px', textAlign: 'left', padding: '0.65rem 0.85rem', borderRadius: '6px', border: 'none', borderLeft: '3px solid #c8962e', backgroundColor: '#eef2f6', color: '#0b1f3a', fontSize: '0.84rem', fontWeight: 700, cursor: 'pointer' },
  sidebarBtnMobileActive: { display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap', padding: '0.5rem 0.85rem', borderRadius: '5px', border: 'none', backgroundColor: '#0b1f3a', color: '#ffffff', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' },
  contentArea: { flex: 1, padding: '2rem 2.5rem', overflowY: 'auto' },
  contentAreaMobile: { padding: '1rem' },
  breadcrumb: { display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.82rem', color: '#64748b', marginBottom: '1.1rem' },
  crumbLink: { cursor: 'pointer', textDecoration: 'underline', color: '#0b1f3a' },
  pageTitle: { fontSize: '1.35rem', fontWeight: 700, color: '#0b1b32', margin: '0 0 1.25rem 0' },
  pageSubTitle: { fontSize: '0.84rem', color: '#64748b', margin: '0.35rem 0 1.6rem 0' },
  treeRootCard: { backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #cbd5e1', overflow: 'hidden' },
  treeRootHeader: { display: 'flex', alignItems: 'center', gap: '12px', padding: '1.1rem 1.4rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', flexWrap: 'wrap' },
  treeBranchContainer: { padding: '1.2rem 1.4rem 1.4rem 2.2rem', borderLeft: '2px solid #cbd5e1', marginLeft: '2.2rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' },
  treeBranchRow: { position: 'relative', display: 'flex', alignItems: 'center' },
  treeConnector: { width: '24px', height: '2px', backgroundColor: '#cbd5e1', marginLeft: '-2.2rem', marginRight: '0.75rem', flexShrink: 0 },
  treeNodeCard: { flex: 1, backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderLeft: '4px solid #0b1f3a', borderRadius: '6px', padding: '1rem 1.2rem', cursor: 'pointer' },
  kpiGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '1.2rem', marginBottom: '1.6rem' },
  kpiGridMobile: { gridTemplateColumns: '1fr', gap: '0.85rem' },
  kpiCard: { backgroundColor: '#ffffff', padding: '1.1rem 1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0', borderTop: '3px solid #0b1b32', boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)', display: 'flex', flexDirection: 'column', gap: '4px' },
  kpiLabel: { fontSize: '0.68rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.5px' },
  kpiValue: { fontSize: '1.7rem', fontWeight: 700, color: '#0b1f3a' },
  adminCard: { backgroundColor: '#ffffff', borderRadius: '12px', padding: '1.5rem 1.65rem', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' },
  adminCardMobile: { padding: '1rem', overflowX: 'auto' },
  cardTitle: { fontSize: '0.98rem', fontWeight: 700, color: '#0b1f3a', margin: '0 0 1.1rem 0', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.7rem' },
  reportCourseCard: { backgroundColor: '#ffffff', borderRadius: '6px', padding: '1.3rem', border: '1px solid #e2e8f0', borderTop: '3px solid #0b1f3a', cursor: 'pointer' },
  codeBadge: { backgroundColor: '#0b1f3a', color: '#c8962e', padding: '3px 9px', borderRadius: '4px', fontSize: '0.74rem', fontWeight: 700 },
  filterBar: { display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '1.1rem' },
  filterBtn: { padding: '0.4rem 0.85rem', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: '#334155', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' },
  filterBtnActive: { padding: '0.4rem 0.85rem', borderRadius: '4px', border: '1px solid #0b1f3a', backgroundColor: '#0b1f3a', color: '#c8962e', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' },
  deptBadge: { backgroundColor: '#f1f5f9', color: '#0b1f3a', padding: '0.22rem 0.55rem', borderRadius: '4px', fontSize: '0.74rem', fontWeight: 600, border: '1px solid #cbd5e1' },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { textAlign: 'left', padding: '0.85rem', backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0', fontSize: '0.78rem', color: '#475569', fontWeight: 700 },
  td: { padding: '0.85rem', borderBottom: '1px solid #f1f5f9', fontSize: '0.84rem', color: '#0f172a' },
  primaryBtn: { backgroundColor: '#0b1f3a', color: '#ffffff', border: 'none', padding: '0.62rem 1.25rem', borderRadius: '5px', fontWeight: 600, fontSize: '0.84rem', cursor: 'pointer' },
  goldBtn: { backgroundColor: '#c8962e', color: '#0b1f3a', border: 'none', padding: '0.62rem 1.25rem', borderRadius: '5px', fontWeight: 700, fontSize: '0.84rem', cursor: 'pointer' },
  secondaryBtn: { backgroundColor: '#ffffff', color: '#0b1f3a', border: '1px solid #cbd5e1', padding: '0.62rem 1.25rem', borderRadius: '5px', fontWeight: 600, fontSize: '0.84rem', cursor: 'pointer' },
  smallOutlineBtn: { border: '1px solid #cbd5e1', backgroundColor: '#ffffff', borderRadius: '4px', padding: '0.35rem 0.7rem', fontSize: '0.74rem', fontWeight: 600, color: '#334155', cursor: 'pointer' },
  smallDangerBtn: { border: '1px solid #fca5a5', backgroundColor: '#fef2f2', borderRadius: '4px', padding: '0.35rem 0.7rem', fontSize: '0.74rem', fontWeight: 600, color: '#991b1b', cursor: 'pointer' },
  roleBadge: { backgroundColor: '#f1f5f9', color: '#334155', padding: '0.25rem 0.55rem', borderRadius: '4px', fontSize: '0.74rem', fontWeight: 700, border: '1px solid #cbd5e1' },
  statusSuccessBadge: { backgroundColor: '#f0fdf4', color: '#15803d', padding: '0.25rem 0.55rem', borderRadius: '4px', fontSize: '0.74rem', fontWeight: 700, border: '1px solid #bbf7d0' },
  statusDangerBadge: { backgroundColor: '#fef2f2', color: '#991b1b', padding: '0.25rem 0.55rem', borderRadius: '4px', fontSize: '0.74rem', fontWeight: 700, border: '1px solid #fca5a5' },
  gradeGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.9rem', marginTop: '0.9rem' },
  gradeInputCard: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: '#ffffff' },
  gradeBadge: { padding: '0.25rem 0.55rem', backgroundColor: '#0b1f3a', color: '#ffffff', fontWeight: 700, fontSize: '0.78rem', borderRadius: '4px' },
  gradeInput: { width: '50px', padding: '0.3rem', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '0.84rem', textAlign: 'center', fontWeight: 600, color: '#0b1f3a' },
  twoColumnGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' },
  twoColumnGridMobile: { gridTemplateColumns: '1fr' },
  inputNumber: { width: '120px', padding: '0.55rem', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.88rem', color: '#0f172a' },
  opticInputGroup: { display: 'flex', flexDirection: 'column', gap: '4px', flex: '1 1 180px', backgroundColor: '#f8fafc', padding: '10px', borderRadius: '6px', border: '1px solid #e2e8f0' },
  opticIndexRow: { display: 'flex', alignItems: 'center', gap: '6px' },
  indexText: { fontSize: '0.74rem', fontWeight: 600, color: '#64748b' },
  smallLabel: { fontSize: '0.78rem', fontWeight: 700, color: '#0b1f3a' },
  smallInput: { width: '54px', padding: '0.35rem', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '0.84rem' },
  lengthBadge: { fontSize: '0.74rem', fontWeight: 700, color: '#0369a1', marginTop: '4px' },
  previewBlock: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: '10px' },
  previewText: { padding: '0.75rem 0.2rem', fontFamily: 'monospace', whiteSpace: 'pre', fontSize: '0.95rem', fontWeight: 700, letterSpacing: '1px', borderRight: '1px solid #ffffff' },
  previewLabel: { fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textAlign: 'center', marginTop: '4px' },
  searchContainer: { marginBottom: '1rem', display: 'flex', width: '100%' },
  searchInput: { padding: '0.65rem 0.9rem', borderRadius: '5px', border: '1px solid #cbd5e1', fontSize: '0.84rem', outline: 'none', backgroundColor: '#ffffff', width: '100%', boxSizing: 'border-box' },
  modalOverlay: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(6, 19, 37, 0.55)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
  modalContent: { backgroundColor: '#ffffff', width: '100%', maxWidth: '480px', borderRadius: '6px', padding: '1.75rem', border: '1px solid #e2e8f0', boxSizing: 'border-box', maxHeight: '90vh', overflowY: 'auto' },
  modalTitle: { fontSize: '1.1rem', fontWeight: 700, color: '#0b1f3a', margin: '0 0 1.1rem 0' },
  formGroup: { marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' },
  label: { fontSize: '0.82rem', fontWeight: 700, color: '#0b1f3a' },
  modalInput: { width: '100%', padding: '0.65rem 0.85rem', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.86rem', boxSizing: 'border-box' },
  modalSelect: { width: '100%', padding: '0.65rem 0.85rem', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.86rem', backgroundColor: '#ffffff', boxSizing: 'border-box' },
  modalFooter: { display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid #f1f5f9' },
  modalCancelBtn: { backgroundColor: 'transparent', color: '#475569', border: '1px solid #cbd5e1', padding: '0.65rem 1.25rem', borderRadius: '5px', fontWeight: 600, fontSize: '0.84rem', cursor: 'pointer' },
  deptGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.2rem' },
  deptCard: { backgroundColor: '#ffffff', borderRadius: '12px', padding: '1.4rem', border: '1px solid #e2e8f0', borderTop: '3px solid #0b1b32', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)', cursor: 'pointer', display: 'flex', flexDirection: 'column' },
  deptCardStats: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', backgroundColor: '#f8fafc', padding: '0.65rem', borderRadius: '6px', border: '1px solid #e2e8f0' },
  deptStatBox: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' },
  backNavBtn: { backgroundColor: '#ffffff', color: '#0b1f3a', border: '1px solid #cbd5e1', padding: '0.45rem 0.9rem', borderRadius: '5px', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' },
  subTabBar: { display: 'flex', gap: '8px', marginBottom: '1.4rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.85rem', flexWrap: 'wrap' },
  subTabBtn: { backgroundColor: '#ffffff', color: '#334155', border: '1px solid #cbd5e1', padding: '0.55rem 1.1rem', borderRadius: '5px', fontWeight: 600, fontSize: '0.84rem', cursor: 'pointer' },
  subTabBtnActive: { backgroundColor: '#0b1f3a', color: '#ffffff', border: '1px solid #0b1f3a', padding: '0.55rem 1.1rem', borderRadius: '5px', fontWeight: 700, fontSize: '0.84rem', cursor: 'pointer' },
  avatarImg: { width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover', border: '1px solid #cbd5e1', flexShrink: 0 },
  avatarCircle: { width: '36px', height: '36px', borderRadius: '50%', backgroundColor: '#0b1f3a', color: '#c8962e', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.82rem', flexShrink: 0 }
};