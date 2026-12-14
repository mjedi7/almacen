const { Pool } = require('pg');
const { generarPDF } = require('../services/pdfGenerator');

const pool = new Pool({
  host: process.env.HOST_BD,
  user: process.env.USER_BD,
  password: process.env.PASSWORD_BD,
  database: process.env.DATABASE_BD,
  port: process.env.PORT_BD
});

const formatearEntero = (valor) => {
  return Math.round(Number(valor || 0)).toLocaleString('es-MX', {
    maximumFractionDigits: 0
  });
};

// Formatea fecha a DD/MM/AA (6 dígitos) sin desfase de zona horaria
const formatearFecha6 = (fecha) => {
  if (!fecha) return '';
  if (typeof fecha === 'string') {
    const limpia = fecha.trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(limpia)) {
      const [yyyy, mm, dd] = limpia.split('-');
      return `${dd}/${mm}/${yyyy.slice(-2)}`;
    }
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(limpia)) {
      const [dd, mm, yyyy] = limpia.split('/');
      return `${dd}/${mm}/${yyyy.slice(-2)}`;
    }
  }
  const d = new Date(fecha);
  if (isNaN(d.getTime())) return String(fecha);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const aa = String(d.getUTCFullYear()).slice(-2);
  return `${dd}/${mm}/${aa}`;
};

