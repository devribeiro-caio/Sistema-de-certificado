const axios = require('axios');
const Customer = require('../models/Customer');
const ServiceOrder = require('../models/ServiceOrder');
const { getAccessToken } = require('./blingOAuthService');
const { normalizeOrderNumber } = require('../utils/formatters');

function integrationError(message, statusCode = 500) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function firstNonEmpty(...values) {
  return values.find((value) => value !== undefined && value !== null && String(value).trim() !== '') ?? '';
}

function formatCustomerAddress(customer) {
  const rawAddress = customer?.endereco || customer?.enderecoCompleto || customer?.address || {};
  const address = Array.isArray(rawAddress) ? rawAddress[0] || {} : rawAddress;
  if (typeof address === 'string') return address.trim();
  return [
    firstNonEmpty(address.logradouro, address.endereco, address.rua),
    firstNonEmpty(address.numero),
    firstNonEmpty(address.complemento),
    firstNonEmpty(address.bairro),
    firstNonEmpty(address.municipio, address.cidade),
    firstNonEmpty(address.uf, address.estado),
    address.cep ? `CEP ${address.cep}` : ''
  ].filter(Boolean).join(', ');
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
}

function formatBlingDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${String(value.getUTCDate()).padStart(2, '0')}/${String(value.getUTCMonth() + 1).padStart(2, '0')}/${value.getUTCFullYear()}`;
  }
  const text = String(value ?? '').trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const date = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})\b/);
  if (date) return `${date[1].padStart(2, '0')}/${date[2].padStart(2, '0')}/${date[3].length === 2 ? `20${date[3]}` : date[3]}`;
  return '';
}

function extractBlingCalibrationDate(source) {
  const explicitKeys = /^(dataCalibracao|dataDaCalibracao|dataDeCalibracao|dataExecucao|dataRealizacao|dataConclusao|dataFinalizacao|dataServico)$/i;
  const visit = (value) => {
    if (!value || typeof value !== 'object') return '';
    for (const [key, child] of Object.entries(value)) {
      if (explicitKeys.test(key)) {
        const date = formatBlingDate(child);
        if (date) return date;
      }
      const nested = visit(child);
      if (nested) return nested;
    }
    return '';
  };
  const fromFields = visit(source);
  if (fromFields) return fromFields;
  const text = [source.observacoes, source.observacao, source.observacoesInternas, source.informacoesAdicionais]
    .filter(Boolean).join(' ');
  const match = text.match(/(?:data\s+(?:da|de)\s+calibra(?:ção|cao|do)|calibra(?:ção|cao|do)\s+em)\s*[:=-]?\s*([0-9]{1,2}[/-][0-9]{1,2}[/-][0-9]{2,4})/i);
  return match ? formatBlingDate(match[1]) : '';
}

function extractBlingMeasurementDefaults(source) {
  const nestedValue = (pattern, value = source) => {
    if (!value || typeof value !== 'object') return '';
    for (const [key, child] of Object.entries(value)) {
      if (pattern.test(key) && (typeof child === 'string' || typeof child === 'number')) return String(child);
      const nested = nestedValue(pattern, child);
      if (nested) return nested;
    }
    return '';
  };
  const traceability = firstNonEmpty(
    source.rastreabilidade,
    source.traceabilidade,
    source.rastreabilidadeCalibracao,
    source.padraoRastreabilidade,
    source.padraoReferencia?.rastreabilidade,
    nestedValue(/rastreabilidade|traceabilidade/i)
  );
  const referenceStandard = firstNonEmpty(source.padraoReferencia, source.padrao, source.standard, source.referenceStandard);
  const referenceCertificate = firstNonEmpty(source.certificadoPadrao, source.certificadoDoPadrao, source.certificadoReferencia, source.referenceCertificate);
  const text = firstNonEmpty(source.observacoes, source.observacao, source.descricao, source.informacoesAdicionais);
  const read = (pattern) => { const match = String(text).match(pattern); return match ? match[1].trim() : ''; };
  return {
    traceability: String(traceability || read(/(?:rastreabilidade|traceabilidade)\s*[:=-]\s*([^;\n|]+)/i)).trim(),
    referenceStandard: String(referenceStandard || read(/(?:padr[aã]o\s+de\s+refer[eê]ncia|padr[aã]o)\s*[:=-]\s*([^;\n|]+)/i)).trim(),
    referenceCertificate: String(referenceCertificate || read(/(?:certificado\s+(?:do\s+)?padr[aã]o|certificado\s+de\s+refer[eê]ncia)\s*[:=-]\s*([^;\n|]+)/i)).trim()
  };
}

async function findBlingProduct(baseUrl, code) {
  const normalizedCode = String(code || '').trim();
  if (!normalizedCode) return null;
  try {
    const payload = await blingGet(
      `${baseUrl}/produtos`,
      { codigo: normalizedCode, pagina: 1, limite: 20 },
      'consultar o produto do equipamento'
    );
    const products = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
    return products.find((product) => String(product?.codigo || '').trim() === normalizedCode) || products[0] || null;
  } catch (_) {
    return null;
  }
}

async function findBlingContact(baseUrl, contactId) {
  if (!contactId) return null;
  try {
    const payload = await blingGet(`${baseUrl}/contatos/${encodeURIComponent(String(contactId))}`, undefined, 'consultar os dados do cliente');
    return payload?.data || payload || null;
  } catch (_) {
    return null;
  }
}

function mapBlingOrder(payload, requestedNumber) {
  const source = payload?.data || payload || {};
  const customer = source.contato || source.cliente || {};
  const services = asArray(source.servicos);
  const parts = asArray(source.pecas);
  const legacyItems = asArray(source.itens || source.equipamentos);
  const linkedProduct = source.produtoBling || {};

  const serviceProductCode = firstNonEmpty(...services.map((line) => line?.produto?.codigo));
  const partProductCode = firstNonEmpty(...parts.map((line) => line?.produto?.codigo));
  const serviceLineCode = firstNonEmpty(...services.map((line) => line?.codigoProduto || line?.codigo));
  const partLineCode = firstNonEmpty(...parts.map((line) => line?.codigoProduto || line?.codigo));
  const serviceDescription = firstNonEmpty(...services.map((line) => firstNonEmpty(
    line?.descricao,
    line?.nome,
    line?.servico?.descricao,
    line?.produto?.descricao,
    line?.produto?.nome
  )), linkedProduct.descricao, linkedProduct.nome, linkedProduct.descricaoCurta, linkedProduct.modelo);
  const partDescription = firstNonEmpty(...parts.map((line) => firstNonEmpty(
    line?.descricao,
    line?.nome,
    line?.peca?.descricao,
    line?.produto?.descricao,
    line?.produto?.nome
  )));
  const equipment = source.equipamento;
  const equipmentText = typeof equipment === 'string'
    ? equipment
    : firstNonEmpty(equipment?.descricao, equipment?.nome, equipment?.modelo, serviceDescription, partDescription, source.descricaoEquipamento, source.nomeEquipamento, source.descricaoServico, source.descricao, source.titulo);
  const equipmentObjectCode = typeof equipment === 'object' && equipment
    ? firstNonEmpty(equipment.codigo, equipment.codigoModelo, equipment.referencia)
    : '';
  const legacyItem = legacyItems[0] || {};
  const legacyProduct = legacyItem.produto || {};
  const rawModelCode = firstNonEmpty(
    serviceProductCode,
    partProductCode,
    serviceLineCode,
    partLineCode,
    equipmentObjectCode,
    source.codigoEquipamento,
    source.codigoProduto,
    source.codigo,
    legacyProduct.codigo,
    legacyItem.codigo,
    legacyItem.modelo,
    source.modelo,
    source.descricaoEquipamento,
    source.nomeEquipamento,
    source.descricaoServico,
    source.descricao,
    source.titulo,
    linkedProduct.codigo,
    equipmentText
  );
  const textualModelCode = [
    serviceDescription,
    partDescription,
    equipmentText,
    source.modelo,
    legacyItem.modelo,
    rawModelCode
  ].find((value) => value && !/^\d+$/.test(String(value).trim()));
  const modelCode = firstNonEmpty(textualModelCode, rawModelCode);
  const modelName = firstNonEmpty(
    equipmentText,
    serviceDescription,
    partDescription,
    legacyProduct.descricao,
    legacyProduct.nome,
    legacyItem.descricao,
    legacyItem.nome,
    source.modelo,
    source.descricao
  );
  const serviceOrderId = firstNonEmpty(source.id, source.idOrdemServico);
  const measurementDefaults = extractBlingMeasurementDefaults({ ...source, ...linkedProduct });
  const calibrationDate = extractBlingCalibrationDate(source);
  if (calibrationDate) measurementDefaults.calibrationDate = calibrationDate;

  return {
    number: normalizeOrderNumber(firstNonEmpty(source.numero, source.numeroOrdem, requestedNumber)),
    blingId: String(serviceOrderId),
    customer: {
      externalId: String(firstNonEmpty(customer.id, customer.codigo)),
      legalName: firstNonEmpty(customer.nome, customer.razaoSocial, 'Cliente sem nome'),
      tradeName: firstNonEmpty(customer.fantasia),
      document: firstNonEmpty(customer.numeroDocumento, customer.documento, customer.cnpj, customer.cpf),
      address: formatCustomerAddress(customer),
      email: firstNonEmpty(customer.email),
      phone: firstNonEmpty(customer.telefone, customer.celular)
    },
    equipment: {
      modelCode: String(modelCode),
      modelName: String(modelName),
      serialNumber: String(firstNonEmpty(
        source.numeroSerieEquipamento,
        source.numeroSerie,
        source.serie,
        equipment?.numeroSerie,
        equipment?.numeroSerieEquipamento,
        equipment?.serie,
        equipment?.serialNumber,
        legacyItem.numeroSerie,
        legacyItem.serie,
        legacyProduct.numeroSerie,
        linkedProduct.numeroSerie
      )),
      description: String(firstNonEmpty(equipmentText, serviceDescription, partDescription, legacyItem.descricao, source.descricao))
    },
    receivingObservation: String(firstNonEmpty(source.observacoes, source.observacao, source.observacoesInternas)),
    measurementDefaults,
    openedAt: firstNonEmpty(source.data, source.dataAbertura, source.dataEmissao) || new Date(),
    rawBling: source
  };
}

async function cacheMappedOrder(mapped, source = 'BLING') {
  if (!mapped.number) throw integrationError('A OS recebida nao possui numero.', 422);
  if (!mapped.equipment?.modelCode) {
    throw integrationError('A OS do Bling nao possui codigo/modelo do equipamento em equipamento, servicos ou pecas.', 422);
  }

  const customerData = { ...mapped.customer };
  for (const field of ['externalId', 'tradeName', 'document', 'email', 'phone']) {
    if (!customerData[field]) delete customerData[field];
  }

  let customer;
  const customerQuery = customerData.externalId
    ? { externalId: customerData.externalId }
    : customerData.email
      ? { email: customerData.email }
      : null;

  if (customerQuery) {
    customer = await Customer.findOneAndUpdate(
      customerQuery,
      { $set: customerData },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  } else {
    customer = await Customer.create(customerData);
  }

  return ServiceOrder.findOneAndUpdate(
    { number: mapped.number },
    { $set: { blingId: mapped.blingId, customer: customer._id, equipment: mapped.equipment, measurementDefaults: mapped.measurementDefaults || {}, receivingObservation: mapped.receivingObservation || '', openedAt: mapped.openedAt, rawBling: mapped.rawBling, source } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
}

function apiError(error, action) {
  const status = error.response?.status;
  if (status === 401) {
    return integrationError('O Bling recusou o access token. Reconecte a integracao em /api/bling/oauth/start; se estiver usando token manual, troque-o por OAuth.', 401);
  }
  if (status === 403) {
    return integrationError('O Bling negou permissao para consultar ordens de servico. Confira as permissoes/escopos da aplicacao e autorize novamente.', 403);
  }
  if (status === 404) {
    return integrationError(`O Bling retornou 404 ao ${action}. Confira a versao/base da API e o ID retornado pela listagem.`, 502);
  }
  if (status) return integrationError(`Falha ao ${action} no Bling (HTTP ${status}).`, 502);
  return integrationError(`Nao foi possivel comunicar com a API do Bling ao ${action}. ${error.message || ''}`.trim(), 502);
}

async function blingGet(url, params, action) {
  let accessToken = await getAccessToken();
  if (!accessToken) {
    throw integrationError('Integracao Bling sem credenciais. Configure o OAuth e conecte em /api/bling/oauth/start.', 503);
  }
  const options = (token) => ({
    params,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'enable-jwt': '1' },
    timeout: 15000
  });

  try {
    const response = await axios.get(url, options(accessToken));
    return response.data;
  } catch (error) {
    if (error.response?.status !== 401) throw apiError(error, action);
    try {
      accessToken = await getAccessToken({ forceRefresh: true });
    } catch (refreshError) {
      throw refreshError;
    }
    try {
      const response = await axios.get(url, options(accessToken));
      return response.data;
    } catch (retryError) {
      throw apiError(retryError, action);
    }
  }
}

async function resolveServiceOrder(number) {
  const normalizedNumber = normalizeOrderNumber(number);
  const cached = await ServiceOrder.findOne({ number: normalizedNumber }).populate('customer');
  const cachedCode = String(cached?.equipment?.modelCode || '').trim();
  const cachedSerial = String(cached?.equipment?.serialNumber || '').trim();
  // Reconsulta OS antigas que foram armazenadas antes da extração de
  // rastreabilidade. Depois que o dado existir no cache, evita nova chamada.
  if (cached && cachedCode && !/^\d+$/.test(cachedCode) && cachedSerial && cached.measurementDefaults?.traceability && cached.customer?.document && cached.customer?.address) return cached;

  const baseUrl = (process.env.BLING_BASE_URL || 'https://api.bling.com.br/Api/v3').replace(/\/+$/, '');
  const listPayload = await blingGet(
    `${baseUrl}/ordens/servico`,
    { numero: normalizedNumber, pagina: 1, limite: 100 },
    'consultar a lista de ordens de servico'
  );
  const orders = Array.isArray(listPayload?.data)
    ? listPayload.data
    : Array.isArray(listPayload)
      ? listPayload
      : [];
  const match = orders.find((item) => normalizeOrderNumber(item?.numero) === normalizedNumber);
  if (!match) return null;

  const blingId = firstNonEmpty(match.id, match.idOrdemServico);
  if (!blingId) throw integrationError('O Bling encontrou a OS, mas nao retornou o ID necessario para consultar os detalhes.', 502);

  const detailPayload = await blingGet(
    `${baseUrl}/ordens/servico/${encodeURIComponent(String(blingId))}`,
    undefined,
    'consultar os detalhes da ordem de servico'
  );
  let mapped = mapBlingOrder(detailPayload, normalizedNumber);
  if ((!mapped.customer.address || !mapped.customer.document) && mapped.customer.externalId) {
    const contact = await findBlingContact(baseUrl, mapped.customer.externalId);
    if (contact) {
      const source = detailPayload?.data || detailPayload || {};
      mapped = mapBlingOrder({ ...source, contato: { ...(source.contato || {}), ...contact } }, normalizedNumber);
    }
  }
  if (/^\d+$/.test(String(mapped.equipment?.modelCode || '').trim())) {
    const product = await findBlingProduct(baseUrl, mapped.equipment.modelCode);
    if (product) {
      const source = detailPayload?.data || detailPayload || {};
      mapped = mapBlingOrder({ ...source, produtoBling: product }, normalizedNumber);
    }
  }
  if (!mapped.blingId) mapped.blingId = String(blingId);
  return (await cacheMappedOrder(mapped, 'BLING')).populate('customer');
}

module.exports = { cacheMappedOrder, mapBlingOrder, resolveServiceOrder };
