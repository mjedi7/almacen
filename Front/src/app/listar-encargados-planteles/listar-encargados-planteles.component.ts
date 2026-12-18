import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { DataTableDirective } from 'angular-datatables';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import Swal from 'sweetalert2';
import {
  ListarEncargadosPlantelesService,
  PlantelEncargados,
  TrabajadorEncargado
} from '../services/listar-encargados-planteles.service';

@Component({
  selector: 'app-listar-encargados-planteles',
  templateUrl: './listar-encargados-planteles.component.html',
  styleUrls: ['./listar-encargados-planteles.component.css']
})
export class ListarEncargadosPlantelesComponent implements OnInit, OnDestroy {

  @ViewChild(DataTableDirective, { static: false })
  dtElement!: DataTableDirective;

  dtOptions: any = {};
  dtTrigger: Subject<any> = new Subject<any>();

  planteles: PlantelEncargados[] = [];
  trabajadores: TrabajadorEncargado[] = [];
  cargando = true;
  guardando = false;

  plantelSeleccionado: PlantelEncargados | null = null;
  idDirectorSeleccionado: number | null = null;
  idCoordinadorSeleccionado: number | null = null;
  busquedaDirector = '';
  busquedaCoordinador = '';

  constructor(
    private encargadosService: ListarEncargadosPlantelesService,
    private modalService: NgbModal,
    private router: Router
  ) { }

  ngOnInit(): void {
    const permiso = parseInt(localStorage.getItem('permiso') || '-1', 10);
    if (permiso !== 0 && permiso !== 1) {
      Swal.fire({
        icon: 'error',
        title: 'Acceso Denegado',
        text: 'Solo los usuarios tipo 0 y tipo 1 pueden acceder a este modulo.'
      });
      this.router.navigate(['/dashboard']);
      return;
    }

    this.configurarDatatable();
    this.cargarPlanteles();
    this.cargarTrabajadores();
  }

  ngOnDestroy(): void {
    this.dtTrigger.unsubscribe();
  }

  configurarDatatable(): void {
    this.dtOptions = {
      pagingType: 'full_numbers',
      pageLength: 50,
      lengthMenu: [10, 25, 50, 100],
      searching: true,
      processing: true,
      destroy: true,
      responsive: true,
      order: [[0, 'asc']],
      language: {
        lengthMenu: 'Mostrar _MENU_ planteles',
        info: 'Mostrando _START_ a _END_ de _TOTAL_ planteles',
        infoEmpty: 'Mostrando 0 a 0 de 0 planteles',
        infoFiltered: '(filtrado de un total de _MAX_ registros)',
        search: 'Buscar plantel, director o coordinador:',
        zeroRecords: 'No se encontraron planteles coincidentes',
        paginate: {
          first: 'Primero',
          last: 'Ultimo',
          next: 'Siguiente',
          previous: 'Anterior'
        }
      }
    };
  }

  cargarPlanteles(): void {
    this.cargando = true;
    this.encargadosService.getPlanteles().subscribe({
      next: (res: any) => {
        this.planteles = res.planteles || [];
        this.cargando = false;
        this.reiniciarDatatable();
      },
      error: (err) => {
        console.error('Error al cargar planteles:', err);
        this.cargando = false;
        Swal.fire({
          icon: 'error',
          title: 'Error de carga',
          text: 'No se pudieron obtener los planteles.'
        });
      }
    });
  }

  cargarTrabajadores(): void {
    this.encargadosService.getTrabajadores().subscribe({
      next: (res: any) => {
        this.trabajadores = res.trabajadores || [];
      },
      error: (err) => {
        console.error('Error al cargar trabajadores:', err);
      }
    });
  }

  private reiniciarDatatable(): void {
    if (this.dtElement && this.dtElement.dtInstance) {
      this.dtElement.dtInstance.then((dtInstance: any) => {
        dtInstance.destroy();
        this.dtTrigger.next(null);
      });
    } else {
      this.dtTrigger.next(null);
    }
  }

