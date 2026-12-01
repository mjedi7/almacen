const { Pool } = require('pg');
const { generarPDF } = require('../services/pdfGenerator');

const pool = new Pool({
  host: process.env.HOST_BD,
  user: process.env.USER_BD,
  password: process.env.PASSWORD_BD,
  database: process.env.DATABASE_BD,
  port: process.env.PORT_BD
});

const capitalizar = (str) => {
  if (!str) return '';
  const s = str.toString().trim().toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const generarReporteSalidasXPartida = async (req, res) => {
  try {
    const { partida, fecha_inicio, fecha_fin, usuario } = req.body;

    const params = [fecha_inicio, fecha_fin];
    let condicionPartida = '';

    if (partida && partida !== '0') {
      params.push(partida.toString().trim());
      condicionPartida = `AND par.clave = $${params.length}`;
    }

    const query = `
      SELECT 
        par.clave AS "partida_clave",
        par.descripcion AS "partida_desc",
        ct.descripcion AS "centro_trabajo",
        ct.codigo AS "centro_codigo",
        pro.razon_social AS "proveedor",
        COALESCE(
          STRING_AGG(DISTINCT mdg.folio_transferencia::TEXT, ', ' ORDER BY mdg.folio_transferencia::TEXT),
          '-'
        ) AS "folio_transferencia",
        COALESCE(
          NULLIF(STRING_AGG(DISTINCT comp_info.folios_mes, ', '), ''),
          '-'
        ) AS "folio_interno",
        SUM(mdg.num_articulos_solicitados * cos.precio_unitario) AS "total_movimiento"
      FROM movimientosdg mdg
        INNER JOIN centro_trabajo ct ON mdg.id_centrotrabajo_transfiere = ct.id
        INNER JOIN costos cos ON cos.id = mdg.id_costos
        INNER JOIN cat_proveedores pro ON pro.id = cos.id_proveedor
        INNER JOIN cat_articulos art ON art.id = cos.id_articulo
        INNER JOIN cat_partidas par ON par.id = art.id_partidas
        LEFT JOIN LATERAL (
          SELECT STRING_AGG(
            DISTINCT (
              c.folio_interno::TEXT || 
              CASE 
                WHEN c.fecha_compra IS NOT NULL THEN 
                  ' (' || CASE EXTRACT(MONTH FROM c.fecha_compra::DATE)
                    WHEN 1 THEN 'Enero'
                    WHEN 2 THEN 'Febrero'
                    WHEN 3 THEN 'Marzo'
                    WHEN 4 THEN 'Abril'
                    WHEN 5 THEN 'Mayo'
                    WHEN 6 THEN 'Junio'
                    WHEN 7 THEN 'Julio'
                    WHEN 8 THEN 'Agosto'
                    WHEN 9 THEN 'Septiembre'
                    WHEN 10 THEN 'Octubre'
                    WHEN 11 THEN 'Noviembre'
                    WHEN 12 THEN 'Diciembre'
                  END || ')'
                ELSE ''
              END
            ),
            ', '
          ) AS folios_mes
          FROM compras c
          WHERE c.id_costo = cos.id
        ) comp_info ON TRUE
      WHERE mdg.fecha::DATE >= TO_DATE($1, 'DD/MM/YYYY')
        AND mdg.fecha::DATE <= TO_DATE($2, 'DD/MM/YYYY')
        ${condicionPartida}
      GROUP BY 
        par.clave, par.descripcion, ct.descripcion, ct.codigo, pro.razon_social
      ORDER BY par.clave ASC, ct.codigo ASC, pro.razon_social ASC
    `;

    const { rows } = await pool.query(query, params);

    let subtotalGeneral = 0;
    const gruposMap = new Map();

    for (const item of rows) {
      const monto = Number(item.total_movimiento || 0);
      subtotalGeneral += monto;

      const claveP = item.partida_clave;
      if (!gruposMap.has(claveP)) {
        gruposMap.set(claveP, {
          clave: claveP,
          descripcion: item.partida_desc,
          subtotal: 0,
          movimientos: []
        });
      }

      const grupo = gruposMap.get(claveP);
      grupo.subtotal += monto;

      grupo.movimientos.push({
        centro_trabajo: item.centro_trabajo,
        proveedor: capitalizar(item.proveedor),
        folio_transferencia: item.folio_transferencia,
        folio_interno: item.folio_interno,
        monto: monto.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      });
    }

    const formatoMoneda = (valor) =>
      valor.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const gruposPartidas = Array.from(gruposMap.values()).map(g => {
      const ivaGrupo = g.subtotal * 0.16;
      const totalGrupo = g.subtotal + ivaGrupo;

      return {
        ...g,
        subtotalTexto: formatoMoneda(g.subtotal),
        ivaTexto: formatoMoneda(ivaGrupo),
        totalTexto: formatoMoneda(totalGrupo)
      };
    });

    const ivaGeneral = subtotalGeneral * 0.16;
    const granTotalConIva = subtotalGeneral + ivaGeneral;

    const hoy = new Date();
    const dd = String(hoy.getDate()).padStart(2, '0');
    const mm = String(hoy.getMonth() + 1).padStart(2, '0');
    const yyyy = hoy.getFullYear();

    const usuarioSesion = (
      usuario ||
      req.query?.usuario ||
      req.user?.nombre ||
      req.user?.usuario ||
      ''
    ).toString().trim() || 'ADMINISTRADOR';

    const templateData = {
      tituloAlmacen: 'Almacén General',
      periodo: `Del ${fecha_inicio} al ${fecha_fin}`,
      gruposPartidas,
      totalRegistrosImpresos: rows.length.toLocaleString('es-MX'),
      subtotalGeneral: formatoMoneda(subtotalGeneral),
      ivaGeneral: formatoMoneda(ivaGeneral),
      granTotal: formatoMoneda(granTotalConIva),
      usuario: usuarioSesion,
      fechaImpresion: `${dd}/${mm}/${yyyy}`
    };

    const pdfBuffer = await generarPDF('reporteSalidasPartida.html', templateData, {
      tipoDiseno: 'con-pie',
      estamparCenefa: true,
      landscape: false
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);

  } catch (error) {
    console.error('>>> ERROR DETALLADO EN SALIDAS:', error.stack || error);
    res.status(500).json({ error: 'Error al generar reporte de salidas', detalle: error.message });
  }
};

module.exports = { generarReporteSalidasXPartida };