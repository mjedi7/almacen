const { Router } = require('express');
const router = Router();

const { actualizarPassword,getUserById,agregarUsuario,actualizarUsuario} = require('../controllers/login.controller');
const { validarJWT } = require('../middlewares/validar-jwt');

router.put('/actualizar/:email/:password', actualizarPassword);
router.get('/users/:email/:password', getUserById);
router.post('/AgregarUsuario',agregarUsuario)
router.put('/actualizarUsuario/:id_usuario', actualizarUsuario);

module.exports = router; 