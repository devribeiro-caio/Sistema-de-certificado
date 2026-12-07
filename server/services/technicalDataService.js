const TechnicalMeasurement = require('../models/TechnicalMeasurement');
const { normalizeOrderNumber } = require('../utils/formatters');

async function measurementsFromSynchronizedData(orderNumber) {
  const record = await TechnicalMeasurement.findOne({ orderNumber: normalizeOrderNumber(orderNumber) }).lean();
  return record?.measurements || {};
}

async function measurementsFromSynchronizedBase(template) {
  const names = [template?.sourceDirectory, template?.equipmentModel?.name].filter(Boolean);
  if (!names.length) return {};
  const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]+/gi, ' ').trim().toUpperCase();
  const requested = new Set(names.map(normalize));
  const records = await TechnicalMeasurement.find({ recordType: 'EQUIPMENT_BASE' }).lean();
  const record = records.find((item) => requested.has(normalize(item.equipmentModel)));
  return record?.measurements || {};
}

module.exports = { measurementsFromSynchronizedBase, measurementsFromSynchronizedData };
