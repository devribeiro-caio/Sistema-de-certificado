const { cacheMappedOrder, mapBlingOrder, resolveServiceOrder } = require('../services/blingService');
const { templateForOrder } = require('../services/templateService');
const { measurementsFromBaseModel, measurementsFromExcel } = require('../services/excelCertificateService');
const Certificate = require('../models/Certificate');
const ServiceOrder = require('../models/ServiceOrder');
const { normalizeOrderNumber } = require('../utils/formatters');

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

async function deleteServiceOrder(req, res, next) {
  try {
    const number = normalizeOrderNumber(req.params.number);
    const order = await ServiceOrder.findOne({ number });
    if (!order) return res.status(404).json({ error: 'OS nao encontrada na base local.' });
    const certificates = await Certificate.countDocuments({ serviceOrder: order._id });
    if (certificates) return res.status(409).json({ error: 'Nao e possivel excluir esta OS porque ja existem certificados vinculados a ela.' });
    await ServiceOrder.deleteOne({ _id: order._id });
    return res.json({ message: `OS ${number} excluida da base local.` });
  } catch (error) { return next(error); }
}

module.exports = { deleteServiceOrder, getServiceOrder, syncServiceOrder };
