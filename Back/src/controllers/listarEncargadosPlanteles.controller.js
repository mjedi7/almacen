const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.HOST_BD,
  user: process.env.USER_BD,
  password: process.env.PASSWORD_BD,
  database: process.env.DATABASE_BD,
  port: process.env.PORT_BD
});

// Lista de planteles con su director y coordinador administrativo.
// La columna usuario se regresa vacia por el momento.
const listarEncargadosPlanteles = async (req, res) => {
  try {
    const response = await pool.query(`
      SELECT
        p.id,
        p.clave_plantel,
        p.nombre AS plantel,
        p.clave_ct,
        p.id_director,
        director.nombre AS director,
        p.id_coordinador,
        coordinador.nombre AS coordinador,
        NULL::text AS usuario
      FROM public.cat_planteles p
      LEFT JOIN public.cat_trabajadores director
        ON director.id = p.id_director
      LEFT JOIN public.cat_trabajadores coordinador
        ON coordinador.id = p.id_coordinador
      ORDER BY p.clave_plantel ASC;
    `);

    return res.status(200).json({
      ok: true,
      planteles: response.rows
    });
  } catch (error) {
    console.error('Error al listar encargados de planteles:', error);
    return res.status(500).json({
      ok: false,
      mensaje: 'Error al consultar los planteles',
      error: error.message
    });
  }
};

// Todos los trabajadores, para los select con buscador del modal.
const traerTrabajadoresEncargados = async (req, res) => {
  try {
    const response = await pool.query(`
      SELECT
        t.id,
        t.nombre,
        t.id_cargo,
        c.nombre AS cargo,
        c.nivel_jerarquico
      FROM public.cat_trabajadores t
      LEFT JOIN public.cargos c
        ON c.id_cargo = t.id_cargo
      ORDER BY t.nombre ASC;
    `);

    return res.status(200).json({
      ok: true,
      trabajadores: response.rows
    });
  } catch (error) {
    console.error('Error al traer trabajadores:', error);
    return res.status(500).json({
      ok: false,
      mensaje: 'Error al consultar los trabajadores',
      error: error.message
    });
  }
};

