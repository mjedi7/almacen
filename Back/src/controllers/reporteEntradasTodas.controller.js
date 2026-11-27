const { Pool } = require('pg');
const { generarPDF } = require('../services/pdfGenerator');

const pool = new Pool({
  host: process.env.HOST_BD,
  user: process.env.USER_BD,
  password: process.env.PASSWORD_BD,
  database: process.env.DATABASE_BD,
  port: Number(process.env.PORT_BD || 5432)
});

const formatearFechaCorta = (fecha) => {
  if (!fecha) return '';

  const str = String(fecha).trim();
  const matchIso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (matchIso) {
    const [, anio, mes, dia] = matchIso;
    return `${dia}/${mes}/${anio.slice(-2)}`;
  }

  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return '';

  const dia = String(d.getUTCDate()).padStart(2, '0');
  const mes = String(d.getUTCMonth() + 1).padStart(2, '0');
  const anio = String(d.getUTCFullYear()).slice(-2);
  return `${dia}/${mes}/${anio}`;
};

const formatearMoneda = (valor) => {
  return Number(valor || 0).toLocaleString('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
};

const validarFechas = (fechaIni, fechaFin, fechaReporte) => {
  if (!fechaIni || !fechaFin || !fechaReporte) {
    return 'Las fechas inicial, final y de reporte son obligatorias';
  }
  const formatoFecha = /^\d{4}-\d{2}-\d{2}$/;
  if (!formatoFecha.test(fechaIni) || !formatoFecha.test(fechaFin) || !formatoFecha.test(fechaReporte)) {
    return 'Las fechas deben tener el formato YYYY-MM-DD';
  }
  if (fechaIni > fechaFin) {
    return 'La fecha inicial no puede ser posterior a la fecha final';
  }
  return null;
};

/**
 * Genera el reporte general de todas las partidas.
 * Unifica las consultas utilizando tablas reales sin requerir vistas.
 */
const generarReporteEntradasTodas = async (req, res) => {
  try {
    const {
      fechaIni,
      fechaFin,
      fechaReporte,
      usuario
    } = req.body;

    const errorValidacion = validarFechas(fechaIni, fechaFin, fechaReporte);
    if (errorValidacion) {
      return res.status(400).json({ error: errorValidacion });
    }

    const esCompra = req.body.modo === 'compras';

    const consulta = esCompra ? `
      SELECT
        m.folio_transferencia::text AS folio_ref,
        COALESCE(ca.clave, 'S/C') AS clave_partida,
        COALESCE(cp.razon_social, 'PROVEEDOR NO IDENTIFICADO') AS nom_articulo,
        m.fecha AS fecha_movimiento,
        COALESCE(c.precio_unitario, 0) AS costo_unitario,
        COALESCE(m.existencia_final, m.existencia_inicial, m.num_articulos_solicitados, 0) AS existencia,
        (COALESCE(m.existencia_final, m.existencia_inicial, m.num_articulos_solicitados, 0) * COALESCE(c.precio_unitario, 0)) AS total
      FROM movimientosdg m
      LEFT JOIN costos c ON c.id = m.id_costos
      LEFT JOIN cat_proveedores cp ON cp.id = c.id_proveedor
      LEFT JOIN cat_articulos ca ON ca.id = COALESCE(m.id_articulo, c.id_articulo)
      WHERE m.fecha::date >= $1::date
        AND m.fecha::date <= $2::date
      ORDER BY m.fecha ASC, m.folio_transferencia::text ASC
    ` : `
      SELECT
        m.folio_transferencia::text AS folio_ref,
        COALESCE(ca.clave, 'S/C') AS clave_partida,
        COALESCE(m.nom_articulo, ca.descripcion, 'ARTICULO SIN DESCRIPCION') AS nom_articulo,
        m.fecha AS fecha_movimiento,
        COALESCE(c.precio_unitario, 0) AS costo_unitario,
        COALESCE(m.existencia_final, m.existencia_inicial, m.num_articulos_solicitados, 0) AS existencia,
        (COALESCE(m.existencia_final, m.existencia_inicial, m.num_articulos_solicitados, 0) * COALESCE(c.precio_unitario, 0)) AS total
      FROM movimientosdg m
      LEFT JOIN costos c ON c.id = m.id_costos
      LEFT JOIN cat_articulos ca ON ca.id = COALESCE(m.id_articulo, c.id_articulo)
      WHERE m.fecha::date >= $1::date
        AND m.fecha::date <= $2::date
      ORDER BY m.fecha ASC, ca.clave ASC
    `;

    const resultado = await pool.query(consulta, [
      fechaIni,
      fechaFin
    ]);

    const comprasRes = await pool.query(`
      SELECT
        folio_interno,
        folio_compra::text AS folio_compra,
        folio_comprobacion
      FROM compras
      WHERE folio_interno IS NOT NULL
      ORDER BY folio_interno ASC, id ASC
    `);

    const foliosUsados = new Set();
    const colaPorFolioCompra = new Map();
    const colaGeneral = [];
    let maxFolioConocido = 0;

    for (const row of comprasRes.rows) {
      const fInt = Number(row.folio_interno);
      if (Number.isFinite(fInt) && fInt > maxFolioConocido) {
        maxFolioConocido = fInt;
      }
      const item = {
        folioInterno: String(row.folio_interno),
        folioComprobacion: row.folio_comprobacion || ''
      };
      colaGeneral.push(item);
      if (row.folio_compra) {
        if (!colaPorFolioCompra.has(row.folio_compra)) {
          colaPorFolioCompra.set(row.folio_compra, []);
        }
        colaPorFolioCompra.get(row.folio_compra).push(item);
      }
    }

    let siguienteFolioLibre = maxFolioConocido + 1;

    const asignarFolioUnico = (folioRef) => {
      if (folioRef && colaPorFolioCompra.has(folioRef)) {
        const lista = colaPorFolioCompra.get(folioRef);
        while (lista.length > 0) {
          const candidato = lista.shift();
          if (!foliosUsados.has(candidato.folioInterno)) {
            foliosUsados.add(candidato.folioInterno);
            return candidato;
          }
        }
      }

      while (colaGeneral.length > 0) {
        const candidato = colaGeneral.shift();
        if (!foliosUsados.has(candidato.folioInterno)) {
          foliosUsados.add(candidato.folioInterno);
          return candidato;
        }
      }

      while (foliosUsados.has(String(siguienteFolioLibre))) {
        siguienteFolioLibre += 1;
      }
      const nuevoFolio = String(siguienteFolioLibre);
      siguienteFolioLibre += 1;
      foliosUsados.add(nuevoFolio);
      return {
        folioInterno: nuevoFolio,
        folioComprobacion: ''
      };
    };

    const acumulados = resultado.rows.reduce(
  (totales, registro) => {
    const subtotalSinIva = Number(registro.importe || registro.total || 0);
    const ivaMonto = subtotalSinIva * 0.16;
    const totalConIva = subtotalSinIva + ivaMonto;

    totales.subtotal += subtotalSinIva;
    totales.iva += ivaMonto;
    totales.total += totalConIva;
    return totales;
  },
  {
    subtotal: 0,
    iva: 0,
    total: 0
  }
);

    const registros = resultado.rows.map((registro) => {
      const asignado = asignarFolioUnico(registro.folio_ref);
      const montoSinIva = Number(registro.total || 0);
      return {
        folioInterno: asignado.folioInterno,
        folioComprobacion: asignado.folioComprobacion,
        clave: asignado.folioInterno,
        clavePartida: registro.clave_partida || 'S/C',
        articulo: registro.nom_articulo || 'ARTICULO SIN DESCRIPCION',
        fecha: formatearFechaCorta(registro.fecha_movimiento),
        costo: formatearMoneda(registro.costo_unitario || 0).replace('$', '').trim(),
        existencia: registro.existencia || 0,
        costoTotal: formatearMoneda(montoSinIva).replace('$', '').trim()
      };
    });

    const fechaReporteFormateada = formatearFechaCorta(fechaReporte);

    const datosPlantilla = {
      usuario: usuario || 'ADMINISTRADOR',
      nombreUsuario: usuario || 'ADMINISTRADOR',
      titulo: esCompra ? 'RESUMEN DE COMPRAS' : 'RESUMEN DE ENTRADAS',
      subtitulo: 'Todas las partidas',
      documentos: 'Todos',
      proveedores: 'Todos',
      filtroPartidas: 'Todas',
      filtroProductos: 'Todos',
      filtroProveedores: 'Todos',
      fechaInicio: formatearFechaCorta(fechaIni),
      fechaFin: formatearFechaCorta(fechaFin),
      fechaReporte: fechaReporteFormateada,
      fechaImpresion: fechaReporteFormateada,
      registros,
      hayRegistros: registros.length > 0,
      totalRegistros: registros.length,
      totales: {
        subtotal: formatearMoneda(acumulados.subtotal),
        iva: formatearMoneda(acumulados.iva),
        total: formatearMoneda(acumulados.total)
      }
    };

    const pdfBuffer = await generarPDF(
      'reporteEntradasTodas.html',
      datosPlantilla,
      {
        tipoDiseno: 'con-pie',
        estamparCenefa: true
      }
    );

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="reporte_compras_todas.pdf"',
      'Content-Length': pdfBuffer.length
    });

    return res.send(pdfBuffer);
  } catch (error) {
    console.error('Error al generar el reporte de compras de todas las partidas:', error);
    return res.status(500).json({
      error: 'No se pudo generar el reporte de compras de todas las partidas'
    });
  }
};

module.exports = {
  generarReporteEntradasTodas
};