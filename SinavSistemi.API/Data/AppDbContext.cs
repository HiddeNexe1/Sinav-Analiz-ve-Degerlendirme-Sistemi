using Microsoft.EntityFrameworkCore;
using SinavSistemi.API.Models;

namespace SinavSistemi.API.Data
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
        {
        }

        public DbSet<User> Users { get; set; }
        public DbSet<Course> Courses { get; set; }
        public DbSet<AuditLog> AuditLogs { get; set; }
        public DbSet<StudentGrade> StudentGrades { get; set; }

        public DbSet<Department> Departments { get; set; }
        public DbSet<Announcement> Announcements { get; set; }
        public DbSet<AcademicTerm> AcademicTerms { get; set; }
        public DbSet<SystemSetting> SystemSettings { get; set; }
        public DbSet<PasswordResetRequest> PasswordResetRequests { get; set; }
        public DbSet<ExamSession> ExamSessions { get; set; }
        public DbSet<CourseAssistant> CourseAssistants { get; set; }
    }
}