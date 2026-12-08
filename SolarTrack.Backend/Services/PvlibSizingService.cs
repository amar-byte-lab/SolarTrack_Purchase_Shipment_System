using System.Diagnostics;
using System.Text;
using System.Text.Json;

namespace SolarTrack.Backend.Services;

public interface IPvlibSizingService
{
    Task<(int StatusCode, string Body)> GetHealthAsync(CancellationToken ct = default);
    Task<(int StatusCode, string Body)> GetPresetsAsync(CancellationToken ct = default);
    Task<(int StatusCode, string Body)> CalculateAsync(string rawJsonBody, CancellationToken ct = default);
}

public class PvlibSizingService : IPvlibSizingService
{
    private readonly HttpClient _httpClient;
    private readonly ILogger<PvlibSizingService> _logger;
    private readonly string _baseUrl;
    private readonly SemaphoreSlim _bootLock = new(1, 1);
    private bool _attemptedAutoStart;

    public PvlibSizingService(IConfiguration configuration, ILogger<PvlibSizingService> logger)
    {
        _logger = logger;
        _baseUrl = (Environment.GetEnvironmentVariable("PVLIB_SERVICE_URL")
                    ?? configuration["PvlibService:BaseUrl"]
                    ?? "http://127.0.0.1:8001").TrimEnd('/');

        _httpClient = new HttpClient
        {
            Timeout = TimeSpan.FromSeconds(45)
        };
    }

    public async Task<(int StatusCode, string Body)> GetHealthAsync(CancellationToken ct = default)
    {
        return await ForwardGetAsync("/health", allowAutoStart: true, ct);
    }

    public async Task<(int StatusCode, string Body)> GetPresetsAsync(CancellationToken ct = default)
    {
        return await ForwardGetAsync("/presets", allowAutoStart: true, ct);
    }

    public async Task<(int StatusCode, string Body)> CalculateAsync(string rawJsonBody, CancellationToken ct = default)
    {
        try
        {
            await EnsureServiceAvailableAsync(ct);
            using var content = new StringContent(rawJsonBody, Encoding.UTF8, "application/json");
            using var response = await _httpClient.PostAsync($"{_baseUrl}/calculate", content, ct);
            var body = await response.Content.ReadAsStringAsync(ct);
            return ((int)response.StatusCode, body);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "pvlib-python sizing calculation failed when calling {BaseUrl}", _baseUrl);
            var errPayload = JsonSerializer.Serialize(new
            {
                success = false,
                error = $"pvlib-python service unreachable at {_baseUrl}. Start SolarTrack.PvlibService or check PVLIB_SERVICE_URL.",
                detail = ex.Message
            });
            return (StatusCodes.Status503ServiceUnavailable, errPayload);
        }
    }

    private async Task<(int StatusCode, string Body)> ForwardGetAsync(string path, bool allowAutoStart, CancellationToken ct)
    {
        try
        {
            if (allowAutoStart)
            {
                await EnsureServiceAvailableAsync(ct);
            }
            using var response = await _httpClient.GetAsync($"{_baseUrl}{path}", ct);
            var body = await response.Content.ReadAsStringAsync(ct);
            return ((int)response.StatusCode, body);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "pvlib-python GET {Path} failed at {BaseUrl}", path, _baseUrl);
            var errPayload = JsonSerializer.Serialize(new
            {
                status = "offline",
                success = false,
                error = $"pvlib-python service unreachable at {_baseUrl}.",
                detail = ex.Message
            });
            return (StatusCodes.Status503ServiceUnavailable, errPayload);
        }
    }

    /// <summary>
    /// Attempts a one-time local startup of SolarTrack.PvlibService if running locally on 127.0.0.1 and not yet listening.
    /// </summary>
    private async Task EnsureServiceAvailableAsync(CancellationToken ct)
    {
        try
        {
            using var pingCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            pingCts.CancelAfter(TimeSpan.FromMilliseconds(900));
            using var ping = await _httpClient.GetAsync($"{_baseUrl}/health", pingCts.Token);
            if (ping.IsSuccessStatusCode) return;
        }
        catch
        {
            // Not listening yet; try local auto-start below if applicable.
        }

        if (_attemptedAutoStart || (!_baseUrl.Contains("127.0.0.1") && !_baseUrl.Contains("localhost")))
            return;

        await _bootLock.WaitAsync(ct);
        try
        {
            if (_attemptedAutoStart) return;
            _attemptedAutoStart = true;

            var serviceDir = ResolveLocalPvlibDirectory();
            if (serviceDir == null) return;

            var venvPython = Path.Combine(serviceDir, ".venv", "Scripts", "python.exe");
            if (!File.Exists(venvPython)) return;

            _logger.LogInformation("Auto-starting local pvlib-python FastAPI service from {ServiceDir}...", serviceDir);
            var psi = new ProcessStartInfo
            {
                FileName = venvPython,
                Arguments = "-m uvicorn main:app --host 127.0.0.1 --port 8001",
                WorkingDirectory = serviceDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = false,
                RedirectStandardError = false
            };
            Process.Start(psi);

            for (int i = 0; i < 16; i++)
            {
                await Task.Delay(500, ct);
                try
                {
                    using var probeCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    probeCts.CancelAfter(TimeSpan.FromMilliseconds(700));
                    using var probe = await _httpClient.GetAsync($"{_baseUrl}/health", probeCts.Token);
                    if (probe.IsSuccessStatusCode)
                    {
                        _logger.LogInformation("pvlib-python FastAPI service is ready at {BaseUrl}.", _baseUrl);
                        return;
                    }
                }
                catch
                {
                    // keep waiting briefly
                }
            }
        }
        finally
        {
            _bootLock.Release();
        }
    }

    private static string? ResolveLocalPvlibDirectory()
    {
        var candidates = new[]
        {
            Path.Combine(Directory.GetCurrentDirectory(), "SolarTrack.PvlibService"),
            Path.Combine(Directory.GetCurrentDirectory(), "..", "SolarTrack.PvlibService"),
            Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "SolarTrack.PvlibService"))
        };

        foreach (var candidate in candidates)
        {
            var full = Path.GetFullPath(candidate);
            if (Directory.Exists(full) && File.Exists(Path.Combine(full, "main.py")))
            {
                return full;
            }
        }

        return null;
    }
}
