import { Component, OnInit } from '@angular/core';

@Component({
  selector: 'app-inicio',
  templateUrl: './inicio.component.html',
  styleUrls: ['./inicio.component.css']
})
export class InicioComponent implements OnInit {

  mostrarAccesosRapidos: boolean = false;

  constructor() { }

  ngOnInit(): void {
    let valorTipo: any = null;

    // 1. Lee desde el objeto JSON 'datos' -> tipo_usuario
    const datosRaw = localStorage.getItem('datos');
    if (datosRaw) {
      try {
        const datosObj = JSON.parse(datosRaw);
        valorTipo = datosObj.tipo_usuario ?? datosObj.id_tipo_usuario;
      } catch (e) {}
    }

    // 2. Respaldo: lee la clave directa 'permiso'
    if (valorTipo === null || valorTipo === undefined || valorTipo === '') {
      valorTipo = localStorage.getItem('permiso');
    }

    if (valorTipo !== null && valorTipo !== undefined && valorTipo !== '') {
      const tipoNumero = Number(valorTipo);
      this.mostrarAccesosRapidos = (tipoNumero === 0 || tipoNumero === 1);
    }
  }

}