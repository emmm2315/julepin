// Keep browser constraint validation and show errors next to the field.
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
function field(el: EventTarget | null): el is Control {
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  );
}
function validate(el: Control) {
  if (el.inputMode === "decimal" || !el.willValidate) return;
  const blank = el.required && !!el.value && !el.value.trim();
  if (el.dataset.trimError) el.setCustomValidity("");
  if (blank) el.setCustomValidity("不能只填写空格");
  el.dataset.trimError = blank ? "1" : "";
  const v = el.validity;
  const text = v.valid
    ? ""
    : v.valueMissing
      ? "请填写此项"
      : v.rangeUnderflow
        ? (el.type === "datetime-local" ? "不能早于 " : "不能小于 ") +
          el.getAttribute("min")?.replace("T", " ")
        : v.rangeOverflow
          ? "不能超过 " + el.getAttribute("max")
          : v.stepMismatch
            ? "请检查数值精度"
            : el.validationMessage;
  const existing = el.nextElementSibling?.classList.contains("native-error")
    ? el.nextElementSibling
    : null;
  if (!text) {
    existing?.remove();
    el.removeAttribute("aria-errormessage");
    el.removeAttribute("aria-invalid");
    return;
  }
  const hint = existing || document.createElement("span");
  if (!existing) hint.id = "field-error-" + ++errorId;
  hint.className = "field-error native-error";
  hint.textContent = text;
  if (!existing) el.after(hint);
  el.setAttribute("aria-errormessage", hint.id);
  el.setAttribute("aria-invalid", "true");
}
let errorId = 0;
// Programmatic resets don't fire input events. Remove custom validity left
// behind by the previous value, without showing errors on untouched fields.
export function refreshFieldErrors() {
  for (const hint of document.querySelectorAll(".native-error")) {
    const el = hint.previousElementSibling;
    if (field(el)) validate(el);
  }
}
for (const name of ["input", "focusout", "invalid"])
  document.addEventListener(
    name,
    (ev) => {
      if (field(ev.target)) validate(ev.target);
    },
    true,
  );
document.addEventListener(
  "submit",
  (ev) => {
    if (!(ev.target instanceof HTMLFormElement)) return;
    for (const el of ev.target.elements) if (field(el)) validate(el);
    if (!ev.target.reportValidity()) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
  },
  true,
);
