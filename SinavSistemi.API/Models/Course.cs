using System.ComponentModel.DataAnnotations;

namespace SinavSistemi.API.Models
{
    public class Course
    {
        [Key]
        public int Id { get; set; }
        public string Code { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public int Ects { get; set; }
        public string Department { get; set; } = string.Empty;
        public string Instructor { get; set; } = "Atanmadı";
        public string Status { get; set; } = "Aktif";
        public string Section { get; set; } = "NÖ";
        public string AcademicYear { get; set; } = "2026-2027";
        public string Semester { get; set; } = "Genel";
        public string Source { get; set; } = "Manual";
        public string? CreatedByEmail { get; set; }
    }
}