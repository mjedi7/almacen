import { Component, OnInit } from '@angular/core';
import { NgForm } from '@angular/forms';
import Swal from 'sweetalert2';
import { NuevoUsuarioPayload, UsuariosService } from '../services/usuarios.service';

@Component({
  selector: 'app-crear-usuario',
  templateUrl: './crear-usuario.component.html',
  styleUrls: ['./crear-usuario.component.css'],
})
export class CrearUsuarioComponent implements OnInit {
  guardando = false;
  cargandoAreas = false;
  cargandoDepartamentos = false;

  areas: any[] = [];
  departamentosFiltrados: any[] = [];
  tiposUsuario: any[] = [
    { id_tipo_usuario: 0, nombre: 'Superusuario' },
    { id_tipo_usuario: 1, nombre: 'Administrador' },
    { id_tipo_usuario: 2, nombre: 'Director de plantel' },
    { id_tipo_usuario: 3, nombre: 'Administrador de plantel' },
  ];
  cargos: any[] = [];
  centrosTrabajo: any[] = [];

  formData: NuevoUsuarioPayload = this.crearModeloInicial();

  constructor(private usuariosService: UsuariosService) {}

  ngOnInit(): void {
    this.cargarAreas();
    this.cargarCatalogosUsuario();
  }

  private crearModeloInicial(): NuevoUsuarioPayload {
    return {
      nombre: '',
      usuario: '',
      numempleado: '',
      password: '',
      id_tipo_usuario: '',
      clave_area: '',
      id_departamento: '',
      id_cargo: '',
      centro_trabajo: '',
      esactivo: true,
    };
  }

  private normalizarUsuario(valor: string): string {
    const limpio = (valor || '').trim().toLowerCase();
    if (!limpio) return '';
    const prefijo = limpio.includes('@') ? limpio.split('@')[0].trim() : limpio;
    return prefijo ? `${prefijo}@cecytev` : '';
  }

  private esValorPresente(valor: unknown): boolean {
    return valor !== undefined && valor !== null && String(valor).trim() !== '';
  }

  cargarAreas(): void {
    this.cargandoAreas = true;
    this.usuariosService.getAreas().subscribe({
      next: (res: any) => {
        this.cargandoAreas = false;
        this.areas = Array.isArray(res) ? res : (res?.data || []);
      },
      error: (err) => {
        this.cargandoAreas = false;
        console.error('Error al cargar áreas:', err);
      },
    });
  }

  cargarCatalogosUsuario(): void {
    if (!this.usuariosService.getCatalogosUsuario) return;

    this.usuariosService.getCatalogosUsuario().subscribe({
      next: (res: any) => {
        const payload = res?.data || res || {};
        this.tiposUsuario = payload.tipos_usuario || this.tiposUsuario;
        this.cargos = payload.cargos || [];
        this.centrosTrabajo = payload.centros_trabajo || [];
      },
      error: (err) => {
        console.error('Error al cargar catálogos de usuario:', err);
      },
    });
  }

  onAreaChange(): void {
    this.formData.id_departamento = '';
    this.departamentosFiltrados = [];

    const claveArea = String(this.formData.clave_area || '').trim();
    if (!claveArea) return;

    this.cargandoDepartamentos = true;
    this.usuariosService.getDepartamentosPorArea(claveArea).subscribe({
      next: (res: any) => {
        this.cargandoDepartamentos = false;
        this.departamentosFiltrados = Array.isArray(res) ? res : (res?.data || []);
      },
      error: (err) => {
        this.cargandoDepartamentos = false;
        console.error('Error al cargar departamentos por área:', err);
      },
    });
  }

  guardarUsuario(form: NgForm) {
    if (this.guardando) return;

    const usuarioNormalizado = this.normalizarUsuario(this.formData.usuario);
    const tipoValido = this.esValorPresente(this.formData.id_tipo_usuario);
    const deptoValido = this.esValorPresente(this.formData.id_departamento);
    const centroValido = this.esValorPresente(this.formData.centro_trabajo);

    if (form.invalid || !usuarioNormalizado || !tipoValido || !deptoValido || !centroValido) {
      Object.values(form.controls).forEach((control) => control.markAsTouched());
      Swal.fire('Revisa el formulario', 'Completa todos los campos obligatorios.', 'warning');
      return;
    }

    const tipoUsuarioNum = Number(this.formData.id_tipo_usuario);
    const departamentoNum = Number(this.formData.id_departamento);
    const centroTrabajoNum = Number(this.formData.centro_trabajo);
    const cargoNum = this.esValorPresente(this.formData.id_cargo)
      ? Number(this.formData.id_cargo)
      : null;

    this.guardando = true;

    const payload: NuevoUsuarioPayload = {
      ...this.formData,
      nombre: this.formData.nombre.trim(),
      usuario: usuarioNormalizado,
      numempleado: String(this.formData.numempleado).trim(),
      clave_area: String(this.formData.clave_area).trim(),
      id_tipo_usuario: tipoUsuarioNum,
      id_departamento: departamentoNum,
      centro_trabajo: centroTrabajoNum,
      id_cargo: cargoNum,
      esactivo: Boolean(this.formData.esactivo),
    };

    this.usuariosService.crearUsuario(payload).subscribe({
      next: (res) => {
        this.guardando = false;
        this.departamentosFiltrados = [];
        this.formData = this.crearModeloInicial();
        form.resetForm(this.formData);
        Swal.fire('Usuario creado', res?.msg || 'El usuario se dio de alta correctamente.', 'success');
      },
      error: (err) => {
        this.guardando = false;
        const mensaje = err?.error?.msg || 'No se pudo dar de alta el usuario.';
        Swal.fire('Error al guardar', mensaje, 'error');
      },
    });
  }
}