  abrirEditar(plantel: PlantelEncargados, modal: any): void {
    this.plantelSeleccionado = { ...plantel };
    this.idDirectorSeleccionado = plantel.id_director;
    this.idCoordinadorSeleccionado = plantel.id_coordinador;
    this.busquedaDirector = '';
    this.busquedaCoordinador = '';

    if (this.trabajadores.length === 0) {
      this.cargarTrabajadores();
    }

    this.modalService.open(modal, { centered: true, backdrop: 'static', size: 'lg' });
  }

  trabajadoresFiltrados(busqueda: string): TrabajadorEncargado[] {
    const texto = this.normalizar(busqueda);
    if (!texto) {
      return this.trabajadores;
    }
    return this.trabajadores.filter((trabajador) =>
      this.normalizar(trabajador.nombre).includes(texto) ||
      this.normalizar(trabajador.cargo || '').includes(texto)
    );
  }

  nombreTrabajador(id: number | null): string {
    if (id === null || id === undefined) {
      return 'Sin asignar';
    }
    const trabajador = this.trabajadores.find((item) => Number(item.id) === Number(id));
    return trabajador ? trabajador.nombre : 'Sin asignar';
  }

  private normalizar(texto: string): string {
    return (texto || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  guardarEdicion(modal: any): void {
    this.guardarEdicionConfirmada(modal, false);
  }

  private guardarEdicionConfirmada(modal: any, confirmarMovimiento: boolean): void {
    if (!this.plantelSeleccionado || this.guardando) {
      return;
    }

    if (this.idDirectorSeleccionado !== null &&
        Number(this.idDirectorSeleccionado) === Number(this.idCoordinadorSeleccionado)) {
      Swal.fire({
        icon: 'warning',
        title: 'Asignacion no valida',
        text: 'La misma persona no puede ser Director y Coordinador Administrativo del mismo plantel.'
      });
      return;
    }

    this.guardando = true;
    this.encargadosService.actualizarEncargados(
      this.plantelSeleccionado.id,
      this.idDirectorSeleccionado === null ? null : Number(this.idDirectorSeleccionado),
      this.idCoordinadorSeleccionado === null ? null : Number(this.idCoordinadorSeleccionado),
      confirmarMovimiento
    ).subscribe({
      next: () => {
        this.guardando = false;
        modal.close();
        Swal.fire({
          icon: 'success',
          title: 'Encargados actualizados',
          text: `Se actualizaron los encargados de ${this.plantelSeleccionado?.plantel}.`,
          timer: 2000,
          showConfirmButton: false
        });
        this.cargarPlanteles();
      },
      error: async (err) => {
        this.guardando = false;

        if (err?.status === 409 && err?.error?.requiere_confirmacion) {
          const conflictos = err.error.conflictos || [];
          const lista = conflictos.map((conflicto: any) =>
            `<li><strong>${conflicto.trabajador}</strong> actualmente es ` +
            `${conflicto.asignacion} de <strong>${conflicto.lugar}</strong>.</li>`
          ).join('');

          const resultado = await Swal.fire({
            icon: 'warning',
            title: 'Persona ya asignada',
            html: `<p>La persona seleccionada ya tiene una asignacion:</p>` +
              `<ul style="text-align: left;">${lista}</ul>` +
              `<p>Si continuas, se movera automaticamente a ` +
              `<strong>${err.error.plantel_destino}</strong> y su asignacion ` +
              `anterior quedara <strong>Sin asignar</strong>.</p>`,
            showCancelButton: true,
            confirmButtonText: 'Si, moverla',
            cancelButtonText: 'Cancelar'
          });

          if (resultado.isConfirmed) {
            this.guardarEdicionConfirmada(modal, true);
          }
          return;
        }

        console.error(err);
        Swal.fire({
          icon: 'error',
          title: 'Error',
          text: err?.error?.mensaje || 'No se pudieron actualizar los encargados.'
        });
      }
    });
  }
}
