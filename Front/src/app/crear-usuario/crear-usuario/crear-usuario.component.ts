import { Component } from '@angular/core';
import { NgForm } from '@angular/forms';
import Swal from 'sweetalert2';
import { NuevoUsuarioPayload, UsuariosService } from '../../services/usuarios.service';

@Component({
  selector: 'app-crear-usuario',
  templateUrl: './crear-usuario.component.html',
  styleUrls: ['./crear-usuario.component.css'],
})
export class CrearUsuarioComponent {
  guardando = false;

  formData: NuevoUsuarioPayload = this.crearModeloInicial();

  constructor(private usuariosService: UsuariosService) {}

  private crearModeloInicial(): NuevoUsuarioPayload {
    return {
      nombre: '',
      usuario: '',
      numempleado: '',
      password: '',
      id_tipo_usuario: '',
      clave_area: '',
      id_departamento: '',
      esactivo: true,
    };
  }

  guardarUsuario(form: NgForm) {
    if (this.guardando) return;

    if (form.invalid) {
      Object.values(form.controls).forEach((control) => control.markAsTouched());
      Swal.fire('Revisa el formulario', 'Completa todos los campos obligatorios.', 'warning');
      return;
    }

    this.guardando = true;

    const payload: NuevoUsuarioPayload = {
      ...this.formData,
      nombre: this.formData.nombre.trim(),
      usuario: this.formData.usuario.trim(),
      numempleado: String(this.formData.numempleado).trim(),
      clave_area: this.formData.clave_area.trim(),
      id_tipo_usuario: Number(this.formData.id_tipo_usuario),
      id_departamento: Number(this.formData.id_departamento),
      esactivo: Boolean(this.formData.esactivo),
    };

    this.usuariosService.crearUsuario(payload).subscribe({
      next: (res) => {
        this.guardando = false;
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