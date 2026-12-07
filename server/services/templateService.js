const EquipmentModel = require('../models/EquipmentModel');
const CertificateTemplate = require('../models/CertificateTemplate');
const { normalizeOrderNumber } = require('../utils/formatters');

function variants(value) {
  const text = normalizeOrderNumber(value);
  if (!text) return [];
  const withoutAccents = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return [...new Set([text, withoutAccents])];
}

function searchKey(value) {
  const stopWords = new Set(['A', 'AS', 'O', 'OS', 'DE', 'DO', 'DA', 'DOS', 'DAS', 'E', 'PARA', 'COM', 'UM', 'UMA']);
  const valueVariants = variants(value);
  const base = valueVariants[1] || valueVariants[0] || '';
  return base
    .replace(/[^A-Z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !stopWords.has(word))
    .join(' ');
}

function gasCount(value) {
  const match = searchKey(value).match(/(?:DETECTOR\s+)?(?:DE\s+)?([3468])\s+GASES?/);
  return match ? Number(match[1]) : 0;
}

async function templateForModelCode(modelCode) {
  const values = variants(modelCode);
  if (!values.length || values.every((value) => /^\d+$/.test(value))) return null;
  const model = await EquipmentModel.findOne({ $or: values.flatMap((value) => [{ code: value }, { aliases: value }]), active: true });
  if (!model) return null;
  return CertificateTemplate.findOne({ equipmentModel: model._id, active: true }).populate('equipmentModel');
}

async function templateForOrder(equipment = {}) {
  const candidates = [equipment.modelCode, equipment.modelName, equipment.description]
    .flatMap((value) => variants(value))
    .filter((value, index, all) => !/^\d+$/.test(value) && all.indexOf(value) === index);
  for (const candidate of candidates) {
    const template = await templateForModelCode(candidate);
    if (template) return template;
  }

  const searchableText = searchKey(candidates.join(' '));
  if (searchableText) {
    const models = await EquipmentModel.find({ active: true }).lean();
    const requestedGasCount = gasCount(searchableText);
    const isBreathalyzer = searchableText.includes('BAFOMETRO') && searchableText.includes('ETILOMETRO');
    const ranked = models
      .map((model) => {
        const aliases = [model.code, model.name, ...(model.aliases || [])]
          .flatMap((value) => variants(value))
          .filter((value) => value.length > 2 && !/^\d+$/.test(value));
        const match = aliases
          .map((alias) => searchKey(alias))
          .filter((alias) => alias.length > 3 && searchableText.includes(alias));
        const modelWords = searchKey(`${model.code} ${model.name}`).split(/\s+/).filter((word) => word.length > 3);
        const wordMatches = modelWords.filter((word) => searchableText.includes(word));
        const modelGasCount = gasCount(`${model.code} ${model.name} ${aliases.join(' ')}`);
        const gasBonus = requestedGasCount && modelGasCount === requestedGasCount ? 1000 : 0;
        const exactPhraseBonus = match.some((alias) => alias.includes('GASES')) ? 300 : 0;
        const breathalyzerBonus = isBreathalyzer && searchKey(`${model.code} ${model.name}`).includes('ETILOMETRO') ? 2000 : 0;
        const phraseScore = match.length ? Math.max(...match.map((alias) => alias.length)) : 0;
        const wordScore = wordMatches.length * 20;
        return { model, score: wordMatches.length ? breathalyzerBonus + gasBonus + exactPhraseBonus + Math.max(phraseScore, wordScore) : 0 };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);
    for (const item of ranked) {
      const template = await CertificateTemplate.findOne({ equipmentModel: item.model._id, active: true }).populate('equipmentModel');
      if (template) return template;
    }
  }
  return null;
}

module.exports = { templateForModelCode, templateForOrder };
