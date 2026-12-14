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
 * Genera el reporte de entradas / compras de una partida determinada.
 * Ruta: POST /reporte_de_compras_x_partida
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

    const consulta = `
      SELECT
        COALESCE(com.folio_compra::text, com.folio_interno::text, '') AS folio_interno,
        UPPER(COALESCE(ca.descripcion, 'SIN DESCRIPCIÓN')) AS articulo,
        com.fecha_compra::date AS fecha_compra,
        COALESCE(com.folio_comprobacion, '') AS folio_comprobacion,
        (COALESCE(com.total_articulos, 0) * COALESCE(c.precio_unitario, 0)) AS importe,
        ((COALESCE(com.total_articulos, 0) * COALESCE(c.precio_unitario, 0)) * 0.16) AS impuesto,
        ((COALESCE(com.total_articulos, 0) * COALESCE(c.precio_unitario, 0)) * 1.16) AS total,
        ca.id_partidas AS id_partida
      FROM compras com
      INNER JOIN costos c ON c.id = com.id_costo
      INNER JOIN cat_articulos ca ON ca.id = c.id_articulo
      WHERE com.esactivo IS TRUE
        AND com.fecha_compra::date >= $1::date
        AND com.fecha_compra::date <= $2::date
        AND ca.id_partidas::text = $3::text
      ORDER BY com.fecha_compra::date ASC, com.id ASC
    `;

    const consultaPartida = `
      SELECT
        clave,
        descripcion
      FROM cat_partidas
      WHERE id = $1
      LIMIT 1
    `;

    const [resultado, resultadoPartida] = await Promise.all([
      pool.query(consulta, [fechaIni, fechaFin, idPartida]),
      pool.query(consultaPartida, [idPartida])
    ]);

    const datosPartida = resultadoPartida.rows[0] || {};

    const acumulados = resultado.rows.reduce(
      (totales, registro) => {
        const subtotalSinIva = Number(registro.importe || 0);
        const ivaMonto = Number(registro.impuesto || 0);
        const totalConIva = Number(registro.total || 0);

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
      const totalConIva = Number(registro.total || 0);

      return {
        folioInterno: registro.folio_interno,
        articulo: registro.articulo,
        proveedor: registro.articulo, // Se mantiene por compatibilidad si alguna vista previa lo referencia
        fechaCompra: formatearFechaCorta(registro.fecha_compra),
        importe: formatearMoneda(importeSinIva),
        folioComprobacion: registro.folio_comprobacion,
        total: formatearMoneda(totalConIva)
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