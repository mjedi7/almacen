const { Pool } = require('pg');
const { generarPDF } = require('../services/pdfGenerator');

const pool = new Pool({
  host: process.env.HOST_BD,
  user: process.env.USER_BD,
  password: process.env.PASSWORD_BD,
  database: process.env.DATABASE_BD,
  port: process.env.PORT_BD
});

// Formatea fecha YYYY-MM-DD -> DD/MM/AA (6 dígitos)
const fechaTexto = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y.slice(-2)}`;
};

// Formato de moneda es-MX con 2 decimales
const fmtMoneda = (n) =>
  Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const generarReporteExistenciasSaldos = async (req, res) => {
  try {
    const { fechaInicio, fechaFin, usuario, idsArticulos } = req.body;

    if (!fechaInicio || !fechaFin) {
      return res.status(400).json({ error: 'Debes enviar fechaInicio y fechaFin (YYYY-MM-DD)' });
    }
    if (fechaInicio > fechaFin) {
      return res.status(400).json({ error: 'La fechaInicio no puede ser mayor que fechaFin' });
    }
    if (!Array.isArray(idsArticulos) || idsArticulos.length === 0) {
      return res.status(400).json({ error: 'Debes seleccionar al menos un artículo' });
    }

    const anioReferencia = String((fechaFin || fechaInicio).split('-')[0] || new Date().getFullYear());
    const filtroArticulos = `AND ca.id = ANY($3::int[])`;

    const query = `
      WITH entradas AS (
        SELECT c.id_costo, SUM(rcd.cantidad) AS total
        FROM recepciones_compra_detalle rcd
        JOIN recepciones_compra rc ON rc.id = rcd.id_recepcion
        JOIN compras c ON c.id = rcd.id_compra
        WHERE rc.fecha_recepcion::date BETWEEN $1::date AND $2::date
        GROUP BY c.id_costo
      ),
      salidas AS (
        SELECT id_costos, SUM(num_articulos_solicitados) AS total
        FROM movimientosdg
        WHERE fecha::date BETWEEN $1::date AND $2::date
        GROUP BY id_costos
      )
      SELECT
        ca.id                                AS "id_articulo",
        pa.clave                             AS "partida",
        ca.clave                             AS "clave_articulo",
        LOWER(ca.descripcion)                AS "concepto",
        COALESCE(al.existencias, 0)          AS "existencia_actual",
        COALESCE(e.total, 0)                 AS "entradas",
        COALESCE(s.total, 0)                 AS "salidas",
        (co.precio_unitario * 1.16)          AS "costo_unitario",
        EXTRACT(YEAR FROM al.fecha_adquisicion)::text AS "anio_adquisicion"
      FROM almacen al
        INNER JOIN costos co ON (al.id_costos = co.id)
        INNER JOIN cat_articulos ca ON (co.id_articulo = ca.id)
        INNER JOIN cat_partidas pa ON (ca.id_partidas = pa.id)
        LEFT JOIN entradas e ON e.id_costo = co.id
        LEFT JOIN salidas  s ON s.id_costos = co.id
      WHERE al.esactivo IS NOT FALSE
        ${filtroArticulos}
      ORDER BY pa.clave ASC, ca.clave ASC
    `;

    const { rows } = await pool.query(query, [fechaInicio, fechaFin, idsArticulos]);

    // ---- Consolidación: 1 fila por artículo ----
    const mapaArticulos = new Map();

    for (const r of rows) {
      const idArt = Number(r.id_articulo);
      const entradas = Number(r.entradas || 0);
      const salidas = Number(r.salidas || 0);
      const existF2 = Number(r.existencia_actual || 0);
      const importeFila = existF2 * Number(r.costo_unitario || 0);

      const claveArt = String(r.clave_articulo ?? '').trim();
      const anioFila = r.anio_adquisicion || anioReferencia;
      const partidaFormateada = claveArt
        ? `${r.partida}-${anioFila}-${claveArt.padStart(3, '0')}`
        : `${r.partida}-${anioFila}`;

      if (!mapaArticulos.has(idArt)) {
        mapaArticulos.set(idArt, {
          partida: partidaFormateada,
          concepto: r.concepto,
          entradas: 0,
          salidas: 0,
          existenciaF2: 0,
          importeNum: 0
        });
      }

      const item = mapaArticulos.get(idArt);
      item.entradas += entradas;
      item.salidas += salidas;
      item.existenciaF2 += existF2;
      item.importeNum += importeFila;
    }

    let subtotal = 0;
    let existenciasTotales = 0;

    const articulos = Array.from(mapaArticulos.values()).map((item) => {
      const existF1 = item.existenciaF2 - item.entradas + item.salidas;

      subtotal += item.importeNum;
      existenciasTotales += item.existenciaF2;

      return {
        partida:      item.partida,
        concepto:     item.concepto,
        existenciaF1: existF1.toLocaleString('es-MX'),
        entradas:     item.entradas.toLocaleString('es-MX'),
        salidas:      item.salidas.toLocaleString('es-MX'),
        existenciaF2: item.existenciaF2.toLocaleString('es-MX'),
        importe:      fmtMoneda(item.importeNum),
      };
    });

    const iva   = subtotal * 0.16;
    const total = subtotal + iva;

    // ---- Datos para el template ----
    const templateData = {
      fechaInicio,
      fechaFin,
      fechaInicioTexto: fechaTexto(fechaInicio),
      fechaFinTexto:    fechaTexto(fechaFin),
      fechaInicioCorta: fechaTexto(fechaInicio),
      fechaFinCorta:    fechaTexto(fechaFin),
      articulos,
      subtotal: fmtMoneda(subtotal),
      iva:      fmtMoneda(iva),
      total:    fmtMoneda(total),
      existenciasTotales: existenciasTotales.toLocaleString('es-MX'),
      totalRegistros: articulos.length.toLocaleString('es-MX'),
      usuario: usuario || 'ADMINISTRADOR',
      fechaImpresion: fechaTexto(fechaFin),
    };

    const pdfBuffer = await generarPDF('reporteExistenciasSaldos.html', templateData, {
      landscape: false,
      usuario: templateData.usuario,
      fechaPie: templateData.fechaImpresion,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);

  } catch (error) {
    console.error('Error generando reporte de existencias y saldos:', error);
    res.status(500).json({ error: 'Error al generar el reporte de existencias y saldos' });
  }
};

const buscarArticulos = async (req, res) => {
  try {
    const { q } = req.query;
    if (!q || q.trim().length < 2) {
      return res.json({ articulos: [] });
    }

    const termino = `%${q.trim().toLowerCase()}%`;
    const { rows } = await pool.query(`
      SELECT
        ca.id,
        pa.clave || '-' || LPAD(ca.clave::text, 3, '0') AS clave_completa,
        LOWER(ca.descripcion) AS descripcion,
        pa.clave AS partida
      FROM cat_articulos ca
      INNER JOIN cat_partidas pa ON pa.id = ca.id_partidas
      WHERE ca.esactivo IS TRUE
        AND (LOWER(ca.descripcion) LIKE $1 OR ca.clave::text LIKE $1)
      ORDER BY ca.descripcion ASC
      LIMIT 20
    `, [termino]);

    res.json({ articulos: rows });
  } catch (error) {
    console.error('Error buscando artículos:', error);
    res.status(500).json({ error: 'Error buscando artículos' });
  }
};

module.exports = { generarReporteExistenciasSaldos, buscarArticulos };