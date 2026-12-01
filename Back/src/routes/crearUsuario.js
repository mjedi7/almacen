const { Router } = require('express');
const { crearUsuarioController } = require('../controllers/crearUsuario.controller');

const router = Router();
router.post('/usuarios/crear', crearUsuarioController);

module.exports = router;