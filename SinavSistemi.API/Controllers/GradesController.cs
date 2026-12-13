using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SinavSistemi.API.Data;
using SinavSistemi.API.Models;
using System.Security.Claims;
using System.Text.Json;

namespace SinavSistemi.API.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize]
    public class GradesController : ControllerBase
    {
        private readonly AppDbContext _context;

        public GradesController(AppDbContext context)
        {
            _context = context;
        }

        private string CurrentActor => User.Identity?.Name ?? "Bilinmeyen Kullanıcı";

        public class CourseAssistantDto
        {
            public string? Id { get; set; }
            public string CourseCode { get; set; } = "";
            public string Name { get; set; } = "";
            public string Email { get; set; } = "";
            public string Title { get; set; } = "Yardımcı Öğretim Elemanı";
            public string AssignedBy { get; set; } = "";
        }

        // 1. Sadece Giriş Yapan Hocaya Ait Dersleri Getir
        [HttpGet("instructor/{instructorName}/courses")]
        public async Task<ActionResult<IEnumerable<Course>>> GetInstructorCourses(string instructorName)
        {
            var tr = new System.Globalization.CultureInfo("tr-TR");
            var currentEmail = (User.FindFirstValue(ClaimTypes.Email) ?? "").Trim().ToLowerInvariant();
            var dbUser = await _context.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == currentEmail);

            var targetFull = instructorName.Trim().ToLower(tr);
            var targetBare = (dbUser?.Name ?? "").Trim().ToLower(tr);

            var allCourses = await _context.Courses.ToListAsync();
            var matched = allCourses.Where(c =>
            {
                var cInst = (c.Instructor ?? "").Trim().ToLower(tr);
                var cOwner = (c.CreatedByEmail ?? "").Trim().ToLowerInvariant();

                if (!string.IsNullOrEmpty(currentEmail) && cOwner == currentEmail)
                    return true;
                if (cInst == targetFull)
                    return true;
                if (!string.IsNullOrEmpty(targetBare) && (cInst == targetBare || cInst.EndsWith(" " + targetBare)))
                    return true;

                return false;
            }).ToList();

            return Ok(matched);
        }

        // 2. Bir Derse Ait Kaydedilmiş Tüm Notları Getir
        [HttpGet("course/{courseCode}")]
        public async Task<ActionResult<IEnumerable<StudentGrade>>> GetGradesByCourse(string courseCode)
        {
            var grades = await _context.StudentGrades
                .Where(g => g.CourseId == courseCode)
                .ToListAsync();

            return Ok(grades);
        }

        // 3. Optik / Klasik Notları Toplu Olarak Veritabanına Kaydet
        [HttpPost("save-bulk")]
        public async Task<IActionResult> SaveBulkGrades([FromBody] List<StudentGrade> grades)
        {
            if (grades == null || !grades.Any())
                return BadRequest(new { message = "Kaydedilecek not verisi bulunamadı." });

            var courseId = grades.First().CourseId;
            var examType = grades.First().ExamType;
            var evaluator = CurrentActor;

            foreach (var grade in grades)
            {
                grade.EvaluatorId = evaluator;
            }

            var existingGrades = await _context.StudentGrades
                .Where(g => g.CourseId == courseId && g.ExamType == examType)
                .ToListAsync();

            if (existingGrades.Any())
            {
                _context.StudentGrades.RemoveRange(existingGrades);
            }

            await _context.StudentGrades.AddRangeAsync(grades);

            _context.AuditLogs.Add(new AuditLog
            {
                User = evaluator,
                Action = "Toplu Sınav Değerlendirme",
                Details = $"{courseId} kodlu dersin {examType} sonuçları ({grades.Count} Öğrenci) sisteme yüklendi.",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });

            await _context.SaveChangesAsync();
            return Ok(new { message = "Sınav sonuçları başarıyla kaydedildi." });
        }

        // 4. Kaydedilmiş Sınav Detaylarını Getir (PostgreSQL)
        [HttpGet("exam-sessions")]
        public async Task<IActionResult> GetExamSessions()
        {
            var rows = await _context.ExamSessions.ToListAsync();
            var result = new Dictionary<string, Dictionary<string, JsonElement>>();

            foreach (var row in rows)
            {
                if (!result.ContainsKey(row.CourseCode))
                    result[row.CourseCode] = new Dictionary<string, JsonElement>();

                using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(row.DataJson) ? "{}" : row.DataJson);
                result[row.CourseCode][row.ExamType] = doc.RootElement.Clone();
            }

            return Ok(result);
        }

        // 5. Sınav Detaylarını PostgreSQL'e Kalıcı Kaydet
        [HttpPost("exam-sessions")]
        public async Task<IActionResult> SaveExamSessions([FromBody] Dictionary<string, Dictionary<string, JsonElement>> sessions)
        {
            if (sessions == null)
                return BadRequest(new { message = "Geçersiz sınav oturumu verisi." });

            var existing = await _context.ExamSessions.ToListAsync();

            foreach (var (courseCode, examMap) in sessions)
            {
                if (examMap == null) continue;
                foreach (var (examType, dataElem) in examMap)
                {
                    var json = dataElem.GetRawText();
                    var match = existing.FirstOrDefault(e =>
                        string.Equals(e.CourseCode, courseCode, StringComparison.OrdinalIgnoreCase) &&
                        string.Equals(e.ExamType, examType, StringComparison.OrdinalIgnoreCase));

                    if (match != null)
                    {
                        match.DataJson = json;
                        match.UpdatedAt = DateTime.UtcNow;
                    }
                    else
                    {
                        var entity = new ExamSession
                        {
                            CourseCode = courseCode,
                            ExamType = examType,
                            DataJson = json,
                            UpdatedAt = DateTime.UtcNow
                        };
                        _context.ExamSessions.Add(entity);
                        existing.Add(entity);
                    }
                }
            }

            await _context.SaveChangesAsync();
            return Ok(new { message = "Sınav detayları veritabanına kaydedildi." });
        }
        public class ReviewReportRequest
        {
            public string Status { get; set; } = "Onaylandı"; // "Onaylandı" veya "Revizyon İstendi"
            public string? RevisionNote { get; set; }
        }

        [HttpPost("exam-sessions/{id}/submit")]
        [Authorize]
        public async Task<IActionResult> SubmitExamReport(string id)
        {
            var session = await _context.ExamSessions.FindAsync(id);
            if (session == null) return NotFound(new { message = "Sınav raporu bulunamadı." });

            var userEmail = User.FindFirst(ClaimTypes.Email)?.Value ?? "Bilinmiyor";
            session.ReportStatus = "Gönderildi";
            session.SubmittedAt = DateTime.UtcNow;
            session.RevisionNote = null;

            _context.AuditLogs.Add(new AuditLog
            {
                
                User = userEmail,
                Action = "Rapor Gönderildi",
                Details = $"{session.CourseCode} - {session.ExamType} raporu Bölüm Başkanlığına gönderildi.",
                Timestamp = DateTime.UtcNow
            });

            await _context.SaveChangesAsync();
            return Ok(new { message = "Rapor Bölüm Başkanlığına gönderildi.", session });
        }

        [HttpPost("exam-sessions/{id}/review")]
        [Authorize(Roles = "Bölüm Başkanı,Süper Admin")]
        public async Task<IActionResult> ReviewExamReport(string id, [FromBody] ReviewReportRequest req)
        {
            var session = await _context.ExamSessions.FindAsync(id);
            if (session == null) return NotFound(new { message = "Sınav raporu bulunamadı." });

            if (req.Status != "Onaylandı" && req.Status != "Revizyon İstendi")
                return BadRequest(new { message = "Geçersiz rapor durumu." });

            var userEmail = User.FindFirst(ClaimTypes.Email)?.Value ?? "Bilinmiyor";
            session.ReportStatus = req.Status;
            session.RevisionNote = req.Status == "Revizyon İstendi" ? req.RevisionNote : null;

            _context.AuditLogs.Add(new AuditLog
            {
                
                User = userEmail,
                Action = $"Rapor {req.Status}",
                Details = $"{session.CourseCode} - {session.ExamType}: {req.Status}" +
                          (string.IsNullOrWhiteSpace(req.RevisionNote) ? "" : $" (Not: {req.RevisionNote})"),
                Timestamp = DateTime.UtcNow
            });

            await _context.SaveChangesAsync();
            return Ok(new { message = $"Rapor durumu '{req.Status}' olarak güncellendi.", session });
        }

        // 6. YARDIMCI ÖĞRETİM ELEMANI ATAMALARINI GETİR (PostgreSQL)
        [HttpGet("assistants")]
        public async Task<IActionResult> GetAssistants()
        {
            var list = await _context.CourseAssistants.ToListAsync();
            return Ok(list);
        }

        // 7. YARDIMCI ÖĞRETİM ELEMANI ATA (PostgreSQL)
        [HttpPost("assistants")]
        [Authorize(Roles = "Öğretim Üyesi,Bölüm Başkanı,Süper Admin")]
        public async Task<IActionResult> AssignAssistant([FromBody] CourseAssistantDto req)
        {
            if (string.IsNullOrWhiteSpace(req.CourseCode) || string.IsNullOrWhiteSpace(req.Name) || string.IsNullOrWhiteSpace(req.Email))
                return BadRequest(new { message = "Ders kodu, ad soyad ve e-posta zorunludur." });

            var normalizedEmail = req.Email.Trim().ToLower();
            var normalizedCourse = req.CourseCode.Trim();
            var callerDept = User.FindFirstValue("Department") ?? "Bilgisayar Mühendisliği";

            var alreadyAssigned = await _context.CourseAssistants.AnyAsync(a =>
                a.CourseCode.ToLower() == normalizedCourse.ToLower() &&
                a.Email.ToLower() == normalizedEmail);

            if (alreadyAssigned)
                return BadRequest(new { message = "Bu yardımcı öğretim elemanı zaten bu derse atanmış." });

            var existingUser = await _context.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail);
            bool createdNewUser = false;
            if (existingUser == null)
            {
                var newUser = new User
                {
                    Name = req.Name.Trim(),
                    Email = req.Email.Trim(),
                    Title = "Yardımcı Öğretim Elemanı",
                    Department = callerDept,
                    Role = "Yardımcı Öğretim Elemanı",
                    Status = "Aktif",
                    Password = BCrypt.Net.BCrypt.HashPassword("123456")
                };
                _context.Users.Add(newUser);
                createdNewUser = true;
            }

            var assignment = new CourseAssistant
            {
                Id = $"AST-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}",
                CourseCode = normalizedCourse,
                Name = req.Name.Trim(),
                Email = req.Email.Trim(),
                Title = "Yardımcı Öğretim Elemanı",
                AssignedBy = CurrentActor
            };

            _context.CourseAssistants.Add(assignment);
            _context.AuditLogs.Add(new AuditLog
            {
                User = CurrentActor,
                Action = "Yardımcı Öğretim Elemanı Atama",
                Details = $"{assignment.Name} ({assignment.Email}), {assignment.CourseCode} dersine atandı.",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });

            await _context.SaveChangesAsync();

            return Ok(new
            {
                assistant = assignment,
                createdNewUser,
                message = createdNewUser
                    ? "Yardımcı Öğretim Elemanı atandı ve hesabı oluşturuldu (Başlangıç şifresi: 123456)."
                    : "Mevcut Yardımcı Öğretim Elemanı derse atandı."
            });
        }

        // 8. YARDIMCI ÖĞRETİM ELEMANI YETKİSİNİ KALDIR (PostgreSQL)
        [HttpDelete("assistants/{id}")]
        [Authorize(Roles = "Öğretim Üyesi,Bölüm Başkanı,Süper Admin")]
        public async Task<IActionResult> RemoveAssistant(string id)
        {
            var target = await _context.CourseAssistants.FirstOrDefaultAsync(a => a.Id == id);
            if (target == null) return NotFound(new { message = "Atama kaydı bulunamadı." });

            _context.CourseAssistants.Remove(target);
            _context.AuditLogs.Add(new AuditLog
            {
                User = CurrentActor,
                Action = "Yardımcı Yetkisi Kaldırma",
                Details = $"{target.Name} kullanıcısının {target.CourseCode} dersi yetkisi kaldırıldı.",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });

            await _context.SaveChangesAsync();
            return NoContent();
        }
    }
}