const express = require('express');
const router = express.Router();

const {getEstructuraPrueba} = require('../controllers/pruebaTabla');

// GET /api/pruebas/estructura
router.get('/estructura', getEstructuraPrueba);

module.exports = router;


