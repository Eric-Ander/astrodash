const express = require('express');
const path = require('path');
const router = express.Router();
const forecastLogService = require(path.join(global.appRoot, 'services', 'forecastLogService'));

router.get('/data', async (req, res) => {
  try {
    const lat = parseFloat(req.query.lat);
    const lon = parseFloat(req.query.lon);

    if (isNaN(lat) || isNaN(lon)) {
      return res.status(400).json({ error: 'lat and lon are required' });
    }

    const data = forecastLogService.getAccuracyData(lat, lon, 90);
    res.json(data);
  } catch (error) {
    console.error('Forecast accuracy card error:', error);
    res.status(500).json({ error: 'Failed to load accuracy data' });
  }
});

module.exports = router;
