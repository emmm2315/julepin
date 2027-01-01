import { computed, onUnmounted, ref, shallowRef, watch } from "vue";
import {
  api,
  clone,
  explain,
  RequestError,
  type Bill,
  type Draft,
  type Party,
} from "./shared";

// The last receipt stays on screen while the next one is calculated. Only
// a successful response for the exact current draft can authorize publishing.
export function useFeePreview(
  props: { d: Draft; e: Party },
  invalid: () => boolean,
  invalidateDialogs: () => void,
) {
  const current = shallowRef<Bill>();
  const other = shallowRef<Bill>();
  const error = ref("");
  const comparisonError = ref("");
  const working = ref(false);
  const stale = ref(false);
  const signature = computed(() => JSON.stringify([props.e.Revision, props.d]));
  const accepted = shallowRef<{ key: string; draft: Draft }>();
  const verified = computed(() =>
    !invalid() &&
    !working.value &&
    !error.value &&
    accepted.value?.key === signature.value
      ? accepted.value.draft
      : undefined,
  );
  let generation = 0;
  let timer: number | undefined;
  let controller: AbortController | undefined;

  function invalidate() {
    generation++;
    controller?.abort();
    if (timer) clearTimeout(timer);
    accepted.value = undefined;
    other.value = undefined;
    comparisonError.value = "";
    stale.value = false;
    error.value = "";
    working.value = false;
    invalidateDialogs();
  }

  async function preview() {
    invalidate();
    if (invalid()) return false;
    if (props.d.Discount > props.d.Total) {
      error.value = "优惠不能高于票面金额";
      return false;
    }
    working.value = true;
    const id = generation;
    const key = signature.value;
    const draft = clone(props.d);
    const revision = props.e.Revision;
    controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(12000),
    ]);
    const request = (Equal: boolean) =>
      api<Bill>(
        "/" + props.e.ID + "/preview",
        {
          Revision: revision,
          Draft: { ...draft, Equal },
        },
        signal,
      );
    const [selected, alternate] = await Promise.allSettled([
      request(draft.Equal),
      request(!draft.Equal),
    ]);
    if (id !== generation || key !== signature.value || invalid()) return false;
    working.value = false;
    if (selected.status === "rejected") {
      stale.value =
        selected.reason instanceof RequestError &&
        selected.reason.status === 409;
      error.value = explain(selected.reason);
      return false;
    }
    current.value = selected.value;
    accepted.value = { key, draft };
    if (alternate.status === "fulfilled") other.value = alternate.value;
    else comparisonError.value = explain(alternate.reason);
    return true;
  }

  watch(
    [signature, invalid],
    () => {
      invalidate();
      if (invalid()) return;
      working.value = true;
      timer = window.setTimeout(preview, 110);
    },
    { immediate: true, flush: "sync" },
  );
  onUnmounted(invalidate);
  return {
    current,
    other,
    working,
    stale,
    error,
    comparisonError,
    preview,
    verified,
  };
}
