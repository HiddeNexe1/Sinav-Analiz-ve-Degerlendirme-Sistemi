import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import selcukLogo from '../assets/selcukLogo.png';
import { authFetch, BASE_URL } from '../utils/authFetch';
import { ProfileSection } from '../components/ProfileSection';
import { IconBook, IconUsers, IconMegaphone } from '../components/SidebarIcons';
import AuditLogPanel from '../components/AuditLogPanel';
import { NumberInput } from '../components/NumberInput';

type MainTab = 'courses' | 'assistants' | 'announcements' | 'logs' | 'profile';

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

type ViewMode = 'courses' | 'course_hub' | 'wizard' | 'assessment_entry' | 'report' | 'term_eval';
type ExamType = 'Vize' | 'Final' | 'Bütünleme' | 'Quiz' | 'Ödev' | 'Proje';
type ExamFormat = 'optic' | 'classical';

interface Course {
  id: number;
  code: string;
  name: string;
  ects: number;
  instructor: string;
  department: string;
  status: string;
  section?: string;
  source?: string;
  createdByEmail?: string;
}
interface Student {
  studentNo: string;
  name: string;
}
interface OpticRow {
  id: string;
  lineNo: number;
  rawNo: string;
  rawName: string;
  answers: string;
  booklet: string;
}
interface FinalGrade {
  studentNo: string;
  name: string;
  rawScore: number;
  bonus: number;
  finalScore: number;
  carryOverBonus: number;
  booklet: string;
  answers: string;
  questionScores?: number[];
  overrideReason: string;
}
interface LearningOutcome {
  id: string;
  text: string;
  questions: number[];
}
interface SavedExamData {
  id?: string;
  examType: ExamType;
  format: ExamFormat;
  grades: FinalGrade[];
  answerKeys: { A: string; B: string; C: string; D: string };
  classicalMaxPoints: number[];
  outcomes: LearningOutcome[];
  reportStatus?: string;
  revisionNote?: string;
  bookletMaps?: Record<'B' | 'C' | 'D', number[]>;
  aiEvaluation?: string;
}
interface CourseAssistant {
  id: string;
  courseCode: string;
  name: string;
  email: string;
  title: string;
}
const normalizeAcademicName = (str?: string) => {
  if (!str) return '';
  let s = str.trim().toLocaleLowerCase('tr-TR');
  const titles = [
    'prof. dr.', 'prof.dr.', 'doç. dr.', 'doç.dr.', 'dr. öğr. üyesi',
    'öğr. gör. dr.', 'öğr. gör.', 'arş. gör. dr.', 'arş. gör.',
    'yrd. doç. dr.', 'öğretim elemanı', 'uzman', 'bilgisayar işletmeni', 'dr.'
  ];
  titles.forEach(t => { s = s.split(t).join(' '); });
  return s
    .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
    .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};
const normalizeTr = (v?: string) => (v || '').trim().toLocaleLowerCase('tr-TR');

