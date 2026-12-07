const { measurementsFromBaseModel, measurementsFromExcel } = require('./excelCertificateService');
const { measurementsFromSynchronizedBase, measurementsFromSynchronizedData } = require('./technicalDataService');

function hasValue(value) {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

function normalizeCalibrationDate(value) {
  const text = String(value ?? '').trim();
  const legacy = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2})$/);
  if (legacy) return `${legacy[2].padStart(2, '0')}/${legacy[1].padStart(2, '0')}/20${legacy[3]}`;
  return text;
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
  const observations = [resolved.observations, defaults.observations, excel.observations, synchronized.observations, base.observations]
    .map((value) => String(value ?? '').trim())
    .filter(Boolean);
  if (observations.length) resolved.observations = [...new Set(observations)].join(' | ');
  // A data do modelo/OS local vem do valor interno do Excel. Não deixe uma
  // cópia sincronizada antiga, formatada como mm/d/yy, sobrescrevê-la.
  // A data do modelo-base é apenas um exemplo e nunca representa a calibração
  // do equipamento localizado. Só aceitamos a data do Excel da OS, do registro
  // técnico da própria OS ou uma edição manual feita na tela.
  if (excel.calibrationDate) resolved.calibrationDate = excel.calibrationDate;
  else if (synchronized.calibrationDate) resolved.calibrationDate = synchronized.calibrationDate;
  else if (defaults.calibrationDate) resolved.calibrationDate = defaults.calibrationDate;
  else if (current.calibrationDate) resolved.calibrationDate = current.calibrationDate;
  else delete resolved.calibrationDate;
  if (resolved.calibrationDate) resolved.calibrationDate = normalizeCalibrationDate(resolved.calibrationDate);
  return resolved;
}

function missingRequiredFields(template, measurements) {
  return (template?.measurementFields || []).filter((field) => field.required && !hasValue(measurements?.[field.key]));
}

module.exports = { missingRequiredFields, resolveMeasurements };
