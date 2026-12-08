import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { PvlibPresetsResponse, SizingRequestPayload, SizingResponse } from './sizing.model';

@Injectable({
  providedIn: 'root'
})
export class SizingService {
  private http = inject(HttpClient);

  getHealth(): Observable<{ status: string; engine?: string; pvlib_version?: string; error?: string }> {
    return this.http.get<{ status: string; engine?: string; pvlib_version?: string; error?: string }>('/api/pvlib/health');
  }

  getPresets(): Observable<PvlibPresetsResponse> {
    return this.http.get<PvlibPresetsResponse>('/api/pvlib/presets');
  }

  calculate(payload: SizingRequestPayload): Observable<SizingResponse> {
    return this.http.post<SizingResponse>('/api/pvlib/calculate', payload);
  }
}
