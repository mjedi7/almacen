const { Router } = require('express');
const router = Router();

const {
  listarEncargadosPlanteles,
  traerTrabajadoresEncargados,
  actualizarEncargadosPlantelCat
} = require('../controllers/listarEncargadosPlanteles.controller');

// Modulo: Listar Encargados de Planteles
router.get('/listarEncargadosPlanteles', listarEncargadosPlanteles);
router.get('/traerTrabajadoresEncargados', traerTrabajadoresEncargados);
router.put('/actualizarEncargadosPlantelCat/:id', actualizarEncargadosPlantelCat);

module.exports = router;