// REPORTE: KÁRDEX (Directo a tablas base, sin vistas)
const reporteKardex = async (req, res) => {
  try {
    const clavePartidaRaw = (req.params.clavePartida || req.query.clavePartida || req.params.idPartida || req.query.idPartida || '').toString().trim();
    const idParamRaw = (req.params.idCostos || req.query.idCostos || req.params.idArticulo || req.query.idArticulo || '').toString().trim();
    const idParamInt = parseInt(idParamRaw, 10) || 0;
    const partidaInt = parseInt(clavePartidaRaw, 10) || 0;

    // Extracción dinámica del usuario que genera el reporte
    const usuarioSesion =
      req.query?.usuario ||
      req.body?.usuario ||
      req.user?.nombre ||
      req.user?.nombre_usuario ||
      req.user?.usuario ||
      'ADMINISTRADOR';

    const params = [clavePartidaRaw, idParamInt, idParamRaw, partidaInt];

    // 1. Obtener artículo base y precio unitario objetivo (si idParamInt corresponde a costos.id, toma ese costo exacto)
    const queryEncabezado = `
      SELECT 
        par.clave AS clave_partida,
        art.id AS id_articulo,
        art.clave AS clave_articulo,
        COALESCE(um.nombre_medida, art.unidad_medida, 'N/A') AS unidad_medida,
        art.descripcion AS nom_articulo,
        COALESCE(
          (SELECT co.precio_unitario FROM costos co WHERE co.id = $2 AND co.id_articulo = art.id LIMIT 1),
          (SELECT co.precio_unitario FROM costos co WHERE co.id_articulo = art.id ORDER BY co.id DESC LIMIT 1),
          0
        ) AS precio_objetivo
      FROM cat_articulos art
        INNER JOIN cat_partidas par ON par.id = art.id_partidas
        LEFT JOIN unidad_medida um ON um.id = art.unidad_medida_id
      WHERE (par.clave = $1 OR par.id = $4 OR $1 = '' OR $1 = ':idPartida?')
        AND (
          art.id = $2 
          OR art.clave = $3
          OR art.id IN (SELECT id_articulo FROM costos WHERE id = $2)
        )
      LIMIT 1
    `;

    const resEncabezado = await pool.query(queryEncabezado, params);
    if (!resEncabezado.rowCount) {
      return res.status(404).json({ error: 'Artículo no encontrado.' });
    }

    const headerData = resEncabezado.rows[0];
    const precioObjetivo = Number(headerData.precio_objetivo || 0);

    // 2. Consultar Entradas (compras con el mismo artículo y mismo precio unitario)
    const queryEntradas = `
      SELECT 
        c.id,
        COALESCE(c.folio_interno::text, '-') AS folio_interno,
        'Compra' AS tipo,
        c.fecha_compra::DATE AS fecha,
        EXTRACT(YEAR FROM c.fecha_compra::DATE)::text AS anio_compra,
        COALESCE(c.total_articulos, 0) AS cantidad,
        co.precio_unitario
      FROM compras c
      INNER JOIN costos co ON co.id = c.id_costo
      WHERE co.id_articulo = $1
        AND c.esactivo IS TRUE
        AND ROUND(co.precio_unitario::numeric, 4) = ROUND($2::numeric, 4)
      ORDER BY c.fecha_compra::DATE ASC, c.id ASC
    `;

    // 3. Consultar Salidas registradas (transferencias en movimientosdg con ese mismo artículo y precio unitario)
    const queryDetalle = `
      SELECT 
        mdg.folio_transferencia AS "folio",
        COALESCE(ct.descripcion, 'OFICINAS CENTRALES') AS "plantel_destino",
        COALESCE(mdg.existencia_inicial, 0) AS existencia_inicial,
        COALESCE(mdg.num_articulos_solicitados, 0) AS "ventas_acumuladas",
        COALESCE(cos.precio_unitario, 0) AS "costo_unitario",
        COALESCE(mdg.existencia_final, 0) AS "existencia",
        mdg.fecha::DATE AS "fecha"
      FROM movimientosdg mdg
        INNER JOIN costos cos ON cos.id = mdg.id_costos
        LEFT JOIN centro_trabajo ct ON ct.id = mdg.id_centrotrabajo_transfiere
      WHERE cos.id_articulo = $1
        AND ROUND(cos.precio_unitario::numeric, 4) = ROUND($2::numeric, 4)
      ORDER BY mdg.fecha::DATE ASC, mdg.id ASC
    `;

    const [resEntradas, resDetalle] = await Promise.all([
      pool.query(queryEntradas, [headerData.id_articulo, precioObjetivo]),
      pool.query(queryDetalle, [headerData.id_articulo, precioObjetivo])
    ]);

    const entradasDb = resEntradas.rows;
    const movimientosDb = resDetalle.rows;

    // Totales sin duplicar
    const totalEntradas = entradasDb.reduce((acc, curr) => acc + Number(curr.cantidad || 0), 0);
    const totalSalidas = movimientosDb.reduce((acc, curr) => acc + Number(curr.ventas_acumuladas || 0), 0);

    // Última compra y año de compra para la clave del artículo (tomados de la compra más reciente del grupo)
    const ultimaEntradaRow = entradasDb.length > 0 ? entradasDb[entradasDb.length - 1] : null;
    const fechaUltCompraTexto = ultimaEntradaRow && ultimaEntradaRow.fecha
      ? formatearFecha6(ultimaEntradaRow.fecha)
      : 'Sin compras';
    const anioCompraClave = (ultimaEntradaRow && ultimaEntradaRow.anio_compra) || '2026';

    // Costo unitario del grupo
    const costoPromedio = precioObjetivo > 0
      ? precioObjetivo
      : (movimientosDb.length > 0 ? Number(movimientosDb[0].costo_unitario || 0) : 0);

    const movimientosFormateados = movimientosDb.map(mov => {
      const existIni = Number(mov.existencia_inicial || 0);
      const ventas = Number(mov.ventas_acumuladas || 0);
      const costoUni = Number(mov.costo_unitario || 0);
      const importeTotal = ventas * costoUni;
      const existFin = Number(mov.existencia || 0);

      return {
        folio: mov.folio || '-',
        plantel_destino: mov.plantel_destino || 'OFICINAS CENTRALES',
        existencia_inicial: formatearEntero(existIni),
        ventas_acumuladas: formatearEntero(ventas),
        importe_total: importeTotal.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        existencia: formatearEntero(existFin),
        fecha: formatearFecha6(mov.fecha)
      };
    });

    const templateData = {
      usuario: usuarioSesion,
      header: {
        nom_articulo: headerData.nom_articulo || 'Sin descripción',
        clave_completa: `${headerData.clave_partida || clavePartidaRaw}-${anioCompraClave}-${headerData.clave_articulo || idParamRaw}`,
        fecha_ult_compra: fechaUltCompraTexto,
        unidad_medida: headerData.unidad_medida || 'N/A',
        costo_promedio: costoPromedio.toFixed(4)
      },
      entradas: entradasDb.map(e => ({
        folio: e.folio_interno,
        tipo: e.tipo,
        fecha: formatearFecha6(e.fecha),
        cantidad: formatearEntero(e.cantidad),
        costo: Number(e.precio_unitario).toFixed(4),
        importe: (Number(e.cantidad) * Number(e.precio_unitario)).toFixed(2)
      })),
      movimientos: movimientosFormateados,
      totales: {
        entradas: formatearEntero(totalEntradas),
        salidas: formatearEntero(totalSalidas)
      }
    };

    const pdfBuffer = await generarPDF('reporteKardex.html', templateData, {
      tipoDiseno: 'con-pie',
      estamparCenefa: true
    });

    const nombreArticuloLimpio = (headerData.nom_articulo || 'articulo')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]/g, '_')
      .replace(/_+/g, '_');

    const nombreArchivo = `Reporte_kardex_partida_${clavePartidaRaw}_${nombreArticuloLimpio}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${nombreArchivo}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.send(pdfBuffer);
  } catch (error) {
    console.error('Error al generar PDF de Kárdex:', error);
    return res.status(500).json({ error: 'Error al consultar la base de datos o generar el documento de Kárdex: ' + error.message });
  }
};

module.exports = { reporteKardex };