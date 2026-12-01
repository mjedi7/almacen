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
  esactivo: boolean | number;
}

@Injectable({
  providedIn: 'root',
})
export class UsuariosService {
  private apiUrl = environment.uri_api;

  constructor(private http: HttpClient) {}

  crearUsuario(payload: NuevoUsuarioPayload): Observable<any> {
    const token = localStorage.getItem('token') || '';
    const headers = new HttpHeaders({
      Authorization: token,
    });

    return this.http.post<any>(`${this.apiUrl}/usuarios/crear`, payload, { headers });
  }
}