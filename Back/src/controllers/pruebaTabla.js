const { Pool } = require('pg');
const pool = new Pool({
  host: process.env.HOST_BD,
  user: process.env.USER_BD,
  password: process.env.PASSWORD_BD,
  database: process.env.DATABASE_BD,
  port: Number(process.env.PORT_BD || 5432),
});

const getEstructuraPrueba = async (_req, res) => {
  try {
    const queryDireccionesAreas = `
      SELECT
        d.id AS id_direccion,
        d.nombre AS nombre_direccion,

        dir.id AS id_director,
        dir.nombre AS nombre_director,
        dir.id_cargo AS id_cargo_director,
        cg_dir.nombre AS cargo_director,
        dir.id_area AS id_area_director,
        area_dir.nombre AS nombre_area_director,

        a.id AS id_area,
        a.clave_area,
        a.nombre AS nombre_area,
        a.id_direccion AS id_direccion_area,
        d.nombre AS nombre_direccion_area,
        a.id_jefe AS id_jefe,
        jefe.nombre AS nombre_jefe,
        jefe.id_cargo AS id_cargo_jefe,
        cg_jefe.nombre AS cargo_jefe
      FROM public.cat_direcciones d
      LEFT JOIN public.cat_trabajadores dir
        ON dir.id = d.id_director
      LEFT JOIN public.cargos cg_dir
        ON cg_dir.id_cargo = dir.id_cargo
      LEFT JOIN public.cat_areas area_dir
        ON area_dir.id = dir.id_area
      LEFT JOIN public.cat_areas a
        ON a.id_direccion = d.id
      LEFT JOIN public.cat_trabajadores jefe
        ON jefe.id = a.id_jefe
      LEFT JOIN public.cargos cg_jefe
        ON cg_jefe.id_cargo = jefe.id_cargo
      ORDER BY d.id, a.id;
    `;

    const queryPlanteles = `
      SELECT
        p.id,
        p.nombre,
        p.clave_ct,
        p.id_director,
        dir_p.nombre AS director,
        p.id_coordinador,
        coord_p.nombre AS coordinador
      FROM public.cat_planteles p
      LEFT JOIN public.cat_trabajadores dir_p
        ON dir_p.id = p.id_director
      LEFT JOIN public.cat_trabajadores coord_p
        ON coord_p.id = p.id_coordinador
      ORDER BY p.id;
    `;

    const [resDir, resPlanteles] = await Promise.all([
      pool.query(queryDireccionesAreas),
      pool.query(queryPlanteles),
    ]);

    const direccionesMap = new Map();
    const areasVistas = new Set();
    const areas = [];

    for (const r of resDir.rows) {
      if (!direccionesMap.has(r.id_direccion)) {
        direccionesMap.set(r.id_direccion, {
          id: r.id_direccion,
          nombre: r.nombre_direccion,
          director: r.nombre_director || 'Sin asignar',
          id_director: r.id_director ?? null,
          cargo_director: r.cargo_director || 'Sin cargo',
          area_director: r.nombre_area_director || 'Sin área asignada',
          areas: [],
        });
      }

      if (r.id_area !== null && !areasVistas.has(r.id_area)) {
        areasVistas.add(r.id_area);

        const areaObj = {
          id: r.id_area,
          clave_area: r.clave_area,
          nombre: r.nombre_area,
          id_direccion: r.id_direccion_area,
          nombre_direccion: r.nombre_direccion_area,
          jefe: r.nombre_jefe || 'Sin asignar',
          id_jefe: r.id_jefe ?? null,
          cargo_jefe: r.cargo_jefe || 'Sin cargo',
        };

        areas.push(areaObj);
        direccionesMap.get(r.id_direccion).areas.push(areaObj);
      }
    }

    return res.json({
      ok: true,
      direcciones: Array.from(direccionesMap.values()),
      areas,
      planteles: resPlanteles.rows,
    });
  } catch (error) {
    console.error('Error en getEstructuraPrueba:', error);
    return res.status(500).json({ ok: false, mensaje: 'Error al cargar la estructura de prueba' });
  }
};

module.exports = {
  getEstructuraPrueba,
};