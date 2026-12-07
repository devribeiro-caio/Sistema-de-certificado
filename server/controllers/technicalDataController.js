const TechnicalMeasurement = require('../models/TechnicalMeasurement');
const { normalizeOrderNumber } = require('../utils/formatters');

async function syncTechnicalData(req, res, next) {
  try {
    const recordType = req.body.recordType === 'EQUIPMENT_BASE' ? 'EQUIPMENT_BASE' : 'ORDER';
    const orderNumber = recordType === 'EQUIPMENT_BASE' ? `BASE-${String(req.body.equipmentModel || '').trim()}` : normalizeOrderNumber(req.body.orderNumber);
    const measurements = req.body.measurements && typeof req.body.measurements === 'object' ? req.body.measurements : null;
    if (!orderNumber || !measurements || !Object.keys(measurements).length) return res.status(400).json({ error: 'Informe o numero da OS e os dados tecnicos extraidos.' });
    const record = await TechnicalMeasurement.findOneAndUpdate(
      { orderNumber },
      { $set: { orderNumber, recordType, equipmentModel: String(req.body.equipmentModel || '').trim(), measurements, sourceUpdatedAt: req.body.sourceUpdatedAt ? new Date(req.body.sourceUpdatedAt) : undefined, syncedAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return res.json({ orderNumber: record.orderNumber, fields: Object.keys(record.measurements || {}).length, syncedAt: record.syncedAt });
  } catch (error) { return next(error); }
}

module.exports = { syncTechnicalData };
