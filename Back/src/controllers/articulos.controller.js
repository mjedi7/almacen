const { Pool } = require('pg');
const pool = new Pool({
  host: process.env.HOST_BD,
  user: process.env.USER_BD,
  password: process.env.PASSWORD_BD,
  database: process.env.DATABASE_BD,
  port: Number(process.env.PORT_BD || 5432),
});

// GET /articulos
const listarArticulos = async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM cat_articulos ORDER BY id ASC');
    return res.status(200).json(rows);
  } catch (e) {
    return res.status(500).json({ ok: false, msg: 'Error al listar artículos', error: e.message });
  }
};

// GET /articulos/partidas
const listarPartidas = async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM cat_partidas ORDER BY clave ASC');
    return res.status(200).json(rows);
  } catch (e) {
    return res.status(500).json({ ok: false, msg: 'Error al listar partidas', error: e.message });
  }
};

// POST /articulos
// POST /articulos
const crearArticulo = async (req, res) => {
  try {
    let {
      clave,
      id_partidas,
      descripcion,
      unidad_medida_id,
      precio_unitario,
      esActivo = true,
      esBasico = true,
      limite_max_a = 0,
      limite_max_b = 0,
      limite_max_c = 0
    } = req.body;

    if (!descripcion || !id_partidas || !clave) {
      return res.status(400).json({ ok: false, msg: 'Faltan datos obligatorios' });
    }

    // 1. Iniciar transacción con pool
    await pool.query('BEGIN');

    // 2. Insertar en cat_articulos
    const queryArticulo = `
      INSERT INTO cat_articulos (
        clave,
        id_partidas,
        descripcion,
        unidad_medida_id,
        esactivo,
        esbasico,
        limite_max_a,
        limite_max_b,
        limite_max_c
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `;

    const valuesArticulo = [
      String(clave).trim(),
      Number(id_partidas),
      String(descripcion).toUpperCase().trim(),
      unidad_medida_id ? Number(unidad_medida_id) : null,
      Boolean(esActivo),
      Boolean(esBasico),
      limite_max_a,
      limite_max_b,
      limite_max_c
    ];

    const { rows: articulosCreados } = await pool.query(queryArticulo, valuesArticulo);
    const nuevoArticulo = articulosCreados[0];

    // 3. Preparar datos para la tabla costos
    const costoUnit = parseFloat(precio_unitario) || 0.00;
    const porcentajeIva = 16;
    const precioTot = costoUnit * (1 + (porcentajeIva / 100));
    const proveedorDefault = 2; // ID de un proveedor existente

    // 4. Insertar en costos con el id_articulo generado
    const queryCosto = `
      INSERT INTO costos (
        id_articulo,
        id_proveedor,
        precio_unitario,
        iva,
        precio_total,
        fecha_inicio,
        esactivo
      )
      VALUES ($1, $2, $3, $4, $5, CURRENT_DATE, true)
      RETURNING *
    `;

    const valuesCosto = [
      nuevoArticulo.id,
      proveedorDefault,
      costoUnit,
      porcentajeIva,
      precioTot
    ];

    const { rows: costosCreados } = await pool.query(queryCosto, valuesCosto);

    // 5. Confirmar transacción
    await pool.query('COMMIT');

    return res.status(201).json({
      ok: true,
      articulo: nuevoArticulo,
      costo: costosCreados[0]
    });

  } catch (e) {
    await pool.query('ROLLBACK');
    console.error('Error al crear articulo y costo:', e);
    return res.status(500).json({ ok: false, msg: 'Error al crear artículo', error: e.message });
  }
};

// GET /articulos/:id
const obtenerArticuloPorId = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ ok: false, msg: 'ID inválido' });
    }

    const { rows } = await pool.query(
      `
      SELECT
        id,
        clave,
        id_partidas,
        descripcion,
        esactivo AS "esActivo",
        esbasico AS "esBasico"
      FROM cat_articulos
      WHERE id = $1
      LIMIT 1
      `,
      [id]
    );

    if (!rows.length) {
      return res.status(404).json({ ok: false, msg: 'No encontrado' });
    }
    return res.json({ ok: true, articulo: rows[0] });
  } catch (e) {
    console.error('obtenerArticuloPorId error:', e);
    return res.status(500).json({ ok: false, msg: 'Error del servidor' });
  }
};

