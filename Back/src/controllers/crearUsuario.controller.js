const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.HOST_BD,
  user: process.env.USER_BD,
  password: process.env.PASSWORD_BD,
  database: process.env.DATABASE_BD,
  port: Number(process.env.PORT_BD || 5432),
});

const TIPOS_USUARIO_CATALOGO = [
  { id_tipo_usuario: 0, nombre: 'Superusuario' },
  { id_tipo_usuario: 1, nombre: 'Administrador' },
  { id_tipo_usuario: 2, nombre: 'Director de plantel' },
  { id_tipo_usuario: 3, nombre: 'Administrador de plantel' },
];

const crearUsuarioController = async (req, res) => {
  try {
    const {
      nombre,
      usuario,
      numempleado,
      password,
      id_tipo_usuario,
      clave_area,
      id_departamento,
      centro_trabajo = null,
      id_cargo = null,
      esactivo,
    } = req.body || {};

    // Normaliza usuario para garantizar formato "<prefijo>@cecytev" en minúsculas sin duplicarlo
    const rawUsuario = typeof usuario === 'string' ? usuario.trim().toLowerCase() : '';
    const prefijoUsuario = rawUsuario.includes('@')
      ? rawUsuario.split('@')[0].trim()
      : rawUsuario;
    const usuarioNormalizado = prefijoUsuario ? `${prefijoUsuario}@cecytev` : '';

    if (
      !nombre ||
      !usuarioNormalizado ||
      !numempleado ||
      !password ||
      id_tipo_usuario === undefined ||
      id_tipo_usuario === null ||
      id_tipo_usuario === '' ||
      !clave_area ||
      id_departamento === undefined ||
      id_departamento === null ||
      id_departamento === '' ||
      esactivo === undefined
    ) {
      return res.status(400).json({
        ok: false,
        msg: 'Todos los campos son obligatorios',
        data: [],
      });
    }

    const tipoUsuarioNum = Number(id_tipo_usuario);
    const departamentoNum = Number(id_departamento);
    const claveAreaLimpia = String(clave_area).trim();
    const centroTrabajoNum =
      centro_trabajo !== null && centro_trabajo !== '' && !Number.isNaN(Number(centro_trabajo))
        ? Number(centro_trabajo)
        : null;
    const cargoNum =
      id_cargo !== null && id_cargo !== '' && !Number.isNaN(Number(id_cargo))
        ? Number(id_cargo)
        : null;

    if (Number.isNaN(tipoUsuarioNum) || Number.isNaN(departamentoNum)) {
      return res.status(400).json({
        ok: false,
        msg: 'El tipo de usuario o departamento no tiene un formato numérico válido',
        data: [],
      });
    }

    // Valida que el tipo de usuario corresponda a los permisos definidos (0, 1, 2 o 3)
    const tiposValidos = TIPOS_USUARIO_CATALOGO.map((t) => t.id_tipo_usuario);
    if (!tiposValidos.includes(tipoUsuarioNum)) {
      return res.status(400).json({
        ok: false,
        msg: 'El tipo de usuario debe ser 0 (Superusuario), 1 (Administrador), 2 (Director de plantel) o 3 (Administrador de plantel)',
        data: [],
      });
    }

    // Verifica que exista el área y el departamento en sus respectivas tablas
    const [areaCheck, deptoCheck] = await Promise.all([
      pool.query(
        `SELECT clave_area, id_departamento
         FROM areas
         WHERE clave_area::text = $1::text`,
        [claveAreaLimpia]
      ),
      pool.query(
        'SELECT id_departamento FROM departamentos WHERE id_departamento::text = $1::text',
        [String(departamentoNum)]
      ),
    ]);

    if (areaCheck.rowCount === 0) {
      return res.status(400).json({
        ok: false,
        msg: 'El área seleccionada no existe en el catálogo',
        data: [],
      });
    }

    if (deptoCheck.rowCount === 0) {
      return res.status(400).json({
        ok: false,
        msg: 'El departamento seleccionado no existe en el catálogo',
        data: [],
      });
    }

    // Si el área tiene un id_departamento asignado, valida que coincida
    const areaDeptoId = areaCheck.rows[0].id_departamento;
    if (
      areaDeptoId !== null &&
      areaDeptoId !== undefined &&
      String(areaDeptoId) !== String(departamentoNum)
    ) {
      return res.status(400).json({
        ok: false,
        msg: 'El departamento seleccionado no corresponde al área elegida',
        data: [],
      });
    }

    const query = `
      INSERT INTO usuarios (
        nombre,
        usuario,
        numempleado,
        password,
        id_tipo_usuario,
        clave_area,
        id_departamento,
        centro_trabajo,
        id_cargo,
        esactivo
      )
      VALUES ($1, $2, $3, $4, $5::integer, $6, $7::integer, $8::numeric, $9::integer, $10::boolean)
      RETURNING
        id_usuario,
        nombre,
        usuario,
        numempleado,
        id_tipo_usuario,
        clave_area,
        id_departamento,
        centro_trabajo,
        id_cargo,
        esactivo
    `;

    const valores = [
      nombre.trim(),
      usuarioNormalizado,
      String(numempleado).trim(),
      password,
      tipoUsuarioNum,
      claveAreaLimpia,
      departamentoNum,
      centroTrabajoNum,
      cargoNum,
      Boolean(esactivo),
    ];

    const resultado = await pool.query(query, valores);
    const nuevoUsuario = resultado.rows[0];

    return res.status(201).json({
      ok: true,
      msg: `Usuario creado correctamente: ${nuevoUsuario.usuario}`,
      data: nuevoUsuario,
    });
  } catch (error) {
    console.error('Error al crear usuario:', error);

    if (error.code === '23505') {
      return res.status(409).json({
        ok: false,
        msg: 'El usuario o número de empleado ya existe',
        data: [],
      });
    }

    if (error.code === '23503') {
      return res.status(400).json({
        ok: false,
        msg: 'Algún catálogo (área, departamento, centro de trabajo o cargo) no es válido',
        data: [],
      });
    }

    return res.status(500).json({
      ok: false,
      msg: 'Error interno al crear el usuario',
      data: [],
    });
  }
};

