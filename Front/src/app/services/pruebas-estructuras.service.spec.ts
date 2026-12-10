import { TestBed } from '@angular/core/testing';

import { PruebasEstructurasService } from './pruebas-estructuras.service';

describe('PruebasEstructurasService', () => {
  let service: PruebasEstructurasService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(PruebasEstructurasService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