const IconLogSmall = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
  </svg>
);

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [isMobile, setIsMobile] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [myCourses, setMyCourses] = useState<Course[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  const [mainTab, setMainTab] = useState<MainTab>('courses');
  const [viewMode, setViewMode] = useState<ViewMode>('courses');
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [activeExamType, setActiveExamType] = useState<ExamType>('Vize');
  const [examFormat, setExamFormat] = useState<ExamFormat>('optic');
  const [wizardStep, setWizardStep] = useState<number>(1);
  const [isEditingExisting, setIsEditingExisting] = useState<boolean>(false);

  const [isAddCourseModalOpen, setIsAddCourseModalOpen] = useState(false);
  const [newCourseForm, setNewCourseForm] = useState({ code: '', name: '', ects: '5' });

  const [opticConfig, setOpticConfig] = useState({
    noStart: 1,
    noEnd: 9,
    bookletStart: 21,
    bookletEnd: 21,
    nameStart: 22,
    nameEnd: 42,
    answersStart: 43,
    answersEnd: 150
  });

  const [courseExams, setCourseExams] = useState<Record<string, Partial<Record<ExamType, SavedExamData>>>>({});
  const [assistants, setAssistants] = useState<CourseAssistant[]>([]);
  const [newAssistant, setNewAssistant] = useState({ courseCode: '', name: '', email: '' });

  const [questionFile, setQuestionFile] = useState<File | null>(null);
  const [questionFileName, setQuestionFileName] = useState('');
  const [classRoster, setClassRoster] = useState<Student[]>([]);
  const [rawOptics, setRawOptics] = useState<OpticRow[]>([]);
  const [answerKeys, setAnswerKeys] = useState({ A: '', B: '', C: '', D: '' });
  const [activeBooklets, setActiveBooklets] = useState({ A: true, B: true, C: false, D: false });
  const [keyOpticFileName, setKeyOpticFileName] = useState('');
  const [answerKeyApproved, setAnswerKeyApproved] = useState(false);
  const [bookletMaps, setBookletMaps] = useState<Record<'B' | 'C' | 'D', number[]>>({ B: [], C: [], D: [] });

  const [classicalQuestionCount, setClassicalQuestionCount] = useState<number>(5);
  const [classicalMaxPoints, setClassicalMaxPoints] = useState<number[]>([20, 20, 20, 20, 20]);

  const [unmatchedOptics, setUnmatchedOptics] = useState<OpticRow[]>([]);
  const [unmatchedStudents, setUnmatchedStudents] = useState<Student[]>([]);
  const [selectedMatchMap, setSelectedMatchMap] = useState<Record<string, string>>({});
  const [excludedCount, setExcludedCount] = useState<number>(0);

  const [finalGrades, setFinalGrades] = useState<FinalGrade[]>([]);
  const [globalBonus, setGlobalBonus] = useState<number>(0);

  const [outcomes, setOutcomes] = useState<LearningOutcome[]>([]);
  const [newOutcomeText, setNewOutcomeText] = useState('');
  const [outcomesApproved, setOutcomesApproved] = useState(false);
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [isExtractingKey, setIsExtractingKey] = useState(false);
  const [isGeneratingEval, setIsGeneratingEval] = useState(false);
  const [isSavingEval, setIsSavingEval] = useState(false);
  const [aiEvalText, setAiEvalText] = useState('');

  const [inspectedStudentNo, setInspectedStudentNo] = useState('');
  const [samplePaperCount, setSamplePaperCount] = useState<number>(3);
  const [isSaving, setIsSaving] = useState(false);
  const [termWeights, setTermWeights] = useState({ vize: 40, final: 60, quiz: 0, odev: 0, proje: 0 });
  const [assessmentTarget, setAssessmentTarget] = useState<'none' | 'Vize' | 'Final' | 'Bütünleme'>('none');
  const [assessmentFileName, setAssessmentFileName] = useState('');
  const [reportTab, setReportTab] = useState<'overview' | 'analysis' | 'samples' | 'grades'>('overview');
  const [groupConfigs, setGroupConfigs] = useState<{
    midtermGroup: { vize: number; quiz: number; odev: number; proje: number };
    finalGroup: { final: number; quiz: number; odev: number; proje: number };
    componentGroup: {
      quiz: 'midterm' | 'final' | 'none';
      odev: 'midterm' | 'final' | 'none';
      proje: 'midterm' | 'final' | 'none';
    };
  }>({
    midtermGroup: { vize: 100, quiz: 0, odev: 0, proje: 0 },
    finalGroup: { final: 100, quiz: 0, odev: 0, proje: 0 },
    componentGroup: { quiz: 'midterm', odev: 'midterm', proje: 'midterm' }
  });

  const isAssistant = currentUser?.role === 'Yardımcı Öğretim Elemanı';

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    handleResize();
    window.addEventListener('resize', handleResize);

    const userStr = localStorage.getItem('currentUser');
    if (userStr) {
      const user = JSON.parse(userStr);
      setCurrentUser(user);
      fetchInitialData(user);
    } else {
      navigate('/login');
    }
    return () => window.removeEventListener('resize', handleResize);
  }, [navigate]);

  const fetchInitialData = async (user: any) => {
    try {
      const [opticRes, sessionsRes, annRes, astRes, paramsRes] = await Promise.all([
        authFetch('/Admin/optic-config'),
        authFetch('/Grades/exam-sessions'),
        authFetch('/Admin/announcements'),
        authFetch('/Grades/assistants'),
        authFetch('/Admin/grade-config')
      ]);

      if (opticRes.ok) setOpticConfig(await opticRes.json());
      if (sessionsRes.ok) setCourseExams(await sessionsRes.json());
      if (annRes.ok) setAnnouncements(await annRes.json());
      if (paramsRes.ok) {
        const p = await paramsRes.json();
        const vizeW = Number(p.vizeWeight ?? p.midtermWeight ?? p.vize ?? 40);
        setTermWeights({
          vize: vizeW,
          final: Number(p.finalWeight ?? p.final ?? Math.max(0, 100 - vizeW)),
          quiz: Number(p.quizWeight ?? p.quiz ?? 0),
          odev: Number(p.homeworkWeight ?? p.odevWeight ?? p.odev ?? 0),
          proje: Number(p.projectWeight ?? p.projeWeight ?? p.proje ?? 0)
        });
      }

      let astList: CourseAssistant[] = [];
      if (astRes.ok) {
        astList = await astRes.json();
        setAssistants(astList);
      }

      if (user.role === 'Yardımcı Öğretim Elemanı') {
        const assignedCodes = astList
          .filter(a => a.email.toLowerCase() === user.email.toLowerCase())
          .map(a => a.courseCode);

        const allCoursesRes = await authFetch('/Admin/courses');
        if (allCoursesRes.ok) {
          const allCourses: Course[] = await allCoursesRes.json();
          setMyCourses(allCourses.filter(c => assignedCodes.includes(c.code)));
        }
      } else {
  const allCoursesRes = await authFetch('/Admin/courses');
  if (allCoursesRes.ok) {
    const allCourses: Course[] = await allCoursesRes.json();
    const myCleanName = normalizeAcademicName(`${user.title || ''} ${user.name || ''}`);
    const data = allCourses.filter(c => {
      const courseInst = normalizeAcademicName(c.instructor);
      return courseInst !== '' && (
        courseInst === myCleanName ||
        courseInst.includes(myCleanName) ||
        myCleanName.includes(courseInst)
      );
    });
    setMyCourses(data);
    if (data.length > 0) setNewAssistant(prev => ({ ...prev, courseCode: data[0].code }));
  }
}
    } catch (err) {
      console.error('Başlangıç verileri alınamadı:', err);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('authToken');
    localStorage.removeItem('currentUser');
    navigate('/login');
  };

  const canManageCourse = (course: Course) => {
    if (isAssistant) return false;
    if (course.source === 'Bologna') return false;
    return course.createdByEmail?.toLowerCase() === currentUser?.email?.toLowerCase();
  };

  const handleAddManualCourse = async () => {
    if (!currentUser || !newCourseForm.code.trim() || !newCourseForm.name.trim()) {
      alert('Lütfen ders kodu ve ders adını giriniz.');
      return;
    }

    try {
      const res = await authFetch('/Admin/courses', {
        method: 'POST',
        body: JSON.stringify({
          code: newCourseForm.code.trim().toUpperCase(),
          name: newCourseForm.name.trim(),
          ects: Number(newCourseForm.ects) || 5,
          department: currentUser.department || 'Bilgisayar Mühendisliği',
          instructor: `${currentUser.title} ${currentUser.name}`.trim(),
          status: 'Aktif'
        })
      });

      if (res.ok) {
        setIsAddCourseModalOpen(false);
        setNewCourseForm({ code: '', name: '', ects: '5' });
        fetchInitialData(currentUser);
      } else {
        const err = await res.json().catch(() => ({}));
        alert(err.message || 'Ders eklenirken bir hata oluştu.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    }
  };

  const handleDeleteManualCourse = async (e: React.MouseEvent, course: Course) => {
    e.stopPropagation();
    if (!canManageCourse(course)) return;
    if (!window.confirm(`${course.code} - ${course.name} dersini silmek istediğinize emin misiniz?`)) return;

    try {
      const res = await authFetch(`/Admin/courses/${course.id}`, { method: 'DELETE' });
      if (res.ok) {
        fetchInitialData(currentUser);
      } else {
        alert('Bu dersi silme yetkiniz bulunmamaktadır.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    }
  };

  const computeScores = (raw: number, bonus: number) => {
    const total = raw + bonus;
    const finalScore = Math.min(100, Math.max(0, total));
    const carryOverBonus = total > 100 ? total - 100 : 0;
    return { finalScore, carryOverBonus };
  };

  const handleSubmitReport = async (courseCode: string, examType: ExamType) => {
    const target = courseExams[courseCode]?.[examType];
    if (!target) return;
    if (!window.confirm(`${courseCode} (${examType}) sınav raporunu Bölüm Başkanlığına göndermek istediğinize emin misiniz?`)) return;

    try {
      let ok = false;
      if (target.id) {
        const res = await authFetch(`/Grades/exam-sessions/${target.id}/submit`, { method: 'POST' });
        ok = res.ok;
      }

      const updatedExams: Record<string, Partial<Record<ExamType, SavedExamData>>> = {
        ...courseExams,
        [courseCode]: {
          ...(courseExams[courseCode] || {}),
          [examType]: {
            ...target,
            reportStatus: 'Gönderildi',
            revisionNote: undefined
          }
        }
      };

      if (!ok) {
        const res = await authFetch('/Grades/exam-sessions', {
          method: 'POST',
          body: JSON.stringify(updatedExams)
        });
        ok = res.ok;
      }

      if (ok) {
        setCourseExams(updatedExams);
        alert('Rapor Bölüm Başkanlığına gönderildi.');
      } else {
        alert('Rapor gönderilirken bir hata oluştu.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    }
  };

  const handleAddAssistant = async () => {
    if (!newAssistant.courseCode || !newAssistant.name.trim() || !newAssistant.email.trim()) {
      alert('Lütfen ders, ad soyad ve e-posta alanlarını doldurunuz.');
      return;
    }

    try {
      const res = await authFetch('/Grades/assistants', {
        method: 'POST',
        body: JSON.stringify({
          courseCode: newAssistant.courseCode,
          name: newAssistant.name.trim(),
          email: newAssistant.email.trim()
        })
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.assistant) {
          setAssistants(prev => [...prev, data.assistant]);
        }
        setNewAssistant(prev => ({ ...prev, name: '', email: '' }));
        alert(data.message || 'Yardımcı Öğretim Elemanı atandı.');
      } else {
        alert(data.message || 'Yardımcı tanımlanırken yetki veya sunucu hatası oluştu.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    }
  };

  const handleRemoveAssistant = async (id: string) => {
    if (!window.confirm('Bu yardımcı öğretim elemanının ders yetkisini kaldırmak istediğinize emin misiniz?')) return;
    try {
      const res = await authFetch(`/Grades/assistants/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setAssistants(prev => prev.filter(a => a.id !== id));
      } else {
        alert('Yetki kaldırılırken bir hata oluştu.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    }
  };

  const startExamWizard = (type: ExamType) => {
    setActiveExamType(type);
    setExamFormat('optic');
    setIsEditingExisting(false);
    setWizardStep(1);
    setQuestionFile(null);
    setQuestionFileName('');
    setKeyOpticFileName('');
    setClassRoster([]);
    setRawOptics([]);
    setAnswerKeys({ A: '', B: '', C: '', D: '' });
    setAnswerKeyApproved(false);
setBookletMaps({ B: [], C: [], D: [] });
    setClassicalQuestionCount(5);
    setClassicalMaxPoints([20, 20, 20, 20, 20]);
    setUnmatchedOptics([]);
    setUnmatchedStudents([]);
    setSelectedMatchMap({});
    setExcludedCount(0);
    setFinalGrades([]);
    setOutcomes([]);
    setOutcomesApproved(false);
    setViewMode('wizard');
  };

  const openEditExam = (type: ExamType) => {
    if (!selectedCourse) return;
    const saved = courseExams[selectedCourse.code]?.[type];
    if (!saved) return;

    setActiveExamType(type);
    setExamFormat(saved.format);
    setIsEditingExisting(true);
    setAnswerKeys(saved.answerKeys);
    setAnswerKeyApproved(true);
setBookletMaps(saved.bookletMaps || { B: [], C: [], D: [] });
    setClassicalMaxPoints(saved.classicalMaxPoints);
    setClassicalQuestionCount(saved.classicalMaxPoints.length);
    setFinalGrades(saved.grades.map(g => ({ ...g })));
    setOutcomes(saved.outcomes);
    setOutcomesApproved(saved.outcomes.length > 0);
    setUnmatchedOptics([]);
    setWizardStep(4);
    setViewMode('wizard');
  };

  const startAssessmentEntry = (type: ExamType) => {
    if (!selectedCourse) return;
    setActiveExamType(type);
    setAssessmentTarget('none');
    setAssessmentFileName('');
    const saved = courseExams[selectedCourse.code]?.[type];
    if (saved && saved.grades.length > 0) {
      setIsEditingExisting(true);
      setFinalGrades(saved.grades.map(g => ({ ...g })));
    } else {
      setIsEditingExisting(false);
      setFinalGrades([]);
    }
    setViewMode('assessment_entry');
  };

  const handleAssessmentExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAssessmentFileName(file.name);
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const data = new Uint8Array(ev.target?.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: 'array' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 }) as any[][];
        const parsed: FinalGrade[] = [];
        rows.forEach(r => {
          if (r.length >= 2 && r[0]) {
            const sNo = String(r[0]).trim();
            const sName = String(r[1]).trim();
            if (
              sNo &&
              !sNo.toLowerCase().includes('öğrenci') &&
              !sNo.toLowerCase().includes('ogrenci') &&
              !sNo.toLowerCase().includes('numara') &&
              sNo.toLowerCase() !== 'no'
            ) {
              const rawVal = r[2] !== undefined && r[2] !== null && r[2] !== ''
                ? Number(String(r[2]).replace(',', '.'))
                : 0;
              const safeScore = Number.isNaN(rawVal) ? 0 : Math.min(100, Math.max(0, Math.round(rawVal)));
              parsed.push({
                studentNo: sNo,
                name: sName,
                rawScore: safeScore,
                bonus: 0,
                finalScore: safeScore,
                carryOverBonus: 0,
                booklet: activeExamType,
                answers: '',
                overrideReason: ''
              });
            }
          }
        });
        if (parsed.length === 0) {
          alert('Dosyadan öğrenci okunamadı. 1. sütun Öğrenci No, 2. sütun Ad Soyad, 3. sütun Puan olmalıdır.');
          return;
        }
        setFinalGrades(parsed);
      } catch {
        alert('Excel dosyası okunamadı. 1. sütun Öğrenci No, 2. sütun Ad Soyad, 3. sütun Puan olmalıdır.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleAssessmentScoreChange = (studentNo: string, scoreVal: number) => {
    const clamped = Math.min(100, Math.max(0, scoreVal));
    setFinalGrades(prev =>
      prev.map(g => (g.studentNo === studentNo ? { ...g, rawScore: clamped, finalScore: clamped } : g))
    );
  };

  const handleSaveAssessment = async () => {
    if (!selectedCourse) return;
    if (finalGrades.length === 0) {
      alert('Lütfen önce sınıf listesini (Excel) yükleyiniz.');
      return;
    }

    if (assessmentTarget !== 'none' && !courseExams[selectedCourse.code]?.[assessmentTarget]) {
      alert(`"${assessmentTarget}" sınavı henüz sisteme kaydedilmediği için doğrudan aktarım yapılamaz. Önce ${assessmentTarget} sınavını kaydedin veya "Bağımsız Değerlendirme" seçeneğiyle kaydedin.`);
      return;
    }

    setIsSaving(true);
    try {
      const payload = finalGrades.map(d => ({
        studentNo: d.studentNo,
        courseId: selectedCourse.code,
        examType: activeExamType,
        score: d.rawScore,
        finalScore: d.finalScore,
        isOverridden: false,
        overrideReason: assessmentTarget !== 'none' ? `${assessmentTarget} sınavına aktarıldı` : '',
        evaluatorId: `${currentUser.title} ${currentUser.name}`
      }));

      await authFetch('/Grades/save-bulk', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      const prevSaved = courseExams[selectedCourse.code]?.[activeExamType];
      const nextCourseSessions: Partial<Record<ExamType, SavedExamData>> = {
        ...(courseExams[selectedCourse.code] || {}),
        [activeExamType]: {
          id: prevSaved?.id,
          examType: activeExamType,
          format: 'classical',
          grades: finalGrades,
          answerKeys: { A: '', B: '', C: '', D: '' },
          classicalMaxPoints: [100],
          outcomes: [],
          reportStatus: prevSaved?.reportStatus || 'Taslak'
        }
      };

      let transferredCount = 0;
      if (assessmentTarget !== 'none') {
        const targetExam = courseExams[selectedCourse.code]?.[assessmentTarget];
        if (targetExam) {
          const scoreMap = new Map(finalGrades.map(g => [g.studentNo, g.finalScore]));
          const updatedTargetGrades = targetExam.grades.map(g => {
            const added = scoreMap.get(g.studentNo);
            if (added === undefined || added === 0) return g;
            transferredCount++;
            const newBonus = (g.bonus || 0) + added;
            const { finalScore, carryOverBonus } = computeScores(g.rawScore, newBonus);
            const reasonPrefix = g.overrideReason ? `${g.overrideReason}; ` : '';
            return {
              ...g,
              bonus: newBonus,
              finalScore,
              carryOverBonus,
              overrideReason: `${reasonPrefix}${activeExamType} puanı aktarıldı (+${added})`
            };
          });

          nextCourseSessions[assessmentTarget] = {
            ...targetExam,
            grades: updatedTargetGrades
          };

          await authFetch('/Grades/save-bulk', {
            method: 'POST',
            body: JSON.stringify(
              updatedTargetGrades.map(d => ({
                studentNo: d.studentNo,
                courseId: selectedCourse.code,
                examType: assessmentTarget,
                score: d.rawScore,
                finalScore: d.finalScore,
                isOverridden: d.bonus !== 0,
                overrideReason: d.overrideReason || '',
                evaluatorId: `${currentUser.title} ${currentUser.name}`
              }))
            )
          });
        }
      }

      const updatedExams: Record<string, Partial<Record<ExamType, SavedExamData>>> = {
        ...courseExams,
        [selectedCourse.code]: nextCourseSessions
      };

      await authFetch('/Grades/exam-sessions', {
        method: 'POST',
        body: JSON.stringify(updatedExams)
      });

      setCourseExams(updatedExams);
      alert(
        assessmentTarget !== 'none'
          ? `${activeExamType} notları kaydedildi ve ${transferredCount} öğrencinin puanı ${assessmentTarget} sınavına aktarıldı.`
          : `${activeExamType} not listesi başarıyla kaydedildi.`
      );
      setViewMode('course_hub');
    } catch {
      alert('Kayıt sırasında sunucu bağlantı hatası oluştu.');
    } finally {
      setIsSaving(false);
    }
  };


  const handleQuestionFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setQuestionFile(file);
      setQuestionFileName(file.name);
    }
  };

  const handleAnalyzeWithAi = async () => {
    if (!questionFile) {
      alert('Yapay zeka analizi için 1. adımda soru dosyası (.pdf, .docx, .txt) yüklemiş olmalısınız.');
      return;
    }

    setIsAnalyzingAi(true);
    try {
      const formData = new FormData();
      formData.append('file', questionFile);
      formData.append('courseName', selectedCourse?.name || 'Ders');
      formData.append('questionCount', String(totalQuestionCount || 10));

      const res = await authFetch('/Ai/analyze-outcomes', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();

      if (res.ok && Array.isArray(data)) {
        setOutcomes(data);
        setOutcomesApproved(false);
      } else {
        alert(data.message || 'Yapay zeka analizi tamamlanamadı.');
      }
    } catch {
      alert('Yapay zeka servisine bağlanılamadı.');
    } finally {
      setIsAnalyzingAi(false);
    }
  };
  const handleExtractAnswerKeyWithAi = async () => {
    if (!questionFile) {
      alert('Yapay zeka ile cevap anahtarı çıkarmak için 1. adımda soru dosyası yüklemiş olmalısınız.');
      return;
    }
    setIsExtractingKey(true);
    try {
      const formData = new FormData();
      formData.append('file', questionFile);
      formData.append('questionCount', String(answerKeys.A.trim().length || 20));

      const res = await authFetch('/Ai/extract-answer-key', {
        method: 'POST',
        body: formData
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.answerKey) {
        setAnswerKeys(prev => ({ ...prev, A: data.answerKey }));
        setAnswerKeyApproved(false);
        alert(`Yapay zeka ${data.answerKey.length} soruluk A kitapçığı cevap anahtarını oluşturdu. Lütfen kontrol edip onaylayınız.`);
      } else {
        alert(data.message || 'Cevap anahtarı çıkarılamadı.');
      }
    } catch {
      alert('Yapay zeka servisine bağlanılamadı.');
    } finally {
      setIsExtractingKey(false);
    }
  };

  const handleGenerateExamEvaluation = async () => {
    if (!selectedCourse || !activeReportData || !reportStats) return;
    setIsGeneratingEval(true);
    try {
      const weakList = reportStats.outcomeStats
        .filter(o => o.avgRate < 50)
        .map(o => `${o.text} (%${o.avgRate})`);

      const res = await authFetch('/Ai/evaluate-exam', {
        method: 'POST',
        body: JSON.stringify({
          courseName: selectedCourse.name,
          examType: activeExamType,
          studentCount: reportStats.count,
          mean: Number(reportStats.mean),
          successRate: Number(reportStats.successRate),
          stdDev: Number(reportStats.stdDev),
          weakOutcomes: weakList
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.evaluation) {
        setAiEvalText(data.evaluation);
        const updatedExams: Record<string, Partial<Record<ExamType, SavedExamData>>> = {
          ...courseExams,
          [selectedCourse.code]: {
            ...(courseExams[selectedCourse.code] || {}),
            [activeExamType]: {
              ...activeReportData,
              aiEvaluation: data.evaluation
            }
          }
        };
        setCourseExams(updatedExams);
        await authFetch('/Grades/exam-sessions', {
          method: 'POST',
          body: JSON.stringify(updatedExams)
        });
      } else {
        alert(data.message || 'Değerlendirme oluşturulamadı.');
      }
    } catch {
      alert('Yapay zeka servisine bağlanılamadı.');
    } finally {
      setIsGeneratingEval(false);
    }
  };

  const handleSaveExamEvaluation = async () => {
    if (!selectedCourse || !activeReportData) return;
    setIsSavingEval(true);
    try {
      const updatedExams: Record<string, Partial<Record<ExamType, SavedExamData>>> = {
        ...courseExams,
        [selectedCourse.code]: {
          ...(courseExams[selectedCourse.code] || {}),
          [activeExamType]: {
            ...activeReportData,
            aiEvaluation: aiEvalText.trim()
          }
        }
      };
      const res = await authFetch('/Grades/exam-sessions', {
        method: 'POST',
        body: JSON.stringify(updatedExams)
      });
      if (res.ok) {
        setCourseExams(updatedExams);
        alert('Genel sınav değerlendirmesi kaydedildi.');
      } else {
        alert('Değerlendirme kaydedilirken bir hata oluştu.');
      }
    } catch {
      alert('Sunucu bağlantı hatası.');
    } finally {
      setIsSavingEval(false);
    }
  };

  const handleRosterUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const data = new Uint8Array(ev.target?.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: 'array' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 }) as any[][];
        const roster: Student[] = [];
        rows.forEach(r => {
          if (r.length >= 2 && r[0]) {
            const sNo = String(r[0]).trim();
            const sName = String(r[1]).trim();
            if (sNo && !sNo.toLowerCase().includes('öğrenci') && !sNo.toLowerCase().includes('ogrenci') && !sNo.toLowerCase().includes('no')) {
              roster.push({ studentNo: sNo, name: sName });
            }
          }
        });
        setClassRoster(roster);
      } catch {
        alert('Excel dosyası okunamadı. 1. sütun Öğrenci No, 2. sütun Ad Soyad olmalıdır.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleOpticUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const text = ev.target?.result as string;
      const rawLines = text.split(/\r?\n/);
      const parsed: OpticRow[] = [];

      rawLines.forEach((line, idx) => {
        if (line.trim().length === 0) return;
        const rawNo = line.substring(opticConfig.noStart - 1, opticConfig.noEnd).trim();
        const booklet = line.substring(opticConfig.bookletStart - 1, opticConfig.bookletEnd).trim().toUpperCase() || 'A';
        const rawName = line.substring(opticConfig.nameStart - 1, opticConfig.nameEnd).trim();
        const answers = line.substring(opticConfig.answersStart - 1, opticConfig.answersEnd).trim();

        parsed.push({
          id: `OPT-${idx + 1}-${Date.now()}`,
          lineNo: idx + 1,
          rawNo,
          rawName,
          answers,
          booklet
        });
      });
      setRawOptics(parsed);
    };
    reader.readAsText(file);
  };

  const handleAnswerKeyOpticUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setKeyOpticFileName(file.name);
    const reader = new FileReader();
    reader.onload = ev => {
      const text = ev.target?.result as string;
      const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
      const updatedKeys = { ...answerKeys };
      const updatedActive = { ...activeBooklets };
      let foundCount = 0;

      lines.forEach(line => {
        const booklet = line.substring(opticConfig.bookletStart - 1, opticConfig.bookletEnd).trim().toUpperCase();
        const answers = line.substring(opticConfig.answersStart - 1, opticConfig.answersEnd).trim().toUpperCase();
        if ((booklet === 'A' || booklet === 'B' || booklet === 'C' || booklet === 'D') && answers.length > 0) {
          updatedKeys[booklet] = answers;
          updatedActive[booklet] = true;
          foundCount++;
        }
      });

      if (foundCount > 0) {
        setAnswerKeys(updatedKeys);
        setActiveBooklets(updatedActive);
      } else {
        alert('Yüklenen optik kağıtta geçerli kitapçık (A, B, C, D) ve cevap anahtarı okunamadı.');
      }
    };
    reader.readAsText(file);
  };

  const handleClassicalCountChange = (count: number) => {
    const safe = Math.max(1, Math.min(20, count));
    setClassicalQuestionCount(safe);
    const defaultPt = Math.floor(100 / safe);
    setClassicalMaxPoints(Array(safe).fill(defaultPt));
  };

  const calculateOpticScore = (answers: string, booklet: string, keys = answerKeys) => {
    const key = (keys as any)[booklet] || keys.A;
    const total = key.trim().length;
    if (total === 0) return 0;
    let correct = 0;
    for (let i = 0; i < total; i++) {
      if (answers[i] && answers[i].toUpperCase() === key[i].toUpperCase()) correct++;
    }
    return Math.round((correct / total) * 100);
  };

  const proceedFromStep2 = () => {
    if (examFormat === 'optic') {
      if (!answerKeys.A.trim()) {
        alert('Lütfen en azından A kitapçığı cevap anahtarını giriniz.');
        return;
      }
      if (!answerKeyApproved) {
        alert('Değerlendirmeyi başlatmadan önce cevap anahtarını kontrol edip onaylamalısınız.');
        return;
      }
      const matched: FinalGrade[] = [];
      const uOptics: OpticRow[] = [];
      const uStudents = [...classRoster];

      const validBooklets = (['A', 'B', 'C', 'D'] as const).filter(
        bk => activeBooklets[bk] && answerKeys[bk].trim().length > 0
      );

      rawOptics.forEach(opt => {
        const isZeroOrEmpty = !opt.rawNo || /^0+$/.test(opt.rawNo);
        const idx = isZeroOrEmpty ? -1 : uStudents.findIndex(s => s.studentNo === opt.rawNo);
        const bookletUpper = (opt.booklet || '').trim().toUpperCase();
        const isInvalidBooklet = validBooklets.length > 0 && !validBooklets.includes(bookletUpper as any);

        if (idx > -1 && !isInvalidBooklet) {
          const st = uStudents[idx];
          const score = calculateOpticScore(opt.answers, bookletUpper);
          matched.push({
            studentNo: st.studentNo,
            name: st.name,
            rawScore: score,
            bonus: 0,
            finalScore: score,
            carryOverBonus: 0,
            booklet: bookletUpper,
            answers: opt.answers,
            overrideReason: ''
          });
          uStudents.splice(idx, 1);
        } else {
          uOptics.push(opt);
        }
      });
      setFinalGrades(matched);
      setUnmatchedOptics(uOptics);
      setUnmatchedStudents(uStudents);
      setSelectedMatchMap({});
      setExcludedCount(0);
      setWizardStep(3);
    } else {
      setFinalGrades(
        classRoster.map(st => ({
          studentNo: st.studentNo,
          name: st.name,
          rawScore: 0,
          bonus: 0,
          finalScore: 0,
          carryOverBonus: 0,
          booklet: 'Klasik',
          answers: '',
          questionScores: Array(classicalQuestionCount).fill(0),
          overrideReason: ''
        }))
      );
      setUnmatchedOptics([]);
      setWizardStep(4);
    }
  };

  const handleConfirmManualMatch = (optic: OpticRow) => {
    const selectedStudentNo = selectedMatchMap[optic.id];
    if (!selectedStudentNo) {
      alert('Lütfen önce listeden eşleştirilecek öğrenciyi seçiniz.');
      return;
    }
    const st = unmatchedStudents.find(s => s.studentNo === selectedStudentNo);
    if (!st) return;

    const score = calculateOpticScore(optic.answers, optic.booklet);
    setFinalGrades(prev => [
      ...prev,
      {
        studentNo: st.studentNo,
        name: st.name,
        rawScore: score,
        bonus: 0,
        finalScore: score,
        carryOverBonus: 0,
        booklet: optic.booklet,
        answers: optic.answers,
        overrideReason: ''
      }
    ]);
    setUnmatchedOptics(prev => prev.filter(o => o.id !== optic.id));
    setUnmatchedStudents(prev => prev.filter(s => s.studentNo !== selectedStudentNo));
  };

  const handleExcludeOptic = (opticId: string) => {
    setUnmatchedOptics(prev => prev.filter(o => o.id !== opticId));
    setExcludedCount(prev => prev + 1);
  };

  const handleFixOpticBooklet = (optic: OpticRow, targetBooklet: string) => {
    const matchedIdx = unmatchedStudents.findIndex(s => s.studentNo === optic.rawNo);
    if (matchedIdx > -1) {
      const st = unmatchedStudents[matchedIdx];
      const score = calculateOpticScore(optic.answers, targetBooklet);
      setFinalGrades(prev => [
        ...prev,
        {
          studentNo: st.studentNo,
          name: st.name,
          rawScore: score,
          bonus: 0,
          finalScore: score,
          carryOverBonus: 0,
          booklet: targetBooklet,
          answers: optic.answers,
          overrideReason: ''
        }
      ]);
      setUnmatchedOptics(prev => prev.filter(o => o.id !== optic.id));
      setUnmatchedStudents(prev => prev.filter(s => s.studentNo !== st.studentNo));
    } else {
      setUnmatchedOptics(prev =>
        prev.map(o => (o.id === optic.id ? { ...o, booklet: targetBooklet } : o))
      );
    }
  };

  const handleQuestionScoreChange = (studentNo: string, qIdx: number, val: string) => {
    const maxPt = classicalMaxPoints[qIdx] || 100;
    const num = Math.min(maxPt, Math.max(0, parseInt(val, 10) || 0));
    setFinalGrades(prev =>
      prev.map(g => {
        if (g.studentNo !== studentNo) return g;
        const updatedScores = [...(g.questionScores || Array(classicalQuestionCount).fill(0))];
        updatedScores[qIdx] = num;
        const sum = updatedScores.reduce((a, b) => a + b, 0);
        const { finalScore, carryOverBonus } = computeScores(sum, g.bonus);
        return { ...g, questionScores: updatedScores, rawScore: sum, finalScore, carryOverBonus };
      })
    );
  };

  const handleBonusChange = (studentNo: string, bonusVal: number, autoReason?: string) => {
    setFinalGrades(prev =>
      prev.map(x => {
        if (x.studentNo !== studentNo) return x;
        const { finalScore, carryOverBonus } = computeScores(x.rawScore, bonusVal);
        return {
          ...x,
          bonus: bonusVal,
          finalScore,
          carryOverBonus,
          overrideReason: autoReason ? autoReason : bonusVal === 0 ? '' : x.overrideReason
        };
      })
    );
  };

  const getVizeCarryOverForStudent = (studentNo: string): number => {
    if (!selectedCourse || activeExamType === 'Vize') return 0;
    const vizeExam = courseExams[selectedCourse.code]?.['Vize'];
    if (!vizeExam) return 0;
    const st = vizeExam.grades.find(g => g.studentNo === studentNo);
    return st?.carryOverBonus || 0;
  };

  const addOutcome = () => {
    if (!newOutcomeText.trim()) return;
    setOutcomes(prev => [...prev, { id: `OC${Date.now()}`, text: newOutcomeText.trim(), questions: [] }]);
    setNewOutcomeText('');
  };

  const toggleOutcomeQuestion = (outcomeId: string, qNo: number) => {
    setOutcomes(prev =>
      prev.map(o => {
        if (o.id !== outcomeId) return o;
        const exists = o.questions.includes(qNo);
        return { ...o, questions: exists ? o.questions.filter(q => q !== qNo) : [...o.questions, qNo] };
      })
    );
  };

  const totalQuestionCount = examFormat === 'optic' ? answerKeys.A.trim().length : classicalQuestionCount;

  const handleFinishAndSave = async () => {
    if (!selectedCourse) return;
    if (outcomes.length > 0 && !outcomesApproved) {
      alert('Lütfen kaydetmeden önce "Soru–Çıktı Eşleştirmelerini Onaylıyorum" kutucuğunu işaretleyiniz.');
      return;
    }

    const missingReason = finalGrades.find(g => g.bonus !== 0 && !g.overrideReason.trim());
    if (missingReason) {
      alert(`${missingReason.studentNo} - ${missingReason.name} için yapılan not değişikliğinin nedenini (4. Adımda) yazmalısınız.`);
      setWizardStep(4);
      return;
    }

    setIsSaving(true);
    const payload = finalGrades.map(d => ({
      studentNo: d.studentNo,
      courseId: selectedCourse.code,
      examType: activeExamType,
      score: d.rawScore,
      finalScore: d.finalScore,
      isOverridden: d.bonus !== 0,
      overrideReason:
        d.carryOverBonus > 0
          ? `${d.overrideReason} (+${d.carryOverBonus} puan devretti)`
          : d.overrideReason || '',
      evaluatorId: `${currentUser.title} ${currentUser.name}`
    }));

    try {
      await authFetch('/Grades/save-bulk', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      const prevSaved = courseExams[selectedCourse.code]?.[activeExamType];
      const updatedExams: Record<string, Partial<Record<ExamType, SavedExamData>>> = {
        ...courseExams,
        [selectedCourse.code]: {
          ...(courseExams[selectedCourse.code] || {}),
          [activeExamType]: {
            id: prevSaved?.id,
            examType: activeExamType,
            format: examFormat,
            grades: finalGrades,
            answerKeys,
            bookletMaps,
            classicalMaxPoints,
            outcomes,
            reportStatus: prevSaved?.reportStatus || 'Taslak',
            revisionNote: prevSaved?.revisionNote
          }
        }
      };

      await authFetch('/Grades/exam-sessions', {
        method: 'POST',
        body: JSON.stringify(updatedExams)
      });

      setCourseExams(updatedExams);
      setInspectedStudentNo('');
      setViewMode('report');
    } catch {
      alert('Sunucu bağlantı hatası.');
    } finally {
      setIsSaving(false);
    }
  };

  const getExamStats = (exam: SavedExamData) => {
    const grades = exam.grades;
    if (grades.length === 0) return null;
    const scores = grades.map(g => g.finalScore).sort((a, b) => a - b);
    const count = scores.length;
    const mean = scores.reduce((a, b) => a + b, 0) / count;
    const median =
      count % 2 !== 0
        ? scores[Math.floor(count / 2)]
        : (scores[Math.floor(count / 2) - 1] + scores[Math.floor(count / 2)]) / 2;
    const stdDev = Math.sqrt(scores.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / count);
    const successRate = (scores.filter(s => s >= 50).length / count) * 100;

    const buckets = Array(10).fill(0);
    scores.forEach(s => {
      const idx = Math.min(9, Math.floor(s / 10));
      buckets[idx]++;
    });

    const qStats: { qNo: number; rate: number }[] = [];
    const qCount = exam.format === 'optic' ? exam.answerKeys.A.trim().length : exam.classicalMaxPoints.length;

    for (let i = 0; i < qCount; i++) {
      if (exam.format === 'optic') {
        const aQNo = i + 1;
        let correct = 0;
        grades.forEach(g => {
          const bk = (g.booklet || 'A').toUpperCase();
          const k = (exam.answerKeys as any)[bk] || exam.answerKeys.A;
          let qIdx = i;
          if (bk === 'B' || bk === 'C' || bk === 'D') {
            const mapArr = exam.bookletMaps?.[bk];
            if (mapArr && mapArr.length > 0) {
              const found = mapArr.findIndex(mappedA => mappedA === aQNo);
              if (found !== -1) qIdx = found;
            }
          }
          if (g.answers[qIdx] && g.answers[qIdx].toUpperCase() === k[qIdx]?.toUpperCase()) correct++;
        });
        qStats.push({ qNo: aQNo, rate: Math.round((correct / count) * 100) });
      }
     else {
        const maxPt = exam.classicalMaxPoints[i] || 1;
        const avgPt = grades.reduce((acc, g) => acc + (g.questionScores?.[i] || 0), 0) / count;
        qStats.push({ qNo: i + 1, rate: Math.round((avgPt / maxPt) * 100) });
      }
    }

    const outcomeStats = exam.outcomes
      .map(oc => {
        if (oc.questions.length === 0) return { ...oc, avgRate: 0 };
        const sumRates = oc.questions.reduce((acc, qNo) => acc + (qStats.find(q => q.qNo === qNo)?.rate || 0), 0);
        return { ...oc, avgRate: Math.round(sumRates / oc.questions.length) };
      })
      .sort((a, b) => a.avgRate - b.avgRate);

    const studentsWithCarryOver = grades.filter(g => g.carryOverBonus > 0);

    return {
      count,
      meanNum: mean,
      mean: mean.toFixed(1),
      median: median.toFixed(1),
      stdDev: stdDev.toFixed(1),
      min: scores[0],
      max: scores[count - 1],
      successRate: successRate.toFixed(1),
      buckets,
      qStats,
      outcomeStats,
      qCount,
      studentsWithCarryOver
    };
  };

  const getSampleExamPapers = (exam: SavedExamData, meanNum: number, n: number) => {
    const safeN = Math.max(1, Math.min(n, exam.grades.length));
    const sortedDesc = [...exam.grades].sort((a, b) => b.finalScore - a.finalScore);
    const highest = sortedDesc.slice(0, safeN);

    const sortedAsc = [...exam.grades].sort((a, b) => a.finalScore - b.finalScore);
    const lowest = sortedAsc.slice(0, safeN);

    const sortedByMean = [...exam.grades].sort(
      (a, b) => Math.abs(a.finalScore - meanNum) - Math.abs(b.finalScore - meanNum)
    );
    const average = sortedByMean.slice(0, safeN);

    return { highest, average, lowest };
  };

  const renderSamplePaperCard = (st: FinalGrade, exam: SavedExamData, qCount: number, tag: string, accentColor: string) => (
    <div key={`${tag}-${st.studentNo}`} className="print-card" style={{ ...styles.samplePaperCard, borderTopColor: accentColor }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
        <div>
          <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0b1f3a' }}>{st.name}</div>
          <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
            No: <code>{st.studentNo}</code> • Kitapçık: <strong>{st.booklet}</strong>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '1.15rem', fontWeight: 700, color: accentColor }}>{st.finalScore}</div>
          <div style={{ fontSize: '0.68rem', color: '#64748b' }}>Ham: {st.rawScore}{st.bonus !== 0 ? ` (${st.bonus > 0 ? `+${st.bonus}` : st.bonus})` : ''}</div>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
        {Array.from({ length: qCount }, (_, i) => {
          if (exam.format === 'optic') {
            const key = (exam.answerKeys as any)[st.booklet] || exam.answerKeys.A;
            const ans = st.answers[i] || '-';
            const correctAns = key[i] || '-';
            const ok = ans.toUpperCase() === correctAns.toUpperCase();
            return (
              <div
                key={i}
                title={`Soru ${i + 1} | Öğrenci: ${ans} | Doğru: ${correctAns}`}
                style={{
                  padding: '3px 6px',
                  borderRadius: '3px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  backgroundColor: ok ? '#dcfce7' : '#fee2e2',
                  color: ok ? '#166534' : '#991b1b'
                }}
              >
                {i + 1}:{ans}
              </div>
            );
          }
          return (
            <div key={i} style={{ padding: '3px 6px', borderRadius: '3px', fontSize: '0.72rem', fontWeight: 700, backgroundColor: '#f1f5f9', color: '#0b1f3a' }}>
              S{i + 1}:{st.questionScores?.[i] ?? 0}/{exam.classicalMaxPoints[i]}
            </div>
          );
        })}
      </div>
    </div>
  );

  const handleExportRealExcel = (exam: SavedExamData, course: Course) => {
    const stats = getExamStats(exam);
    if (!stats) return;
    const wb = XLSX.utils.book_new();

    const summaryAoA = [
      ['T.C. SELÇUK ÜNİVERSİTESİ — TEKNOLOJİ FAKÜLTESİ'],
      ['SINAV BAŞARISI ANALİZ VE DEĞERLENDİRME RAPORU'],
      [],
      ['Bölüm', course.department, 'Rapor Tarihi', new Date().toLocaleDateString('tr-TR')],
      ['Ders Kodu / Adı', `${course.code} - ${course.name}`, 'Sınav Türü', exam.examType],
      ['Öğretim Elemanı', course.instructor, 'Sınav Formatı', exam.format === 'classical' ? 'Klasik' : 'Optik'],
      [],
      ['İSTATİSTİK ÖZETİ', 'DEĞER'],
      ['Katılan Öğrenci Sayısı', stats.count],
      ['Sınıf Ortalaması', Number(stats.mean)],
      ['Medyan', Number(stats.median)],
      ['Standart Sapma', Number(stats.stdDev)],
      ['Başarı Oranı (>=50)', `%${stats.successRate}`],
      ['En Düşük / En Yüksek Not', `${stats.min} / ${stats.max}`]
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoA);
    wsSummary['!cols'] = [{ wch: 24 }, { wch: 38 }, { wch: 18 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ozet_Rapor');

    const gradeRows = exam.grades.map((g, i) => ({
      'Sıra': i + 1,
      'Öğrenci No': g.studentNo,
      'Ad Soyad': g.name,
      'Kitapçık': g.booklet,
      'Ham Puan': g.rawScore,
      'Ek Puan': g.bonus,
      'Kesin Not': g.finalScore,
      'Durum': g.finalScore >= 50 ? 'Başarılı' : 'Başarısız',
      'Devreden Artı': g.carryOverBonus || 0,
      'Değişiklik Nedeni': g.overrideReason || '-'
    }));
    const wsGrades = XLSX.utils.json_to_sheet(gradeRows);
    wsGrades['!cols'] = [
      { wch: 6 }, { wch: 14 }, { wch: 28 }, { wch: 10 },
      { wch: 10 }, { wch: 10 }, { wch: 11 }, { wch: 12 }, { wch: 14 }, { wch: 28 }
    ];
    XLSX.utils.book_append_sheet(wb, wsGrades, 'Ogrenci_Notlari');

    const qRows = stats.qStats.map(q => ({ 'Soru': `Soru ${q.qNo}`, 'Başarı Oranı (%)': q.rate }));
    const wsQ = XLSX.utils.json_to_sheet(qRows);
    wsQ['!cols'] = [{ wch: 14 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, wsQ, 'Soru_Analizi');

    if (stats.outcomeStats.length > 0) {
      const ocRows = stats.outcomeStats.map((o, i) => ({
        'No': `ÖÇ-${i + 1}`,
        'Öğrenme Çıktısı': o.text,
        'İlgili Sorular': o.questions.join(', ') || '-',
        'Başarı (%)': o.avgRate,
        'Durum': o.avgRate >= 50 ? 'Yeterli' : 'İyileştirme Gerekli'
      }));
      const wsOc = XLSX.utils.json_to_sheet(ocRows);
      wsOc['!cols'] = [{ wch: 8 }, { wch: 52 }, { wch: 18 }, { wch: 12 }, { wch: 20 }];
      XLSX.utils.book_append_sheet(wb, wsOc, 'Ogrenme_Ciktilari');
    }

    XLSX.writeFile(wb, `${course.code}_${exam.examType}_Analiz_Raporu.xlsx`);
  };

  const currentCourseData = selectedCourse ? courseExams[selectedCourse.code] || {} : {};
  const isTermEvalUnlocked = Boolean(currentCourseData['Vize'] && (currentCourseData['Final'] || currentCourseData['Bütünleme']));
  const activeReportData = currentCourseData[activeExamType];

  useEffect(() => {
    if (viewMode === 'report') {
      setAiEvalText(activeReportData?.aiEvaluation || '');
    }
  }, [viewMode, selectedCourse?.code, activeExamType, activeReportData?.aiEvaluation]);
  const reportStats = activeReportData ? getExamStats(activeReportData) : null;

  if (!currentUser) return null;

  const visibleAnnouncements = announcements.filter(a => {
    const targetDept = a.targetDepartment || 'Tüm Bölümler';
    const deptMatch = targetDept === 'Tüm Bölümler' || normalizeTr(targetDept) === normalizeTr(currentUser.department);
    const groupMatch = isAssistant
      ? a.targetGroup === 'Tüm Akademisyenler' || a.targetGroup === 'Yardımcı Öğretim Elemanları'
      : a.targetGroup === 'Tüm Akademisyenler';
    return deptMatch && groupMatch;
  });

  const navItemStyle = (tab: MainTab) =>
    mainTab === tab
      ? isMobile ? styles.sidebarBtnMobileActive : styles.sidebarBtnActive
      : isMobile ? styles.sidebarBtnMobile : styles.sidebarBtn;

  return (
    <>
      <style>{`
        @media print {
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          header, aside, .no-print { display: none !important; }
          body, html { background: #ffffff !important; margin: 0 !important; padding: 0 !important; }
          .print-main { padding: 0 !important; margin: 0 !important; width: 100% !important; overflow: visible !important; }
          .print-card { break-inside: avoid; box-shadow: none !important; border: 1px solid #cbd5e1 !important; margin-bottom: 14px !important; }
        }
      `}</style>

      <div className={`su-shell ${isMobile ? 'su-shell-mobile' : ''}`}>
        {!isMobile ? (
          <aside className="su-sidebar no-print">
            <div className="su-sidebar-brand" onClick={() => { setMainTab('courses'); setViewMode('courses'); setSelectedCourse(null); }}>
              <img src={selcukLogo} alt="Selçuk Üniversitesi" className="su-sidebar-logo" />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.94rem', fontWeight: 700, color: '#ffffff', lineHeight: 1.2 }}>Sınav Analiz Sistemi</div>
                <div style={{ fontSize: '0.7rem', color: '#d4a024', fontWeight: 600, marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {isAssistant ? 'Yardımcı Öğr. Elemanı' : 'Öğretim Elemanı'}
                </div>
              </div>
            </div>

            <nav className="su-sidebar-nav">
              <div className="su-sidebar-section">Akademik Portal</div>
              <button
                onClick={() => { setMainTab('courses'); setViewMode('courses'); setSelectedCourse(null); }}
                className={`su-nav-btn ${mainTab === 'courses' ? 'active' : ''}`}
              >
                <IconBook /><span>Derslerim & Sınavlar</span>
              </button>
              {!isAssistant && (
                <button
                  onClick={() => setMainTab('assistants')}
                  className={`su-nav-btn ${mainTab === 'assistants' ? 'active' : ''}`}
                >
                  <IconUsers /><span>Yardımcı Öğr. Elemanı</span>
                </button>
              )}
              <button
                onClick={() => setMainTab('announcements')}
                className={`su-nav-btn ${mainTab === 'announcements' ? 'active' : ''}`}
              >
                <IconMegaphone />
                <span style={{ flex: 1 }}>Duyurular</span>
                {visibleAnnouncements.length > 0 && (
                  <span style={{ background: 'rgba(212,160,36,0.22)', color: '#fbbf24', fontSize: '0.7rem', fontWeight: 700, padding: '1px 7px', borderRadius: '999px' }}>
                    {visibleAnnouncements.length}
                  </span>
                )}
              </button>
              <button
                onClick={() => setMainTab('logs')}
                className={`su-nav-btn ${mainTab === 'logs' ? 'active' : ''}`}
              >
                <IconLogSmall /><span>İşlem Kayıtları</span>
              </button>
            </nav>

            <div className="su-sidebar-footer">
              <button
                onClick={() => setMainTab('profile')}
                className={`su-user-card ${mainTab === 'profile' ? 'active' : ''}`}
                title="Profil ve Hesap Ayarları"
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
            <div style={styles.headerLeft} onClick={() => { setMainTab('courses'); setViewMode('courses'); setSelectedCourse(null); }}>
              <img src={selcukLogo} alt="Selçuk Üniversitesi" style={styles.headerLogo} />
              <div style={styles.headerTitleBox}>
                <h1 style={{ ...styles.headerSystemTitle, fontSize: '0.94rem' }}>Sınav Analiz Sistemi</h1>
                <span style={styles.headerUniversityTitle}>{isAssistant ? 'Yardımcı Öğr. Elemanı' : 'Öğretim Elemanı'}</span>
              </div>
            </div>
            <div style={styles.headerRight}>
              <button onClick={() => setMainTab('profile')} style={styles.profileHeaderBtn}>
                <div style={styles.avatarBadge}>{currentUser.name.charAt(0)}</div>
              </button>
              <button onClick={handleLogout} style={styles.backButton}>Çıkış</button>
            </div>
          </header>
        )}

        <div className="su-workspace">
          {isMobile && (
            <div style={styles.sidebarMobile} className="no-print">
              <button onClick={() => { setMainTab('courses'); setViewMode('courses'); setSelectedCourse(null); }} style={navItemStyle('courses')}><IconBook /><span>Dersler</span></button>
              {!isAssistant && <button onClick={() => setMainTab('assistants')} style={navItemStyle('assistants')}><IconUsers /><span>Yardımcı</span></button>}
              <button onClick={() => setMainTab('announcements')} style={navItemStyle('announcements')}><IconMegaphone /><span>Duyurular</span></button>
              <button onClick={() => setMainTab('logs')} style={navItemStyle('logs')}><IconLogSmall /><span>Loglar</span></button>
            </div>
          )}

          <div className={`su-topbar no-print ${isMobile ? 'su-topbar-mobile' : ''}`}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              {mainTab === 'courses' && selectedCourse ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (viewMode === 'course_hub') {
                        setViewMode('courses');
                        setSelectedCourse(null);
                      } else {
                        setViewMode('course_hub');
                      }
                    }}
                    style={styles.backNavBtn}
                  >
                    ← {viewMode === 'course_hub' ? 'Derslerime Dön' : 'Ders Merkezine Dön'}
                  </button>
                  <div style={{ ...styles.breadcrumb, marginBottom: 0 }}>
                    <span style={styles.crumbLink} onClick={() => { setViewMode('courses'); setSelectedCourse(null); }}>Derslerim</span>
                    <span>/</span>
                    <span style={styles.crumbLink} onClick={() => setViewMode('course_hub')}>{selectedCourse.code}</span>
                    {viewMode === 'wizard' && <><span>/</span><strong>{activeExamType}</strong></>}
                    {viewMode === 'assessment_entry' && <><span>/</span><strong>{activeExamType} Not Listesi</strong></>}
                    {viewMode === 'report' && <><span>/</span><strong>{activeExamType} Raporu</strong></>}
                    {viewMode === 'term_eval' && <><span>/</span><strong>Dönem Değerlendirme</strong></>}
                  </div>
                </>
              ) : (
                <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#0f172a' }}>
                  T.C. Selçuk Üniversitesi <span style={{ color: '#94a3b8', margin: '0 6px' }}>•</span> <span style={{ color: '#526071', fontWeight: 500 }}>Teknoloji Fakültesi</span>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#334155', background: '#f1f5f9', border: '1px solid #e2e8f0', padding: '4px 10px', borderRadius: '999px' }}>
                {currentUser.department}
              </span>
            </div>
          </div>

          <main className={`su-main print-main ${isMobile ? 'su-main-mobile' : ''}`}>
            {mainTab === 'logs' && (
              <div>
                <h2 style={styles.pageTitle}>İşlem Kayıtları</h2>
                
                <AuditLogPanel title="İşlem Kayıtlarım (ve Yardımcı İşlemleri)" />
              </div>
            )}

            {mainTab === 'assistants' && !isAssistant && (
              <div>
                <h2 style={styles.pageTitle}>Yardımcı Öğretim Elemanı Atama</h2>
                

                <div style={styles.adminCard}>
                  <h3 style={styles.cardTitle}>Yeni Yardımcı Öğretim Elemanı Ata</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '1rem', alignItems: 'end' }}>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Ders</label>
                      <select value={newAssistant.courseCode} onChange={e => setNewAssistant({ ...newAssistant, courseCode: e.target.value })} style={styles.input}>
                        <option value="">Seçiniz...</option>
                        {myCourses.map(c => <option key={c.id} value={c.code}>{c.code} - {c.name}</option>)}
                      </select>
                    </div>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Ad Soyad</label>
                      <input type="text" value={newAssistant.name} onChange={e => setNewAssistant({ ...newAssistant, name: e.target.value })} placeholder="Örn: Ali Yılmaz" style={styles.input} />
                    </div>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Kurumsal E-Posta</label>
                      <input type="email" value={newAssistant.email} onChange={e => setNewAssistant({ ...newAssistant, email: e.target.value })} placeholder="ali@selcuk.edu.tr" style={styles.input} />
                    </div>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Unvan</label>
                      <input type="text" value="Yardımcı Öğretim Elemanı" readOnly style={{ ...styles.input, backgroundColor: '#f1f5f9', color: '#475569', fontWeight: 600 }} />
                    </div>
                    <div style={styles.formGroup}>
                      <button onClick={handleAddAssistant} style={styles.primaryBtn}>Yetki Ver</button>
                    </div>
                  </div>
                </div>

                <div style={{ ...styles.adminCard, marginTop: '1.5rem' }}>
                  <h3 style={styles.cardTitle}>Atanmış Yardımcı Öğretim Elemanları ({assistants.length})</h3>
                  <table style={styles.table}>
                    <thead><tr><th style={styles.th}>Ders</th><th style={styles.th}>Ad Soyad</th><th style={styles.th}>Unvan</th><th style={styles.th}>E-Posta</th><th style={styles.th}>İşlem</th></tr></thead>
                    <tbody>
                      {assistants.length === 0 ? (
                        <tr><td colSpan={5} style={styles.emptyText}>Henüz atanmış yardımcı öğretim elemanı bulunmamaktadır.</td></tr>
                      ) : assistants.map(a => (
                        <tr key={a.id}>
                          <td style={styles.td}><strong>{a.courseCode}</strong></td>
                          <td style={styles.td}>{a.name}</td>
                          <td style={styles.td}><span style={styles.codeBadge}>{a.title}</span></td>
                          <td style={styles.td}>{a.email}</td>
                          <td style={styles.td}><button onClick={() => handleRemoveAssistant(a.id)} style={styles.dangerBtnSmall}>Yetkiyi Kaldır</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {mainTab === 'announcements' && (
              <div>
                <h2 style={styles.pageTitle}>Kurumsal Duyurular</h2>
                

                <div style={styles.adminCard}>
                  {visibleAnnouncements.length === 0 ? (
                    <p style={styles.emptyText}>Görüntülenecek duyuru bulunmamaktadır.</p>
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

            {mainTab === 'profile' && (
              <div>
                <h2 style={styles.pageTitle}>Profil ve Hesap Bilgileri</h2>
                
                <ProfileSection user={currentUser} />
              </div>
            )}

            {mainTab === 'courses' && (
              <>


                {viewMode === 'courses' && (
                  <div>
                    <div style={styles.summaryRow}>
                      <div>
                        <h2 style={styles.pageTitle}>Verilen Dersler</h2>
                        
                      </div>
                      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <div style={styles.statBadge}>Bölüm: <strong>{currentUser.department}</strong></div>
                        <div style={styles.statBadge}>Toplam Ders: <strong>{myCourses.length}</strong></div>
                        {!isAssistant && (
                          <button onClick={() => setIsAddCourseModalOpen(true)} style={styles.primaryBtn}>Yeni Ders Ekle</button>
                        )}
                      </div>
                    </div>

                    <div style={styles.courseGrid}>
                      {myCourses.length === 0 ? (
                        <div style={styles.adminCard}><p style={styles.emptyText}>Üzerinize atanmış aktif ders bulunmamaktadır.</p></div>
                      ) : myCourses.map(c => {
                        const cSessions = courseExams[c.code] || {};
                        const coreDone = (['Vize', 'Final', 'Bütünleme'] as ExamType[]).filter(t => Boolean(cSessions[t])).length;
                        const totalEntered = Object.keys(cSessions).length;
                        const pct = Math.min(100, Math.round((coreDone / 2) * 100));
                        return (
                          <div key={c.id} className="su-card-hover" style={styles.courseCard} onClick={() => { setSelectedCourse(c); setViewMode('course_hub'); }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '6px' }}>
                              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                <span style={styles.codeBadge}>{c.code}</span>
                                <span style={c.source === 'Bologna' ? styles.bolognaBadge : styles.manualBadge}>
                                  {c.source === 'Bologna' ? 'Bologna' : 'Manuel'}
                                </span>
                              </div>
                              <span style={{ fontSize: '0.73rem', color: '#475569', background: '#f1f5f9', padding: '2px 8px', borderRadius: '999px', fontWeight: 600 }}>{c.ects} AKTS</span>
                            </div>
                            <h3 style={{ margin: '0 0 12px 0', fontSize: '1.03rem', fontWeight: 700, color: '#0b1b32', lineHeight: 1.35, minHeight: '42px' }}>{c.name}</h3>
                            <div style={{ marginBottom: '12px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.73rem', color: '#64748b', marginBottom: '5px' }}>
                                <span>Değerlendirme Durumu</span>
                                <strong style={{ color: totalEntered > 0 ? '#15803d' : '#64748b' }}>
                                  {totalEntered > 0 ? `${totalEntered} Oturum Kayıtlı` : 'Henüz Girilmedi'}
                                </strong>
                              </div>
                              <div style={{ height: '5px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                                <div style={{ height: '100%', width: `${pct}%`, background: pct >= 100 ? '#15803d' : '#0b1b32', borderRadius: '999px', transition: 'width 0.3s ease' }} />
                              </div>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                              <span style={{ fontSize: '0.76rem', color: '#64748b' }}>{c.department}</span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                {canManageCourse(c) && (
                                  <button onClick={e => handleDeleteManualCourse(e, c)} style={styles.dangerBtnSmall}>Sil</button>
                                )}
                                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0b1b32' }}>Yönet ›</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {viewMode === 'course_hub' && selectedCourse && (
                  <div>
                    <div style={{ marginBottom: '1.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                        <span style={styles.codeBadge}>{selectedCourse.code}</span>
                        <span style={{ fontSize: '0.78rem', color: '#526071', fontWeight: 600 }}>{selectedCourse.ects} AKTS • {selectedCourse.department}</span>
                      </div>
                      <h2 style={styles.pageTitle}>{selectedCourse.name}</h2>
                    </div>

                    <div style={styles.sectionHeaderRow}>
                      <h3 style={styles.sectionHeading}>Sınav Oturumları</h3>
                      
                    </div>

                    <div style={styles.hubGrid}>
                      {(['Vize', 'Final', 'Bütünleme'] as ExamType[]).map(type => {
                        const saved = currentCourseData[type];
                        const status = saved?.reportStatus || 'Taslak';
                        return (
                          <div key={type} className="su-card-hover" style={styles.hubCard}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: '0.6rem' }}>
                              <span style={styles.hubCategoryTag}>SINAV OTURUMU</span>
                              {saved && (
                                <span style={{
                                  padding: '2px 8px', borderRadius: 4, fontSize: '0.72rem', fontWeight: 700,
                                  background: status === 'Onaylandı' ? '#dcfce7' : status === 'Revizyon İstendi' ? '#fee2e2' : status === 'Gönderildi' ? '#dbeafe' : '#f1f5f9',
                                  color: status === 'Onaylandı' ? '#166534' : status === 'Revizyon İstendi' ? '#991b1b' : status === 'Gönderildi' ? '#1e40af' : '#475569'
                                }}>
                                  {status}
                                </span>
                              )}
                            </div>
                            <h3 style={{ margin: '0 0 0.35rem 0', color: '#0b1f3a', fontSize: '1.08rem', width: '100%' }}>{type}</h3>
                            {saved ? (
                              <>
                                <div style={{ fontSize: '0.78rem', color: '#15803d', fontWeight: 600, marginBottom: '0.85rem', width: '100%' }}>
                                  {saved.format === 'classical' ? 'Klasik' : 'Optik'} • {saved.grades.length} Öğrenci
                                </div>
                                {status === 'Revizyon İstendi' && saved.revisionNote && (
                                  <div style={{ fontSize: '0.76rem', color: '#b91c1c', backgroundColor: '#fef2f2', border: '1px solid #fecaca', padding: '6px 8px', borderRadius: 4, marginBottom: '0.85rem', width: '100%' }}>
                                    <strong>Revizyon Notu:</strong> {saved.revisionNote}
                                  </div>
                                )}
                              </>
                            ) : (
                              <div style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: '1rem', width: '100%' }}>Henüz sınav girilmedi</div>
                            )}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: 'auto', width: '100%' }}>
                              {saved ? (
                                <>
                                  <button onClick={() => { setActiveExamType(type); setViewMode('report'); }} style={styles.primaryBtnSmall}>Raporu Gör</button>
                                  <button onClick={() => openEditExam(type)} style={styles.secondaryBtnSmall}>Düzenle</button>
                                  <button onClick={() => startExamWizard(type)} style={styles.secondaryBtnSmall}>Yeniden Yükle</button>
                                  {(status === 'Taslak' || status === 'Revizyon İstendi') && (
                                    <button
                                      onClick={() => handleSubmitReport(selectedCourse.code, type)}
                                      style={{ ...styles.primaryBtnSmall, backgroundColor: '#15803d', width: '100%', marginTop: '4px' }}
                                    >
                                      Bölüm Başkanlığına Gönder
                                    </button>
                                  )}
                                </>
                              ) : (
                                <button onClick={() => startExamWizard(type)} style={styles.primaryBtnSmall}>Sınav Oluştur</button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div style={{ ...styles.sectionHeaderRow, marginTop: '1.75rem' }}>
                      <h3 style={styles.sectionHeading}>Ders İçi Değerlendirmeler</h3>
                      
                    </div>

                    <div style={styles.hubGrid}>
                      {(['Quiz', 'Ödev', 'Proje'] as ExamType[]).map(type => {
                        const saved = currentCourseData[type];
                        const avgScore = saved && saved.grades.length > 0
                          ? (saved.grades.reduce((a, b) => a + b.finalScore, 0) / saved.grades.length).toFixed(1)
                          : null;
                        return (
                          <div key={type} className="su-card-hover" style={styles.hubCard}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: '0.6rem' }}>
                              <span style={styles.hubCategoryTag}>NOT LİSTESİ</span>
                              {saved && <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#15803d' }}>Ort: {avgScore}</span>}
                            </div>
                            <h3 style={{ margin: '0 0 0.35rem 0', color: '#0b1f3a', fontSize: '1.08rem', width: '100%' }}>{type}</h3>
                            <div style={{ fontSize: '0.78rem', color: saved ? '#334155' : '#64748b', marginBottom: '1rem', width: '100%' }}>
                              {saved ? `${saved.grades.length} öğrencinin puanı kayıtlı` : 'Excel sınıf listesi ile puan yükleyiniz'}
                            </div>
                            <div style={{ display: 'flex', gap: '6px', marginTop: 'auto', width: '100%' }}>
                              <button onClick={() => startAssessmentEntry(type)} style={saved ? styles.secondaryBtnSmall : styles.primaryBtnSmall}>
                                {saved ? 'Not Listesini Düzenle' : 'Not Listesi Yükle / Gir'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div
                      style={{
                        ...styles.termBannerCard,
                        opacity: isTermEvalUnlocked ? 1 : 0.65,
                        cursor: isTermEvalUnlocked ? 'pointer' : 'not-allowed'
                      }}
                      onClick={() => isTermEvalUnlocked && setViewMode('term_eval')}
                    >
                      <div>
                        <span style={styles.hubCategoryTag}>GENEL ANALİZ</span>
                        <h3 style={{ margin: '0.2rem 0 0.25rem 0', color: '#0b1f3a', fontSize: '1.02rem' }}>Dönem Sonu Ağırlıklı Değerlendirme</h3>
                        <p style={{ fontSize: '0.8rem', color: '#526071', margin: 0 }}>
                          {isTermEvalUnlocked
                            ? 'Vize, Final/Bütünleme ve ders içi değerlendirme ağırlıklarını belirleyip dönem ortalamalarını görüntüleyin.'
                            : 'Vize ve Final (veya Bütünleme) sınavları kaydedildiğinde aktif olur.'}
                        </p>
                      </div>
                      <button type="button" disabled={!isTermEvalUnlocked} style={styles.goldBtn}>
                        Dönem Tablosunu Aç ›
                      </button>
                    </div>
                  </div>
                )}

                {viewMode === 'assessment_entry' && selectedCourse && (
                  <div style={styles.adminCard}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem', borderBottom: '1px solid #eef2f6', paddingBottom: '1rem' }}>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700, color: '#0b1f3a' }}>
                          {selectedCourse.code} — {activeExamType} Not Listesi Yükleme
                        </h3>
                        <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.82rem', color: '#526071' }}>
                          1. sütun <strong>Öğrenci No</strong>, 2. sütun <strong>Ad Soyad</strong>, 3. sütun <strong>Puan</strong> olacak şekilde sınıf listesini (.xlsx) yükleyin.
                        </p>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>Aktarım / Hedef:</label>
                        <select
                          value={assessmentTarget}
                          onChange={e => setAssessmentTarget(e.target.value as any)}
                          style={{ ...styles.smallSelect, minWidth: '230px' }}
                        >
                          <option value="none">Bağımsız Değerlendirme (Dönem Ortalamasına Katkı)</option>
                          <option value="Vize">Vize Sınavına Puan Olarak Aktar</option>
                          <option value="Final">Final Sınavına Puan Olarak Aktar</option>
                          <option value="Bütünleme">Bütünleme Sınavına Puan Olarak Aktar</option>
                        </select>
                      </div>
                    </div>

                    <div style={{ ...styles.uploadBox, marginBottom: '1.25rem', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                      <div>
                        <strong style={{ color: '#0b1f3a' }}>Sınıf Not Listesi (.xlsx / .csv)</strong>
                        <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px' }}>
                          {assessmentFileName ? `Yüklenen dosya: ${assessmentFileName} (${finalGrades.length} öğrenci)` : 'Sistem 3. sütundaki puanları otomatik çeker; aşağıdan da düzenleyebilirsiniz.'}
                        </div>
                      </div>
                      <input type="file" accept=".xlsx,.xls,.csv" onChange={handleAssessmentExcelUpload} />
                    </div>

                    {finalGrades.length > 0 && (
                      <div style={{ maxHeight: '420px', overflow: 'auto', border: '1px solid #dbe2ea', borderRadius: '6px' }}>
                        <table style={styles.table}>
                          <thead>
                            <tr>
                              <th style={{ ...styles.th, width: '60px' }}>Sıra</th>
                              <th style={{ ...styles.th, width: '150px' }}>Öğrenci No</th>
                              <th style={styles.th}>Ad Soyad</th>
                              <th style={{ ...styles.th, width: '140px' }}>{activeExamType} Puanı</th>
                            </tr>
                          </thead>
                          <tbody>
                            {finalGrades.map((g, idx) => (
                              <tr key={g.studentNo}>
                                <td style={styles.td}>{idx + 1}</td>
                                <td style={styles.td}><code>{g.studentNo}</code></td>
                                <td style={styles.td}><strong>{g.name}</strong></td>
                                <td style={styles.td}>
                                  <NumberInput
                                    min={0}
                                    max={100}
                                    value={g.finalScore}
                                    onChange={val => handleAssessmentScoreChange(g.studentNo, val)}
                                    style={styles.miniInput}
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <div style={styles.wizardFooter}>
                      <button type="button" onClick={() => setViewMode('course_hub')} style={styles.secondaryBtn}>İptal</button>
                      <button type="button" onClick={handleSaveAssessment} disabled={isSaving || finalGrades.length === 0} style={styles.primaryBtn}>
                        {isSaving
                          ? 'Kaydediliyor...'
                          : assessmentTarget !== 'none'
                          ? `Kaydet ve ${assessmentTarget} Sınavına Aktar`
                          : `${activeExamType} Notlarını Kaydet`}
                      </button>
                    </div>
                  </div>
                )}

                {viewMode === 'wizard' && selectedCourse && (
                  <div>
                    <div style={styles.stepperCard}>
                      <div style={styles.stepper}>
                        {['Dosya Yükleme', 'Cevap Anahtarı', 'Veri Eşleştirme', 'Not Düzenleme', 'Öğrenme Çıktıları'].map((lbl, i, arr) => {
                          const num = i + 1;
                          const active = wizardStep === num;
                          const done = wizardStep > num;
                          return (
                            <React.Fragment key={lbl}>
                              <div style={styles.stepItem}>
                                <div style={{
                                  ...styles.stepCircle,
                                  backgroundColor: done ? '#15803d' : active ? '#0b1b32' : '#ffffff',
                                  color: done || active ? '#ffffff' : '#64748b',
                                  borderColor: done ? '#15803d' : active ? '#0b1b32' : '#cbd5e1',
                                  boxShadow: active ? '0 0 0 4px rgba(11, 27, 50, 0.14)' : 'none'
                                }}>
                                  {done ? '✓' : num}
                                </div>
                                <span style={{ fontSize: '0.76rem', fontWeight: active ? 700 : 600, color: done ? '#15803d' : active ? '#0b1b32' : '#64748b', whiteSpace: 'nowrap' }}>{lbl}</span>
                              </div>
                              {i < arr.length - 1 && (
                                <div style={{ flex: 1, height: '2px', minWidth: '20px', backgroundColor: done ? '#15803d' : '#e2e8f0', alignSelf: 'center', marginBottom: '20px' }} />
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    </div>

                    <div style={styles.adminCard}>
                      {wizardStep === 1 && (
                        <div>
                          <h3 style={styles.cardTitle}>1. Sınav Türü ve Dosya Yükleme</h3>
                          <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
                            <label style={styles.radioCard}>
                              <input type="radio" checked={examFormat === 'optic'} onChange={() => setExamFormat('optic')} /> Çoktan Seçmeli (Optik)
                            </label>
                            <label style={styles.radioCard}>
                              <input type="radio" checked={examFormat === 'classical'} onChange={() => setExamFormat('classical')} /> Açık Uçlu (Klasik)
                            </label>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                            <label className={`su-dropzone ${questionFileName ? 'uploaded' : ''}`}>
                              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b', background: '#e2e8f0', padding: '2px 8px', borderRadius: '999px' }}>İSTEĞE BAĞLI • PDF / DOCX / TXT</span>
                              <strong style={{ color: '#0b1b32', fontSize: '0.9rem', marginTop: '4px' }}>Soru Kitapçığı Dosyası</strong>
                              <span style={{ fontSize: '0.74rem', color: '#64748b' }}>AI cevap anahtarı ve öğrenme çıktısı analizi için</span>
                              <input type="file" accept=".pdf,.docx,.txt" onChange={handleQuestionFileUpload} style={{ display: 'none' }} />
                              <span style={{ marginTop: '6px', fontSize: '0.78rem', fontWeight: 600, color: questionFileName ? '#15803d' : '#0b1b32' }}>
                                {questionFileName ? `✓ ${questionFileName}` : 'Dosya Seçmek İçin Tıklayın'}
                              </span>
                            </label>

                            <label className={`su-dropzone ${classRoster.length > 0 ? 'uploaded' : ''}`}>
                              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#0b1b32', background: '#dbeafe', padding: '2px 8px', borderRadius: '999px' }}>ZORUNLU • XLSX / CSV</span>
                              <strong style={{ color: '#0b1b32', fontSize: '0.9rem', marginTop: '4px' }}>Sınıf Öğrenci Listesi</strong>
                              <span style={{ fontSize: '0.74rem', color: '#64748b' }}>1. sütun Öğrenci No, 2. sütun Ad Soyad</span>
                              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleRosterUpload} style={{ display: 'none' }} />
                              <span style={{ marginTop: '6px', fontSize: '0.78rem', fontWeight: 600, color: classRoster.length > 0 ? '#15803d' : '#0b1b32' }}>
                                {classRoster.length > 0 ? `✓ ${classRoster.length} öğrenci yüklendi` : 'Excel Dosyası Seçin'}
                              </span>
                            </label>

                            {examFormat === 'optic' && (
                              <label className={`su-dropzone ${rawOptics.length > 0 ? 'uploaded' : ''}`}>
                                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#92400e', background: '#fef3c7', padding: '2px 8px', borderRadius: '999px' }}>ZORUNLU • TXT</span>
                                <strong style={{ color: '#0b1b32', fontSize: '0.9rem', marginTop: '4px' }}>Öğrenci Optik Çıktısı</strong>
                                <span style={{ fontSize: '0.74rem', color: '#64748b' }}>Optik okuyucudan alınan ham metin dosyası</span>
                                <input type="file" accept=".txt" onChange={handleOpticUpload} style={{ display: 'none' }} />
                                <span style={{ marginTop: '6px', fontSize: '0.78rem', fontWeight: 600, color: rawOptics.length > 0 ? '#15803d' : '#0b1b32' }}>
                                  {rawOptics.length > 0 ? `✓ ${rawOptics.length} optik kağıt okundu` : 'Optik Dosyası Seçin'}
                                </span>
                              </label>
                            )}
                          </div>



                          <div style={styles.wizardFooter}>
                            <button disabled={classRoster.length === 0 || (examFormat === 'optic' && rawOptics.length === 0)} onClick={() => setWizardStep(2)} style={styles.primaryBtn}>İleri ›</button>
                          </div>
                        </div>
                      )}

                      {wizardStep === 2 && (
                        <div>
                          {examFormat === 'optic' ? (
                            <>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                                <h3 style={{ ...styles.cardTitle, margin: 0, border: 'none', padding: 0 }}>2. Cevap Anahtarı</h3>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
  <button
    type="button"
    onClick={handleExtractAnswerKeyWithAi}
    disabled={isExtractingKey || !questionFile}
    style={{ ...styles.goldBtnSmall, opacity: !questionFile ? 0.5 : 1, cursor: !questionFile ? 'not-allowed' : 'pointer' }}
  >
    {isExtractingKey ? 'Çıkarılıyor...' : 'AI ile Cevap Anahtarı Çıkar'}
  </button>
  <span style={styles.codeBadge}>{answerKeys.A.trim().length} Soru</span>
</div>
                              </div>

                              <div style={{ ...styles.uploadBox, borderColor: '#c8962e', backgroundColor: '#fffbeb', marginBottom: '1.5rem' }}>
                                <strong style={{ color: '#0b1f3a', display: 'block', marginBottom: '6px' }}>Cevap Anahtarı Optik Kağıdı Yükle (.txt)</strong>
                                <input type="file" accept=".txt" onChange={handleAnswerKeyOpticUpload} />
                                {keyOpticFileName && <div style={styles.okText}>{keyOpticFileName} okundu ve kitapçıklara aktarıldı</div>}
                              </div>

                              <div style={{ display: 'flex', gap: '16px', marginBottom: '1rem', flexWrap: 'wrap' }}>
                                {(['A', 'B', 'C', 'D'] as const).map(bk => (
                                  <label key={bk} style={{ fontSize: '0.88rem', fontWeight: 600, cursor: 'pointer' }}>
                                    <input type="checkbox" checked={activeBooklets[bk]} onChange={e => setActiveBooklets({ ...activeBooklets, [bk]: e.target.checked })} /> {bk} Kitapçığı
                                  </label>
                                ))}
                              </div>

                              {(['A', 'B', 'C', 'D'] as const).filter(bk => activeBooklets[bk]).map(bk => (
                                <div key={bk} style={styles.formGroup}>
                                  <label style={styles.label}>{bk} Kitapçığı Cevap Anahtarı ({answerKeys[bk].trim().length} Soru)</label>
                                  <input
                                    type="text"
                                    value={answerKeys[bk]}
                                    onChange={e => setAnswerKeys({ ...answerKeys, [bk]: e.target.value.toUpperCase() })}
                                    placeholder={`${bk} kitapçığı cevaplarını giriniz...`}
                                    style={{ ...styles.input, fontFamily: 'monospace', letterSpacing: '2px' }}
                                  />
                                </div>
                              ))}
                              {answerKeys.A.trim().length > 0 &&
                                (['B', 'C', 'D'] as const).some(bk => activeBooklets[bk] && answerKeys[bk].trim().length > 0) && (
                                  <div style={{ marginTop: '1.25rem', padding: '1rem 1.2rem', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: '#f8fafc' }}>
                                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#0b1f3a', marginBottom: '4px' }}>
                                      Çoklu Kitapçık Soru Eşleştirme (A Kitapçığı Referanslı)
                                    </div>
                                    <div style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: '0.9rem' }}>
                                      B, C veya D kitapçığındaki her sorunun A kitapçığında hangi soruya karşılık geldiğini belirleyiniz. Değiştirmezseniz aynı soru numarası esas alınır.
                                    </div>
                                    {(['B', 'C', 'D'] as const)
                                      .filter(bk => activeBooklets[bk] && answerKeys[bk].trim().length > 0)
                                      .map(bk => {
                                        const qTotal = answerKeys.A.trim().length;
                                        const currentMap = bookletMaps[bk] || [];
                                        return (
                                          <div key={bk} style={{ marginBottom: '0.9rem' }}>
                                            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                                              {bk} Kitapçığı → A Kitapçığı Karşılıkları
                                            </div>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                              {Array.from({ length: qTotal }, (_, idx) => {
                                                const mappedVal = currentMap[idx] ?? idx + 1;
                                                return (
                                                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '4px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '3px 6px', fontSize: '0.75rem' }}>
                                                    <span style={{ fontWeight: 600, color: '#475569' }}>{bk}{idx + 1}=A</span>
                                                    <input
                                                      type="number"
                                                      min={1}
                                                      max={qTotal}
                                                      value={mappedVal}
                                                      onChange={e => {
                                                        const val = Math.max(1, Math.min(qTotal, Number(e.target.value) || 1));
                                                        const nextArr = Array.from({ length: qTotal }, (_, i) => currentMap[i] ?? i + 1);
                                                        nextArr[idx] = val;
                                                        setBookletMaps(prev => ({ ...prev, [bk]: nextArr }));
                                                      }}
                                                      style={{ width: '40px', border: 'none', borderBottom: '1px solid #94a3b8', textAlign: 'center', fontWeight: 700, color: '#0b1f3a', outline: 'none' }}
                                                    />
                                                  </div>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        );
                                      })}
                                  </div>
                                )}

                              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '1.25rem', padding: '0.85rem 1rem', border: '1px solid #cbd5e1', borderRadius: '6px', backgroundColor: answerKeyApproved ? '#f0fdf4' : '#ffffff', cursor: 'pointer', fontSize: '0.86rem', fontWeight: 600, color: '#0f172a' }}>
                                <input
                                  type="checkbox"
                                  checked={answerKeyApproved}
                                  onChange={e => setAnswerKeyApproved(e.target.checked)}
                                  style={{ width: '17px', height: '17px', accentColor: '#0b1f3a' }}
                                />
                                Cevap anahtarını ve kitapçık eşleştirmelerini kontrol ettim, değerlendirmeyi başlatmak için onaylıyorum.
                              </label>
                            </>
                          ) : (
                            <>
                              <h3 style={styles.cardTitle}>2. Açık Uçlu (Klasik) Soru Yapılandırması</h3>
                              <div style={{ ...styles.formGroup, maxWidth: '240px' }}>
                                <label style={styles.label}>Toplam Soru Sayısı</label>
                                <NumberInput min={1} max={20} value={classicalQuestionCount} onChange={val => handleClassicalCountChange(val)} style={styles.input} />
                              </div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '1rem' }}>
                                {classicalMaxPoints.map((pt, idx) => (
                                  <div key={idx} style={{ backgroundColor: '#f8fafc', padding: '10px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                                    <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, marginBottom: '4px' }}>Soru {idx + 1} Maks. Puan</label>
                                    <NumberInput
                                      min={0}
                                      max={100}
                                      value={pt}
                                      onChange={val => {
                                        const copy = [...classicalMaxPoints];
                                        copy[idx] = val;
                                        setClassicalMaxPoints(copy);
                                      }}
                                      style={styles.miniInput}
                                    />
                                  </div>
                                ))}
                              </div>
                            </>
                          )}
                          <div style={styles.wizardFooter}>
                            <button onClick={() => setWizardStep(1)} style={styles.secondaryBtn}>‹ Geri</button>
                            <button onClick={proceedFromStep2} style={styles.primaryBtn}>Devam Et ›</button>
                          </div>
                        </div>
                      )}

                      {wizardStep === 3 && (
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '1.25rem', paddingBottom: '0.85rem', borderBottom: '1px solid #e2e8f0' }}>
                            <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700, color: '#0b1b32' }}>3. Veri Eşleştirme</h3>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#15803d', background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '4px 10px', borderRadius: '6px' }}>
                                Eşleşen: {finalGrades.length}
                              </span>
                              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: unmatchedOptics.length > 0 ? '#b91c1c' : '#15803d', background: unmatchedOptics.length > 0 ? '#fef2f2' : '#f0fdf4', border: `1px solid ${unmatchedOptics.length > 0 ? '#fecaca' : '#bbf7d0'}`, padding: '4px 10px', borderRadius: '6px' }}>
                                Bekleyen: {unmatchedOptics.length}
                              </span>
                              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', background: '#f8fafc', border: '1px solid #e2e8f0', padding: '4px 10px', borderRadius: '6px' }}>
                                Boştaki Öğrenci: {unmatchedStudents.length}
                              </span>
                              {excludedCount > 0 && (
                                <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b', background: '#f8fafc', border: '1px solid #e2e8f0', padding: '4px 10px', borderRadius: '6px' }}>
                                  Hariç: {excludedCount}
                                </span>
                              )}
                            </div>
                          </div>

                          {unmatchedOptics.length === 0 ? (
                            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', padding: '1rem 1.2rem', borderRadius: '8px', fontWeight: 600, fontSize: '0.86rem' }}>
                              Tüm optik kağıtlar çözümlendi ({finalGrades.length} öğrenci eşleşti).
                            </div>
                          ) : (
                            <div style={{ border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden', background: '#ffffff' }}>
                              <div style={{ padding: '0.75rem 1rem', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontSize: '0.82rem', color: '#334155', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span>Çözümlenmesi gereken <strong>{unmatchedOptics.length}</strong> optik kayıt bulunuyor.</span>
                              </div>
                              <div style={{ overflowX: 'auto' }}>
                                <table style={styles.table}>
                                  <thead>
                                    <tr>
                                      <th style={{ ...styles.th, width: '75px' }}>Satır</th>
                                      <th style={{ ...styles.th, width: '90px' }}>Kitapçık</th>
                                      <th style={styles.th}>Okunan Bilgiler</th>
                                      <th style={styles.th}>Durum</th>
                                      <th style={{ ...styles.th, textAlign: 'right' }}>Eşleştirme İşlemi</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {unmatchedOptics.map(opt => {
                                      const isZeroNo = !opt.rawNo || /^0+$/.test(opt.rawNo);
                                      const isNoName = !opt.rawName;
                                      const validBooklets = (['A', 'B', 'C', 'D'] as const).filter(
                                        bk => activeBooklets[bk] && answerKeys[bk].trim().length > 0
                                      );
                                      const isInvalidBooklet =
                                        validBooklets.length > 0 && !validBooklets.includes((opt.booklet || '').toUpperCase() as any);

                                      const issues: string[] = [];
                                      if (isZeroNo) issues.push('Numara Hatalı');
                                      if (isNoName) issues.push('İsim Boş');
                                      if (isInvalidBooklet) issues.push(`Geçersiz Kitapçık (${opt.booklet || 'Boş'})`);
                                      if (issues.length === 0) issues.push('Listede Bulunamadı');

                                      return (
                                        <tr key={opt.id}>
                                          <td style={{ ...styles.td, fontWeight: 700, color: '#475569' }}>#{opt.lineNo}</td>
                                          <td style={styles.td}>
                                            <span style={{
                                              display: 'inline-block',
                                              padding: '2px 8px',
                                              borderRadius: '5px',
                                              fontSize: '0.75rem',
                                              fontWeight: 700,
                                              background: isInvalidBooklet ? '#fef2f2' : '#f1f5f9',
                                              color: isInvalidBooklet ? '#b91c1c' : '#0b1b32',
                                              border: `1px solid ${isInvalidBooklet ? '#fecaca' : '#cbd5e1'}`
                                            }}>
                                              {opt.booklet || '-'}
                                            </span>
                                          </td>
                                          <td style={styles.td}>
                                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{opt.rawName || <span style={{ color: '#94a3b8', fontWeight: 500 }}>İsim kodlanmamış</span>}</div>
                                            <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px' }}>No: <code>{opt.rawNo || 'Boş'}</code></div>
                                          </td>
                                          <td style={styles.td}>
                                            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                                              {issues.map(txt => (
                                                <span key={txt} style={{ fontSize: '0.72rem', fontWeight: 600, color: '#991b1b', background: '#fef2f2', border: '1px solid #fee2e2', padding: '2px 8px', borderRadius: '999px' }}>
                                                  {txt}
                                                </span>
                                              ))}
                                            </div>
                                          </td>
                                          <td style={{ ...styles.td, textAlign: 'right' }}>
                                            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                              {isInvalidBooklet && validBooklets.length > 0 && (
                                                <button onClick={() => handleFixOpticBooklet(opt, validBooklets[0])} style={styles.secondaryBtnSmall}>
                                                  {validBooklets[0]} Yap
                                                </button>
                                              )}
                                              <select
                                                value={selectedMatchMap[opt.id] || ''}
                                                onChange={e => setSelectedMatchMap(prev => ({ ...prev, [opt.id]: e.target.value }))}
                                                style={{ ...styles.smallSelect, minWidth: '210px' }}
                                              >
                                                <option value="">Öğrenci seçin...</option>
                                                {unmatchedStudents.map(s => (
                                                  <option key={s.studentNo} value={s.studentNo}>{s.studentNo} - {s.name}</option>
                                                ))}
                                              </select>
                                              <button onClick={() => handleConfirmManualMatch(opt)} style={styles.primaryBtnSmall}>Eşleştir</button>
                                              <button onClick={() => handleExcludeOptic(opt.id)} style={styles.secondaryBtnSmall}>Hariç Tut</button>
                                            </div>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}

                          <div style={styles.wizardFooter}>
                            <button onClick={() => setWizardStep(2)} style={styles.secondaryBtn}>‹ Geri</button>
                            <button
                              disabled={unmatchedOptics.length > 0}
                              onClick={() => setWizardStep(4)}
                              style={{ ...styles.primaryBtn, opacity: unmatchedOptics.length > 0 ? 0.45 : 1, cursor: unmatchedOptics.length > 0 ? 'not-allowed' : 'pointer' }}
                            >
                              {unmatchedOptics.length > 0 ? 'Eşleştirme Tamamlanmadı' : 'İleri ›'}
                            </button>
                          </div>
                        </div>
                      )}

                      {wizardStep === 4 && (
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '1rem' }}>
                            <h3 style={{ ...styles.cardTitle, margin: 0, border: 'none', padding: 0 }}>
                              4. Not Düzenleme ve Puanlama {isEditingExisting && <span style={{ fontSize: '0.8rem', color: '#c8962e' }}>(Düzenleme Modu)</span>}
                            </h3>
                            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Tüm Sınıfa Ekle:</span>
                              <NumberInput allowNegative value={globalBonus} onChange={val => setGlobalBonus(val)} style={styles.miniInput} />
                              <button
                                onClick={() =>
                                  setFinalGrades(prev =>
                                    prev.map(g => {
                                      const { finalScore, carryOverBonus } = computeScores(g.rawScore, globalBonus);
                                      return { ...g, bonus: globalBonus, finalScore, carryOverBonus, overrideReason: globalBonus !== 0 ? g.overrideReason || 'Sınıf geneli ek puan' : '' };
                                    })
                                  )
                                }
                                style={styles.secondaryBtnSmall}
                              >
                                Uygula
                              </button>
                            </div>
                          </div>

                          <div style={{ maxHeight: '420px', overflow: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                            <table style={styles.table}>
                              <thead>
                                <tr>
                                  <th style={styles.th}>Öğrenci</th>
                                  {examFormat === 'classical' && classicalMaxPoints.map((pt, i) => <th key={i} style={styles.th}>S{i + 1} ({pt})</th>)}
                                  <th style={styles.th}>Ham</th>
                                  <th style={styles.th}>Ek / Düzeltme</th>
                                  <th style={styles.th}>Kesin Not</th>
                                  <th style={styles.th}>Değişiklik Nedeni</th>
                                </tr>
                              </thead>
                              <tbody>
                                {finalGrades.map(g => {
                                  const vizeCarryOver = getVizeCarryOverForStudent(g.studentNo);
                                  return (
                                    <tr key={g.studentNo}>
                                      <td style={styles.td}>
                                        <div><code>{g.studentNo}</code> <strong>{g.name}</strong></div>
                                        {g.carryOverBonus > 0 && (
                                          <div style={styles.carryOverBadge}>
                                            Ekstra puanlamadan +{g.carryOverBonus} artı notu var (Finalde kullanılabilir)
                                          </div>
                                        )}
                                        {vizeCarryOver > 0 && (
                                          <div style={styles.vizeReminderBadge}>
                                            <span>Vize&apos;den +{vizeCarryOver} artı puanı var</span>
                                            <button
                                              type="button"
                                              onClick={() => handleBonusChange(g.studentNo, vizeCarryOver, `Vize'den devreden +${vizeCarryOver} artı puan uygulandı`)}
                                              style={styles.applyCarryBtn}
                                            >
                                              +{vizeCarryOver} Ekle
                                            </button>
                                          </div>
                                        )}
                                      </td>
                                      {examFormat === 'classical' &&
                                        classicalMaxPoints.map((_, qIdx) => (
                                          <td key={qIdx} style={styles.td}>
                                            <NumberInput min={0} max={classicalMaxPoints[qIdx] || 100} value={g.questionScores?.[qIdx] ?? 0} onChange={val => handleQuestionScoreChange(g.studentNo, qIdx, String(val))} style={styles.miniInput} />
                                          </td>
                                        ))}
                                      <td style={styles.td}>{g.rawScore}</td>
                                      <td style={styles.td}>
                                        <NumberInput allowNegative value={g.bonus} onChange={val => handleBonusChange(g.studentNo, val)} style={styles.miniInput} />
                                      </td>
                                      <td style={{ ...styles.td, fontWeight: 700, color: g.finalScore >= 50 ? '#15803d' : '#991b1b' }}>{g.finalScore}</td>
                                      <td style={styles.td}>
                                        <input
                                          type="text"
                                          value={g.overrideReason}
                                          disabled={g.bonus === 0}
                                          placeholder={g.bonus !== 0 ? 'Nedeni yazınız (Zorunlu)...' : '-'}
                                          onChange={e => setFinalGrades(prev => prev.map(x => (x.studentNo === g.studentNo ? { ...x, overrideReason: e.target.value } : x)))}
                                          style={{ ...styles.input, padding: '0.35rem 0.6rem', fontSize: '0.8rem', backgroundColor: g.bonus !== 0 ? '#fffbeb' : '#f8fafc' }}
                                        />
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          <div style={styles.wizardFooter}>
                            {!isEditingExisting && <button onClick={() => setWizardStep(examFormat === 'optic' ? 3 : 2)} style={styles.secondaryBtn}>‹ Geri</button>}
                            {isEditingExisting && <button onClick={() => setViewMode('course_hub')} style={styles.secondaryBtn}>İptal</button>}
                            <button onClick={() => setWizardStep(5)} style={styles.primaryBtn}>İleri (Öğrenme Çıktıları) ›</button>
                          </div>
                        </div>
                      )}

                      {wizardStep === 5 && (
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '1rem' }}>
                            <h3 style={{ ...styles.cardTitle, margin: 0, border: 'none', padding: 0 }}>5. Öğrenme Çıktıları ve Soru Eşleştirme Onayı</h3>
                            <button
                              type="button"
                              onClick={handleAnalyzeWithAi}
                              disabled={isAnalyzingAi || !questionFile}
                              style={{ ...styles.goldBtn, opacity: !questionFile ? 0.5 : 1, cursor: !questionFile ? 'not-allowed' : 'pointer' }}
                            >
                              {isAnalyzingAi ? 'Sorular Analiz Ediliyor...' : 'Yapay Zeka ile Çıktıları Oluştur'}
                            </button>
                          </div>

                          <div style={{ display: 'flex', gap: '10px', marginBottom: '1.2rem' }}>
                            <input type="text" value={newOutcomeText} onChange={e => setNewOutcomeText(e.target.value)} placeholder="Manuel öğrenme çıktısı açıklaması..." style={{ ...styles.input, flex: 1 }} />
                            <button onClick={addOutcome} style={styles.primaryBtn}>Çıktı Ekle</button>
                          </div>

                          {outcomes.length > 0 && (
                            <>
                              <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                                <table style={styles.table}>
                                  <thead>
                                    <tr>
                                      <th style={styles.th}>Öğrenme Çıktısı</th>
                                      {Array.from({ length: totalQuestionCount }, (_, i) => i + 1).map(qNo => (
                                        <th key={qNo} style={{ ...styles.th, textAlign: 'center', padding: '0.5rem' }}>S{qNo}</th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {outcomes.map(oc => (
                                      <tr key={oc.id}>
                                        <td style={{ ...styles.td, minWidth: '220px' }}>{oc.text}</td>
                                        {Array.from({ length: totalQuestionCount }, (_, i) => i + 1).map(qNo => (
                                          <td key={qNo} style={{ ...styles.td, textAlign: 'center', padding: '0.4rem' }}>
                                            <input type="checkbox" checked={oc.questions.includes(qNo)} onChange={() => toggleOutcomeQuestion(oc.id, qNo)} style={{ accentColor: '#0b1f3a', width: '16px', height: '16px' }} />
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>

                              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '1rem', fontSize: '0.88rem', fontWeight: 700, color: '#0b1f3a', cursor: 'pointer' }}>
                                <input type="checkbox" checked={outcomesApproved} onChange={e => setOutcomesApproved(e.target.checked)} style={{ width: '18px', height: '18px', accentColor: '#0b1f3a' }} />
                                Soru–Öğrenme Çıktısı eşleştirmelerini kontrol ettim ve onaylıyorum.
                              </label>
                            </>
                          )}

                          <div style={styles.wizardFooter}>
                            <button onClick={() => setWizardStep(4)} style={styles.secondaryBtn}>‹ Geri</button>
                            <button onClick={handleFinishAndSave} disabled={isSaving} style={styles.goldBtn}>{isSaving ? 'Kaydediliyor...' : 'Kaydet ve Analiz Raporunu Aç'}</button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {viewMode === 'report' && selectedCourse && activeReportData && reportStats && (() => {
                  const samples = getSampleExamPapers(activeReportData, reportStats.meanNum, samplePaperCount);
                  const weakOutcomes = reportStats.outcomeStats.filter(o => o.avgRate < 50);
                  const repStatus = activeReportData.reportStatus || 'Taslak';

                  return (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            <h2 style={styles.pageTitle}>Sınav Başarı Analiz Raporu</h2>
                            <span style={{
                              padding: '3px 10px', borderRadius: 6, fontSize: '0.78rem', fontWeight: 700,
                              background: repStatus === 'Onaylandı' ? '#dcfce7' : repStatus === 'Revizyon İstendi' ? '#fee2e2' : repStatus === 'Gönderildi' ? '#dbeafe' : '#f1f5f9',
                              color: repStatus === 'Onaylandı' ? '#166534' : repStatus === 'Revizyon İstendi' ? '#991b1b' : repStatus === 'Gönderildi' ? '#1e40af' : '#475569'
                            }}>
                              {repStatus}
                            </span>
                          </div>
                          <p style={styles.pageSubTitle}>{selectedCourse.code} — {selectedCourse.name} ({activeExamType})</p>
                        </div>
                        <div className="no-print" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                          {(repStatus === 'Taslak' || repStatus === 'Revizyon İstendi') && (
                            <button onClick={() => handleSubmitReport(selectedCourse.code, activeExamType)} style={{ ...styles.primaryBtn, backgroundColor: '#15803d' }}>
                              Bölüm Başkanlığına Gönder
                            </button>
                          )}
                          <button onClick={() => openEditExam(activeExamType)} style={styles.secondaryBtn}>Sınavı Düzenle</button>
                          <button onClick={() => window.print()} style={styles.secondaryBtn}>Yazdır</button>
                          <button onClick={() => handleExportRealExcel(activeReportData, selectedCourse)} style={styles.goldBtn}>Excel (.xlsx) İndir</button>
                        </div>
                      </div>

                      {repStatus === 'Revizyon İstendi' && activeReportData.revisionNote && (
                        <div className="no-print" style={{ ...styles.lockWarning, marginBottom: '1.2rem' }}>
                          <strong>Bölüm Başkanlığı Revizyon Notu:</strong> {activeReportData.revisionNote}
                        </div>
                      )}

                      <div style={styles.kpiGrid}>
                        <div className="print-card" style={{ ...styles.kpiCard, borderTop: '3px solid #0b1b32' }}><span style={styles.kpiLabel}>KATILIM</span><strong style={styles.kpiValue}>{reportStats.count}</strong></div>
                        <div className="print-card" style={{ ...styles.kpiCard, borderTop: '3px solid #2563eb' }}><span style={styles.kpiLabel}>ORTALAMA</span><strong style={styles.kpiValue}>{reportStats.mean}</strong></div>
                        <div className="print-card" style={{ ...styles.kpiCard, borderTop: `3px solid ${Number(reportStats.successRate) >= 50 ? '#15803d' : '#dc2626'}` }}><span style={styles.kpiLabel}>BAŞARI ({">="}50)</span><strong style={{ ...styles.kpiValue, color: Number(reportStats.successRate) >= 50 ? '#15803d' : '#b91c1c' }}>%{reportStats.successRate}</strong></div>
                        <div className="print-card" style={{ ...styles.kpiCard, borderTop: '3px solid #64748b' }}><span style={styles.kpiLabel}>MEDYAN</span><strong style={styles.kpiValue}>{reportStats.median}</strong></div>
                        <div className="print-card" style={{ ...styles.kpiCard, borderTop: '3px solid #d4a024' }}><span style={styles.kpiLabel}>STD. SAPMA</span><strong style={styles.kpiValue}>{reportStats.stdDev}</strong></div>
                        <div className="print-card" style={{ ...styles.kpiCard, borderTop: '3px solid #475569' }}><span style={styles.kpiLabel}>MİN / MAKS</span><strong style={styles.kpiValue}>{reportStats.min} / {reportStats.max}</strong></div>
                      </div>

                      <div className="no-print" style={{ marginTop: '1.4rem', marginBottom: '0.25rem' }}>
                        <div className="su-tabs">
                          <button type="button" onClick={() => setReportTab('overview')} className={`su-tab ${reportTab === 'overview' ? 'active' : ''}`}>Genel Özet & Grafikler</button>
                          <button type="button" onClick={() => setReportTab('analysis')} className={`su-tab ${reportTab === 'analysis' ? 'active' : ''}`}>Soru & Kazanım Analizi</button>
                          <button type="button" onClick={() => setReportTab('samples')} className={`su-tab ${reportTab === 'samples' ? 'active' : ''}`}>Örnek Sınav Kağıtları</button>
                          <button type="button" onClick={() => setReportTab('grades')} className={`su-tab ${reportTab === 'grades' ? 'active' : ''}`}>Öğrenci Not Listesi ({reportStats.count})</button>
                        </div>
                      </div>
                      <div className={reportTab === 'overview' ? '' : 'print-only-show'} style={{ display: reportTab === 'overview' ? 'block' : 'none' }}>
                      <div className="print-card" style={{ ...styles.adminCard, marginTop: '1.25rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '0.85rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.65rem' }}>
                          <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: '#0b1b32' }}>Genel Sınav Değerlendirmesi</h3>
                          <div className="no-print" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              onClick={handleGenerateExamEvaluation}
                              disabled={isGeneratingEval}
                              style={styles.secondaryBtnSmall}
                            >
                              {isGeneratingEval ? 'Hazırlanıyor...' : 'Yapay Zeka ile Oluştur'}
                            </button>
                            <button
                              type="button"
                              onClick={handleSaveExamEvaluation}
                              disabled={isSavingEval}
                              style={styles.primaryBtnSmall}
                            >
                              {isSavingEval ? 'Kaydediliyor...' : 'Değerlendirmeyi Kaydet'}
                            </button>
                          </div>
                        </div>
                        <textarea
                          className="no-print"
                          value={aiEvalText}
                          onChange={e => setAiEvalText(e.target.value)}
                          rows={5}
                          placeholder="Sınavın genel başarı durumu, zorlanılan konular ve iyileştirme önerilerini buraya yazabilir veya 'Yapay Zeka ile Oluştur' butonuyla üretip düzenleyebilirsiniz..."
                          style={{ width: '100%', padding: '0.75rem 0.9rem', fontSize: '0.86rem', lineHeight: 1.6, color: '#1e293b', border: '1px solid #cbd5e1', borderRadius: '8px', resize: 'vertical', backgroundColor: '#fafcff', boxSizing: 'border-box' }}
                        />
                        <p className="print-only-show" style={{ display: 'none', margin: 0, fontSize: '0.88rem', lineHeight: 1.65, color: '#1e293b', whiteSpace: 'pre-wrap' }}>
                          {aiEvalText || activeReportData.aiEvaluation || '-'}
                        </p>
                      </div>

                      <div className="print-card" style={{ ...styles.adminCard, marginTop: '1.25rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                          <h3 style={{ ...styles.cardTitle, margin: 0, border: 'none', padding: 0 }}>Puan Dağılım Grafiği</h3>
                          <span style={{ fontSize: '0.76rem', color: '#64748b' }}>10&apos;ar puanlık dilimlere göre öğrenci dağılımı</span>
                        </div>
                        <div style={styles.chartArea}>
                          {reportStats.buckets.map((val, idx) => {
                            const maxB = Math.max(...reportStats.buckets, 1);
                            const barPct = Math.max((val / maxB) * 100, val > 0 ? 6 : 2);
                            const isPass = idx >= 5;
                            return (
                              <div key={idx} style={styles.barCol} title={`${idx * 10}-${(idx + 1) * 10} puan: ${val} öğrenci`}>
                                <span style={{ fontSize: '0.74rem', fontWeight: 700, color: val > 0 ? '#0b1b32' : 'transparent' }}>{val}</span>
                                <div style={{
                                  width: '34px',
                                  height: `${barPct}%`,
                                  background: val === 0 ? '#e2e8f0' : isPass ? 'linear-gradient(180deg, #0b1b32 0%, #1d4ed8 100%)' : 'linear-gradient(180deg, #b91c1c 0%, #ef4444 100%)',
                                  borderRadius: '6px 6px 2px 2px',
                                  transition: 'height 0.3s ease'
                                }} />
                                <span style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>{idx * 10}-{(idx + 1) * 10}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      </div>

                      <div className={reportTab === 'samples' ? '' : 'print-only-show'} style={{ display: reportTab === 'samples' ? 'block' : 'none' }}>
                      <div className="print-card" style={{ ...styles.adminCard, marginTop: '1.25rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.2rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.8rem' }}>
                          <div>
                            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: '#0b1b32' }}>Örnek Sınav Kağıtları</h3>
                          </div>
                          <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>Kategori Başına Kağıt Sayısı:</label>
                            <NumberInput
                              min={1}
                              max={Math.min(10, reportStats.count)}
                              value={samplePaperCount}
                              onChange={val => setSamplePaperCount(val)}
                              style={styles.miniInput}
                            />
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                          <div>
                            <h4 style={{ margin: '0 0 0.75rem 0', fontSize: '0.85rem', color: '#15803d', fontWeight: 700 }}>En Yüksek Puanlı {samples.highest.length} Sınav Kağıdı</h4>
                            <div style={styles.sampleGrid}>
                              {samples.highest.map(st => renderSamplePaperCard(st, activeReportData, reportStats.qCount, 'high', '#15803d'))}
                            </div>
                          </div>

                          <div>
                            <h4 style={{ margin: '0 0 0.75rem 0', fontSize: '0.85rem', color: '#0b1f3a', fontWeight: 700 }}>Sınıf Ortalamasına ({reportStats.mean}) En Yakın {samples.average.length} Sınav Kağıdı</h4>
                            <div style={styles.sampleGrid}>
                              {samples.average.map(st => renderSamplePaperCard(st, activeReportData, reportStats.qCount, 'avg', '#0b1f3a'))}
                            </div>
                          </div>

                          <div>
                            <h4 style={{ margin: '0 0 0.75rem 0', fontSize: '0.85rem', color: '#991b1b', fontWeight: 700 }}>En Düşük Puanlı {samples.lowest.length} Sınav Kağıdı</h4>
                            <div style={styles.sampleGrid}>
                              {samples.lowest.map(st => renderSamplePaperCard(st, activeReportData, reportStats.qCount, 'low', '#991b1b'))}
                            </div>
                          </div>
                        </div>
                      </div>

                      {reportStats.studentsWithCarryOver.length > 0 && (
                        <div className="print-card" style={{ ...styles.adminCard, marginTop: '1.5rem', borderLeft: '4px solid #c8962e', backgroundColor: '#fffbeb' }}>
                          <h3 style={{ ...styles.cardTitle, marginBottom: '0.8rem', borderBottomColor: '#fde68a' }}>
                            Sonraki Sınava (Final) Devreden Artı Puanı Olan Öğrenciler
                          </h3>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                            {reportStats.studentsWithCarryOver.map(st => (
                              <div key={st.studentNo} style={{ backgroundColor: '#ffffff', border: '1px solid #fcd34d', padding: '0.5rem 0.9rem', borderRadius: '6px', fontSize: '0.84rem' }}>
                                <code>{st.studentNo}</code> <strong>{st.name}</strong>: <span style={{ color: '#b45309', fontWeight: 800 }}>+{st.carryOverBonus} Artı Puan</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="print-card no-print" style={{ ...styles.adminCard, marginTop: '1.5rem' }}>
                        <h3 style={styles.cardTitle}>Öğrenci Performans İncelemesi</h3>
                        <select value={inspectedStudentNo} onChange={e => setInspectedStudentNo(e.target.value)} style={{ ...styles.input, maxWidth: '420px', marginBottom: '1rem' }}>
                          <option value="">Öğrenci seçiniz...</option>
                          {activeReportData.grades.map(g => (
                            <option key={g.studentNo} value={g.studentNo}>
                              {g.studentNo} - {g.name} ({g.finalScore} Puan)
                            </option>
                          ))}
                        </select>
                        {inspectedStudentNo && (() => {
                          const st = activeReportData.grades.find(g => g.studentNo === inspectedStudentNo)!;
                          return renderSamplePaperCard(st, activeReportData, reportStats.qCount, 'single', '#0b1f3a');
                        })()}
                      </div>

                      </div>

                      <div className={reportTab === 'analysis' ? '' : 'print-only-show'} style={{ display: reportTab === 'analysis' ? 'block' : 'none' }}>
                      <div className="print-card" style={{ ...styles.adminCard, marginTop: '1.25rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '1rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.7rem' }}>
                          <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: '#0b1b32' }}>Soru Bazlı Başarı Matrisi</h3>
                          <div style={{ display: 'flex', gap: '12px', fontSize: '0.74rem', fontWeight: 600 }}>
                            <span style={{ color: '#15803d' }}>● Yüksek (&gt;=70%)</span>
                            <span style={{ color: '#b45309' }}>● Orta (40-69%)</span>
                            <span style={{ color: '#b91c1c' }}>● Kritik (&lt;40%)</span>
                          </div>
                        </div>
                        <div style={styles.circleGrid}>
                          {reportStats.qStats.map(q => {
                            const color = q.rate >= 70 ? '#15803d' : q.rate >= 40 ? '#d97706' : '#dc2626';
                            const softBg = q.rate >= 70 ? '#f0fdf4' : q.rate >= 40 ? '#fffbeb' : '#fef2f2';
                            return (
                              <div key={q.qNo} className="su-heat-tile" style={{ background: softBg, borderColor: `${color}33` }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>S{q.qNo}</span>
                                  <strong style={{ fontSize: '0.9rem', color }}>{`%${q.rate}`}</strong>
                                </div>
                                <div style={{ height: '5px', background: 'rgba(15,23,42,0.08)', borderRadius: '999px', overflow: 'hidden' }}>
                                  <div style={{ height: '100%', width: `${q.rate}%`, background: color, borderRadius: '999px' }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {reportStats.outcomeStats.length > 0 && (
                        <>
                          <div className="print-card" style={{ ...styles.adminCard, marginTop: '1.5rem' }}>
                            <h3 style={styles.cardTitle}>Öğrenme Çıktıları — Konu Analizi</h3>
                            {reportStats.outcomeStats.map(oc => (
                              <div key={oc.id} style={{ ...styles.outcomeRow, borderLeft: `4px solid ${oc.avgRate < 50 ? '#dc2626' : '#15803d'}` }}>
                                <div>
                                  <strong>{oc.text}</strong>
                                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Sorular: {oc.questions.join(', ') || '-'}</div>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                  <strong style={{ color: oc.avgRate < 50 ? '#dc2626' : '#15803d' }}>%{oc.avgRate} Başarı</strong>
                                  <div style={{ fontSize: '0.72rem', color: oc.avgRate < 50 ? '#991b1b' : '#166534' }}>{oc.avgRate < 50 ? 'Tekrar İşlenmeli' : 'Yeterli'}</div>
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="print-card" style={{ ...styles.adminCard, marginTop: '1.5rem', borderTop: '3px solid #0b1f3a' }}>
                            <h3 style={styles.cardTitle}>MÜDEK Sürekli İyileştirme (CQI) Özeti</h3>
                            {weakOutcomes.length === 0 ? (
                              <div style={styles.okBanner}>
                                Tüm öğrenme çıktılarında %50 ve üzeri başarı sağlanmıştır. Ders hedefleri karşılanmaktadır.
                              </div>
                            ) : (
                              <table style={styles.table}>
                                <thead>
                                  <tr>
                                    <th style={styles.th}>İyileştirme Gerektiren Çıktı</th>
                                    <th style={styles.th}>Sorular</th>
                                    <th style={styles.th}>Başarı</th>
                                    <th style={styles.th}>Önerilen Akademik Aksiyon</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {weakOutcomes.map(oc => (
                                    <tr key={oc.id}>
                                      <td style={styles.td}><strong>{oc.text}</strong></td>
                                      <td style={styles.td}>{oc.questions.join(', ') || '-'}</td>
                                      <td style={{ ...styles.td, fontWeight: 700, color: '#991b1b' }}>%{oc.avgRate}</td>
                                      <td style={styles.td}>
                                        {oc.avgRate < 35
                                          ? 'Konu anlatım saatlerinin artırılması, ek uygulama/laboratuvar örneği çözülmesi ve soru zorluk dengesinin gözden geçirilmesi.'
                                          : 'Ders içi örnek soru çözümlerinin artırılması ve ödev/quiz ile pekiştirilmesi.'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </div>
                        </>
                      )}
                      </div>

                      <div className={reportTab === 'grades' ? '' : 'print-only-show'} style={{ display: reportTab === 'grades' ? 'block' : 'none' }}>
                        <div className="print-card" style={{ ...styles.adminCard, marginTop: '1.25rem' }}>
                          <h3 style={styles.cardTitle}>{activeExamType} — Öğrenci Not Listesi ({activeReportData.grades.length})</h3>
                          <div style={{ overflowX: 'auto' }}>
                            <table style={styles.table}>
                              <thead>
                                <tr>
                                  <th style={{ ...styles.th, width: '55px' }}>Sıra</th>
                                  <th style={styles.th}>Öğrenci No</th>
                                  <th style={styles.th}>Ad Soyad</th>
                                  <th style={styles.th}>Kitapçık</th>
                                  <th style={styles.th}>Ham</th>
                                  <th style={styles.th}>Ek Puan</th>
                                  <th style={styles.th}>Kesin Not</th>
                                  <th style={styles.th}>Açıklama</th>
                                </tr>
                              </thead>
                              <tbody>
                                {activeReportData.grades.map((g, i) => (
                                  <tr key={g.studentNo}>
                                    <td style={styles.td}>{i + 1}</td>
                                    <td style={styles.td}><code>{g.studentNo}</code></td>
                                    <td style={styles.td}><strong>{g.name}</strong></td>
                                    <td style={styles.td}>{g.booklet}</td>
                                    <td style={styles.td}>{g.rawScore}</td>
                                    <td style={styles.td}>{g.bonus !== 0 ? (g.bonus > 0 ? `+${g.bonus}` : g.bonus) : '-'}</td>
                                    <td style={{ ...styles.td, fontWeight: 700, color: g.finalScore >= 50 ? '#15803d' : '#b91c1c' }}>{g.finalScore}</td>
                                    <td style={styles.td}>{g.overrideReason || '-'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {viewMode === 'term_eval' && selectedCourse && isTermEvalUnlocked && (() => {
                  const vize = currentCourseData['Vize']!.grades;
                  const fin = (currentCourseData['Bütünleme'] || currentCourseData['Final'])!.grades;
                  const quizGrades = currentCourseData['Quiz']?.grades || [];
                  const odevGrades = currentCourseData['Ödev']?.grades || [];
                  const projeGrades = currentCourseData['Proje']?.grades || [];

                  const { midtermGroup: mg, finalGroup: fg, componentGroup: cg } = groupConfigs;

                  const baseTotal = termWeights.vize + termWeights.final;
                  const midtermTotal =
                    mg.vize +
                    (cg.quiz === 'midterm' ? mg.quiz : 0) +
                    (cg.odev === 'midterm' ? mg.odev : 0) +
                    (cg.proje === 'midterm' ? mg.proje : 0);
                  const finalTotal =
                    fg.final +
                    (cg.quiz === 'final' ? fg.quiz : 0) +
                    (cg.odev === 'final' ? fg.odev : 0) +
                    (cg.proje === 'final' ? fg.proje : 0);

                  const isValidWeights = baseTotal === 100 && midtermTotal === 100 && finalTotal === 100;

                  const combined = vize.map(v => {
                    const fScore = fin.find(x => x.studentNo === v.studentNo)?.finalScore ?? 0;
                    const qScore = quizGrades.find(x => x.studentNo === v.studentNo)?.finalScore ?? 0;
                    const oScore = odevGrades.find(x => x.studentNo === v.studentNo)?.finalScore ?? 0;
                    const pScore = projeGrades.find(x => x.studentNo === v.studentNo)?.finalScore ?? 0;

                    const midGroupScore = Math.min(
                      100,
                      Math.max(
                        0,
                        (v.finalScore * mg.vize +
                          (cg.quiz === 'midterm' ? qScore * mg.quiz : 0) +
                          (cg.odev === 'midterm' ? oScore * mg.odev : 0) +
                          (cg.proje === 'midterm' ? pScore * mg.proje : 0)) /
                          100
                      )
                    );

                    const finGroupScore = Math.min(
                      100,
                      Math.max(
                        0,
                        (fScore * fg.final +
                          (cg.quiz === 'final' ? qScore * fg.quiz : 0) +
                          (cg.odev === 'final' ? oScore * fg.odev : 0) +
                          (cg.proje === 'final' ? pScore * fg.proje : 0)) /
                          100
                      )
                    );

                    const avg = Math.min(
                      100,
                      Math.max(0, Math.round((midGroupScore * termWeights.vize + finGroupScore * termWeights.final) / 100))
                    );

                    return {
                      studentNo: v.studentNo,
                      name: v.name,
                      vize: v.finalScore,
                      vizeCarry: v.carryOverBonus,
                      fin: fScore,
                      quiz: qScore,
                      odev: oScore,
                      proje: pScore,
                      midGroupScore: Number(midGroupScore.toFixed(1)),
                      finGroupScore: Number(finGroupScore.toFixed(1)),
                      avg
                    };
                  });

                  const showQuiz = cg.quiz !== 'none' && (quizGrades.length > 0 || mg.quiz > 0 || fg.quiz > 0);
                  const showOdev = cg.odev !== 'none' && (odevGrades.length > 0 || mg.odev > 0 || fg.odev > 0);
                  const showProje = cg.proje !== 'none' && (projeGrades.length > 0 || mg.proje > 0 || fg.proje > 0);

                  const handleExportTermExcel = () => {
                    const wb = XLSX.utils.book_new();
                    const rows = combined.map((c, idx) => ({
                      'Sıra': idx + 1,
                      'Öğrenci No': c.studentNo,
                      'Ad Soyad': c.name,
                      'Vize': c.vize,
                      ...(showQuiz ? { 'Quiz': c.quiz } : {}),
                      ...(showOdev ? { 'Ödev': c.odev } : {}),
                      ...(showProje ? { 'Proje': c.proje } : {}),
                      [`Ara Sınav Grubu (%${termWeights.vize})`]: c.midGroupScore,
                      'Final / Büt': c.fin,
                      [`Final Grubu (%${termWeights.final})`]: c.finGroupScore,
                      'Dönem Ort.': c.avg,
                      'Durum': c.avg >= 50 ? 'Başarılı' : 'Başarısız'
                    }));
                    const ws = XLSX.utils.json_to_sheet(rows);
                    ws['!cols'] = [{ wch: 6 }, { wch: 14 }, { wch: 28 }, { wch: 10 }, { wch: 18 }, { wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 12 }];
                    XLSX.utils.book_append_sheet(wb, ws, 'Donem_Degerlendirme');
                    XLSX.writeFile(wb, `${selectedCourse.code}_Donem_Degerlendirme.xlsx`);
                  };

                  const extraComponents: Array<{ key: 'quiz' | 'odev' | 'proje'; label: string; count: number }> = [
                    { key: 'quiz', label: 'Quiz', count: quizGrades.length },
                    { key: 'odev', label: 'Ödev', count: odevGrades.length },
                    { key: 'proje', label: 'Proje', count: projeGrades.length }
                  ];

                  return (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
                        <h2 style={{ ...styles.pageTitle, margin: 0 }}>{selectedCourse.name} — Dönem Değerlendirme</h2>
                        <div className="no-print" style={{ display: 'flex', gap: '8px' }}>
                          <button type="button" onClick={() => window.print()} style={styles.secondaryBtn}>Yazdır</button>
                          <button type="button" onClick={handleExportTermExcel} disabled={!isValidWeights} style={styles.goldBtn}>Excel (.xlsx) İndir</button>
                        </div>
                      </div>

                      <div className="no-print" style={{ ...styles.adminCard, marginBottom: '1.25rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '1rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '0.9rem', color: '#0b1b32' }}>Dönem Temel Dağılımı</strong>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>Ara Sınav Grubu:</span>
                              <NumberInput min={0} max={100} value={termWeights.vize} onChange={val => setTermWeights(prev => ({ ...prev, vize: val, final: Math.max(0, 100 - val) }))} style={styles.miniInput} />
                              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>%</span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>Final / Büt Grubu:</span>
                              <NumberInput min={0} max={100} value={termWeights.final} onChange={val => setTermWeights(prev => ({ ...prev, final: val }))} style={styles.miniInput} />
                              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>%</span>
                            </div>
                          </div>
                          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: baseTotal === 100 ? '#15803d' : '#b91c1c' }}>
                            Temel Toplam: %{baseTotal} {baseTotal !== 100 && '(100 olmalıdır)'}
                          </span>
                        </div>

                        <div style={{ marginBottom: '1rem', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', padding: '0.65rem 0.85rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>Bileşen Grup Ataması:</span>
                          {extraComponents.map(comp => (
                            <div key={comp.key} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#0f172a' }}>{comp.label}:</span>
                              <select
                                value={cg[comp.key]}
                                onChange={e => {
                                  const nextGrp = e.target.value as 'midterm' | 'final' | 'none';
                                  setGroupConfigs(prev => ({
                                    ...prev,
                                    componentGroup: { ...prev.componentGroup, [comp.key]: nextGrp }
                                  }));
                                }}
                                style={{ ...styles.smallSelect, padding: '0.3rem 0.5rem', fontSize: '0.78rem' }}
                              >
                                <option value="midterm">Ara Sınav Grubu</option>
                                <option value="final">Final Grubu</option>
                                <option value="none">Hariç Tut</option>
                              </select>
                            </div>
                          ))}
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '1rem' }}>
                          <div style={{ padding: '1rem', borderRadius: '8px', border: `1px solid ${midtermTotal === 100 ? '#dbe2ea' : '#fca5a5'}`, background: '#ffffff' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                              <strong style={{ fontSize: '0.86rem', color: '#0b1b32' }}>Ara Sınav Grubu (Genel Katkı: %{termWeights.vize})</strong>
                              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: midtermTotal === 100 ? '#15803d' : '#b91c1c' }}>
                                Grup İçi: %{midtermTotal}
                              </span>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Vize:</span>
                                <NumberInput min={0} max={100} value={mg.vize} onChange={val => setGroupConfigs(prev => ({ ...prev, midtermGroup: { ...prev.midtermGroup, vize: val } }))} style={styles.miniInput} />
                                <span style={{ fontSize: '0.76rem', color: '#64748b' }}>%</span>
                              </div>
                              {extraComponents.filter(c => cg[c.key] === 'midterm').map(c => (
                                <div key={c.key} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{c.label}:</span>
                                  <NumberInput min={0} max={100} value={mg[c.key]} onChange={val => setGroupConfigs(prev => ({ ...prev, midtermGroup: { ...prev.midtermGroup, [c.key]: val } }))} style={styles.miniInput} />
                                  <span style={{ fontSize: '0.76rem', color: '#64748b' }}>%</span>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div style={{ padding: '1rem', borderRadius: '8px', border: `1px solid ${finalTotal === 100 ? '#dbe2ea' : '#fca5a5'}`, background: '#ffffff' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                              <strong style={{ fontSize: '0.86rem', color: '#0b1b32' }}>Final / Bütünleme Grubu (Genel Katkı: %{termWeights.final})</strong>
                              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: finalTotal === 100 ? '#15803d' : '#b91c1c' }}>
                                Grup İçi: %{finalTotal}
                              </span>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Final/Büt:</span>
                                <NumberInput min={0} max={100} value={fg.final} onChange={val => setGroupConfigs(prev => ({ ...prev, finalGroup: { ...prev.finalGroup, final: val } }))} style={styles.miniInput} />
                                <span style={{ fontSize: '0.76rem', color: '#64748b' }}>%</span>
                              </div>
                              {extraComponents.filter(c => cg[c.key] === 'final').map(c => (
                                <div key={c.key} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{c.label}:</span>
                                  <NumberInput min={0} max={100} value={fg[c.key]} onChange={val => setGroupConfigs(prev => ({ ...prev, finalGroup: { ...prev.finalGroup, [c.key]: val } }))} style={styles.miniInput} />
                                  <span style={{ fontSize: '0.76rem', color: '#64748b' }}>%</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>

                        {!isValidWeights && (
                          <div style={{ marginTop: '0.85rem', padding: '0.6rem 0.85rem', borderRadius: '6px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.8rem', fontWeight: 600 }}>
                            Temel dönem dağılımı ve her değerlendirme grubunun kendi içi ağırlık toplamı %100 olmalıdır.
                          </div>
                        )}
                      </div>

                      <div style={styles.adminCard}>
                        <div style={{ overflowX: 'auto' }}>
                          <table style={styles.table}>
                            <thead>
                              <tr>
                                <th style={styles.th}>Öğrenci No</th>
                                <th style={styles.th}>Ad Soyad</th>
                                <th style={styles.th}>Vize (%{mg.vize})</th>
                                {showQuiz && <th style={styles.th}>Quiz ({cg.quiz === 'midterm' ? `Ara %${mg.quiz}` : `Fin %${fg.quiz}`})</th>}
                                {showOdev && <th style={styles.th}>Ödev ({cg.odev === 'midterm' ? `Ara %${mg.odev}` : `Fin %${fg.odev}`})</th>}
                                {showProje && <th style={styles.th}>Proje ({cg.proje === 'midterm' ? `Ara %${mg.proje}` : `Fin %${fg.proje}`})</th>}
                                <th style={styles.th}>Ara Grubu (%{termWeights.vize})</th>
                                <th style={styles.th}>Final/Büt (%{fg.final})</th>
                                <th style={styles.th}>Final Grubu (%{termWeights.final})</th>
                                <th style={styles.th}>Dönem Ort.</th>
                              </tr>
                            </thead>
                            <tbody>
                              {combined.map(c => (
                                <tr key={c.studentNo}>
                                  <td style={styles.td}><code>{c.studentNo}</code></td>
                                  <td style={styles.td}>
                                    {c.name}
                                    {c.vizeCarry > 0 && <span style={{ ...styles.carryOverBadge, marginLeft: '8px' }}>Vize +{c.vizeCarry} Artı</span>}
                                  </td>
                                  <td style={styles.td}>{c.vize}</td>
                                  {showQuiz && <td style={styles.td}>{c.quiz}</td>}
                                  {showOdev && <td style={styles.td}>{c.odev}</td>}
                                  {showProje && <td style={styles.td}>{c.proje}</td>}
                                  <td style={{ ...styles.td, fontWeight: 700, color: '#0b1b32' }}>{c.midGroupScore}</td>
                                  <td style={styles.td}>{c.fin}</td>
                                  <td style={{ ...styles.td, fontWeight: 700, color: '#0b1b32' }}>{c.finGroupScore}</td>
                                  <td style={{ ...styles.td, fontWeight: 700, color: c.avg >= 50 ? '#15803d' : '#991b1b' }}>{c.avg}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </>
            )}
          </main>
        </div>

        {isAddCourseModalOpen && (
          <div style={styles.modalOverlay}>
            <div style={styles.modalContent}>
              <h3 style={styles.modalTitle}>Yeni Ders Ekle</h3>
              <p style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '-0.6rem', marginBottom: '1.1rem' }}>
                Eklediğiniz dersler sadece sizin tarafınızdan düzenlenip silinebilir. Bologna derslerine müdahale edilemez.
              </p>
              <div style={styles.formGroup}>
                <label style={styles.label}>Ders Kodu</label>
                <input type="text" value={newCourseForm.code} onChange={e => setNewCourseForm({ ...newCourseForm, code: e.target.value })} placeholder="Örn: SEC401" style={styles.input} />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Ders Adı</label>
                <input type="text" value={newCourseForm.name} onChange={e => setNewCourseForm({ ...newCourseForm, name: e.target.value })} placeholder="Örn: Uygulamalı Yapay Zeka" style={styles.input} />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>AKTS</label>
                <input type="number" min="1" value={newCourseForm.ects} onChange={e => setNewCourseForm({ ...newCourseForm, ects: e.target.value })} style={styles.input} />
              </div>
              <div style={styles.modalFooter}>
                <button onClick={() => setIsAddCourseModalOpen(false)} style={styles.secondaryBtn}>İptal</button>
                <button onClick={handleAddManualCourse} style={styles.primaryBtn}>Dersi Ekle</button>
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
  contentArea: { flex: 1, padding: '2rem 2.5rem', overflowY: 'auto' },
  contentAreaMobile: { padding: '1rem' },
  breadcrumb: { display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.82rem', color: '#64748b', marginBottom: '1.2rem' },
  crumbLink: { cursor: 'pointer', textDecoration: 'underline', color: '#0b1f3a' },
  summaryRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' },
  statBadge: { backgroundColor: '#ffffff', border: '1px solid #cbd5e1', padding: '0.45rem 0.9rem', borderRadius: '5px', fontSize: '0.82rem', color: '#334155' },
  pageTitle: { fontSize: '1.35rem', fontWeight: 700, color: '#0b1b32', margin: '0 0 1.25rem 0' },
  pageSubTitle: { fontSize: '0.84rem', color: '#64748b', margin: '0.35rem 0 1.5rem 0' },
  adminCard: { backgroundColor: '#ffffff', borderRadius: '12px', padding: '1.5rem 1.65rem', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' },
  cardTitle: { fontSize: '0.98rem', fontWeight: 700, color: '#0b1f3a', margin: '0 0 1.1rem 0', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.7rem' },
  courseGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '1.2rem' },
  courseCard: { backgroundColor: '#ffffff', borderRadius: '12px', padding: '1.35rem', border: '1px solid #e2e8f0', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)', cursor: 'pointer' },
  codeBadge: { backgroundColor: '#0b1f3a', color: '#c8962e', padding: '3px 9px', borderRadius: '4px', fontSize: '0.74rem', fontWeight: 700 },
  bolognaBadge: { backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '2px 7px', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 700 },
  manualBadge: { backgroundColor: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', padding: '2px 7px', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 600 },
  topNavRow: { display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '1.25rem' },
  backNavBtn: { backgroundColor: '#ffffff', color: '#0b1f3a', border: '1px solid #cbd5e1', padding: '0.42rem 0.9rem', borderRadius: '5px', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer' },
  sectionHeaderRow: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '0.85rem' },
  sectionHeading: { margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#0b1f3a' },
  sectionHint: { fontSize: '0.78rem', color: '#64748b' },
  hubGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' },
  hubCard: { backgroundColor: '#ffffff', borderRadius: '12px', padding: '1.35rem', border: '1px solid #e2e8f0', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.03)', display: 'flex', flexDirection: 'column', alignItems: 'flex-start' },
  hubCategoryTag: { fontSize: '0.67rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.07em' },
  termBannerCard: { marginTop: '1.5rem', backgroundColor: '#ffffff', borderRadius: '8px', padding: '1.15rem 1.4rem', border: '1px solid #dbe2ea', borderLeft: '4px solid #c8962e', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' },
  stepperCard: { backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1.1rem 1.5rem', marginBottom: '1.25rem', boxShadow: '0 1px 3px rgba(15,23,42,0.03)' },
  stepper: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', maxWidth: '860px', margin: '0 auto', gap: '8px', overflowX: 'auto' },
  stepItem: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' },
  stepCircle: { width: '32px', height: '32px', borderRadius: '50%', border: '2px solid', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.84rem' },
  radioCard: { display: 'flex', alignItems: 'center', gap: '8px', padding: '0.65rem 1rem', border: '1px solid #cbd5e1', borderRadius: '5px', fontSize: '0.84rem', fontWeight: 600, cursor: 'pointer', backgroundColor: '#f8fafc' },
  uploadBox: { border: '1px dashed #94a3b8', borderRadius: '6px', padding: '1.1rem', textAlign: 'center', backgroundColor: '#ffffff', fontSize: '0.84rem' },
  okText: { marginTop: '8px', fontSize: '0.78rem', fontWeight: 700, color: '#15803d' },
  infoBanner: { marginTop: '1rem', padding: '0.8rem 1rem', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '5px', fontSize: '0.8rem', color: '#92400e' },
  okBanner: { backgroundColor: '#dcfce7', color: '#166534', padding: '0.9rem 1rem', borderRadius: '5px', fontWeight: 600, fontSize: '0.86rem' },
  lockWarning: { backgroundColor: '#fef2f2', border: '1px solid #fca5a5', color: '#991b1b', padding: '0.85rem 1rem', borderRadius: '5px', fontSize: '0.84rem' },
  matchStatCard: { backgroundColor: '#f8fafc', padding: '0.9rem 1rem', borderRadius: '5px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '4px' },
  matchItemCard: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', padding: '1rem', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff' },
  lineTag: { backgroundColor: '#e2e8f0', color: '#334155', padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700 },
  dangerTag: { backgroundColor: '#fee2e2', color: '#991b1b', padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700 },
  warnTag: { backgroundColor: '#fef3c7', color: '#92400e', padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700 },
  carryOverBadge: { marginTop: '4px', display: 'inline-block', backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d', padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700 },
  vizeReminderBadge: { marginTop: '4px', display: 'flex', alignItems: 'center', gap: '8px', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '3px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700, width: 'fit-content' },
  applyCarryBtn: { backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', padding: '2px 7px', borderRadius: '3px', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' },
  smallSelect: { padding: '0.45rem 0.6rem', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.82rem', backgroundColor: '#ffffff' },
  wizardFooter: { display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid #f1f5f9' },
  formGroup: { marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' },
  label: { fontSize: '0.82rem', fontWeight: 600, color: '#334155' },
  input: { padding: '0.6rem 0.85rem', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.86rem', boxSizing: 'border-box', width: '100%' },
  miniInput: { width: '58px', padding: '0.35rem', borderRadius: '4px', border: '1px solid #cbd5e1', textAlign: 'center' },
  primaryBtn: { backgroundColor: '#0b1f3a', color: '#ffffff', border: 'none', padding: '0.6rem 1.2rem', borderRadius: '5px', fontWeight: 600, fontSize: '0.84rem', cursor: 'pointer' },
  primaryBtnSmall: { backgroundColor: '#0b1f3a', color: '#ffffff', border: 'none', padding: '0.42rem 0.85rem', borderRadius: '4px', fontWeight: 600, fontSize: '0.76rem', cursor: 'pointer' },
  goldBtn: { backgroundColor: '#c8962e', color: '#0b1f3a', border: 'none', padding: '0.6rem 1.2rem', borderRadius: '5px', fontWeight: 700, fontSize: '0.84rem', cursor: 'pointer' },
  goldBtnSmall: { backgroundColor: '#c8962e', color: '#0b1f3a', border: 'none', padding: '0.42rem 0.85rem', borderRadius: '4px', fontWeight: 700, fontSize: '0.76rem', cursor: 'pointer' },
  secondaryBtn: { backgroundColor: '#ffffff', color: '#0b1f3a', border: '1px solid #cbd5e1', padding: '0.6rem 1.15rem', borderRadius: '5px', fontWeight: 600, fontSize: '0.84rem', cursor: 'pointer' },
  secondaryBtnSmall: { backgroundColor: '#ffffff', color: '#0b1f3a', border: '1px solid #cbd5e1', padding: '0.42rem 0.85rem', borderRadius: '4px', fontWeight: 600, fontSize: '0.76rem', cursor: 'pointer' },
  dangerBtnSmall: { backgroundColor: '#fef2f2', color: '#991b1b', border: '1px solid #fca5a5', padding: '0.35rem 0.7rem', borderRadius: '4px', fontWeight: 600, fontSize: '0.74rem', cursor: 'pointer' },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { textAlign: 'left', padding: '0.75rem', backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0', fontSize: '0.78rem', color: '#475569' },
  td: { padding: '0.75rem', borderBottom: '1px solid #f1f5f9', fontSize: '0.84rem' },
  emptyText: { textAlign: 'center', padding: '1.5rem', color: '#64748b', fontSize: '0.88rem' },
  kpiGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem' },
  kpiCard: { backgroundColor: '#ffffff', padding: '1.1rem 1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' },
  kpiLabel: { fontSize: '0.68rem', fontWeight: 700, color: '#64748b' },
  kpiValue: { fontSize: '1.6rem', fontWeight: 700, color: '#0b1f3a' },
  sampleGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '0.9rem' },
  samplePaperCard: { backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderTop: '3px solid #0b1f3a', borderRadius: '6px', padding: '0.9rem' },
  chartArea: { display: 'flex', justifyContent: 'space-around', alignItems: 'flex-end', height: '200px', paddingTop: '1rem', borderBottom: '1px solid #e2e8f0' },
  barCol: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%', gap: '4px' },
  circleGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(105px, 1fr))', gap: '10px' },
  circleCard: { border: '1px solid #e2e8f0', borderRadius: '6px', padding: '0.9rem 0.5rem', display: 'flex', flexDirection: 'column', alignItems: 'center' },
  donut: { width: '56px', height: '56px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  donutInner: { width: '42px', height: '42px', borderRadius: '50%', backgroundColor: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 700, color: '#0b1f3a' },
  outcomeRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', backgroundColor: '#f8fafc', padding: '0.8rem 1rem', borderRadius: '6px', marginBottom: '0.6rem' },
  modalOverlay: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(6, 19, 37, 0.55)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
  modalContent: { backgroundColor: '#ffffff', width: '100%', maxWidth: '460px', borderRadius: '6px', padding: '1.75rem', border: '1px solid #e2e8f0', boxSizing: 'border-box' },
  modalTitle: { fontSize: '1.1rem', fontWeight: 700, color: '#0b1f3a', margin: '0 0 1rem 0' },
  modalFooter: { display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid #f1f5f9' }
};