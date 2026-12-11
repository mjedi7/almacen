import { Component, OnInit, HostListener } from '@angular/core';
import { Router } from '@angular/router';
import { SidebarService } from 'src/app/services/sidebar.service'; // Revisa que la ruta apunte bien a tu archivo del service
import { ThemeService } from 'src/app/services/theme.service';

@Component({
  selector: 'app-header',
  templateUrl: './header.component.html',
  styles: [`
    .letras {
      display: inline-block;
      vertical-align: middle;
      max-width: 100px;
      opacity: 1;
      transform: scale(1);
      transition: max-width 0.3s cubic-bezier(0.4, 0, 0.2, 1),
                  opacity 0.25s ease-in-out,
                  transform 0.3s ease !important;
    }

    .letras-ocultas {
      max-width: 0 !important;
      opacity: 0 !important;
      transform: scale(0.7) !important;
      margin: 0 !important;
      padding: 0 !important;
    }

    .ti-menu {
      display: inline-block;
      cursor: pointer;
      transition: transform 0.3s ease;
    }

    .menu-rotado {
      transform: rotate(90deg);
    }

    .theme-toggle {
  color: #083504;
  text-decoration: none;
  font-size: 14px;
  display: flex;
  align-items: center;
  transition: color 0.2s ease;
}

.theme-toggle:hover,
.theme-toggle:focus {
  color: #9C0031;
  text-decoration: none;
}

.theme-toggle i {
  font-size: 18px;
}

.theme-dropdown-item {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 8px 15px;
  border: none;
  background: transparent;
  text-align: left;
  color: #555555;
  cursor: pointer;
  font-family: inherit;
  font-size: inherit;
  line-height: 1.4;
}

.theme-dropdown-item:hover {
  background-color: #f5f5f5;
  color: #9C0031;
}

.theme-icon {
  width: 20px;
  height: 20px;
  object-fit: contain;
  margin-right: 0;
  flex-shrink: 0;
}

/* Uniformar el espacio de las opciones del perfil */
.dropdown-user > li > a {
  display: flex;
  align-items: center;
  padding: 8px 15px;
}

/* Separadores más discretos */
.dropdown-user .divider {
  margin: 5px 0;
}
  `]
})
export class HeaderComponent implements OnInit {
  datos: any;
  plantel: string;
  Nombre: string;
  Correo: string;

  // AQUÍ: Debe llevar 'public sidebarService: SidebarService' para que el HTML lo reconozca
  constructor(
  private router: Router,
  public sidebarService: SidebarService,
  public themeService: ThemeService
) {
    this.datos = JSON.parse(localStorage.getItem('datos')!);
    this.plantel = this.datos?.nombreArea || '';
    this.Nombre = this.datos?.nombre || '';
    this.Correo = this.datos?.correo || this.datos?.correop || '';
  }

  ngOnInit(): void {
    this.checkScreenSize();
  }

  @HostListener('window:resize', ['$event'])
  onResize(): void {
    this.checkScreenSize();
  }

 checkScreenSize(): void {
    const width = window.innerWidth;
    // Solo si es pantalla de celular (< 768px) lo mandamos a mini/cerrado
    if (width < 768) {
      this.sidebarService.setMini(true);
    } else {
      this.sidebarService.setMini(false);
    }
  }

  toggleSidebar(event?: MouseEvent): void {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    console.log('¡CLIC DETECTADO EN TOGGLE!');
    this.sidebarService.toggle();
  }
}