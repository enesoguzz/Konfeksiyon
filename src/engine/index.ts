/** Oyun motorunun dış API'si. UI sadece buradan import etmeli. */
export * from './types';
export * from './data/catalog';
export { EVENTS } from './data/events';
export { newGame, advanceDay, advanceDays, applyAction, summary, SAVE_VERSION } from './game';
export {
  dateLabel,
  formatTL,
  formatTLShort,
  materialPrice,
  productMarketPrice,
  productMaterialCost,
  workerMonthlyCost,
} from './helpers';
export { estimatedDailyOutput, readyForOrder, missingMaterials, lotMaterialNeeds, defectRate } from './production';
export { stageCapacity, avgMorale } from './workers';
export { factoringQuote, maxLoan, monthlyPayroll, dailyOverhead, totalDebt } from './finance';
export { orderValue } from './orders';
export { SITES, FACTORY_SITES, STORE_SITES, siteDefById, ONLINE_CHANNEL, BRAND_LAUNCH_COST, BRAND_MIN_LEVEL } from './data/sites';
export { siteBlocker, siteSetupCost, siteMonthlyCost, siteUnitCost, siteDailyCapacity, inTransit, openSites } from './sites';
export { brandChannels, brandMarkup, channelDemand, type BrandChannel } from './brand';
