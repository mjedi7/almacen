const { Pool } = require('pg');
const bcryptjs = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = new Pool({

    host: process.env.HOST_BD,
    user: process.env.USER_BD,
    password: process.env.PASSWORD_BD,
    database: process.env.DATABASE_BD,
    port: process.env.PORT_BD
});

const getUserById = async (req, res) => {
  try {
    const rawEmail = String(req.params.email || '').trim().toLowerCase();
    const email = rawEmail.includes('@')
      ? rawEmail
      : (rawEmail ? `${rawEmail}@cecytev` : '');
    const password = String(req.params.password || '');

    const response2 = await pool.query(
      `SELECT
         usuarios.numempleado,
         usuarios.usuario,
         usuarios.esactivo,
         usuarios.nombre,
         usuarios.clave_area,
         usuarios.centro_trabajo,
         cat_direccion_area.nombre_completo,
         usuarios.password,
         usuarios.id_departamento,
         centro_trabajo_login.nombre_completo AS nom_departamento,
         usuarios.id_tipo_usuario
       FROM usuarios
       LEFT JOIN cat_direccion_area
         ON usuarios.clave_area::text = cat_direccion_area.clave::text
       LEFT JOIN centro_trabajo_login
         ON usuarios.id_departamento::text = centro_trabajo_login.id_centrotrabajo::text
       WHERE LOWER(TRIM(usuarios.usuario)) = $1
       LIMIT 1`,
      [email]
    );

    if (response2.rowCount === 0) {
      return res.json('NoEncontrado');
    }

    const userRow = response2.rows[0];

    if (userRow.esactivo === false) {
      return res.status(403).json({ ok: false, msg: 'Usuario inactivo' });
    }

    const storedPassword = String(userRow.password || '');
    const esHashBcrypt = /^\$2[aby]\$\d{2}\$/.test(storedPassword);
    const compare = esHashBcrypt
      ? bcryptjs.compareSync(password, storedPassword)
      : password === storedPassword;

    if (!compare) {
      return res.json('NoEncontrado');
    }

    const nombre = userRow.nombre;
    const correop = userRow.usuario;
    const numemp = userRow.numempleado;
    const area = userRow.clave_area;
    const nombreArea = userRow.nombre_completo;
    const nom_departamento = userRow.nom_departamento;
    const id_departamento = userRow.id_departamento;
    const tipo_usuario = userRow.id_tipo_usuario;
    const centro_trabajo = userRow.centro_trabajo;

    jwt.sign({ email: correop }, process.env.LLAVE, { expiresIn: '12h' }, (err, token) => {
      if (err) {
        console.error('Error al firmar token:', err);
        return res.status(500).json({ ok: false, msg: 'Error al generar sesión' });
      }
      return res.status(200).json({
        token,
        nombre,
        numemp,
        correop,
        area,
        nombreArea,
        nom_departamento,
        id_departamento,
        tipo_usuario,
        centro_trabajo,
      });
    });
  } catch (error) {
    console.error('Error en getUserById:', error);
    return res.status(500).json({ ok: false, msg: 'Error interno en login' });
  }
};


const actualizarPassword = async(req, res) => {
    const email = req.params.email;
    const password = req.params.password;

    let passwordEncriptado = await bcryptjs.hash(password, 8);

    const usuarioRegistrado = await pool.query('SELECT usuario FROM usuarios WHERE usuario= $1;', [email]);

    if (usuarioRegistrado.rowCount > 0) {
        console.log("Existe");
        const response = await pool.query('update usuarios set password=$1 where usuario=$2', [passwordEncriptado, email]);
        res.json("Actualizado");
    } else {
        res.json("NoAgregado");
        console.log("No Existe");
    }

};

const actualizarUsuario = async(req, res) => {
    const id_usuario = req.params.id_usuario;
    const { centro_trabajo, password } = req.body;

    const centroTrabajo = Number(centro_trabajo);

    if (centro_trabajo === null || centro_trabajo === undefined || centro_trabajo === '' || !Number.isInteger(centroTrabajo)) {
        res.json("NoActualizado");
        return;
    }

    const usuarioRegistrado = await pool.query('SELECT id_usuario FROM usuarios WHERE id_usuario = $1;', [id_usuario]);

    if (usuarioRegistrado.rowCount > 0) {
        console.log("Existe");

        if (password) {
            let passwordEncriptado = await bcryptjs.hash(password, 8);
            await pool.query('update usuarios set centro_trabajo=$1, password=$2 where id_usuario=$3', [centroTrabajo, passwordEncriptado, id_usuario]);
        } else {
            await pool.query('update usuarios set centro_trabajo=$1 where id_usuario=$2', [centroTrabajo, id_usuario]);
        }

        res.json("Actualizado");
    } else {
        res.json("NoAgregado");
        console.log("No Existe");
    }

};


const agregarUsuario = async(req, res) => {

    console.log(req.body);

    var {
        nombre,
        usuario,
        password,
        numempleado,
        area,
        clave_area,
        esactivo
    } = req.body;

     let passwordEncriptado = await bcryptjs.hash(password, 8);

    try {
        var response = await pool.query('INSERT INTO usuarios(numempleado,usuario,password,esactivo,nombre,clave_area) VALUES ($1, $2, $3, $4, $5, $6)',
             [numempleado, usuario, passwordEncriptado,esactivo,nombre,clave_area]);

            if(response){

                res.json("Registrado");     
             }else{
                res.json("Error");   
             }

    } catch (error) {
        console.log("Error: " + error);
    }

    // const email = req.params.email;
    // const password = req.params.password;

    // let passwordEncriptado = await bcryptjs.hash(password, 8);

    // const usuarioRegistrado = await pool.query('SELECT email FROM usuarios WHERE email= $1;', [email]);

    // if (usuarioRegistrado.rowCount > 0) {
    //     console.log("Existe");
    //     const response = await pool.query('update usuarios set password=$1 where email=$2', [passwordEncriptado, email]);
    //     res.json("Agregado");
    // } else {
    //     res.json("NoAgregado");
    //     console.log("No Existe");
    // }

};

module.exports = {
    getUserById,
    actualizarPassword,
    agregarUsuario,
    actualizarUsuario

};