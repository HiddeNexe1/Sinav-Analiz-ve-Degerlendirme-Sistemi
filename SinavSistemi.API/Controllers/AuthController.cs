using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using SinavSistemi.API.Data;
using SinavSistemi.API.Models;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Mail;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;

namespace SinavSistemi.API.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class AuthController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IConfiguration _config;

        public AuthController(AppDbContext context, IConfiguration config)
        {
            _context = context;
            _config = config;
        }

        public record LoginDto(string Email, string Password);
        public record ChangePasswordDto(string CurrentPassword, string NewPassword);
        public record ResetPasswordDto(string? NewPassword);
        public record ForgotPasswordDto(string Email);

        // 1. GÜVENLİ GİRİŞ (BCrypt + JWT + Rate Limit + Pasif Hesap Kontrolü)
        [HttpPost("login")]
        [EnableRateLimiting("auth_limit")]
        public async Task<IActionResult> Login([FromBody] LoginDto req)
        {
            if (string.IsNullOrWhiteSpace(req.Email) || string.IsNullOrWhiteSpace(req.Password))
                return BadRequest(new { message = "E-posta ve şifre zorunludur." });

            var normalizedEmail = req.Email.Trim().ToLower();
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail);
            if (user == null)
                return Unauthorized(new { message = "E-posta veya şifre hatalı." });

            if (string.Equals(user.Status, "Pasif", StringComparison.OrdinalIgnoreCase))
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Hesabınız pasif durumdadır. Lütfen sistem yöneticisi ile iletişime geçiniz." });

            bool isValid = false;
            if (!string.IsNullOrEmpty(user.Password) && user.Password.StartsWith("$2"))
            {
                isValid = BCrypt.Net.BCrypt.Verify(req.Password, user.Password);
            }
            else if (user.Password == req.Password)
            {
                isValid = true;
                user.Password = BCrypt.Net.BCrypt.HashPassword(req.Password);
                await _context.SaveChangesAsync();
            }

            if (!isValid)
                return Unauthorized(new { message = "E-posta veya şifre hatalı." });

            var jwtKey = _config["Jwt:Key"] ?? "SelcukUniv_SinavSistemi_CokGizli_KurumsalAnahtar_2026!";
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var claims = new[]
            {
                new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
                new Claim(ClaimTypes.Email, user.Email),
                new Claim(ClaimTypes.Name, $"{user.Title} {user.Name}".Trim()),
                new Claim(ClaimTypes.Role, user.Role),
                new Claim("Department", user.Department ?? "")
            };

            var token = new JwtSecurityToken(
                issuer: "SelcukSinavAPI",
                audience: "SelcukSinavFrontend",
                claims: claims,
                expires: DateTime.UtcNow.AddHours(8),
                signingCredentials: creds
            );

            return Ok(new
            {
                token = new JwtSecurityTokenHandler().WriteToken(token),
                user = new
                {
                    user.Id,
                    user.Name,
                    user.Email,
                    user.Title,
                    user.Department,
                    user.Role,
                    user.Status,
                    user.PhotoUrl,
                    user.MustChangePassword
                }
            });
        }

        // 2. KULLANICININ KENDİ ŞİFRESİNİ DEĞİŞTİRMESİ
        [HttpPost("change-password")]
        [Authorize]
        [EnableRateLimiting("auth_limit")]
        public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordDto req)
        {
            if (string.IsNullOrWhiteSpace(req.NewPassword) || req.NewPassword.Length < 6)
                return BadRequest(new { message = "Yeni şifre en az 6 karakter olmalıdır." });

            var email = User.FindFirstValue(ClaimTypes.Email);
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Email == email);
            if (user == null) return NotFound(new { message = "Kullanıcı bulunamadı." });

            bool currentOk = !string.IsNullOrEmpty(user.Password) && user.Password.StartsWith("$2")
                ? BCrypt.Net.BCrypt.Verify(req.CurrentPassword, user.Password)
                : user.Password == req.CurrentPassword;

            if (!currentOk)
                return BadRequest(new { message = "Mevcut şifreniz hatalı." });

            user.Password = BCrypt.Net.BCrypt.HashPassword(req.NewPassword);
            user.MustChangePassword = false;
            await _context.SaveChangesAsync();

            return Ok(new { message = "Şifreniz başarıyla güncellendi." });
        }

        // 3. DEKAN VEYA BÖLÜM BAŞKANI TARAFINDAN PERSONEL ŞİFRESİ SIFIRLAMA
        [HttpPost("reset-password/{userId}")]
        [Authorize(Roles = "Süper Admin,Bölüm Başkanı")]
        public async Task<IActionResult> ResetUserPassword(int userId, [FromBody] ResetPasswordDto? req)
        {
            var targetUser = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId);
            if (targetUser == null) return NotFound(new { message = "Kullanıcı bulunamadı." });

            var callerRole = User.FindFirstValue(ClaimTypes.Role);
            var callerDept = User.FindFirstValue("Department");
            if (callerRole == "Bölüm Başkanı" && !string.Equals(targetUser.Department, callerDept, StringComparison.OrdinalIgnoreCase))
                return Forbid();

            var tempPass = string.IsNullOrWhiteSpace(req?.NewPassword) ? GenerateSecurePassword(10) : req.NewPassword.Trim();
            targetUser.Password = BCrypt.Net.BCrypt.HashPassword(tempPass);
            targetUser.MustChangePassword = true;

            _context.AuditLogs.Add(new AuditLog
            {
                User = User.Identity?.Name ?? "Yönetici",
                Action = "Şifre Sıfırlama",
                Details = $"{targetUser.Title} {targetUser.Name} ({targetUser.Email}) kullanıcısının şifresi sıfırlandı.",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });
            await _context.SaveChangesAsync();

            return Ok(new { message = $"{targetUser.Name} kullanıcısının şifresi sıfırlandı.", tempPassword = tempPass });
        }

        // 4. ŞİFREMİ UNUTTUM TALEBİ (PostgreSQL)
        [HttpPost("forgot-password")]
        [AllowAnonymous]
        [EnableRateLimiting("auth_limit")]
        public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordDto req)
        {
            if (string.IsNullOrWhiteSpace(req.Email))
                return BadRequest(new { message = "Kurumsal e-posta adresi zorunludur." });

            var normalizedEmail = req.Email.Trim().ToLower();
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail);
            if (user == null)
                return Ok(new { message = "Eğer bu e-posta sistemde kayıtlıysa, şifre sıfırlama talebiniz Bölüm Başkanınıza iletilmiştir." });

            var alreadyPending = await _context.PasswordResetRequests
                .AnyAsync(r => r.Email.ToLower() == normalizedEmail && r.Status == "Bekliyor");

            if (!alreadyPending)
            {
                _context.PasswordResetRequests.Add(new PasswordResetRequest
                {
                    UserId = user.Id,
                    UserName = $"{user.Title} {user.Name}".Trim(),
                    Email = user.Email,
                    Department = user.Department ?? "",
                    Status = "Bekliyor",
                    CreatedAt = DateTime.Now.ToString("dd.MM.yyyy HH:mm")
                });
                await _context.SaveChangesAsync();
            }

            return Ok(new { message = "Şifre sıfırlama talebiniz Bölüm Başkanınıza iletilmiştir. Yeni şifreniz e-posta adresinize gönderilecektir." });
        }

        // 5. ŞİFRE TALEPLERİNİ LİSTELE (PostgreSQL)
        [HttpGet("password-requests")]
        [Authorize(Roles = "Bölüm Başkanı,Süper Admin")]
        public async Task<IActionResult> GetPasswordRequests()
        {
            var callerRole = User.FindFirstValue(ClaimTypes.Role);
            var callerDept = User.FindFirstValue("Department") ?? "";

            var list = await _context.PasswordResetRequests.ToListAsync();
            if (callerRole == "Bölüm Başkanı")
            {
                list = list.Where(r => string.Equals(r.Department, callerDept, StringComparison.OrdinalIgnoreCase)).ToList();
            }

            return Ok(list.OrderByDescending(r => r.Id).ToList());
        }

        // 6. ŞİFRE TALEBİNİ ONAYLA (PostgreSQL)
        [HttpPost("password-requests/{id}/approve")]
        [Authorize(Roles = "Bölüm Başkanı,Süper Admin")]
        public async Task<IActionResult> ApprovePasswordRequest(string id)
        {
            var request = await _context.PasswordResetRequests.FirstOrDefaultAsync(r => r.Id == id);
            if (request == null) return NotFound(new { message = "Talep bulunamadı." });

            var callerRole = User.FindFirstValue(ClaimTypes.Role);
            var callerDept = User.FindFirstValue("Department") ?? "";
            if (callerRole == "Bölüm Başkanı" && !string.Equals(request.Department, callerDept, StringComparison.OrdinalIgnoreCase))
                return Forbid();

            var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == request.UserId);
            if (user == null) return NotFound(new { message = "Kullanıcı bulunamadı." });

            var autoPassword = GenerateSecurePassword(10);
            user.Password = BCrypt.Net.BCrypt.HashPassword(autoPassword);
            user.MustChangePassword = true;

            request.Status = "Tamamlandı";
            request.ProcessedBy = User.Identity?.Name ?? "Bölüm Başkanı";

            _context.AuditLogs.Add(new AuditLog
            {
                User = User.Identity?.Name ?? "Bölüm Başkanı",
                Action = "Şifre Talebi Onaylama",
                Details = $"{user.Title} {user.Name} için şifre sıfırlama talebi onaylandı.",
                Ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "Bilinmiyor"
            });

            await _context.SaveChangesAsync();

            bool mailSent = TrySendPasswordEmail(user.Email, $"{user.Title} {user.Name}", autoPassword);

            return Ok(new
            {
                message = mailSent
                    ? $"Otomatik şifre oluşturuldu ve {user.Email} adresine e-posta olarak gönderildi."
                    : $"Otomatik şifre oluşturuldu ve sisteme tanımlandı. (SMTP ayarlı olmadığı için geçici şifre: {autoPassword})",
                mailSent,
                tempPassword = mailSent ? null : autoPassword
            });
        }

        private static string GenerateSecurePassword(int length)
        {
            const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
            var bytes = RandomNumberGenerator.GetBytes(length);
            var result = new char[length];
            for (int i = 0; i < length; i++)
                result[i] = chars[bytes[i] % chars.Length];
            return new string(result);
        }

        private bool TrySendPasswordEmail(string toEmail, string fullName, string newPassword)
        {
            var smtpEmail = _config["Smtp:Email"];
            var smtpPass = _config["Smtp:Password"];
            var smtpHost = _config["Smtp:Host"] ?? "smtp.gmail.com";
            var smtpPort = int.TryParse(_config["Smtp:Port"], out var p) ? p : 587;

            if (string.IsNullOrWhiteSpace(smtpEmail) || string.IsNullOrWhiteSpace(smtpPass))
                return false;

            try
            {
                using var client = new SmtpClient(smtpHost, smtpPort)
                {
                    Credentials = new NetworkCredential(smtpEmail, smtpPass),
                    EnableSsl = true
                };
                var mail = new MailMessage(smtpEmail, toEmail)
                {
                    Subject = "Selçuk Üniversitesi Sınav Sistemi — Şifre Sıfırlama",
                    Body = $"Sayın {fullName},\n\nBölüm Başkanlığınız tarafından şifre sıfırlama talebiniz onaylanmıştır.\n\nYeni Geçici Şifreniz: {newPassword}\n\nGüvenliğiniz için sisteme giriş yaptıktan sonra 'Profil ve Hesap Bilgileri' ekranından şifrenizi değiştirmeniz önerilir.\n\nT.C. Selçuk Üniversitesi Sınav Değerlendirme Sistemi"
                };
                client.Send(mail);
                return true;
            }
            catch
            {
                return false;
            }
        }
    }
}