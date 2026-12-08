using System.Text;
using Microsoft.AspNetCore.Mvc;
using SolarTrack.Backend.Services;

namespace SolarTrack.Backend.Controllers;

[ApiController]
public class PvlibSizingController : ControllerBase
{
    private readonly IPvlibSizingService _pvlibService;

    public PvlibSizingController(IPvlibSizingService pvlibService)
    {
        _pvlibService = pvlibService;
    }

    [HttpGet("api/pvlib/health")]
    public async Task<IActionResult> Health(CancellationToken ct)
    {
        var (statusCode, body) = await _pvlibService.GetHealthAsync(ct);
        return new ContentResult
        {
            StatusCode = statusCode,
            Content = body,
            ContentType = "application/json"
        };
    }

    [HttpGet("api/pvlib/presets")]
    public async Task<IActionResult> Presets(CancellationToken ct)
    {
        var (statusCode, body) = await _pvlibService.GetPresetsAsync(ct);
        return new ContentResult
        {
            StatusCode = statusCode,
            Content = body,
            ContentType = "application/json"
        };
    }

    [HttpPost("api/pvlib/calculate")]
    public async Task<IActionResult> Calculate(CancellationToken ct)
    {
        using var reader = new StreamReader(Request.Body, Encoding.UTF8);
        var rawJson = await reader.ReadToEndAsync(ct);
        if (string.IsNullOrWhiteSpace(rawJson))
        {
            return BadRequest(new { success = false, error = "Request body is required." });
        }

        var (statusCode, body) = await _pvlibService.CalculateAsync(rawJson, ct);
        return new ContentResult
        {
            StatusCode = statusCode,
            Content = body,
            ContentType = "application/json"
        };
    }
}
