const field = (key, label, unit = '', required = false) => ({ key, label, unit, required });

const commonFields = [
  field('calibrationDate', 'Data da calibração'),
  field('temperature', 'Temperatura ambiente', '°C'),
  field('humidity', 'Umidade relativa', '%UR'),
  field('referenceStandard', 'Padrão de referência'),
  field('referenceCertificate', 'Certificado do padrão utilizado'),
  field('traceability', 'Rastreabilidade'),
  field('physicalCondition', 'Condição física do instrumento'),
  field('observations', 'Observações técnicas')
];

const resultFields = [
  field('conventionalValue', 'Valor convencional'),
  field('indicatedValue', 'Valor indicado'),
  field('error', 'Erro'),
  field('uncertainty', 'Incerteza de medição')
];

const gasFields = (gas, unit) => [
  field(`${gas}ConventionalValue`, `Valor convencional - ${gas.toUpperCase()}`, unit),
  field(`${gas}IndicatedValue`, `Valor indicado - ${gas.toUpperCase()}`, unit),
  field(`${gas}Error`, `Erro - ${gas.toUpperCase()}`, unit),
  field(`${gas}Uncertainty`, `±IE - ${gas.toUpperCase()}`, unit),
  field(`${gas}CoverageFactor`, `k - ${gas.toUpperCase()}`),
  field(`${gas}EffectiveDegrees`, `Veff - ${gas.toUpperCase()}`)
];

function detectorGasFields(name) {
  const normalized = name.toUpperCase();
  const fields = [...commonFields, field('gasStandards', 'Padrões de gases utilizados')];
  if (normalized.includes('3 GASES')) return fields.concat(gasFields('co', 'ppm'), gasFields('o2', '%vol'), gasFields('lel', '%LEL'));
  if (normalized.includes('6 GASES') || normalized.includes('8 GASES')) return fields.concat(gasFields('co', 'ppm'), gasFields('o2', '%vol'), gasFields('lel', '%LEL'), gasFields('h2s', 'ppm'), field('additionalGasResults', 'Resultados dos demais gases'));
  return fields.concat(gasFields('co', 'ppm'), gasFields('o2', '%vol'), gasFields('lel', '%LEL'), gasFields('h2s', 'ppm'));
}

function fieldsForEquipment(name) {
  const normalized = String(name || '').toUpperCase();
  if (normalized.includes('DETECTOR')) return detectorGasFields(name);
  if (normalized.includes('ANEM') || normalized.includes('VENTO')) return [...commonFields, field('referencePoints', 'Pontos de referência'), ...resultFields.map((item) => ({ ...item, unit: 'm/s' }))];
  if (normalized.includes('BARÔMETRO') || normalized.includes('BAROMETRO')) return [...commonFields, ...resultFields.map((item) => ({ ...item, unit: item.key === 'uncertainty' || item.key === 'error' ? 'hPa' : 'hPa' }))];
  if (normalized.includes('PH') || normalized.includes('ORP') || normalized.includes('CONDUTIVIDADE')) return [...commonFields, field('bufferSolutions', 'Soluções padrão utilizadas'), ...resultFields];
  if (normalized.includes('TEMPER') || normalized.includes('HIGRO') || normalized.includes('TERMO')) return [...commonFields, field('referencePoints', 'Pontos de referência'), ...resultFields.map((item) => ({ ...item, unit: '°C' }))];
  if (normalized.includes('LUX') || normalized.includes('FOTOMET') || normalized.includes('COR')) return [...commonFields, field('referencePoints', 'Pontos de referência'), ...resultFields];
  if (normalized.includes('DECIB') || normalized.includes('SONOMET') || normalized.includes('RUÍDO') || normalized.includes('RUIDO')) return [...commonFields, field('referencePoints', 'Pontos de referência'), ...resultFields.map((item) => ({ ...item, unit: 'dB' }))];
  if (normalized.includes('BOMBA') || normalized.includes('VAZÃO') || normalized.includes('VAZAO')) return [...commonFields, field('flowSetpoint', 'Vazão nominal', 'L/min'), ...resultFields.map((item) => ({ ...item, unit: 'L/min' }))];
  if (normalized.includes('ETILÔMETRO') || normalized.includes('ETILOMETRO')) return [...commonFields, field('alcoholStandard', 'Padrão de álcool', 'mg/L'), ...resultFields.map((item) => ({ ...item, unit: 'mg/L' }))];
  if (normalized.includes('PRESS') || normalized.includes('VACU') || normalized.includes('TORQ') || normalized.includes('DINAM')) return [...commonFields, field('referencePoints', 'Pontos de referência'), ...resultFields];
  if (normalized.includes('MULTÍMETRO') || normalized.includes('MULTIMETRO') || normalized.includes('FONTE')) return [...commonFields, field('measurementFunction', 'Grandeza/função avaliada'), field('referencePoints', 'Pontos de referência'), ...resultFields];
  if (normalized.includes('ESPESSURA') || normalized.includes('PAQUÍMETRO') || normalized.includes('PAQUIMETRO') || normalized.includes('TRENA')) return [...commonFields, field('referencePoints', 'Pontos de referência'), ...resultFields.map((item) => ({ ...item, unit: 'mm' }))];
  if (normalized.includes('RADIAÇÃO') || normalized.includes('RADIACAO')) return [...commonFields, field('referenceSource', 'Fonte de referência'), ...resultFields];
  return [...commonFields, ...resultFields];
}

