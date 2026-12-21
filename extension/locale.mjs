export * from './language.mjs';

export const format = (text, fields) => text.replace(/\{(\w+)\}/g, (_, key) => fields[key]);
