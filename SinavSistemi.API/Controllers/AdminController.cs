using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SinavSistemi.API.Data;
using SinavSistemi.API.Models;
using SinavSistemi.API.Services;

namespace SinavSistemi.API.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize]
    public class AdminController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly BolognaService _bolognaService;

        public AdminController(AppDbContext context, BolognaService bolognaService)
        {
            _context = context;
            _bolognaService = bolognaService;
        }

        private string CurrentActor => User.Identity?.Name ?? "Sistem Yöneticisi";
        private string CurrentRole => User.FindFirstValue(ClaimTypes.Role) ?? "";
        private string CurrentEmail => User.FindFirstValue(ClaimTypes.Email) ?? "";
        private string CurrentDepartment => User.FindFirstValue("Department") ?? "";

        public class CourseUpsertDto
        {
            public string Code { get; set; } = "";
            public string Name { get; set; } = "";
            public int Ects { get; set; } = 5;
            public string? Department { get; set; }
            public string? Instructor { get; set; }
            public string? Section { get; set; }
            public string? Status { get; set; }
        }

        public record BolognaSyncRequest(string? Url, string? Department);
        public record StaffSyncRequest(string? Url, string? Department);

        // ==================== KULLANICILAR ====================

        [HttpGet("users")]
        public async Task<IActionResult> GetUsers()
        {
            var users = await _context.Users.Select(u => new
            {
                u.Id,
                u.Name,
                u.Email,
                u.Title,
                u.Department,
                u.Role,
                u.Status,
                u.PhotoUrl
            }).ToListAsync();

            return Ok(users);
        }

        [HttpPost("users")]
        [Authorize(Roles = "Süper Admin,Öğretim Üyesi")]
        public async Task<IActionResult> AddUser(User user)
        {
            if (CurrentRole == "Öğretim Üyesi" && user.Role != "Yardımcı Öğretim Elemanı")
                return Forbid();

            var emailLower = user.Email.Trim().ToLower();
            if (await _context.Users.AnyAsync(u => u.Email.ToLower() == emailLower))
                return BadRequest(new { message = "Bu e-posta adresi ile kayıtlı bir kullanıcı zaten mevcut." });

            user.Email = user.Email.Trim();
            var tempPassword = Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(8))
                .Replace("+", "A").Replace("/", "B").Replace("=", "")[..10];
            user.Password = BCrypt.Net.BCrypt.HashPassword(tempPassword);
            user.MustChangePassword = true;
            _context.Users.Add(user);
            await _context.SaveChangesAsync();

            _context.AuditLogs.Add(new AuditLog
            {
                User = CurrentActor,
                Action = "Personel Ekleme",
                Details = $"{user.Title} {user.Name} sisteme eklendi.",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });
            await _context.SaveChangesAsync();

            return CreatedAtAction(nameof(GetUsers), new { id = user.Id }, new
            {
                user.Id,
                user.Name,
                user.Email,
                user.Title,
                user.Department,
                user.Role,
                user.Status,
                user.PhotoUrl,
                user.MustChangePassword,
                tempPassword
            });
        }

        [HttpPut("users/{id}")]
        [Authorize(Roles = "Süper Admin")]
        public async Task<IActionResult> UpdateUser(int id, User updatedUser)
        {
            var user = await _context.Users.FindAsync(id);
            if (user == null) return NotFound();

            user.Name = updatedUser.Name;
            user.Email = updatedUser.Email.Trim();
            user.Title = updatedUser.Title;
            user.Department = updatedUser.Department;
            user.Role = updatedUser.Role;

            _context.AuditLogs.Add(new AuditLog
            {
                User = CurrentActor,
                Action = "Personel Güncelleme",
                Details = $"{user.Name} bilgileri güncellendi.",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });
            await _context.SaveChangesAsync();
            return NoContent();
        }

        [HttpDelete("users/{id}")]
        [Authorize(Roles = "Süper Admin")]
        public async Task<IActionResult> DeleteUser(int id)
        {
            var user = await _context.Users.FindAsync(id);
            if (user == null) return NotFound();

            _context.Users.Remove(user);
            _context.AuditLogs.Add(new AuditLog
            {
                User = CurrentActor,
                Action = "Personel Silme",
                Details = $"{user.Name} sistemden silindi.",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });
            await _context.SaveChangesAsync();
            return NoContent();
        }

        // ==================== DERSLER ====================

        [HttpGet("courses")]
        public async Task<ActionResult<IEnumerable<Course>>> GetCourses()
        {
            return await _context.Courses.ToListAsync();
        }

        [HttpPost("courses")]
        [Authorize(Roles = "Süper Admin,Bölüm Başkanı,Öğretim Üyesi")]
        public async Task<IActionResult> AddCourse([FromBody] CourseUpsertDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.Code) || string.IsNullOrWhiteSpace(dto.Name))
                return BadRequest(new { message = "Ders kodu ve ders adı zorunludur." });

            var codeUpper = dto.Code.Trim().ToUpperInvariant();
            var dept = (CurrentRole == "Öğretim Üyesi" || CurrentRole == "Bölüm Başkanı") && !string.IsNullOrWhiteSpace(CurrentDepartment)
                ? CurrentDepartment
                : (dto.Department?.Trim() ?? "");

            if (string.IsNullOrWhiteSpace(dept))
                return BadRequest(new { message = "Bölüm bilgisi zorunludur." });

            var instructorName = !string.IsNullOrWhiteSpace(dto.Instructor)
                ? dto.Instructor.Trim()
                : "Atanmadı";

            if (CurrentRole == "Öğretim Üyesi")
            {
                var dbUser = await _context.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == CurrentEmail.ToLower());
                if (dbUser != null)
                {
                    instructorName = $"{dbUser.Title} {dbUser.Name}".Trim();
                    if (!string.IsNullOrWhiteSpace(dbUser.Department))
                        dept = dbUser.Department;
                }
                else
                {
                    instructorName = CurrentActor;
                }
            }

            var exists = await _context.Courses.AnyAsync(c =>
                c.Code.ToUpper() == codeUpper && c.Department.ToLower() == dept.ToLower());
            if (exists)
                return BadRequest(new { message = $"{codeUpper} kodlu ders bu bölümde zaten kayıtlı." });
            var allUsers = await _context.Users.ToListAsync();
            var course = new Course
            {
                Code = codeUpper,
                Name = dto.Name.Trim(),
                Ects = dto.Ects > 0 ? dto.Ects : 5,
                Department = dept,
                Instructor = MatchInstructorFromUsers(dto.Instructor, allUsers),
                Section = string.IsNullOrWhiteSpace(dto.Section) ? "NÖ" : dto.Section.Trim(),
                Status = string.IsNullOrWhiteSpace(dto.Status) ? "Aktif" : dto.Status.Trim(),
                Source = "Manual",
                CreatedByEmail = CurrentEmail
            };

            _context.Courses.Add(course);
            await _context.SaveChangesAsync();

            _context.AuditLogs.Add(new AuditLog
            {
                User = CurrentActor,
                Action = "Ders Ekleme",
                Details = $"{course.Code} - {course.Name} eklendi.",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });
            await _context.SaveChangesAsync();
            return CreatedAtAction(nameof(GetCourses), new { id = course.Id }, course);
        }
        private static string CleanAcademicName(string? name)
{
    if (string.IsNullOrWhiteSpace(name)) return "";
    var tr = new System.Globalization.CultureInfo("tr-TR");
    var lower = name.Trim().ToLower(tr);

    string[] titles = {
        "prof. dr.", "doç. dr.", "dr. öğr. üyesi", "öğr. gör. dr.", "öğr. gör.",
        "arş. gör. dr.", "arş. gör.", "yrd. doç. dr.", "uzman", "bilgisayar işletmeni", "dr."
    };

    foreach (var t in titles)
        lower = lower.Replace(t, "");

    return System.Text.RegularExpressions.Regex.Replace(lower, @"\s+", " ").Trim();
}

