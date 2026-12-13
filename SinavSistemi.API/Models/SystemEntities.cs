using System.ComponentModel.DataAnnotations;

namespace SinavSistemi.API.Models
{
    public class Department
    {
        [Key]
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
    }

    public class Announcement
    {
        [Key]
        public string Id { get; set; } = $"A{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        public string Date { get; set; } = string.Empty;
        public string TargetGroup { get; set; } = "Tüm Akademisyenler";
        public string TargetDepartment { get; set; } = "Tüm Bölümler";
        public string TargetFaculty { get; set; } = "Teknoloji Fakültesi";
        public string Message { get; set; } = string.Empty;
        public string Status { get; set; } = "Gönderildi";
        public string? AttachmentName { get; set; }
        public string? AttachmentUrl { get; set; }
    }

    public class AcademicTerm
    {
        [Key]
        public string Id { get; set; } = $"T{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        public string Name { get; set; } = string.Empty;
        public string StartDate { get; set; } = string.Empty;
        public string EndDate { get; set; } = string.Empty;
        public string GradeDeadline { get; set; } = string.Empty;
        public bool IsLocked { get; set; } = false;
    }

    public class SystemSetting
    {
        [Key]
        public string Key { get; set; } = string.Empty;
        public string ValueJson { get; set; } = "{}";
    }

    public class PasswordResetRequest
    {
        [Key]
        public string Id { get; set; } = $"PWD-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        public int UserId { get; set; }
        public string UserName { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string Department { get; set; } = string.Empty;
        public string Status { get; set; } = "Bekliyor";
        public string CreatedAt { get; set; } = DateTime.Now.ToString("dd.MM.yyyy HH:mm");
        public string ProcessedBy { get; set; } = string.Empty;
    }

    public class ExamSession
    {
        [Key]
        public int Id { get; set; }
        public string CourseCode { get; set; } = string.Empty;
        public string ExamType { get; set; } = string.Empty;
        public string DataJson { get; set; } = "{}";
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
        public string ReportStatus { get; set; } = "Taslak"; // Taslak | Gönderildi | Revizyon İstendi | Onaylandı
public string? RevisionNote { get; set; }
public DateTime? SubmittedAt { get; set; }
    }

    public class CourseAssistant
    {
        [Key]
        public string Id { get; set; } = $"AST-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        public string CourseCode { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string Title { get; set; } = "Yardımcı Öğretim Elemanı";
        public string AssignedBy { get; set; } = string.Empty;
    }
}