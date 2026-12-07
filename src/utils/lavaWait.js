// LAVA-SPEED: the Lava payment tab is opened empty before the server returns the invoice URL. Instead of a blank page it shows
// a static waiting page. DOM API only (no HTML parsing), constant strings only, no external resources.

export const LAVA_TAB_CLOSED = "Вкладка оплаты закрылась раньше, чем открылась оплата. Чтобы оплатить, нажмите кнопку оплаты ещё раз.";

// Colours are the literals of --ln-color-bg, --ln-color-text, --ln-color-text-muted, --ln-color-primary (src/theme.css): the tab has none of our CSS.
const STYLE = `
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{display:flex;align-items:center;justify-content:center;background:#F8F6FC;color:#1D1530;font-family:system-ui,sans-serif}
main{width:100%;max-width:28rem;padding:24px;text-align:center}
.ring{width:40px;height:40px;margin:0 auto 24px;border:4px solid #E6DDEF;border-top-color:#54227A;border-radius:50%;animation:spin 1s linear infinite}
h1{margin:0 0 12px;font-size:1.375rem;line-height:1.3}
p{margin:0 0 12px;line-height:1.5}
p+p{color:#645B73}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.ring{animation:none}}
`;

// Never throws: if the tab's document cannot be written, the tab stays blank as before and the payment goes on.
export function showLavaWait(tab) {
  try {
    const doc = tab.document;
    const el = (name, props = {}) => Object.assign(doc.createElement(name), props);
    const meta = el("meta", { name: "viewport", content: "width=device-width, initial-scale=1" });
    const ring = el("div", { className: "ring" });
    ring.setAttribute("aria-hidden", "true");
    const main = el("main");
    main.setAttribute("role", "status");
    main.setAttribute("aria-live", "polite");
    main.replaceChildren(ring,
      el("h1", { textContent: "Открываем оплату Lava…" }),
      el("p", { textContent: "Готовим страницу оплаты — обычно это несколько секунд. Не закрывайте эту вкладку: оплата откроется здесь." }),
      el("p", { textContent: "Если через минуту ничего не изменилось, закройте вкладку и вернитесь на сайт Lunaria — там будет написано, что делать дальше." }));
    const head = el("head");
    head.replaceChildren(meta, el("title", { textContent: "Открываем оплату…" }), el("style", { textContent: STYLE }));
    const body = el("body");
    body.replaceChildren(main);
    doc.documentElement.lang = "ru";
    doc.documentElement.replaceChildren(head, body);
  } catch (err) {
    // The tab is unreachable (no document, cross-origin): keep the blank tab.
  }
}