private static string MatchInstructorFromUsers(string? bolognaCoordinator, List<User> users)
{
    var cleanCoord = CleanAcademicName(bolognaCoordinator);
    if (string.IsNullOrWhiteSpace(cleanCoord))
        return "Atanmadı";

    var matched = users.FirstOrDefault(u =>
    {
        var cleanUser = CleanAcademicName(u.Name);
        var cleanFull = CleanAcademicName($"{u.Title} {u.Name}");
        return (!string.IsNullOrWhiteSpace(cleanUser) && (cleanUser == cleanCoord || cleanUser.Contains(cleanCoord) || cleanCoord.Contains(cleanUser))) ||
               (!string.IsNullOrWhiteSpace(cleanFull) && (cleanFull == cleanCoord || cleanFull.Contains(cleanCoord) || cleanCoord.Contains(cleanFull)));
    });

    return matched != null ? $"{matched.Title} {matched.Name}".Trim() : bolognaCoordinator!.Trim();
}

        [HttpPut("courses/{id}")]
        [Authorize(Roles = "Süper Admin,Bölüm Başkanı,Öğretim Üyesi")]
        public async Task<IActionResult> UpdateCourse(int id, [FromBody] CourseUpsertDto dto)
        {
            var course = await _context.Courses.FindAsync(id);
            if (course == null) return NotFound();

            if (CurrentRole == "Bölüm Başkanı" &&
                !string.Equals(course.Department, CurrentDepartment, StringComparison.OrdinalIgnoreCase))
            {
                return Forbid();
            }

            if (CurrentRole == "Öğretim Üyesi")
            {
                if (course.Source == "Bologna" || !string.Equals(course.CreatedByEmail, CurrentEmail, StringComparison.OrdinalIgnoreCase))
                    return Forbid();
            }

            if (!string.IsNullOrWhiteSpace(dto.Code)) course.Code = dto.Code.Trim().ToUpperInvariant();
            if (!string.IsNullOrWhiteSpace(dto.Name)) course.Name = dto.Name.Trim();
            if (dto.Ects > 0) course.Ects = dto.Ects;
            if (!string.IsNullOrWhiteSpace(dto.Department) && CurrentRole == "Süper Admin")
                course.Department = dto.Department.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Instructor)) course.Instructor = dto.Instructor.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Section)) course.Section = dto.Section.Trim();

            _context.AuditLogs.Add(new AuditLog
            {
                User = CurrentActor,
                Action = "Ders Güncelleme",
                Details = $"{course.Code} kodlu ders güncellendi.",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });
            await _context.SaveChangesAsync();
            return NoContent();
        }

        [HttpDelete("courses/{id}")]
        [Authorize(Roles = "Süper Admin,Bölüm Başkanı,Öğretim Üyesi")]
        public async Task<IActionResult> DeleteCourse(int id)
        {
            var course = await _context.Courses.FindAsync(id);
            if (course == null) return NotFound();

            if (CurrentRole == "Bölüm Başkanı" &&
                !string.Equals(course.Department, CurrentDepartment, StringComparison.OrdinalIgnoreCase))
            {
                return Forbid();
            }

            if (CurrentRole == "Öğretim Üyesi")
            {
                if (course.Source == "Bologna" || !string.Equals(course.CreatedByEmail, CurrentEmail, StringComparison.OrdinalIgnoreCase))
                    return Forbid();
            }

            _context.Courses.Remove(course);
            _context.AuditLogs.Add(new AuditLog
            {
                User = CurrentActor,
                Action = "Ders Silme",
                Details = $"{course.Code} sistemden silindi.",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });
            await _context.SaveChangesAsync();
            return NoContent();
        }

        // ==================== BOLOGNA & PERSONEL SENKRONİZASYONU ====================

        [HttpPost("departments/sync-bologna")]
        [Authorize(Roles = "Süper Admin")]
        public async Task<IActionResult> SyncBolognaDepartments()
        {
            List<string> fetched;
            try
            {
                fetched = await _bolognaService.FetchDepartmentsAsync();
            }
            catch (Exception ex)
            {
                return StatusCode(502, new { message = $"Bologna birimler sayfasına erişilemedi: {ex.Message}" });
            }

            if (fetched.Count == 0)
                return BadRequest(new { message = "Bologna sayfasından bölüm listesi çekilemedi." });

            var existing = await _context.Departments.ToListAsync();
            int added = 0;

            foreach (var name in fetched)
            {
                if (!existing.Any(d => string.Equals(d.Name.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase)))
                {
                    var dept = new Department { Name = name.Trim() };
                    _context.Departments.Add(dept);
                    existing.Add(dept);
                    added++;
                }
            }

            _context.AuditLogs.Add(new AuditLog
            {
                User = CurrentActor,
                Action = "Bologna Bölüm Senkronizasyonu",
                Details = $"Bologna üzerinden {fetched.Count} bölüm tarandı, {added} yeni bölüm eklendi.",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });

            await _context.SaveChangesAsync();

            var allDepts = existing.Select(d => d.Name).OrderBy(n => n).ToList();
            return Ok(new
            {
                message = $"Bölümler senkronize edildi. {added} yeni bölüm eklendi (Toplam: {allDepts.Count}).",
                departments = allDepts
            });
        }

        [HttpPost("courses/sync-bologna")]
