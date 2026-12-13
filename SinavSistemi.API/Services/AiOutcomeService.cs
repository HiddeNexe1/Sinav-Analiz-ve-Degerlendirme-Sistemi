using System.Text;
using System.Text.Json;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using UglyToad.PdfPig;

namespace SinavSistemi.API.Services
{
    public class AiOutcomeItem
    {
        public string Id { get; set; } = "";
        public string Text { get; set; } = "";
        public List<int> Questions { get; set; } = new();
    }

    public class AiOutcomeService
    {
        private readonly HttpClient _http;
        private readonly IConfiguration _config;

        public AiOutcomeService(HttpClient http, IConfiguration config)
        {
            _http = http;
            _config = config;
        }

        public async Task<string> ExtractTextAsync(IFormFile file)
        {
            var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
            using var ms = new MemoryStream();
            await file.CopyToAsync(ms);
            ms.Position = 0;

            if (ext == ".txt")
            {
                using var reader = new StreamReader(ms, Encoding.UTF8);
                return await reader.ReadToEndAsync();
            }

            if (ext == ".pdf")
            {
                var sb = new StringBuilder();
                using var pdf = PdfDocument.Open(ms);
                foreach (var page in pdf.GetPages())
                {
                    sb.AppendLine(page.Text);
                }
                return sb.ToString();
            }

            if (ext == ".docx")
            {
                using var doc = WordprocessingDocument.Open(ms, false);
                var body = doc.MainDocumentPart?.Document?.Body;
                if (body == null) return string.Empty;
                return string.Join("\n", body.Descendants<Paragraph>().Select(p => p.InnerText));
            }

            throw new InvalidOperationException("Sadece .pdf, .docx ve .txt dosyaları desteklenir.");
        }

        public async Task<List<AiOutcomeItem>> AnalyzeOutcomesAsync(string examText, string courseName, int questionCount)
        {
            var apiKey = _config["Gemini:ApiKey"];
            if (string.IsNullOrWhiteSpace(apiKey) || apiKey.StartsWith("BURAYA_"))
                throw new InvalidOperationException("Gemini API anahtarı yapılandırılmamış.");

            var trimmedText = examText.Length > 15000 ? examText[..15000] : examText;

            var prompt = $@"
Aşağıda '{courseName}' dersine ait {questionCount} soruluk bir sınavın metni bulunmaktadır.
Soruları analiz ederek MÜDEK formatında 3 ile 6 arasında Türkçe öğrenme çıktısı (kazanım) belirle ve her öğrenme çıktısının hangi soru numaralarını (1'den {questionCount}'e kadar) ölçtüğünü eşleştir.

Sadece geçerli bir JSON dizisi döndür, başka hiçbir açıklama veya markdown ekleme.
Format:
[
  {{ ""text"": ""Öğrenme çıktısı açıklaması"", ""questions"": [1, 2, 5] }}
]

Sınav Metni:
{trimmedText}";

            var url = $"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key={apiKey}";

            var requestBody = new
            {
                contents = new[]
                {
                    new { parts = new[] { new { text = prompt } } }
                },
                generationConfig = new
                {
                    temperature = 0.2,
                    responseMimeType = "application/json"
                }
            };

            var content = new StringContent(JsonSerializer.Serialize(requestBody), Encoding.UTF8, "application/json");
            var response = await _http.PostAsync(url, content);

            if (!response.IsSuccessStatusCode)
            {
                var err = await response.Content.ReadAsStringAsync();
                throw new InvalidOperationException($"Yapay zeka servisi yanıt vermedi: {response.StatusCode}");
            }

            var jsonResponse = await response.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(jsonResponse);
            var rawText = doc.RootElement
                .GetProperty("candidates")[0]
                .GetProperty("content")
                .GetProperty("parts")[0]
                .GetProperty("text")
                .GetString() ?? "[]";

            rawText = rawText.Trim();
            if (rawText.StartsWith("```"))
            {
                var firstNewline = rawText.IndexOf('\n');
                var lastFence = rawText.LastIndexOf("```");
                if (firstNewline > 0 && lastFence > firstNewline)
                    rawText = rawText[(firstNewline + 1)..lastFence].Trim();
            }

            var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
            var items = JsonSerializer.Deserialize<List<AiOutcomeItem>>(rawText, options) ?? new();

            int idx = 1;
            foreach (var item in items)
            {
                item.Id = $"AI-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}-{idx++}";
                item.Questions = item.Questions
                    .Where(q => q >= 1 && q <= questionCount)
                    .Distinct()
                    .OrderBy(q => q)
                    .ToList();
            }

            return items;
        }
        public async Task<string> GenerateRawTextAsync(string prompt)
        {
            var apiKey = _config["Gemini:ApiKey"] ?? _config["Ai:ApiKey"] ?? "";
            if (string.IsNullOrWhiteSpace(apiKey))
                throw new Exception("Yapay zeka API anahtarı (appsettings.json) bulunamadı.");

            var url = $"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key={apiKey}";
            var body = new
            {
                contents = new[]
                {
                    new { parts = new[] { new { text = prompt } } }
                }
            };

            var response = await _http.PostAsJsonAsync(url, body);
            var responseBody = await response.Content.ReadAsStringAsync();
if (!response.IsSuccessStatusCode)
    throw new Exception($"URL: {url.Split('?')[0]} | HATA ({(int)response.StatusCode}): {responseBody}");

            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            return doc.RootElement
                .GetProperty("candidates")[0]
                .GetProperty("content")
                .GetProperty("parts")[0]
                .GetProperty("text")
                .GetString() ?? "";
        }
    }
}