// GET /articulos/siguiente-clave/:idPartida
const obtenerSiguienteClave = async (req, res) => {
  try {
    const { idPartida } = req.params;

    if (!idPartida || idPartida === 'null' || idPartida === 'undefined') {
      return res.status(400).json({ ok: false, msg: 'ID de partida requerido' });
    }

    const query = `
      SELECT COALESCE(
        MAX(
          CASE 
            WHEN clave ~ '^[0-9]+$' THEN clave::integer 
            ELSE NULLIF(regexp_replace(clave, '[^0-9]', '', 'g'), '')::integer 
          END
        ), 
        0
      ) + 1 AS siguiente_numero
      FROM cat_articulos
      WHERE id_partidas = $1::integer
    `;

    const { rows } = await pool.query(query, [Number(idPartida)]);
    const num = rows[0]?.siguiente_numero || 1;
    const clave = num < 1000 ? String(num).padStart(3, '0') : String(num);

    return res.status(200).json({ ok: true, clave });

  } catch (e) {
    console.error('Error al obtener siguiente clave:', e);
    return res.status(500).json({ ok: false, msg: 'Error al obtener la siguiente clave', error: e.message });
  }
};

// GET /traerProductos/:idPartida
const traerProductosPorPartida = async (req, res) => {
  try {
    const { idPartida } = req.params;

    const query = `
      SELECT id, descripcion, clave 
      FROM cat_articulos
      WHERE id_partidas = $1
      ORDER BY descripcion ASC
    `;

    const { rows } = await pool.query(query, [idPartida]);
    return res.status(200).json(rows);

  } catch (e) {
    console.error('traerProductosPorPartida error:', e);
    return res.status(500).json({ ok: false, msg: 'Error al traer productos' });
  }
};

// PUT /articulos/:id
const actualizarArticulo = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ ok: false, msg: 'ID inválido' });
    }

    const {
      clave,
      id_partidas,
      descripcion,
      esActivo = true,
      esBasico = true,
    } = req.body;

    if (!clave || !descripcion) {
      return res.status(400).json({ ok: false, msg: 'Faltan campos obligatorios' });
    }

    const sql = `
      UPDATE cat_articulos
      SET
        clave = $1,
        id_partidas = $2,
        descripcion = $3,
        esactivo = $4,
        esbasico = $5
      WHERE id = $6
      RETURNING
        id, clave, id_partidas, descripcion,
        esactivo AS "esActivo",
        esbasico AS "esBasico"
    `;

    const params = [
      String(clave).toUpperCase().trim(),
      id_partidas ?? null,
      String(descripcion).toUpperCase().trim(),
      Boolean(esActivo),
      Boolean(esBasico),
      id,
    ];

    const { rows } = await pool.query(sql, params);
    if (!rows.length) {
      return res.status(404).json({ ok: false, msg: 'No encontrado' });
    }
    return res.json({ ok: true, articulo: rows[0] });
  } catch (e) {
    console.error('actualizarArticulo error:', e);
    if (e.code === '23505') {
      return res.status(409).json({ ok: false, msg: 'Clave duplicada' });
    }
    return res.status(500).json({ ok: false, msg: 'Error del servidor' });
  }
};

