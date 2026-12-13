const express = require('express');

const healthRoutes = require('./routes/health.routes');

/**
 * The configured Express application.
 *
 * WHY it never calls listen(): tests can import the app without opening a
 * fixed port. Starting the server is the job of server.js.
 *
 * @type {import('express').Express}
 */
const app = express();

// WHY one shared prefix: every backend URL starts with /api, so it can never
// clash with a frontend page URL.
app.use('/api', healthRoutes);

module.exports = app;
