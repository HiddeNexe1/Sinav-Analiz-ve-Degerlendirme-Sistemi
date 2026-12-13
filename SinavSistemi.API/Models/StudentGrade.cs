using System.ComponentModel.DataAnnotations;

namespace SinavSistemi.API.Models
{
    public class StudentGrade
    {
        [Key]
        public int Id { get; set; }
        public string StudentNo { get; set; } = string.Empty;
        public string CourseId { get; set; } = string.Empty; // Hangi ders
        public string ExamType { get; set; } = string.Empty; // Vize, Final, Bütünleme
        
        public double Score { get; set; } // Optikten veya sistemden gelen ilk ham not
        
        // Controller'ın aradığı eksik alanlar
        public double FinalScore { get; set; } // Düzeltilmiş / Kesinleşmiş son not
        public bool IsOverridden { get; set; } // Hoca notu manuel değiştirdi mi?
        public string? OverrideReason { get; set; } // Değiştirdiyse sebebi (Örn: Bonus, İtiraz)
        
        public string? EvaluatorId { get; set; } // Notu giren/değiştiren hoca
    }
}