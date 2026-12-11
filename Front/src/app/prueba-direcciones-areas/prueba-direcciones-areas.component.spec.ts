import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PruebaDireccionesAreasComponent } from './prueba-direcciones-areas.component';

describe('PruebaDireccionesAreasComponent', () => {
  let component: PruebaDireccionesAreasComponent;
  let fixture: ComponentFixture<PruebaDireccionesAreasComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ PruebaDireccionesAreasComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(PruebaDireccionesAreasComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