// Agregado por Oscar
const guardarExistenciasIniciales = async (req, res) => {
  const client = await pool.connect();
  try {
    console.log('URL:', req.originalUrl);
    console.log('METHOD:', req.method);
    console.log('USUARIO JWT:', req.usuario);

    const articulosACargar = req.body;

    await client.query('BEGIN');

    console.log('BODY:', req.body);
    console.log('TIPO:', typeof req.body);
    console.log('LONGITUD:', req.body.length);

    const { email, id_centrotrabajo } = req.usuario;

    if (!id_centrotrabajo) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        ok: false,
        error: "No se encontró el id del centro de trabajo en el JWT"
      });
    }

    const idCentroTrabajo = id_centrotrabajo;
    console.log('Usuario:', email, '→ Plantel:', idCentroTrabajo);

    for (const item of articulosACargar) {
      const articulo = await client.query(`
        SELECT descripcion, unidad_medida, id_partidas
        FROM cat_articulos_general
        WHERE id = $1
      `, [item.id_articulo]);

      console.log('RESULTADO SELECT:', articulo.rows);

      const data = articulo.rows[0];

      const costo = await client.query(`
        SELECT id
        FROM costos
        WHERE id_articulo = $1
          AND esactivo = true
        ORDER BY fecha_inicio DESC
        LIMIT 1
      `, [item.id_articulo]);

      const costoData = costo.rows[0];
      const idCosto = costoData ? costoData.id : null;

      console.log('COSTO ENCONTRADO:', idCosto);

      if (!data) {
        throw new Error('Artículo no encontrado: ' + item.id_articulo);
      }

      const unidad = (data.unidad_medida === '\\N' || !data.unidad_medida)
        ? 'N/A'
        : data.unidad_medida;

      const queryText = `
        INSERT INTO almacen (
          id_centrotrabajo,
          existencias,
          fecha_adquisicion,
          esactivo,
          unidad,
          descripcion,
          id_partida,
          nombre_producto,
          id_costos
        )
        VALUES ($1, $2, NOW(), true, $3, $4, $5, $6, $7)
      `;

      const values = [
        idCentroTrabajo,
        item.cantidad,
        unidad,
        data.descripcion,
        parseInt(data.id_partidas),
        data.descripcion,
        idCosto
      ];

      console.log('INSERTANDO:', values);
      await client.query(queryText, values);
    }

    console.log('ANTES DE COMMIT');
    await client.query('COMMIT');
    console.log('DESPUÉS DE COMMIT');

    return res.status(200).json({
      ok: true,
      mensaje: "Inventario en Dirección General actualizado correctamente"
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.log("Error en carga de inventario: " + error);
    res.status(500).json({ ok: false, error: error.message });
  } finally {
    client.release();
  }
};

// GET /articulos/general
const listarArticulosGeneral = async (req, res) => {
  try {
    const query = `
      SELECT a.*, p.clave AS partida_clave, p.descripcion AS partida_descripcion, u.nombre_medida
      FROM cat_articulos a
      LEFT JOIN cat_partidas p ON a.id_partidas = p.id
      LEFT JOIN cat_unidades_medida u ON a.unidad_medida_id = u.id
      ORDER BY a.id ASC
    `;
    const { rows } = await pool.query(query);
    return res.status(200).json(rows);
  } catch (e) {
    return res.status(500).json({ ok: false, msg: 'Error al listar general', error: e.message });
  }
};

