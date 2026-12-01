
import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class ThemeService {

  private darkMode = false;

  constructor() {
    const savedTheme = localStorage.getItem('sicai-theme');

    this.darkMode = savedTheme === 'dark';

    this.applyTheme();
  }

  get isDarkMode(): boolean {
    return this.darkMode;
  }

  toggleTheme(): void {
    this.darkMode = !this.darkMode;

    this.applyTheme();

    localStorage.setItem(
      'sicai-theme',
      this.darkMode ? 'dark' : 'light'
    );
  }

  private applyTheme(): void {
    document.body.classList.toggle('dark-mode', this.darkMode);
  }
}
