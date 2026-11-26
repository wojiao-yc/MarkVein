export const normalizeLocale = locale => /^en(?:-|$)/i.test(String(locale)) ? 'en-US' : 'zh-CN';
export const localeTextFor = locale => normalizeLocale(locale) === 'en-US' ? (zh, en) => en : (zh, en) => zh;
