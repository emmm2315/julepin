import { computed, ref } from "vue";
import { parseMoney } from "./shared";

// The amount being edited stays separate from the last applied draft.
// The three keypads share backspace, first-key replacement and precision rules.
export function useMoneyPad(allowZero = false, maxYuan = 100000) {
  const raw = ref("0");
  let fresh = true;
  const parsed = computed(() => parseMoney(raw.value, allowZero, maxYuan));
  const cents = computed(() => parsed.value.cents);
  const error = computed(() => parsed.value.error);
  const display = computed(() => {
    const [whole, decimal] = raw.value.split(".");
    return {
      intPart: whole || "0",
      decPart: decimal === undefined ? "" : "." + decimal,
      ghostDec:
        decimal === undefined
          ? ".00"
          : "0".repeat(Math.max(0, 2 - decimal.length)),
    };
  });

  function reset(value: number) {
    raw.value = String(Math.max(0, Math.min(value, maxYuan * 100)) / 100);
    fresh = true;
  }
  function input(value: string) {
    raw.value = value;
    fresh = false;
  }
  function press(key: string) {
    const text = raw.value;
    if (key === "clear") input("0");
    else if (key === "del") input(text.slice(0, -1) || "0");
    else if (key === ".") {
      if (fresh || !text) input("0.");
      else if (!text.includes(".")) input(text + ".");
    } else if (/^\d$/.test(key)) {
      if (fresh || text === "0") input(key);
      else {
        // Show an excess digit for correction instead of saving a truncated price.
        const [whole, decimals] = text.split(".");
        if (decimals !== undefined && decimals.length >= 3) return;
        if (decimals === undefined && whole.length > String(maxYuan).length)
          return;
        input(text + key);
      }
    }
  }
  return { raw, display, cents, error, press, reset, input };
}
