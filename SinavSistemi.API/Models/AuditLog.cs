using System;
using System.ComponentModel.DataAnnotations;

namespace SinavSistemi.API.Models
{
    public class AuditLog
    {
        [Key]
        public int Id { get; set; }
        
        // Hata veren alanların Controller'a uygun şekilde eklenmesi
        public string UserId { get; set; } = string.Empty;
        public string EntityName { get; set; } = string.Empty;
        public string EntityId { get; set; } = string.Empty;
        public string OldValue { get; set; } = string.Empty;
        public string NewValue { get; set; } = string.Empty;
        public string Reason { get; set; } = string.Empty;
        
        // DateTime uyuşmazlığı hatasını çözen kısım (string yerine DateTime)
        public DateTime Timestamp { get; set; } = DateTime.UtcNow;

        // Daha önceki yapıyı da koruyoruz (uyumsuzluk olmasın diye)
        public string User { get; set; } = string.Empty;
        public string Action { get; set; } = string.Empty;
        public string Details { get; set; } = string.Empty;
        public string Ip { get; set; } = string.Empty;
    }
}