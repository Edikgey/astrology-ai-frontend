import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { UsageProvider } from "../context/UsageContext";
import UsageSummary from "./UsageSummary";
import * as clarity from "../analytics/clarity";

let mockAuth;
jest.mock("../context/AuthContext", () => ({ useAuth: () => mockAuth }));
jest.mock("../api/stripe", () => ({ stripeConfigured: false,
  getStripe: jest.fn(), billingRequest: jest.fn() }));
let container, root, state, tab, fetchOriginal;
const ok = value => ({ ok: true, json: async () => value });
const click = async text => {
  const button = [...container.querySelectorAll("button")].find(b => b.textContent === text);
  await act(async () => button.click());
};
const render = async () => act(async () => root.render(<UsageProvider><UsageSummary /><textarea defaultValue="Мой вопрос" /></UsageProvider>));

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  mockAuth = { user: { id: 1, email: "test@example.test" }, token: "fake-jwt", loading: false };
  localStorage.setItem("access_token", "fake-jwt");
  state = { plan: "free", gpt_messages_used: 0, gpt_messages_limit: 10, gpt_limit_type: "lifetime",
    saved_charts_used: 0, saved_charts_limit: 3, lava_checkout_available: true };
  tab = { opener: {}, close: jest.fn(), location: {}, closed: false,
    document: document.implementation.createHTMLDocument("") };
  jest.spyOn(window, "open").mockReturnValue(tab);
  jest.spyOn(window, "confirm").mockReturnValue(true);
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  fetchOriginal = global.fetch;
  global.fetch = jest.fn(async url => ok(url.endsWith("/account/usage") ? state :
    url.endsWith("/cancel") ? { pending: true } : { url: "https://pay.example.test/invoice" }));
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); localStorage.clear();
  global.fetch = fetchOriginal; jest.restoreAllMocks(); jest.useRealTimers();
  window.history.replaceState({}, "", "/");
});

test("RUB option uses authenticated server checkout without client price and preserves draft", async () => {
  await render(); await click("Перейти на Premium");
  expect(container.textContent).toContain("799 ₽ / месяц");
  await click("Оплатить в RUB");
  expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining("/payments/lava/checkout"),
    { method: "POST", headers: { Authorization: "Bearer fake-jwt" } });
  expect(tab.opener).toBeNull(); expect(tab.location.href).toBe("https://pay.example.test/invoice");
  expect(container.querySelector("textarea").value).toBe("Мой вопрос");
  expect(container.textContent).toContain("План: Бесплатно");
});

test("unconfigured Lava stays hidden and guest cannot start checkout", async () => {
  state.lava_checkout_available = false;
  await render(); await click("Перейти на Premium");
  expect(container.textContent).not.toContain("Оплатить в RUB");
  mockAuth = { user: null, token: null, loading: false }; localStorage.clear(); await render();
  expect(container.textContent).not.toContain("Оплатить в RUB");
});

test("stale checkout result after logout cannot navigate", async () => {
  await render(); await click("Перейти на Premium");
  let resolve;
  global.fetch.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  await click("Оплатить в RUB");
  mockAuth = { user: null, token: null, loading: false }; localStorage.clear(); await render();
  await act(async () => resolve(ok({ url: "https://pay.example.test/invoice" })));
  expect(tab.close).toHaveBeenCalled(); expect(tab.location.href).toBeUndefined();
});

test("malformed checkout URL cannot navigate", async () => {
  await render(); await click("Перейти на Premium");
  global.fetch.mockResolvedValueOnce(ok({ url: "javascript:alert(1)" }));
  await click("Оплатить в RUB");
  expect(tab.close).toHaveBeenCalled(); expect(tab.location.href).toBeUndefined();
  expect(container.textContent).toContain("Некорректный адрес оплаты");
});

test("price/configuration errors retain Free and draft", async () => {
  await render(); await click("Перейти на Premium");
  global.fetch.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ detail: "Цена требует проверки" }) });
  await click("Оплатить в RUB");
  expect(container.textContent).toContain("Цена требует проверки");
  const lava = container.querySelector('[aria-label="Оплата в рублях — Lava.top"]');
  const stripe = container.querySelector('[aria-label="Оплата — Stripe"]');
  expect(lava.querySelector('[role="alert"]').textContent).toBe("Цена требует проверки");
  expect(stripe.querySelector('[role="alert"]')).toBeNull();
  expect(container.textContent).toContain("План: Бесплатно");
  expect(container.querySelector("textarea").value).toBe("Мой вопрос");
});