[Authorize(Roles = "Süper Admin,Bölüm Başkanı")]
public async Task<IActionResult> SyncBolognaCourses([FromBody] BolognaSyncRequest? req)
{
    var targetDept = CurrentRole == "Bölüm Başkanı" && !string.IsNullOrWhiteSpace(CurrentDepartment)
        ? CurrentDepartment
        : (req?.Department?.Trim() ?? "");

    if (string.IsNullOrWhiteSpace(targetDept))
        return BadRequest(new { message = "Senkronizasyon için bölüm seçimi zorunludur." });

    List<BolognaCourseDto> fetched;
    try
    {
        fetched = await _bolognaService.FetchCoursesByDepartmentAsync(targetDept, req?.Url);
    }
    catch (Exception ex)
    {
        return StatusCode(502, new { message = $"Bologna sayfasına erişilemedi ({targetDept}): {ex.Message}" });
    }

    if (fetched.Count == 0)
        return BadRequest(new { message = $"{targetDept} bölümü için Bologna sayfasında ders tablosu bulunamadı." });

    var tr = new System.Globalization.CultureInfo("tr-TR");
    var allCourses = await _context.Courses.ToListAsync();
    var existingCourses = allCourses
        .Where(c => string.Equals(c.Department?.Trim(), targetDept.Trim(), StringComparison.OrdinalIgnoreCase) ||
                    (c.Department?.Trim().ToLower(tr) == targetDept.Trim().ToLower(tr)))
        .ToList();

    var existingUsers = await _context.Users.ToListAsync();
    int added = 0;
    int updated = 0;

    foreach (var item in fetched)
    {
        var code = (item.Code ?? "").Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(code)) continue;

        var matchedInstructor = MatchInstructorFromUsers(item.Instructor, existingUsers);

        var match = existingCourses.FirstOrDefault(c =>
            string.Equals(c.Code?.Trim(), code, StringComparison.OrdinalIgnoreCase));

        if (match == null)
        {
            var newCourse = new Course
            {
                Code = code,
                Name = item.Name.Trim(),
                Ects = item.Ects,
                Department = targetDept.Trim(),
                Instructor = matchedInstructor,
                Semester = item.Semester,
                Status = "Aktif",
                Source = "Bologna"
            };
            _context.Courses.Add(newCourse);
            existingCourses.Add(newCourse);
            added++;
        }
        else
        {
            match.Name = item.Name.Trim();
            match.Ects = item.Ects;
            match.Semester = item.Semester;
            match.Source = "Bologna";
            if (string.IsNullOrWhiteSpace(match.Instructor) || match.Instructor == "Atanmadı" || match.Instructor.StartsWith("Öğretim Elemanı "))
                match.Instructor = matchedInstructor;
            updated++;
        }
    }

    _context.AuditLogs.Add(new AuditLog
    {
        User = CurrentActor,
        Action = "Bologna Ders Senkronizasyonu",
        Details = $"{targetDept}: {added} yeni ders eklendi, {updated} ders güncellendi.",
        Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
    });

    await _context.SaveChangesAsync();
    return Ok(new
    {
        message = $"{targetDept} senkronizasyonu tamamlandı. {added} yeni ders, {updated} güncellenen ders.",
        added,
        updated
    });
}
private static string DetermineRoleFromSelcukText(string? cardText, string? title)
{
    var combined = $"{cardText} {title}".ToLower(new System.Globalization.CultureInfo("tr-TR"));

    if (combined.Contains("bölüm başkanı") && !combined.Contains("yardımcı"))
        return "Bölüm Başkanı";

    if (combined.Contains("arş. gör") || combined.Contains("araştırma görevlisi") ||
        combined.Contains("bilgisayar işletmeni") || combined.Contains("tekniker") ||
        combined.Contains("memur"))
        return "Yardımcı Öğretim Elemanı";

    return "Öğretim Üyesi";
}
        [HttpPost("users/sync-selcuk")]
        [Authorize(Roles = "Süper Admin,Bölüm Başkanı")]
        
        public async Task<IActionResult> SyncDepartmentStaff([FromBody] StaffSyncRequest? req)
        {
            
            var targetDept = CurrentRole == "Bölüm Başkanı" && !string.IsNullOrWhiteSpace(CurrentDepartment)
                ? CurrentDepartment
                : (req?.Department?.Trim() ?? "");

            if (string.IsNullOrWhiteSpace(targetDept))
                return BadRequest(new { message = "Senkronizasyon için bölüm seçimi zorunludur." });

            List<SelcukStaffDto> fetched;
            try
            {
                fetched = await _bolognaService.FetchDepartmentStaffAsync(targetDept, req?.Url);
            }
            catch (Exception ex)
            {
                return StatusCode(502, new { message = $"Personel sayfasına erişilemedi: {ex.Message}" });
            }

            if (fetched.Count == 0)
                return BadRequest(new { message = $"{targetDept} bölümü için sayfadan personel kaydı ayrıştırılamadı." });

            var existingUsers = await _context.Users.ToListAsync();
            int added = 0;

            foreach (var item in fetched)
            {
                var existing = existingUsers.FirstOrDefault(u =>
                    string.Equals(u.Email.Trim(), item.Email.Trim(), StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(u.Name.Trim(), item.Name.Trim(), StringComparison.OrdinalIgnoreCase));

                if (existing == null)
                {
                    var newUser = new User
                    {
                        Name = item.Name.Trim(),
                        Email = item.Email.Trim(),
                        Title = item.Title,
                        Department = targetDept,
                        Role = DetermineRoleFromSelcukText(item.Title, item.Name),
                        PhotoUrl = item.PhotoUrl,
                        Status = "Aktif",
                        Password = BCrypt.Net.BCrypt.HashPassword("123456")
                    };
                    _context.Users.Add(newUser);
                    existingUsers.Add(newUser);
                    added++;
                }
                else
{
    existing.Title = item.Title;
    existing.Email = item.Email.Trim();

    if (!string.IsNullOrWhiteSpace(item.PhotoUrl))
        existing.PhotoUrl = item.PhotoUrl;

    if (existing.Role != "Süper Admin" && existing.Email != "bedirhan@selcuk.edu.tr")
    {
        existing.Role = DetermineRoleFromSelcukText(item.Title, item.Name);
        existing.Department = targetDept;
    }
}
            }

            _context.AuditLogs.Add(new AuditLog
            {
                User = CurrentActor,
                Action = "Selçuk Personel Senkronizasyonu",
                Details = $"{targetDept} için {added} yeni personel eklendi (Taranan: {fetched.Count}).",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });

            await _context.SaveChangesAsync();
            return Ok(new
            {
                message = $"{targetDept} personelleri çekildi. {added} yeni personel eklendi.",
                added,
                totalFound = fetched.Count
            });
        }

        // ==================== LOGLAR ====================

        [HttpGet("logs")]
[Authorize]
public async Task<IActionResult> GetLogs()
{
    var role = User.FindFirst(ClaimTypes.Role)?.Value ?? "";
    var email = User.FindFirst(ClaimTypes.Email)?.Value ?? "";

    var allLogs = await _context.AuditLogs
        .OrderByDescending(l => l.Timestamp)
        .ToListAsync();

    if (role == "Süper Admin")
        return Ok(allLogs);

    var tr = new System.Globalization.CultureInfo("tr-TR");
    var allUsers = await _context.Users.ToListAsync();
    var currentUser = allUsers.FirstOrDefault(u => string.Equals(u.Email, email, StringComparison.OrdinalIgnoreCase));
    if (currentUser == null) return Ok(new List<AuditLog>());

    static void AddUserKeys(HashSet<string> set, User u, System.Globalization.CultureInfo ci)
    {
        if (!string.IsNullOrWhiteSpace(u.Email)) set.Add(u.Email.Trim().ToLower(ci));
        if (!string.IsNullOrWhiteSpace(u.Name)) set.Add(u.Name.Trim().ToLower(ci));
        var full = $"{u.Title} {u.Name}".Trim();
        if (!string.IsNullOrWhiteSpace(full)) set.Add(full.ToLower(ci));
    }

    var allowedActors = new HashSet<string>();

    if (role == "Bölüm Başkanı")
    {
        var deptUsers = allUsers.Where(u =>
            string.Equals(u.Department?.Trim(), currentUser.Department?.Trim(), StringComparison.OrdinalIgnoreCase));
        foreach (var u in deptUsers) AddUserKeys(allowedActors, u, tr);

        return Ok(allLogs.Where(l => allowedActors.Contains((l.User ?? "").Trim().ToLower(tr))).ToList());
    }

    // Öğretim Üyesi / Yardımcı Öğretim Elemanı: Kendi logları + atadığı yardımcıların logları
    AddUserKeys(allowedActors, currentUser, tr);
    var cleanMe = CleanAcademicName($"{currentUser.Title} {currentUser.Name}");

    var allCourses = await _context.Courses.ToListAsync();
    var myCourseCodes = allCourses
        .Where(c => !string.IsNullOrWhiteSpace(cleanMe) && CleanAcademicName(c.Instructor) == cleanMe)
        .Select(c => c.Code)
        .ToHashSet(StringComparer.OrdinalIgnoreCase);

    var assistantEmails = await _context.CourseAssistants
        .Where(a => myCourseCodes.Contains(a.CourseCode))
        .Select(a => a.Email.ToLower())
        .ToListAsync();

    foreach (var aEmail in assistantEmails)
    {
        allowedActors.Add(aEmail);
        var aUser = allUsers.FirstOrDefault(u => string.Equals(u.Email, aEmail, StringComparison.OrdinalIgnoreCase));
        if (aUser != null) AddUserKeys(allowedActors, aUser, tr);
    }

    return Ok(allLogs.Where(l => allowedActors.Contains((l.User ?? "").Trim().ToLower(tr))).ToList());
}

        // ==================== SİSTEM AYARLARI (PostgreSQL) ====================

        [HttpGet("optic-config")]
        public async Task<IActionResult> GetOpticConfig()
        {
            var setting = await _context.SystemSettings.FindAsync("OpticConfig");
            if (setting == null || string.IsNullOrWhiteSpace(setting.ValueJson))
            {
                return Ok(new { noStart = 1, noEnd = 9, typeStart = 10, typeEnd = 10, nameStart = 11, nameEnd = 30, bookletStart = 31, bookletEnd = 31, answersStart = 32, answersEnd = 71 });
            }
            return Content(setting.ValueJson, "application/json");
        }

        [HttpPost("optic-config")]
        [Authorize(Roles = "Süper Admin")]
        public async Task<IActionResult> SaveOpticConfig([FromBody] JsonElement config)
        {
            var json = config.GetRawText();
            var setting = await _context.SystemSettings.FindAsync("OpticConfig");
            if (setting == null)
                _context.SystemSettings.Add(new SystemSetting { Key = "OpticConfig", ValueJson = json });
            else
                setting.ValueJson = json;

            await _context.SaveChangesAsync();
            return Ok(new { message = "Optik ayarları veritabanına kaydedildi." });
        }

        [HttpGet("grade-config")]
        public async Task<IActionResult> GetGradeConfig()
        {
            var setting = await _context.SystemSettings.FindAsync("GradeConfig");
            if (setting == null || string.IsNullOrWhiteSpace(setting.ValueJson))
            {
                return Ok(new
                {
                    vizeWeight = 40,
                    gradeMins = new { AA = 90, BA = 85, BB = 80, CB = 75, CC = 70, DC = 65, DD = 60, FD = 50 }
                });
            }
            return Content(setting.ValueJson, "application/json");
        }

        [HttpPost("grade-config")]
        [Authorize(Roles = "Süper Admin")]
        public async Task<IActionResult> SaveGradeConfig([FromBody] JsonElement config)
        {
            var json = config.GetRawText();
            var setting = await _context.SystemSettings.FindAsync("GradeConfig");
            if (setting == null)
                _context.SystemSettings.Add(new SystemSetting { Key = "GradeConfig", ValueJson = json });
            else
                setting.ValueJson = json;

            await _context.SaveChangesAsync();
            return Ok(new { message = "Yönetmelik ve harf notu ayarları veritabanına kaydedildi." });
        }

        // ==================== BÖLÜMLER (PostgreSQL) ====================

        [HttpGet("departments")]
        public async Task<IActionResult> GetDepartments()
        {
            var list = await _context.Departments.OrderBy(d => d.Name).Select(d => d.Name).ToListAsync();
            return Ok(list);
        }

        [HttpPost("departments")]
        [Authorize(Roles = "Süper Admin")]
        public async Task<IActionResult> SaveDepartments([FromBody] List<string> departments)
        {
            if (departments == null) return BadRequest(new { message = "Geçersiz bölüm listesi." });

            var existing = await _context.Departments.ToListAsync();
            _context.Departments.RemoveRange(existing);

            foreach (var name in departments.Where(d => !string.IsNullOrWhiteSpace(d)).Select(d => d.Trim()).Distinct(StringComparer.OrdinalIgnoreCase))
            {
                _context.Departments.Add(new Department { Name = name });
            }

            await _context.SaveChangesAsync();
            return Ok(new { message = "Bölümler veritabanına kaydedildi." });
        }

        // ==================== AKADEMİK TAKVİM (PostgreSQL) ====================

        [HttpGet("terms")]
        public async Task<IActionResult> GetTerms()
        {
            var list = await _context.AcademicTerms.ToListAsync();
            return Ok(list);
        }

        [HttpPost("terms")]
        [Authorize(Roles = "Süper Admin")]
        public async Task<IActionResult> SaveTerms([FromBody] List<AcademicTerm> terms)
        {
            if (terms == null) return BadRequest(new { message = "Geçersiz dönem listesi." });

            var existing = await _context.AcademicTerms.ToListAsync();
            _context.AcademicTerms.RemoveRange(existing);
            _context.AcademicTerms.AddRange(terms);
            await _context.SaveChangesAsync();
            return Ok(new { message = "Akademik takvim veritabanına kaydedildi." });
        }

        // ==================== DUYURULAR (PostgreSQL) ====================

        [HttpGet("announcements")]
        public async Task<IActionResult> GetAnnouncements()
        {
            var list = await _context.Announcements.OrderByDescending(a => a.Id).ToListAsync();
            return Ok(list);
        }

        [HttpPost("announcements")]
        [Authorize(Roles = "Süper Admin")]
        public async Task<IActionResult> SaveAnnouncements([FromBody] List<Announcement> announcements)
        {
            if (announcements == null) return BadRequest(new { message = "Geçersiz duyuru listesi." });

            var existing = await _context.Announcements.ToListAsync();
            _context.Announcements.RemoveRange(existing);
            _context.Announcements.AddRange(announcements);
            await _context.SaveChangesAsync();
            return Ok(new { message = "Duyurular veritabanına kaydedildi." });
        }

        [HttpPost("announcements/upload")]
        [Authorize(Roles = "Süper Admin")]
        [RequestSizeLimit(10 * 1024 * 1024)]
        public async Task<IActionResult> UploadAnnouncementAttachment(IFormFile file)
        {
            if (file == null || file.Length == 0)
                return BadRequest(new { message = "Geçerli bir dosya seçiniz." });

            var allowedExtensions = new[] { ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".png", ".jpg", ".jpeg" };
            var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
            if (!allowedExtensions.Contains(ext))
                return BadRequest(new { message = "Sadece PDF, Word, Excel ve resim (PNG/JPG) dosyaları yüklenebilir." });

            var uploadsDir = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", "uploads", "announcements");
            Directory.CreateDirectory(uploadsDir);

            var safeFileName = $"{Guid.NewGuid():N}{ext}";
            var filePath = Path.Combine(uploadsDir, safeFileName);

            using (var stream = new FileStream(filePath, FileMode.Create))
            {
                await file.CopyToAsync(stream);
            }

            return Ok(new
            {
                fileName = Path.GetFileName(file.FileName),
                fileUrl = $"/uploads/announcements/{safeFileName}"
            });
        }
    }
}