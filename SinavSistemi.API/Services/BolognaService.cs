using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using HtmlAgilityPack;
using System.Collections.Concurrent;
using System.Text.Json;

namespace SinavSistemi.API.Services
{
    public record BolognaCourseDto(string Code, string Name, string Instructor, int Ects, string Semester);
    public record SelcukStaffDto(string Title, string Name, string Email, string Department, string Role, string? PhotoUrl);

    public class BolognaService
    {
        private readonly HttpClient _http;
        private const string BaseUrl = "https://bolognayeni.selcuk.edu.tr";

        public BolognaService(HttpClient http)
        {
            _http = http;
            _http.Timeout = TimeSpan.FromSeconds(45);
            if (!_http.DefaultRequestHeaders.UserAgent.Any())
            {
                _http.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
            }
        }

        public static string ToBolognaSlug(string departmentName)
        {
            var lower = departmentName.Trim().ToLower(new CultureInfo("tr-TR"));
            var sb = new StringBuilder(lower.Length);

            foreach (var ch in lower)
            {
                sb.Append(ch switch
                {
                    'ç' => 'c',
                    'ğ' => 'g',
                    'ı' => 'i',
                    'ö' => 'o',
                    'ş' => 's',
                    'ü' => 'u',
                    '-' or ' ' or '/' => '_',
                    _ => ch
                });
            }

            var cleaned = Regex.Replace(sb.ToString(), @"[^a-z0-9_]", "");
            return Regex.Replace(cleaned, @"_+", "_").Trim('_');
        }

        private static string DetectSemesterFromCode(string code)
        {
            if (code.Length == 7 && code.All(char.IsDigit))
            {
                var semDigit = code[4];
                if (semDigit >= '1' && semDigit <= '8')
                {
                    var term = (semDigit - '0') % 2 == 1 ? "Güz" : "Bahar";
                    return $"{semDigit}. Yarıyıl ({term})";
                }
            }
            return "Diğer / Seçmeli";
        }