function templateKeyForEquipment(name) {
  const normalized = String(name || '').toUpperCase();
  if (normalized.includes('DETECTOR')) return 'standard-detector-gases';
  if (normalized.includes('ANEM') || normalized.includes('VENTO')) return 'anemometer-base';
  return 'generic-imported';
}

function measurementConfigForEquipment(name) {
  if (String(name || '').toUpperCase().includes('DETECTOR') && String(name || '').toUpperCase().includes('4 GASES')) {
    return { defaultMeasurements: {
      temperature: '(23 ±5)ºC',
      humidity: '<80%UR',
      traceability: '- Gás Padrão CO - com validade até AGO/2028 - Lote 2611003 - Cilindro 826611 - Formis | - Gás Padrão O2 - com validade até AGO/2028 - Lote 2611003 - Cilindro 826611 - Formis | - Gás Padrão LEL - com validade até AGO/2028 - Lote 2611003 - Cilindro 826611 - Formis | - Gás Padrão H2S - com validade até AGO/2028 - Lote 2611003 - Cilindro 826611 - Formis',
      gasStandards: 'Gás Padrão CO | Gás Padrão O2 | Gás Padrão LEL | Gás Padrão H2S',
      coConventionalValue: '100 ppm', coIndicatedValue: '100 ppm', coError: '0 ppm', coUncertainty: '5%', coCoverageFactor: '2.00', coEffectiveDegrees: '>100',
      o2ConventionalValue: '18%', o2IndicatedValue: '18%', o2Error: '0%', o2Uncertainty: '5%', o2CoverageFactor: '2.00', o2EffectiveDegrees: '>100',
      lelConventionalValue: '50%', lelIndicatedValue: '50.0%', lelError: '0.0%', lelUncertainty: '5%', lelCoverageFactor: '2.00', lelEffectiveDegrees: '>100',
      h2sConventionalValue: '25 ppm', h2sIndicatedValue: '25 ppm', h2sError: '0 ppm', h2sUncertainty: '5%', h2sCoverageFactor: '2.00', h2sEffectiveDegrees: '>100'
    } };
  }
  return templateKeyForEquipment(name) === 'anemometer-base'
    ? { points: [1, 5, 10], columns: ['reference', 'reading', 'error', 'uncertainty', 'effectiveDegrees'], defaultMeasurements: { temperature: '(23 ±5)ºC', humidity: '<80%UR', traceability: 'Intensidade do Vento - Certificado de Calibração Nº S087661/2023 da K&L - Válido até 11/2027' }, defaultPoints: [
      { reference: '1,0', reading: '1,3', error: '0,3', uncertainty: '3,1', effectiveDegrees: '>100' },
      { reference: '5,0', reading: '5,2', error: '0,2', uncertainty: '3,1', effectiveDegrees: '>100' },
      { reference: '10,0', reading: '10,2', error: '0,2', uncertainty: '3,1', effectiveDegrees: '>100' }
    ] }
    : undefined;
}

module.exports = { fieldsForEquipment, templateKeyForEquipment, measurementConfigForEquipment };
