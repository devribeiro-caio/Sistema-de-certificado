const TechnicalMeasurement = require('../models/TechnicalMeasurement');
const { normalizeOrderNumber } = require('../utils/formatters');

async function measurementsFromSynchronizedData(orderNumber) {
  const record = await TechnicalMeasurement.findOne({ orderNumber: normalizeOrderNumber(orderNumber) }).lean();
  return record?.measurements || {};
}

async function measurementsFromSynchronizedBase(template) {
  const names = [template?.sourceDirectory, template?.equipmentModel?.name].filter(Boolean);
  if (!names.length) return {};
  const record = await TechnicalMeasurement.findOne({ recordType: 'EQUIPMENT_BASE', equipmentModel: { $in: names } }).lean();
  return record?.measurements || {};
}

module.exports = { measurementsFromSynchronizedBase, measurementsFromSynchronizedData };
