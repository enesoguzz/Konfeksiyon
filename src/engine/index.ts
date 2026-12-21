/** Oyun motorunun dış API'si. UI sadece buradan import etmeli. */
export * from './types';
export * from './data/catalog';
export { EVENTS } from './data/events';
export {
  newGame, advanceDay, advanceDays, applyAction, summary, SAVE_VERSION, DEFAULT_COMPANY_NAME,
  lotMaterialCost, missingMaterialCost, particiCapacity, trainingCost, bonusCost, wageRatio,
} from './game';
export { INVESTMENTS } from './data/investments';
export { GOALS, WIN_NET_WORTH, realNetWorth } from './data/goals';
export { nextGoal, upgradeRequirements } from './goals';
export {
  dateLabel,
  formatTL,
  formatTLShort,
  materialPrice,
  productMarketPrice,
  productMaterialCost,
  workerMonthlyCost,
  seasonFactor,
} from './helpers';
export { estimatedDailyOutput, readyForOrder, missingMaterials, lotMaterialNeeds, defectRate } from './production';
export { stageCapacity, avgMorale, moraleTarget, expectedWage } from './workers';
export {
  factoringQuote, factoringBlocker, factoringLimit, factoredOutstanding, maxLoan, monthlyPayroll, dailyOverhead, totalDebt,
  taxableProfit, investmentsMonthlyCost, CORPORATE_TAX_RATE, TAX_PERIOD_DAYS,
} from './finance';
export { orderValue, offerEstimate, orderCutQuantity, reservedStock, freeStock, dailyOutputFor, type OfferEstimate } from './orders';
export { SITES, FACTORY_SITES, STORE_SITES, siteDefById, ONLINE_CHANNEL, BRAND_LAUNCH_COST, BRAND_MIN_LEVEL } from './data/sites';
export {
  siteBlocker, siteSetupCost, siteMonthlyCost, siteUnitCost, siteDailyCapacity, inTransit, openSites,
  OUTSOURCE_MIN_LEVEL, outsourceUnitCost, outsourceDays,
} from './sites';
export { brandChannels, brandMarkup, channelDemand, PRICE_TIERS, type BrandChannel } from './brand';
