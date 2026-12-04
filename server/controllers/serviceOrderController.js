const { cacheMappedOrder, mapBlingOrder, resolveServiceOrder } = require('../services/blingService');
const { templateForOrder } = require('../services/templateService');
const { measurementsFromBaseModel, measurementsFromExcel } = require('../services/excelCertificateService');

async function getServiceOrder(req, res, next) {
  try {
    const order = await resolveServiceOrder(req.params.number);
    if (!order) return res.status(404).json({ error: 'OS nao encontrada no Bling nem no cache local. Confira o numero e se a ordem existe no modulo de Servicos do Bling.' });
    const template = await templateForOrder(order.equipment);
    if (!template) return res.status(422).json({ error: `Nao existe modelo de certificado ativo para ${order.equipment.modelCode}.` });
    const baseMeasurements = measurementsFromBaseModel(
      template.equipmentModel?.name || order.equipment.modelName,
      template.sourceDirectory || template.equipmentModel?.sourceDirectory
    );
    const excelMeasurements = measurementsFromExcel(order.number);
    return res.json({ order, template, suggestedMeasurements: { ...baseMeasurements, ...(order.measurementDefaults || {}), ...excelMeasurements } });
  } catch (error) { return next(error); }
}

async function syncServiceOrder(req, res, next) {
  try {
    const order = await cacheMappedOrder(mapBlingOrder(req.body, req.body.number), 'MANUAL');
    return res.status(201).json(await order.populate('customer'));
  } catch (error) { return next(error); }
}

module.exports = { getServiceOrder, syncServiceOrder };