// Actualiza director y coordinador de un plantel.
// Solo cambia cat_planteles; no cambia el cargo del trabajador.
// Un trabajador solo puede tener una asignacion activa entre planteles,
// direcciones y areas. Si ya tiene una y se confirma el movimiento,
// se quita de la asignacion anterior y se asigna a este plantel,
// todo en una transaccion.
const actualizarEncargadosPlantelCat = async (req, res) => {
  const client = await pool.connect();
  try {
    const idPlantel = Number(req.params.id);
    const idDirector = req.body.id_director === null || req.body.id_director === ''
      ? null
      : Number(req.body.id_director);
    const idCoordinador = req.body.id_coordinador === null || req.body.id_coordinador === ''
      ? null
      : Number(req.body.id_coordinador);
    const confirmarMovimiento = req.body.confirmar_movimiento === true;

    if (!Number.isInteger(idPlantel) || idPlantel <= 0) {
      return res.status(400).json({ ok: false, mensaje: 'Plantel no valido' });
    }
    if (idDirector !== null && (!Number.isInteger(idDirector) || idDirector <= 0)) {
      return res.status(400).json({ ok: false, mensaje: 'Director no valido' });
    }
    if (idCoordinador !== null && (!Number.isInteger(idCoordinador) || idCoordinador <= 0)) {
      return res.status(400).json({ ok: false, mensaje: 'Coordinador no valido' });
    }
    if (idDirector !== null && idDirector === idCoordinador) {
      return res.status(400).json({
        ok: false,
        mensaje: 'La misma persona no puede ser Director y Coordinador Administrativo del mismo plantel'
      });
    }

    const ids = [idDirector, idCoordinador].filter((id) => id !== null);
    if (ids.length > 0) {
      const trabajadores = await client.query(
        'SELECT id FROM public.cat_trabajadores WHERE id = ANY($1::int[])',
        [ids]
      );
      if (trabajadores.rowCount !== new Set(ids).size) {
        return res.status(400).json({
          ok: false,
          mensaje: 'El director o el coordinador no existe en cat_trabajadores'
        });
      }
    }

    const plantelActual = await client.query(
      'SELECT id, nombre FROM public.cat_planteles WHERE id = $1',
      [idPlantel]
    );
    if (plantelActual.rowCount === 0) {
      return res.status(404).json({ ok: false, mensaje: 'Plantel no encontrado' });
    }

    let conflictos = [];
    if (ids.length > 0) {
      const asignaciones = await client.query(`
        SELECT t.id AS id_trabajador, t.nombre AS trabajador,
               'Director de Plantel' AS asignacion, p.nombre AS lugar,
               'plantel' AS tipo, p.id AS id_lugar, 'director' AS rol
        FROM public.cat_planteles p
        INNER JOIN public.cat_trabajadores t ON t.id = p.id_director
        WHERE p.id_director = ANY($1::int[])
        UNION ALL
        SELECT t.id, t.nombre,
               'Coordinador Administrativo', p.nombre,
               'plantel', p.id, 'coordinador'
        FROM public.cat_planteles p
        INNER JOIN public.cat_trabajadores t ON t.id = p.id_coordinador
        WHERE p.id_coordinador = ANY($1::int[])
        UNION ALL
        SELECT t.id, t.nombre,
               'Director de Direccion', d.nombre,
               'direccion', d.id, 'director'
        FROM public.cat_direcciones d
        INNER JOIN public.cat_trabajadores t ON t.id = d.id_director
        WHERE d.id_director = ANY($1::int[])
        UNION ALL
        SELECT t.id, t.nombre,
               'Jefe de Area', a.nombre,
               'area', a.id, 'jefe'
        FROM public.cat_areas a
        INNER JOIN public.cat_trabajadores t ON t.id = a.id_jefe
        WHERE a.id_jefe = ANY($1::int[])
      `, [ids]);

      // No es conflicto si la persona ya tiene exactamente esta asignacion.
      conflictos = asignaciones.rows.filter((fila) => {
        const esDirectorDeseado = fila.id_trabajador === idDirector &&
          fila.tipo === 'plantel' && fila.id_lugar === idPlantel && fila.rol === 'director';
        const esCoordinadorDeseado = fila.id_trabajador === idCoordinador &&
          fila.tipo === 'plantel' && fila.id_lugar === idPlantel && fila.rol === 'coordinador';
        return !esDirectorDeseado && !esCoordinadorDeseado;
      });
    }

    if (conflictos.length > 0 && !confirmarMovimiento) {
      return res.status(409).json({
        ok: false,
        requiere_confirmacion: true,
        mensaje: 'La persona seleccionada ya tiene una asignacion',
        plantel_destino: plantelActual.rows[0].nombre,
        conflictos
      });
    }

    await client.query('BEGIN');

    if (ids.length > 0) {
      // Quitar asignaciones anteriores de las personas seleccionadas.
      await client.query(
        'UPDATE public.cat_planteles SET id_director = NULL WHERE id_director = ANY($1::int[])',
        [ids]
      );
      await client.query(
        'UPDATE public.cat_planteles SET id_coordinador = NULL WHERE id_coordinador = ANY($1::int[])',
        [ids]
      );
      await client.query(
        'UPDATE public.cat_direcciones SET id_director = NULL WHERE id_director = ANY($1::int[])',
        [ids]
      );
      await client.query(
        'UPDATE public.cat_areas SET id_jefe = NULL WHERE id_jefe = ANY($1::int[])',
        [ids]
      );
    }

    const response = await client.query(`
      UPDATE public.cat_planteles
      SET id_director = $1,
          id_coordinador = $2
      WHERE id = $3
      RETURNING id, clave_plantel, nombre, id_director, id_coordinador;
    `, [idDirector, idCoordinador, idPlantel]);

    await client.query('COMMIT');

    return res.status(200).json({
      ok: true,
      mensaje: 'Encargados actualizados correctamente',
      plantel: response.rows[0],
      movimientos: conflictos
    });
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch (e) { }
    console.error('Error al actualizar encargados de plantel:', error);
    return res.status(500).json({
      ok: false,
      mensaje: 'Error al actualizar los encargados del plantel',
      error: error.message
    });
  } finally {
    client.release();
  }
};

module.exports = {
  listarEncargadosPlanteles,
  traerTrabajadoresEncargados,
  actualizarEncargadosPlantelCat
};
