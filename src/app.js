const express = require('express');
const path = require('path');
const { webhookCallback } = require('grammy');
const config = require('./config');
const routes = require('./routes');
const { notFoundHandler, errorHandler } = require('./middleware/error');

function createApp({ bot } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb' }));

  app.get('/healthz', (req, res) => res.send('ok'));
  if (bot) app.post('/telegram/webhook', webhookCallback(bot, 'express', { secretToken: config.webhookSecret }));

  app.use('/api', routes);
  app.use('/api', notFoundHandler);

  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
