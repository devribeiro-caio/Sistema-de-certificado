const { measurementsFromBaseModel, measurementsFromExcel } = require('./excelCertificateService');
const { measurementsFromSynchronizedBase, measurementsFromSynchronizedData } = require('./technicalDataService');

function hasValue(value) {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

async function resolveMeasurements(order, template, current = {}) {
  const base = measurementsFromBaseModel(
    template?.equipmentModel?.name || order?.equipment?.modelName,
    template?.sourceDirectory || template?.equipmentModel?.sourceDirectory
  );
  const excel = measurementsFromExcel(order?.number);
  const synchronized = await measurementsFromSynchronizedData(order?.number);
  const synchronizedBase = await measurementsFromSynchronizedBase(template);
  const defaults = order?.measurementDefaults || {};
  const templateDefaults = template?.measurementConfig?.defaultMeasurements || {};
  return { ...templateDefaults, ...base, ...synchronizedBase, ...synchronized, ...defaults, ...excel, ...current };
}

function missingRequiredFields(template, measurements) {
  return (template?.measurementFields || []).filter((field) => field.required && !hasValue(measurements?.[field.key]));
}

module.exports = { missingRequiredFields, resolveMeasurements };
