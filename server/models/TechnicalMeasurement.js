const mongoose = require('mongoose');

const technicalMeasurementSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true, unique: true, index: true, uppercase: true, trim: true },
  recordType: { type: String, enum: ['ORDER', 'EQUIPMENT_BASE'], default: 'ORDER', index: true },
  equipmentModel: { type: String, trim: true },
  measurements: { type: mongoose.Schema.Types.Mixed, required: true },
  sourceUpdatedAt: Date,
  syncedAt: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model('TechnicalMeasurement', technicalMeasurementSchema);
