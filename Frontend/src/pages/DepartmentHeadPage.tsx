import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import selcukLogo from '../assets/selcukLogo.png';
import { authFetch, BASE_URL } from '../utils/authFetch';
import { ProfileSection } from '../components/ProfileSection';
import AuditLogPanel from '../components/AuditLogPanel';
import {
  IconChart,
  IconBook,
  IconUsers,
  IconKey,
  IconMegaphone
} from '../components/SidebarIcons';

type DeptTab = 'overview' | 'courses' | 'staff' | 'password_requests' | 'announcements' | 'logs' | 'profile';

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

interface PasswordRequest {
  id: string;
  userId: number;
  userName: string;
  email: string;
  department: string;
  status: string;
  createdAt: string;
  processedBy?: string;
}

interface User {
  id: number;
  name: string;
  email: string;
  title: string;
  department: string;
  role: string;
  status: string;
  photoUrl?: string;
}

interface Course {
  id: number;
  code: string;
  name: string;
  ects: number;
  instructor: string;
  department: string;
  section?: string;
  semester?: string;
  status: string;
  source?: string;
  createdByEmail?: string;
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
  id?: string;
  examType: string;
  format: 'optic' | 'classical';
  grades: FinalGrade[];
  answerKeys: { A: string; B: string; C: string; D: string };
  classicalMaxPoints: number[];
  outcomes: LearningOutcome[];
  reportStatus?: string;
  revisionNote?: string;
}

const normalizeTr = (val?: string) => (val || '').trim().toLocaleLowerCase('tr-TR');
const normalizeCode = (val?: string) => (val || '').replace(/\s+/g, '').toUpperCase();

const IconLogSmall = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
  </svg>
);

