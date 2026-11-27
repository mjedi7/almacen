const { Pool } = require('pg');
const { generarPDF } = require('../services/pdfGenerator');

const pool = new Pool({
  host: process.env.HOST_BD,
  user: process.env.USER_BD,
  password: process.env.PASSWORD_BD,
  database: process.env.DATABASE_BD,
  port: process.env.PORT_BD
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

  if (
    !formatoFecha.test(fechaIni) ||
    !formatoFecha.test(fechaFin) ||
    !formatoFecha.test(fechaReporte)
  ) {
    return 'Las fechas deben tener el formato YYYY-MM-DD';
  }

  if (fechaIni > fechaFin) {
    return 'La fecha inicial no puede ser posterior a la fecha final';
  }

  return null;
};

/**
 * Genera el reporte de entradas de una partida determinada.
 *
 * Ruta:
 * POST /reporte_de_compras_x_partida
 */
const generarReporteEntradasPartida = async (req, res) => {
  try {
    const {
      fechaIni,
      fechaFin,
      fechaReporte,
      partida,
      usuario
    } = req.body;

    const errorValidacion = validarFechas(
      fechaIni,
      fechaFin,
      fechaReporte
    );

    if (errorValidacion) {
      return res.status(400).json({
        error: errorValidacion
      });
    }

    const idPartida = Number(partida);

    if (!Number.isInteger(idPartida) || idPartida <= 0) {
      return res.status(400).json({
        error: 'La partida seleccionada no es válida'
      });
    }

    const esCompra = req.body.modo === 'compras';

    const consulta = esCompra ? `
      SELECT
        m.folio_transferencia::text AS folio_ref,
        c.id_proveedor,
        COALESCE(cp.razon_social, 'PROVEEDOR NO IDENTIFICADO') AS razon_social,
        m.fecha AS fecha_compra,
        (COALESCE(m.num_articulos_solicitados, 0) * COALESCE(c.precio_unitario, 0)) AS importe,
        ca.id_partidas AS id_partida
      FROM movimientosdg m
      LEFT JOIN costos c ON c.id = m.id_costos
      LEFT JOIN cat_proveedores cp ON cp.id = c.id_proveedor
      LEFT JOIN cat_articulos ca ON ca.id = COALESCE(m.id_articulo, c.id_articulo)
      WHERE m.fecha::date >= $1::date
        AND m.fecha::date <= $2::date
        AND ca.id_partidas::text = $3::text
      ORDER BY m.fecha ASC, m.folio_transferencia::text ASC
    ` : `
      SELECT
        m.folio_transferencia::text AS folio_ref,
        NULL AS id_proveedor,
        COALESCE(m.nom_articulo, ca.descripcion, 'ARTICULO SIN DESCRIPCION') AS razon_social,
        m.fecha AS fecha_compra,
        (COALESCE(m.num_articulos_solicitados, 0) * COALESCE(c.precio_unitario, 0)) AS importe,
        ca.id_partidas AS id_partida
      FROM movimientosdg m
      LEFT JOIN costos c ON c.id = m.id_costos
      LEFT JOIN cat_proveedores cp ON cp.id = c.id_proveedor
      LEFT JOIN cat_articulos ca ON ca.id = COALESCE(m.id_articulo, c.id_articulo)
      WHERE m.fecha::date >= $1::date
        AND m.fecha::date <= $2::date
        AND ca.id_partidas::text = $3::text
      ORDER BY m.fecha ASC, m.folio_transferencia::text ASC
    `;

    const resultado = await pool.query(consulta, [
      fechaIni,
      fechaFin,
      idPartida
    ]);

    // Traemos los folios internos y de comprobación de compras ordenados por folio_interno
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
      // 1. Intentar tomar el siguiente folio_interno sin usar que coincida con folio_ref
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

      // 2. Si ya se agotaron o no coincidieron, tomar el siguiente folio_interno disponible sin repetir
      while (colaGeneral.length > 0) {
        const candidato = colaGeneral.shift();
        if (!foliosUsados.has(candidato.folioInterno)) {
          foliosUsados.add(candidato.folioInterno);
          return candidato;
        }
      }

      // 3. Si faltan folios, asignar uno nuevo consecutivo sin repetir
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

    const consultaPartida = `
      SELECT
        clave,
        descripcion
      FROM cat_partidas
      WHERE id = $1
      LIMIT 1
    `;

    const resultadoPartida = await pool.query(
      consultaPartida,
      [idPartida]
    );

    const datosPartida = resultadoPartida.rows[0] || {};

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
      const importeSinIva = Number(registro.importe || 0);
      const asignado = asignarFolioUnico(registro.folio_ref);
      return {
        folioInterno: asignado.folioInterno,
        folioComprobacion: asignado.folioComprobacion,
        proveedor: registro.razon_social,
        fechaCompra: formatearFechaCorta(registro.fecha_compra),
        importe: formatearMoneda(importeSinIva),
        total: formatearMoneda(importeSinIva)
      };
    });

    const clavePartida =
      datosPartida.clave || idPartida.toString();

    const descripcionPartida =
      datosPartida.descripcion || 'Sin descripción';

    const datosPlantilla = {
      usuario: usuario || 'USUARIO NO IDENTIFICADO',
      titulo: 'RESUMEN DE COMPRAS',
      tipoReporte: 'Por partida',
      partida: {
        id: idPartida,
        clave: clavePartida,
        descripcion: descripcionPartida
      },
      fechaInicio: formatearFechaCorta(fechaIni),
      fechaFin: formatearFechaCorta(fechaFin),
      fechaReporte: formatearFechaCorta(fechaReporte),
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
      'reporteEntradasPartida.html',
      datosPlantilla
    );

    const nombreArchivo =
      `reporte_entradas_partida_${clavePartida}_${fechaReporte}.pdf`;

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition':
        `inline; filename="${nombreArchivo}"`,
      'Content-Length': pdfBuffer.length
    });

    return res.send(pdfBuffer);
  } catch (error) {
    console.error(
      'Error al generar el reporte de entradas por partida:',
      error
    );

    return res.status(500).json({
      error:
        'No se pudo generar el reporte de entradas por partida'
    });
  }
};

module.exports = {
  generarReporteEntradasPartida
};