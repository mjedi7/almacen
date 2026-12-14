const { Pool } = require('pg');
const { generarPDF } = require('../services/pdfGenerator');

const pool = new Pool({
  host: process.env.HOST_BD,
  user: process.env.USER_BD,
  password: process.env.PASSWORD_BD,
  database: process.env.DATABASE_BD,
  port: process.env.PORT_BD
});

// Convierte 'YYYY-MM-DD' o Date a 'DD/MM/AA' (6 dígitos)
const formatearFecha = (fecha) => {
  if (!fecha) return '';

  if (typeof fecha === 'string') {
    const soloFecha = fecha.trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(soloFecha)) {
      const [anio, mes, dia] = soloFecha.split('-');
      return `${dia}/${mes}/${anio.slice(-2)}`;
    }
  }

  const d = new Date(fecha);
  if (isNaN(d.getTime())) return String(fecha);

  const dia = String(d.getUTCDate()).padStart(2, '0');
  const mes = String(d.getUTCMonth() + 1).padStart(2, '0');
  const anioCorto = String(d.getUTCFullYear()).slice(-2);
  return `${dia}/${mes}/${anioCorto}`;
};

const formatearMoneda = (valor) => {
  return Number(valor || 0).toLocaleString('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
};

const formatearExistencias = (valor) => {
  return Number(valor || 0).toLocaleString('es-MX', {
    minimumFractionDigits: 0,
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

const generarReporteEntradasProveedor = async (req, res) => {
  try {
    const { fechaIni, fechaFin, fechaReporte, idproveedor, usuario } = req.body;

    const errorValidacion = validarFechas(fechaIni, fechaFin, fechaReporte);
    if (errorValidacion) {
      return res.status(400).json({ error: errorValidacion });
    }

    const idProveedor = Number(idproveedor);
    if (!Number.isInteger(idProveedor) || idProveedor <= 0) {
      return res.status(400).json({ error: 'El proveedor seleccionado no es válido' });
    }

    
    // Este reporte reemplaza los modos Entradas/Compras: solo es de compras,
    // por lo que se ignora req.body.modo.

    const consulta = `
      WITH compras_periodo AS (
        SELECT
          comp.id AS compra_id,
          comp.fecha_compra,
          c.id AS costo_id,
          c.precio_unitario,
          COALESCE(ca.descripcion, 'SIN DESCRIPCIÓN') AS descripcion_articulo,
          ca.clave AS clave_articulo,
          partida.clave AS clave_partida
        FROM compras comp
        JOIN costos c ON c.id = comp.id_costo
        JOIN cat_articulos ca ON ca.id = c.id_articulo
        JOIN cat_partidas partida ON partida.id = ca.id_partidas
        WHERE comp.fecha_compra >= $1::date
          AND comp.fecha_compra <= $2::date
          AND c.id_proveedor = $3
      ),
      ultima_compra AS (
        -- Una fila por clave de articulo: clave_partida + clave_articulo.
        -- Otra clave es otro articulo, aunque la clave_articulo se repita
        -- en otra partida (ej. 21101-2026-010 y 21401-2026-010).
        SELECT DISTINCT ON (clave_partida, clave_articulo)
          clave_partida,
          clave_articulo,
          descripcion_articulo,
          fecha_compra AS fecha_ultima_compra,
          precio_unitario
        FROM compras_periodo
        ORDER BY clave_partida, clave_articulo, fecha_compra DESC, compra_id DESC
      ),
      existencias_por_clave AS (
        -- Existencias actuales de almacen.existencias, sumadas por clave
        -- para este proveedor, solo de Almacen General
        -- (id_centrotrabajo = 47), por el momento.
        SELECT
          partida.clave AS clave_partida,
          ca.clave AS clave_articulo,
          COALESCE(SUM(a.existencias), 0) AS existencias
        FROM costos c
        JOIN cat_articulos ca ON ca.id = c.id_articulo
        JOIN cat_partidas partida ON partida.id = ca.id_partidas
        LEFT JOIN almacen a ON a.id_costos = c.id AND a.id_centrotrabajo = 47
        WHERE c.id_proveedor = $3
        GROUP BY partida.clave, ca.clave
      )
      SELECT
        u.clave_partida,
        u.clave_articulo,
        EXTRACT(YEAR FROM u.fecha_ultima_compra)::int AS anio_compra,
        u.descripcion_articulo,
        u.fecha_ultima_compra,
        COALESCE(u.precio_unitario, 0) AS precio_unitario,
        COALESCE(e.existencias, 0) AS existencias,
        (COALESCE(e.existencias, 0) * COALESCE(u.precio_unitario, 0)) AS importe,
        ((COALESCE(e.existencias, 0) * COALESCE(u.precio_unitario, 0)) * 0.16) AS impuesto,
        ((COALESCE(e.existencias, 0) * COALESCE(u.precio_unitario, 0)) * 1.16) AS total
      FROM ultima_compra u
      LEFT JOIN existencias_por_clave e
        ON e.clave_partida = u.clave_partida
       AND e.clave_articulo = u.clave_articulo
      ORDER BY u.clave_partida, u.clave_articulo
    `;

    const consultaProveedor = `
      SELECT
        id,
        razon_social
      FROM cat_proveedores
      WHERE id = $1
      LIMIT 1
    `;

    const [
      resultadoCompras,
      resultadoProveedor
    ] = await Promise.all([
      pool.query(consulta, [
        fechaIni,
        fechaFin,
        idProveedor
      ]),
      pool.query(consultaProveedor, [idProveedor])
    ]);

    const proveedor = resultadoProveedor.rows[0];
    if (!proveedor) {
      return res.status(404).json({ error: 'No se encontró el proveedor seleccionado' });
    }

    const acumulados = resultadoCompras.rows.reduce(
      (totales, registro) => {
        totales.importe += Number(registro.importe || 0);
        totales.impuesto += Number(registro.impuesto || 0);
        totales.total += Number(registro.total || 0);
        return totales;
      },
      { importe: 0, impuesto: 0, total: 0 }
    );

    const registros = resultadoCompras.rows.map((registro) => ({
      // Clave en formato clave_partida-anio_compra-clave_articulo,
      // ej. 21101-2026-010. La clave_articulo es texto y conserva
      // los ceros a la izquierda.
      claveArticulo: (registro.clave_partida && registro.anio_compra && registro.clave_articulo)
        ? `${registro.clave_partida}-${registro.anio_compra}-${registro.clave_articulo}`
        : '',
      articulo: registro.descripcion_articulo,
      concepto: registro.descripcion_articulo,
      descripcion: registro.descripcion_articulo,
      fechaUltimaCompra: formatearFecha(registro.fecha_ultima_compra),
      fechaCompra: formatearFecha(registro.fecha_ultima_compra),
      precioUnitario: formatearMoneda(registro.precio_unitario),
      existencias: formatearExistencias(registro.existencias),
      importe: formatearMoneda(registro.importe),
      impuesto: formatearMoneda(registro.impuesto),
      total: formatearMoneda(registro.total)
    }));

    const datosPlantilla = {
      usuario: usuario || 'USUARIO NO IDENTIFICADO',
      titulo: 'RESUMEN DE COMPRAS',
      proveedor: {
        id: proveedor.id,
        razonSocial: proveedor.razon_social
      },
      fechaInicio: formatearFecha(fechaIni),
      fechaFin: formatearFecha(fechaFin),
      fechaReporte: formatearFecha(fechaReporte),
      registros,
      hayRegistros: registros.length > 0,
      totalRegistros: registros.length,
      totales: {
        subtotal: formatearMoneda(acumulados.importe),
        iva: formatearMoneda(acumulados.impuesto),
        total: formatearMoneda(acumulados.total)
      }
    };

    const pdfBuffer = await generarPDF(
      'reporteEntradasProveedor.html',
      datosPlantilla,
      {
        tipoDiseno: 'con-pie',
        estamparCenefa: true
      }
    );

    const nombreArchivo = `reporte_compras_proveedor_${idProveedor}.pdf`;
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${nombreArchivo}"`,
      'Content-Length': pdfBuffer.length
    });

    return res.send(pdfBuffer);
  } catch (error) {
    console.error('Error al generar el reporte de compras por proveedor:', error);
    return res.status(500).json({ error: 'No se pudo generar el reporte de compras por proveedor' });
  }
};

module.exports = {
  generarReporteEntradasProveedor
};