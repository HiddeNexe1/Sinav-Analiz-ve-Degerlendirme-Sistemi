using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using SinavSistemi.API.Data;
using System.Text;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;


var builder = WebApplication.CreateBuilder(args);

// 1. Temel Servisler 
builder.Services.AddControllers()

    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.ReferenceHandler = ReferenceHandler.IgnoreCycles;
    });
builder.Services.AddHttpClient<SinavSistemi.API.Services.BolognaService>()
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler
    {
        ServerCertificateCustomValidationCallback = HttpClientHandler.DangerousAcceptAnyServerCertificateValidator
    });
builder.Services.AddHttpClient<SinavSistemi.API.Services.AiOutcomeService>();

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

// 2. JWT Kimlik Doğrulama
var jwtKey = builder.Configuration["Jwt:Key"] ?? "SelcukUniv_SinavSistemi_CokGizli_KurumsalAnahtar_2026!";
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = "SelcukSinavAPI",
            ValidAudience = "SelcukSinavFrontend",
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey))
        };
    });

builder.Services.AddAuthorization();

// 3. Brute-Force Koruması
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, token) =>
    {
        context.HttpContext.Response.ContentType = "application/json; charset=utf-8";
        await context.HttpContext.Response.WriteAsync(
            "{\"message\":\"Çok fazla deneme yaptınız. Lütfen 1 dakika sonra tekrar deneyiniz.\"}", token);
    };
    options.AddFixedWindowLimiter("auth_limit", opt =>
    {
        opt.Window = TimeSpan.FromMinutes(1);
        opt.PermitLimit = 10;
        opt.QueueLimit = 0;
    });
});

// 4. Sıkılaştırılmış CORS
builder.Services.AddCors(options =>
{
    options.AddPolicy("SelcukPolicy", policy =>
    {
        policy.SetIsOriginAllowed(_ => true)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

var app = builder.Build();
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.Migrate();
}

// 5. Global Hata Yakalayıcı
app.UseExceptionHandler(errorApp =>
{
    errorApp.Run(async context =>
    {
        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        context.Response.ContentType = "application/json; charset=utf-8";
        var feature = context.Features.Get<IExceptionHandlerFeature>();
        var ex = feature?.Error;

        if (ex != null)
        {
            Console.WriteLine("GERCEK HATA: " + ex);
        }

        var realMessage = ex?.InnerException?.Message ?? ex?.Message ?? "İşlem sırasında beklenmeyen bir sunucu hatası oluştu.";
        await context.Response.WriteAsJsonAsync(new
        {
            message = app.Environment.IsDevelopment() ? realMessage : "İşlem sırasında beklenmeyen bir sunucu hatası oluştu."
        });
    });
});

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.Migrate(); 

    
}
app.UseStaticFiles();
app.UseCors("SelcukPolicy");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    if (!db.Users.Any(u => u.Email.ToLower() == "admin@selcuk.edu.tr"))
    {
        db.Users.Add(new SinavSistemi.API.Models.User
        {
            Name = "Sistem Yöneticisi",
            Email = "admin@selcuk.edu.tr",
            Password = BCrypt.Net.BCrypt.HashPassword("123456"),
            Title = "Prof. Dr.",
            Department = "Bilgisayar Mühendisliği",
            Role = "Süper Admin",
            Status = "Aktif"
        });
        db.SaveChanges();
    }
    if (!db.Users.Any(u => u.Email.ToLower() == "bolumbaskani@selcuk.edu.tr"))
{
    db.Users.Add(new SinavSistemi.API.Models.User
    {
        Name = "Bölüm Başkanı",
        Email = "bolumbaskani@selcuk.edu.tr",
        Password = BCrypt.Net.BCrypt.HashPassword("123456"),
        Title = "Prof. Dr.",
        Department = "Bilgisayar Mühendisliği",
        Role = "Bölüm Başkanı",
        Status = "Aktif",
        MustChangePassword = false
    });
    db.SaveChanges();
}
    else
    {
        var admin = db.Users.First(u => u.Email.ToLower() == "admin@selcuk.edu.tr");
        if (admin.Role != "Süper Admin")
        {
            admin.Role = "Süper Admin";
            db.SaveChanges();
        }
    }
}

app.MapControllers();
app.Run();