using System.Diagnostics;
using System.Text;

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
    private readonly NativeSolarSizingEngine _nativeFallback;
    private readonly string _baseUrl;
    private readonly SemaphoreSlim _bootLock = new(1, 1);
    private bool _attemptedAutoStart;
    private DateTime _lastExternalFailureUtc = DateTime.MinValue;

    public PvlibSizingService(
        IConfiguration configuration,
        ILogger<PvlibSizingService> logger,
        NativeSolarSizingEngine nativeFallback)
    {
        _logger = logger;
        _nativeFallback = nativeFallback;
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
        if (await TryEnsurePvlibAsync(ct))
        {
            try
            {
                using var response = await _httpClient.GetAsync($"{_baseUrl}/health", ct);
                if (response.IsSuccessStatusCode)
                {
                    var body = await response.Content.ReadAsStringAsync(ct);
                    return ((int)response.StatusCode, body);
                }
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "External pvlib health failed; falling back to native .NET solar engine.");
                _lastExternalFailureUtc = DateTime.UtcNow;
            }
        }

        return (StatusCodes.Status200OK, _nativeFallback.GetHealthJson());
    }

    public async Task<(int StatusCode, string Body)> GetPresetsAsync(CancellationToken ct = default)
    {
        if (await TryEnsurePvlibAsync(ct))
        {
            try
            {
                using var response = await _httpClient.GetAsync($"{_baseUrl}/presets", ct);
                if (response.IsSuccessStatusCode)
                {
                    var body = await response.Content.ReadAsStringAsync(ct);
                    return ((int)response.StatusCode, body);
                }
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "External pvlib presets failed; falling back to native .NET presets.");
                _lastExternalFailureUtc = DateTime.UtcNow;
            }
        }

        return (StatusCodes.Status200OK, _nativeFallback.GetPresetsJson());
    }

    public async Task<(int StatusCode, string Body)> CalculateAsync(string rawJsonBody, CancellationToken ct = default)
    {
        if (await TryEnsurePvlibAsync(ct))
        {
            try
            {
                using var content = new StringContent(rawJsonBody, Encoding.UTF8, "application/json");
                using var response = await _httpClient.PostAsync($"{_baseUrl}/calculate", content, ct);
                if (response.IsSuccessStatusCode)
                {
                    var body = await response.Content.ReadAsStringAsync(ct);
                    return ((int)response.StatusCode, body);
                }
                if ((int)response.StatusCode >= 400 && (int)response.StatusCode < 500)
                {
                    var errBody = await response.Content.ReadAsStringAsync(ct);
                    return ((int)response.StatusCode, errBody);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "pvlib-python service unreachable at {BaseUrl}; using built-in .NET solar engine.", _baseUrl);
                _lastExternalFailureUtc = DateTime.UtcNow;
            }
        }

        try
        {
            var nativeJson = _nativeFallback.CalculateJson(rawJsonBody);
            return (StatusCodes.Status200OK, nativeJson);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Native solar sizing fallback failed.");
            return (StatusCodes.Status400BadRequest, System.Text.Json.JsonSerializer.Serialize(new
            {
                success = false,
                error = ex.Message
            }));
        }
    }

    private bool IsLocalUrl() =>
        _baseUrl.Contains("127.0.0.1", StringComparison.OrdinalIgnoreCase) ||
        _baseUrl.Contains("localhost", StringComparison.OrdinalIgnoreCase);

    private async Task<bool> TryEnsurePvlibAsync(CancellationToken ct)
    {
        // Cool-down window after an outage to keep UI responsive
        if ((DateTime.UtcNow - _lastExternalFailureUtc).TotalSeconds < 20)
            return false;

        // Remote production Python microservice (e.g., Render / Railway / Fly):
        // Let the main request wake up the container directly with full timeout instead of failing a short pre-ping.
        if (!IsLocalUrl())
            return true;

        try
        {
            using var pingCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            pingCts.CancelAfter(TimeSpan.FromMilliseconds(450));
            using var ping = await _httpClient.GetAsync($"{_baseUrl}/health", pingCts.Token);
            if (ping.IsSuccessStatusCode) return true;
        }
        catch
        {
            // Not listening yet
        }

        if (_attemptedAutoStart)
        {
            _lastExternalFailureUtc = DateTime.UtcNow;
            return false;
        }

        await _bootLock.WaitAsync(ct);
        try
        {
            if (_attemptedAutoStart) return false;
            _attemptedAutoStart = true;

            var serviceDir = ResolveLocalPvlibDirectory();
            if (serviceDir == null)
            {
                // Hosted environment without Python (e.g., MonsterASP IIS): immediately use native .NET fallback
                _lastExternalFailureUtc = DateTime.UtcNow;
                return false;
            }

            var venvPython = Path.Combine(serviceDir, ".venv", "Scripts", "python.exe");
            if (!File.Exists(venvPython))
            {
                _lastExternalFailureUtc = DateTime.UtcNow;
                return false;
            }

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

            for (int i = 0; i < 12; i++)
            {
                await Task.Delay(500, ct);
                try
                {
                    using var probeCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    probeCts.CancelAfter(TimeSpan.FromMilliseconds(500));
                    using var probe = await _httpClient.GetAsync($"{_baseUrl}/health", probeCts.Token);
                    if (probe.IsSuccessStatusCode)
                    {
                        _logger.LogInformation("pvlib-python FastAPI service is ready at {BaseUrl}.", _baseUrl);
                        return true;
                    }
                }
                catch
                {
                    // wait briefly
                }
            }

            _lastExternalFailureUtc = DateTime.UtcNow;
            return false;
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
