const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.HOST_BD,
  user: process.env.USER_BD,
  password: process.env.PASSWORD_BD,
  database: process.env.DATABASE_BD,
  port: Number(process.env.PORT_BD || 5432),
});

/*class CrearUsuarioController {
  async crearUsuario(req, res) {
    try {
      const {
        nombre,
        usuario,
        numempleado,
        password,
        id_tipo_usuario,
        clave_area,
        id_departamento,
        esactivo,
      } = req.body || {};

      if (
        !nombre ||
        !usuario ||
        !numempleado ||
        !password ||
        !id_tipo_usuario ||
        !clave_area ||
        !id_departamento ||
        esactivo === undefined
      ) {
        return res.status(400).json({
          ok: false,
          msg: 'Todos los campos son obligatorios',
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
          esactivo
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, nombre, usuario, numempleado, id_tipo_usuario, clave_area, id_departamento, esactivo
      `;

      const valores = [
        nombre,
        usuario,
        numempleado,
        password,
        id_tipo_usuario,
        clave_area,
        id_departamento,
        esactivo,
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

      return res.status(500).json({
        ok: false,
        msg: 'Error interno al crear el usuario',
        data: [],
      });
    }
  }
}*/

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
        esactivo,
      } = req.body || {};

      if (
        !nombre ||
        !usuario ||
        !numempleado ||
        !password ||
        !id_tipo_usuario ||
        !clave_area ||
        !id_departamento ||
        esactivo === undefined
      ) {
        return res.status(400).json({
          ok: false,
          msg: 'Todos los campos son obligatorios',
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
          esactivo
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, nombre, usuario, numempleado, id_tipo_usuario, clave_area, id_departamento, esactivo
      `;

      const valores = [
        nombre,
        usuario,
        numempleado,
        password,
        id_tipo_usuario,
        clave_area,
        id_departamento,
        esactivo,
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

      return res.status(500).json({
        ok: false,
        msg: 'Error interno al crear el usuario',
        data: [],
      });
    }
  }

module.exports = {crearUsuarioController};