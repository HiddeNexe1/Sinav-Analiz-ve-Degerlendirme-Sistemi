using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SinavSistemi.API.Services;

namespace SinavSistemi.API.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize]
    public class AiController : ControllerBase
    {
        private readonly AiOutcomeService _aiService;

        public AiController(AiOutcomeService aiService)
        {
            _aiService = aiService;
        }

        [HttpPost("analyze-outcomes")]
        [RequestSizeLimit(10 * 1024 * 1024)]
        public async Task<IActionResult> AnalyzeOutcomes(
            [FromForm] IFormFile file,
            [FromForm] string courseName,
            [FromForm] int questionCount)
        {
            if (file == null || file.Length == 0)
                return BadRequest(new { message = "Analiz için soru dosyası yükleyiniz." });

            if (questionCount <= 0)
                questionCount = 10;

            try
            {
                var text = await _aiService.ExtractTextAsync(file);
                if (string.IsNullOrWhiteSpace(text))
                    return BadRequest(new { message = "Dosyadan okunabilir metin çıkarılamadı." });

                var outcomes = await _aiService.AnalyzeOutcomesAsync(text, courseName ?? "Ders", questionCount);
                return Ok(outcomes);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = ex.Message });
            }
        }
        public class ExamEvalRequest
        {
            public string CourseName { get; set; } = "";
            public string ExamType { get; set; } = "";
            public int StudentCount { get; set; }
            public double Mean { get; set; }
            public double SuccessRate { get; set; }
            public double StdDev { get; set; }
            public List<string> WeakOutcomes { get; set; } = new();
        }

        [HttpPost("extract-answer-key")]
        [Authorize]
        public async Task<IActionResult> ExtractAnswerKey([FromForm] IFormFile file, [FromForm] int questionCount = 20)
        {
            if (file == null || file.Length == 0)
                return BadRequest(new { message = "Soru dosyası bulunamadı." });

            var text = await _aiService.ExtractTextAsync(file);

            // Mevcut AiOutcomeService içindeki prompt gönderme metodunla çağır:
            // Örnek: var raw = await _aiService.AskAsync(prompt);
            var prompt = $"Aşağıdaki sınav sorularının doğru cevaplarını sırayla sadece büyük harf (A,B,C,D,E) olarak, boşluksuz tek satırda yaz. Toplam {questionCount} soru bekleniyor. Başka hiçbir açıklama ekleme.\n\n{text}";

            var rawKey = await _aiService.GenerateRawTextAsync(prompt);
            var cleaned = new string((rawKey ?? "").ToUpper().Where(c => "ABCDE".Contains(c)).ToArray());

            if (string.IsNullOrEmpty(cleaned))
                return BadRequest(new { message = "Sorulardan geçerli cevap anahtarı çıkarılamadı." });

            return Ok(new { answerKey = cleaned });
        }

        [HttpPost("evaluate-exam")]
        [Authorize]
        public async Task<IActionResult> EvaluateExam([FromBody] ExamEvalRequest req)
        {
            var weakText = req.WeakOutcomes.Count > 0
                ? string.Join("; ", req.WeakOutcomes)
                : "Başarısı %50 altında kalan öğrenme çıktısı yok.";

            var prompt = $"Sen bir üniversite ölçme-değerlendirme uzmanısın. Aşağıdaki sınav verilerine göre MÜDEK/Bologna raporuna uygun, resmi ve nesnel, 1 paragraf (4-5 cümle) genel değerlendirme ve iyileştirme önerisi yaz. Madde işareti kullanma, doğrudan akıcı metin yaz.\n" +
                         $"Ders: {req.CourseName} ({req.ExamType})\n" +
                         $"Katılım: {req.StudentCount} öğrenci, Ortalama: {req.Mean}, Başarı Oranı: %{req.SuccessRate}, Standart Sapma: {req.StdDev}\n" +
                         $"Zayıf Çıktılar: {weakText}";

            var summary = await _aiService.GenerateRawTextAsync(prompt);
            return Ok(new { evaluation = (summary ?? "").Trim() });
        }
    }
}