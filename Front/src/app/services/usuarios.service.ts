import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

export interface NuevoUsuarioPayload {
  nombre: string;
  usuario: string;
  numempleado: string | number;
  password: string;
  id_tipo_usuario: number | string;
  clave_area: string;
  id_departamento: number | string;
  id_cargo?: number | string | null;
  centro_trabajo?: number | string | null;
  esactivo: boolean | number;
}

@Injectable({
  providedIn: 'root',
})
export class UsuariosService {
  private apiUrl = environment.uri_api;

  constructor(private http: HttpClient) {}

  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('token') || '';
    return new HttpHeaders({
      Authorization: token,
    });
  }

  crearUsuario(payload: NuevoUsuarioPayload): Observable<any> {
    return this.http.post<any>(
      `${this.apiUrl}/usuarios/crear`,
      payload,
      { headers: this.getHeaders() }
    );
  }

  getAreas(): Observable<any> {
    return this.http.get<any>(
      `${this.apiUrl}/areas`,
      { headers: this.getHeaders() }
    );
  }

  getDepartamentosPorArea(claveArea: string): Observable<any> {
    return this.http.get<any>(
      `${this.apiUrl}/departamentos/${encodeURIComponent(claveArea)}`,
      { headers: this.getHeaders() }
    );
  }

  getCatalogosUsuario(): Observable<any> {
    return this.http.get<any>(
      `${this.apiUrl}/catalogos-usuario`,
      { headers: this.getHeaders() }
    );
  }
}