export const DepartmentHeadPage: React.FC = () => {
  const navigate = useNavigate();
  const [isMobile, setIsMobile] = useState(false);
  const [activeTab, setActiveTab] = useState<DeptTab>('overview');
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  const [deptUsers, setDeptUsers] = useState<User[]>([]);
  const [deptCourses, setDeptCourses] = useState<Course[]>([]);
  const [examSessions, setExamSessions] = useState<Record<string, Record<string, SavedExamData>>>({});
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [passwordRequests, setPasswordRequests] = useState<PasswordRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const [courseSearch, setCourseSearch] = useState('');
  const [selectedSemester, setSelectedSemester] = useState<string>('ALL');
  const [isSyncingBologna, setIsSyncingBologna] = useState(false);
  const [isSyncingStaff, setIsSyncingStaff] = useState(false);

  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [selectedExamType, setSelectedExamType] = useState<string>('');
  const [assignedInstructorInput, setAssignedInstructorInput] = useState<string>('');
  const [isSavingAssign, setIsSavingAssign] = useState(false);

  const [isCourseModalOpen, setIsCourseModalOpen] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState<number | null>(null);
  const [courseForm, setCourseForm] = useState({ code: '', name: '', ects: '5', instructor: '' });

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    handleResize();
    window.addEventListener('resize', handleResize);

    const userStr = localStorage.getItem('currentUser');
    if (userStr) {
      const user: User = JSON.parse(userStr);
      if (user.role !== 'Bölüm Başkanı') {
        alert('Bu panele sadece Bölüm Başkanı giriş yapabilir.');
        navigate('/dashboard');
        return;
      }
      setCurrentUser(user);
      fetchDepartmentData(user);
    } else {
      navigate('/login');
    }
    return () => window.removeEventListener('resize', handleResize);
  }, [navigate]);

  const handleReviewReport = async (courseCode: string, examType: string, status: 'Onaylandı' | 'Revizyon İstendi') => {
    const courseKey = Object.keys(examSessions).find(k => normalizeCode(k) === normalizeCode(courseCode)) || courseCode;
    const target = examSessions[courseKey]?.[examType];
    if (!target) return;

    let revisionNote = '';
    if (status === 'Revizyon İstendi') {
      const note = window.prompt('Öğretim elemanına iletilecek revizyon notunu giriniz:');
      if (note === null) return;
      revisionNote = note.trim();
    }

    try {
      let ok = false;
      if (target.id) {
        const res = await authFetch(`/Grades/exam-sessions/${target.id}/review`, {
          method: 'POST',
          body: JSON.stringify({ status, revisionNote })
        });
        ok = res.ok;
      }

      const updatedSessions: Record<string, Record<string, SavedExamData>> = {
        ...examSessions,
        [courseKey]: {
          ...(examSessions[courseKey] || {}),
          [examType]: {
            ...target,
            reportStatus: status,
            revisionNote: status === 'Revizyon İstendi' ? revisionNote : undefined
          }
        }
      };

      if (!ok) {
        const res = await authFetch('/Grades/exam-sessions', {
          method: 'POST',
          body: JSON.stringify(updatedSessions)
        });
        ok = res.ok;
      }

      if (ok) {
        setExamSessions(updatedSessions);
        alert(`Rapor '${status}' olarak güncellendi.`);
      } else {
        alert('Rapor güncellenirken bir hata oluştu.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    }
  };

  const fetchDepartmentData = async (user: User) => {
    setLoading(true);
    try {
      const [usersRes, coursesRes, sessionsRes, annRes, pwdRes] = await Promise.all([
        authFetch('/Admin/users'),
        authFetch('/Admin/courses'),
        authFetch('/Grades/exam-sessions'),
        authFetch('/Admin/announcements'),
        authFetch('/Auth/password-requests')
      ]);

      const deptNorm = normalizeTr(user.department);

      if (usersRes.ok) {
        const allUsers: User[] = await usersRes.json();
        setDeptUsers(deptNorm ? allUsers.filter(u => normalizeTr(u.department) === deptNorm) : allUsers);
      }

      if (coursesRes.ok) {
        const allCourses: Course[] = await coursesRes.json();
        const filtered = deptNorm ? allCourses.filter(c => normalizeTr(c.department) === deptNorm) : allCourses;
        setDeptCourses(filtered);

        if (selectedCourse) {
          const refreshed = filtered.find(c => c.id === selectedCourse.id) || null;
          setSelectedCourse(refreshed);
          if (refreshed) {
            setAssignedInstructorInput(refreshed.instructor === 'Atanmadı' ? '' : refreshed.instructor || '');
          }
        }
      }

      if (sessionsRes.ok) setExamSessions(await sessionsRes.json());
      if (annRes.ok) setAnnouncements(await annRes.json());
      if (pwdRes.ok) setPasswordRequests(await pwdRes.json());
    } catch (err) {
      console.error('Bölüm verileri alınamadı:', err);
    } finally {
      setLoading(false);
    }
  };

  const getExamsForCourse = (courseCode: string): Record<string, SavedExamData> => {
    const raw =
      examSessions[courseCode] ||
      (() => {
        const target = normalizeCode(courseCode);
        const matchedKey = Object.keys(examSessions).find(k => normalizeCode(k) === target);
        return matchedKey ? examSessions[matchedKey] : {};
      })();

    // Taslak durumundaki raporlar Bölüm Başkanına gösterilmez
    const visible: Record<string, SavedExamData> = {};
    Object.entries(raw).forEach(([k, v]) => {
      if (v.reportStatus !== 'Taslak') {
        visible[k] = v;
      }
    });
    return visible;
  };

  const openCourseDetail = (course: Course) => {
    setSelectedCourse(course);
    setAssignedInstructorInput(course.instructor === 'Atanmadı' ? '' : course.instructor || '');
    const exams = getExamsForCourse(course.code);
    setSelectedExamType(Object.keys(exams)[0] || '');
  };

  const handleSyncBolognaDirect = async () => {
    if (!currentUser) return;
    setIsSyncingBologna(true);
    try {
      const res = await authFetch('/Admin/courses/sync-bologna', {
        method: 'POST',
        body: JSON.stringify({ department: currentUser.department })
      });
      const data = await res.json();
      if (res.ok) {
        alert(data.message || 'Bologna dersleri senkronize edildi.');
        fetchDepartmentData(currentUser);
      } else {
        alert(data.message || 'Bologna dersleri çekilemedi.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    } finally {
      setIsSyncingBologna(false);
    }
  };

  const handleSyncStaffFromSelcuk = async () => {
    if (!currentUser) return;
    setIsSyncingStaff(true);
    try {
      const res = await authFetch('/Admin/users/sync-selcuk', {
        method: 'POST',
        body: JSON.stringify({ department: currentUser.department })
      });
      const data = await res.json();
      if (res.ok) {
        alert(data.message || 'Personel listesi güncellendi.');
        fetchDepartmentData(currentUser);
      } else {
        alert(data.message || 'Personel verileri çekilemedi.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    } finally {
      setIsSyncingStaff(false);
    }
  };

  const openNewCourseModal = () => {
    setEditingCourseId(null);
    setCourseForm({ code: '', name: '', ects: '5', instructor: '' });
    setIsCourseModalOpen(true);
  };

  const openEditCourseModal = (course: Course) => {
    setEditingCourseId(course.id);
    setCourseForm({
      code: course.code,
      name: course.name,
      ects: String(course.ects),
      instructor: course.instructor === 'Atanmadı' ? '' : course.instructor || ''
    });
    setIsCourseModalOpen(true);
  };

  const handleSaveCourse = async () => {
    if (!currentUser || !courseForm.code.trim() || !courseForm.name.trim()) {
      alert('Lütfen ders kodu ve ders adını giriniz.');
      return;
    }

    const payload = {
      code: courseForm.code.trim().toUpperCase(),
      name: courseForm.name.trim(),
      ects: Number(courseForm.ects) || 5,
      department: currentUser.department,
      instructor: courseForm.instructor || 'Atanmadı',
      status: 'Aktif'
    };

    try {
      const endpoint = editingCourseId ? `/Admin/courses/${editingCourseId}` : '/Admin/courses';
      const method = editingCourseId ? 'PUT' : 'POST';
      const res = await authFetch(endpoint, { method, body: JSON.stringify(payload) });

      if (res.ok) {
        setIsCourseModalOpen(false);
        fetchDepartmentData(currentUser);
      } else {
        const err = await res.json().catch(() => ({}));
        alert(err.message || 'Ders kaydedilirken hata oluştu.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    }
  };

  const handleDeleteCourse = async (course: Course) => {
    if (!currentUser) return;
    if (!window.confirm(`${course.code} - ${course.name} dersini silmek istediğinize emin misiniz?`)) return;
    try {
      const res = await authFetch(`/Admin/courses/${course.id}`, { method: 'DELETE' });
      if (res.ok) {
        setSelectedCourse(null);
        fetchDepartmentData(currentUser);
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    }
  };

  const handleAssignInstructorInDetail = async () => {
    if (!selectedCourse || !assignedInstructorInput.trim()) {
      alert('Lütfen bir öğretim elemanı seçiniz.');
      return;
    }

    setIsSavingAssign(true);
    try {
      const res = await authFetch(`/Admin/courses/${selectedCourse.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          code: selectedCourse.code,
          name: selectedCourse.name,
          ects: selectedCourse.ects,
          department: selectedCourse.department,
          instructor: assignedInstructorInput.trim(),
          status: selectedCourse.status
        })
      });

      if (res.ok) {
        const updatedCourse = { ...selectedCourse, instructor: assignedInstructorInput.trim() };
        setSelectedCourse(updatedCourse);
        setDeptCourses(prev => prev.map(c => (c.id === selectedCourse.id ? updatedCourse : c)));
        alert(`${selectedCourse.code} dersinin sorumlusu "${assignedInstructorInput.trim()}" olarak güncellendi.`);
      } else {
        alert('Atama güncellenemedi.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    } finally {
      setIsSavingAssign(false);
    }
  };

  const handleApprovePasswordReset = async (req: PasswordRequest) => {
    if (!window.confirm(`${req.userName} (${req.email}) için yeni şifre otomatik oluşturulup e-posta ile gönderilecek. Onaylıyor musunuz?`)) return;
    try {
      const res = await authFetch(`/Auth/password-requests/${req.id}/approve`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        alert(data.message);
        const updatedRes = await authFetch('/Auth/password-requests');
        if (updatedRes.ok) setPasswordRequests(await updatedRes.json());
      } else {
        alert(data.message || 'Talep onaylanamadı.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    }
  };

  const handleResetStaffPassword = async (user: User) => {
    if (!window.confirm(`${user.title} ${user.name} kullanıcısının şifresi sıfırlanacak. Onaylıyor musunuz?`)) return;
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

  const handleExportCourseExamExcel = (course: Course, examType: string, data: SavedExamData) => {
    const wb = XLSX.utils.book_new();
    const scores = data.grades.map(g => g.finalScore).sort((a, b) => a - b);
    const count = scores.length;
    const avg = count > 0 ? Number((scores.reduce((a, b) => a + b, 0) / count).toFixed(1)) : 0;
    const passRate = count > 0 ? ((scores.filter(s => s >= 50).length / count) * 100).toFixed(1) : '0';

    const summaryAoA = [
      ['T.C. SELÇUK ÜNİVERSİTESİ — TEKNOLOJİ FAKÜLTESİ'],
      ['BÖLÜM BAŞKANLIĞI SINAV BAŞARI RAPORU'],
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
    XLSX.writeFile(wb, `${course.code}_${examType}_Detay_Raporu.xlsx`);
  };

  const handleLogout = () => {
    localStorage.removeItem('authToken');
    localStorage.removeItem('currentUser');
    navigate('/login');
  };

  const deptExamRows = deptCourses.flatMap(course => {
    const examsForCourse = getExamsForCourse(course.code);
    return Object.entries(examsForCourse).map(([examType, data]) => {
      const scores = (data.grades || []).map(g => g.finalScore);
      const count = scores.length;
      const avg = count > 0 ? scores.reduce((a, b) => a + b, 0) / count : 0;
      const passRate = count > 0 ? (scores.filter(s => s >= 50).length / count) * 100 : 0;

      return {
        course,
        courseCode: course.code,
        courseName: course.name,
        instructor: course.instructor,
        examType,
        reportStatus: data.reportStatus || 'Gönderildi',
        studentCount: count,
        average: Number(avg.toFixed(1)),
        passRate: Number(passRate.toFixed(1))
      };
    });
  });

  const totalExamsCount = deptExamRows.length;
  const deptOverallAvg =
    totalExamsCount > 0
      ? (deptExamRows.reduce((acc, r) => acc + r.average, 0) / totalExamsCount).toFixed(1)
      : '-';
  const deptOverallPass =
    totalExamsCount > 0
      ? (deptExamRows.reduce((acc, r) => acc + r.passRate, 0) / totalExamsCount).toFixed(1)
      : '-';

  if (!currentUser) return null;

  const visibleAnnouncements = announcements.filter(a => {
    const targetDept = a.targetDepartment || 'Tüm Bölümler';
    const deptMatch = targetDept === 'Tüm Bölümler' || normalizeTr(targetDept) === normalizeTr(currentUser.department);
    const groupMatch = a.targetGroup === 'Tüm Akademisyenler' || a.targetGroup === 'Bölüm Başkanları';
    return deptMatch && groupMatch;
  });

  const pendingPasswordCount = passwordRequests.filter(r => r.status === 'Bekliyor').length;

  const visibleStaff = deptUsers.filter(u => {
    const role = normalizeTr(u.role);
    return role !== 'bölüm başkanı' && role !== 'süper admin' && u.email?.toLowerCase() !== currentUser.email?.toLowerCase();
  });

  const instructorsList = deptUsers.filter(u => normalizeTr(u.role) !== 'süper admin');

  const getCourseClassAndTerm = (c: Course): { classGroup: string; term: 'GÜZ DÖNEMİ' | 'BAHAR DÖNEMİ' | 'DİĞER' } => {
    const clean = (c.code || '').replace(/\s+/g, '');
    // Selçuk Bologna 7+ haneli sayısal kod: örn 3301151 -> 5. hane (index 4) yarıyıl (1..8)
    if (/^\d{6,}$/.test(clean)) {
      const semNum = parseInt(clean[4], 10);
      if (semNum >= 1 && semNum <= 8) {
        const year = Math.ceil(semNum / 2);
        const term = semNum % 2 === 1 ? 'GÜZ DÖNEMİ' : 'BAHAR DÖNEMİ';
        return { classGroup: `${year}. SINIF`, term };
      }
    }
    // Manuel eklenen BM201, SEC401 gibi kodlar için
    const m = clean.match(/(\d)/);
    if (m && ['1', '2', '3', '4'].includes(m[1])) {
      return { classGroup: `${m[1]}. SINIF`, term: 'GÜZ DÖNEMİ' };
    }
    return { classGroup: 'DİĞER / SEÇMELİ DERSLER', term: 'DİĞER' };
  };

  const classOrder = ['1. SINIF', '2. SINIF', '3. SINIF', '4. SINIF', 'DİĞER / SEÇMELİ DERSLER'];
  const termOrder: Array<'GÜZ DÖNEMİ' | 'BAHAR DÖNEMİ' | 'DİĞER'> = ['GÜZ DÖNEMİ', 'BAHAR DÖNEMİ', 'DİĞER'];

  const semesterOptions = Array.from(new Set(deptCourses.map(c => getCourseClassAndTerm(c).classGroup))).sort(
    (a, b) => classOrder.indexOf(a) - classOrder.indexOf(b)
  );

  const filteredCourses = deptCourses.filter(c => {
    const { classGroup } = getCourseClassAndTerm(c);
    const matchSem = selectedSemester === 'ALL' || classGroup === selectedSemester;
    const q = courseSearch.toLowerCase();
    const matchText =
      !q ||
      c.code.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      (c.instructor || '').toLowerCase().includes(q);
    return matchSem && matchText;
  });

  const groupedByClass = filteredCourses.reduce<Record<string, Record<string, Course[]>>>((acc, course) => {
    const { classGroup, term } = getCourseClassAndTerm(course);
    if (!acc[classGroup]) acc[classGroup] = {};
    if (!acc[classGroup][term]) acc[classGroup][term] = [];
    acc[classGroup][term].push(course);
    return acc;
  }, {});

  const sortedClassKeys = Object.keys(groupedByClass).sort(
    (a, b) => classOrder.indexOf(a) - classOrder.indexOf(b)
  );

  const navItemStyle = (tab: DeptTab) =>
    activeTab === tab
      ? isMobile ? styles.sidebarBtnMobileActive : styles.sidebarBtnActive
      : isMobile ? styles.sidebarBtnMobile : styles.sidebarBtn;

  const findInstructorUser = (instructorName?: string) => {
    if (!instructorName || instructorName === 'Atanmadı') return null;
    const norm = normalizeTr(instructorName);
    return instructorsList.find(u => normalizeTr(`${u.title} ${u.name}`) === norm || normalizeTr(u.name) === norm) || null;
  };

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
            <div className="su-sidebar-brand" onClick={() => { setActiveTab('overview'); setSelectedCourse(null); }}>
              <img src={selcukLogo} alt="Selçuk Üniversitesi" className="su-sidebar-logo" />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.94rem', fontWeight: 700, color: '#ffffff', lineHeight: 1.2 }}>Sınav Analiz Sistemi</div>
                <div style={{ fontSize: '0.7rem', color: '#d4a024', fontWeight: 600, marginTop: '2px' }}>Bölüm Başkanlığı</div>
              </div>
            </div>

            <nav className="su-sidebar-nav">
              <div className="su-sidebar-section">Bölüm Yönetimi</div>
              <button onClick={() => { setActiveTab('overview'); setSelectedCourse(null); }} className={`su-nav-btn ${activeTab === 'overview' ? 'active' : ''}`}>
                <IconChart /><span>Genel Bakış</span>
              </button>
              <button onClick={() => { setActiveTab('courses'); setSelectedCourse(null); }} className={`su-nav-btn ${activeTab === 'courses' ? 'active' : ''}`}>
                <IconBook /><span>Dersler ve Raporlar</span>
              </button>
              <button onClick={() => { setActiveTab('staff'); setSelectedCourse(null); }} className={`su-nav-btn ${activeTab === 'staff' ? 'active' : ''}`}>
                <IconUsers /><span>Bölüm Personeli</span>
              </button>
              <button onClick={() => { setActiveTab('password_requests'); setSelectedCourse(null); }} className={`su-nav-btn ${activeTab === 'password_requests' ? 'active' : ''}`}>
                <IconKey />
                <span style={{ flex: 1 }}>Şifre Talepleri</span>
                {pendingPasswordCount > 0 && (
                  <span style={{ background: 'rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: '0.7rem', fontWeight: 700, padding: '1px 7px', borderRadius: '999px' }}>
                    {pendingPasswordCount}
                  </span>
                )}
              </button>
              <button onClick={() => { setActiveTab('announcements'); setSelectedCourse(null); }} className={`su-nav-btn ${activeTab === 'announcements' ? 'active' : ''}`}>
                <IconMegaphone />
                <span style={{ flex: 1 }}>Duyurular</span>
                {visibleAnnouncements.length > 0 && (
                  <span style={{ background: 'rgba(212,160,36,0.22)', color: '#fbbf24', fontSize: '0.7rem', fontWeight: 700, padding: '1px 7px', borderRadius: '999px' }}>
                    {visibleAnnouncements.length}
                  </span>
                )}
              </button>
              <button onClick={() => { setActiveTab('logs'); setSelectedCourse(null); }} className={`su-nav-btn ${activeTab === 'logs' ? 'active' : ''}`}>
                <IconLogSmall /><span>Bölüm Logları</span>
              </button>
            </nav>

            <div className="su-sidebar-footer">
              <button
                onClick={() => { setActiveTab('profile'); setSelectedCourse(null); }}
                className={`su-user-card ${activeTab === 'profile' ? 'active' : ''}`}
              >
                {currentUser.photoUrl ? (
                  <img
                    src={currentUser.photoUrl}
                    alt={currentUser.name}
                    onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                    style={{ width: '32px', height: '32px', borderRadius: '6px', objectFit: 'cover', border: '1px solid rgba(255,255,255,0.2)', flexShrink: 0 }}
                  />
                ) : (
                  <div style={styles.avatarBadge}>{currentUser.name.charAt(0)}</div>
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {currentUser.title} {currentUser.name}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Profil & Şifre</div>
                </div>
              </button>
              <button onClick={handleLogout} className="su-logout-btn">Oturumu Kapat</button>
            </div>
          </aside>
        ) : (
          <header style={{ ...styles.header, ...styles.headerMobile }} className="no-print">
            <div style={styles.headerLeft} onClick={() => { setActiveTab('overview'); setSelectedCourse(null); }}>
              <img src={selcukLogo} alt="Selçuk Üniversitesi" style={styles.headerLogo} />
              <div style={styles.headerTitleBox}>
                <h1 style={{ ...styles.headerSystemTitle, fontSize: '0.94rem' }}>Sınav Analiz Sistemi</h1>
                <span style={styles.headerUniversityTitle}>Bölüm Başkanı</span>
              </div>
            </div>
            <div style={styles.headerRight}>
              <button onClick={() => { setActiveTab('profile'); setSelectedCourse(null); }} style={styles.profileHeaderBtn}>
                <div style={styles.avatarBadge}>{currentUser.name.charAt(0)}</div>
              </button>
              <button onClick={handleLogout} style={styles.backButton}>Çıkış</button>
            </div>
          </header>
        )}

        <div className="su-workspace">
          {isMobile && (
            <div style={styles.sidebarMobile} className="no-print">
              <button onClick={() => { setActiveTab('overview'); setSelectedCourse(null); }} style={navItemStyle('overview')}><IconChart /><span>Özet</span></button>
              <button onClick={() => { setActiveTab('courses'); setSelectedCourse(null); }} style={navItemStyle('courses')}><IconBook /><span>Dersler</span></button>
              <button onClick={() => { setActiveTab('staff'); setSelectedCourse(null); }} style={navItemStyle('staff')}><IconUsers /><span>Personel</span></button>
              <button onClick={() => { setActiveTab('password_requests'); setSelectedCourse(null); }} style={navItemStyle('password_requests')}><IconKey /><span>Şifre</span></button>
              <button onClick={() => { setActiveTab('announcements'); setSelectedCourse(null); }} style={navItemStyle('announcements')}><IconMegaphone /><span>Duyuru</span></button>
              <button onClick={() => { setActiveTab('logs'); setSelectedCourse(null); }} style={navItemStyle('logs')}><IconLogSmall /><span>Loglar</span></button>
            </div>
          )}

          <div className={`su-topbar no-print ${isMobile ? 'su-topbar-mobile' : ''}`}>
            <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#0f172a' }}>
              T.C. Selçuk Üniversitesi <span style={{ color: '#94a3b8', margin: '0 6px' }}>•</span> <span style={{ color: '#526071', fontWeight: 500 }}>Teknoloji Fakültesi</span>
            </div>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#334155', background: '#f1f5f9', border: '1px solid #e2e8f0', padding: '4px 10px', borderRadius: '999px' }}>
              {currentUser.department}
            </span>
          </div>

          <main className={`su-main print-main ${isMobile ? 'su-main-mobile' : ''}`}>
            {loading ? (
              <div style={styles.adminCard}><p style={styles.emptyText}>Bölüm verileri yükleniyor...</p></div>
            ) : (
              <>
                {activeTab === 'logs' && (
                  <div>
                    <h2 style={styles.pageTitle}>Bölüm İşlem Kayıtları</h2>
                    
                    <AuditLogPanel title="Bölüm İşlem Kayıtları" />
                  </div>
                )}

                {activeTab === 'overview' && (
                  <div>
                    <h2 style={styles.pageTitle}>{currentUser.department} — Genel Bakış</h2>
                    

                    <div style={styles.kpiGrid}>
                      <div style={styles.kpiCard}><span style={styles.kpiLabel}>BÖLÜM DERS SAYISI</span><strong style={styles.kpiValue}>{deptCourses.length}</strong></div>
                      <div style={styles.kpiCard}><span style={styles.kpiLabel}>AKADEMİK PERSONEL</span><strong style={styles.kpiValue}>{visibleStaff.length}</strong></div>
                      <div style={styles.kpiCard}><span style={styles.kpiLabel}>GÖNDERİLEN RAPOR</span><strong style={styles.kpiValue}>{totalExamsCount}</strong></div>
                      <div style={styles.kpiCard}><span style={styles.kpiLabel}>BÖLÜM ORTALAMASI</span><strong style={styles.kpiValue}>{deptOverallAvg}</strong></div>
                      <div style={styles.kpiCard}><span style={styles.kpiLabel}>GENEL BAŞARI ORANI</span><strong style={{ ...styles.kpiValue, color: '#15803d' }}>{deptOverallPass !== '-' ? `%${deptOverallPass}` : '-'}</strong></div>
                    </div>

                    <div style={{ ...styles.adminCard, marginTop: '1.5rem' }}>
                      <h3 style={styles.cardTitle}>Bölüm Başkanlığına Gönderilen Sınav Raporları</h3>
                      <table style={styles.table}>
                        <thead>
                          <tr>
                            <th style={styles.th}>Ders</th>
                            <th style={styles.th}>Öğretim Elemanı</th>
                            <th style={styles.th}>Sınav</th>
                            <th style={styles.th}>Katılım</th>
                            <th style={styles.th}>Ortalama</th>
                            <th style={styles.th}>Başarı</th>
                            <th style={styles.th}>Durum</th>
                          </tr>
                        </thead>
                        <tbody>
                          {deptExamRows.length === 0 ? (
                            <tr><td colSpan={7} style={styles.emptyText}>Henüz bölüm başkanlığına gönderilmiş bir sınav raporu bulunmuyor.</td></tr>
                          ) : deptExamRows.map((r, i) => (
                            <tr
                              key={i}
                              style={{ cursor: 'pointer' }}
                              onClick={() => {
                                setActiveTab('courses');
                                openCourseDetail(r.course);
                                setSelectedExamType(r.examType);
                              }}
                            >
                              <td style={styles.td}><strong>{r.courseCode}</strong> - {r.courseName}</td>
                              <td style={styles.td}>{r.instructor}</td>
                              <td style={styles.td}><span style={styles.codeBadge}>{r.examType}</span></td>
                              <td style={styles.td}>{r.studentCount}</td>
                              <td style={styles.td}><strong>{r.average}</strong></td>
                              <td style={{ ...styles.td, fontWeight: 700, color: r.passRate >= 50 ? '#15803d' : '#991b1b' }}>%{r.passRate}</td>
                              <td style={styles.td}>
                                <span style={{
                                  padding: '3px 8px', borderRadius: 6, fontSize: '0.75rem', fontWeight: 700,
                                  background: r.reportStatus === 'Onaylandı' ? '#dcfce7' : r.reportStatus === 'Revizyon İstendi' ? '#fee2e2' : '#dbeafe',
                                  color: r.reportStatus === 'Onaylandı' ? '#166534' : r.reportStatus === 'Revizyon İstendi' ? '#991b1b' : '#1e40af'
                                }}>
                                  {r.reportStatus}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeTab === 'courses' && (
                  <div>
                    {!selectedCourse ? (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
                          <div>
                            <h2 style={styles.pageTitle}>Dersler ve Sınav Raporları</h2>

                          </div>
                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <button type="button" onClick={handleSyncBolognaDirect} disabled={isSyncingBologna} style={styles.goldBtn}>
                              {isSyncingBologna ? 'Dersler Çekiliyor...' : "Bologna'dan Dersleri Çek"}
                            </button>
                            <button type="button" onClick={openNewCourseModal} style={styles.primaryBtn}>
                              Yeni Ders Ekle
                            </button>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                          <input
                            type="text"
                            placeholder="Ders kodu, ders adı veya akademisyen ara..."
                            value={courseSearch}
                            onChange={e => setCourseSearch(e.target.value)}
                            style={{ ...styles.searchInput, flex: 1, minWidth: '240px' }}
                          />
                          <select
                            value={selectedSemester}
                            onChange={e => setSelectedSemester(e.target.value)}
                            style={{ ...styles.selectInput, minWidth: '210px' }}
                          >
                            <option value="ALL">Tüm Dönemler ({deptCourses.length} Ders)</option>
                            {semesterOptions.map(sem => (
                              <option key={sem} value={sem}>
                                {sem} ({deptCourses.filter(c => getCourseClassAndTerm(c).classGroup === sem).length})
                              </option>
                            ))}
                          </select>
                        </div>

                        {sortedClassKeys.length === 0 ? (
                          <div style={styles.adminCard}>
                            <p style={styles.emptyText}>Kayıtlı ders bulunamadı. Yukarıdan Bologna&apos;dan dersleri çekebilir veya manuel ekleyebilirsiniz.</p>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                            {sortedClassKeys.map(classKey => {
                              const termsObj = groupedByClass[classKey];
                              const activeTerms = termOrder.filter(t => termsObj[t] && termsObj[t].length > 0);
                              const totalInClass = activeTerms.reduce((sum, t) => sum + termsObj[t].length, 0);

                              return (
                                <div key={classKey} style={{ ...styles.adminCard, padding: 0, overflow: 'hidden', borderRadius: '8px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.85rem 1.25rem', backgroundColor: '#0b1f3a', color: '#ffffff' }}>
                                    <strong style={{ fontSize: '0.94rem', letterSpacing: '0.4px' }}>{classKey}</strong>
                                    <span style={{ fontSize: '0.78rem', color: '#cbd5e1', fontWeight: 600 }}>{totalInClass} Ders</span>
                                  </div>

                                  {activeTerms.map(termKey => {
                                    const coursesInTerm = [...termsObj[termKey]].sort((a, b) => a.code.localeCompare(b.code));
                                    return (
                                      <div key={termKey}>
                                        {termKey !== 'DİĞER' && (
                                          <div style={{ padding: '0.6rem 1.25rem', backgroundColor: '#f1f5f9', borderTop: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', fontSize: '0.76rem', fontWeight: 700, color: '#475569', letterSpacing: '0.5px' }}>
                                            {termKey} ({coursesInTerm.length} Ders)
                                          </div>
                                        )}
                                        <div style={{ overflowX: 'auto' }}>
                                          <table style={styles.table}>
                                            <thead>
                                              <tr>
                                                <th style={{ ...styles.th, width: '110px' }}>KOD</th>
                                                <th style={styles.th}>DERS ADI</th>
                                                <th style={styles.th}>KOORDİNATÖR / SORUMLU</th>
                                                <th style={{ ...styles.th, width: '75px', textAlign: 'center' }}>AKTS</th>
                                                <th style={{ ...styles.th, width: '150px' }}>RAPOR DURUMU</th>
                                                <th style={{ ...styles.th, width: '125px', textAlign: 'right' }}>İŞLEM</th>
                                              </tr>
                                            </thead>
                                            <tbody>
                                              {coursesInTerm.map(course => {
                                                const courseExamsObj = getExamsForCourse(course.code);
                                                const examTypes = Object.keys(courseExamsObj);
                                                const allScores = Object.values(courseExamsObj).flatMap(ex => (ex.grades || []).map(g => g.finalScore));
                                                const avg = allScores.length > 0 ? (allScores.reduce((a, b) => a + b, 0) / allScores.length).toFixed(1) : null;

                                                return (
                                                  <tr
                                                    key={course.id}
                                                    onClick={() => openCourseDetail(course)}
                                                    style={{ cursor: 'pointer' }}
                                                  >
                                                    <td style={{ ...styles.td, fontWeight: 700, color: '#0f172a' }}>{course.code}</td>
                                                    <td style={{ ...styles.td, fontWeight: 600, color: '#1d4ed8' }}>{course.name}</td>
                                                    <td style={styles.td}>
                                                      <span style={{ color: course.instructor && course.instructor !== 'Atanmadı' ? '#334155' : '#94a3b8' }}>
                                                        {course.instructor || 'Atanmadı'}
                                                      </span>
                                                    </td>
                                                    <td style={{ ...styles.td, textAlign: 'center', fontWeight: 700 }}>{course.ects}</td>
                                                    <td style={styles.td}>
                                                      {examTypes.length > 0 ? (
                                                        <span style={{ color: '#15803d', fontWeight: 600, fontSize: '0.8rem' }}>
                                                          {examTypes.length} Rapor (Ort: {avg})
                                                        </span>
                                                      ) : (
                                                        <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>Rapor Yok</span>
                                                      )}
                                                    </td>
                                                    <td style={{ ...styles.td, textAlign: 'right' }}>
                                                      <button
                                                        type="button"
                                                        onClick={e => {
                                                          e.stopPropagation();
                                                          openCourseDetail(course);
                                                        }}
                                                        style={styles.smallOutlineBtn}
                                                      >
                                                        Detay / Atama
                                                      </button>
                                                    </td>
                                                  </tr>
                                                );
                                              })}
                                            </tbody>
                                          </table>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    ) : (() => {
                      const courseExamsObj = getExamsForCourse(selectedCourse.code);
                      const examTypes = Object.keys(courseExamsObj);
                      const activeData = selectedExamType ? courseExamsObj[selectedExamType] : undefined;
                      const matchedInstructor = findInstructorUser(selectedCourse.instructor);

                      const scores = activeData ? activeData.grades.map(g => g.finalScore).sort((a, b) => a - b) : [];
                      const count = scores.length;
                      const avg = count > 0 ? (scores.reduce((a, b) => a + b, 0) / count).toFixed(1) : '0';
                      const passRate = count > 0 ? ((scores.filter(s => s >= 50).length / count) * 100).toFixed(1) : '0';
                      const min = count > 0 ? scores[0] : 0;
                      const max = count > 0 ? scores[count - 1] : 0;
                      const activeStatus = activeData?.reportStatus || 'Gönderildi';

                      return (
                        <div>
                          <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                            <button type="button" onClick={() => setSelectedCourse(null)} style={styles.backNavBtn}>
                              ← Ders Listesine Dön
                            </button>
                            <div style={{ ...styles.breadcrumb, marginBottom: 0 }}>
                              <span style={styles.crumbLink} onClick={() => setSelectedCourse(null)}>Dersler ve Raporlar</span>
                              <span>›</span>
                              <strong>{selectedCourse.code} — {selectedCourse.name}</strong>
                            </div>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.4rem' }}>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                                <span style={styles.codeBadge}>{selectedCourse.code}</span>
                                <span style={selectedCourse.source === 'Bologna' ? styles.bolognaBadge : styles.manualBadge}>
                                  {selectedCourse.source === 'Bologna' ? 'Bologna Müfredatı' : 'Manuel Ders'}
                                </span>
                                <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>{selectedCourse.ects} AKTS</span>
                              </div>
                              <h2 style={styles.pageTitle}>{selectedCourse.name}</h2>
                            </div>
                            <div className="no-print" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                              <button onClick={() => openEditCourseModal(selectedCourse)} style={styles.secondaryBtn}>Dersi Düzenle</button>
                              <button onClick={() => handleDeleteCourse(selectedCourse)} style={styles.smallDangerBtn}>Dersi Sil</button>
                              {activeData && (
                                <>
                                  <button onClick={() => window.print()} style={styles.secondaryBtn}>Yazdır</button>
                                  <button onClick={() => handleExportCourseExamExcel(selectedCourse, selectedExamType, activeData)} style={styles.goldBtn}>Excel (.xlsx) İndir</button>
                                </>
                              )}
                            </div>
                          </div>

                          
                          <div className="no-print" style={{ ...styles.adminCard, marginBottom: '1.5rem', borderLeft: '4px solid #0b1f3a' }}>
                            <h3 style={styles.cardTitle}>Sorumlu Akademisyen Bilgileri ve Atama</h3>
                            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '1.5rem', alignItems: 'center' }}>
                              <div style={{ backgroundColor: '#f8fafc', padding: '1rem 1.2rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', marginBottom: '4px' }}>MEVCUT SORUMLU ÖĞRETİM ELEMANI</div>
                                <div style={{ fontSize: '1rem', fontWeight: 700, color: '#0b1f3a' }}>
                                  {selectedCourse.instructor && selectedCourse.instructor !== 'Atanmadı' ? selectedCourse.instructor : 'Henüz Atanmadı'}
                                </div>
                                {matchedInstructor ? (
                                  <div style={{ marginTop: '6px', fontSize: '0.82rem', color: '#475569', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                    <span>E-posta: <strong>{matchedInstructor.email}</strong></span>
                                    <span>Bölüm / Rol: {matchedInstructor.department} • {matchedInstructor.role}</span>
                                  </div>
                                ) : selectedCourse.instructor && selectedCourse.instructor !== 'Atanmadı' ? (
                                  <div style={{ marginTop: '6px', fontSize: '0.78rem', color: '#64748b' }}>
                                    Bologna üzerinden gelen öğretim elemanı kaydı. Sistemdeki bir akademisyenle eşleştirmek için sağdan seçim yapabilirsiniz.
                                  </div>
                                ) : null}
                              </div>

                              <div>
                                <label style={{ ...styles.label, display: 'block', marginBottom: '0.5rem' }}>Bölüm Personelinden Akademisyen Ata / Değiştir</label>
                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                  <select
                                    value={assignedInstructorInput}
                                    onChange={e => setAssignedInstructorInput(e.target.value)}
                                    style={{ ...styles.selectInput, flex: 1 }}
                                  >
                                    <option value="">Akademisyen Seçiniz...</option>
                                    {instructorsList.map(u => {
                                      const fullName = `${u.title} ${u.name}`;
                                      return <option key={u.id} value={fullName}>{fullName} ({u.email})</option>;
                                    })}
                                  </select>
                                  <button onClick={handleAssignInstructorInDetail} disabled={isSavingAssign} style={styles.primaryBtn}>
                                    {isSavingAssign ? 'Kaydediliyor...' : 'Atamayı Kaydet'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>

                          
                          <div style={styles.adminCard}>
                            <h3 style={styles.cardTitle}>Dersin Sınav ve Başarı Raporları</h3>
                            {examTypes.length === 0 ? (
                              <p style={styles.emptyText}>Bu ders için bölüm başkanlığına gönderilmiş bir sınav raporu bulunmamaktadır.</p>
                            ) : (
                              <>
                                <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '1.5rem' }}>
                                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                    {examTypes.map(t => (
                                      <button key={t} onClick={() => setSelectedExamType(t)} style={selectedExamType === t ? styles.primaryBtn : styles.secondaryBtn}>
                                        {t} Sınavı
                                      </button>
                                    ))}
                                  </div>

                                  {activeData && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                      <span style={{
                                        padding: '4px 10px', borderRadius: 6, fontSize: '0.78rem', fontWeight: 700,
                                        background: activeStatus === 'Onaylandı' ? '#dcfce7' : activeStatus === 'Revizyon İstendi' ? '#fee2e2' : '#dbeafe',
                                        color: activeStatus === 'Onaylandı' ? '#166534' : activeStatus === 'Revizyon İstendi' ? '#991b1b' : '#1e40af'
                                      }}>
                                        Durum: {activeStatus}
                                      </span>
                                      <button
                                        onClick={() => handleReviewReport(selectedCourse.code, selectedExamType, 'Onaylandı')}
                                        style={{ padding: '0.45rem 0.9rem', borderRadius: 6, border: 'none', background: '#15803d', color: '#fff', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
                                      >
                                        Raporu Onayla
                                      </button>
                                      <button
                                        onClick={() => handleReviewReport(selectedCourse.code, selectedExamType, 'Revizyon İstendi')}
                                        style={{ padding: '0.45rem 0.9rem', borderRadius: 6, border: '1px solid #dc2626', background: '#fff', color: '#dc2626', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
                                      >
                                        Revizyon İste
                                      </button>
                                    </div>
                                  )}
                                </div>

                                {activeData && activeStatus === 'Revizyon İstendi' && activeData.revisionNote && (
                                  <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fca5a5', color: '#991b1b', padding: '0.75rem 1rem', borderRadius: 6, marginBottom: '1.2rem', fontSize: '0.84rem' }}>
                                    <strong>İletilen Revizyon Notu:</strong> {activeData.revisionNote}
                                  </div>
                                )}

                                {activeData && (
                                  <>
                                    <div style={{ ...styles.kpiGrid, marginBottom: '1.5rem' }}>
                                      <div style={styles.kpiCard}><span style={styles.kpiLabel}>KATILIM</span><strong style={styles.kpiValue}>{count}</strong></div>
                                      <div style={styles.kpiCard}><span style={styles.kpiLabel}>ORTALAMA</span><strong style={styles.kpiValue}>{avg}</strong></div>
                                      <div style={styles.kpiCard}><span style={styles.kpiLabel}>BAŞARI ({">="}50)</span><strong style={{ ...styles.kpiValue, color: Number(passRate) >= 50 ? '#15803d' : '#991b1b' }}>%{passRate}</strong></div>
                                      <div style={styles.kpiCard}><span style={styles.kpiLabel}>MİN / MAKS</span><strong style={styles.kpiValue}>{min} / {max}</strong></div>
                                      <div style={styles.kpiCard}><span style={styles.kpiLabel}>FORMAT</span><strong style={{ ...styles.kpiValue, fontSize: '1.05rem' }}>{activeData.format === 'classical' ? 'Klasik' : 'Optik'}</strong></div>
                                    </div>

                                    {activeData.outcomes && activeData.outcomes.length > 0 && (
                                      <div style={{ backgroundColor: '#f8fafc', padding: '1rem 1.2rem', borderRadius: '6px', border: '1px solid #e2e8f0', marginBottom: '1.5rem' }}>
                                        <h4 style={{ margin: '0 0 0.6rem 0', fontSize: '0.88rem', color: '#0b1f3a' }}>Tanımlı Öğrenme Çıktıları ({activeData.outcomes.length})</h4>
                                        <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.84rem', color: '#334155', lineHeight: 1.7 }}>
                                          {activeData.outcomes.map(o => (
                                            <li key={o.id}><strong>{o.text}</strong> (Sorular: {o.questions.join(', ') || '-'})</li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}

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
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {activeTab === 'staff' && (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
                      <div>
                        <h2 style={styles.pageTitle}>Bölüm Akademik Personeli</h2>

                      </div>
                      <button onClick={handleSyncStaffFromSelcuk} disabled={isSyncingStaff} style={styles.goldBtn}>
                        {isSyncingStaff ? 'Personel Çekiliyor...' : 'Selçuk Personel Sayfasından Çek'}
                      </button>
                    </div>

                    <div style={styles.adminCard}>
                      <table style={styles.table}>
                        <thead>
                          <tr>
                            <th style={styles.th}>Akademisyen</th>
                            <th style={styles.th}>E-Posta</th>
                            <th style={styles.th}>Rol</th>
                            <th style={styles.th}>Durum</th>
                            <th style={styles.th}>İşlem</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleStaff.length === 0 ? (
                            <tr><td colSpan={5} style={styles.emptyText}>Bölümünüze kayıtlı personel bulunamadı. Yukarıdan çekebilirsiniz.</td></tr>
                          ) : visibleStaff.map(u => (
                            <tr key={u.id}>
                              <td style={styles.td}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                  {u.photoUrl ? (
                                    <img
                                      src={u.photoUrl}
                                      alt={u.name}
                                      onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                                      style={{ width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover', border: '1px solid #cbd5e1' }}
                                    />
                                  ) : (
                                    <div style={{ width: '36px', height: '36px', borderRadius: '50%', backgroundColor: '#0b1f3a', color: '#c8962e', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.8rem' }}>
                                      {u.name.charAt(0)}
                                    </div>
                                  )}
                                  <div>
                                    <strong>{u.title} {u.name}</strong>
                                  </div>
                                </div>
                              </td>
                              <td style={styles.td}>{u.email}</td>
                              <td style={styles.td}><span style={styles.codeBadge}>{u.role}</span></td>
                              <td style={styles.td}><span style={{ color: '#15803d', fontWeight: 700 }}>{u.status || 'Aktif'}</span></td>
                              <td style={styles.td}>
                                <button onClick={() => handleResetStaffPassword(u)} style={styles.smallOutlineBtn}>Şifre Sıfırla</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeTab === 'password_requests' && (
                  <div>
                    <h2 style={styles.pageTitle}>Şifre Sıfırlama Talepleri</h2>


                    <div style={styles.adminCard}>
                      {passwordRequests.length === 0 ? (
                        <p style={styles.emptyText}>Bekleyen veya geçmiş şifre sıfırlama talebi bulunmamaktadır.</p>
                      ) : (
                        <table style={styles.table}>
                          <thead>
                            <tr>
                              <th style={styles.th}>Personel</th>
                              <th style={styles.th}>Kurumsal E-Posta</th>
                              <th style={styles.th}>Talep Tarihi</th>
                              <th style={styles.th}>Durum</th>
                              <th style={{ ...styles.th, textAlign: 'right' }}>İşlem</th>
                            </tr>
                          </thead>
                          <tbody>
                            {passwordRequests.map(req => (
                              <tr key={req.id}>
                                <td style={styles.td}><strong>{req.userName}</strong></td>
                                <td style={styles.td}>{req.email}</td>
                                <td style={styles.td}>{req.createdAt}</td>
                                <td style={styles.td}>
                                  <span style={{
                                    padding: '3px 8px',
                                    borderRadius: '4px',
                                    fontSize: '0.76rem',
                                    fontWeight: 600,
                                    backgroundColor: req.status === 'Bekliyor' ? '#fef3c7' : '#dcfce7',
                                    color: req.status === 'Bekliyor' ? '#92400e' : '#166534'
                                  }}>
                                    {req.status}
                                  </span>
                                </td>
                                <td style={{ ...styles.td, textAlign: 'right' }}>
                                  {req.status === 'Bekliyor' ? (
                                    <button onClick={() => handleApprovePasswordReset(req)} style={styles.primaryBtnSmall}>
                                      Otomatik Şifre Ata ve Gönder
                                    </button>
                                  ) : (
                                    <span style={{ fontSize: '0.78rem', color: '#64748b' }}>İşleyen: {req.processedBy || 'Yönetici'}</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                )}

                {activeTab === 'announcements' && (
                  <div>
                    <h2 style={styles.pageTitle}>Kurumsal Duyurular</h2>
                    

                    <div style={styles.adminCard}>
                      {visibleAnnouncements.length === 0 ? (
                        <p style={styles.emptyText}>Henüz yayınlanmış bir duyuru bulunmamaktadır.</p>
                      ) : visibleAnnouncements.map(ann => (
                        <div key={ann.id} style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderLeft: '4px solid #c8962e', borderRadius: '6px', padding: '1rem 1.2rem', marginBottom: '0.9rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
                            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                              <span style={styles.codeBadge}>{ann.targetDepartment || 'Tüm Bölümler'}</span>
                              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>{ann.targetGroup}</span>
                            </div>
                            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{ann.date}</span>
                          </div>
                          <p style={{ margin: 0, fontSize: '0.88rem', color: '#0f172a', lineHeight: 1.5 }}>{ann.message}</p>

                          {ann.attachmentUrl && (
                            <div style={{ marginTop: '0.75rem', paddingTop: '0.65rem', borderTop: '1px solid #e2e8f0' }}>
                              {/\.(png|jpe?g)$/i.test(ann.attachmentUrl) ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                  <img
                                    src={`${BASE_URL}${ann.attachmentUrl}`}
                                    alt={ann.attachmentName || 'Duyuru Görseli'}
                                    style={{ maxWidth: '320px', maxHeight: '200px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                                  />
                                  <a href={`${BASE_URL}${ann.attachmentUrl}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.82rem', fontWeight: 600, color: '#0b1f3a', textDecoration: 'underline' }}>
                                    Görseli Tam Boyut Aç ({ann.attachmentName})
                                  </a>
                                </div>
                              ) : (
                                <a
                                  href={`${BASE_URL}${ann.attachmentUrl}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ display: 'inline-block', fontSize: '0.82rem', fontWeight: 600, color: '#0b1f3a', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', padding: '0.4rem 0.85rem', borderRadius: '4px', textDecoration: 'none' }}
                                >
                                  Ek Belgeyi Görüntüle / İndir: {ann.attachmentName}
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === 'profile' && (
                  <div>
                    <h2 style={styles.pageTitle}>Profil ve Hesap Bilgileri</h2>
                    
                    <ProfileSection user={currentUser} />
                  </div>
                )}
              </>
            )}
          </main>
        </div>

        {isCourseModalOpen && (
          <div style={styles.modalOverlay}>
            <div style={styles.modalContent}>
              <h3 style={styles.modalTitle}>{editingCourseId ? 'Ders Bilgilerini Düzenle' : 'Bölüme Yeni Ders Ekle'}</h3>
              <p style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '-0.8rem', marginBottom: '1.2rem' }}>
                Teknoloji Fakültesi • <strong>{currentUser.department}</strong>
              </p>
              <div style={styles.formGroup}>
                <label style={styles.label}>Ders Kodu</label>
                <input type="text" value={courseForm.code} onChange={e => setCourseForm({ ...courseForm, code: e.target.value })} placeholder="Örn: BM201" style={styles.modalInput} />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Ders Adı</label>
                <input type="text" value={courseForm.name} onChange={e => setCourseForm({ ...courseForm, name: e.target.value })} placeholder="Örn: Veri Yapıları" style={styles.modalInput} />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>AKTS</label>
                <input type="number" min="1" value={courseForm.ects} onChange={e => setCourseForm({ ...courseForm, ects: e.target.value })} style={styles.modalInput} />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Sorumlu Akademisyen</label>
                <select value={courseForm.instructor} onChange={e => setCourseForm({ ...courseForm, instructor: e.target.value })} style={styles.modalSelect}>
                  <option value="">Sonra Atanacak...</option>
                  {instructorsList.map(u => {
                    const fullName = `${u.title} ${u.name}`;
                    return <option key={u.id} value={fullName}>{fullName}</option>;
                  })}
                </select>
              </div>
              <div style={styles.modalFooter}>
                <button onClick={() => setIsCourseModalOpen(false)} style={styles.secondaryBtn}>İptal</button>
                <button onClick={handleSaveCourse} style={styles.primaryBtn}>{editingCourseId ? 'Değişiklikleri Kaydet' : 'Dersi Kaydet'}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

const styles: { [key: string]: React.CSSProperties } = {
  pageLayout: { minHeight: '100vh', backgroundColor: '#f3f5f8', fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif', display: 'flex', flexDirection: 'column', color: '#1a2433' },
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
  backNavBtn: { backgroundColor: '#ffffff', color: '#0b1f3a', border: '1px solid #cbd5e1', padding: '0.42rem 0.9rem', borderRadius: '5px', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer' },
  contentArea: { flex: 1, padding: '2rem 2.5rem', overflowY: 'auto' },
  contentAreaMobile: { padding: '1rem' },
  breadcrumb: { display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.82rem', color: '#64748b', marginBottom: '1.1rem' },
  crumbLink: { cursor: 'pointer', textDecoration: 'underline', color: '#0b1f3a' },
  pageTitle: { fontSize: '1.35rem', fontWeight: 700, color: '#0b1b32', margin: '0 0 1.25rem 0' },
  pageSubTitle: { fontSize: '0.84rem', color: '#64748b', margin: '0.35rem 0 1.5rem 0' },
  searchInput: { padding: '0.65rem 0.9rem', borderRadius: '5px', border: '1px solid #cbd5e1', fontSize: '0.84rem', outline: 'none', backgroundColor: '#ffffff', width: '100%', boxSizing: 'border-box' },
  adminCard: { backgroundColor: '#ffffff', borderRadius: '12px', padding: '1.5rem 1.65rem', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' },
  cardTitle: { fontSize: '0.98rem', fontWeight: 700, color: '#0b1f3a', margin: '0 0 1.1rem 0', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.7rem' },
  courseGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '1.15rem' },
  courseCard: { backgroundColor: '#ffffff', borderRadius: '8px', padding: '1.25rem', border: '1px solid #dde3ea', boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)', cursor: 'pointer' },
  kpiGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem' },
  kpiCard: { backgroundColor: '#ffffff', padding: '1.1rem 1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0', borderTop: '3px solid #0b1b32', boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' },
  kpiLabel: { fontSize: '0.68rem', fontWeight: 700, color: '#64748b' },
  kpiValue: { fontSize: '1.6rem', fontWeight: 700, color: '#0b1f3a' },
  codeBadge: { backgroundColor: '#0b1f3a', color: '#c8962e', padding: '3px 9px', borderRadius: '4px', fontSize: '0.74rem', fontWeight: 700 },
  bolognaBadge: { backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700 },
  manualBadge: { backgroundColor: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 600 },
  selectInput: { padding: '0.55rem 0.7rem', borderRadius: '5px', border: '1px solid #cbd5e1', fontSize: '0.84rem', minWidth: '200px', backgroundColor: '#ffffff' },
  primaryBtn: { backgroundColor: '#0b1f3a', color: '#ffffff', border: 'none', padding: '0.6rem 1.2rem', borderRadius: '5px', fontWeight: 600, fontSize: '0.84rem', cursor: 'pointer' },
  primaryBtnSmall: { backgroundColor: '#0b1f3a', color: '#ffffff', border: 'none', padding: '0.42rem 0.85rem', borderRadius: '4px', fontWeight: 600, fontSize: '0.76rem', cursor: 'pointer' },
  secondaryBtn: { backgroundColor: '#ffffff', color: '#0b1f3a', border: '1px solid #cbd5e1', padding: '0.6rem 1.2rem', borderRadius: '5px', fontWeight: 600, fontSize: '0.84rem', cursor: 'pointer' },
  goldBtn: { backgroundColor: '#c8962e', color: '#0b1f3a', border: 'none', padding: '0.6rem 1.2rem', borderRadius: '5px', fontWeight: 700, fontSize: '0.84rem', cursor: 'pointer' },
  smallOutlineBtn: { border: '1px solid #cbd5e1', backgroundColor: '#ffffff', borderRadius: '4px', padding: '0.35rem 0.7rem', fontSize: '0.74rem', fontWeight: 600, color: '#334155', cursor: 'pointer' },
  smallDangerBtn: { border: '1px solid #fca5a5', backgroundColor: '#fef2f2', borderRadius: '5px', padding: '0.5rem 0.9rem', fontSize: '0.8rem', fontWeight: 600, color: '#991b1b', cursor: 'pointer' },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { textAlign: 'left', padding: '0.8rem', backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0', fontSize: '0.78rem', color: '#475569' },
  td: { padding: '0.8rem', borderBottom: '1px solid #f1f5f9', fontSize: '0.84rem' },
  emptyText: { textAlign: 'center', padding: '1.5rem', color: '#64748b', fontSize: '0.88rem' },
  modalOverlay: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(6, 19, 37, 0.55)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
  modalContent: { backgroundColor: '#ffffff', width: '100%', maxWidth: '480px', borderRadius: '6px', padding: '1.75rem', border: '1px solid #e2e8f0', boxSizing: 'border-box' },
  modalTitle: { fontSize: '1.1rem', fontWeight: 700, color: '#0b1f3a', margin: '0 0 1.1rem 0' },
  formGroup: { marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' },
  label: { fontSize: '0.82rem', fontWeight: 700, color: '#0b1f3a' },
  modalInput: { width: '100%', padding: '0.65rem 0.85rem', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.86rem', boxSizing: 'border-box' },
  modalSelect: { width: '100%', padding: '0.65rem 0.85rem', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.86rem', backgroundColor: '#ffffff', boxSizing: 'border-box' },
  modalFooter: { display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid #f1f5f9' }
};