test("payment cards share controls and keep Lava reusable after opening", async () => {
  await render(); await click("Перейти на Premium");
  const cards = [...container.querySelectorAll('.payment-option')];
  expect(cards).toHaveLength(2);
  expect(cards.map(c => c.querySelector('button').className)).toEqual(['usage-button', 'usage-button']);
  await click("Оплатить в RUB");
  expect(cards[1].querySelector('button').disabled).toBe(false);
  await click("Оплатить в RUB");
  expect(global.fetch.mock.calls.filter(([url]) => url.endsWith('/payments/lava/checkout'))).toHaveLength(2);
});
test("compact payment modal footer contains only cancellation guidance", async () => {
  await render();await click('Перейти на Premium');
  const cards=[...container.querySelectorAll('.payment-option')];
  expect(cards).toHaveLength(2);
  expect(cards.map(c=>c.querySelector('h3').textContent)).toEqual(['Оплата','Оплата в рублях']);
  expect(cards.map(c=>c.querySelector('.payment-option-description').textContent)).toEqual(['Stripe','Lava.top']);
  expect(cards.map(c=>c.querySelector('.payment-option-price').textContent)).toEqual(['$9.99 USD / месяц','799 ₽ / месяц']);
  for(const card of cards){
    expect(card.querySelector('.payment-option-note').textContent).toBe('Автоматическое продление каждый месяц. Отмена в любое время.');
    expect(card.querySelector('.subscription-disclosure')).toBeNull();
    expect(card.querySelector('.supplier-disclosure')).toBeNull();
  }
  const modal=container.querySelector('.usage-modal');
  expect(modal.querySelector(':scope > .supplier-disclosure')).toBeNull();
  expect(modal.querySelector('details')).toBeNull();
  expect(modal.textContent).not.toContain('Условия оплаты');
  expect(modal.querySelector('.supplier-disclosure')).toBeNull();
  expect(modal.querySelector('.payment-merchant')).toBeNull();
  expect(modal.querySelector('.policy-links')).toBeNull();
  expect(modal.querySelectorAll('a')).toHaveLength(1);
  const link=modal.querySelector('.payment-summary a');
  expect(link.getAttribute('href')).toBe('/refunds');
  expect(link.textContent).toBe('Правила отмены и возвратов');
  expect(link.target).toBe('_blank');
});

test("failed return does not claim payment received or start success polling", async () => {
  jest.useFakeTimers(); window.history.replaceState({}, "", "/my-charts?billing=lava&status=failed");
  await render();
  expect(container.textContent).toContain("Оплата не завершена");
  const count = global.fetch.mock.calls.length;
  await act(async () => jest.advanceTimersByTime(60000));
  expect(global.fetch.mock.calls.length).toBe(count);
  expect(container.textContent).toContain("План: Бесплатно");
});

test("Lava subscriber gets confirmation and Lava cancel endpoint, never Stripe portal", async () => {
  state = { ...state, plan: "premium", payment_provider: "lava", can_cancel_subscription: true,
    can_manage_subscription: false };
  await render();
  expect(container.textContent).not.toContain("Управлять подпиской");
  await click("Отключить продление Lava");
  expect(window.confirm).toHaveBeenCalled();
  expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining("/payments/lava/cancel"), expect.any(Object));
  expect(window.open).not.toHaveBeenCalled();
  expect(container.textContent).toContain("Ожидаем подтверждение Lava");
});

test("declining cancellation does not send request", async () => {
  state = { ...state, plan: "premium", payment_provider: "lava", can_cancel_subscription: true };
  window.confirm.mockReturnValue(false); await render(); await click("Отключить продление Lava");
  expect(global.fetch.mock.calls.some(([url]) => url.endsWith("/cancel"))).toBe(false);
});

test("forged successful return polls server and cannot grant Premium", async () => {
  jest.useFakeTimers(); window.history.replaceState({}, "", "/my-charts?billing=lava&status=success&invoiceId=fake");
  await render();
  expect(container.textContent).toContain("План: Бесплатно");
  expect(container.textContent).toContain("Ожидаем подтверждение");
  state = { ...state, plan: "premium" };
  await act(async () => jest.advanceTimersByTime(3000));
  expect(container.textContent).toContain("План: Premium");
});


test("beta keeps optional Lava checkout, the RUB price and its authenticated endpoint", async () => {
  state = { ...state, free_beta_enabled: true, saved_charts_limit: null, gpt_messages_limit: null };
  await render(); await click("Перейти на Premium");
  expect(container.textContent).toContain("Покупка Premium необязательна");
  expect(container.textContent).toContain("799 ₽ / месяц");
  await click("Оплатить в RUB");
  expect(tab.location.href).toBe("https://pay.example.test/invoice");
  const request = global.fetch.mock.calls.find(([url]) => url.endsWith('/payments/lava/checkout'));
  expect(request[1].headers.Authorization).toBe('Bearer fake-jwt');
});

test("the empty tab is closed when the payment cannot be started, and the buyer sees why", async () => {
  global.fetch = jest.fn(async url => url.endsWith("/account/usage") ? ok(state) :
    { ok: false, status: 502, json: async () => { throw new SyntaxError("Unexpected token < in JSON"); } });
  await render(); await click("Перейти на Premium"); await click("Оплатить в RUB");
  expect(global.fetch.mock.calls.filter(([url]) => url.includes("/payments/lava/checkout"))).toHaveLength(1);
  expect(tab.close).toHaveBeenCalledTimes(1);
  expect(container.querySelector('[role="alert"]').textContent).toBe("Не удалось выполнить запрос. Попробуйте ещё раз.");
});