// POST /articulos/relacionarProveedor
const relacionarArticuloProveedor = async (req, res) => {
  const client = await pool.connect();

  try {
    const { articulo_id, proveedor_id, costo = 0.00 } = req.body;

    if (!articulo_id || !proveedor_id) {
      return res.status(400).json({
        ok: false,
        msg: 'articulo_id y proveedor_id son obligatorios'
      });
    }

    const idArt = Number(articulo_id);
    const idProv = Number(proveedor_id);
    const costoUnitario = parseFloat(costo) || 0.00;

    await client.query('BEGIN');

    // 1. Revisar si ya existe relación en costos
    const existe = await client.query(
      `SELECT id, precio_unitario FROM costos 
       WHERE id_articulo = $1 AND id_proveedor = $2 AND esactivo = true 
       LIMIT 1`,
      [idArt, idProv]
    );

    let idCosto;

    if (existe.rows.length > 0) {
      idCosto = existe.rows[0].id;

      // Si ya existía pero ahora mandaron un costo > 0, lo actualizamos
      if (costoUnitario > 0) {
        await client.query(
          `UPDATE costos SET precio_unitario = $1 WHERE id = $2`,
          [costoUnitario, idCosto]
        );
      }
    } else {
      // Si no existe, lo insertamos
      const insertCostos = `
        INSERT INTO costos (id_articulo, id_proveedor, precio_unitario, fecha_inicio, esactivo)
        VALUES ($1, $2, $3, NOW(), true)
        RETURNING id
      `;
      const resCostos = await client.query(insertCostos, [idArt, idProv, costoUnitario]);
      idCosto = resCostos.rows[0].id;
    }

    // 2. Asegurar que exista la fila en almacen para que recargarStock no devuelva 'SinRegistro'
    const existeAlmacen = await client.query(
      `SELECT id FROM almacen WHERE id_costos = $1 LIMIT 1`,
      [idCosto]
    );

    if (existeAlmacen.rows.length === 0) {
      await client.query(
        `INSERT INTO almacen (id_costos, existencias, id_centrotrabajo)
         VALUES ($1, 0, 47)`,
        [idCosto]
      );
    }

    await client.query('COMMIT');

    return res.status(201).json({
      ok: true,
      msg: 'Artículo relacionado y dado de alta en almacén con éxito',
      id_costo: idCosto,
      precio_unitario: costoUnitario
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('relacionarArticuloProveedor error:', error);
    return res.status(500).json({
      ok: false,
      msg: 'Error en el servidor al relacionar artículo y proveedor',
      error: error.message
    });
  } finally {
    client.release();
  }
};

// GET /articulos/por-partida/:idPartida
const listarArticulosPorPartida = async (req, res) => {
  try {
    const idPartida = Number(req.params.idPartida);

    if (!Number.isInteger(idPartida) || idPartida <= 0) {
      return res.status(400).json({
        ok: false,
        msg: 'La partida seleccionada no es válida'
      });
    }

    const query = `
      SELECT
        a.id,
        pa.clave || '-' || COALESCE(
          EXTRACT(YEAR FROM COALESCE(com.fecha_compra, co.fecha_inicio))::int::text,
          EXTRACT(YEAR FROM CURRENT_DATE)::int::text
        ) || '-' || a.clave AS clave,
        a.clave AS clave_articulo,
        pa.clave AS clave_partida,
        a.descripcion,
        a.id_partidas,
        a.unidad_medida_id,
        u.nombre_medida,
        co.id AS id_costo,
        COALESCE(co.precio_unitario, 0) AS precio_unitario,
        COALESCE(co.precio_total, co.precio_unitario * 1.16, 0) AS precio_total,
        cp.id AS id_proveedor,
        COALESCE(cp.razon_social, 'Sin proveedor') AS proveedor,
        EXTRACT(YEAR FROM COALESCE(com.fecha_compra, co.fecha_inicio))::int AS anio_compra
      FROM cat_articulos a
      INNER JOIN cat_partidas pa
        ON pa.id = a.id_partidas
      LEFT JOIN unidad_medida u
        ON u.id = a.unidad_medida_id
      LEFT JOIN costos co
        ON co.id_articulo = a.id
      LEFT JOIN cat_proveedores cp
        ON cp.id = co.id_proveedor
      LEFT JOIN compras com
        ON com.id_costo = co.id
      WHERE a.id_partidas = $1
        AND a.esactivo = true
      ORDER BY
        a.clave ASC,
        a.descripcion ASC,
        anio_compra DESC NULLS LAST,
        co.id DESC
    `;

    const { rows } = await pool.query(query, [idPartida]);

    return res.status(200).json({
      ok: true,
      articulos: rows
    });
  } catch (error) {
    console.error('listarArticulosPorPartida error:', error);
    return res.status(500).json({
      ok: false,
      msg: 'Error al consultar los artículos',
      error: error.message
    });
  }
};


module.exports = {
  crearArticulo,
  listarArticulos,
  obtenerArticuloPorId,
  actualizarArticulo,
  guardarExistenciasIniciales,
  listarPartidas,
  listarArticulosGeneral,
  traerProductosPorPartida,
  obtenerSiguienteClave,
  relacionarArticuloProveedor, // Exportada correctamente
  listarArticulosPorPartida
};