        public async Task<List<string>> FetchDepartmentsAsync()
        {
            var found = new List<string>();
            var tr = new CultureInfo("tr-TR");

            using var getReq = new HttpRequestMessage(HttpMethod.Get, $"{BaseUrl}/birimler");
            using var getRes = await _http.SendAsync(getReq);
            getRes.EnsureSuccessStatusCode();

            var html = await getRes.Content.ReadAsStringAsync();

            var cookies = new List<string>();
            if (getRes.Headers.TryGetValues("Set-Cookie", out var setCookies))
            {
                foreach (var sc in setCookies)
                {
                    var pair = sc.Split(';')[0].Trim();
                    if (!string.IsNullOrWhiteSpace(pair))
                        cookies.Add(pair);
                }
            }

            var doc = new HtmlDocument();
            doc.LoadHtml(html);

            var csrf = doc.DocumentNode.SelectSingleNode("//*[@data-csrf]")?.GetAttributeValue("data-csrf", "").Trim() ?? "";

            string unitId = "";
            string scope = "";

            var buttons = doc.DocumentNode.SelectNodes("//button[@aria-controls]");
            if (buttons != null)
            {
                var tekBtn = buttons.FirstOrDefault(b =>
                    HtmlEntity.DeEntitize(b.InnerText).ToLower(tr).Contains("teknoloji fakültesi"));

                if (tekBtn != null)
                {
                    var collapseId = tekBtn.GetAttributeValue("aria-controls", "").Trim();
                    var placeholder = doc.DocumentNode.SelectSingleNode($"//div[@id='{collapseId}']//*[@data-unit-id]");
                    if (placeholder != null)
                    {
                        unitId = placeholder.GetAttributeValue("data-unit-id", "").Trim();
                        scope = placeholder.GetAttributeValue("data-scope", "").Trim();
                    }
                }
            }

            string targetHtml = html;

            if (!string.IsNullOrWhiteSpace(unitId) && !string.IsNullOrWhiteSpace(csrf))
            {
                using var form = new MultipartFormDataContent
                {
                    { new StringContent(unitId), "unit_id" },
                    { new StringContent(scope), "scope" },
                    { new StringContent(csrf), "csrf_token" }
                };

                using var postReq = new HttpRequestMessage(HttpMethod.Post, $"{BaseUrl}/ajax/ajax_birimler_unit_content.php")
                {
                    Content = form
                };
                postReq.Headers.Add("X-CSRF-TOKEN", csrf);
                postReq.Headers.Add("X-Requested-With", "XMLHttpRequest");
                postReq.Headers.Referrer = new Uri($"{BaseUrl}/birimler");
                if (cookies.Count > 0)
                    postReq.Headers.Add("Cookie", string.Join("; ", cookies));

                using var postRes = await _http.SendAsync(postReq);
                postRes.EnsureSuccessStatusCode();

                var jsonStr = await postRes.Content.ReadAsStringAsync();
                using var jsonDoc = JsonDocument.Parse(jsonStr);
                if (jsonDoc.RootElement.TryGetProperty("ok", out var okProp) && okProp.GetBoolean() &&
                    jsonDoc.RootElement.TryGetProperty("html", out var htmlProp))
                {
                    targetHtml = htmlProp.GetString() ?? "";
                }
            }

            var contentDoc = new HtmlDocument();
            contentDoc.LoadHtml(targetHtml);

            var links = contentDoc.DocumentNode.SelectNodes("//a[contains(@href, 'teknoloji_fakultesi-')]");
            if (links != null)
            {
                var seenSlugs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

                foreach (var link in links)
                {
                    var href = link.GetAttributeValue("href", "");
                    var slugMatch = Regex.Match(href, @"teknoloji_fakultesi-([a-z0-9_]+)", RegexOptions.IgnoreCase);
                    if (!slugMatch.Success) continue;

                    var slug = slugMatch.Groups[1].Value;
                    if (!seenSlugs.Add(slug)) continue;

                    // Linkin bulunduğu kart/satır kapsayıcısına çıkıp bölüm başlığını al
                    string deptTitle = "";
                    var parent = link.ParentNode;
                    for (int depth = 0; depth < 6 && parent != null; depth++)
                    {
                        var otherSlugs = Regex.Matches(parent.InnerHtml, @"teknoloji_fakultesi-([a-z0-9_]+)", RegexOptions.IgnoreCase)
                            .Select(m => m.Groups[1].Value.ToLowerInvariant())
                            .Distinct()
                            .Count();

                        if (otherSlugs > 1) break;

                        var titleNode = parent.SelectSingleNode(".//h1|.//h2|.//h3|.//h4|.//h5|.//h6|.//*[contains(@class,'card-title')]|.//*[contains(@class,'fw-bold')]|.//strong");
                        if (titleNode != null)
                        {
                            var candidate = Regex.Replace(HtmlEntity.DeEntitize(titleNode.InnerText), @"\s+", " ").Trim();
                            if (!string.IsNullOrWhiteSpace(candidate) && candidate.Length > 3)
                            {
                                deptTitle = candidate;
                                break;
                            }
                        }
                        parent = parent.ParentNode;
                    }

                    if (string.IsNullOrWhiteSpace(deptTitle))
                    {
                        deptTitle = string.Join(" ", slug.Split('_', StringSplitOptions.RemoveEmptyEntries)
                            .Select(w => char.ToUpper(w[0], tr) + w[1..]));
                    }

                    if (!found.Contains(deptTitle, StringComparer.OrdinalIgnoreCase))
                        found.Add(deptTitle);
                }
            }

            return found;
        }

    

