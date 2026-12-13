const express = require('express');

const healthController = require('../controllers/health.controller');

// Maps URLs to controller functions only. The /api prefix is added in app.js.
const router = express.Router();

router.get('/health', healthController.getHealth);

module.exports = router;