// Catálogo de áreas
const obtenerAreasController = async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT clave_area, nombre, id_departamento
       FROM areas
       ORDER BY nombre ASC`
    );
    return res.status(200).json({ ok: true, data: rows });
  } catch (error) {
    console.error('Error al obtener áreas:', error);
    return res.status(500).json({ ok: false, msg: 'Error al cargar áreas', data: [] });
  }
};

// Departamentos asociados o filtrados por área
const obtenerDepartamentosPorAreaController = async (req, res) => {
  try {
    const { claveArea } = req.params;

    const areaRes = await pool.query(
      `SELECT id_departamento
       FROM areas
       WHERE clave_area::text = $1::text`,
      [String(claveArea).trim()]
    );

    const idDeptoArea = areaRes.rows[0]?.id_departamento;

    const { rows } = idDeptoArea
      ? await pool.query(
          `SELECT id_departamento, nombre
           FROM departamentos
           WHERE id_departamento::text = $1::text
           ORDER BY nombre ASC`,
          [String(idDeptoArea)]
        )
      : await pool.query(
          'SELECT id_departamento, nombre FROM departamentos ORDER BY id_departamento ASC'
        );

    return res.status(200).json({ ok: true, data: rows });
  } catch (error) {
    console.error('Error al obtener departamentos:', error);
    return res.status(500).json({ ok: false, msg: 'Error al cargar departamentos', data: [] });
  }
};

// Catálogos de tipos de usuario, cargos y centros de trabajo
const obtenerCatalogosUsuarioController = async (_req, res) => {
  let cargos = [];
  let centrosTrabajo = [];

  try {
    const cargosRes = await pool.query('SELECT * FROM cargos');
    cargos = cargosRes.rows;
  } catch (err) {
    console.error('Error al obtener cargos:', err.message);
  }

  try {
    const centrosRes = await pool.query('SELECT * FROM centro_trabajo');
    centrosTrabajo = centrosRes.rows;
  } catch (err) {
    console.error('Error al obtener centro_trabajo:', err.message);
  }

  return res.status(200).json({
    ok: true,
    data: {
      tipos_usuario: TIPOS_USUARIO_CATALOGO,
      cargos,
      centros_trabajo: centrosTrabajo,
    },
  });
};

module.exports = {
  crearUsuarioController,
  obtenerAreasController,
  obtenerDepartamentosPorAreaController,
  obtenerCatalogosUsuarioController,
};