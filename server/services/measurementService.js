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
  const resolved = { ...templateDefaults, ...base, ...synchronizedBase, ...synchronized, ...defaults, ...excel, ...current };
  // A data do modelo/OS local vem do valor interno do Excel. Não deixe uma
  // cópia sincronizada antiga, formatada como mm/d/yy, sobrescrevê-la.
  if (excel.calibrationDate) resolved.calibrationDate = excel.calibrationDate;
  else if (base.calibrationDate) resolved.calibrationDate = base.calibrationDate;
  return resolved;
}

function missingRequiredFields(template, measurements) {
  return (template?.measurementFields || []).filter((field) => field.required && !hasValue(measurements?.[field.key]));
}

module.exports = { missingRequiredFields, resolveMeasurements };
