import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

export interface PlantelEncargados {
  id: number;
  clave_plantel: number;
  plantel: string;
  clave_ct?: string;
  id_director: number | null;
  director: string | null;
  id_coordinador: number | null;
  coordinador: string | null;
  usuario: string | null;
}

export interface TrabajadorEncargado {
  id: number;
  nombre: string;
  id_cargo: number | null;
  cargo: string | null;
  nivel_jerarquico: number | null;
}

@Injectable({
  providedIn: 'root'
})
export class ListarEncargadosPlantelesService {

  private API_URL = environment.uri_api;

  constructor(private http: HttpClient) { }

  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('token') || '';
    return new HttpHeaders({
      'Content-Type': 'application/json',
      'Authorization': token
    });
  }

  getPlanteles(): Observable<any> {
    return this.http.get<any>(`${this.API_URL}/listarEncargadosPlanteles`, {
      headers: this.getHeaders()
    });
  }

  getTrabajadores(): Observable<any> {
    return this.http.get<any>(`${this.API_URL}/traerTrabajadoresEncargados`, {
      headers: this.getHeaders()
    });
  }

  actualizarEncargados(idPlantel: number, idDirector: number | null, idCoordinador: number | null, confirmarMovimiento: boolean = false): Observable<any> {
    return this.http.put<any>(
      `${this.API_URL}/actualizarEncargadosPlantelCat/${idPlantel}`,
      { id_director: idDirector, id_coordinador: idCoordinador, confirmar_movimiento: confirmarMovimiento },
      { headers: this.getHeaders() }
    );
  }
}
