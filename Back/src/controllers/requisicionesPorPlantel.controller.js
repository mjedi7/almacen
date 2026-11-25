const { Pool } = require('pg');
const { generarPDF } = require('../services/pdfGenerator');

const pool = new Pool({
  host: process.env.HOST_BD,
  user: process.env.USER_BD,
  password: process.env.PASSWORD_BD,
  database: process.env.DATABASE_BD,
  port: process.env.PORT_BD
});

const generarReporteRequisicionPlantel = async (req, res) => {
  try {
    // Lee los parámetros de la URL: /formatoRequisicion/:id_centrotrabajo/:folio_solicitud
    const idPlantel = parseInt(req.params.id_centrotrabajo || req.body.id_centrotrabajo, 10) || 0;
    const folioRequisicion = parseInt(req.params.folio_solicitud || req.body.folio_solicitud, 10) || 0;
    const usuario = req.query.usuario || req.body.usuario || 'ADMINISTRADOR';

    if (!folioRequisicion || !idPlantel) {
      return res.status(400).json({
        error: 'Se requiere el id del centro de trabajo y el folio de requisición.'
      });
    }

    // 1. Obtener nombre del plantel / centro de trabajo
    const plantelRes = await pool.query(
      'SELECT descripcion FROM centro_trabajo WHERE id = $1 LIMIT 1',
      [idPlantel]
    );
    const nombrePlantel = plantelRes.rows[0]?.descripcion || `Plantel #${idPlantel}`;

    // 2. Consultar los artículos guardados en solicitud_material
    const query = `
      SELECT 
        cantidad_solicitada AS num_articulos_solicitados,
        LOWER(nom_articulo) AS nom_articulo,
        TO_CHAR(fecha_solicitud, 'DD/MM/YYYY') AS fecha_sol
      FROM solicitud_material
      WHERE folio_solicitud = $1
        AND id_centrotrabajo_solicitante = $2
        AND esactivo = true
      ORDER BY id ASC
    `;

    const { rows } = await pool.query(query, [folioRequisicion, idPlantel]);

    let totalArticulos = 0;
    const articulos = rows.map((item, index) => {
      const cantidad = Number(item.num_articulos_solicitados || 0);
      totalArticulos += cantidad;

      return {
        numero: index + 1,
        cantidad: cantidad.toLocaleString('es-MX'),
        nom_articulo: item.nom_articulo || ''
      };
    });

    const hoy = new Date();
    const dd = String(hoy.getDate()).padStart(2, '0');
    const mm = String(hoy.getMonth() + 1).padStart(2, '0');
    const yyyy = hoy.getFullYear();

    const templateData = {
      titulo: 'REQUISICIÓN DE MATERIALES POR PLANTEL',
      plantel: nombrePlantel,
      folio: folioRequisicion,
      fecha: rows[0]?.fecha_sol || `${dd}/${mm}/${yyyy}`,
      articulos,
      totalPartidas: articulos.length.toLocaleString('es-MX'),
      totalArticulos: totalArticulos.toLocaleString('es-MX'),
      usuario: usuario.toString().trim() || 'ADMINISTRADOR'
    };

    const pdfBuffer = await generarPDF('requisicionesPorPlantel.html', templateData, {
      tipoDiseno: 'con-firmas',
      estamparCenefa: true,
      landscape: false
    });

    // 3. Actualizar el consecutivo en consecutivo_requisicion para que el siguiente folio sea folioRequisicion + 1
    await pool.query(
      `UPDATE consecutivo_requisicion 
       SET folio_requisicion = GREATEST(COALESCE(folio_requisicion, 0), $1) 
       WHERE id_centrotrabajo = $2`,
      [folioRequisicion, idPlantel]
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);

  } catch (error) {
    console.error('Error al generar PDF de requisición por plantel:', error);
    res.status(500).json({
      error: 'Error al generar el reporte de requisición por plantel',
      detalle: error.message
    });
  }
};

module.exports = { generarReporteRequisicionPlantel };