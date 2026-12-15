// 백그라운드 Web Worker: UI 프레임을 막지 않고 대량 공급망 스트레스 테스트를 실행합니다.

import { runStressTestMatrix } from './stressTest.js';

self.onmessage = (event) => {
  const payload = event.data || {};
  try {
    const result = runStressTestMatrix({
      ...payload,
      onProgress(done, total) {
        self.postMessage({ type: 'progress', done, total });
      }
    });
    self.postMessage({ type: 'done', result });
  } catch (err) {
    self.postMessage({ type: 'error', message: err && err.message ? err.message : String(err) });
  }
};
