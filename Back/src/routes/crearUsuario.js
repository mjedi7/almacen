const { Router } = require('express');
const {
  crearUsuarioController,
  obtenerAreasController,
  obtenerDepartamentosPorAreaController,
  obtenerCatalogosUsuarioController,
} = require('../controllers/crearUsuario.controller');

const router = Router();

router.post('/usuarios/crear', crearUsuarioController);
router.get('/areas', obtenerAreasController);
router.get('/departamentos/:claveArea', obtenerDepartamentosPorAreaController);
router.get('/catalogos-usuario', obtenerCatalogosUsuarioController);


module.exports = router;