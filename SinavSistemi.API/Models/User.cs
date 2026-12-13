using System.ComponentModel.DataAnnotations;

namespace SinavSistemi.API.Models
{
    public class User
    {
        [Key]
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        
        // YENİ EKLENEN SATIR: Sisteme eklenen yeni hocaların şifresi standart 123456 olacak
        public string Password { get; set; } = "123456"; 
        
        public string Title { get; set; } = string.Empty;
        public string Department { get; set; } = string.Empty;
        public string Role { get; set; } = string.Empty;
        public string Status { get; set; } = "Aktif";
        public bool MustChangePassword { get; set; } = true;
        public string? PhotoUrl { get; set; }
    }
}