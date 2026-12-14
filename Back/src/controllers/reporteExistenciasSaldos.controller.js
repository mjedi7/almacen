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

    const query = `
      WITH costos_articulo AS (
        SELECT
          ca.id AS id_articulo,
          pa.clave AS partida,
          ca.clave AS clave_articulo,
          LOWER(ca.descripcion) AS concepto,
          co.id AS costo_id,
          COALESCE(co.precio_unitario, 0) AS precio_unitario
        FROM cat_articulos ca
        INNER JOIN cat_partidas pa ON pa.id = ca.id_partidas
        LEFT JOIN costos co ON co.id_articulo = ca.id
        WHERE ca.id = ANY($3::int[])
      ),
      entradas AS (
        -- Entradas = compras, cantidad total_articulos, en fecha_compra.
        -- Existencia inicial: compras antes de la primera fecha.
        -- Entradas del periodo: compras entre la primera y la segunda fecha.
        SELECT
          comp.id_costo,
          COALESCE(SUM(CASE
            WHEN comp.fecha_compra < $1::date THEN comp.total_articulos
            ELSE 0
          END), 0) AS entradas_iniciales,
          COALESCE(SUM(CASE
            WHEN comp.fecha_compra BETWEEN $1::date AND $2::date THEN comp.total_articulos
            ELSE 0
          END), 0) AS entradas_periodo
        FROM compras comp
        WHERE comp.fecha_compra <= $2::date
        GROUP BY comp.id_costo
      ),
      salidas AS (
        -- Salidas = transferencias de movimientosdg a otras
        -- direcciones / planteles, en su fecha.
        SELECT
          m.id_costos,
          COALESCE(SUM(CASE
            WHEN m.fecha::date < $1::date THEN m.num_articulos_solicitados
            ELSE 0
          END), 0) AS salidas_iniciales,
          COALESCE(SUM(CASE
            WHEN m.fecha::date BETWEEN $1::date AND $2::date THEN m.num_articulos_solicitados
            ELSE 0
          END), 0) AS salidas_periodo
        FROM movimientosdg m
        WHERE m.fecha::date <= $2::date
        GROUP BY m.id_costos
      ),
      por_costo AS (
        -- Existencias de Almacen General (centro 47): lo que entro por
        -- compras menos lo que salio por transferencias. No se suma
        -- almacen.existencias de todos los centros.
        SELECT
          ca.id_articulo,
          ca.partida,
          ca.clave_articulo,
          ca.concepto,
          ca.precio_unitario,
          (COALESCE(e.entradas_iniciales, 0) - COALESCE(s.salidas_iniciales, 0)) AS existencia_f1,
          COALESCE(e.entradas_periodo, 0) AS entradas,
          COALESCE(s.salidas_periodo, 0) AS salidas,
          (COALESCE(e.entradas_iniciales, 0) - COALESCE(s.salidas_iniciales, 0)
            + COALESCE(e.entradas_periodo, 0) - COALESCE(s.salidas_periodo, 0)) AS existencia_f2
        FROM costos_articulo ca
        LEFT JOIN entradas e ON e.id_costo = ca.costo_id
        LEFT JOIN salidas s ON s.id_costos = ca.costo_id
      )
      SELECT
        id_articulo,
        partida,
        clave_articulo,
        concepto,
        SUM(existencia_f1) AS existencia_f1,
        SUM(entradas) AS entradas,
        SUM(salidas) AS salidas,
        SUM(existencia_f2) AS existencia_f2,
        -- Importe sin IVA; el I.V.A. se agrega al pie sobre el subtotal.
        SUM(existencia_f2 * precio_unitario) AS importe_sin_iva
      FROM por_costo
      GROUP BY id_articulo, partida, clave_articulo, concepto
      ORDER BY partida ASC, clave_articulo ASC
    `;

    const { rows } = await pool.query(query, [fechaInicio, fechaFin, idsArticulos]);

    // ---- Una fila por articulo seleccionado ----
    // Existencia primera fecha: existencias antes de esa fecha
    // (compras - transferencias anteriores).
    // Entradas / Salidas: movimientos del periodo, primera a segunda
    // fecha inclusive. Existencia segunda fecha = inicial + entradas
    // - salidas.
    let subtotal = 0;
    let existenciasTotales = 0;

    const articulos = rows.map((r) => {
      const existF1 = Number(r.existencia_f1 || 0);
      const entradas = Number(r.entradas || 0);
      const salidas = Number(r.salidas || 0);
      const existF2 = Number(r.existencia_f2 || 0);
      const importeNum = Number(r.importe_sin_iva || 0);

      const claveArt = String(r.clave_articulo ?? '').trim();
      const partidaFormateada = claveArt
        ? `${r.partida}-${anioReferencia}-${claveArt.padStart(3, '0')}`
        : `${r.partida}-${anioReferencia}`;

      subtotal += importeNum;
      existenciasTotales += existF2;

      return {
        partida:      partidaFormateada,
        concepto:     r.concepto,
        existenciaF1: existF1.toLocaleString('es-MX'),
        entradas:     entradas.toLocaleString('es-MX'),
        salidas:      salidas.toLocaleString('es-MX'),
        existenciaF2: existF2.toLocaleString('es-MX'),
        importe:      fmtMoneda(importeNum),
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