const crypto = require('crypto');
const Certificate = require('../models/Certificate');
const ServiceOrder = require('../models/ServiceOrder');
const { templateForOrder } = require('../services/templateService');
const { certificateScope, normalizeOrderNumber } = require('../utils/formatters');
const { streamCertificatePdf } = require('../utils/certificatePdf');
const { missingRequiredFields, resolveMeasurements } = require('../services/measurementService');

async function listCertificates(req, res, next) {
  try { return res.json(await Certificate.find(certificateScope(req.user)).sort({ issuedAt: -1 }).populate('customer serviceOrder')); } catch (error) { return next(error); }
}

async function deleteCertificate(req, res, next) {
  try {
    const certificate = await Certificate.findById(req.params.id);
    if (!certificate) return res.status(404).json({ error: 'Certificado nao encontrado.' });
    const serviceOrderId = certificate.serviceOrder;
    await Certificate.deleteOne({ _id: certificate._id });
    const remaining = await Certificate.countDocuments({ serviceOrder: serviceOrderId });
    if (!remaining) await ServiceOrder.deleteOne({ _id: serviceOrderId });
    return res.json({ message: 'Certificado excluido. A OS local foi removida quando nao havia outro certificado vinculado.' });
  } catch (error) { return next(error); }
}

async function reprocessCertificate(req, res, next) {
  try {
    const certificate = await Certificate.findById(req.params.id).populate('serviceOrder customer');
    if (!certificate) return res.status(404).json({ error: 'Certificado nao encontrado.' });
    const template = await templateForOrder(certificate.serviceOrder.equipment);
    if (!template) return res.status(422).json({ error: 'Nao foi possivel localizar o template do equipamento desta OS.' });
    const measurements = await resolveMeasurements(certificate.serviceOrder, template, {});
    const missing = missingRequiredFields(template, measurements);
    if (missing.length) return res.status(400).json({ error: `Nao foi possivel completar: ${missing.map((field) => field.label).join(', ')}.` });
    certificate.customer = certificate.serviceOrder.customer;
    certificate.measurements = measurements;
    certificate.templateSnapshot = { title: template.title, revision: template.revision, templateKey: template.templateKey, sourceDirectory: template.sourceDirectory, introText: template.introText, measurementConfig: template.measurementConfig, measurementFields: template.measurementFields };
    await certificate.save();
    return res.json(await certificate.populate('issuedBy'));
  } catch (error) { return next(error); }
}

async function issueCertificate(req, res, next) {
  try {
    const order = await ServiceOrder.findOne({ number: normalizeOrderNumber(req.body.orderNumber) }).populate('customer');
    if (!order) return res.status(404).json({ error: 'OS nao encontrada.' });
    const edits = req.body.orderEdits || {};
    const template = await templateForOrder({ ...order.equipment.toObject?.(), ...order.equipment, ...edits });
    if (!template) return res.status(422).json({ error: `Nao existe certificado cadastrado para o modelo ${order.equipment.modelCode}.` });
    const measurements = await resolveMeasurements(order, template, req.body.measurements || {});
    const missing = missingRequiredFields(template, measurements);
    if (missing.length) return res.status(400).json({ error: `Preencha: ${missing.map((field) => field.label).join(', ')}.` });
    const hasTechnicalData = Object.values(measurements).some((value) => String(value ?? '').trim());
    if (!hasTechnicalData) return res.status(400).json({ error: 'Nenhum dado tecnico foi carregado para esta OS. Sincronize os modelos/Excel no servidor ou preencha os resultados antes de emitir.' });
    const equipment = {
      modelCode: String(edits.modelCode || template.equipmentModel?.code || order.equipment.modelCode).trim().toUpperCase(),
      modelName: String(edits.modelName || template.equipmentModel?.name || order.equipment.modelName || '').trim(),
      manufacturer: String(edits.manufacturer || order.equipment.manufacturer || '').trim(),
      serialNumber: String(edits.serialNumber || order.equipment.serialNumber || '').trim(),
      description: String(edits.description || order.equipment.description || '').trim()
    };
    const year = new Date().getFullYear();
    const sequence = String((await Certificate.countDocuments({ issuedAt: { $gte: new Date(`${year}-01-01`) } })) + 1).padStart(5, '0');
    const certificate = await Certificate.create({
      certificateNumber: `FOR-${year}-${sequence}`,
      publicCode: crypto.randomBytes(7).toString('hex').toUpperCase(),
      serviceOrder: order._id,
      customer: order.customer._id,
      equipment,
      templateSnapshot: { title: template.title, revision: template.revision, templateKey: template.templateKey, sourceDirectory: template.sourceDirectory, introText: template.introText, measurementConfig: template.measurementConfig, measurementFields: template.measurementFields },
      measurements,
      notes: req.body.notes || '',
      issuedBy: req.user._id
    });
    return res.status(201).json(await certificate.populate('customer serviceOrder'));
  } catch (error) { return next(error); }
}

async function findCertificate(id, user) {
  return Certificate.findOne({ _id: id, ...certificateScope(user) }).populate('customer serviceOrder issuedBy');
}

async function getCertificate(req, res, next) {
  try {
    const certificate = await findCertificate(req.params.id, req.user);
    if (!certificate) return res.status(404).json({ error: 'Certificado nao encontrado.' });
    return res.json(certificate);
  } catch (error) { return next(error); }
}

async function downloadCertificatePdf(req, res, next) {
  try {
    const certificate = await findCertificate(req.params.id, req.user);
    if (!certificate) return res.status(404).json({ error: 'Certificado nao encontrado.' });
    return streamCertificatePdf(certificate, res);
  } catch (error) { return next(error); }
}

module.exports = { deleteCertificate, downloadCertificatePdf, getCertificate, issueCertificate, listCertificates, reprocessCertificate };
