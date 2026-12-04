const TechnicalMeasurement = require('../models/TechnicalMeasurement');
const { normalizeOrderNumber } = require('../utils/formatters');

async function measurementsFromSynchronizedData(orderNumber) {
  const record = await TechnicalMeasurement.findOne({ orderNumber: normalizeOrderNumber(orderNumber) }).lean();
  return record?.measurements || {};
}

module.exports = { measurementsFromSynchronizedData };
