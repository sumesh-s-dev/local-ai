const vscodeApi = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;

export function post(type, payload = {}) {
  vscodeApi?.postMessage({ type, ...payload });
}