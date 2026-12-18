import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class SidebarService {

 private miniSubject = new BehaviorSubject<boolean>(false);
public isMini$ = this.miniSubject.asObservable();

toggle(): void {
  this.setMini(!this.miniSubject.value);
}

setMini(mini: boolean): void {
  this.miniSubject.next(mini);
}

  // ALMACÉN
  menu: any[] = [
    {
      titulo: 'Almacén',
      icono: '',
      submenu: [
        { titulo: 'Registrar Compra', url: 'generar-documento', mostrar: false },
        { titulo: 'Recargar Stock', url: 'mis-seguimientos', mostrar: false },
        { titulo: 'Existencias', url: 'existencias', mostrar: false },
        { titulo: 'Cargar existencias a DG', url: 'cargar-existencias', mostrar: false },
        { titulo: 'Usar artículo', url: 'usar-articulo', mostrar: false }
      ]
    }
  ];

  // BUSCAR DOCUMENTO
  menu2: any[] = [
    {
      titulo: 'Buscar Documento',
      icono: 'mdi mdi-gauge',
      submenu: [
        { titulo: 'Capturados', url: '', mostrar: false },
        { titulo: 'Generados', url: '', mostrar: false }
      ]
    }
  ];

  // TRANSFERENCIAS
  menu3: any[] = [
    {
      titulo: 'Transferencias',
      icono: 'mdi mdi-gauge',
      submenu: [
        { titulo: 'Asignar Artículos', url: 'estadistico-general', mostrar: false }
      ]
    }
  ];

  // REQUISICIONES
  menu4: any[] = [
    {
      titulo: 'Requisiciones',
      icono: 'mdi mdi-gauge',
      submenu: [
        { titulo: 'Generar', url: 'generar-requisicion', mostrar: false },
        { titulo: 'Pendientes', url: 'requisiciones-pendientes', mostrar: false }
      ]
    }
  ];

  // MOVIMIENTOS
  menu4B: any[] = [
    {
      titulo: 'Movimientos',
      icono: 'mdi mdi-gauge',
      submenu: [
        { titulo: 'Salidas', url: 'lista-movimientos', mostrar: true }
      ]
    }
  ];

  // ARTÍCULOS
  menu55: any[] = [
    {
      titulo: 'Artículos',
      icono: 'mdi mdi-gauge',
      submenu: [
        { titulo: 'Artículos bajo stock', url: 'bajo-stock', mostrar: true },
        { titulo: 'Listar artículos por Partida', url: 'listar-articulos-partida', mostrar: true }
      ]
    },
  ];

  // REGISTRO (solo id_tipo_usuario 0 y 1)
  menu7: any[] = [
    {
      titulo: 'Registro',
      icono: 'mdi mdi-gauge',
      submenu: [
        { titulo: 'Registrar Nuevo Artículo', url: 'agregar-articulo', mostrar: true },
        { titulo: 'Registrar Nuevo Proveedor', url: 'registrar-proveedor', mostrar: true },
        { titulo: 'Registrar Nueva Partida', url: 'registrar-partida', mostrar: true }
      ]
    }
  ];

  // REPORTES
  menu44: any[] = [
    {
      titulo: 'Reportes',
      icono: 'mdi mdi-gauge',
      submenu: [
        {
          titulo: 'Reporte Compras',
          url: 'reporte-compras',
          mostrar: false
        },

        {
          titulo: 'Existencia Por Partida',
          url: 'reporte-existencia-x-partida',
          mostrar: false
        },

        {
          titulo: 'Movimiento Por Partida',
          url: 'reporte-movimiento-x-partida',
          mostrar: false
        },
        {
          titulo: 'Resumen de almacén',
          url: 'reporte-resumen-almacen',
          mostrar: false
        },
		  {
			titulo: 'Existencias y Saldos',
			url: 'reporte-existencias-saldos',
			mostrar: false
		  }
      ]
    }
  ];

  // USUARIOS (id_tipo_usuario 0; Listar Encargados de Planteles tambien tipo 1)
  menu5: any[] = [
    {
      titulo: 'Usuarios',
      icono: 'mdi mdi-gauge',
      submenu: [
        { titulo: 'Ver usuarios', url: 'lista-usuarios', mostrar: true },
        { titulo: 'Encargados de Plantel', url: 'encargados-plantel', mostrar: true },
        { titulo: 'Listar Encargados de Planteles', url: 'listar-encargados-planteles', mostrar: true },
        {titulo: 'Crear Usuario', url: 'crear-usuario', mostrar: true}
      ]
    }
  ];

  // MOVIMIENTOS (duplicado/respaldo)
  menu6: any[] = [
    {
      titulo: 'Movimientos',
      icono: 'mdi mdi-gauge',
      submenu: [
        { titulo: 'Salidas', url: 'lista-movimientos', mostrar: true }
      ]
    }
  ];

  // CONTRASEÑAS
  menu10: any[] = [
    {
      titulo: 'Contraseña',
      icono: 'mdi mdi-gauge',
      submenu: [
        { titulo: 'Cambiar', url: 'cambio-password', mostrar: false }
      ]
    }
  ];

   // prueba de tablas
  menu11: any[] = [
    {
      titulo: 'Prueba',
      icono: 'mdi mdi-gauge',
      submenu: [
        { titulo: 'Prueba de tablas', url: 'prueba-tablas', mostrar: true }
      ]
    }
  ];

  constructor() { }

}