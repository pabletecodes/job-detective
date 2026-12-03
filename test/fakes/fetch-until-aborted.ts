// A fetch that never answers, and gives up only when its request is aborted, as Node's does.
export const fetchUntilAborted: typeof globalThis.fetch = (_input, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });
