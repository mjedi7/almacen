import { Component, OnInit } from '@angular/core';
import {
  PruebasEstructuraService,
  DireccionPrueba,
  PlantelPrueba,
} from '../services/pruebas-estructuras.service';


@Component({
  selector: 'app-prueba-direcciones-areas',
  templateUrl: './prueba-direcciones-areas.component.html',
  styleUrls: ['./prueba-direcciones-areas.component.css'],
})

export class PruebaDireccionesAreasComponent implements OnInit {
  direcciones: DireccionPrueba[] = [];
  planteles: PlantelPrueba[] = [];

  idDireccionSeleccionada: number | null = null;
  direccionActual: DireccionPrueba | null = null;

  idPlantelSeleccionado: number | null = null;
  plantelActual: PlantelPrueba | null = null;

  cargando = false;
  errorMensaje = '';

  constructor(private pruebasService: PruebasEstructuraService) {}

  ngOnInit(): void {
    this.cargarEstructura();
  }

  cargarEstructura(): void {
    this.cargando = true;
    this.errorMensaje = '';

    this.pruebasService.obtenerEstructura().subscribe({
      next: (resp) => {
        this.cargando = false;
        if (!resp.ok) {
          this.errorMensaje = 'No se pudo obtener la estructura.';
          return;
        }

        this.direcciones = resp.direcciones || [];
        this.planteles = resp.planteles || [];

        if (this.direcciones.length > 0) {
          this.idDireccionSeleccionada = this.direcciones[0].id;
          this.onDireccionChange();
        }

        if (this.planteles.length > 0) {
          this.idPlantelSeleccionado = this.planteles[0].id;
          this.onPlantelChange();
        }
      },
      error: (err) => {
        this.cargando = false;
        console.error('Error al cargar estructura de prueba:', err);
        this.errorMensaje = 'Error de conexión al consultar /api/pruebas/estructura.';
      },
    });
  }

  onDireccionChange(): void {
    const id = Number(this.idDireccionSeleccionada);
    if (!id) {
      this.direccionActual = null;
      return;
    }
    this.direccionActual = this.direcciones.find((d) => d.id === id) || null;
  }

  onPlantelChange(): void {
    const id = Number(this.idPlantelSeleccionado);
    if (!id) {
      this.plantelActual = null;
      return;
    }
    this.plantelActual = this.planteles.find((p) => p.id === id) || null;
  }

  obtenerIniciales(nombre: string): string {
    if (!nombre || nombre === 'Sin asignar') return 'SA';
    const partes = nombre.trim().split(/\s+/);
    const primera = partes[0]?.charAt(0) || '';
    const segunda = partes[1]?.charAt(0) || '';
    return (primera + segunda).toUpperCase();
  }
}