        public async Task<List<SelcukStaffDto>> FetchDepartmentStaffAsync(string targetDepartment, string? customUrl = null)
        {
            var baseHost = "https://selcuk.edu.tr";
            var facultyUrl = $"{baseHost}/birim/personel/5348/0?culture=tr-TR&ui-culture=tr-TR";
            var tr = new CultureInfo("tr-TR");
            var normTargetDept = targetDepartment.Trim().ToLower(tr);

            string ResolveUrl(string href)
            {
                href = HtmlEntity.DeEntitize(href).Trim();
                if (href.StartsWith("http", StringComparison.OrdinalIgnoreCase)) return href;
                return href.StartsWith("/") ? baseHost + href : $"{baseHost}/{href}";
            }

            // 1) Başlangıç sayfasını belirle: customUrl yoksa fakülte menüsünden ilgili bölümün kendi sayfasını bul
            string startUrl;
            string startHtml;

            if (!string.IsNullOrWhiteSpace(customUrl))
            {
                startUrl = customUrl.Trim();
                startHtml = await _http.GetStringAsync(startUrl);
            }
            else
            {
                var facultyHtml = await _http.GetStringAsync(facultyUrl);
                var facultyDoc = new HtmlDocument();
                facultyDoc.LoadHtml(facultyHtml);

                var deptLink = facultyDoc.DocumentNode.SelectNodes("//a[@href]")
                    ?.FirstOrDefault(a =>
                    {
                        var text = Regex.Replace(HtmlEntity.DeEntitize(a.InnerText), @"\s+", " ").Trim().ToLower(tr);
                        var href = a.GetAttributeValue("href", "");
                        return text.Contains(normTargetDept)
                               && !href.Contains("personeldetay", StringComparison.OrdinalIgnoreCase)
                               && !href.StartsWith("#")
                               && !href.StartsWith("javascript:", StringComparison.OrdinalIgnoreCase);
                    });

                if (deptLink != null)
                {
                    startUrl = ResolveUrl(deptLink.GetAttributeValue("href", ""));
                    Console.WriteLine($"[SelcukStaffSync] Bolum sayfasi bulundu: {startUrl}");
                    startHtml = await _http.GetStringAsync(startUrl);
                }
                else
                {
                    Console.WriteLine($"[SelcukStaffSync] Bolum linki menude bulunamadi, fakulte sayfasi kullaniliyor: {facultyUrl}");
                    startUrl = facultyUrl;
                    startHtml = facultyHtml;
                }
            }

            var startDoc = new HtmlDocument();
            startDoc.LoadHtml(startHtml);

            // 2) Bölüm sayfasındaki tüm /birim/personel/... linklerini topla
            var pageUrls = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (startUrl.Contains("/birim/personel/", StringComparison.OrdinalIgnoreCase))
                pageUrls.Add(startUrl);

            var staffMenuLinks = startDoc.DocumentNode.SelectNodes("//a[contains(@href,'/birim/personel/')]");
            if (staffMenuLinks != null)
            {
                foreach (var link in staffMenuLinks)
                {
                    var href = link.GetAttributeValue("href", "").Trim();
                    if (string.IsNullOrWhiteSpace(href) || href.Contains("personeldetay", StringComparison.OrdinalIgnoreCase))
                        continue;

                    pageUrls.Add(ResolveUrl(href));
                }
            }

            // Eğer bölüm sayfası farklı bir URL yapısı kullanıyorsa fallback olarak kendisini ekle
            if (pageUrls.Count == 0)
                pageUrls.Add(startUrl);

            Console.WriteLine($"[SelcukStaffSync] Taranacak personel sayfalari ({pageUrls.Count}): {string.Join(", ", pageUrls)}");

            // 3) Tüm personel sayfalarından .staff-card kartlarını topla ve tekilleştir
            var candidatesByDetail = new Dictionary<string, (string Title, string Name, string Email, string Position, string? PhotoUrl, string DetailUrl)>(StringComparer.OrdinalIgnoreCase);

            foreach (var pageUrl in pageUrls)
            {
                try
                {
                    var html = string.Equals(pageUrl, startUrl, StringComparison.OrdinalIgnoreCase)
                        ? startHtml
                        : await _http.GetStringAsync(pageUrl);

                    var doc = new HtmlDocument();
                    doc.LoadHtml(html);

                    var cards = doc.DocumentNode.SelectNodes("//div[contains(@class,'staff-card')]");
                    if (cards == null) continue;

                    foreach (var card in cards)
                    {
                        var titleNode = card.SelectSingleNode(".//span[contains(@class,'staff-title')]");
                        var nameNode = card.SelectSingleNode(".//h3[contains(@class,'staff-name')]");
                        var posNode = card.SelectSingleNode(".//div[contains(@class,'staff-position')]");
                        var mailNode = card.SelectSingleNode(".//a[starts-with(@href,'mailto:')]");
                        var imgNode = card.SelectSingleNode(".//div[contains(@class,'staff-photo')]//img[@src]");
                        var detailNode = card.SelectSingleNode(".//a[contains(@href,'personeldetay')]");

                        var rawName = nameNode != null
                            ? Regex.Replace(HtmlEntity.DeEntitize(nameNode.InnerText), @"\s+", " ").Trim()
                            : "";
                        if (string.IsNullOrWhiteSpace(rawName)) continue;

                        var title = titleNode != null
                            ? Regex.Replace(HtmlEntity.DeEntitize(titleNode.InnerText), @"\s+", " ").Trim()
                            : "Öğretim Elemanı";

                        var position = posNode != null
                            ? Regex.Replace(HtmlEntity.DeEntitize(posNode.InnerText), @"\s+", " ").Trim()
                            : "";

                        var email = mailNode != null
                            ? HtmlEntity.DeEntitize(mailNode.GetAttributeValue("href", "")).Replace("mailto:", "").Split('?')[0].Trim()
                            : "";

                        string? photoUrl = imgNode != null
                            ? HtmlEntity.DeEntitize(imgNode.GetAttributeValue("src", "")).Trim()
                            : null;

                        if (!string.IsNullOrWhiteSpace(photoUrl) && !photoUrl.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
                            photoUrl = ResolveUrl(photoUrl);
                        else
                            photoUrl = null;

                        var detailHref = detailNode?.GetAttributeValue("href", "").Trim() ?? "";
                        var detailUrl = !string.IsNullOrWhiteSpace(detailHref) ? ResolveUrl(detailHref) : $"{pageUrl}#{rawName}";

                        var cleanName = tr.TextInfo.ToTitleCase(rawName.ToLower(tr));
                        candidatesByDetail.TryAdd(detailUrl, (title, cleanName, email, position, photoUrl, detailUrl));
                    }
                }
                catch
                {
                    // Tek bir alt sayfa hata verirse diğerlerini kesme
                }
            }

            // 4) Detay sayfalarından Bölüm doğrulaması ve İdari Görev bilgisini 3'erli paralel çek
            var results = new ConcurrentBag<SelcukStaffDto>();
            int failedCount = 0;
            bool isDepartmentSpecific = !startUrl.Contains("/5348/", StringComparison.OrdinalIgnoreCase);
            using var throttler = new SemaphoreSlim(3, 3);

            var tasks = candidatesByDetail.Values.Select(async c =>
            {
                await throttler.WaitAsync();
                try
                {
                    string? detailHtml = null;
                    if (c.DetailUrl.Contains("personeldetay", StringComparison.OrdinalIgnoreCase))
                    {
                        for (int attempt = 0; attempt < 2; attempt++)
                        {
                            try
                            {
                                detailHtml = await _http.GetStringAsync(c.DetailUrl);
                                break;
                            }
                            catch
                            {
                                if (attempt == 0) await Task.Delay(350);
                            }
                        }
                    }

                    string fullDetailText = c.Position;
                    var email = c.Email;

                    if (!string.IsNullOrWhiteSpace(detailHtml))
                    {
                        var detailDoc = new HtmlDocument();
                        detailDoc.LoadHtml(detailHtml);

                        if (!isDepartmentSpecific)
                        {
                            var unitSpans = detailDoc.DocumentNode.SelectNodes("//div[contains(@class,'emp-detail__unit-block')]//span");
                            var unitText = unitSpans != null
                                ? string.Join(" ", unitSpans.Select(s => HtmlEntity.DeEntitize(s.InnerText).Trim()))
                                : HtmlEntity.DeEntitize(detailDoc.DocumentNode.InnerText);

                            if (!unitText.ToLower(tr).Contains(normTargetDept))
                                return;
                        }

                        if (string.IsNullOrWhiteSpace(email))
                        {
                            var detailMail = detailDoc.DocumentNode.SelectSingleNode("//a[starts-with(@href,'mailto:')]");
                            if (detailMail != null)
                                email = HtmlEntity.DeEntitize(detailMail.GetAttributeValue("href", "")).Replace("mailto:", "").Split('?')[0].Trim();
                        }

                        fullDetailText = Regex.Replace(HtmlEntity.DeEntitize(detailDoc.DocumentNode.InnerText), @"\s+", " ");
                    }
                    else if (!isDepartmentSpecific)
                    {
                        Interlocked.Increment(ref failedCount);
                        return;
                    }

                    if (string.IsNullOrWhiteSpace(email))
                        email = $"{ToBolognaSlug(c.Name).Replace("_", ".")}@selcuk.edu.tr";

                    string role = "Öğretim Üyesi";
                    if (Regex.IsMatch(c.Position + " " + fullDetailText, @"Bölüm\s+Başkanı(?!\s+Yardımcısı)", RegexOptions.IgnoreCase))
                        role = "Bölüm Başkanı";
                    else if (c.Title.StartsWith("Arş. Gör.", StringComparison.OrdinalIgnoreCase))
                        role = "Yardımcı Öğretim Elemanı";

                    results.Add(new SelcukStaffDto(c.Title, c.Name, email, targetDepartment, role, c.PhotoUrl));
                }
                finally
                {
                    throttler.Release();
                }
            });

            await Task.WhenAll(tasks);
            Console.WriteLine($"[SelcukStaffSync] {targetDepartment}: Toplam benzersiz kart={candidatesByDetail.Count}, Eslesen={results.Count}, Hata={failedCount}");

            return results
                .GroupBy(x => x.Email.ToLowerInvariant())
                .Select(g => g.First())
                .OrderBy(x => x.Name)
                .ToList();
        }
        public async Task<List<BolognaCourseDto>> FetchCoursesByDepartmentAsync(string departmentName, string? customUrl = null)
{
    var slug = ToBolognaSlug(departmentName);
    var url = string.IsNullOrWhiteSpace(customUrl)
        ? $"{BaseUrl}/teknoloji_fakultesi-{slug}/dersler"
        : customUrl.Trim();

    var bytes = await _http.GetByteArrayAsync(url);
    var html = Encoding.UTF8.GetString(bytes);

    var doc = new HtmlDocument();
    doc.LoadHtml(html);

    var results = new List<BolognaCourseDto>();
    var tables = doc.DocumentNode.SelectNodes("//table");
    if (tables == null) return results;

    var tr = new CultureInfo("tr-TR");
    string currentSemester = "1. Yarıyıl";

    // Sabit ders özellik kelimelerini hoca adıyla karıştırmamak için filtre
    var nonInstructorWords = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "zorunlu", "seçmeli", "secmeli", "türkçe", "turkce", "ingilizce",
        "güz", "guz", "bahar", "örgün", "orgun", "uzaktan", "yüz yüze", "-"
    };

    foreach (var table in tables)
    {
        // Tablo başlığından koordinatör / öğretim elemanı sütun indeksini bul
        int instructorColIdx = -1;
        var headerCells = table.SelectNodes(".//thead//th|.//tr[1]/th");
        if (headerCells != null)
        {
            for (int i = 0; i < headerCells.Count; i++)
            {
                var hText = Regex.Replace(HtmlEntity.DeEntitize(headerCells[i].InnerText), @"\s+", " ")
                    .Trim().ToLower(tr);

                if (hText.Contains("koordinat") || hText.Contains("öğretim") ||
                    hText.Contains("ogretim") || hText.Contains("sorumlu") ||
                    hText.Contains("eğitmen") || hText.Contains("egitmen"))
                {
                    instructorColIdx = i;
                    break;
                }
            }
        }

        var rows = table.SelectNodes(".//tr");
        if (rows == null) continue;

        foreach (var row in rows)
        {
            var rowText = Regex.Replace(HtmlEntity.DeEntitize(row.InnerText), @"\s+", " ").Trim();
            if (string.IsNullOrWhiteSpace(rowText)) continue;

            var semMatch = Regex.Match(rowText, @"(\d+)\.\s*(Yarıyıl|Dönem)", RegexOptions.IgnoreCase);
            if (semMatch.Success)
            {
                currentSemester = $"{semMatch.Groups[1].Value}. Yarıyıl";
            }

            var cells = row.SelectNodes("./td");
            if (cells == null || cells.Count < 2) continue;

            var code = Regex.Replace(HtmlEntity.DeEntitize(cells[0].InnerText), @"\s+", " ").Trim();
            var name = Regex.Replace(HtmlEntity.DeEntitize(cells[1].InnerText), @"\s+", " ").Trim();

            if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(name))
                continue;
            if (code.Equals("Ders Kodu", StringComparison.OrdinalIgnoreCase))
                continue;

            // 1) Öğretim elemanını başlık indeksinden çek
            string instructor = "";
            if (instructorColIdx >= 2 && instructorColIdx < cells.Count)
            {
                instructor = Regex.Replace(HtmlEntity.DeEntitize(cells[instructorColIdx].InnerText), @"\s+", " ").Trim();
            }

            // 2) Başlık eşleşmediyse, 2. sütundan sonraki sayısal olmayan ve isim formatına uyan hücreyi bul
            if (string.IsNullOrWhiteSpace(instructor))
            {
                for (int i = 2; i < cells.Count; i++)
                {
                    var txt = Regex.Replace(HtmlEntity.DeEntitize(cells[i].InnerText), @"\s+", " ").Trim();
                    if (string.IsNullOrWhiteSpace(txt) || txt.Length < 5) continue;
                    if (int.TryParse(txt, out _)) continue;
                    if (nonInstructorWords.Contains(txt)) continue;
                    if (Regex.IsMatch(txt, @"^\d+([.,]\d+)?$")) continue;

                    // En az iki kelime (Ad Soyad) veya akademik unvan içeriyorsa öğretim elemanıdır
                    if (txt.Contains(' ') || txt.Contains("Dr.", StringComparison.OrdinalIgnoreCase) || txt.Contains("Öğr.", StringComparison.OrdinalIgnoreCase))
                    {
                        instructor = txt;
                        break;
                    }
                }
            }

            if (string.IsNullOrWhiteSpace(instructor) || instructor == "-")
                instructor = "Atanmadı";

            // AKTS değerini bul
            int ects = 0;
            for (int i = cells.Count - 1; i >= 2; i--)
            {
                if (i == instructorColIdx) continue;
                var cellTxt = Regex.Replace(HtmlEntity.DeEntitize(cells[i].InnerText), @"\s+", " ").Trim();
                if (int.TryParse(cellTxt, out int val) && val > 0 && val <= 30)
                {
                    ects = val;
                    break;
                }
            }

            results.Add(new BolognaCourseDto(
                Code: code,
                Name: name,
                Instructor: instructor,
                Ects: ects,
                Semester: currentSemester
            ));
        }
    }

    return results
        .GroupBy(c => c.Code, StringComparer.OrdinalIgnoreCase)
        .Select(g => g.FirstOrDefault(x => x.Instructor != "Atanmadı") ?? g.First())
        .ToList();
}
    }
}