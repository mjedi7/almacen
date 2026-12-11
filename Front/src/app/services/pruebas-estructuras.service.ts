import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface AreaPrueba {
  id: number;
  clave_area: string | null;
  nombre: string;
  id_direccion: number | null;
  nombre_direccion: string;
  jefe: string;
  id_jefe: number | null;
  cargo_jefe: string;
}

export interface DireccionPrueba {
  id: number;
  nombre: string;
  director: string;
  id_director: number | null;
  cargo_director: string;
  area_director: string;
  areas: AreaPrueba[];
}

export interface PlantelPrueba {
  id: number;
  nombre: string;
  clave_ct: string | null;
  id_director: number | null;
  director: string | null;
  id_coordinador: number | null;
  coordinador: string | null;
}

export interface RespuestaEstructuraPrueba {
  ok: boolean;
  direcciones: DireccionPrueba[];
  planteles: PlantelPrueba[];
}

@Injectable({
  providedIn: 'root',
})
export class PruebasEstructuraService {
  private apiUrl = 'http://localhost:3010/api/pruebas/estructura';

  constructor(private http: HttpClient) {}

  obtenerEstructura(): Observable<RespuestaEstructuraPrueba> {
    return this.http.get<RespuestaEstructuraPrueba>(this.apiUrl);
  }
}