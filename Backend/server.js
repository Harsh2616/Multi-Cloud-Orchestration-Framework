const express   = require('express');
const cors      = require('cors');
const morgan    = require('morgan');
const path      = require('path');

const env       = require('./config/env');
const logger    = require('./services/logger');
const db        = require('./services/db');
const { authenticate, errorHandler } = require('./middleware/authMiddleware');
const cloudAdapters = require('./adapters/cloudAdapters');

const authRoute          = require('./routes/auth');
const cloudsRoute        = require('./routes/clouds');
const vnfRoute           = require('./routes/vnf');
const orchestrationRoute = require('./routes/orchestration');
const yangRoute          = require('./routes/yang');
const telemetryRoute     = require('./routes/telemetry');

const vnfCatalog = require('./models/vnfCatalog');
const telemetry  = require('./services/telemetry');

const app  = express();
const PORT = env.PORT;

app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// Serve Frontend
app.use(express.static(path.join(__dirname, '../Frontend')));

// API Routes
app.use('/api/auth',          authRoute);
app.use('/api/clouds',        authenticate, cloudsRoute);
app.use('/api/vnf',           authenticate, vnfRoute);
app.use('/api/orchestration', authenticate, orchestrationRoute);
app.use('/api/yang',          authenticate, yangRoute);
app.use('/api/telemetry',     authenticate, telemetryRoute);

// Health
app.get('/api/health', (req, res) =>
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    persistence: db.getMode(),
    authRequired: env.AUTH_REQUIRED,
    adapters: cloudAdapters.getAdapterStatuses()
  })
);

// SPA fallback
app.get('*', (req, res) =>
  res.sendFile(path.join(__dirname, '../Frontend/index.html'))
);

app.use(errorHandler);

// Initialize persistence & telemetry engine
db.init().then(() => {
  telemetry.init(vnfCatalog.getInstances());
  if (require.main === module) {
    app.listen(PORT, () => {
      logger.info(`Multi-Cloud Orchestration listening on http://localhost:${PORT}`, {
        persistence: db.getMode(),
        authRequired: env.AUTH_REQUIRED
      });
    });
  }
});

module.exports = app;