// LAVA-SPEED: the payment tab shows a waiting page while the server prepares the Lava invoice (DESIGN §2, §6).
const checkoutCalls = () => global.fetch.mock.calls.filter(([url]) => url.endsWith("/payments/lava/checkout"));
const holdCheckout = () => {
  const held = {};
  global.fetch.mockImplementation(url => url.endsWith("/account/usage") ? Promise.resolve(ok(state)) :
    new Promise(done => { held.reply = () => done(ok({ url: "https://pay.example.test/invoice" })); }));
  return held;
};

test("Lava: страница ожидания видна до ответа сервера, затем в той же вкладке открывается оплата", async () => {
  await render(); await click("Перейти на Premium");
  const held = holdCheckout();
  await click("Оплатить в RUB");

  const page = tab.document;
  expect(tab.opener).toBeNull();
  expect(page.title).toBe("Открываем оплату…");
  expect(page.documentElement.getAttribute("lang")).toBe("ru");
  expect(page.querySelector('meta[name="viewport"]')?.getAttribute("content")).toBe("width=device-width, initial-scale=1");
  const status = page.querySelector('main[role="status"][aria-live="polite"]');
  expect(status).not.toBeNull();
  expect(status.querySelector("h1").textContent).toBe("Открываем оплату Lava…");
  expect([...status.querySelectorAll("p")].map(p => p.textContent)).toEqual([
    "Готовим страницу оплаты — обычно это несколько секунд. Не закрывайте эту вкладку: оплата откроется здесь.",
    "Если через минуту ничего не изменилось, закройте вкладку и вернитесь на сайт Lunaria — там будет написано, что делать дальше.",
  ]);
  expect(tab.location.href).toBeUndefined();

  await act(async () => held.reply());
  expect(tab.location.href).toBe("https://pay.example.test/invoice");
  expect(tab.close).not.toHaveBeenCalled();
  expect(window.open).toHaveBeenCalledTimes(1);
});

test("Lava: страница ожидания статична, без внешних ресурсов и данных аккаунта", async () => {
  await render(); await click("Перейти на Premium"); await click("Оплатить в RUB");

  const page = tab.document;
  expect(page.querySelector('[role="status"]')).not.toBeNull();
  expect(page.querySelectorAll("script, link, img, iframe, object, embed, base, form")).toHaveLength(0);
  expect(page.querySelectorAll("[src], [href], [action]")).toHaveLength(0);
  const styles = [...page.querySelectorAll("style")].map(e => e.textContent)
    .concat([...page.querySelectorAll("[style]")].map(e => e.getAttribute("style"))).join(" ");
  expect(styles).not.toMatch(/url\(|@import/i);
  const html = page.documentElement.outerHTML;
  for (const secret of ["fake-jwt", "Bearer", mockAuth.user.email]) expect(html).not.toContain(secret);
});

test("Lava: если в документ вкладки писать нельзя, оплата всё равно открывается", async () => {
  Object.defineProperty(tab, "document", { configurable: true,
    get() { throw new DOMException("Blocked a frame from accessing a cross-origin frame.", "SecurityError"); } });
  await render(); await click("Перейти на Premium"); await click("Оплатить в RUB");

  expect(tab.location.href).toBe("https://pay.example.test/invoice");
  expect(tab.close).not.toHaveBeenCalled();
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(container.textContent).toContain("Оплата открыта в новой вкладке");
});

test("Lava: окно заблокировано — запроса оплаты нет, сказано разрешить всплывающие окна", async () => {
  window.open.mockReturnValue(null);
  await render(); await click("Перейти на Premium"); await click("Оплатить в RUB");

  expect(checkoutCalls()).toHaveLength(0);
  expect(container.querySelector('[role="alert"]').textContent).toBe("Разрешите всплывающие окна и попробуйте снова.");
});

test("Lava: вкладку закрыли до ответа — перехода нет, на сайте сказано нажать оплату ещё раз", async () => {
  const events = jest.spyOn(clarity, "trackEvent");
  await render(); await click("Перейти на Premium");
  const held = holdCheckout();
  await click("Оплатить в RUB");
  tab.closed = true;
  await act(async () => held.reply());

  expect(tab.location.href).toBeUndefined();
  expect(container.textContent).toContain(
    "Вкладка оплаты закрылась раньше, чем открылась оплата. Чтобы оплатить, нажмите кнопку оплаты ещё раз.");
  expect(container.textContent).not.toContain("Оплата открыта в новой вкладке");
  const button = [...container.querySelectorAll("button")].find(b => b.textContent === "Оплатить в RUB");
  expect(button.disabled).toBe(false);
  expect(checkoutCalls()).toHaveLength(1);
  const names = events.mock.calls.map(([name]) => name);
  expect(names).toContain("lava_selected");
  expect(names).not.toContain("checkout_initiated");
});
