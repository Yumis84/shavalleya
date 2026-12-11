// Offline implementation candidate. No provider, database or production access.
// The first three codes preserve the existing server-side rejection vocabulary.
export const REASONS = Object.freeze([
  Object.freeze({code:"not_on_menu", kitchen:"Нет ингредиентов", customer:"К сожалению, выбранное блюдо сейчас недоступно."}),
  Object.freeze({code:"cannot_prepare", kitchen:"Кухня перегружена", customer:"Заведение сейчас не может принять ваш заказ. Попробуйте позже."}),
  Object.freeze({code:"store_closed", kitchen:"Заведение закрыто", customer:"Заведение уже не принимает заказы."}),
  Object.freeze({code:"other", kitchen:"Другая причина", customer:"Заведение не смогло принять ваш заказ."}),
] as const);
export type RejectionCode = typeof REASONS[number]["code"];
export function isRejectionCode(code: unknown): code is RejectionCode {
  return typeof code === "string" && REASONS.some(r=>r.code===code);
}
export function customerRejectionText(status: unknown, code: unknown): string|null {
  if(status!=="rejected")return null;
  return REASONS.find(r=>r.code===code)?.customer ?? REASONS[3].customer;
}
export function kitchenRejectionText(status: unknown, code: unknown): string|null {
  if(status!=="rejected")return null;
  return REASONS.find(r=>r.code===code)?.kitchen ?? REASONS[3].kitchen;
}
export function rejectionChoices() {
  return [...REASONS.map(r=>({action:"reject" as const,code:r.code,label:r.kitchen})),{action:"back" as const,label:"Назад"}];
}
